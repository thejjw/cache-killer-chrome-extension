// SPDX-License-Identifier: zlib-acknowledgement
// Copyright (c) 2025 @thejjw

import { buildRules, clearScope, defaults, domainLimit, normalizeDomain } from './policy.js';
import { syncSettings } from './sync.js';

const alarmName = 'clear-cache';
const rules = chrome.declarativeNetRequest;
let pending = Promise.resolve();

// Always read persisted state, including on the first event after worker suspension.
async function settings(forClear = false) {
  const state = await chrome.storage.local.get(defaults);
  if (state.cacheKillerMode !== 'all' && (state.cacheKillerEnabled || forClear)) {
    const domains = new Set();
    for (const entry of state.cacheKillerDomains) {
      const domain = normalizeDomain(entry);
      if (!domain) throw new Error(`Remove invalid domain: ${entry}`);
      domains.add(domain);
    }
    if (domains.size > domainLimit) throw new Error(`Use at most ${domainLimit} domains.`);
    state.cacheKillerDomains = [...domains];
  }
  return state;
}

async function indicate(text, active) {
  const path = {};
  for (const size of [16, 48, 128]) path[size] = `icons/icon${size}${active ? '-active' : ''}.png`;
  await Promise.all([
    chrome.action.setIcon({ path }),
    chrome.action.setBadgeText({ text }),
    chrome.action.setBadgeBackgroundColor({ color: '#bd252e' })
  ]);
}

async function reconcile() {
  const existing = await rules.getDynamicRules();
  const removeRuleIds = existing.map(rule => rule.id);
  try {
    const state = await settings();
    const { cacheKillerEnabled: enabled, cacheKillerMode: mode, cacheKillerDomains: domains } = state;
    const addRules = enabled ? buildRules(mode, domains) : [];
    await rules.updateDynamicRules({ removeRuleIds, addRules });
    const alarm = await chrome.alarms.get(alarmName);
    if (enabled && state.periodicCacheClearing && !clearScope(state).skip) {
      if (!alarm) await chrome.alarms.create(alarmName, { periodInMinutes: 1 });
    } else if (alarm) {
      await chrome.alarms.clear(alarmName);
    }
    await indicate(enabled ? `ON(${mode[0].toUpperCase()})` : '', enabled);
    await chrome.storage.session.remove('policyError');
  } catch (error) {
    // A rejected atomic replacement leaves the old (possibly broader) rules live.
    const remaining = await rules.getDynamicRules();
    await rules.updateDynamicRules({ removeRuleIds: remaining.map(rule => rule.id) });
    await chrome.alarms.clear(alarmName);
    throw error;
  }
}

// Serialize complete snapshots so rapid changes cannot reinstall an older policy.
function refresh() {
  pending = pending.then(reconcile).catch(async error => {
    console.error('Cache Killer settings failed:', error);
    await chrome.storage.session.set({ policyError: error.message });
    await indicate('!', false);
  });
}

function start() {
  refresh();
  syncSettings();
}

chrome.runtime.onInstalled.addListener(start);
chrome.runtime.onStartup.addListener(start);
chrome.storage.onChanged.addListener((changes, area) => {
  if (area === 'sync') syncSettings();
  if (area === 'local' && Object.keys(changes).some(key => key in defaults)) {
    refresh();
    if (!changes.syncBase) syncSettings();
  }
});

async function clearCache(periodic) {
  await pending;
  const state = await settings(true);
  if (periodic && !(state.cacheKillerEnabled && state.periodicCacheClearing)) return;
  const { policyError } = await chrome.storage.session.get('policyError');
  if (policyError) throw new Error(policyError);
  const { origins, skip } = clearScope(state);
  if (skip) return { message: skip };
  const minutes = periodic ? state.periodicCacheTimeMinutes : state.manualCacheTimeHours * 60;
  const options = { since: Date.now() - minutes * 60000 };
  if (origins) options.origins = origins;
  await chrome.browsingData.remove(options, { cache: true });
  return { message: origins ? 'Cleared cache for listed origins.' : 'Cleared cache for all sites.' };
}

chrome.alarms.onAlarm.addListener(alarm => {
  if (alarm.name === alarmName) clearCache(true).catch(console.error);
});

chrome.runtime.onMessage.addListener(({ action }, sender, respond) => {
  if (['enable', 'off', 'local', 'remote'].includes(action)) {
    syncSettings(action).then(() => respond({}), error => respond({ error: error.message }));
    return true;
  }
  if (action !== 'clearCacheNow') return;
  clearCache(false).then(respond, error => respond({ error: error.message }));
  return true;
});
