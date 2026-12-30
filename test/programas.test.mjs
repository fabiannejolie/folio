// The programs of the graphics chip. On Windows every call of a function is written out in full and compiled where it stands, and the page
// waits for it: what is costly is called from one place, and what will be drawn has its programs made before it is wanted.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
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
  return { asked, getRenderTarget: () => to, setRenderTarget: (t) => (to = t), getDrawingBufferSize: (size) => size.set(8, 8), compileAsync: async (what) => void asked.push([what.material, to]) };
};

test('the costly functions of a graphics program are called from one place each', () => {
  assert.deepEqual([calls('stage.js', 'PASS', 'covers'), calls('stage.js', 'PASS', 'hide'), calls('years.js', 'FALTA', 'perda')], [1, 1, 1]);
});

test('the wear of the pages has its programs made for where it is drawn, which is not the screen', async () => {
  const renderer = notes();
  const years = new Years({ renderer, quad: {}, cam: {}, cockle: {} });
  await years.warm();
  assert.deepEqual(renderer.asked, [years.contorno, years.stain, years.shape].map((m) => [m, years.clouds]));
  assert.equal(renderer.getRenderTarget(), null);
});
