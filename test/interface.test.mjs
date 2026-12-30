// What the page shows: its bar on a phone, its words in Portuguese, and what a PDF says of itself, which is text and nothing more.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');

test('every button of the bar has its place on a phone', () => {
  const bar = /<header id="bar">([\s\S]*?)<\/header>/.exec(read('index.html'))[1];
  const kinds = [...bar.matchAll(/<button[^>]* class="ib([^"]*)" id="([^"]+)"/g)].filter(([, , id]) => id !== 'cheia-btn').map(([, kind]) => kind.trim()); // (that one is hidden there)
  const room = [...read('css/app.css').matchAll(/width: min\(\d+px, calc\(\(100vw - \d+px\) \/ (\d+)\)\);/g)].map((m) => +m[1]);
  assert.deepEqual(room, [kinds.filter((k) => k !== 's').length, kinds.filter((k) => k !== 'r').length]); // reading, on the shelf
});
