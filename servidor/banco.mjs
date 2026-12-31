// O acervo em disco: um SQLite com os livros, as marcações, as notas, os mapas e as conversas, e ao lado dele os
// arquivos (PDF, capa e, nos livros feitos aqui, o texto ou EPUB de origem).
//
// Cada coisa que o leitor guarda é um registro { tipo, chave, livro, dados }. Toda mudança ganha um número (`seq`), e um
// aparelho pede só o que veio depois do último número que viu. Entre duas versões vale a mais nova; mas quem já tinha
// visto a versão guardada sempre pode trocá-la, mesmo com o relógio atrasado.
import { createWriteStream, existsSync, mkdirSync, renameSync, rmSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { pipeline } from 'node:stream/promises';
import { DatabaseSync } from 'node:sqlite';

export const TIPOS = new Set(['livro', 'marca', 'nota', 'mapa', 'ajuste']);
const PARTES = { pdf: '.pdf', capa: '.jpg', propria: '.propria.jpg', origem: '.origem', linhas: '.linhas.json', texto: '.texto.json' };
const ID = /^[\w.:~-]{1,120}$/;

export class Banco {
  constructor(pasta) {
    this.pasta = pasta;
    this.arquivos = join(pasta, 'arquivos');
    this.lixeira = join(pasta, 'lixeira');
    for (const p of [pasta, this.arquivos, this.lixeira]) mkdirSync(p, { recursive: true });
    const db = (this.db = new DatabaseSync(join(pasta, 'folio.db')));
    db.exec(`
      PRAGMA journal_mode = WAL;
      PRAGMA synchronous = NORMAL;
      PRAGMA busy_timeout = 4000;
      CREATE TABLE IF NOT EXISTS registros (
        tipo TEXT NOT NULL, chave TEXT NOT NULL, livro TEXT, dados TEXT,
        em INTEGER NOT NULL, apagado INTEGER NOT NULL DEFAULT 0, aparelho TEXT, seq INTEGER NOT NULL,
        PRIMARY KEY (tipo, chave)
      ) WITHOUT ROWID;
      CREATE INDEX IF NOT EXISTS registros_seq ON registros (seq);
      CREATE INDEX IF NOT EXISTS registros_livro ON registros (livro, tipo);
      CREATE TABLE IF NOT EXISTS conta (nome TEXT PRIMARY KEY, valor INTEGER NOT NULL);
      INSERT OR IGNORE INTO conta VALUES ('seq', 0);
      CREATE TABLE IF NOT EXISTS conversas (
        id TEXT PRIMARY KEY, livro TEXT NOT NULL, titulo TEXT, trecho TEXT, pagina INTEGER, criada INTEGER, em INTEGER
      );
      CREATE TABLE IF NOT EXISTS mensagens (
        id INTEGER PRIMARY KEY, conversa TEXT NOT NULL REFERENCES conversas (id) ON DELETE CASCADE,
        quem TEXT NOT NULL, texto TEXT NOT NULL, em INTEGER
      );
      CREATE INDEX IF NOT EXISTS mensagens_conversa ON mensagens (conversa, id);
      -- os mapas que a IA ainda faz: parte -1 é o pedido; as outras, os trechos do livro e o que já se leu deles
      CREATE TABLE IF NOT EXISTS mapeando (livro TEXT, parte INTEGER, dados TEXT, PRIMARY KEY (livro, parte)) WITHOUT ROWID;
      CREATE TABLE IF NOT EXISTS dicionario (palavra TEXT PRIMARY KEY, dados TEXT, em INTEGER);
      -- para olhar o acervo com qualquer programa de SQLite
      CREATE VIEW IF NOT EXISTS livros AS
        SELECT chave AS id, json_extract(dados, '$.title') AS titulo, json_extract(dados, '$.author') AS autor,
               json_extract(dados, '$.pages') AS paginas, json_extract(dados, '$.shelfName') AS estante,
               datetime(em / 1000, 'unixepoch', 'localtime') AS mudou
        FROM registros WHERE tipo = 'livro' AND apagado = 0;
      CREATE VIEW IF NOT EXISTS notas AS
        SELECT r.chave AS id, l.titulo AS livro, json_extract(r.dados, '$.page') AS pagina,
               json_extract(r.dados, '$.trecho') AS trecho, json_extract(r.dados, '$.texto') AS nota,
               datetime(r.em / 1000, 'unixepoch', 'localtime') AS mudou
        FROM registros r LEFT JOIN livros l ON l.id = r.livro WHERE r.tipo = 'nota' AND r.apagado = 0;
      CREATE VIEW IF NOT EXISTS destaques AS
        SELECT l.titulo AS livro, json_extract(r.dados, '$.page') AS pagina, json_extract(s.value, '$.t') AS trecho
        FROM registros r JOIN json_each(r.dados, '$.strokes') s LEFT JOIN livros l ON l.id = r.livro
        WHERE r.tipo = 'marca' AND r.apagado = 0 AND json_extract(s.value, '$.t') IS NOT NULL;
    `);
    db.exec('PRAGMA foreign_keys = ON');
    const q = (s) => db.prepare(s);
    this.q = {
      seq: q("UPDATE conta SET valor = valor + 1 WHERE nome = 'seq' RETURNING valor"),
      agora: q("SELECT valor FROM conta WHERE nome = 'seq'"),
      um: q('SELECT * FROM registros WHERE tipo = ? AND chave = ?'),
      por: q(`INSERT INTO registros (tipo, chave, livro, dados, em, apagado, aparelho, seq) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
              ON CONFLICT (tipo, chave) DO UPDATE SET livro = excluded.livro, dados = excluded.dados, em = excluded.em,
              apagado = excluded.apagado, aparelho = excluded.aparelho, seq = excluded.seq`),
      desde: q('SELECT * FROM registros WHERE seq > ? AND (aparelho IS NULL OR aparelho <> ?) ORDER BY seq LIMIT 2000'),
      doLivro: q("SELECT tipo, chave FROM registros WHERE livro = ? AND tipo <> 'livro' AND apagado = 0"),
      quantos: q("SELECT tipo, count(*) AS n FROM registros WHERE apagado = 0 GROUP BY tipo"),
    };
  }

  tudo(fn) {
    this.db.exec('BEGIN IMMEDIATE');
    try {
      const r = fn();
      this.db.exec('COMMIT');
      return r;
    } catch (e) {
      this.db.exec('ROLLBACK');
      throw e;
    }
  }

  get seq() {
    return this.q.agora.get().valor;
  }

  ler(tipo, chave) {
    const r = this.q.um.get(tipo, chave);
    return r && !r.apagado ? JSON.parse(r.dados) : null;
  }

  por(tipo, chave, livro, dados, { em = Date.now(), apagado = false, aparelho = null } = {}) {
    this.q.por.run(tipo, chave, livro ?? null, apagado ? null : JSON.stringify(dados), em, apagado ? 1 : 0, aparelho, this.q.seq.get().valor);
  }

  /** O que mudou depois de `desde`, menos o que este mesmo aparelho mandou. */
  mudancas(desde, aparelho) {
    const linhas = this.q.desde.all(desde, aparelho || '');
    const cheio = linhas.length === 2000;
    return {
      seq: cheio ? linhas[linhas.length - 1].seq : this.seq,
      mais: cheio,
      itens: linhas.map(mostrar),
    };
  }

  /** Um aparelho manda o que mudou nele. visto: o último número que ele conhecia. → o que foi recusado, como está aqui. */
  receber(itens, { aparelho, visto = 0 }) {
    const recusados = [];
    this.tudo(() => {
      for (const it of itens) {
        if (!TIPOS.has(it.tipo) || typeof it.chave !== 'string' || it.chave.length > 300) continue;
        const cur = this.q.um.get(it.tipo, it.chave);
        const em = Math.min(Number(it.em) || 0, Date.now() + 60e3);
        if (cur && cur.seq > visto && cur.em > em && cur.aparelho !== aparelho) {
          recusados.push(mostrar(cur));
          continue;
        }
        if (it.tipo === 'livro' && it.apagado) this.apagarLivro(it.chave, em, aparelho);
        else this.por(it.tipo, it.chave, it.livro ?? null, it.dados, { em, apagado: !!it.apagado, aparelho });
      }
    });
    return { seq: this.seq, recusados };
  }

  /** O livro sai com tudo que é dele. Os arquivos vão para a lixeira, não somem. */
  apagarLivro(id, em, aparelho) {
    for (const r of this.q.doLivro.all(id)) this.por(r.tipo, r.chave, id, null, { em, apagado: true, aparelho });
    this.por('livro', id, id, null, { em, apagado: true, aparelho });
    this.db.prepare('DELETE FROM conversas WHERE livro = ?').run(id);
    this.esquecerMapa(id);
    for (const parte of Object.keys(PARTES)) {
      const de = this.caminho(id, parte);
      if (!existsSync(de)) continue;
      if (parte === 'texto') rmSync(de);
      else renameSync(de, join(this.lixeira, `${Date.now()}-${nomeSeguro(id)}${PARTES[parte]}`));
    }
  }

  caminho(id, parte) {
    if (!ID.test(id) || !PARTES[parte]) throw Object.assign(new Error('unknown file'), { status: 400 });
    return join(this.arquivos, nomeSeguro(id) + PARTES[parte]);
  }

  tamanho(id, parte) {
    const c = this.caminho(id, parte);
    return existsSync(c) ? statSync(c).size : null;
  }

  /** Grava um arquivo inteiro ou nada. */
  async guardar(id, parte, entrada) {
    const fim = this.caminho(id, parte);
    const meio = `${fim}.${process.pid}.${Math.random().toString(36).slice(2)}.parte`;
    try {
      await pipeline(entrada, createWriteStream(meio));
      // (no Windows, trocar um arquivo que alguém está lendo falha: espera-se um pouco)
      for (let vez = 0; ; vez++) {
        try {
          renameSync(meio, fim);
          break;
        } catch (e) {
          if (vez > 11 || !/^E(?:PERM|ACCES|BUSY)$/.test(e.code)) throw e;
          await new Promise((ok) => setTimeout(ok, 250));
        }
      }
    } catch (e) {
      rmSync(meio, { force: true });
      throw e;
    }
  }

  // ---------------------------------------------------------------- conversas
  conversas(livro) {
    return this.db
      .prepare('SELECT c.*, (SELECT count(*) FROM mensagens m WHERE m.conversa = c.id) AS n FROM conversas c WHERE livro = ? ORDER BY em DESC LIMIT 100')
      .all(livro);
  }
  conversa(id) {
    const c = this.db.prepare('SELECT * FROM conversas WHERE id = ?').get(id);
    return c && { ...c, mensagens: this.db.prepare('SELECT quem, texto, em FROM mensagens WHERE conversa = ? ORDER BY id').all(id) };
  }
  abrirConversa({ id, livro, titulo, trecho, pagina }) {
    const t = Date.now();
    this.db.prepare('INSERT OR IGNORE INTO conversas VALUES (?, ?, ?, ?, ?, ?, ?)').run(id, livro, titulo, trecho || null, pagina || null, t, t);
  }
  dizer(conversa, quem, texto) {
    const t = Date.now();
    this.db.prepare('INSERT INTO mensagens (conversa, quem, texto, em) VALUES (?, ?, ?, ?)').run(conversa, quem, texto, t);
    this.db.prepare('UPDATE conversas SET em = ? WHERE id = ?').run(t, conversa);
  }
  apagarConversa(id) {
    this.db.prepare('DELETE FROM conversas WHERE id = ?').run(id);
  }

  // ---------------------------------------------------------------- os mapas que a IA ainda faz
  pedidosDeMapa() {
    return this.db.prepare('SELECT livro, dados FROM mapeando WHERE parte = -1').all().map((r) => ({ livro: r.livro, dados: JSON.parse(r.dados) }));
  }
  partesDoMapa(livro) {
    return this.db.prepare('SELECT dados FROM mapeando WHERE livro = ? AND parte >= 0 ORDER BY parte').all(livro).map((r) => JSON.parse(r.dados));
  }
  guardarParte(livro, parte, dados) {
    this.db.prepare('INSERT OR REPLACE INTO mapeando VALUES (?, ?, ?)').run(livro, parte, JSON.stringify(dados));
  }
  esquecerMapa(livro) {
    this.db.prepare('DELETE FROM mapeando WHERE livro = ?').run(livro);
  }

  // ---------------------------------------------------------------- dicionário (o que já foi procurado)
  palavra(p) {
    const r = this.db.prepare('SELECT * FROM dicionario WHERE palavra = ?').get(p);
    return r && { ...JSON.parse(r.dados), em: r.em };
  }
  guardarPalavra(p, dados) {
    this.db.prepare('INSERT OR REPLACE INTO dicionario VALUES (?, ?, ?)').run(p, JSON.stringify(dados), Date.now());
  }
}

const nomeSeguro = (id) => id.replace(/[^\w.-]/g, '_');
const mostrar = (r) => ({ tipo: r.tipo, chave: r.chave, livro: r.livro, em: r.em, apagado: !!r.apagado, dados: r.apagado ? null : JSON.parse(r.dados) });
