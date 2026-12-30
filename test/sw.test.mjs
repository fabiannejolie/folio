import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import vm from 'node:vm';

/** Ask for something through the service worker. cached: is it in this version's cache? net: what the site answers, or throws. */
async function open(cached, net, path = '/', mode = 'navigate') {
  const on = {};
  const asked = [];
  const self = { addEventListener: (k, f) => (on[k] = f), location: { origin: 'https://folio.test' }, registration: { scope: 'https://folio.test/' } };
  const caches = { match: async (r, o) => (assert.match(o.cacheName, /^folio-[0-9a-f]{12}$/), asked.push(o.ignoreSearch ? 'every file' : 'kept?'), cached ? 'cached' : undefined), open: async () => ({ put: async () => asked.push('put') }) };
  vm.runInNewContext(readFileSync(new URL('../sw.js', import.meta.url), 'utf8'), { self, caches, URL, AbortSignal, Response, setTimeout: (f) => setTimeout(f, 5).unref(), Promise, fetch: async () => (asked.push('site'), net()) });
  let got;
  on.fetch({ request: { method: 'GET', mode, url: 'https://folio.test' + path }, respondWith: (p) => (got = p) });
  return Object.assign([await got], { asked });
}
const login = { type: 'opaqueredirect', ok: false };
const page = { type: 'basic', ok: true, status: 200, clone: () => page };
const down = () => { throw new TypeError('offline'); };

// the page and its code have to be of one version: the new page with the old code would miss what it asks for
test('the site is asked for the page, and the kept one, of the same version as the code, is shown', async () => {
  const r = await open(true, () => page);
  assert.equal(r[0], 'cached');
  assert.deepEqual(r.asked, ['site', 'kept?']);
  assert.equal((await open(true, down))[0], 'cached');
});

test('the code comes from the cache without asking the site', async () => {
  for (const path of ['/js/main.js', '/css/app.css']) {
    const r = await open(true, () => page, path, 'cors');
    assert.equal(r[0], 'cached');
    assert.deepEqual(r.asked, ['kept?']); // (looking through every file takes longer than asking the site)
  }
  assert.equal((await open(false, () => page, '/js/main.js', 'cors'))[0], page);
});

test('once the sign-in has run out, the way to it is followed', async () => {
  assert.equal((await open(true, () => login))[0], login);
});

test('with nothing cached, the site answers, and a page is not kept', async () => {
  const r = await open(false, () => page, '/auth/privacy');
  assert.equal(r[0], page);
  assert.ok(!r.asked.includes('put'));
  assert.equal((await open(false, down))[0].type, 'error');
});

// one missing file and the new version is never installed: the browser stays on the old one
test('every file of the offline copy exists', () => {
  const files = JSON.parse(/const FILES = (\[.*?\]);/s.exec(readFileSync(new URL('../sw.js', import.meta.url), 'utf8'))[1]);
  assert.deepEqual(files.filter((f) => !existsSync(new URL(`../${f}`, import.meta.url))), []);
});
