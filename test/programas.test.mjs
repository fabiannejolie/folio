// The programs of the graphics chip. On Windows every call of a function is written out in full and compiled where it stands, and the page
// waits for it: what is costly is called from one place, and what will be drawn has its programs made before it is wanted.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { Haze } from '../js/haze.js';
import '../js/table.js'; // (before the stage, as in main.js: what they are made of goes round in a circle)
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

test('the wear of the pages has its programs made for where it is drawn, which is not the screen', async () => {
  const renderer = notes();
  const years = new Years({ renderer, quad: {}, cam: {}, cockle: {} });
  await years.warm();
  assert.deepEqual(renderer.asked, [years.contorno, years.stain, years.shape].map((m) => [m, years.clouds]));
  assert.equal(renderer.getRenderTarget(), null);
});

/** A renderer whose programs are never ready. made: [material, where to, its program]. */
const slow = () => {
  const made = [];
  const renderer = {
    ...notes(),
    compile: ({ material, children }) => {
      material ??= children[0].material;
      made.push([material, renderer.getRenderTarget(), { program: {}, isReady: () => false }]);
      return new Set([material]);
    },
    properties: { get: () => ({ currentProgram: made.at(-1)[2] }) },
  };
  return { renderer, made };
};

test('what is seen out of focus has its programs made for the screen and for the picture it is blurred in, those that blur it too', async () => {
  const { renderer, made } = slow();
  const haze = new Haze(renderer);
  let ready = false;
  const wait = haze.ready({ material: 'wood' }, {}, {}).then(() => (ready = true));
  assert.deepEqual(made.map(([m, to]) => [m, to]), [['wood', null], [haze.over, null], ['wood', haze.rt[0]], [haze.blur, haze.rt[0]]]);
  assert.equal(renderer.getRenderTarget(), null);
  made.slice(1).forEach(([, , p]) => (p.isReady = () => true));
  await new Promise((r) => setTimeout(r, 40));
  assert.equal(ready, false); // (one is still being made)
  made[0][2].program = undefined; // (three.js, when the last material that uses it goes: nobody waits for that one)
  await wait;
});

test('nobody waits for ever for a chip that never says its programs are ready', async (t) => {
  const { renderer } = slow();
  let clock = 0;
  t.mock.method(performance, 'now', () => (clock += 1000));
  await new Haze(renderer).ready({ material: 'wood' }, {}, {});
  assert.ok(clock > 8000);
});

test('a chip that goes away while programs are asked for leaves the screen as the place to draw to', async () => {
  const renderer = { ...notes(), compile() { if (this.getRenderTarget()) throw new Error('lost'); return new Set(); } };
  await assert.rejects(new Haze(renderer).ready({}, {}, {}));
  assert.equal(renderer.getRenderTarget(), null);
  const gone = { ...notes(), compileAsync() { throw new Error('lost'); } };
  assert.throws(() => new Years({ renderer: gone, quad: {}, cam: {}, cockle: {} }).warm());
  assert.equal(gone.getRenderTarget(), null);
});
