// SPDX-License-Identifier: zlib-acknowledgement
// Copyright (c) 2025 @thejjw

import { domainLimit, hostFilter, normalizeDomain } from './policy.js';

const get = id => document.getElementById(id);
const input = get('domainInput');
const list = get('domainList');
const error = get('error');
const dialog = document.querySelector('dialog');
const fileInput = get('importFileInput');
const save = get('saveButton');
const limitMessage = 'Use at most ' + domainLimit + ' domains.';
const load = async () => (await chrome.storage.local.get({ cacheKillerDomains: [] })).cacheKillerDomains;
const saved = await load();
// Keep invalid legacy entries visible so users can remove them without losing the list.
let domains = new Set(saved.map(value => normalizeDomain(value) || value));

function render() {
  const invalid = [...domains].some(value => !normalizeDomain(value));
  error.textContent = invalid ? 'Remove invalid entries before saving.' : domains.size > domainLimit ? limitMessage : '';
  save.disabled = Boolean(error.textContent);
  get('count').textContent = domains.size + ' / ' + domainLimit;
  get('exportButton').disabled = !domains.size;
  get('draft').textContent = JSON.stringify([...domains]) === JSON.stringify(saved) ? '' : 'Unsaved changes';
  list.replaceChildren();
  if (!domains.size) {
    const empty = document.createElement('li');
    empty.textContent = 'No domains yet';
    list.append(empty);
  }
  for (const domain of domains) {
    const item = document.createElement('li');
    item.className = 'row';
    item.textContent = normalizeDomain(domain) ? domain : domain + ' (invalid)';
    const remove = document.createElement('button');
    remove.textContent = 'Remove';
    remove.setAttribute('aria-label', 'Remove ' + domain);
    remove.onclick = () => {
      const index = [...list.children].indexOf(item);
      domains.delete(domain);
      render();
      (list.children[Math.min(index, domains.size - 1)]?.lastElementChild || input).focus();
    };
    item.append(remove);
    list.append(item);
  }
}
render();

const host = normalizeDomain(new URLSearchParams(location.search).get('host') || '');
if (host && !domains.has(host) && !input.value) {
  input.value = host;
  input.focus();
  input.select();
}

// A syntactically valid hostname may exceed Chrome's compiled RE2 rule limit.
// Check the draft before saving so a single entry cannot disable the whole list.
async function checkFilters(entries) {
  const checks = await Promise.all(entries.map(domain =>
    chrome.declarativeNetRequest.isRegexSupported({ regex: hostFilter(domain) })
  ));
  const index = checks.findIndex(check => !check.isSupported);
  if (index >= 0) throw new Error('Chrome cannot apply this domain rule: ' + entries[index]);
}

document.querySelector('main form').onsubmit = event => {
  event.preventDefault();
  const value = normalizeDomain(input.value);
  if (!value) error.textContent = 'Enter a hostname, wildcard or IP without a scheme, port or path.';
  else if (domains.has(value)) error.textContent = 'Already listed: ' + value;
  else if (domains.size >= domainLimit) error.textContent = limitMessage;
  else {
    domains.add(value);
    input.value = '';
    render();
    list.scrollTop = list.scrollHeight;
  }
  input.focus();
};

get('cancelButton').onclick = () => window.close();
save.onclick = async () => {
  const entries = [...domains];
  save.disabled = true;
  try {
    await checkFilters(entries);
    await navigator.locks.request('settings', async () => {
      if (JSON.stringify(await load()) !== JSON.stringify(saved)) {
        throw new Error('List changed elsewhere. Export this draft before reopening the editor.');
      }
      if (JSON.stringify(entries) !== JSON.stringify([...domains])) return;
      await chrome.storage.local.set({ cacheKillerDomains: entries });
      window.close();
    });
  } catch (failure) {
    error.textContent = failure.message;
    save.disabled = false;
  }
};

get('exportButton').onclick = () => {
  const link = document.createElement('a');
  link.href = URL.createObjectURL(new Blob([[...domains].join('\n')], { type: 'text/plain' }));
  link.download = 'cache-killer-domains.txt';
  link.click();
  URL.revokeObjectURL(link.href);
};

get('importButton').onclick = () => fileInput.click();
fileInput.onchange = async () => {
  const [file] = fileInput.files;
  fileInput.value = '';
  if (!file) return;
  try {
    const entries = new Set();
    let invalid = 0;
    for (const line of (await file.text()).split(/\r?\n/)) {
      const value = line.trim();
      if (!value || value.startsWith('#')) continue;
      const domain = normalizeDomain(value);
      if (domain) entries.add(domain);
      else invalid++;
      if (entries.size > domainLimit) throw new Error(limitMessage);
    }
    if (!entries.size) throw new Error('No valid domains found.');
    get('summary').textContent = entries.size + ' unique domains, ' + invalid + ' invalid entries. Replace this draft or merge into it?';
    dialog.returnValue = 'cancel';
    dialog.onclose = () => {
      if (dialog.returnValue === 'cancel') return;
      const next = dialog.returnValue === 'merge' ? new Set([...domains, ...entries]) : entries;
      if (next.size > domainLimit) error.textContent = limitMessage;
      else {
        domains = next;
        render();
      }
    };
    dialog.showModal();
  } catch (failure) {
    error.textContent = failure.message;
  }
};
