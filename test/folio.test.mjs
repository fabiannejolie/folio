// The dictionary, the encyclopedia and the AI on the site: the Durable Object of worker/folio.js.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import worker from '../worker/index.js';
import { Folio } from '../worker/folio.js';

const SITE = 'https://folio.test';
/** A Durable Object's storage, as far as it is used, over Node's SQLite. */
const storage = () => {
  const db = new DatabaseSync(':memory:');
  return { sql: { exec: (q, ...p) => { const rows = p.length || /^\s*SELECT/.test(q) ? db.prepare(q).all(...p) : (db.exec(q), []); return { toArray: () => rows }; } } };
};
const site = () => {
  const folio = new Folio({ storage: storage() }, {});
  const env = { FOLIO: { idFromName: (n) => n, get: () => folio } };
  return (path, { method = 'GET', body, headers = { 'x-folio': '1' } } = {}) => worker.fetch(new Request(`${SITE}/api/${path}`, { method, headers, body: body && JSON.stringify(body) }), env);
};

test('the key is taken in Settings, kept, and never given back; the library itself stays on Drive', async () => {
  const ask = site();
  const before = await (await ask('estado')).json();
  assert.deepEqual([before.acervo, before.ia.pronta], [false, false]);
  const put = await ask('ia', { method: 'PUT', body: { chave: 'a-key-of-mine' } });
  assert.equal(put.status, 200);
  const after = await (await ask('estado')).text();
  assert.ok(JSON.parse(after).ia.pronta && !after.includes('a-key-of-mine'));
});

test('only Folio itself may change things', async () => {
  const res = await site()('ia', { method: 'PUT', body: { chave: 'a-key-of-mine' }, headers: {} });
  assert.equal(res.status, 403);
});

test('a conversation comes in pieces and is remembered', async (t) => {
  const ask = site();
  await ask('ia', { method: 'PUT', body: { chave: 'a-key-of-mine' } });
  t.mock.method(globalThis, 'fetch', async () => new Response('data: {"choices":[{"delta":{"content":"Olá"}}]}\n\ndata: [DONE]\n\n'));
  const res = await ask('conversa', { method: 'POST', body: { id: 'conv-123', livro: 'b1', pergunta: 'Quem é?' } });
  assert.equal(res.headers.get('content-type'), 'text/event-stream; charset=utf-8');
  assert.equal(await res.text(), 'data: {"t":"Olá"}\n\ndata: {"fim":true}\n\n');
  const said = await (await ask('conversas/conv-123')).json();
  assert.deepEqual(said.mensagens.map((m) => m.texto), ['Quem é?', 'Olá']);
  assert.equal((await (await ask('conversas?livro=b1')).json())[0].n, 2);
});

test('an error says what it is', async () => {
  const res = await site()('nothing-here');
  assert.equal(res.status, 404);
  assert.deepEqual(await res.json(), { erro: 'it does not exist' });
});
