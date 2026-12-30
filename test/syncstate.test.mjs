import { test } from 'node:test';
import assert from 'node:assert/strict';
import { firstInside, fromFor } from '../js/leaves.js';
import { alive, apply, bookFor, bookOf, clock, differs, empty, flip, isTurned, merge, same, snapshot, stamp, take } from '../js/syncstate.js';

const line = (n) => ({ tool: 'pen', pts: [n, n, n + 0.1, n], w: 0.01, c: [1, 2, 3], a: 1 });
const book = (over = {}) => ({ id: 'x', title: 'T', author: 'A', pages: 20, spread: 0, openedAt: 5, addedAt: 1, bookmarks: [], look: { cloth: '#111' }, ...over });
const put = (st, meta, marks, now, first = false) => stamp(st, snapshot(meta, new Map(marks)), now, first);
const pens = (st) => [...bookOf(st, 1).marks].flatMap(([p, l]) => l.map((s) => `${p}:${s.pts[0]}`)).sort();

test('marks made on the same page on both sides are all kept; one rubbed out goes', () => {
  const base = put(empty(), book(), [[2, [line(1), line(2)]]], 100, true);
  const a = put(base, book(), [[2, [line(1), line(3)]]], 200); // 2 rubbed out, 3 drawn
  const b = put(base, book(), [[2, [line(1), line(2), line(4)]]], 210);
  assert.deepEqual(pens(merge(a, b)), ['2:1', '2:3', '2:4']);
  assert.ok(same(merge(a, b), merge(b, a)));
  assert.ok(same(merge(a, merge(a, b)), merge(a, b)));
});

test('a write lost to the other device comes back at the next round', () => {
  const base = put(empty(), book(), [], 100, true);
  const a = put(base, book(), [[1, [line(1)]]], 200);
  const drive = put(base, book(), [[1, [line(2)]]], 201); // wrote over a's
  assert.ok(!same(merge(a, drive), drive));
  assert.deepEqual(pens(merge(a, drive)), ['1:1', '1:2']);
});

test('a mark undone and done again is there', () => {
  let s = put(empty(), book(), [[1, [line(1)]]], 100, true);
  const old = s;
  s = put(s, book(), [], 110);
  s = put(s, book(), [[1, [line(1)]]], 120);
  assert.deepEqual(pens(merge(old, s)), ['1:1']);
});

test('a clock that is behind still wins over what it has seen', () => {
  const s = put(empty(), book(), [[1, [line(1)]]], 9000, true);
  assert.deepEqual(pens(merge(s, put(s, book(), [], 50))), []);
});

test('the first time only adds; the shared fields win, the later place wins', () => {
  const drive = put(put(empty(), book(), [], 50, true), book({ title: 'Mine', spread: 3, openedAt: 100, bookmarks: [2] }), [[1, [line(1)]]], 100);
  const s = put(drive, book({ title: 'File name', spread: 7, openedAt: 900, bookmarks: [4] }), [[1, [line(2)]]], 1000, true);
  const m = bookOf(s, 1);
  assert.equal(m.meta.title, 'Mine');
  assert.equal(m.meta.spread, 7);
  assert.deepEqual(m.meta.bookmarks, [2, 4]);
  assert.deepEqual(pens(s), ['1:1', '1:2']);
  assert.equal(bookOf(put(drive, book({ spread: 1, openedAt: 60 }), [], 1000, true), 1).meta.spread, 3);
});

test('opening a book elsewhere, without turning a page, does not move the place', () => {
  const base = put(empty(), book({ spread: 1 }), [], 100, true);
  const b = put(base, book({ spread: 6, side: 1, openedAt: 200 }), [], 200);
  const a = put(base, book({ spread: 1, openedAt: 300 }), [], 300);
  const m = bookOf(merge(a, b), 1).meta;
  assert.deepEqual([m.spread, m.side, m.openedAt], [6, 1, 300]);
  // … nor does looking at two pages where there was one
  assert.ok(same(put(b, book({ spread: 6, openedAt: 200 }), [], 400), b));
});

test('places are kept whichever page the leaves begin with', () => {
  for (const from of [1, 2, 3]) {
    const s = put(empty(), book({ spread: 4, from: from > 1 ? from : undefined, bookmarks: [2, 5], flagNames: { 5: 'here' } }), [], 100, true);
    const { meta } = bookOf(s, from);
    assert.deepEqual([meta.spread, meta.bookmarks, meta.flagNames], [4, [2, 5], { 5: 'here' }]);
  }
  const s = put(empty(), book({ spread: 4, from: 3 }), [], 100, true);
  assert.equal(bookOf(s, 1).meta.spread, 5); // (page 10 on the left in both)
});

test('deleting holds, unless something was changed that the deleting device had not seen', () => {
  const base = put(empty(), book(), [[1, [line(1)]]], 100, true);
  const gone = { ...base, gone: clock(base) };
  assert.ok(alive(base) && !alive(gone) && !alive(merge(base, gone)));
  const wrote = put(merge(base, gone), book(), [[1, [line(1), line(2)]]], 90);
  assert.ok(alive(merge(gone, wrote)));
  assert.deepEqual(pens(merge(gone, wrote)), ['1:1', '1:2']);
  assert.ok(!alive(merge(gone, put(base, book({ openedAt: 1e9 }), [[1, [line(1)]]], 90))), 'only looked at');
});

test('marks brought in keep the strokes that are here (undo knows them by it)', () => {
  const one = line(1);
  const two = line(2);
  const here = new Map([[1, [one, two]]]);
  const s = put(put(empty(), book(), here, 100, true), book(), [[1, [line(2), line(3)]], [4, [line(9)]]], 200);
  const pages = apply(here, bookOf(s, 1).marks);
  assert.deepEqual([...pages.keys()].sort(), [1, 4]);
  assert.equal(pages.get(1).length, 2);
  assert.equal(pages.get(1)[0], two);
  assert.equal(apply(new Map([[1, [two, line(3)]], [4, [line(9)]]]), bookOf(s, 1).marks).size, 0);
});

test('what went through JSON is the same', () => {
  const s = put(empty(), book({ flagNames: { 1: 'é' }, bookmarks: [1] }), [[1, [line(0.1)]]], 100, true);
  assert.ok(same(JSON.parse(JSON.stringify(s)), s));
  assert.ok(same(put(JSON.parse(JSON.stringify(s)), book({ flagNames: { 1: 'é' }, bookmarks: [1] }), [[1, [line(0.1)]]], 200), s));
});

test('taking in what is here: what came from Drive meanwhile is not taken for deleted', () => {
  const known = put(empty(), book(), [[1, [line(1), line(2)]]], 100, true);
  const st = put(known, book({ title: 'New' }), [[1, [line(1), line(2), line(3)]]], 200);
  const s = take(st, known, snapshot(book(), new Map([[1, [line(1), line(4)]]])), 300);
  assert.deepEqual(pens(s), ['1:1', '1:3', '1:4']);
  assert.equal(bookOf(s, 1).meta.title, 'New');
});

test('the later place wins, not the one that is told later', () => {
  const known = put(empty(), book(), [], 10, true);
  const st = put(known, book({ spread: 50, openedAt: 300 }), [], 300); // Wednesday, told at once
  const s = take(st, known, snapshot(book({ spread: 30, openedAt: 100 }), new Map()), 500); // Monday, told on Friday
  assert.equal(bookOf(s, 1).meta.spread, 50);
});

test('a book deleted elsewhere and added again starts afresh; one written in lives on', () => {
  const known = put(empty(), book(), [[1, [line(1)]]], 100, true);
  const gone = { ...known, gone: clock(known) };
  assert.ok(!differs(known, snapshot(book({ openedAt: 800 }), new Map([[1, [line(1)]]]))));
  const again = take(gone, null, snapshot(book(), new Map()), 200);
  assert.ok(alive(again));
  assert.deepEqual(pens(again), []);
  assert.ok(alive(take(gone, gone, snapshot(book(), new Map([[1, [line(1)]]])), 200)), 'nothing differs, but it is here');
  const wrote = snapshot(book(), new Map([[1, [line(1), line(2)]]]));
  assert.ok(differs(known, wrote));
  assert.deepEqual(pens(take(gone, known, wrote, 50)), ['1:1', '1:2']);
});

test('read from right to left: the same book for every device, and nothing moves on the way', () => {
  for (const pages of [1, 2, 7, 8, 20, 21])
    for (const look of [{ coverMode: 'image' }, { coverMode: 'cloth' }])
      for (const cut of [undefined, 1, 2, 3])
        for (let spread = 0; spread <= pages / 2; spread++)
          for (const side of [undefined, 0, 1]) {
            const plain = book({ pages, look, cut, spread, side, bookmarks: spread ? [spread] : [], flagNames: spread ? { [spread]: 'here' } : undefined });
            const from = fromFor(plain);
            if (from > 1) plain.from = from;
            const page = 2 * spread + from - 1 + (side ?? 0);
            if (page < firstInside(from) || page > pages || (spread === 0 && side === 0)) continue;
            const s = line(1);
            const turned = { ...plain };
            const marks = flip(turned, new Map([[page, [s]]]));
            const at = `${JSON.stringify(plain)} → ${JSON.stringify(turned)}`;
            const st = put(empty(), turned, marks, 100, true);
            assert.ok(isTurned(st));
            assert.deepEqual(pens(st), [`${page}:1`], at); // (as the PDF counts)
            const back = bookFor(st, turned);
            assert.equal(apply(marks, back.marks, turned).size, 0, at);
            assert.equal(back.marks.keys().next().value, pages + 1 - page, at);
            const again = put(JSON.parse(JSON.stringify(st)), { ...turned, ...back.meta }, back.marks, 200);
            assert.ok(same(again, st), at);
          }
});

test('turned on one device after it was synced: the marks stay, and turning it back is told too', () => {
  const base = put(empty(), book({ spread: 3, bookmarks: [2] }), [[4, [line(1)]]], 100, true);
  assert.ok(!('turned' in base.e)); // (books from before are no different)
  const meta = book({ spread: 3, bookmarks: [2] });
  const marks = flip(meta, new Map([[4, [line(1)]]]));
  assert.deepEqual([...marks.keys()], [17]);
  const st = put(base, meta, marks, 200);
  assert.ok(isTurned(st));
  assert.deepEqual(pens(st), ['4:1']);
  assert.deepEqual(Object.keys(st.e).filter((k) => !same({ gone: 0, e: { k: st.e[k] } }, { gone: 0, e: { k: base.e[k] || [0, null] } })), ['turned']);
  // a mark made meanwhile where it isn't turned lands on the same page of the PDF
  const other = put(base, book({ spread: 3, bookmarks: [2] }), [[4, [line(1)]], [9, [line(2)]]], 210);
  assert.deepEqual([...bookFor(merge(st, other), meta).marks.keys()].sort((a, b) => a - b), [12, 17]);
  const back = flip(meta, marks);
  assert.ok(!isTurned(put(st, meta, back, 300)));
});

test('notes go with the book; one written over or deleted is so everywhere', () => {
  const note = (id, texto, over = {}) => ({ id, livro: 'x', page: 3, a: 1, b: 4, trecho: 'abc', texto, ...over });
  const snap = (notes, meta = book()) => snapshot(meta, new Map(), notes);
  const base = stamp(empty(), snap([note('n1', 'one'), note('n2', 'two')]), 100, true);
  const a = stamp(base, snap([note('n1', 'one, again')]), 200); // n2 deleted
  const b = stamp(base, snap([note('n1', 'one'), note('n2', 'two'), note('n3', 'three')]), 210);
  const got = bookOf(merge(a, b), 1).notes.sort((x, y) => (x.id < y.id ? -1 : 1));
  assert.deepEqual(got.map((n) => [n.id, n.texto, n.page]), [['n1', 'one, again', 3], ['n3', 'three', 3]]);
  assert.ok(!('livro' in got[0])); // (the book has another id on the other device)
});

test('the shape of a marker goes with its bookmark', () => {
  const look = { f: 'gato', c: 'azul' };
  const s = put(empty(), book({ bookmarks: [2], flagLooks: { 2: look } }), [], 100, true);
  assert.deepEqual(bookOf(s, 1).meta.flagLooks, { 2: look });
  assert.equal(bookOf(put(s, book(), [], 200), 1).meta.flagLooks, undefined);
});

test('which picture of your own is on a book goes with it, also by way of an older Folio, which knows nothing of it', () => {
  const a = put(empty(), book({ ownV: 'p1' }), [], 100, true);
  assert.equal(bookOf(a, 1).meta.ownV, 'p1');
  const old = put(a, book({ title: 'New' }), [], 200); // (a device that doesn't say)
  assert.equal(bookOf(old, 1).meta.ownV, 'p1');
  assert.equal(bookOf(merge(old, put(a, book({ ownV: 'p2' }), [], 300)), 1).meta.ownV, 'p2');
  assert.ok(!('ownV' in snapshot(book(), new Map()))); // (a book without one is told as before)
});
