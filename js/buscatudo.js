// A busca no texto de todos os livros, para o índice da estante. O que já foi lido é procurado num worker; o que nunca foi é
// lido aqui, um livro por vez e só enquanto a busca está aberta: a estante parada não faz nada disto.
import { firstInside, fromOf } from './leaves.js';
import { openBookPdf, ownWorker } from './pdfdoc.js';
import * as store from './store.js';
import { HAN, foldQuery, readPage } from './text.js';
import { putText } from './textstore.js';

/** Letras bastantes para procurar em tudo? (Em chinês, uma já é uma palavra.) */
export const basta = (q) => foldQuery(q).length >= (HAN.test(q) ? 1 : 3);

export class BuscaTudo {
  /** ouve: achou(meta, { n, hits }): um livro que tem; andou(): a situação mudou; novo(): os de antes já não valem. */
  constructor(metas, ouve) {
    // (os que você lê, primeiro)
    this.metas = [...metas].filter((m) => m.pages).sort((a, b) => (b.openedAt || 0) - (a.openedAt || 0));
    Object.assign(this, ouve, { turn: 0, q: '', passou: false, vistos: new Set() });
    this.falta = new Set(); // ids por ler
    this.total = this.lidos = 0;
    this.vazios = new Set();
    this.longe = new Set(); // o arquivo não está neste aparelho
    this.falhou = new Set();
    this.worker = new Worker(new URL('./busca-worker.js', import.meta.url), { type: 'module' });
    this.worker.onmessage = ({ data }) => this.ouvir(data);
    this.worker.onerror = (e) => (console.warn('busca', e.message), (this.passou = true), this.andou());
  }
  de(m) {
    return { id: m.id, pages: m.pages, first: firstInside(fromOf(m)), rtl: !!m.rtl };
  }

  procurar(q) {
    this.q = basta(q) ? q : '';
    this.vistos.clear();
    this.passou = !this.q;
    this.velho = true;
    this.worker.postMessage({ turn: ++this.turn, q: this.q, livros: this.q ? this.metas.map((m) => this.de(m)) : [] });
    if (!this.q) this.limpar();
  }
  limpar() {
    if (this.velho) this.novo();
    this.velho = false;
  }

  ouvir({ turn, id, falta, n, hits, vazio, fim }) {
    if (turn !== this.turn || this.fechada) return;
    this.limpar(); // (só agora: a lista não pisca a cada letra)
    if (fim) {
      this.passou = true;
      this.ler();
    } else if (falta) this.falta.add(id);
    else if (!this.vistos.has(id)) {
      this.vistos.add(id);
      if (vazio) this.vazios.add(id);
      if (n) this.achou(this.metas.find((m) => m.id === id), { n, hits });
    }
    if (fim || n) this.andou();
  }

  /** Os que nunca foram lidos, um a um. */
  async ler() {
    if (this.lendo) return;
    this.lendo = true;
    let worker = null;
    try {
      const aqui = new Set(await store.fileKeys(''));
      const fila = this.metas.filter((m) => this.falta.has(m.id) && aqui.has(m.id));
      for (const id of this.falta) if (!aqui.has(id)) this.longe.add(id);
      this.total = fila.length;
      if (fila.length) worker = ownWorker();
      this.andou();
      for (const m of fila) {
        if (this.fechada) break;
        try {
          const pages = await this.texto(m, worker);
          if (!pages) break; // (fechada no meio)
          await putText(m.id, pages);
          this.falta.delete(m.id);
          if (this.q) this.worker.postMessage({ turn: this.turn, q: this.q, livros: [this.de(m)], um: true });
        } catch (e) {
          console.warn('busca', m.title, e);
          this.falhou.add(m.id);
        }
        this.lidos++;
        this.andou();
      }
    } catch (e) {
      console.warn('busca', e);
    }
    if (worker) worker.destroy();
    if (!this.fechada) this.andou();
  }
  async texto(m, worker) {
    const doc = await openBookPdf(await store.getFile(m.id, true), m, { worker });
    try {
      const pages = [];
      for (let n = 1; n <= m.pages; n++) {
        if (this.fechada) return null;
        pages.push(await readPage(doc, n).then((p) => p.str, () => ''));
      }
      return pages;
    } finally {
      doc.destroy();
    }
  }

  fechar() {
    this.fechada = true;
    this.worker.terminate();
  }
}
