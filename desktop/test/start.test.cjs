// For machines that can't draw the shelf (GitHub's Intel Macs have no graphics whatever): the app starts, its files are
// there, books can be stored, and it closes. FOLIO_APP: the packaged app.
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const { keep, open } = require('./drive.cjs');

test('the app starts, and has a place for books', { timeout: 120000 }, async () => {
  keep('updates.json', { off: true });
  const { page, close } = await open({ exe: path.resolve(process.env.FOLIO_APP) });
  const [books, main, face] = await page.evaluate(async () => {
    const store = await import('/js/store.js');
    await store.putBook({ id: 'one', title: 'One' });
    return [(await store.listBooks()).map((b) => b.title), (await fetch('/js/main.js')).status, (await fetch('/fonts/folio-serif.woff2')).status];
  });
  assert.deepEqual([books, main, face], [['One'], 200, 200]);
  await close();
});
