import { test } from 'node:test';
import assert from 'node:assert/strict';
import { wrap, corners, hitText, makeText } from '../js/handtext.js';

const measure = (t) => t.length; // every letter one wide

test('lines break between words, and where you broke them', () => {
  assert.deepEqual(wrap('um dois tres', 7, measure), ['um dois', 'tres']);
  assert.deepEqual(wrap('um\n\ndois', 7, measure), ['um', '', 'dois']);
});

test('a word longer than the line is broken, not lost', () => {
  assert.deepEqual(wrap('oi abcdefghij', 4, measure), ['oi', 'abcd', 'efgh', 'ij']);
  assert.deepEqual(wrap('abc', 0, measure), ['a', 'b', 'c']);
});

test('letters of two code units stay whole', () => {
  assert.equal(wrap('😀😀😀', 2, measure).join(''), '😀😀😀');
  for (const l of wrap('😀😀😀', 2, measure)) assert.ok(l.isWellFormed());
});

test('the corners go round the box; the first is where it was put', () => {
  assert.deepEqual(corners(0.1, 0.2, 0.3, 0.1, 0, 0.5), [0.1, 0.2, 0.4, 0.2, 0.4, 0.25, 0.1, 0.25]);
  const t = corners(0.1, 0.2, 0.3, 0.1, 0.1, 0.5);
  assert.deepEqual(t.slice(0, 2), [0.1, 0.2]);
  assert.ok(t[3] > 0.2); // clockwise: the right end lies lower
});

test('a text is hit inside its box and close by, tilted or not', () => {
  const s = { pts: corners(0.1, 0.2, 0.3, 0.1, 0.3, 0.7) };
  const [u, v] = [(s.pts[0] + s.pts[4]) / 2, (s.pts[1] + s.pts[5]) / 2];
  assert.ok(hitText(s, u, v, 0, 0.7));
  assert.ok(!hitText(s, 0.38, 0.2, 0, 0.7)); // in the upright box, but not in the tilted one
  assert.ok(!hitText(s, 0.09, 0.2, 0, 0.7));
  assert.ok(hitText(s, 0.09, 0.2, 0.02, 0.7));
});

test('a text made near the edge stays on the page', () => {
  const s = makeText({ text: 'uma frase bem comprida perto da borda', u: 0.95, v: 0.99, w: 0.04, c: [0, 0, 0], tilt: 0, aspect: 0.7 }, (t) => t.length * 0.4);
  for (let i = 0; i < 8; i += 2) assert.ok(s.pts[i] >= 0 && s.pts[i] <= 1 && s.pts[i + 1] >= 0 && s.pts[i + 1] <= 1, String(s.pts));
  assert.equal(s.lines.join(' '), s.text);
});
