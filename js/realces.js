// O que vive sobre as páginas abertas além da tinta: a frase que se ouve, as notas escritas, os links e os QR codes. Tudo
// é pintado no papel (ink.js, `realces`) e responde a um toque. Misturado ao Reader (reader.js).
import { tr } from './i18n.js';
import { notasDe, porNota, tirarNota } from './acervo.js';
import { lerQRs } from './qr.js';
import { boxes, letterAt, plain } from './text.js';

const URLS = /(?:https?:\/\/|www\.)[^\s<>"“”'’]+|[\w.+-]+@[\w-]+(?:\.[\w-]+)+|(?<![\w@./-])(?:[a-z0-9-]+\.)+(?:com|org|net|gov|edu|mil|art|app|io|tv)(?:\.br)?(?:\/[^\s<>"“”'’]*)?(?![\w-])/giu;

/** Só o que é seguro abrir num toque. */
function endereco(s) {
  try {
    const u = new URL(/^[\w.+-]+@[\w.-]+$/.test(s) ? `mailto:${s}` : /^[a-z][\w+.-]*:/i.test(s) ? s : `https://${s}`);
    return /^(?:https?|mailto|tel):$/.test(u.protocol) ? u.href : null;
  } catch {
    return null;
  }
}

export class Realces {
  abrirRealces() {
    this.notas = [];
    this.elos = new Map(); // página → [{ x0, y0, x1, y1, url | page, qr }]
    this.eloSob = null;
    this.recarregarNotas();
    const solta = this.text.onRead(() => {
      if (!this.text.ready) return;
      solta();
      this.reancorar();
    });
  }

  /** As notas como estão guardadas: ao abrir, ou quando outro aparelho as mudou (sync.js). */
  recarregarNotas() {
    const { visit, meta } = this;
    return notasDe(meta.id)
      .then((l) => {
        if (this.visit !== visit) return;
        this.notas = l;
        if (this.text?.ready) this.reancorar(); // (else when the words are read)
        else this.pintar();
      })
      .catch(() => {});
  }

  // =============================================================== a pintura
  /** Refaz o que está pintado nas páginas abertas e nas vizinhas. */
  pintar() {
    if (!this.active || !this.ink || !this.text) return;
    const out = new Map();
    const s = this.fan ? this.fan.s1 : this.s;
    const lo = 2 * s + this.d.from - 3;
    const perto = (n) => n >= lo && n <= lo + 5;
    const caixa = (page, b, cor) => {
      if (!out.has(page)) out.set(page, []);
      out.get(page).push({ x0: b.x0, x1: b.x1, y0: b.y0, y1: b.y1, cor });
    };
    const por = (page, a, b, cor) => {
      if (!perto(page)) return;
      const t = this.text.words(page, () => this.pintar());
      if (t) boxes(t, a, b).forEach((x, i, l) => caixa(page, x, i === l.length - 1 && cor === 'nota' ? 'nota-fim' : cor));
    };
    for (const n of this.notas) if (n.b > n.a) por(n.page, n.a, n.b, 'nota');
    for (const [page, l] of this.elos) if (perto(page)) for (const e of l) if (e.qr) caixa(page, e, e === this.eloSob ? 'qr-sob' : 'qr');
    if (this.eloSob && !this.eloSob.qr) caixa(this.eloSob.em, this.eloSob, 'elo');
    if (this.palavra) por(this.palavra.page, this.palavra.a, this.palavra.b, 'dic');
    if (this.app.voz) this.app.voz.pintura(por);
    this.ink.setRealces(out);
    this.app.invalidate();
  }

  // =============================================================== links e QR codes
  /** Os links das páginas à vista: os do PDF e os endereços escritos no texto. */
  acharElos(n) {
    if (!this.doc || !n || this.elos.has(n)) return;
    const { visit } = this;
    const l = [];
    this.elos.set(n, l);
    const por = (e) => {
      if (this.visit !== visit || l.some((o) => e.x0 < o.x1 && e.x1 > o.x0 && e.y0 < o.y1 && e.y1 > o.y0)) return;
      l.push({ em: n, ...e });
    };
    (async () => {
      const page = await this.doc.getPage(n);
      const vp = page.getViewport({ scale: 1 });
      // (a página cabe na folha como renderPageToCanvas a põe)
      const folha = this.d.Wp / this.d.Hp;
      const own = vp.width / vp.height;
      let [sx, sy, ox, oy] = [1 / vp.width, 1 / vp.height, 0, 0];
      if (own > folha) (sy *= folha / own), (oy = (1 - folha / own) / 2);
      else (sx *= own / folha), (ox = (1 - own / folha) / 2);
      for (const a of await page.getAnnotations()) {
        if (a.subtype !== tr('Link')) continue;
        const [x0, y0, x1, y1] = vp.convertToViewportRectangle(a.rect);
        const c = { x0: ox + Math.min(x0, x1) * sx, x1: ox + Math.max(x0, x1) * sx, y0: oy + Math.min(y0, y1) * sy, y1: oy + Math.max(y0, y1) * sy };
        const url = endereco(a.url || a.unsafeUrl || '');
        if (a.url || a.unsafeUrl) url && por({ ...c, url });
        else if (a.dest) por({ ...c, dest: a.dest });
      }
      const ler = (t) => {
        for (const m of t.str.matchAll(URLS)) {
          const s = m[0].replace(/[.,;:!?)\]}»]+$/, '');
          const url = endereco(s);
          if (url) for (const b of boxes(t, m.index, m.index + s.length)) por({ x0: b.x0, x1: b.x1, y0: b.y0, y1: b.y1, url });
        }
      };
      const t = this.text.words(n, ler);
      if (t) ler(t);
    })().catch(() => {});
  }

  /** A imagem de uma página ficou pronta: há QR codes nela? */
  acharQRs(n, canvas) {
    if ((this.vistosQR ||= new Map()).get(n) === this.visit) return;
    this.vistosQR.set(n, this.visit);
    const { visit } = this;
    lerQRs(canvas)
      .then((qs) => {
        if (this.visit !== visit || !qs.length) return;
        this.acharElos(n);
        const l = this.elos.get(n);
        if (!l) return;
        for (const q of qs) l.push({ em: n, x0: q.x0, x1: q.x1, y0: q.y0, y1: q.y1, qr: q.texto, url: endereco(q.texto) });
        this.pintar();
      })
      .catch(() => {});
  }

  eloEm(hit) {
    const l = hit && this.elos.get(hit.page);
    return (l && l.find((e) => hit.u >= e.x0 - 0.004 && hit.u <= e.x1 + 0.004 && hit.v >= e.y0 - 0.003 && hit.v <= e.y1 + 0.003)) || null;
  }

  async seguirElo(e) {
    if (e.qr) return this.app.ui.mostrarQR(e, this.caixaNaTela(e.em, [e]));
    if (e.url) return void window.open(e.url, '_blank', 'noopener,noreferrer');
    try {
      const d = typeof e.dest === 'string' ? await this.doc.getDestination(e.dest) : e.dest;
      const n = d && (typeof d[0] === 'number' ? d[0] : await this.doc.getPageIndex(d[0])) + 1;
      if (n) this.goToPage(n);
    } catch {
      /* não leva a lugar nenhum */
    }
  }

  // =============================================================== um toque, o mouse por cima
  /** Um toque numa página: abre um link ou uma nota, ou leva a leitura para a frase. Verdade: já respondido. */
  toque(x, y, type, hit = this.hitPage(x, y)) {
    if (this.app.ui.dic && (!hit || !this.text)) return this.app.ui.fecharDicionario();
    if (!hit || this.tool || !this.text) return false;
    if (this.app.ui.dic) return this.app.ui.toqueComDicionario(hit);
    const e = this.eloEm(hit);
    if (e) {
      this.seguirElo(e);
      return true;
    }
    const { voz } = this.app;
    const t = this.text.words(hit.page);
    const at = t && letterAt(t, hit.u, hit.v, 0.55);
    const n = at && this.notaEm(hit.page, at.i);
    if (n && !(voz.aberta && at.i < n.b - 1)) {
      this.app.ui.abrirNota(n);
      return true;
    }
    if (!voz.aberta) return false;
    if (at) return voz.daqui(hit.page, at.i);
    return type === 'mouse' && !!t && hit.uvx < 0.8 && hit.v > 0.08 && hit.v < 0.92; // (entre as linhas: não vira a página)
  }

  /** O mouse por cima: verdade se há ali algo em que clicar. */
  porCima(x, y) {
    if (this.tool || this.fan || this.flights.length || !this.text) return false;
    const hit = this.hitPage(x, y);
    const e = this.eloEm(hit);
    if (e !== this.eloSob) {
      this.eloSob = e;
      this.app.canvas.title = e ? e.qr || (e.url || '').replace(/^mailto:/, '') || tr('Go to the page') : '';
      this.pintar();
    }
    const { voz } = this.app;
    const { dic } = this.app.ui;
    const t = hit && (voz.aberta || dic || this.notas.length) ? this.text.words(hit.page) : null;
    const at = t && letterAt(t, hit.u, hit.v, 0.55);
    if (voz.aberta) voz.sobre(at && !e ? hit.page : null, at && at.i);
    return !!(e || (at && (voz.aberta || dic || this.notaEm(hit.page, at.i))));
  }

  // =============================================================== notas
  notaEm(page, i) {
    return this.notas.find((n) => n.page === page && i >= n.a && i < n.b) || null;
  }

  /** Uma nota nas palavras apanhadas (ainda não guardada: só quando se escreve algo). */
  novaNota(texto = '') {
    const P = this.picked;
    if (!P) return null;
    const n = { id: `n-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 7)}`, livro: this.meta.id, page: P.page, a: P.a, b: P.b, trecho: this.pickedText(), texto, criada: Date.now() };
    return n;
  }
  async guardarNota(n) {
    n.em = Date.now();
    const i = this.notas.findIndex((x) => x.id === n.id);
    if (i < 0) this.notas.push(n);
    else this.notas[i] = n;
    this.notas.sort((a, b) => a.page - b.page || a.a - b.a);
    this.pintar();
    await porNota(n);
  }
  async apagarNota(n) {
    this.notas = this.notas.filter((x) => x.id !== n.id);
    this.pintar();
    await tirarNota(n);
  }

  /** O livro foi composto de novo (outra letra, outro tamanho): as notas voltam para as suas palavras. */
  reancorar() {
    for (const n of this.notas) {
      const s = this.text.pages[n.page - 1] || '';
      if (!n.trecho || plain(s.slice(n.a, n.b)) === n.trecho) continue;
      const achou = this.text.find(n.trecho.slice(0, 90), 400).sort((p, q) => Math.abs(p.n - n.page) - Math.abs(q.n - n.page))[0];
      if (!achou) continue;
      const fim = this.text.find(n.trecho.slice(-60), 400).find((h) => h.n === achou.n && h.b > achou.a);
      Object.assign(n, { page: achou.n, a: achou.a, b: Math.max(achou.b, fim ? fim.b : 0) });
      porNota(n);
    }
    this.pintar();
  }

  /** Umas caixas de uma página como a tela as mostra: { l, r, t, b }, ou null. */
  caixaNaTela(page, cs) {
    const out = { l: Infinity, r: -Infinity, t: Infinity, b: -Infinity };
    for (const c of cs)
      for (const [u, v] of [[c.x0, c.y0], [c.x1, c.y0], [c.x0, c.y1], [c.x1, c.y1]]) {
        const q = this.pagePx(page, u, v);
        if (!q) return null;
        out.l = Math.min(out.l, q[0]);
        out.r = Math.max(out.r, q[0]);
        out.t = Math.min(out.t, q[1]);
        out.b = Math.max(out.b, q[1]);
      }
    return cs.length ? out : null;
  }
  caixaDaNota(n) {
    const t = this.text.words(n.page);
    return t ? this.caixaNaTela(n.page, boxes(t, n.a, n.b)) : null;
  }

  /** As páginas abertas mudaram. */
  mudouDePagina() {
    const l = 2 * this.s + this.d.from - 1;
    if (this.palavra && this.palavra.page !== l && this.palavra.page !== l + 1) this.app.ui.fecharDicionario();
    this.eloSob = null;
    for (const n of [l, l + 1]) {
      if (n < 1 || n > this.d.pages) continue;
      this.text.words(n);
      this.acharElos(n);
    }
    this.pintar();
  }
}
