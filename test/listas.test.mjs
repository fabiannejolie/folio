import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { Finder, LISTS } from '../js/find/texts.js';
import { ERAS, SUBJECTS } from '../js/find/subjects.js';
import { PT } from '../js/lang/pt.js';

const get = (f) => readFileSync(new URL(`../assets/${f}.txt`, import.meta.url), 'utf8').replace(/\r/g, '');

test('the lists know what a book is about, and when its author lived', () => {
  const f = new Finder().load(Object.fromEntries(LISTS.map((n) => [n, get(`catalogue/${n}`)]))).tell({ people: get('about/people'), about: get('about/about'), headings: '' });
  const [plato, austen, none] = f.know([{ title: 'The Republic', author: 'Plato' }, { title: 'Pride and Prejudice', author: 'Jane Austen' }, { title: 'Xyz', author: 'Fulano Zzyzx' }]);
  assert.ok(plato.sub.includes('h'));
  assert.equal(plato.era, 'anc');
  assert.ok(austen.sub);
  assert.ok(['c18', 'c19'].includes(austen.era));
  assert.equal(none, null);
});

test('every subject and period has its Portuguese name', () => {
  assert.deepEqual([...Object.values(SUBJECTS), ...Object.values(ERAS)].filter((n) => !PT[n]), []);
});

test('every way to arrange the shelf has its picture', async () => {
  const src = readFileSync(new URL('../js/ui-shelf.js', import.meta.url), 'utf8');
  const arr = readFileSync(new URL('../js/arrange.js', import.meta.url), 'utf8');
  const has = /const FIGURA_DE = \{(.*?)\}/s.exec(src)[1];
  const keys = [...arr.slice(arr.indexOf('GROUPS'), arr.indexOf('const collator')).matchAll(/\{ key: '(\w+)'/g)].map((m) => m[1]);
  assert.ok(keys.length > 10);
  assert.deepEqual(keys.filter((k) => !new RegExp(`\\b${k}: '`).test(has)), []);
});
