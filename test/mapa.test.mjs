// The map of a book is read in pieces: what was read is kept, so that a restart or a failure does not pay for it twice.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { Banco } from '../servidor/banco.mjs';
import { rotasDaIA } from '../servidor/ia.mjs';
import { banco as doSite, Folio } from '../worker/folio.js';

const PAGES = Array.from({ length: 6 }, (_, i) => `${i + 1} `.repeat(15000)); // (one piece each)
const wait = async (f) => {
  for (let i = 0; i < 400; i++) {
    const r = await f();
    if (r) return r;
    await new Promise((ok) => setTimeout(ok, 5));
  }
  throw new Error('it never came');
};

/** A stand-in for Gemini: `on(piece)` may hold an answer back or refuse it. */
async function gemini(t) {
  const held = [];
  const g = { asked: [], on: () => 200, never: () => new Promise((ok) => held.push(ok)) };
  const s = createServer(async (req, res) => {
    let body = '';
    for await (const p of req) body += p;
    const said = JSON.parse(body).messages[1].content;
    const piece = said.includes('Episódios:') ? 'all' : +said.match(/\[\[p\. (\d+)\]\]/)[1];
    g.asked.push(piece);
    const status = await g.on(piece);
    const content = piece === 'all' ? '{"sinopse":"fim","temas":[{"nome":"mar","episodios":[0,5]}]}' : `{"episodios":[{"pagina":${piece},"titulo":"ep ${piece}"}]}`;
    res.writeHead(status, { 'content-type': 'application/json' }).end(JSON.stringify({ choices: [{ message: { content } }], usage: { prompt_tokens: 1000, completion_tokens: 100 } }));
  });
  await new Promise((ok) => s.listen(0, '127.0.0.1', ok));
  t.after(async () => {
    g.on = () => 402;
    for (const ok of held) ok(402); // (so that nobody is left asking again)
    await new Promise((ok) => setTimeout(ok, 100));
    s.closeAllConnections();
    s.close();
  });
  g.config = { chave: 'a-key-of-mine', url: `http://127.0.0.1:${s.address().port}` };
  return g;
}

/** The AI as it starts anew, over what the bank kept. */
function start(bank, g) {
  const ia = rotasDaIA(bank, { ler: () => g.config });
  const call = async (method, what, d) => {
    let got;
    await ia.rota({ method }, {}, new URL(`http://x/api/livros/b/${what}`), { json: (_, x) => (got = structuredClone(x)), corpo: async () => d });
    return got;
  };
  return { ia, map: (d) => call('POST', 'analisar', { titulo: 'O mar', paginas: PAGES, lingua: 'pt', ...d }), at: () => call('GET', 'andamento') };
}

/** A Durable Object's SQLite, over Node's. */
const over = (db) => ({ exec: (q, ...p) => { const r = db.prepare(q).all(...p); return { toArray: () => r }; } });

const banks = {
  'at home': (t) => {
    const dir = mkdtempSync(join(tmpdir(), 'folio-'));
    const b = new Banco(dir);
    t.after(() => (b.db.close(), rmSync(dir, { recursive: true, force: true })));
    return b;
  },
  'on the site': (t) => {
    const db = new DatabaseSync(':memory:');
    t.after(() => db.close());
    return doSite(over(db));
  },
};

for (const [where, make] of Object.entries(banks)) {
  test(`${where}: a restart halfway goes on from there, by itself`, async (t) => {
    const g = await gemini(t);
    const bank = make(t);
    g.on = (n) => (n > 3 ? g.never() : 200); // (the server dies with these unanswered)
    const one = start(bank, g);
    await one.map();
    await wait(async () => (await one.at()).andamento.feito === 3 && g.asked.length === 5);
    g.asked = [];
    g.on = () => 200;
    const two = start(bank, g);
    two.ia.retomar();
    const { mapa } = await wait(async () => (await two.at()).mapa && (await two.at()));
    assert.deepEqual(g.asked.sort(), [4, 5, 6, 'all']);
    assert.deepEqual(mapa.episodios.map((e) => e.titulo), PAGES.map((_, i) => `ep ${i + 1}`));
    assert.equal(mapa.custo, Math.round(((7000 * 0.3 + 700 * 2.5) / 1e6) * 1e5) / 1e5); // (what was paid before counts)
    g.asked = [];
    const three = start(bank, g);
    three.ia.retomar();
    assert.equal((await three.at()).andamento, null);
    assert.deepEqual([g.asked, bank.partesDoMapa('b')], [[], []]);
  });

  test(`${where}: after a failure, trying again asks only for what is missing`, async (t) => {
    const g = await gemini(t);
    const bank = make(t);
    g.on = (n) => (n === 'all' ? 402 : 200);
    const one = start(bank, g);
    await one.map();
    await wait(async () => (await one.at()).andamento.erro);
    g.asked = [];
    const two = start(bank, g);
    two.ia.retomar();
    assert.match((await two.at()).andamento.erro, /out of credit/); // (it says so, and spends nothing until asked)
    assert.deepEqual(g.asked, []);
    g.on = () => 200;
    await two.map();
    await wait(async () => (await two.at()).mapa);
    assert.deepEqual(g.asked, ['all']);
  });

  test(`${where}: a book deleted while it is being read stays deleted`, async (t) => {
    const g = await gemini(t);
    const bank = make(t);
    const go = [];
    g.on = (n) => (n > 2 ? new Promise((ok) => go.push(ok)) : 200);
    const { map, at } = start(bank, g);
    await map();
    await wait(() => go.length === 2);
    if (bank.esquecerLivro) bank.esquecerLivro('b');
    else bank.apagarLivro('b', Date.now());
    for (const ok of go) ok(200);
    await wait(async () => !(await at()).andamento);
    await new Promise((ok) => setTimeout(ok, 50));
    assert.deepEqual([(await at()).mapa, bank.partesDoMapa('b'), bank.pedidosDeMapa(), g.asked.length], [null, [], [], 4]);
  });

  test(`${where}: another language is read from the start`, async (t) => {
    const g = await gemini(t);
    g.on = (n) => (n === 'all' ? 402 : 200);
    const { map, at } = start(make(t), g);
    await map();
    await wait(async () => (await at()).andamento.erro);
    g.asked = [];
    await map({ lingua: 'en' });
    await wait(async () => (await at()).andamento.erro);
    assert.equal(g.asked.length, 7);
  });
}

test('a map that kills the server every time is not tried for ever', async (t) => {
  const g = await gemini(t);
  const bank = banks['on the site'](t);
  g.on = g.never;
  await start(bank, g).map();
  let last;
  for (let i = 0; i < 6; i++) (last = start(bank, g)).ia.retomar();
  assert.ok((await last.at()).andamento.erro);
});

test('the site forgets the map and the conversations of a book, and only of that one', async (t) => {
  const db = new DatabaseSync(':memory:');
  t.after(() => db.close());
  const site = new Folio({ storage: { sql: over(db) } });
  for (const id of ['a/1', 'b']) {
    site.store.por('mapa', id, id, { id });
    site.store.abrirConversa({ id: `talk-${id}`, livro: id, titulo: 'x' });
    site.store.dizer(`talk-${id}`, 'voce', 'hello');
  }
  const ask = (method, headers) => site.fetch(new Request('https://x/api/livros/a%2F1', { method, headers }));
  assert.equal((await ask('DELETE')).status, 403); // (another page can't)
  assert.equal(site.store.conversas('a/1').length, 1);
  assert.equal((await ask('DELETE', { 'x-folio': '1' })).status, 200);
  assert.deepEqual([site.store.ler('mapa', 'a/1'), site.store.conversas('a/1'), site.store.conversa('talk-a/1')], [null, [], undefined]);
  assert.deepEqual([site.store.ler('mapa', 'b'), site.store.conversa('talk-b').mensagens.length], [{ id: 'b' }, 1]);
});
