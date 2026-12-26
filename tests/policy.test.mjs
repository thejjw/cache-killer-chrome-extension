// SPDX-License-Identifier: zlib-acknowledgement
import assert from 'node:assert/strict';
import test from 'node:test';
import { buildRules, clearScope, matchesPage, normalizeDomain } from '../extension/policy.js';

test('normalize exact hosts, wildcards and IP literals without accepting URL syntax', () => {
  for (const [input, expected] of [
    [' ExAmPle.org ', 'example.org'], ['*.LOCAL', '*.local'], ['localhost', 'localhost'],
    ['127.0.0.1', '127.0.0.1'], ['::1', '[::1]'], ['[2001:0db8::1]', '[2001:db8::1]']
  ]) assert.equal(normalizeDomain(input), expected);
  for (const input of ['*.127.0.0.1', '999.0.0.1', '0x7f.1', '127.01.0.1', '::g', '*.::1',
    'a..b', 'localhost:3000', 'a/b', 'https://example.org', '-bad', 'x'.repeat(64), '*']) {
    assert.equal(normalizeDomain(input), null, input);
  }
});

test('page status and highest priority rule agree on request hosts', () => {
  const domains = ['example.org', '*.example.net', '[::1]'];
  for (const [url, included] of [
    ['https://example.org:8443/path', true], ['http://[::1]:80/', true],
    ['https://a.b.example.net/', true], ['https://example.net/', false],
    ['https://a.example.org/', false], ['https://notexample.net/', false],
    ['https://example.org.evil/', false], ['https://other.test/example.org?q=example.org', false]
  ]) {
    for (const mode of ['all', 'inclusive', 'exclusive']) {
      const expected = mode === 'all' || (mode === 'inclusive' ? included : !included);
      assert.equal(matchesPage(url, mode, domains), expected, url);
      const winner = buildRules(mode, domains)
        .filter(rule => new RegExp(rule.condition.regexFilter).test(url))
        .sort((a, b) => b.priority - a.priority)[0];
      assert.equal(winner?.action.type === 'modifyHeaders', expected, url);
    }
  }
  assert.equal(matchesPage('chrome://settings/', 'all', []), false);
  assert.deepEqual(buildRules('inclusive', []), []);
});

test('cache deletion never silently widens the selected scope', () => {
  const scope = (cacheKillerMode, cacheKillerDomains, wildcardFallbackAllCache = false) =>
    clearScope({ cacheKillerMode, cacheKillerDomains, wildcardFallbackAllCache });
  assert.ok(scope('inclusive', []).skip);
  assert.ok(scope('exclusive', ['localhost'], true).skip);
  assert.ok(scope('inclusive', ['*.example.net', 'example.org']).skip);
  assert.deepEqual(scope('inclusive', ['*.example.net'], true), {});
  assert.deepEqual(scope('exclusive', []), {});
  assert.deepEqual(scope('inclusive', ['[::1]']), { origins: ['https://[::1]', 'http://[::1]'] });
});
