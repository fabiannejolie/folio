// The AI asks Gemini, by its OpenAI-compatible address; here a stand-in answers.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { rotasDaIA } from '../servidor/ia.mjs';

async function ask(answer) {
  const asked = [];
  const google = createServer(async (req, res) => {
    let body = '';
    for await (const p of req) body += p;
    asked.push({ url: req.url, key: req.headers.authorization, body: JSON.parse(body) });
    const [status, said] = answer;
    res.writeHead(status, { 'content-type': 'application/json' }).end(JSON.stringify(said));
  });
  await new Promise((ok) => google.listen(0, '127.0.0.1', ok));
  const dir = mkdtempSync(join(tmpdir(), 'folio-ia-'));
  writeFileSync(join(dir, 'config.json'), JSON.stringify({ chave: 'a-key-of-mine', url: `http://127.0.0.1:${google.address().port}/v1beta/openai/` }));
  const ia = rotasDaIA({ palavra: () => null, guardarPalavra: () => {} }, dir);
  let got;
  try {
    await ia.rota({ method: 'POST' }, {}, new URL('http://x/api/palavra'), { json: (_, x) => (got = x), corpo: async () => ({ palavra: 'casa', frase: 'A casa caiu.' }) });
  } finally {
    google.close();
  }
  return { got, asked, estado: ia.estado() };
}

test('a word is asked of Gemini, as Gemini understands it', async () => {
  const { got, asked, estado } = await ask([200, { choices: [{ message: { content: '{"sentido":"moradia"}' } }] }]);
  assert.equal(got.sentido, 'moradia');
  assert.equal(estado.modelo, 'gemini-3.5-flash-lite');
  const [{ url, key, body }] = asked;
  assert.deepEqual([url, key, body.model, body.reasoning_effort], ['/v1beta/openai/chat/completions', 'Bearer a-key-of-mine', 'gemini-3.5-flash-lite', 'low']);
  assert.ok(!('thinking' in body)); // (DeepSeek's own; Gemini refuses what it doesn't know)
});

test('a key Google does not accept says so', async () => {
  await assert.rejects(ask([400, [{ error: { message: 'API key not valid. Please pass a valid API key.' } }]]), /refused the key/);
});
