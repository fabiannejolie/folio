// The whole library in one file, and back: what comes out has to be what went in.
import { beforeEach, test } from 'node:test';
import assert from 'node:assert/strict';
import { anotherDevice } from './navegador.mjs';

globalThis.fetch = async () => new Response('{}', { status: 404 }); // (no server)
const { makeBackup, openBackup, restoreBackup } = await import('../js/backup.js');
const { mapaDe, notasDe, porMapa, porNota } = await import('../js/acervo.js');
const { loadShelves, saveShelves } = await import('../js/arrange.js');
const { unzip, zip } = await import('../js/zip.js');
const store = await import('../js/store.js');

const pdf = (x) => new Blob([`%PDF ${x}`], { type: 'application/pdf' });
const text = async (blob) => blob && (await blob.text());
const book = (id, over = {}) => ({ id, title: `Book ${id}`, author: 'A. Hand', pages: 100, size: 9, fingerprint: `f-${id}`, spread: 0, look: { coverMode: 'stamped' }, ...over });
const ink = (n) => [{ c: '#c00', pts: [n, 1, 2] }];
const note = (id, livro, page) => ({ id, livro, page, a: 1, b: 5, trecho: 'the sea', texto: `said ${id}`, criada: 1, em: 1 });
const add = async (m) => (await store.addBook(m, pdf(m.id)), m);
const bring = async (file, metas = []) => restoreBackup(await openBackup(file), metas);

beforeEach(anotherDevice);

test('a library comes back on another device as it was', async () => {
  saveShelves([{ id: 's1', name: 'Sea' }, { id: 's2', name: 'Empty' }]);
  const a = book('a', { shelf: 's1', shelfName: 'Sea', spread: 12, openedAt: 50, bookmarks: [3, 9], flagNames: { 3: 'storm' }, ownV: 'v7' });
  const b = book('b', { title: 'Book a', author: 'A. Hand' }); // (called the same: two files all the same)
  const c = book('c', { title: 'What? A/B: "ção"', text: { style: 'plain' } });
  await store.addBook(a, pdf('a'), new Blob(['cover a']));
  await store.putOwnCover('a', new Blob(['my picture']), 'v7');
  await add(b);
  await store.addBook(c, pdf('c'), null, { src: new Blob(['once upon']), srcName: 'Tale.EPUB', map: { places: new Float32Array([1, 2.5]), lines: [new Float32Array([7, 8])] } });
  await store.putMarks('a', 4, ink(4));
  await porNota(note('n1', 'a', 4));
  await porMapa({ id: 'a', sinopse: 'the sea', episodios: [{ pagina: 4, titulo: 'storm' }] });
  localStorage.setItem('folio.theme', 'night');
  for (const k of ['folio.sync.on', 'folio.hint.mesa', 'other']) localStorage.setItem(k, 'x');

  const file = await makeBackup([a, b, c]);
  assert.match(file.name, /^Folio \d{4}-\d\d-\d\d\.zip$/);
  assert.deepEqual([...(await unzip(file)).keys()].filter((n) => /^(PDFs|Texts)/.test(n)), ['PDFs/A. Hand - Book a.pdf', 'PDFs/A. Hand - Book a (2).pdf', 'PDFs/A. Hand - What A B ção.pdf', 'Texts/A. Hand - What A B ção.epub']);

  anotherDevice();
  const res = await bring(file);
  assert.deepEqual([res.added.map((m) => m.id), res.joined, res.lost, res.settings], [['a', 'b', 'c'], 0, [], true]);
  const now = new Map((await store.listBooks()).map(({ fileV, ...m }) => [m.id, m]));
  for (const { fileV, ...m } of [a, b, c]) {
    assert.deepEqual(now.get(m.id), { shelf: null, shelfName: null, ...m });
    assert.equal(await text(await store.getFile(m.id)), `%PDF ${m.id}`);
  }
  assert.equal(await text(await store.getCover('a')), 'cover a');
  assert.equal(await text(await store.getOwnCover('a')), 'my picture');
  assert.equal(await store.ownCoverV('a'), 'v7');
  const made = await store.getMade('c');
  assert.deepEqual([await text(made.src), made.srcName, made.map], ['once upon', 'Tale.EPUB', { places: new Float32Array([1, 2.5]), lines: [new Float32Array([7, 8])] }]);
  assert.deepEqual(await store.getMarks('a'), new Map([[4, ink(4)]]));
  assert.deepEqual(await notasDe('a'), [note('n1', 'a', 4)]);
  assert.equal((await mapaDe('a'))?.sinopse, 'the sea');
  assert.equal(await mapaDe('b'), null);
  assert.deepEqual(loadShelves().map((s) => s.name), ['Sea', 'Empty']);
  assert.equal(localStorage.getItem('folio.theme'), 'night');
  for (const k of ['folio.sync.on', 'folio.hint.mesa', 'other']) assert.equal(localStorage.getItem(k), null, k);
});

test('a book that is here keeps what it has and gets only what is missing', async () => {
  const there = await add(book('a', { spread: 30, openedAt: 90, bookmarks: [3, 9], flagNames: { 3: 'theirs', 9: 'nine' } }));
  await store.putMarks('a', 4, ink(4));
  await store.putMarks('a', 6, ink(6));
  for (const n of [note('n1', 'a', 4), note('n2', 'a', 6)]) await porNota(n);
  await porMapa({ id: 'a', sinopse: 'the sea' });
  localStorage.setItem('folio.theme', 'night');
  const file = await makeBackup([there]);

  anotherDevice();
  const mine = await add(book('mine', { fingerprint: 'f-a', spread: 2, openedAt: 10, bookmarks: [3, 20], flagNames: { 3: 'my own' } }));
  await store.putMarks('mine', 4, ink(400));
  await porNota({ ...note('n1', 'mine', 4), texto: 'changed here' });
  for (let twice = 0; twice < 2; twice++) {
    const res = await bring(file, [mine]);
    assert.deepEqual([res.added, res.joined, res.settings, res.marked], [[], 1, false, twice ? [] : ['mine']]);
    assert.deepEqual([mine.bookmarks, mine.flagNames, mine.spread], [[3, 9, 20], { 3: 'my own', 9: 'nine' }, 30]);
    assert.deepEqual(await store.getMarks('mine'), new Map([[4, ink(400)], [6, ink(6)]]));
    assert.deepEqual((await notasDe('mine')).map((n) => [n.id, n.texto]), [['n1', 'changed here'], ['n2', 'said n2']]);
  }
  assert.deepEqual(await mapaDe('mine'), { id: 'mine', sinopse: 'the sea' });
  await porMapa({ id: 'mine', sinopse: 'made here' });
  await bring(file, [mine]);
  assert.equal((await mapaDe('mine')).sinopse, 'made here');
  assert.equal((await store.listBooks()).length, 1);
  assert.equal(localStorage.getItem('folio.theme'), null);
});

test('another book of the same name in the database is not written over', async () => {
  const file = await makeBackup([await add(book('a', { size: 11 }))]);
  anotherDevice();
  const mine = await add(book('a', { fingerprint: 'other', size: 22 }));
  const { added } = await bring(file, [mine]);
  assert.notEqual(added[0].id, 'a');
  assert.equal((await store.listBooks()).length, 2);
});

test('a book whose file is nowhere to be found is said to be missing, not saved', async () => {
  const [a, gone] = [await add(book('a')), book('gone')];
  await store.putBook(gone);
  const missing = [];
  const { lib } = await openBackup(await makeBackup([a, gone], undefined, missing));
  assert.deepEqual([lib.books.map((b) => b.id), missing], [['a'], ['Book gone']]);
});

test('a PDF taken out of the backup is told; the other books come', async () => {
  const file = await makeBackup([await add(book('a')), await add(book('b'))]);
  const parts = await unzip(file);
  parts.delete('PDFs/A. Hand - Book a.pdf');
  const less = await zip([...parts].map(([name, blob]) => ({ name, blob })));
  anotherDevice();
  const res = await bring(less);
  assert.deepEqual([res.added.map((m) => m.id), res.lost], [['b'], ['Book a']]);
});

test('what is no backup, or only half of one, is turned down', async () => {
  const file = await makeBackup([await add(book('a'))]);
  const json = (x) => zip([{ name: 'library.json', blob: new Blob([x]) }]);
  for (const bad of [new Blob([]), new Blob(['not a zip']), file.slice(0, file.size / 2), await zip([{ name: 'a.txt', blob: new Blob(['x']) }]), await json('{"folio":'), await json('{"folio":1}'), await json('null')]) assert.equal(await openBackup(bad), null);
});
