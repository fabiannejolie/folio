import { test } from 'node:test';
import assert from 'node:assert/strict';
import { back } from '../js/native.js';

const app = (over = {}) => ({ reader: { isOpen: false }, ui: { popped: null, panelMode: null }, peek: null, ...over });

test('back closes one level with Escape, or says there is nothing to close', () => {
  const keys = [];
  globalThis.KeyboardEvent = class { constructor(type, o) { this.type = type; this.key = o.key; } };
  globalThis.window = { dispatchEvent: (e) => keys.push(`${e.type} ${e.key}`) };
  assert.equal(back(app()), false);
  assert.deepEqual(keys, []);
  for (const over of [{ reader: { isOpen: true } }, { ui: { popped: {} } }, { ui: { panelMode: 'index' } }, { peek: {} }]) assert.equal(back(app(over)), true);
  assert.deepEqual(keys, Array(4).fill('keydown Escape'));
});

// ---------------------------------------------------------------- export and backup
import { shareFile } from '../js/native.js';

function fakePlugins(share = async () => {}) {
  const calls = [];
  const fs = (name) => async (o) => (calls.push([name, o]), name === 'getUri' ? { uri: 'file:///cache/' + o.path } : {});
  const Filesystem = Object.fromEntries(['rmdir', 'writeFile', 'appendFile', 'getUri'].map((n) => [n, fs(n)]));
  globalThis.window = { Capacitor: { Plugins: { Filesystem, Share: { share: async (o) => (calls.push(['share', o]), share()) } } } };
  return calls;
}

test('a large file goes to disk in pieces of at most 3 MiB and is shared by its address', async () => {
  const bytes = new Uint8Array(7 << 20).map((_, i) => i % 251);
  const calls = fakePlugins();
  assert.equal(await shareFile(new File([bytes], 'a/b.zip'), 'Folio'), true);
  const written = calls.filter(([n]) => n === 'writeFile' || n === 'appendFile');
  assert.deepEqual(written.map(([n]) => n), ['writeFile', 'appendFile', 'appendFile']);
  const parts = written.map(([, o]) => Buffer.from(o.data, 'base64'));
  assert.ok(parts.every((p) => p.length <= 3 << 20));
  assert.ok(Buffer.concat(parts).equals(Buffer.from(bytes)));
  assert.ok(written.every(([, o]) => o.path === 'out/a_b.zip' && o.directory === 'CACHE'));
  assert.deepEqual(calls.at(-1), ['share', { files: ['file:///cache/out/a_b.zip'], title: 'Folio' }]);
});

test('turning the share sheet down is not an error; anything else is', async () => {
  const file = new File(['x'], 'x.pdf');
  fakePlugins(async () => { throw new Error('Share canceled'); });
  assert.equal(await shareFile(file, 'x'), false);
  fakePlugins(async () => { throw new Error('boom'); });
  await assert.rejects(shareFile(file, 'x'), /boom/);
});

// ---------------------------------------------------------------- room
import { withRoom } from '../js/store.js';

const full = () => Object.assign(new Error('q'), { name: 'QuotaExceededError' });

test('a full disk drops the page cache and tries once more', async () => {
  let tries = 0, freed = 0;
  await withRoom(async () => { if (!tries++) throw full(); }, async () => freed++);
  assert.deepEqual([tries, freed], [2, 1]);
  await assert.rejects(withRoom(async () => { throw full(); }, async () => {}), (e) => e.full && e.message === 'No room left on this device');
  await assert.rejects(withRoom(async () => { throw new Error('other'); }, async () => assert.fail('freed')), /other/);
});

// ---------------------------------------------------------------- what comes in from Android
import { toFiles } from '../js/native.js';

test('received files keep their names and folders; one that cannot be read is left empty, the rest come in', async () => {
  globalThis.window = { Capacitor: { convertFileSrc: (u) => u.replace('content:/', 'https://localhost/_capacitor_content_') } };
  const asked = [];
  globalThis.fetch = async (url) => (asked.push(url), url.endsWith('bad') ? { ok: false, status: 404 } : new Response('%PDF'));
  const got = await toFiles([{ uri: 'content://a/good', name: 'Good.pdf', rel: 'F/Sub/Good.pdf' }, { uri: 'content://a/bad', name: 'Bad.pdf' }]);
  assert.equal(asked[0], 'https://localhost/_capacitor_content_/a/good');
  assert.deepEqual(got.map((x) => [x.file.name, x.file.size, x.file.type, x.rel]), [['Good.pdf', 4, 'application/pdf', 'F/Sub/Good.pdf'], ['Bad.pdf', 0, 'application/pdf', 'Bad.pdf']]);
});

import { estimate } from '../js/native.js';

test('in the app, the room left is what the disk has, not the round figure the WebView reports', async () => {
  Object.defineProperty(globalThis, 'navigator', { configurable: true, value: { storage: { estimate: async () => ({ usage: 100, quota: 100 + 10 * 2 ** 30 }) } } });
  globalThis.window = {};
  assert.equal((await estimate()).quota, 100 + 10 * 2 ** 30);
  globalThis.window = { Capacitor: { isNativePlatform: () => true, Plugins: { Incoming: { space: async () => ({ free: 5000 }) } } } };
  assert.deepEqual(await estimate(), { usage: 100, quota: 5100 });
});

// ---------------------------------------------------------------- save to the tablet, or share
import { handOver } from '../js/native.js';

test('a finished file is saved where Android is told, shared, or left alone, as chosen', async () => {
  const calls = fakePlugins();
  window.Capacitor.Plugins.Incoming = { save: async (o) => (calls.push(['save', o]), { saved: true }) };
  const file = new File(['x'], 'a/b.zip', { type: 'application/zip' });
  const ui = (choice) => ({ ui: { offer: async (name, words) => (assert.deepEqual([name, words], ['a/b.zip', ['Save to tablet', 'Share']]), choice) } });

  assert.equal(await handOver(ui('Save to tablet'), file, 'Folio'), true);
  assert.deepEqual(calls.map(([n]) => n), ['rmdir', 'writeFile', 'getUri', 'save']);
  assert.deepEqual(calls.at(-1)[1], { path: 'out/a_b.zip', name: 'a_b.zip', type: 'application/zip' });

  window.Capacitor.Plugins.Incoming.save = async () => ({ saved: false });
  assert.equal(await handOver(ui('Save to tablet'), file, 'Folio'), false);

  calls.length = 0;
  assert.equal(await handOver(ui('Share'), file, 'Folio'), true);
  assert.equal(calls.at(-1)[0], 'share');

  calls.length = 0;
  assert.equal(await handOver(ui(false), file, 'Folio'), false);
  assert.deepEqual(calls, []);
});

// ---------------------------------------------------------------- fewer pixels while a page turns
import { turnPixels } from '../js/native.js';

test('in the app a moving leaf is drawn with half the pixels each way, full again once it rests', () => {
  let ratio = 1.5, sizes = 0;
  const app = {
    ratio: 1.5, width: 800, height: 1200, dirty: 0, stage: {}, magnifier: { enabled: false },
    reader: { isOpen: true, flights: [], lifted: null, fan: null },
    renderer: { getPixelRatio: () => ratio, setPixelRatio: (r) => (ratio = r), setSize: () => sizes++ },
  };
  const step = (dt) => (turnPixels(app, dt, dt), ratio);

  globalThis.window = { Capacitor: { isNativePlatform: () => true } };
  app.reader.flights = [{}];
  assert.equal(step(0.016), 0.75);
  assert.ok(app.dirty > 0 && app.stage.stale);
  app.reader.flights = [];
  assert.equal(step(0.05), 0.75); // (the next turn may follow at once)
  assert.equal(step(0.2), 1.5);
  assert.equal(sizes, 2); // the canvas is remade only when the figure changes

  for (const held of [{ lifted: {} }, { fan: {} }]) {
    Object.assign(app.reader, { lifted: null, fan: null }, held);
    assert.equal(step(0.016), 0.75);
  }
  app.magnifier.enabled = true;
  assert.equal(step(0.2), 1.5); // the reading glass looks at the sharp page
});

/** A browser in which a frame takes gap(ratio) seconds. turn(n): n frames of a moving leaf, then a rest. → the figures it was drawn with */
function browser(gap, own = 2) {
  globalThis.window = {};
  let ratio = own;
  const app = {
    ratio: own, width: 800, height: 1200, dirty: 0, stage: {}, magnifier: { enabled: false }, reader: { isOpen: true, flights: [] },
    renderer: { getPixelRatio: () => ratio, setPixelRatio: (r) => (ratio = r), setSize() {} },
  };
  const step = (i) => { const g = gap(ratio, i); turnPixels(app, Math.min(0.05, g), g); return ratio; };
  return (n) => {
    app.reader.flights = [{}];
    const seen = Array.from({ length: n }, (_, i) => step(i));
    app.reader.flights = [];
    for (let i = 0; i < 20; i++) step(i);
    assert.equal(ratio, own, 'at rest the page is sharp');
    return [...new Set(seen)];
  };
}

test('in a browser that keeps up, a turn is never drawn with less, whatever holds up a frame now and then', () => {
  const turn = browser((r, i) => (i % 4 ? 0.0167 : 0.2));
  for (let k = 0; k < 10; k++) assert.deepEqual(turn(40), [2]);
});

test('in a browser that does not, turns are drawn with fewer pixels from then on', () => {
  const turn = browser((r) => 0.012 * r * r);
  assert.deepEqual(turn(40), [2, 1]);
  for (let k = 0; k < 5; k++) assert.deepEqual(turn(40), [1]);
  assert.deepEqual(browser((r) => 0.04 * r * r, 1)(40), [1, 0.75]); // (coarser than that it would show)
  assert.deepEqual(browser(() => 0.04, 0.5)(40), [0.5]);
});

test('where fewer pixels do not make it faster, the leaf stays sharp', () => {
  const turn = browser(() => 0.0333); // (saving the battery, a browser may draw 30 a second and no more)
  assert.deepEqual(turn(60), [2, 1]);
  for (let k = 0; k < 5; k++) assert.deepEqual(turn(40), [2]);
});
