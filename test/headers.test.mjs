import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync, readdirSync } from 'node:fs';

const read = (f) => readFileSync(new URL(`../${f}`, import.meta.url), 'utf8');
const policy = Object.fromEntries(read('_headers').match(/^  Content-Security-Policy: (.+)$/m)[1].trim().split('; ').map((d) => [d.split(' ')[0], d.split(' ').slice(1)]));

test('the site lets in its own importmap, and no other script written in the page', () => {
  const inline = [...read('index.html').matchAll(/<script(?![^>]*\ssrc=)[^>]*>([\s\S]*?)<\/script>/g)].map((m) => `'sha256-${createHash('sha256').update(m[1].replace(/\r\n/g, '\n')).digest('base64')}'`);
  assert.deepEqual(policy['script-src'].filter((s) => s.startsWith("'sha256-")), inline);
  assert.ok(!policy['script-src'].includes("'unsafe-inline'") && !policy['script-src'].includes("'unsafe-eval'"));
  assert.doesNotMatch(read('index.html'), /<[^>]+\son[a-z]+=/);
});

test('the site may reach every host the app talks to, and it is built with the policy', () => {
  const code = readdirSync(new URL('../js', import.meta.url), { recursive: true }).filter((f) => f.endsWith('.js')).map((f) => read(`js/${f.replaceAll('\\', '/')}`)).join('\n');
  const hosts = new Set([...code.matchAll(/https:\/\/[a-z0-9.-]+/g)].map((m) => m[0]));
  assert.deepEqual([...hosts].sort(), policy['connect-src'].filter((s) => s !== "'self'").sort());
  assert.match(read('scripts/web.mjs'), /'_headers'/);
});
