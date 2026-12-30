// What is kept in the browser, and when the server is asked for it.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { getFile } from '../js/store.js';

test('a book from another device is asked of the server; a dictionary, which is never there, is not', async () => {
  const later = (req) => (setTimeout(() => req.onsuccess()), req);
  const empty = () => {
    const t = { objectStore: () => ({ get: () => later({}) }) };
    setTimeout(() => t.oncomplete(), 5);
    return t;
  };
  globalThis.indexedDB = { open: () => later({ result: { transaction: empty } }) };
  const asked = [];
  globalThis.fetch = async (url) => (asked.push(url), new Response('{}', { status: 404 }));
  assert.equal(await getFile('~dict/index'), undefined);
  assert.equal(await getFile('a-book'), undefined);
  assert.deepEqual(asked, ['api/arquivos/a-book/pdf']);
});
