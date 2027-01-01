// The way from the table to the bookcase: its programs are made while the page goes on, and much can happen meanwhile.
import { test } from 'node:test';
import assert from 'node:assert/strict';

globalThis.document = { documentElement: {}, createElement: () => ({ getContext: () => ({}) }) }; // (enough of a page for the modules to load)
globalThis.matchMedia = () => ({ matches: false });
await import('../js/table.js'); // (first, as in main.js: the modules lean on one another)
const { Bookcase } = await import('../js/bookcase.js');
const { flameC } = (await import('../js/roomlight.js')).roomLight;
const THREE = await import('three');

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
  b.app = { reader: { cold: [] }, lexicon: {}, metas: [{}], shelf: {}, clearPeek() {}, sayPlace() {}, invalidate() {}, ui: { closePopovers() {}, setCase: (on) => (b.button = on) } };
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

test('a bookcase nobody has asked for yet is built after the open book has asked for its programs, not in between', () => {
  const b = bookcase();
  b.fresh = false;
  b.build = () => (b.built = true);
  b.app.reader.cold = ['a page'];
  b.update(2);
  assert.equal(b.built, undefined);
  b.app.reader.cold = [];
  b.update(2);
  assert.equal(b.built, true);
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

/** One picture of the bookcase, so far on the way (t): what each pass over the canvas shows, and how brightly the lamp of the table burns in it. */
function passes(t) {
  const b = bookcase();
  const seen = Object.fromEntries(['wall', 'titles', 'lamps', 'books', 'case', 'bar'].map((n) => [n, { visible: true }]));
  const out = [];
  const pass = () => out.push([Object.keys(seen).filter((n) => seen[n].visible).join(), +flameC.value[0].x.toFixed(2)]);
  Object.assign(b, { t, group: {}, fliers: [], made: { lamp: { y: 0, z: 0, half: 1 } }, inFront: { children: [] }, view: () => ({}), focused: (c, renderer, cam, direct) => direct(), H: 100, frame: { half: 40 }, cases: [{ group: seen.case, body: new THREE.Object3D(), f: 1, units: new Map() }], layer: pass });
  Object.assign(b.app, { haze: { size() {} }, palette: { bg: {} }, lighting: { slots: [{ id: 'oil', placed: true, color: {} }] }, stage: { mesh: seen.wall }, titles: { group: seen.titles }, lamps: { group: seen.lamps }, shelf: { group: seen.books }, mesa: { grupo: seen.bar } });
  flameC.value[0].set(1, 1, 1);
  b.draw({ getDrawingBufferSize: (v) => v.set(1, 1), clearDepth() {}, render: pass }, {});
  assert.ok(Object.values(seen).every((o) => o.visible) && flameC.value[0].x === 1); // (all as it was)
  return out;
}

test('the toolbar is drawn once, by itself and over the rest: nothing hides its buttons, and their shadows do not add up', () => {
  for (const t of [0.3, 0.97, 1]) {
    const names = passes(t).map(([n]) => n);
    assert.deepEqual([names.filter((n) => n.includes('bar')), names.at(-1)], [['bar'], 'bar'], `${t}: ${names.join(' | ')}`);
  }
});

test('… in the light of the bookcase: the lamp that has stayed on the table goes out on it little by little', () => {
  assert.deepEqual([0, 0.5, 1].map((t) => passes(t).at(-1)[1]), [1, 0.5, 0]);
});
