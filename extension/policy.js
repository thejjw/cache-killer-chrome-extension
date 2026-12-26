// SPDX-License-Identifier: zlib-acknowledgement
// Copyright (c) 2025 @thejjw

// Chrome permits 1,000 dynamic regex rules. Reserve one for the catch-all.
export const domainLimit = 999;
export const defaults = {
  cacheKillerEnabled: false,
  cacheKillerMode: 'all',
  cacheKillerDomains: [],
  periodicCacheClearing: false,
  wildcardFallbackAllCache: false,
  periodicCacheTimeMinutes: 5,
  manualCacheTimeHours: 24
};

// Use Chrome's canonical host spelling, but reject URL syntax and shorthand IPv4.
export function normalizeDomain(input) {
  const pattern = input.trim().toLowerCase();
  const wildcard = pattern.startsWith('*.');
  const host = wildcard ? pattern.slice(2) : pattern;
  try {
    if (!wildcard && host.includes(':') && /^[a-f0-9:.]+$/.test(host)) {
      return new URL(`http://[${host}]`).hostname;
    }
    if (!wildcard && /^\[[a-f0-9:.]+\]$/.test(host)) return new URL(`http://${host}`).hostname;
    if (host.length > 253 || !host.split('.').every(label => /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/.test(label))) return null;
    if (new URL(`http://${host}`).hostname !== host) return null;
    if (wildcard && /^[0-9.]+$/.test(host)) return null;
    return pattern;
  } catch {
    return null;
  }
}

// Match the authority only, never text in a path, query or lookalike hostname.
export function hostFilter(pattern) {
  const wildcard = pattern.startsWith('*.');
  const host = wildcard ? pattern.slice(2) : pattern;
  const literal = host.replace(/[.\[\]]/g, '\\$&');
  return `^https?://${wildcard ? '([^./:]+\\.)+' : ''}${literal}(:[0-9]+)?/`;
}

// Use the same anchored expressions for the popup and Chrome's RE2 rules.
export function matchesPage(url, mode, domains) {
  if (!/^https?:\/\//.test(url)) return false;
  if (mode === 'all') return true;
  const match = domains.some(domain => new RegExp(hostFilter(domain)).test(url));
  return mode === 'inclusive' ? match : !match;
}

const modifyHeaders = {
  type: 'modifyHeaders',
  requestHeaders: [
    { header: 'Cache-Control', operation: 'set', value: 'no-cache, no-store, must-revalidate' },
    { header: 'Pragma', operation: 'set', value: 'no-cache' },
    { header: 'Expires', operation: 'set', value: '0' },
    { header: 'If-Modified-Since', operation: 'remove' },
    { header: 'If-None-Match', operation: 'remove' }
  ]
};

// A higher-priority allow suppresses our broad header rule for excluded hosts.
export function buildRules(mode, domains) {
  const rules = [];
  function add(regexFilter, exclude = false) {
    rules.push({
      id: rules.length + 1,
      priority: exclude ? 2 : 1,
      action: exclude ? { type: 'allow' } : modifyHeaders,
      // Include top-level navigation; never strip write preconditions from PUT etc.
      condition: {
        regexFilter,
        requestMethods: ['get', 'head'],
        resourceTypes: ['main_frame', 'sub_frame', 'script', 'stylesheet', 'image', 'font',
          'object', 'xmlhttprequest', 'ping', 'csp_report', 'media', 'other']
      }
    });
  }
  if (mode !== 'inclusive') add('^https?://');
  if (mode !== 'all') {
    for (const domain of domains) add(hostFilter(domain), mode === 'exclusive');
  }
  return rules;
}

// Chrome can filter cache deletion by origin, not by wildcard or all ports.
export function clearScope({ cacheKillerMode: mode, cacheKillerDomains: domains, wildcardFallbackAllCache }) {
  if (mode === 'all' || (mode === 'exclusive' && !domains.length)) return {};
  if (mode === 'exclusive') return { skip: 'Skipped: Chrome cannot protect excluded hosts on every port.' };
  if (!domains.length) return { skip: 'Skipped: the include list is empty.' };
  if (domains.some(domain => domain.startsWith('*.'))) {
    return wildcardFallbackAllCache ? {} : { skip: 'Skipped: Chrome cannot clear wildcard origins.' };
  }
  return { origins: domains.flatMap(domain => [`https://${domain}`, `http://${domain}`]) };
}
