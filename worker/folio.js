// The dictionary, the encyclopedia and the AI for the site: the same routes as servidor.mjs (servidor/ia.mjs), in one
// Durable Object that keeps the key, the maps, the conversations and the words already looked up. No library here: the
// books stay on the devices and on Google Drive.
import { rotasDaIA } from '../servidor/ia.mjs';

const TABLES = [
  'CREATE TABLE IF NOT EXISTS guarda (chave TEXT PRIMARY KEY, dados TEXT, em INTEGER)',
  'CREATE TABLE IF NOT EXISTS conversas (id TEXT PRIMARY KEY, livro TEXT, titulo TEXT, trecho TEXT, pagina INTEGER, criada INTEGER, em INTEGER)',
  // (the maps still being made: part -1 is what was asked; the others, the pieces of the book and what was read of them)
  'CREATE TABLE IF NOT EXISTS mapeando (livro TEXT, parte INTEGER, dados TEXT, PRIMARY KEY (livro, parte)) WITHOUT ROWID',
  'CREATE TABLE IF NOT EXISTS mensagens (id INTEGER PRIMARY KEY, conversa TEXT, quem TEXT, texto TEXT, em INTEGER)',
];

/** What servidor/ia.mjs asks of a `banco` (servidor/banco.mjs), over the object's own SQLite. */
export function banco(sql) {
  for (const t of TABLES) sql.exec(t);
  const all = (q, ...p) => sql.exec(q, ...p).toArray();
  const get = (chave) => all('SELECT dados, em FROM guarda WHERE chave = ?', chave)[0];
  const put = (chave, dados) => all('INSERT OR REPLACE INTO guarda VALUES (?, ?, ?)', chave, JSON.stringify(dados), Date.now());
  return {
    cofre: { ler: () => JSON.parse(get('config')?.dados || '{}'), gravar: (c) => put('config', c) },
    ler: (tipo, chave) => JSON.parse(get(`${tipo}|${chave}`)?.dados || 'null'),
    por: (tipo, chave, livro, dados) => put(`${tipo}|${chave}`, dados),
    palavra: (p) => {
      const r = get(`palavra|${p}`);
      return r && { ...JSON.parse(r.dados), em: r.em };
    },
    guardarPalavra: (p, dados) => put(`palavra|${p}`, dados),
    pedidosDeMapa: () => all('SELECT livro, dados FROM mapeando WHERE parte = -1').map((r) => ({ livro: r.livro, dados: JSON.parse(r.dados) })),
    partesDoMapa: (livro) => all('SELECT dados FROM mapeando WHERE livro = ? AND parte >= 0 ORDER BY parte', livro).map((r) => JSON.parse(r.dados)),
    guardarParte: (livro, parte, dados) => all('INSERT OR REPLACE INTO mapeando VALUES (?, ?, ?)', livro, parte, JSON.stringify(dados)),
    esquecerMapa: (livro) => all('DELETE FROM mapeando WHERE livro = ?', livro),
    conversas: (livro) => all('SELECT c.*, (SELECT count(*) FROM mensagens m WHERE m.conversa = c.id) AS n FROM conversas c WHERE livro = ? ORDER BY em DESC LIMIT 100', livro),
    conversa: (id) => {
      const [c] = all('SELECT * FROM conversas WHERE id = ?', id);
      return c && { ...c, mensagens: all('SELECT quem, texto, em FROM mensagens WHERE conversa = ? ORDER BY id', id) };
    },
    abrirConversa: ({ id, livro, titulo, trecho, pagina }) => {
      const t = Date.now();
      all('INSERT OR IGNORE INTO conversas VALUES (?, ?, ?, ?, ?, ?, ?)', id, livro, titulo, trecho || null, pagina || null, t, t);
    },
    dizer: (conversa, quem, texto) => {
      const t = Date.now();
      all('INSERT INTO mensagens (conversa, quem, texto, em) VALUES (?, ?, ?, ?)', conversa, quem, texto, t);
      all('UPDATE conversas SET em = ? WHERE id = ?', t, conversa);
    },
    esquecerLivro: (id) => {
      all('DELETE FROM guarda WHERE chave = ?', `mapa|${id}`);
      all('DELETE FROM mapeando WHERE livro = ?', id);
      all('DELETE FROM mensagens WHERE conversa IN (SELECT id FROM conversas WHERE livro = ?)', id);
      all('DELETE FROM conversas WHERE livro = ?', id);
    },
    apagarConversa: (id) => {
      all('DELETE FROM mensagens WHERE conversa = ?', id);
      all('DELETE FROM conversas WHERE id = ?', id);
    },
  };
}

const fail = (status, message) => Object.assign(new Error(message), { status });
const answer = (data, status = 200) => Response.json(data, { status, headers: { 'cache-control': 'no-store' } });

async function body(request, max = 32e6) {
  const text = await request.text();
  if (text.length > max) throw fail(413, 'too large');
  try {
    return JSON.parse(text || '{}');
  } catch {
    throw fail(400, 'this is not JSON');
  }
}

/** The routes write to a Node response: this one turns into a Response as soon as its head is written. */
function response(ready) {
  const enc = new TextEncoder();
  const listeners = [];
  let writer;
  const res = {
    writeHead(status, headers) {
      const { readable, writable } = new TransformStream();
      writer = writable.getWriter();
      writer.closed.catch(() => listeners.forEach((f) => f())); // (the reader gave up)
      const { 'content-length': _, ...rest } = headers;
      ready(new Response(readable, { status, headers: rest }));
    },
    write(x) {
      writer.write(typeof x === 'string' ? enc.encode(x) : x).catch(() => {});
    },
    end(x) {
      if (x !== undefined) res.write(x);
      writer.close().catch(() => {});
    },
    on: (event, f) => event === 'close' && listeners.push(f),
  };
  return res;
}

export class Folio {
  constructor(ctx) {
    const store = banco(ctx.storage.sql);
    this.store = store;
    this.ia = rotasDaIA(store, store.cofre);
    this.ia.retomar();
  }

  fetch(request) {
    const url = new URL(request.url);
    return new Promise((ready) => {
      const res = response(ready);
      const json = (_, data) => ready(answer(data));
      const go = async () => {
        // (another site in the browser can't send this header here: only Folio itself changes things)
        if (request.method !== 'GET' && request.headers.get('x-folio') !== '1') throw fail(403, 'only Folio may change the library');
        if (url.pathname === '/api/estado') return json(res, { ok: true, acervo: false, ia: this.ia.estado() });
        const book = request.method === 'DELETE' && /^\/api\/livros\/([^/]+)$/.exec(url.pathname);
        if (book) return this.store.esquecerLivro(decodeURIComponent(book[1])), json(res, { ok: true });
        if (!(await this.ia.rota(request, res, url, { json, corpo: (_, max) => body(request, max) }))) throw fail(404, 'it does not exist');
      };
      go().catch((e) => {
        if (!e.status) console.error(request.method, url.pathname, e);
        ready(answer({ erro: e.status ? e.message : 'the server stumbled' }, e.status || 500));
      });
    });
  }
}
