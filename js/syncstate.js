// What Folio knows of one book, in a form in which two devices' versions can always be joined (sync.js). Nothing here
// touches the screen, the store or the net.
//
// state { v, e: { key: [at, value] }, gone }. Every thing is an entry of its own, dated; the later one wins, null: taken away.
//   m:…     one mark: [page, stroke], named after what is in it, so that the same mark is the same entry everywhere
//   b:<s>   a bookmark: its name, or ''
//   s:<id>  a shelf: [name, place among them]       (in the state of the shelves)
//   place   [spread, side]; opened, title, author, look, shelf …: the book's own fields
//   set     how the book is made: { files: what it is on Drive, meta: what it is added with elsewhere }
// Joining is the same in any order and any number of times: a write lost on Drive is made good at the next round.
// Places are counted as in a book whose leaves begin with page 1 (leaves.js), whatever its cover does on this device.
// gone: deleted by someone who had seen everything up to then; anything later than that brings the book back.

import { relay } from './leaves.js';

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

/** What a book is like here, as { key: value }. marks: Map(page → strokes) */
export function snapshot(meta, marks) {
  const at = { ...meta };
  relay(at, 1);
  const out = { place: [at.spread || 0, at.side ?? null], opened: meta.openedAt || 0, shelf: SHELF.map((k) => meta[k] || null) };
  for (const k of FIELDS) out[k] = meta[k] ?? null;
  for (const s of at.bookmarks || []) out[`b:${s}`] = (at.flagNames || {})[s] || '';
  for (const [page, strokes] of marks) for (const s of strokes) out[nameOf(page, s)] = [page, s];
  return out;
}

const THING = /^[mbs]:/;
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
  relay(meta, from);
  delete meta.from;
  if (!Object.keys(meta.flagNames).length) meta.flagNames = undefined;
  meta.openedAt = val('opened') || 0;
  for (const k of FIELDS) if (st.e[k]) meta[k] = val(k) ?? undefined;
  SHELF.forEach((k, i) => (meta[k] = (val('shelf') || [])[i] ?? null));
  const marks = new Map();
  const list = Object.entries(st.e).filter(([k, [, v]]) => k.startsWith('m:') && v != null).sort(([, [a]], [, [b]]) => a - b);
  for (const [, [, [page, s]]] of list) {
    if (!marks.has(page)) marks.set(page, []);
    marks.get(page).push(s);
  }
  return { meta, marks };
}

/** The pages that change when `marks` are to be what is `wanted`: Map(page → strokes), those here kept as they are. */
export function apply(marks, wanted) {
  const out = new Map();
  for (const page of new Set([...marks.keys(), ...wanted.keys()])) {
    const here = marks.get(page) || [];
    const want = new Map((wanted.get(page) || []).map((s) => [nameOf(page, s), s]));
    const have = new Set(here.map((s) => nameOf(page, s)));
    const list = here.filter((s) => want.has(nameOf(page, s))).concat([...want].filter(([k]) => !have.has(k)).map(([, s]) => s));
    if (list.length !== here.length || list.some((s, i) => s !== here[i])) out.set(page, list);
  }
  return out;
}
