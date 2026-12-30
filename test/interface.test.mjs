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

test('all that is said has its Portuguese', async () => {
  const { PT } = await import('../js/lang/pt.js');
  const alike = ['p. {0}'];
  const scripts = ['js/', 'js/dict/', 'js/type/'].flatMap((d) => readdirSync(new URL(`../${d}`, import.meta.url)).filter((f) => f.endsWith('.js')).map((f) => d + f));
  const bare = [], missing = [];
  for (const f of scripts)
    for (const line of read(f).split('\n').filter((l) => !l.startsWith('//'))) {
      if (/Error\(\s*['"`]\p{Lu}/u.test(line)) bare.push(`${f}: ${line.trim()}`); // (what begins with a capital is for people to read)
      for (const [, , text] of line.matchAll(/\btr\(\s*(['"])((?:\\.|(?!\1).)*)\1/g)) {
        const key = text.replace(/\\(.)/g, '$1');
        if (!(key in PT) && !alike.includes(key)) missing.push(`${f}: ${key}`);
      }
    }
  assert.deepEqual([bare, missing], [[], []]);
});

// (a page that takes everything and shows nothing)
const nothing = new Proxy(function () {}, {
  get: (_, k) => (k === Symbol.toPrimitive ? () => 0 : k === Symbol.iterator ? [][k].bind([]) : k === 'length' ? 0 : k === 'then' ? undefined : nothing),
  set: () => true,
  apply: () => nothing,
  construct: () => nothing,
});
const stop = new Error('written');
/** The panel as it is written, before it is put on the page. */
async function written(run) {
  let html = '';
  await (async () => run((mode, title, body) => { html = body; throw stop; }))().catch((e) => { if (e !== stop) throw e; });
  return html;
}

test('the names a PDF gives its pages are text, wherever they stand', async () => {
  Object.assign(globalThis, { document: nothing, window: globalThis, location: new URL('https://folio.test/') });
  await import('../js/shelf.js'); // (first: the modules lean on one another)
  const { UI } = await import('../js/ui.js');
  const BAD = '"><img src=x onerror="alert(1)">';
  const meta = { id: 'b', title: 'A book', pages: 3, spread: 1, look: {}, nums: { labels: [BAD, BAD, BAD] }, outline: [{ title: 'One', page: 1, depth: 0 }] };
  const app = { shelves: [], metas: [] };
  const ui = { clothTiles: () => '', kinds: () => '' };
  const reader = { isOpen: true, meta, s: 1, d: { Wp: 1, Hp: 1 }, pageHere: () => 1, pageName: () => BAD };
  const back = { setAttribute() {} };
  globalThis.document = { getElementById: () => back };
  UI.prototype.setFinger.call(ui, BAD);
  const all = [
    back.innerHTML,
    await written((openPanel) => UI.prototype.openDetails.call({ ...ui, app: { ...app, reader: { isOpen: false } }, openPanel }, meta)),
    await written((openPanel) => UI.prototype.openDetails.call({ ...ui, app: { ...app, reader }, openPanel }, meta)),
    await written((openPanel) => UI.prototype.openBook.call({ ...ui, app: { ...app, reader }, searched: reader, openPanel })),
  ];
  for (const [i, html] of all.entries()) {
    assert.ok(html.includes('&quot;&gt;&lt;img'), `${i}: it is there`);
    assert.ok(!html.includes('"><img src=x'), `${i}: as text`);
  }
});
