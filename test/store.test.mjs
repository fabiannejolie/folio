// What is kept in the browser, and when the server is asked for it.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { elsewhere, getFile } from '../js/store.js';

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

  // … then of Drive, once, however many want it; and what goes wrong there is said, not taken for a book without a file
  let times = 0;
  elsewhere.bring = async (id) => (times++, { id, blob: 'pdf' });
  assert.deepEqual(await Promise.all([getFile('a-book'), getFile('a-book')]), ['pdf', 'pdf']);
  assert.equal(times, 1);
  assert.equal(await getFile('a-book', true), undefined); // (only if it is here)
  elsewhere.bring = async () => { throw new Error('offline'); };
  await assert.rejects(getFile('a-book'), /offline/);
  elsewhere.bring = null;
});
