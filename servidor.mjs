// O servidor do Folio: entrega o aplicativo e guarda o acervo (servidor/banco.mjs). Sem dependências, só o Node 22+.
//   node servidor.mjs            abre em http://localhost:8795
//   PORTA=…  PASTA=…             outra porta, outra pasta para o acervo
// Atende só este computador. Para usar no celular, publique a porta na sua rede do Tailscale (SERVER.md).
import { createHash } from 'node:crypto';
import { createReadStream, existsSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { dirname, extname, join, normalize, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Banco } from './servidor/banco.mjs';
import { rotasDaIA } from './servidor/ia.mjs';

const RAIZ = dirname(fileURLToPath(import.meta.url));
try {
  process.loadEnvFile(join(RAIZ, '.env'));
} catch {
  /* sem .env */
}
const PORTA = +process.env.PORTA || 8795;
const PASTA = process.env.PASTA || join(RAIZ, 'dados');
const banco = new Banco(PASTA);
const CONFIG = join(PASTA, 'config.json');
const ia = rotasDaIA(banco, {
  ler() {
    try {
      return existsSync(CONFIG) ? JSON.parse(readFileSync(CONFIG, 'utf8')) : {};
    } catch (e) {
      console.error('config.json', e.message);
      return {};
    }
  },
  gravar: (c) => writeFileSync(CONFIG, JSON.stringify(c, null, 2), { mode: 0o600 }),
});

const TIPO = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8', '.webmanifest': 'application/manifest+json; charset=utf-8', '.wasm': 'application/wasm', '.png': 'image/png', '.webp': 'image/webp',
  '.jpg': 'image/jpeg', '.svg': 'image/svg+xml', '.woff2': 'font/woff2', '.ttf': 'font/ttf', '.txt': 'text/plain; charset=utf-8', '.tsv': 'text/plain; charset=utf-8',
};
// só isto sai daqui: o acervo e o servidor não são arquivos do site
const PUBLICO = /^(?:index\.html|manifest\.webmanifest|(?:css|js|fonts|icons|assets|vendor|voz)\/.+)$/;

const falha = (status, msg) => Object.assign(new Error(msg), { status });
export async function corpo(req, max = 64e6) {
  const partes = [];
  let n = 0;
  for await (const p of req) {
    n += p.length;
    if (n > max) throw falha(413, 'too large');
    partes.push(p);
  }
  try {
    return JSON.parse(Buffer.concat(partes).toString('utf8') || '{}');
  } catch {
    throw falha(400, 'this is not JSON');
  }
}
const json = (res, dados, status = 200) => {
  res.writeHead(status, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' });
  res.end(JSON.stringify(dados));
};

/** O service worker sai com a lista e a versão do que está na pasta agora: mudou um arquivo, o aplicativo se atualiza. */
function serviceWorker() {
  const cru = readFileSync(join(RAIZ, 'sw.js'), 'utf8');
  const velhos = JSON.parse(cru.match(/const FILES = (\[.*?\]);/s)[1]);
  const lista = new Set(velhos.filter((f) => f === './' || existsSync(join(RAIZ, f))));
  const anda = (p) => {
    for (const e of readdirSync(join(RAIZ, p), { withFileTypes: true })) e.isDirectory() ? anda(`${p}/${e.name}`) : lista.add(`${p}/${e.name}`);
  };
  anda('js');
  for (const f of ['voz/worker.js', 'voz/tokens.js', 'voz/en/voice.js']) if (existsSync(join(RAIZ, f))) lista.add(f);
  const h = createHash('sha1').update(cru);
  for (const f of lista) if (f !== './') h.update(f + readHash(f));
  return cru.replace(/const VERSION = '.*?';/, `const VERSION = '${h.digest('hex').slice(0, 12)}';`).replace(/const FILES = \[.*?\];/s, `const FILES = ${JSON.stringify([...lista])};`);
}
const readHash = (f) => {
  const s = statSync(join(RAIZ, f));
  return `${s.size}.${s.mtimeMs}`;
};

/** Manda um arquivo, inteiro ou um pedaço. */
function mandar(req, res, caminho, tipo, extra = {}) {
  const { size, mtimeMs } = statSync(caminho);
  const etag = `"${size.toString(36)}-${Math.round(mtimeMs).toString(36)}"`;
  const cab = { 'content-type': tipo, 'cache-control': 'no-cache', etag, 'accept-ranges': 'bytes', ...extra };
  if (req.headers['if-none-match'] === etag) return res.writeHead(304, cab).end();
  const m = /^bytes=(\d*)-(\d*)$/.exec(req.headers.range || '');
  let de = 0;
  let ate = size - 1;
  if (m && (m[1] || m[2])) {
    de = m[1] ? +m[1] : Math.max(0, size - +m[2]);
    ate = m[1] && m[2] ? Math.min(+m[2], size - 1) : size - 1;
    if (de > ate) return res.writeHead(416, { 'content-range': `bytes */${size}` }).end();
    res.writeHead(206, { ...cab, 'content-length': ate - de + 1, 'content-range': `bytes ${de}-${ate}/${size}` });
  } else res.writeHead(200, { ...cab, 'content-length': size });
  if (req.method === 'HEAD' || !size) return res.end();
  // (quem pediu pode desistir no meio: o arquivo tem que ser solto, senão no Windows ninguém mais o troca)
  const lido = createReadStream(caminho, { start: de, end: ate });
  lido.on('error', () => res.destroy()).pipe(res);
  res.on('close', () => lido.destroy());
}

async function api(req, res, url) {
  const { pathname: p, searchParams: s } = url;
  // (um site qualquer aberto no navegador não consegue mandar este cabeçalho para cá: só o próprio Folio muda o acervo)
  if (req.method !== 'GET' && req.method !== 'HEAD' && req.headers['x-folio'] !== '1') throw falha(403, 'only Folio may change the library');
  if (p === '/api/estado') return json(res, { ok: true, seq: banco.seq, pasta: PASTA, quantos: Object.fromEntries(banco.q.quantos.all().map((r) => [r.tipo, r.n])), ia: ia.estado() });
  if (p === '/api/mudancas' && req.method === 'GET') return json(res, banco.mudancas(+s.get('desde') || 0, s.get('aparelho')));
  if (p === '/api/mudancas' && req.method === 'POST') {
    const { itens, aparelho, visto } = await corpo(req);
    if (!Array.isArray(itens) || typeof aparelho !== 'string') throw falha(400, 'the items are missing');
    return json(res, banco.receber(itens, { aparelho, visto: +visto || 0 }));
  }
  const arq = /^\/api\/arquivos\/([^/]+)\/(pdf|capa|propria|origem|linhas)$/.exec(p);
  if (arq) {
    const id = decodeURIComponent(arq[1]);
    if (req.method === 'PUT') {
      await banco.guardar(id, arq[2], req);
      return json(res, { ok: true, bytes: banco.tamanho(id, arq[2]) });
    }
    const c = banco.caminho(id, arq[2]);
    if (!existsSync(c)) throw falha(404, 'it is not here');
    return mandar(req, res, c, { pdf: 'application/pdf', capa: 'image/jpeg', propria: 'image/jpeg', linhas: TIPO['.json'], origem: 'application/octet-stream' }[arq[2]]);
  }
  if (await ia.rota(req, res, url, { json, corpo, falha })) return;
  throw falha(404, 'it does not exist');
}

const servidor = createServer(async (req, res) => {
  try {
    // (só atende pelo nome que tem: assim um endereço de fora apontado para cá não lê o acervo)
    const nome = (req.headers.host || '').replace(/:\d+$/, '').toLowerCase();
    if (!/^(?:localhost|127\.0\.0\.1|\[::1\])$|\.ts\.net$/.test(nome)) throw falha(421, 'unknown address');
    const url = new URL(req.url, 'http://folio');
    if (url.pathname.startsWith('/api/')) return await api(req, res, url);
    if (req.method !== 'GET' && req.method !== 'HEAD') throw falha(405, 'this is read only');
    if (url.pathname === '/sw.js') {
      res.writeHead(200, { 'content-type': TIPO['.js'], 'cache-control': 'no-cache' });
      return res.end(serviceWorker());
    }
    const pede = decodeURIComponent(url.pathname).replace(/^\/+/, '') || 'index.html';
    const rel = normalize(pede).split(sep).join('/');
    const c = join(RAIZ, rel);
    if (!PUBLICO.test(rel) || rel.includes('..') || !existsSync(c) || !statSync(c).isFile()) throw falha(404, 'it does not exist');
    return mandar(req, res, c, TIPO[extname(c)] || 'application/octet-stream');
  } catch (e) {
    if (!e.status) console.error(new Date().toISOString(), req.method, req.url, e);
    if (res.headersSent) return res.destroy();
    json(res, { erro: e.status ? e.message : 'the server stumbled' }, e.status || 500);
  }
});
servidor.requestTimeout = 0; // (um PDF grande pode demorar a subir)
servidor.on('error', (e) => {
  console.error(e.code === 'EADDRINUSE' ? `A porta ${PORTA} já está em uso: o Folio já deve estar aberto em http://localhost:${PORTA}` : e);
  process.exit(1);
});
servidor.listen(PORTA, '127.0.0.1', () => {
  console.log(`Folio em http://localhost:${PORTA}  ·  acervo em ${PASTA}`);
  ia.retomar();
});
