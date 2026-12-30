// The programs of the graphics chip. On Windows every call of a function is written out in full and compiled where it stands, and the page
// waits for it: what is costly is called from one place, and what will be drawn has its programs made before it is wanted.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as THREE from 'three';
import { Haze } from '../js/haze.js';
import '../js/table.js'; // (before the stage, as in main.js: what they are made of goes round in a circle)
import { Loupe } from '../js/loupe.js';
import { Stage } from '../js/stage.js';
import { Years } from '../js/years.js';

/** From how many places a program calls one of its functions. */
function calls(file, program, name) {
  const text = readFileSync(new URL(`../js/${file}`, import.meta.url), 'utf8');
  const source = new RegExp(`const ${program} = /\\* glsl \\*/ \`([\\s\\S]*?)\`;`).exec(text)[1].replace(/\/\/.*/g, '');
  return [...source.matchAll(new RegExp(`(\\w+ )?\\b${name}\\(`, 'g'))].filter(([, before]) => !/^(?:void|float|vec\d) $/.test(before || '')).length;
}
/** A renderer that only takes note of what it is asked to compile, and for where. */
const notes = () => {
  const asked = [];
  let to = null;
  return { asked, getRenderTarget: () => to, setRenderTarget: (t) => (to = t), getDrawingBufferSize: (size) => size.set(8, 8), compile: (what) => void asked.push([what.material, to]), compileAsync: async (what) => void asked.push([what.material, to]) };
};

test('the costly functions of a graphics program are called from one place each', () => {
  assert.deepEqual([calls('stage.js', 'PASS', 'covers'), calls('stage.js', 'PASS', 'hide'), calls('years.js', 'FALTA', 'perda')], [1, 1, 1]);
});

test('the shadow on the table, the slowest of them, is asked for as soon as there is a table, for where it is drawn', () => {
  const renderer = notes();
  const stage = new Stage({ renderer });
  assert.deepEqual(renderer.asked, [[stage.pass.material, stage.fine]]);
  assert.equal(renderer.getRenderTarget(), null);
});

test('the wear of the pages has its programs made for where it is drawn, which is not the screen, each when it is its turn', async () => {
  const renderer = notes();
  const years = new Years({ renderer, quad: {}, cam: {}, cockle: {} });
  const asks = years.asks();
  assert.deepEqual(renderer.asked, []);
  for (const ask of asks) {
    await ask();
    assert.equal(renderer.getRenderTarget(), null);
  }
  assert.deepEqual(renderer.asked, [years.contorno, years.stain, years.shape].map((m) => [m, years.clouds]));
});

/** three.js itself, on a chip that does nothing but count the programs it is given (context.programs). */
const counting = () => {
  const answers = { getContextAttributes: {}, getShaderPrecisionFormat: { precision: 23 }, getExtension: null, getProgramParameter: true };
  const context = new Proxy({ programs: 0, linkProgram: () => context.programs++, getParameter: (what) => (what === 'VERSION' ? 'WebGL 2.0' : /BOX|VIEWPORT/.test(what) ? [0, 0, 8, 8] : 16) }, {
    get: (it, k) => (k in it ? it[k] : k === k.toUpperCase() ? k : () => (k in answers ? answers[k] : k.startsWith('create') ? {} : '')),
  });
  return { context, renderer: new THREE.WebGLRenderer({ context, canvas: { width: 8, height: 8, addEventListener() {} } }) };
};

test('what is seen out of focus or under the magnifier is drawn by the programs of the screen, not by a second set of the same; the two that blur are asked for at once', () => {
  const { context, renderer } = counting();
  const haze = new Haze(renderer);
  assert.equal(context.programs, 2);
  const cam = new THREE.Camera();
  const wood = new THREE.Mesh(new THREE.PlaneGeometry(), new THREE.ShaderMaterial());
  renderer.compile(wood, cam);
  haze.size();
  for (const to of [...haze.rt, new Loupe().rt, null]) {
    renderer.setRenderTarget(to);
    renderer.compile(wood, cam);
    renderer.compile(haze.flat, haze.eye);
  }
  assert.equal(context.programs, 3);
});

/** A renderer whose programs are never ready. what is asked for: a list of programs. */
const slow = () => ({ compile: (what) => new Set(Array.isArray(what) ? what : []), properties: { get: (program) => ({ currentProgram: program }) } });
const program = () => ({ program: {}, isReady: () => false });

test('what will be drawn is waited for until each of its programs is ready', async () => {
  const [wood, paper] = [program(), program()];
  let ready = false;
  const wait = new Haze(slow()).ready([wood, paper], {}, {}).then(() => (ready = true));
  wood.isReady = () => true;
  await new Promise((r) => setTimeout(r, 40));
  assert.equal(ready, false); // (one is still being made)
  paper.program = undefined; // (three.js, when the last material that uses it goes: nobody waits for that one)
  await wait;
});

test('nobody waits for ever for a chip that never says its programs are ready', async (t) => {
  let clock = 0;
  t.mock.method(performance, 'now', () => (clock += 1000));
  await new Haze(slow()).ready([program()], {}, {});
  assert.ok(clock > 8000);
});

test('a chip that goes away while programs are asked for leaves the screen as the place to draw to', () => {
  const gone = { ...notes(), compileAsync() { throw new Error('lost'); } };
  assert.throws(new Years({ renderer: gone, quad: {}, cam: {}, cockle: {} }).asks()[0]);
  assert.equal(gone.getRenderTarget(), null);
});

/** A reader that has made nothing yet. waits: the programs it has asked for, by name, and how to say that one is ready. */
async function reader() {
  globalThis.document ??= { documentElement: {}, createElement: () => ({ getContext: () => ({}) }) }; // (enough of a page for the modules to load)
  const { Reader } = await import('../js/reader.js');
  const waits = [];
  const ask = (name) => new Promise((ok, no) => waits.push([name, ok, no]));
  const u = Object.fromEntries(['skinK', 'printK', 'throughK', 'laidK'].map((k) => [k, { value: {} }]));
  const app = { renderer: { compileAsync: ({ material }) => ask(material) }, shared: { paper: { u, years: { asks: () => ['stains', 'edges'].map((name) => () => ask(name)) } } } };
  const r = Object.assign(Object.create(Reader.prototype), {
    app, cold: [], active: false, pool: [{ restMat: ['right', 'left'], airMat: ['front'] }], closeup: { compile: () => ask('close up') },
    prepare() {
      this.model = { mats: { board: 'board' } };
    },
  });
  const names = () => waits.map(([name]) => name);
  const say = async (name, how = 1) => (waits.find((w) => w[0] === name)[how](), await new Promise((ok) => setTimeout(ok)));
  return { r, names, say };
}

test('the programs of the open book are asked for two at a time, those to look at it from close by last: the browser makes three at once, and needs one itself', async () => {
  const { r, names, say } = await reader();
  r.warm();
  assert.deepEqual(names(), ['stains', 'edges']);
  await say('edges');
  assert.deepEqual(names(), ['stains', 'edges', 'right']);
  await say('stains', 2); // (it could not be made: the others still are)
  await say('right');
  await say('left');
  assert.deepEqual(names(), ['stains', 'edges', 'right', 'left', 'front', 'board']);
  await say('front');
  assert.equal(names().length, 6);
  await say('board');
  assert.deepEqual(names().slice(6), ['close up']);
});

test('… and all that are left as soon as somebody waits for them', async () => {
  const { r, names } = await reader();
  r.warm();
  r.hurry();
  assert.deepEqual(names(), ['stains', 'edges', 'right', 'left', 'front', 'board']);
  r.hurry();
  assert.equal(names().length, 6);
});
