// The search through the text of all the books: what it finds is what the search inside a book finds.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { noTexto } from '../js/busca-worker.js';
import { BookText } from '../js/text.js';

const LONG = 'Era uma vez uma casa perto do mar, onde o vento nunca parava.\n';
const PAGES = [
  `Capa com pescador ${LONG}`,
  `${LONG}O velho PESCADOR acordava cedo. A ação do pes-\ncador era lenta.`,
  LONG,
  `${LONG}Um pescador só.`,
];
const inside = (q) => {
  const b = new BookText({ pages: PAGES.length }, 0);
  b.pages = PAGES;
  b.done = PAGES.length;
  return b.find(q);
};
const spots = (l) => l.map(({ n, a, b }) => [n, a, b]);

test('the same finds as inside the book, without its cover', () => {
  for (const q of ['pescador', 'acao', 'uma casa', 'nada disto']) {
    const { n, hits } = noTexto(PAGES, q, { first: 2 });
    const want = inside(q).filter((h) => h.n >= 2);
    assert.deepEqual([n, spots(hits)], [want.length, spots(want)], q);
  }
  assert.equal(noTexto(PAGES, 'pescador', { first: 2 }).n, 3); // (one of them broken at the line's end)
  assert.equal(noTexto(PAGES, 'acao').hits[0].round[1], 'ação');
});

test('a book read from right to left begins at its last page', () => {
  assert.deepEqual(noTexto(PAGES, 'pescador', { rtl: true }).hits.map((h) => h.n), [4, 2, 2, 1]);
});

test('there are more finds than are shown, and a scan has none', () => {
  const { n, hits } = noTexto(['mar '.repeat(300)], 'mar');
  assert.deepEqual([n, hits.length], [300, 50]);
  assert.equal(noTexto(['', '3', null, ''], 'mar').vazio, true);
});
