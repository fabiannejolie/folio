import { test } from 'node:test';
import assert from 'node:assert/strict';
import worker from '../worker/index.js';

const env = { GOOGLE_CLIENT_ID: 'id', GOOGLE_CLIENT_SECRET: 'secret' };
const SITE = 'https://folio.test';
const ask = (method, path, headers = {}) => worker.fetch(new Request(SITE + path, { method, headers }), env);
const google = (t, status, body) => t.mock.method(globalThis, 'fetch', async () => Response.json(body, { status }));

test('signing in: only an answer to our own question is taken', async (t) => {
  const start = await ask('GET', '/auth/start');
  const state = new URL(start.headers.get('Location')).searchParams.get('state');
  const [asked] = start.headers.get('Set-Cookie').split(';');
  const net = google(t, 200, { refresh_token: 'long', access_token: 'short' });
  const forged = await ask('GET', '/auth/callback?code=c&state=other', { Cookie: asked });
  assert.equal(net.mock.callCount(), 0);
  assert.ok(!forged.headers.get('Set-Cookie').includes('folio-drive'));
  const res = await ask('GET', `/auth/callback?code=c&state=${state}`, { Cookie: asked });
  assert.equal(res.headers.get('Location'), `${SITE}/`);
  assert.match(res.headers.get('Set-Cookie'), /__Host-folio-drive=long; Path=\/; Max-Age=\d+; HttpOnly; Secure; SameSite=Strict/);
});

test('a token: for our own page only, and never the one that lasts', async (t) => {
  const Cookie = '__Host-folio-drive=long';
  const net = google(t, 200, { access_token: 'short' });
  assert.equal((await ask('POST', '/auth/token', { Cookie })).status, 403);
  assert.equal((await ask('POST', '/auth/token', { Cookie, Origin: 'https://evil.test' })).status, 403);
  assert.equal((await ask('POST', '/auth/token', { Origin: SITE })).status, 401);
  assert.equal(net.mock.callCount(), 0);
  assert.deepEqual(await (await ask('POST', '/auth/token', { Cookie, Origin: SITE })).json(), { token: 'short' });
});

test('access taken back asks for a sign-in; Google being down does not', async (t) => {
  const h = { Cookie: '__Host-folio-drive=long', Origin: SITE };
  const net = google(t, 400, { error: 'invalid_grant' });
  const gone = await ask('POST', '/auth/token', h);
  assert.equal(gone.status, 401);
  assert.match(gone.headers.get('Set-Cookie'), /Max-Age=0/);
  net.mock.mockImplementation(async () => new Response('', { status: 503 }));
  assert.equal((await ask('POST', '/auth/token', h)).status, 502);
});
