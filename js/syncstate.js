// What Folio knows of one book, in a form in which two devices' versions can always be joined (sync.js). Nothing here
// touches the screen, the store or the net.
//
// state { v, e: { key: [at, value] }, gone }. Every thing is an entry of its own, dated; the later one wins, null: taken away.
//   m:…     one mark: [page, stroke], named after what is in it, so that the same mark is the same entry everywhere
//   b:<s>   a bookmark: its name, or ''; f:<s> the shape and colour of its marker
//   n:<id>  a note on a passage (without the book's id, which differs from device to device)
//   turned  a PDF that is read from right to left (its marks and places are kept here as if it were not)
//   ownV    which picture of your own is on it (the picture itself is a file beside the state: sync.js)
//   s:<id>  a shelf: [name, place among them]       (in the state of the shelves)
//   place   [spread, side]; opened, title, author, look, shelf …: the book's own fields
//   set     how the book is made: { files: what it is on Drive, meta: what it is added with elsewhere }
// Joining is the same in any order and any number of times: a write lost on Drive is made good at the next round.
// Places are counted as in a book whose leaves begin with page 1 (leaves.js), whatever its cover does on this device.
// gone: deleted by someone who had seen everything up to then; anything later than that brings the book back.

import { fromOf, onRight, realPage, relay, spreadOf } from './leaves.js';
import { turnAround } from './turned.js';

const FIELDS = ['title', 'author', 'look', 'own', 'order', 'addedAt'];
const SHELF = ['shelf', 'shelfName', 'section'];

export const empty = () => ({ v: 1, e: {}, gone: 0 });

/** The date of the latest change (looking into a book is none). */
const changed = (st) => Object.entries(st.e).reduce((t, [k, [at]]) => (k === 'opened' ? t : Math.max(t, at)), 0);
export const clock = (st) => Math.max(st.gone, changed(st));
export const alive = (st) => changed(st) > st.gone;

/** One spelling for equal things, whatever order their parts were put in. */
const say = (v) => JSON.stringify(v, (_, x) => (x && typeof x === 'object' && !Array.isArray(x) ? Object.fromEntries(Object.entries(x).sort(([a], [b]) => (a < b ? -1 : 1))) : x));
export const equal = (a, b) => a === b || say(a ?? null) === say(b ?? null);

export function merge(a, b) {
  const e = { ...a.e };
  for (const [k, y] of Object.entries(b.e)) {
    const x = e[k];
    if (!x || y[0] > x[0] || (y[0] === x[0] && say(y[1]) > say(x[1]))) e[k] = y;
  }
  return { v: 1, e, gone: Math.max(a.gone, b.gone) };
}

export function same(a, b) {
  const keys = Object.keys(a.e);
  return a.gone === b.gone && keys.length === Object.keys(b.e).length && keys.every((k) => b.e[k] && a.e[k][0] === b.e[k][0] && equal(a.e[k][1], b.e[k][1]));
}

/** 106 bits of a text (cyrb53, twice). */
export function hash(s) {
  const half = (seed) => {
    let a = 0xdeadbeef ^ seed;
    let b = 0x41c6ce57 ^ seed;
    for (let i = 0; i < s.length; i++) {
      const c = s.charCodeAt(i);
      a = Math.imul(a ^ c, 2654435761);
      b = Math.imul(b ^ c, 1597334677);
    }
    a = Math.imul(a ^ (a >>> 16), 2246822507) ^ Math.imul(b ^ (b >>> 13), 3266489909);
    b = Math.imul(b ^ (b >>> 16), 2246822507) ^ Math.imul(a ^ (a >>> 13), 3266489909);
    return (4294967296 * (2097151 & b) + (a >>> 0)).toString(36);
  };
  return `${half(0)}.${half(1)}`;
}

const names = new WeakMap(); // a stroke never changes once it is on the page
function nameOf(page, stroke) {
  let k = names.get(stroke);
  if (!k) names.set(stroke, (k = `m:${hash(page + JSON.stringify(stroke))}`));
  return k;
}

/** Turn a book's order round (turned.js), keeping also which of the two pages was the one in view. */
export function flip(meta, marks) {
  const { side } = meta;
  const page = 2 * (meta.spread || 0) + fromOf(meta) - 1 + side;
  const all = meta.turned || meta.pages;
  const out = turnAround(meta, marks);
  const n = all + 1 - page;
  if (side != null && spreadOf(fromOf(meta), n) === meta.spread) meta.side = +onRight(fromOf(meta), n);
  return out;
}

// (a book read from the other end counts its pages backwards; the notes here are kept as if it didn't)
const across = (meta, n) => (meta.turned ? { ...n, page: meta.turned + 1 - n.page } : n);

/** What a book is like here, as { key: value }. marks: Map(page → strokes), notes: acervo.js */
export function snapshot(meta, marks, notes = []) {
  const at = { ...meta };
  if (at.turned) marks = flip(at, marks);
  relay(at, 1);
  const out = { place: [at.spread || 0, at.side ?? null], opened: meta.openedAt || 0, shelf: SHELF.map((k) => meta[k] || null) };
  for (const k of FIELDS) out[k] = meta[k] ?? null;
  if (meta.ownV) out.ownV = meta.ownV; // (these two only then …
  if (meta.turned) out.turned = true; // … books from before are the same as ever)
  for (const s of at.bookmarks || []) {
    out[`b:${s}`] = (at.flagNames || {})[s] || '';
    if (at.flagLooks?.[s]) out[`f:${s}`] = at.flagLooks[s];
  }
  for (const { livro, ...n } of notes) out[`n:${n.id}`] = across(meta, n);
  for (const [page, strokes] of marks) for (const s of strokes) out[nameOf(page, s)] = [page, s];
  return out;
}

const THING = /^(?:[mbsnf]:|turned$)/; // what is there or isn't
/** The same place, seen as one page or as two? */
const samePlace = (a, b) => a[0] === b[0] && (a[1] == null || b[1] == null || a[1] === b[1]);

/** The state with what is different here dated now. first: this device never took part, so it only adds. */
export function stamp(st, snap, now, first = false) {
  const e = { ...st.e };
  const at = Math.max(now, clock(st) + 1);
  for (const [k, v] of Object.entries(snap)) {
    const was = e[k];
    if (k === 'opened') {
      if (!was || v > was[1]) e[k] = [v, v];
    } else if (k === 'place') {
      // (dated by when you were there, not by when this device could tell)
      if (!was || (!samePlace(v, was[1]) && (!first || snap.opened > was[0]))) e[k] = [Math.max(snap.opened || 1, was ? was[0] + 1 : 1), v];
    } else if (!was) e[k] = [first && !THING.test(k) ? 1 : at, v];
    else if (equal(v, was[1])) continue;
    else if (!first || (THING.test(k) && was[1] == null)) e[k] = [at, v];
  }
  if (!first) for (const [k, [, v]] of Object.entries(e)) if (v != null && THING.test(k) && !(k in snap)) e[k] = [at, null];
  return { v: 1, e, gone: st.gone };
}

/** Has the book been changed here since `known`? (Opening it is no change.) */
export const differs = (known, snap) => !same(known, stamp(known, { ...snap, opened: 0 }, 0));

/**
 * The state with what is here taken in. known: the state this device was at the last time, or null: it never had the
 * book (then it only adds); st: that one joined with what came from Drive. The outcome is alive: the book is here.
 */
export function take(st, known, snap, now) {
  const out = known && alive(known) ? merge(st, stamp(known, snap, Math.max(now, clock(st) + 1))) : stamp(st, snap, now, !known && (alive(st) || !st.gone));
  if (!alive(out)) out.e.title = [Math.max(now, clock(out) + 1), snap.title];
  return out;
}

/** What the state says a book is like, its leaves beginning with page `from`: { meta: its fields, marks: Map(page → strokes) } */
export function bookOf(st, from) {
  const val = (k) => (st.e[k] ? st.e[k][1] : null);
  const [spread, side] = val('place') || [0, null];
  const flags = Object.entries(st.e).filter(([k, [, v]]) => k.startsWith('b:') && v != null).map(([k, [, v]]) => [+k.slice(2), v]);
  const meta = { spread, side: side ?? undefined, bookmarks: flags.map(([s]) => s).sort((a, b) => a - b), flagNames: Object.fromEntries(flags.filter(([, n]) => n)) };
  const looks = Object.entries(st.e).filter(([k, [, v]]) => k.startsWith('f:') && v != null && st.e[`b:${k.slice(2)}`]?.[1] != null);
  meta.flagLooks = Object.fromEntries(looks.map(([k, [, v]]) => [+k.slice(2), v]));
  relay(meta, from);
  delete meta.from;
  if (!looks.length) meta.flagLooks = undefined;
  if (!Object.keys(meta.flagNames).length) meta.flagNames = undefined;
  meta.openedAt = val('opened') || 0;
  if (val('ownV')) meta.ownV = val('ownV');
  for (const k of FIELDS) if (st.e[k]) meta[k] = val(k) ?? undefined;
  SHELF.forEach((k, i) => (meta[k] = (val('shelf') || [])[i] ?? null));
  const marks = new Map();
  const list = Object.entries(st.e).filter(([k, [, v]]) => k.startsWith('m:') && v != null).sort(([, [a]], [, [b]]) => a - b);
  for (const [, [, [page, s]]] of list) {
    if (!marks.has(page)) marks.set(page, []);
    marks.get(page).push(s);
  }
  const notes = Object.entries(st.e).filter(([k, [, v]]) => k.startsWith('n:') && v != null).map(([, [, n]]) => n);
  return { meta, marks, notes };
}

export const isTurned = (st) => !!st.e.turned?.[1];

/** … and as `meta`, the book here, counts its pages: it may be read from the other end. */
export function bookFor(st, meta) {
  if (!meta.turned) return bookOf(st, fromOf(meta));
  const at = { ...meta };
  flip(at);
  const want = bookOf(st, fromOf(at));
  const { spread, side, bookmarks, flagNames } = want.meta;
  Object.assign(at, { spread, side, bookmarks, flagNames });
  const marks = flip(at, want.marks);
  relay(at, fromOf(meta));
  return { meta: { ...want.meta, spread: at.spread, side: at.side, bookmarks: at.bookmarks, flagNames: at.flagNames }, marks, notes: want.notes.map((n) => across(meta, n)) };
}

/** The pages that change when `marks` are to be what is `wanted`: Map(page → strokes), those here kept as they are. meta: whose they are, if it may be turned. */
export function apply(marks, wanted, meta = {}) {
  const name = (page, s) => nameOf(realPage(meta, page), s);
  const out = new Map();
  for (const page of new Set([...marks.keys(), ...wanted.keys()])) {
    const here = marks.get(page) || [];
    const want = new Map((wanted.get(page) || []).map((s) => [name(page, s), s]));
    const have = new Set(here.map((s) => name(page, s)));
    const list = here.filter((s) => want.has(name(page, s))).concat([...want].filter(([k]) => !have.has(k)).map(([, s]) => s));
    if (list.length !== here.length || list.some((s, i) => s !== here[i])) out.set(page, list);
  }
  return out;
}
