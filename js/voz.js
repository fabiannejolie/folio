// Leitura em voz alta, em português ou em inglês, conforme o livro. A voz roda neste aparelho (voz/worker.js: tiny-voca-ptbr,
// da SemFence, e tiny-voca, de Muhammed Nazeem); nada do livro sai daqui.
// O texto é partido em frases que atravessam linhas, hífens e páginas; a que está sendo lida fica marcada no papel, a
// página vira sozinha, e um toque em qualquer frase leva a leitura para lá.
import { LANG, tr } from './i18n.js';
import * as store from './store.js';

const ABREV = /(?:^|[\s("“‘—])(?:dr|dra|prof|profa|sr|sra|srta|srs|sras|av|r|tel|obs|etc|ex|exa|exma|exmo|ilmo|v|vs|nº|n|núm|pág|págs|p|pp|cap|caps|art|arts|fig|figs|vol|ed|org|cf|séc|d|dna|st|sto|sta|pe|fr|gen|cel|cap|ten|sgt|jr|a\.c|d\.c|i\.e|e\.g|op|cit|al|[A-ZÀ-Ý])\.$/iu;
const ABREV_EN = /(?:^|[\s("“‘—])(?:mr|mrs|ms|messrs|mme|mlle|dr|prof|rev|hon|st|mt|capt|col|gen|lt|sgt|maj|gov|sen|rep|jr|sr|esq|vs|v|etc|viz|vol|vols|ch|pp|p|fig|figs|ed|eds|cf|op|cit|al|ca|inc|ltd|co|i\.e|e\.g|a\.m|p\.m|b\.c|a\.d|[A-HJ-Z])\.$/iu;
const FIM = /[.!?…]["'”’»)\]]*$/u;
const LONGA = 340; // letras: uma frase maior que isto é lida em pedaços

// a chamada de uma nota (maus.¹¹) e o número com que a nota começa
const CHAMADA = /(?<=\p{Ll}[.,;:!?…”"’»)]{0,3})\d{1,3}(?=$|[\s.,;:!?)”"»])/gu;
const DENOTA = /^\s*(?:\d{1,3}|[*†‡]{1,3})(?=[\s.)]|$|\p{L})[.)]?\s*/u;

const SONUMERO = /^[\W_]*\d{1,4}[\W_]*$/;

const semNumero = (l) => l.toLowerCase().replace(/[\d\W_]+/gu, ' ').trim();

/** As frases de um livro, página por página, a partir do texto que text.js leu. */
export class Frases {
  constructor(text) {
    this.text = text;
    this.mem = new Map();
    this.cab = new Map();
    this.comNotas = true;
    this.abrev = ABREV;
    this.corre = new Set(); // páginas que trazem no alto o título que corre, miúdo, com o número ao lado
    this.rodape = new Map(); // página → letra em que começam as notas de rodapé (Infinity: não há)
  }

  /** As abreviaturas são as desta língua. */
  naLingua(l) {
    const abrev = l === 'en' ? ABREV_EN : ABREV;
    if (abrev === this.abrev) return;
    this.abrev = abrev;
    this.mem.clear();
  }

  linhas(n) {
    const s = this.text.pages && this.text.pages[n - 1];
    if (!s) return s == null ? null : [];
    const out = [];
    let a = 0;
    for (const l of s.split('\n')) {
      if (l.trim()) out.push({ a, b: a + l.length, t: l });
      a += l.length + 1;
    }
    return out;
  }

  /** Onde começam as notas de rodapé: linhas de letra menor no fim da página, com um número. undefined: ainda não se sabe. */
  notas(n) {
    if (this.rodape.has(n)) return this.rodape.get(n);
    if (!this.text.words) return Infinity;
    const t = this.text.words(n);
    if (!t) {
      // (uma página que não se deixa ler não segura a leitura)
      this.pedidas ||= new Map();
      if (!this.pedidas.has(n)) this.pedidas.set(n, Date.now());
      if (Date.now() - this.pedidas.get(n) > 5000) this.rodape.set(n, Infinity);
      return this.rodape.get(n);
    }
    const ls = t.lines.map((l) => ({ a: l.a, h: l.h, t: t.str.slice(l.a, l.b).trim() })).filter((l) => l.t).sort((p, q) => p.a - q.a);
    if (ls.length > 4 && SONUMERO.test(ls[1].t)) {
      const hs = ls.slice(2).map((l) => l.h).sort((a, b) => a - b);
      if (ls[0].h < 0.92 * hs[hs.length >> 1]) this.corre.add(n);
    }
    while (ls.length && /^[\W_]*\d{0,4}[\W_]*$/.test(ls[ls.length - 1].t)) ls.pop();
    let r = Infinity;
    const fim = ls.slice(-3).map((l) => l.h).sort((a, b) => a - b)[Math.min(1, ls.length - 1)];
    let i = ls.length;
    while (i > 0 && ls[i - 1].h < 1.07 * fim) i--;
    if (i > 0 && i < ls.length && ls[i - 1].h > 1.07 * fim && ls.slice(i).some((l) => !SONUMERO.test(l.t) && DENOTA.test(l.t)) && ls.slice(0, i).filter((l) => /\p{Ll}{2}/u.test(l.t)).length > 1) r = ls[i].a; // (só um título em cima: é a abertura de um capítulo)
    this.rodape.set(n, r);
    return r;
  }

  /** As linhas de texto de uma página: sem o número e sem o título que se repete no alto ou no pé. null: ainda não lida. n + 0,5: as notas de rodapé dela. */
  corpo(n) {
    if (this.cab.has(n)) return this.cab.get(n);
    const de = this.notas(Math.floor(n));
    if (de === undefined) return null;
    if (n % 1) {
      const l = this.linhas(Math.floor(n));
      return l && l.filter((x) => x.a >= de && !/^[\W_]*\d{1,4}[\W_]*$/.test(x.t));
    }
    let ls = this.linhas(n);
    if (!ls) return null;
    ls = ls.filter((x) => x.a < de);
    const perto = [];
    let falta = false;
    for (const d of [-4, -3, -2, -1, 1, 2, 3, 4]) {
      if (n + d < 1 || n + d > this.text.meta.pages) continue;
      const l = this.linhas(n + d);
      if (!l) falta = true;
      else for (const x of [...l.slice(0, 2), ...l.slice(-2)]) perto.push(semNumero(x.t));
    }
    const fora = (l, i) => {
      if (!i && this.corre.has(n)) return true;
      if (i > 1 && i < ls.length - 2) return false;
      const t = l.t.trim();
      if (/^[\W_]*(?:\d{1,4}|[ivxlc]{1,7})[\W_]*$/iu.test(t)) return true;
      const c = semNumero(t);
      return c.length > 2 && t.length < 90 && perto.filter((x) => x === c).length >= 2;
    };
    const out = ls.filter((l, i) => !fora(l, i));
    if (!falta) this.cab.set(n, out);
    return out;
  }

  /** A página n começa no meio de uma frase da anterior? */
  continua(n) {
    if (n % 1) return false;
    const a = this.corpo(n - 1);
    const b = this.corpo(n);
    if (!a || !b || !a.length || !b.length) return false;
    const fim = a[a.length - 1].t.trimEnd();
    if (/[-\u00ad\u2010¬]$/.test(fim)) return true;
    return !FIM.test(fim) && /^[^\p{L}\p{N}]*\p{Ll}/u.test(b[0].t);
  }

  /** As frases que começam na página n: [{ texto, segs: [{ page, a, b }], fimDeParagrafo }]. null: ainda não lida. */
  de(n) {
    if (n % 1 && !this.comNotas) return [];
    if (this.mem.has(n)) return this.mem.get(n);
    const nota = n % 1 > 0;
    if (n < 1 || Math.floor(n) > this.text.meta.pages) return [];
    const mine = this.corpo(n);
    if (!mine) return null;
    if (!nota && n > 1 && !this.corpo(n - 1)) return null; // (ela pode começar no meio de uma frase)
    if (!nota && n < this.text.meta.pages && !this.corpo(n + 1)) return null; // (a última pode ir até lá)
    let i0 = 0;
    let pula = n > 1 && this.continua(n);
    // letras seguidas, e de onde cada uma veio
    let txt = '';
    const de = []; // [página, letra]
    const cortes = new Set(); // aqui acaba um parágrafo ou título
    const larg = mine.map((l) => l.t.trim().length).sort((a, b) => a - b);
    const cheia = larg[Math.floor(larg.length * 0.7)] || 60;
    const por = (page, ls, so) => {
      for (let i = 0; i < ls.length; i++) {
        const l = ls[i];
        const fora = new Set();
        const pule = (m) => { for (let k = 0; k < m[0].length; k++) fora.add(m.index + k); };
        for (const m of l.t.matchAll(CHAMADA)) pule(m);
        if (nota && DENOTA.test(l.t)) cortes.add(txt.length), pule(DENOTA.exec(l.t));
        const hif = /\p{L}[-\u00ad\u2010¬]$/u.test(txt) && /^\p{Ll}/u.test(l.t);
        if (hif) {
          txt = txt.slice(0, -1);
          de.pop();
        } else if (txt && !/\s$/.test(txt)) {
          txt += ' ';
          de.push(null);
        }
        for (let k = 0; k < l.t.length; k++) {
          if (fora.has(k)) continue;
          if (l.t[k] === '\u00ad' && k < l.t.length - 1) continue;
          txt += l.t[k];
          de.push([page, l.a + k]);
        }
        const t = l.t.trim();
        const prox = ls[i + 1];
        const curta = t.length < 0.72 * cheia;
        if (prox && curta && (FIM.test(t) || (!/[,;\-–—\u00ad]$/.test(t) && /^[^\p{L}\p{N}]*[\p{Lu}\p{N}]/u.test(prox.t)))) cortes.add(txt.length);
        if (so && FIM.test(t) && achaFim(txt, txt.length, this.abrev)) return;
      }
    };
    por(Math.floor(n), mine, false);
    const minhas = txt.length;
    // a última frase segue pela página seguinte até acabar
    for (let m = n + 1; !nota && m <= this.text.meta.pages && this.continua(m) && m < n + 4; m++) {
      const ls = this.corpo(m);
      if (!ls) return null;
      por(m, ls, true);
      if (FIM.test(txt.trimEnd())) break;
    }
    const out = [];
    const fecha = (a, b, par) => {
      while (a < b && /\s/.test(txt[a])) a++;
      while (b > a && /\s/.test(txt[b - 1])) b--;
      if (a >= b || a >= minhas) return;
      if (pula) {
        pula = false; // (esse pedaço é da página anterior)
        this.antes ||= new Map();
        this.antes.set(n, b);
        return;
      }
      if (!/[\p{L}\p{N}]/u.test(txt.slice(a, b))) return;
      const segs = [];
      for (let i = a; i < b; i++) {
        const d = de[i];
        if (!d) continue;
        const s = segs[segs.length - 1];
        if (s && s.page === d[0]) s.b = d[1] + 1;
        else segs.push({ page: d[0], a: d[1], b: d[1] + 1, i: i - a });
      }
      if (segs.length) out.push({ texto: txt.slice(a, b), segs, par });
    };
    for (let i = 0; i < txt.length; i++) {
      const par = cortes.has(i + 1);
      let fim = par;
      if (!fim && /[.!?…]/.test(txt[i])) {
        let j = i + 1;
        while (j < txt.length && /["'”’»)\].!?…]/.test(txt[j])) j++;
        if (j >= txt.length || (/\s/.test(txt[j]) && achaFim(txt, j, this.abrev))) {
          i = j - 1;
          fim = true;
        }
      }
      if (!fim && i - i0 > LONGA && /[;:—]/.test(txt[i]) && /\s/.test(txt[i + 1] || ' ')) fim = true;
      if (!fim && i - i0 > 1.5 * LONGA && /,/.test(txt[i])) fim = true;
      if (fim) {
        fecha(i0, i + 1, par || cortes.has(i + 1));
        i0 = i + 1;
        if (i0 >= minhas) break;
      }
    }
    if (i0 < minhas) fecha(i0, txt.length, true);
    if (this.text.ready || n + 5 <= this.text.done) this.mem.set(n, out);
    return out;
  }

  /** A frase que passa pela letra i da página n: { p, k } (página onde começa, qual é). */
  em(n, i) {
    if (n % 1 === 0 && i >= this.notas(n)) {
      const l = this.de(n + 0.5);
      if (!l) return null;
      const k = l.findIndex((f) => i < f.segs[0].b);
      if (l.length) return { p: n + 0.5, k: k < 0 ? l.length - 1 : k };
    }
    const fs = this.de(n);
    if (!fs) return null;
    for (let k = 0; k < fs.length; k++) {
      const s = fs[k].segs.find((x) => x.page === n);
      if (s && i < s.b) {
        if (i >= s.a || k > 0 || !this.continua(n)) return { p: n, k };
        break;
      }
    }
    for (let p = n - 1; p >= Math.max(1, n - 3); p--) {
      const a = this.de(p);
      const l = a && a[a.length - 1];
      if (l && l.segs.some((x) => x.page === n && i >= x.a && i < x.b)) return { p, k: a.length - 1 };
      if (l) break;
    }
    return fs.length ? { p: n, k: fs.length - 1 } : null;
  }

  /** A frase d adiante (ou atrás, d < 0) de { p, k }. null: o livro acabou; undefined: essa página ainda está sendo lida. */
  ao({ p, k }, d) {
    const fim = this.text.meta.pages;
    k += d;
    for (;;) {
      const fs = this.de(p);
      if (!fs) return undefined;
      if (k >= 0 && k < fs.length) return { p, k };
      if (k >= fs.length) {
        k -= fs.length;
        p += 0.5; // (as notas de rodapé vêm depois da página)
        if (p > fim + 0.5) return null;
      } else {
        p -= 0.5;
        if (p < 1) return null;
        const a = this.de(p);
        if (!a) return undefined;
        k += a.length;
      }
    }
  }
  frase(at) {
    const fs = at && this.de(at.p);
    return fs ? fs[at.k] : null;
  }
}
/** Depois do ponto antes de j começa mesmo outra frase? */
function achaFim(txt, j, abrev) {
  const antes = txt.slice(Math.max(0, j - 14), j);
  if (/\.$/.test(antes) && abrev.test(antes)) return false;
  const c = txt.slice(j).trimStart()[0];
  return c === undefined || !/\p{Ll}/u.test(c); // (“Aqui venta?”, perguntou.: segue a mesma)
}

// ------------------------------------------------------------------ em que língua
export const LINGUAS = [
  { id: 'pt', nome: 'Português' },
  { id: 'en', nome: 'English' },
];
const MIUDAS = {
  pt: /(?<!\p{L})(?:que|não|nao|uma|um|os|as|com|para|por|mas|ele|ela|seu|sua|foi|era|do|da|dos|das|ao|é|em|se)(?!\p{L})/gu,
  en: /(?<!\p{L})(?:the|and|of|to|was|that|he|she|with|his|her|for|it|you|not|in|is|had|at|by|my)(?!\p{L})/gu,
};
/** O texto das páginas em volta de p (as que já foram lidas). */
function emVolta(paginas, p) {
  let t = '';
  for (let d = 0; d < 40 && t.length < 12000; d++) for (const n of d ? [p + d, p - d] : [p]) t += ` ${(paginas && paginas[n - 1]) || ''}`;
  return t.toLowerCase();
}
/** Letras que nenhuma das vozes conhece: árabe, grego, russo, chinês… */
function outrasLetras(paginas, p) {
  const t = emVolta(paginas, p);
  const todas = (t.match(/\p{L}/gu) || []).length;
  return todas > 40 && (t.match(/\p{Script=Latin}/gu) || []).length < todas / 2;
}
/** Pelas palavras miúdas; com poucas, a língua da interface. */
export function linguaDe(paginas, p) {
  const t = emVolta(paginas, p);
  const [pt, en] = ['pt', 'en'].map((l) => (t.match(MIUDAS[l]) || []).length);
  if (pt + en < 6) return /^pt/.test(LANG) ? 'pt' : 'en';
  return en > pt ? 'en' : 'pt';
}

// ------------------------------------------------------------------ a voz
export const VOZES = [
  { id: 0, nome: tr('Female') },
  { id: 1, nome: tr('Male') },
];
export const VELOCIDADES = [0.8, 0.9, 1, 1.15, 1.3, 1.5, 1.75, 2];
const ADIANTE = 5; // frases prontas à frente da que se ouve
const PAUSA = { frase: 0.2, par: 0.5 };
const CHAVE = 'folio.voz';

export class Voz {
  constructor(app) {
    this.app = app;
    this.aberta = false; // a leitura está à mão (a barra aparece, um toque numa frase vai para ela)
    this.tocando = false;
    this.pronta = false;
    this.fila = []; // { at, f, id, audio, node, t0, t1 }
    this.at = null; // a frase que se ouve: { p, k }
    this.vez = 0; // muda quando a fila recomeça: o que era de antes não vale mais
    this.seguir = true;
    this.op = { voz: 0, vel: 1, notas: true, ...lido() };
    this.fimEm = 0; // desligar às
  }

  mudar(op) {
    Object.assign(this.op, op);
    try {
      localStorage.setItem(CHAVE, JSON.stringify(this.op));
    } catch {
      /* só não fica lembrado */
    }
    if ('notas' in op && this.frases) this.frases.comNotas = op.notas;
    // (estava numa nota que não se quer mais ouvir: segue pelo texto)
    if (this.at && 'notas' in op && !op.notas && this.at.p % 1) this.at = this.frases.ao({ p: this.at.p, k: -1 }, 1) || this.at;
    if (this.at && ('voz' in op || 'vel' in op || 'notas' in op)) this.ir(this.at, this.tocando);
    this.avisar();
  }

  avisar() {
    this.app.ui.syncVoz();
  }

  get reader() {
    return this.app.reader;
  }

  // ---------------------------------------------------------------- a língua
  /** A do livro aberto: a que a pessoa escolheu para ele, ou a que o texto mostra. p: por perto desta página. */
  naLingua(p) {
    const { meta, text } = this.reader;
    const l = meta.falaEm || (this.sabida && this.sabida.livro === meta.id ? this.sabida.l : linguaDe(text.pages, Math.floor(p)));
    this.sabida = { livro: meta.id, l };
    if (l !== this.lingua) {
      if (this.worker) this.worker.terminate();
      this.worker = this.carga = null;
      this.pronta = false;
      this.feito = this.dizendo = null;
      this.lingua = l;
    }
    this.frases.naLingua(l);
  }

  /** Escolhida para este livro. */
  mudarLingua(l) {
    const { meta } = this.reader;
    if (!this.at || l === this.lingua) return;
    const { page, a } = this.frases.frase(this.at).segs[0];
    const nota = this.at.p % 1;
    meta.falaEm = l;
    store.putBook(meta).catch((e) => console.warn('voz', e));
    this.limpar();
    this.naLingua(page);
    // (as frases podem ter mudado: a que passa pela mesma letra)
    this.ir((!nota && this.frases.em(page, a)) || this.at, this.tocando);
  }

  // ---------------------------------------------------------------- o modelo
  carregar() {
    return (this.carga ||= new Promise((ok, erro) => {
      const w = (this.worker = new Worker(new URL('../voz/worker.js', import.meta.url), { type: 'module' }));
      w.onmessage = ({ data }) => {
        if (w !== this.worker) return;
        if (data.type === 'status') {
          this.dizendo = data.text;
          this.feito = data.progress ?? null;
          this.avisar();
        } else if (data.type === 'ready') {
          this.pronta = true;
          this.dizendo = null;
          ok();
          this.avisar();
        } else if (data.type === 'done') this.chegou(data);
        else if (data.type === 'error') {
          if (data.id == null) erro(new Error(data.message));
          else this.chegou({ id: data.id, audio: null });
        }
      };
      w.onerror = (e) => erro(new Error(e.message || tr('the voice did not open')));
      w.postMessage({ type: 'load', lang: this.lingua });
    }).catch((e) => {
      console.error('voz', e);
      this.carga = null;
      this.dizendo = null;
      this.app.ui.toast(tr('Could not load the voice: ') + e.message, 6000);
      this.fechar();
      throw e;
    }));
  }

  somAberto() {
    if (!this.ctx) {
      if (navigator.audioSession) navigator.audioSession.type = 'playback'; // (no iPhone: toca com a chave no silencioso)
      this.ctx = new (window.AudioContext || window.webkitAudioContext)();
      this.saida = this.ctx.createGain();
      this.saida.connect(this.ctx.destination);
    }
    return this.ctx.resume().catch(() => {});
  }

  // ---------------------------------------------------------------- começar, parar, ir a um lugar
  /** Abre a leitura no lugar onde se está (ou onde ela tinha parado, se for nesta página). */
  abrir() {
    const r = this.reader;
    if (!r.isOpen || !r.text) return;
    this.somAberto(); // (tem de ser no toque)
    r.text.hurry();
    this.livro = r.meta;
    this.frases = this.frases && this.frases.text === r.text ? this.frases : new Frases(r.text);
    this.frases.comNotas = this.op.notas;
    this.aberta = true;
    if (r.tool) r.setTool(r.tool);
    if (this.lingua && this.sabida.livro === r.meta.id) this.carregar().catch(() => {});
    this.avisar();
    this.esperar(() => {
      if (r.text.empty) {
        this.app.ui.toast(tr('This book is a scan without text: there is nothing to read aloud'), 5000);
        return this.fechar(), true;
      }
      const aqui = this.visiveis();
      if (outrasLetras(r.text.pages, aqui[0] || 1)) {
        this.app.ui.toast(tr('The voice only reads Portuguese and English'), 5000);
        return this.fechar(), true;
      }
      const parou = r.meta.voz;
      let at = parou && aqui.includes(parou.page) ? this.frases.em(parou.page, parou.a) : null;
      for (const p of aqui) {
        if (at) break;
        const fs = this.frases.de(p);
        if (!fs) return false;
        if (fs.length) at = { p, k: 0 };
      }
      if (!at) {
        const prox = this.frases.ao({ p: aqui[aqui.length - 1] || 1, k: -1 }, 1);
        if (prox === undefined) return false;
        at = prox;
      }
      if (at) this.ir(at);
      else this.fechar();
      return true;
    });
  }

  /** Tenta de novo enquanto o livro ainda está sendo lido. */
  esperar(fn) {
    clearTimeout(this.esperaT);
    if (!this.aberta || fn()) return;
    this.esperaT = setTimeout(() => this.esperar(fn), 200);
  }

  fechar() {
    if (!this.aberta) return;
    this.guardar();
    this.aberta = this.tocando = false;
    clearTimeout(this.esperaT);
    this.limpar();
    this.at = this.hover = null;
    this.fimEm = 0;
    if (this.ctx) this.ctx.suspend();
    this.reader.pintar && this.reader.isOpen && this.reader.pintar();
    if (navigator.mediaSession) navigator.mediaSession.playbackState = 'none';
    this.avisar();
  }

  alternar() {
    if (!this.aberta) return this.abrir();
    if (this.tocando) this.pausar();
    else this.continuar();
  }
  pausar() {
    this.tocando = false;
    this.ctx.suspend();
    this.guardar();
    this.avisar();
  }
  continuar() {
    if (!this.at) return;
    this.tocando = true;
    this.somAberto();
    this.encher();
    this.avisar();
  }

  /** Lê a partir desta frase. */
  ir(at, tocar = true) {
    this.limpar();
    if (!this.lingua || this.sabida.livro !== this.reader.meta.id) {
      // (com as abreviaturas da outra língua as frases daquela página podem ser outras)
      const f = at.p % 1 ? null : this.frases.frase(at);
      this.naLingua(at.p);
      at = (f && this.frases.em(f.segs[0].page, f.segs[0].a)) || at;
    }
    this.at = at;
    this.tocando = tocar;
    this.seguir = true;
    this.vista = 0;
    if (tocar) this.somAberto();
    this.encher();
    this.mostrar();
    this.avisar();
    this.app.invalidate();
  }
  pular(d) {
    if (!this.at) return;
    // (passada a primeira metade de uma frase, "anterior" volta ao começo dela)
    if (d < 0 && this.agora && this.ctx.currentTime - this.agora.t0 > 2.5) return this.ir(this.at, this.tocando);
    const at = this.frases.ao(this.at, d);
    if (at) this.ir(at, this.tocando);
  }

  /** Um toque (ou clique) numa letra de uma página: a leitura vai para essa frase. Verdade se havia uma. */
  daqui(page, i) {
    if (!this.aberta) {
      this.abrir();
      clearTimeout(this.esperaT);
    }
    this.esperar(() => {
      const at = this.frases.em(page, i);
      if (!at) return this.frases.de(page) !== null;
      this.ir(at);
      return true;
    });
    return true;
  }

  limpar() {
    this.vez++;
    for (const x of this.fila) if (x.node) x.node.onended = null, x.node.stop();
    this.fila = [];
    this.agora = null;
    this.ate = 0;
  }

  // ---------------------------------------------------------------- a fila
  encher() {
    if (!this.at || !this.aberta) return;
    let ult = this.fila.length ? this.fila[this.fila.length - 1].at : null;
    while (this.fila.length < ADIANTE) {
      const at = ult ? this.frases.ao(ult, 1) : this.at;
      if (at === undefined) {
        clearTimeout(this.enchT);
        this.enchT = setTimeout(() => this.encher(), 300);
        break;
      }
      if (!at) break;
      const f = this.frases.frase(at);
      const x = { at, f, id: `${this.vez}:${at.p}:${at.k}` };
      this.fila.push(x);
      ult = at;
      const { voz, vel } = this.op;
      this.carregar().then(() => x.id.startsWith(`${this.vez}:`) && this.worker.postMessage({ type: 'speak', id: x.id, text: f.texto, voice: voz, speed: vel })).catch(() => {});
    }
  }

  chegou({ id, audio, sampleRate }) {
    const x = this.fila.find((q) => q.id === id);
    if (!x) return;
    x.pronto = true;
    if (audio && audio.length) {
      x.audio = this.ctx.createBuffer(1, audio.length, sampleRate);
      x.audio.copyToChannel(audio, 0);
    }
    this.marcar();
  }

  /** Põe no relógio do som as frases prontas, uma depois da outra. */
  marcar() {
    for (const x of this.fila) {
      if (x.t0 != null) continue;
      if (!x.pronto) break;
      x.t0 = Math.max(this.ate || 0, this.ctx.currentTime + 0.06);
      x.t1 = x.t0;
      if (x.audio) {
        x.node = this.ctx.createBufferSource();
        x.node.buffer = x.audio;
        x.node.connect(this.saida);
        x.node.start(x.t0);
        x.t1 = x.t0 + x.audio.duration;
      }
      this.ate = x.t1 + (x.f.par ? PAUSA.par : PAUSA.frase) / this.op.vel;
    }
  }

  /** A cada quadro: que frase se ouve, e em que página. */
  passo() {
    if (!this.aberta || !this.ctx) return;
    if (!this.reader.isOpen || this.reader.meta !== this.livro) return this.fechar();
    if (!this.tocando) return;
    if (this.fimEm && Date.now() > this.fimEm) {
      this.fimEm = 0;
      this.app.ui.toast(tr('Reading paused by the timer'), 4000);
      return this.pausar();
    }
    const t = this.ctx.currentTime;
    let i = -1;
    this.fila.forEach((x, k) => x.t0 != null && t >= x.t0 - 0.02 && (i = k));
    if (i >= 0) {
      const x = this.fila[i];
      if (x !== this.agora) {
        this.agora = x;
        this.at = x.at;
        this.fila.splice(0, i);
        this.encher();
        this.mostrar();
        this.avisar();
        if (!((this.conta = (this.conta || 0) + 1) % 8)) this.guardar();
      }
      if (this.fila.length === 1 && x.pronto && t > x.t1 + 0.4 && this.frases.ao(x.at, 1) === null) {
        this.app.ui.toast(tr('End of the book'), 3000);
        return this.fechar();
      }
      // qual página: a frase pode começar numa e acabar noutra
      const { segs, texto } = x.f;
      const onde = ((t - x.t0) / Math.max(0.1, x.t1 - x.t0)) * texto.length;
      let page = segs[0].page;
      for (const s of segs) if (s.i <= onde) page = s.page;
      this.acompanhar(page);
    }
  }

  guardar() {
    const s = this.at && this.frases.frase(this.at);
    if (!s || !this.livro) return;
    this.livro.voz = { page: s.segs[0].page, a: s.segs[0].a };
    store.putBook(this.livro).catch(() => {});
  }

  // ---------------------------------------------------------------- na página
  visiveis() {
    const r = this.reader;
    if (r.solo) return [r.pageHere()];
    const { left, right } = r.spreadPages();
    return [left, right].filter(Boolean);
  }

  /** A página segue a leitura, a não ser que se tenha ido olhar outra. */
  acompanhar(page) {
    const r = this.reader;
    if (r.phase !== 'reading' || r.flights.length || r.fan || r.gesture) return;
    if (this.visiveis().includes(page)) {
      this.vista = page;
      if (!this.seguir) {
        this.seguir = true;
        this.avisar();
      }
      return;
    }
    if (!this.seguir) return;
    if (this.vista === page) {
      this.seguir = false; // (estava aqui e quem lê foi embora: a voz continua, a página não puxa de volta)
      this.avisar();
      return;
    }
    this.vista = page;
    const s = r.spreadWith(page);
    if (s === r.s + 1 && !r.solo) r.next();
    else if (r.solo && page === r.pageHere() + 1) r.next();
    else r.goToSpread(s, r.sideWith(page));
  }
  voltar() {
    const s = this.at && this.frases.frase(this.at);
    if (!s) return;
    this.seguir = true;
    this.vista = 0;
    this.acompanhar(s.segs[0].page);
    this.avisar();
  }

  mostrar() {
    this.reader.pintar && this.reader.pintar();
    const ms = navigator.mediaSession;
    if (!ms || !this.livro) return;
    if (this.msLivro !== this.livro.id) {
      this.msLivro = this.livro.id;
      ms.metadata = new MediaMetadata({ title: this.livro.title, artist: this.livro.author || 'Folio' });
      for (const [k, fn] of [['play', () => this.continuar()], ['pause', () => this.pausar()], ['nexttrack', () => this.pular(1)], ['previoustrack', () => this.pular(-1)]]) {
        try {
          ms.setActionHandler(k, fn);
        } catch {
          /* este navegador não tem esse botão */
        }
      }
    }
    ms.playbackState = this.tocando ? 'playing' : 'paused';
  }

  /** O que pintar nas páginas perto: a frase que se ouve e a que está sob o mouse. */
  pintura(por) {
    if (!this.aberta) return;
    const uma = (at, cor) => {
      const f = this.frases && this.frases.frase(at);
      if (f) for (const s of f.segs) por(s.page, s.a, s.b, cor);
    };
    if (this.hover && !(this.at && this.hover.p === this.at.p && this.hover.k === this.at.k)) uma(this.hover, 'sob');
    if (this.at) uma(this.at, 'voz');
  }

  /** O mouse sobre uma letra. */
  sobre(page, i) {
    const at = this.aberta && page ? this.frases.em(page, i) : null;
    const k = at ? `${at.p}:${at.k}` : '';
    if (k === (this.hoverK || '')) return;
    this.hoverK = k;
    this.hover = at;
    this.reader.pintar();
  }
}
function lido() {
  try {
    return JSON.parse(localStorage.getItem(CHAVE)) || {};
  } catch {
    return {};
  }
}
