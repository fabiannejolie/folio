// IndexedDB persistence. Everything stays on the device: PDF bytes, covers, reading position, annotations.
//
// stores
//   books  { id, title, author, pages, aspect, size, fileName, addedAt, openedAt, spread (leaves on the left), from, cut (leaves.js), bookmarks[], look{}, outline?,
//            shelf?, shelfName? (one of your shelves), order? (your own order) }
//   files  { id, blob, src?, srcName?, map? } — the PDF; for a book made here (textbook.js) also the text or EPUB it was made
//            from, and where each line of it went
//   covers { id, blob }                 — JPEG of page 1, rendered once at import; under "<id>|own" a picture you chose yourself,
//            with which one it is (v; the book's own ownV says which one it should be); under "|<name>" { id, note }:
//            something small to be kept safely (your shelves)
//   marks  { key:"<id>|<page>", bookId, page, strokes[] }

import { clear as clearPages, drop } from './pagestore.js';
import { drop as dropText } from './textstore.js';
import { anotar, esquecer, trazerLivro } from './acervo.js';
import { tr } from './i18n.js';

const DB_NAME = 'folio-library';
const DB_VERSION = 1;
let dbp = null;

function open() {
  if (dbp) return dbp;
  dbp = new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains('books')) db.createObjectStore('books', { keyPath: 'id' });
      if (!db.objectStoreNames.contains('files')) db.createObjectStore('files', { keyPath: 'id' });
      if (!db.objectStoreNames.contains('covers')) db.createObjectStore('covers', { keyPath: 'id' });
      if (!db.objectStoreNames.contains('marks')) {
        const s = db.createObjectStore('marks', { keyPath: 'key' });
        s.createIndex('bookId', 'bookId', { unique: false });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => {
      // a newer version of the database (from a newer Folio) still opens, at its own version
      if (req.error && req.error.name === 'VersionError') {
        const again = indexedDB.open(DB_NAME);
        again.onsuccess = () => resolve(again.result);
        again.onerror = () => reject(again.error);
      } else reject(req.error);
    };
  });
  return dbp;
}

function tx(storeNames, mode, fn) {
  return open().then(
    (db) =>
      new Promise((resolve, reject) => {
        const t = db.transaction(storeNames, mode);
        let result;
        Promise.resolve(fn(t)).then((r) => (result = r));
        t.oncomplete = () => resolve(result);
        t.onerror = () => reject(t.error);
        t.onabort = () => reject(t.error || new Error('transaction aborted'));
      }),
  );
}

const reqP = (req) =>
  new Promise((resolve, reject) => {
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });

export async function persist() {
  try {
    if (navigator.storage && navigator.storage.persist) return await navigator.storage.persist();
  } catch {}
  return false;
}

export function listBooks() {
  return tx(['books'], 'readonly', (t) => reqP(t.objectStore('books').getAll()));
}

/** Something was saved about these books (sync.js tells the other devices). */
const saved = (...ids) => globalThis.dispatchEvent?.(new CustomEvent('folio:saved', { detail: ids }));

// (`commit`: written even if the app is closed the next moment)
const commit = (t) => t.commit && t.commit();

export function putBook(book) {
  if (book.lent) return Promise.resolve(); // (the lexicon stands on no shelf)
  saved(book.id);
  return tx(['books'], 'readwrite', (t) => {
    t.objectStore('books').put(book);
    commit(t);
  }).then(() => anotar('livro', book.id, book.id));
}

/** Save several books in one transaction. */
export function putBooks(books) {
  if (!books.length) return Promise.resolve();
  saved(...books.map((b) => b.id));
  return tx(['books'], 'readwrite', (t) => {
    const s = t.objectStore('books');
    for (const b of books) s.put(b);
  }).then(() => books.forEach((b) => anotar('livro', b.id, b.id)));
}

/** Save; if the disk is full, let go of what can be made again and try once more. */
export async function withRoom(save, free) {
  try {
    return await save();
  } catch (err) {
    if (err?.name !== 'QuotaExceededError') throw err;
    await free();
    try {
      return await save();
    } catch (again) {
      if (again?.name !== 'QuotaExceededError') throw again;
      throw Object.assign(new Error(tr('No room left on this device')), { full: true });
    }
  }
}

/** made: { src, srcName, map }, for a book made here. */
export async function addBook(book, fileBlob, coverBlob, made = null) {
  saved(book.id);
  book.fileV = Date.now(); // (outro aparelho sabe por aqui que o arquivo é outro)
  await withRoom(
    () =>
      tx(['books', 'files', 'covers'], 'readwrite', (t) => {
        t.objectStore('books').put(book);
        if (fileBlob) t.objectStore('files').put({ id: book.id, blob: fileBlob, ...(made || {}) }); // (else it comes later: elsewhere.bring)
        if (coverBlob) t.objectStore('covers').put({ id: book.id, blob: coverBlob });
      }),
    clearPages,
  );
  await anotar('arquivo', book.id, book.id);
  await anotar('livro', book.id, book.id);
}

/** A file that is no book of the shelf's (a dictionary's). */
export function putFile(id, blob) {
  return tx(['files'], 'readwrite', (t) => void t.objectStore('files').put({ id, blob }));
}

/** The names of the files that begin so (the dictionaries'). */
export function fileKeys(prefix) {
  return tx(['files'], 'readonly', (t) => reqP(t.objectStore('files').getAllKeys(IDBKeyRange.bound(prefix, prefix + '\uffff'))));
}
export function dropFiles(prefix) {
  return tx(['files'], 'readwrite', (t) => void t.objectStore('files').delete(IDBKeyRange.bound(prefix, prefix + '\uffff')));
}

/** here: só se já está neste aparelho. */
export function getFile(id, here = false) {
  return (here ? tx(['files'], 'readonly', (t) => reqP(t.objectStore('files').get(id))) : getMade(id)).then((r) => r && r.blob);
}

/** Where a book's file is when neither this device nor the server has it (sync.js): bring(id) → { id, blob, … } or null, or throws. */
export const elsewhere = { bring: null };
const coming = new Map();

/** … with what it was made from, if it was made here. */
export async function getMade(id) {
  const r = await tx(['files'], 'readonly', (t) => reqP(t.objectStore('files').get(id)));
  if (r) return r;
  // (um livro de outro aparelho: o arquivo vem do servidor na primeira vez, e fica) (os dicionários nunca estão lá)
  if (id.startsWith('~dict/')) return undefined;
  if (!coming.has(id)) coming.set(id, bringMade(id).finally(() => coming.delete(id)));
  return coming.get(id);
}
async function bringMade(id) {
  const veio = (await trazerLivro(id)) || (elsewhere.bring && (await elsewhere.bring(id)));
  if (!veio) return undefined;
  // (deleted meanwhile, or set anew: then that stays)
  const kept = tx(['books', 'files'], 'readwrite', async (t) => {
    const [book, file] = await Promise.all([reqP(t.objectStore('books').get(id)), reqP(t.objectStore('files').get(id))]);
    if (book && !file) t.objectStore('files').put(veio);
    return file;
  });
  return (await kept.catch(() => null)) || veio;
}

/** Where the lines of a book stand is kept in typed arrays, which JSON writes as objects without a length: written as lists … */
export const linhasEmTexto = (x) => JSON.stringify(x, (k, v) => (ArrayBuffer.isView(v) ? Array.from(v) : v));
/** … and read back as they were, also from what was written before that was known. */
export function linhasDoTexto(json) {
  const x = JSON.parse(json);
  const m = x && x.map ? x.map : x;
  const nums = (v) => Float32Array.from(Array.isArray(v) ? v : Object.values(v || {}));
  if (m && m.lines) Object.assign(m, { places: nums(m.places), lines: Array.from(m.lines, nums) });
  return x;
}

/** The same book, set anew: its PDF, its places and all its marks (Map(page → strokes), or null: as they are) at once. */
export async function resetBook(book, fileBlob, made, marks = null, coverBlob = null) {
  saved(book.id);
  drop(book.id);
  dropText(book.id);
  const keys = marks
    ? await tx(['marks'], 'readonly', (t) => reqP(t.objectStore('marks').index('bookId').getAllKeys(IDBKeyRange.only(book.id))))
    : [];
  book.fileV = Date.now();
  await tx(['books', 'files', 'covers', 'marks'], 'readwrite', (t) => {
    t.objectStore('books').put(book);
    t.objectStore('files').put({ id: book.id, blob: fileBlob, ...made });
    if (coverBlob) t.objectStore('covers').put({ id: book.id, blob: coverBlob });
    const m = t.objectStore('marks');
    for (const k of keys) m.delete(k);
    if (marks) for (const [page, strokes] of marks) if (strokes.length) m.put({ key: `${book.id}|${page}`, bookId: book.id, page, strokes });
    commit(t);
  });
  const now = new Set(marks ? [...marks].filter(([, x]) => x.length).map(([p]) => `${book.id}|${p}`) : []);
  await anotar('arquivo', book.id, book.id);
  await anotar('livro', book.id, book.id);
  for (const k of new Set([...keys, ...now])) await anotar('marca', k, book.id, { apagado: !now.has(k) });
}

export async function putCover(id, blob) {
  await tx(['covers'], 'readwrite', (t) => void t.objectStore('covers').put({ id, blob }));
  await anotar('arquivo', id, id);
}

/** The same PDF, read from its other end: its places, and its marks for the pages as they are called now. */
export async function turnBook(book, marks) {
  saved(book.id);
  drop(book.id);
  dropText(book.id);
  const keys = await tx(['marks'], 'readonly', (t) => reqP(t.objectStore('marks').index('bookId').getAllKeys(IDBKeyRange.only(book.id))));
  return tx(['books', 'marks'], 'readwrite', (t) => {
    t.objectStore('books').put(book);
    const m = t.objectStore('marks');
    for (const k of keys) m.delete(k);
    for (const [page, strokes] of marks) if (strokes.length) m.put({ key: `${book.id}|${page}`, bookId: book.id, page, strokes });
    commit(t);
  });
}

export function getCover(id) {
  return tx(['covers'], 'readonly', (t) => reqP(t.objectStore('covers').get(id))).then((r) => r && r.blob);
}

/** Something small, kept at once: what is only in localStorage may be lost when the app is closed a moment later. */
export function putNote(name, note) {
  return tx(['covers'], 'readwrite', (t) => void t.objectStore('covers').put({ id: `|${name}`, note }));
}
export async function getNote(name) {
  const r = await tx(['covers'], 'readonly', (t) => reqP(t.objectStore('covers').get(`|${name}`)));
  return r ? r.note : null;
}

/** The picture you put on a book yourself. */
export const getOwnCover = (id) => getCover(`${id}|own`);
export function putOwnCover(id, blob, v, fromAfar = false) {
  return tx(['covers'], 'readwrite', (t) => {
    t.objectStore('covers').put({ id: `${id}|own`, blob, v });
    commit(t);
  }).then(() => fromAfar || anotar('propria', id, id));
}
/** Which picture that is; null: there is none. (Those from before this was kept go by their size.) */
export const ownCoverV = (id) => tx(['covers'], 'readonly', (t) => reqP(t.objectStore('covers').get(`${id}|own`))).then((r) => (r?.blob ? r.v || `s${r.blob.size}` : null));

/** fromAfar: outro aparelho o apagou (o servidor já sabe). */
export async function deleteBook(id, fromAfar = false) {
  drop(id);
  dropText(id);
  const keys = await tx(['marks'], 'readonly', (t) =>
    reqP(t.objectStore('marks').index('bookId').getAllKeys(IDBKeyRange.only(id))),
  );
  await tx(['books', 'files', 'covers', 'marks'], 'readwrite', (t) => {
    t.objectStore('books').delete(id);
    t.objectStore('files').delete(id);
    t.objectStore('covers').delete(id);
    t.objectStore('covers').delete(`${id}|own`);
    const m = t.objectStore('marks');
    for (const k of keys) m.delete(k);
  });
  await esquecer(id).catch(() => {});
  if (!fromAfar) await anotar('livro', id, id, { apagado: true });
}

export async function getMarks(bookId) {
  const rows = await tx(['marks'], 'readonly', (t) =>
    reqP(t.objectStore('marks').index('bookId').getAll(IDBKeyRange.only(bookId))),
  );
  const map = new Map();
  for (const r of rows) if (r.strokes && r.strokes.length) map.set(r.page, r.strokes);
  return map;
}

export function putMarks(bookId, page, strokes) {
  saved(bookId);
  const key = `${bookId}|${page}`;
  return tx(['marks'], 'readwrite', (t) => {
    const s = t.objectStore('marks');
    if (!strokes || !strokes.length) s.delete(key);
    else s.put({ key, bookId, page, strokes });
    commit(t);
  }).then(() => anotar('marca', key, bookId, { apagado: !strokes || !strokes.length }));
}

// ------------------------------------------------------------------ para o acervo (acervo.js)
export const getMarkRow = (key) => tx(['marks'], 'readonly', (t) => reqP(t.objectStore('marks').get(key)));
export const markKeys = () => tx(['marks'], 'readonly', (t) => reqP(t.objectStore('marks').getAllKeys()));
/** Marcações de outro aparelho; null: apagadas lá. */
export function takeMarkRow(key, row) {
  return tx(['marks'], 'readwrite', (t) => {
    const s = t.objectStore('marks');
    if (row) s.put(row);
    else s.delete(key);
  });
}
/** Um livro como outro aparelho o deixou. Se o arquivo é outro, o daqui sai (e vem de novo quando for aberto). */
export async function takeBook(book, coverBlob) {
  const mine = await tx(['books'], 'readonly', (t) => reqP(t.objectStore('books').get(book.id)));
  const other = mine && (mine.fileV || 0) !== (book.fileV || 0) && mine.fileV;
  if (other) {
    drop(book.id);
    dropText(book.id);
  }
  return tx(['books', 'files', 'covers'], 'readwrite', (t) => {
    t.objectStore('books').put(book);
    if (other) t.objectStore('files').delete(book.id);
    if (coverBlob) t.objectStore('covers').put({ id: book.id, blob: coverBlob });
  });
}

/** How many pages of each book carry marks: Map(bookId → count). Keys only, so it stays cheap. */
export async function countMarks() {
  const keys = await tx(['marks'], 'readonly', (t) => reqP(t.objectStore('marks').getAllKeys()));
  const out = new Map();
  for (const k of keys) {
    const id = String(k).split('|')[0];
    out.set(id, (out.get(id) || 0) + 1);
  }
  return out;
}

