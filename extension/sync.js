// SPDX-License-Identifier: zlib-acknowledgement

import { defaults, domainLimit, hostFilter, normalizeDomain } from './policy.js';

const { local, sync } = chrome.storage;
const chunkSize = 8000;
const incomplete = 'Incomplete sync data. Local settings kept. Retry after Chrome finishes syncing.';

// Only accept complete snapshots, never fill missing remote preferences with defaults.
function validate(state) {
  const domains = state?.cacheKillerDomains;
  const minutes = state?.periodicCacheTimeMinutes;
  const hours = state?.manualCacheTimeHours;
  if (!Array.isArray(domains) || domains.length > domainLimit || new Set(domains).size !== domains.length ||
      domains.some(host => typeof host !== 'string' || normalizeDomain(host) !== host) ||
      !['all', 'inclusive', 'exclusive'].includes(state.cacheKillerMode) ||
      typeof state.cacheKillerEnabled !== 'boolean' || typeof state.periodicCacheClearing !== 'boolean' ||
      typeof state.wildcardFallbackAllCache !== 'boolean' ||
      !Number.isInteger(minutes) || minutes < 1 || minutes > 60 ||
      !Number.isInteger(hours) || hours < 1 || hours > 168) {
    throw new Error('Invalid settings. Local settings kept.');
  }
}

// Stable order makes the digest a common baseline independent of Chrome's key order.
async function snapshot(state) {
  validate(state);
  const settings = Object.fromEntries(Object.keys(defaults).map(key => [key, state[key]]));
  const bytes = new TextEncoder().encode(JSON.stringify({ schemaVersion: 1, settings }));
  const digest = await crypto.subtle.digest('SHA-256', bytes);
  const id = Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, '0')).join('');
  return { settings, bytes, id };
}

async function upload(current, previousCount) {
  const stream = new Blob([current.bytes]).stream().pipeThrough(new CompressionStream('gzip'));
  const bytes = new Uint8Array(await new Response(stream).arrayBuffer());
  let binary = '';
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
  }
  const encoded = btoa(binary);
  const count = Math.ceil(encoded.length / chunkSize);
  const items = { syncInfo: { id: current.id, count } };
  // Clear obsolete tails in the same write so a smaller snapshot frees quota immediately.
  for (let i = 0; i < Math.max(count, previousCount); i++) {
    items['sync' + i] = encoded.slice(i * chunkSize, (i + 1) * chunkSize);
  }
  const size = Object.entries(items).reduce((sum, [key, value]) => sum + key.length + JSON.stringify(value).length, 0);
  if (size > sync.QUOTA_BYTES) throw new Error('Settings exceed Chrome’s 100 KiB sync limit. Shorten the domain list to sync.');
  await sync.set(items);
}

async function download(items) {
  const info = items.syncInfo;
  if (!info && !Object.keys(items).length) return null;
  if (!Number.isInteger(info?.count) || info.count < 1 || info.count > Math.ceil(sync.QUOTA_BYTES / chunkSize)) {
    throw new Error(incomplete);
  }
  let encoded = '';
  for (let i = 0; i < info.count; i++) {
    const chunk = items['sync' + i];
    if (typeof chunk !== 'string' || !chunk) throw new Error(incomplete);
    encoded += chunk;
  }
  let data;
  try {
    const bytes = Uint8Array.from(atob(encoded), char => char.charCodeAt(0));
    const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'));
    data = await new Response(stream).json();
  } catch {
    throw new Error(incomplete);
  }
  if (data?.schemaVersion !== 1) throw new Error('Unsupported sync format. Update Cache Killer.');
  const remote = await snapshot(data.settings);
  if (remote.id !== info.id) throw new Error(incomplete);
  return remote;
}

async function reconcile(action) {
  if (action === 'off') {
    await local.remove(['syncBase', 'syncError', 'syncConflict']);
    return;
  }
  const { syncBase } = await local.get('syncBase');
  if (!syncBase && action === 'refresh') return;
  const items = await sync.get(null);
  const remote = await download(items);
  const saved = await local.get(Object.keys(defaults));
  const current = await snapshot({ ...defaults, ...saved });
  const status = { syncError: '', syncConflict: false };
  // A shared digest identifies one-sided edits without relying on device clocks.
  if (remote?.id === current.id) {
    await local.set({ ...status, syncBase: current.id });
  } else if (action === 'local' || (action !== 'remote' && remote?.id === syncBase)) {
    // Both IDs absent means first opt-in with no existing sync data.
    await upload(current, items.syncInfo?.count || 0);
    await local.set({ ...status, syncBase: current.id });
  } else if (!remote) {
    throw new Error(incomplete);
  } else if (action === 'remote' || current.id === syncBase || (!syncBase && !Object.keys(saved).length)) {
    const checks = await Promise.all(remote.settings.cacheKillerDomains.map(domain =>
      chrome.declarativeNetRequest.isRegexSupported({ regex: hostFilter(domain) })
    ));
    if (checks.some(check => !check.isSupported)) throw new Error('Chrome cannot apply a synced domain. Local settings kept.');
    await local.set({ ...remote.settings, ...status, syncBase: remote.id });
  } else {
    await local.set({ syncConflict: true, syncError: 'Settings differ. Choose which copy to keep on all synced devices.' });
  }
}

// Serialize remote application with popup edits and the domain editor's stale-draft check.
export function syncSettings(action = 'refresh') {
  return navigator.locks.request('settings', async () => {
    try {
      await reconcile(action);
    } catch (error) {
      await local.set({ syncError: error.message, syncConflict: false });
    }
  });
}
