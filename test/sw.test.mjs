import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import vm from 'node:vm';

/** Open the page through the service worker. cached: is it in the cache? net: what the site answers, or throws. */
async function open(cached, net) {
  const on = {};
  const self = { addEventListener: (k, f) => (on[k] = f), location: { origin: 'https://folio.test' }, registration: { scope: 'https://folio.test/' } };
  const caches = { match: async () => (cached ? 'cached' : undefined) };
  vm.runInNewContext(readFileSync(new URL('../sw.js', import.meta.url), 'utf8'), { self, caches, URL, AbortSignal, Response, setTimeout: (f) => setTimeout(f, 5).unref(), Promise, fetch: async () => net() });
  let got;
  on.fetch({ request: { method: 'GET', mode: 'navigate', url: 'https://folio.test/' }, respondWith: (p) => (got = p) });
  return got;
}
const login = { type: 'opaqueredirect' };
const down = () => { throw new TypeError('offline'); };

test('the page comes from the site, and from the cache offline', async () => {
  const res = { type: 'basic' };
  assert.equal(await open(true, () => res), res);
  assert.equal(await open(true, down), 'cached');
});

test('once the sign-in has run out, the way to it is followed', async () => {
  assert.equal(await open(true, () => login), login);
});

test('with nothing cached, the site answers', async () => {
  const res = { type: 'basic' };
  assert.equal(await open(false, () => res), res);
  assert.equal((await open(false, down)).type, 'error');
});

// one missing file and the new version is never installed: the browser stays on the old one
test('every file of the offline copy exists', () => {
  const files = JSON.parse(/const FILES = (\[.*?\]);/s.exec(readFileSync(new URL('../sw.js', import.meta.url), 'utf8'))[1]);
  assert.deepEqual(files.filter((f) => !existsSync(new URL(`../${f}`, import.meta.url))), []);
});
