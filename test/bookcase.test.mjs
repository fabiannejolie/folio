// The way from the table to the bookcase: its programs are made while the page goes on, and much can happen meanwhile.
import { test } from 'node:test';
import assert from 'node:assert/strict';

globalThis.document = { documentElement: {}, createElement: () => ({ getContext: () => ({}) }) }; // (enough of a page for the modules to load)
await import('../js/table.js'); // (first, as in main.js: the modules lean on one another)
const { Bookcase } = await import('../js/bookcase.js');

/** A bookcase that stands at once, for somebody who has used it. b.waits: end each wait for its programs; b.away: how often it set out; b.button: how it looks. */
function bookcase() {
  const mine = { node: { key: 'mine' }, group: {} };
  const b = Object.assign(Object.create(Bookcase.prototype, { used: { value: true } }), {
    on: false, coming: false, fresh: true, idle: 0, t: 0, goal: 0, held: null, tv: {}, p: 0, cases: [mine], pointers: new Map(),
    waits: [], away: 0, lowered: [], button: false,
    where: () => ({ node: mine.node }), show() {}, build: () => false, furnish: () => true, furnishBoards: () => ({ done: true }),
    lower: (c) => b.lowered.push(c),
    takeOff: () => b.away++,
    warmUp: () => new Promise((ok) => b.waits.push(ok)),
  });
  b.app = { reader: {}, lexicon: {}, metas: [{}], shelf: {}, clearPeek() {}, sayPlace() {}, invalidate() {}, ui: { closePopovers() {}, setCase: (on) => (b.button = on) } };
  return b;
}
const done = async (wait) => (wait(), await new Promise((r) => setTimeout(r)));

test('a second tap while the bookcase gets ready stays at the table, and the button says so at once', async () => {
  const b = bookcase();
  b.toggle();
  assert.equal(b.button, true);
  b.toggle();
  assert.equal(b.button, false);
  await done(b.waits[0]);
  assert.deepEqual([b.away, b.open, b.button], [0, false, false]);
});

test('… and a third sets out, once, when what it waits for is ready', async () => {
  const b = bookcase();
  for (let i = 0; i < 3; i++) b.toggle();
  await done(b.waits[0]); // (what the first tap waited for)
  assert.deepEqual([b.away, b.button], [0, true]);
  await done(b.waits[1]);
  assert.deepEqual([b.away, b.open, b.button], [1, true, true]);
});

test('a book opened, or another look of the room, while the bookcase gets ready: it stays away', async () => {
  for (const change of [(b) => (b.app.reader.isOpen = true), (b) => (b.furnish = () => false), (b) => (b.cases = [])]) {
    const b = bookcase();
    b.toggle();
    change(b);
    await done(b.waits[0]);
    assert.deepEqual([b.away, b.open, b.button], [0, false, false]);
  }
});

test('the bookcase somebody is waiting for is not taken down and built anew meanwhile', () => {
  const b = bookcase();
  b.toggle();
  b.fresh = false; // (a book has come from elsewhere)
  b.update(2);
  assert.deepEqual([b.lowered, b.cases.length], [[], 1]);
});

test('a pinch let go while the bookcase gets ready goes there, or stays if it was hardly one', async () => {
  for (const [held, away] of [[0.1, 0], [0.5, 1]]) {
    const b = bookcase();
    b.pinch = { at: 'table', went: true };
    b.stepBack({ held: true });
    b.held = held;
    b.pinchEnd();
    await done(b.waits[0]);
    assert.deepEqual([b.away, b.button], [away, !!away]);
  }
});

test('the toolbar is drawn once, by itself and over the rest: nothing hides its buttons, and their shadows do not add up', () => {
  for (const t of [0.3, 0.97, 1]) {
    const b = bookcase();
    const seen = Object.fromEntries(['wall', 'titles', 'lamps', 'books', 'case', 'bar'].map((n) => [n, { visible: true }]));
    const passes = [];
    const pass = () => passes.push(Object.keys(seen).filter((n) => seen[n].visible).join());
    Object.assign(b, { t, group: {}, fliers: [], cases: [{ group: seen.case, f: 1, units: new Map() }], layer: pass });
    Object.assign(b.app, { haze: { size() {} }, palette: { bg: {} }, lighting: {}, stage: { mesh: seen.wall }, titles: { group: seen.titles }, lamps: { group: seen.lamps }, shelf: { group: seen.books }, mesa: { grupo: seen.bar } });
    b.draw({ getDrawingBufferSize: (v) => v.set(1, 1), clearDepth() {}, render: pass }, {});
    assert.deepEqual([passes.filter((p) => p.includes('bar')), passes.at(-1)], [['bar'], 'bar'], `${t}: ${passes.join(' | ')}`);
    assert.ok(Object.values(seen).every((o) => o.visible));
  }
});
