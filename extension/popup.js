// SPDX-License-Identifier: zlib-acknowledgement
// Copyright (c) 2025 @thejjw

import { clearScope, defaults, matchesPage, normalizeDomain } from './policy.js';

const get = id => document.getElementById(id);
const clear = get('manualCacheClear');
get('version').textContent = 'v' + chrome.runtime.getManifest().version;

async function render() {
  const [state, { policyError }, [tab]] = await Promise.all([
    chrome.storage.local.get({ ...defaults, syncBase: '', syncError: '', syncConflict: false }),
    chrome.storage.session.get('policyError'),
    chrome.tabs.query({ active: true, currentWindow: true })
  ]);
  for (const key of Object.keys(defaults)) {
    const control = get(key);
    if (!control) continue;
    if (control.type === 'checkbox') control.checked = state[key];
    else if (control !== document.activeElement) control.value = state[key];
  }
  const syncing = Boolean(state.syncBase);
  get('syncStatus').textContent = state.syncError ? 'Needs attention' : syncing ? 'On' : 'Off';
  get('syncStatus').classList.toggle('warning', Boolean(state.syncError));
  get('syncError').textContent = state.syncError;
  get('syncChoice').hidden = !state.syncConflict;
  get('enableSync').hidden = state.syncConflict || (syncing && !state.syncError);
  get('enableSync').textContent = state.syncError ? 'Retry sync' : 'Turn on sync';
  get('stopSync').hidden = !syncing && !state.syncError;
  get('stopSync').textContent = syncing ? 'Turn off sync' : 'Cancel';
  get('resetScope').textContent = syncing ? ' on all synced devices' : '';
  const { cacheKillerEnabled: enabled, cacheKillerMode: mode, cacheKillerDomains: domains } = state;
  document.querySelector('input[value="' + mode + '"]').checked = true;
  get('icon').src = enabled && !policyError ? 'icons/icon48-active.png' : 'icons/icon48.png';
  get('urlCount').textContent = domains.length + (domains.length === 1 ? ' domain' : ' domains');
  const url = tab?.url;
  const host = /^https?:\/\//.test(url) ? new URL(url).hostname : '';
  get('currentDomain').textContent = host;
  let status = 'Cache bypass is off.';
  if (policyError) status = 'Could not apply settings.';
  else if (enabled && !host) status = 'Page unavailable or not a website.';
  else if (enabled && mode === 'all') status = 'Bypass on for all sites.';
  else if (enabled && !domains.length && mode === 'inclusive') status = 'Add a domain to start bypassing cache.';
  else if (enabled) {
    const active = matchesPage(url, mode, domains.map(normalizeDomain).filter(Boolean));
    status = (active ? 'Bypass on' : 'Bypass off') + (mode === 'inclusive'
      ? (active ? ': included.' : ': not on the include list.')
      : (active ? ': not excluded.' : ': excluded.'));
  }
  get('pageStatus').textContent = status;
  get('error').textContent = policyError || '';
  const scope = clearScope(state);
  clear.disabled = Boolean(scope.skip || policyError);
  get('scope').textContent = scope.skip || (scope.origins
    ? 'Clears listed sites on standard HTTP and HTTPS ports only.'
    : 'Clears HTTP cache for all sites.');
}

function showError(error) {
  get('error').textContent = error.message;
}

chrome.storage.onChanged.addListener(() => render().catch(showError));
render().catch(showError);

document.addEventListener('change', async ({ target }) => {
  const key = target.name === 'mode' ? 'cacheKillerMode' : target.id;
  get('result').textContent = '';
  try {
    let value = target.type === 'checkbox' ? target.checked : target.value;
    if (target.type === 'number') {
      if (!target.validity.valid) {
        target.value = (await chrome.storage.local.get(defaults))[key];
        throw new Error('Enter a whole number from ' + target.min + ' to ' + target.max + '.');
      }
      value = target.valueAsNumber;
    }
    await navigator.locks.request('settings', () => chrome.storage.local.set({ [key]: value }));
    get('error').textContent = '';
  } catch (error) {
    await render();
    showError(error);
  }
});

get('configureUrls').onclick = () => {
  const url = new URL(chrome.runtime.getURL('domain-config.html'));
  const host = get('currentDomain').textContent;
  if (host) url.searchParams.set('host', host);
  chrome.windows.create({ url: url.href, type: 'popup', width: 490, height: 590 }).catch(showError);
};

clear.onclick = async () => {
  clear.disabled = true;
  get('result').textContent = 'Clearing...';
  try {
    const response = await chrome.runtime.sendMessage({ action: 'clearCacheNow' });
    get('result').textContent = response.error || response.message;
  } catch (error) {
    get('result').textContent = error.message;
  } finally {
    clear.disabled = false;
  }
};

get('syncPanel').onclick = async ({ target }) => {
  const action = target.dataset.sync;
  if (!action) return;
  const buttons = get('syncPanel').querySelectorAll('button');
  for (const button of buttons) button.disabled = true;
  try {
    const response = await chrome.runtime.sendMessage({ action });
    if (response.error) throw new Error(response.error);
    await render();
  } catch (error) {
    showError(error);
  } finally {
    for (const button of buttons) button.disabled = false;
  }
};

const dialog = document.querySelector('dialog');
get('resetAllSettings').onclick = () => {
  dialog.returnValue = 'cancel';
  dialog.showModal();
};
dialog.onclose = async () => {
  if (dialog.returnValue !== 'reset') return;
  try {
    await navigator.locks.request('settings', () => chrome.storage.local.set(defaults));
    location.reload();
  } catch (error) {
    showError(error);
  }
};
