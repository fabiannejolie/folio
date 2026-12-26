// Livros digitalizados. Duas coisas, cada uma pode ser desligada:
//   · muitos têm duas páginas do livro em cada página do PDF: aqui viram duas de verdade (o arquivo não muda; `comoLivro`
//     mostra ao resto do programa um documento com as páginas já separadas: texto, marcas, busca e voz nem percebem);
//   · a sombra preta da lombada, a borda do vidro, fios e o verso transparecendo saem da imagem (`limpar`).
//
// meta.escan = { v, limpa, dupla: { em: [[página do PDF, onde fica a lombada 0…1]], sos: [páginas que são uma só] } | null,
//   podia: a dupla que há mesmo que esteja desligada }
import { tr } from './i18n.js';
export const ESCAN_V = 2;

const LARGA = 1.12; // largura/altura a partir da qual uma página do PDF pode ter duas do livro
const meio = (l) => [...l].sort((a, b) => a - b)[l.length >> 1];

// ------------------------------------------------------------------ que livro é este
/** Quanto da página é uma imagem só (0 … 1). */
async function retrato(page) {
  const { fnArray, argsArray } = await page.getOperatorList();
  const vp = page.getViewport({ scale: 1 });
  let m = [1, 0, 0, 1, 0, 0];
  const pilha = [];
  let maior = 0;
  let letras = 0;
  for (let i = 0; i < fnArray.length; i++) {
    const f = fnArray[i];
    const a = argsArray[i];
    if (f === 10) pilha.push(m);
    else if (f === 11) m = pilha.pop() || m;
    else if (f === 12) m = [m[0] * a[0] + m[2] * a[1], m[1] * a[0] + m[3] * a[1], m[0] * a[2] + m[2] * a[3], m[1] * a[2] + m[3] * a[3], 0, 0];
    else if (f === 74 && a && a[0]) pilha.push(m), (m = [m[0] * a[0][0] + m[2] * a[0][1], m[1] * a[0][0] + m[3] * a[0][1], m[0] * a[0][2] + m[2] * a[0][3], m[1] * a[0][2] + m[3] * a[0][3], 0, 0]);
    else if (f === 75) m = pilha.pop() || m;
    else if (f === 83 || f === 85 || f === 86) maior = Math.max(maior, Math.abs(m[0] * m[3] - m[1] * m[2]) / (vp.width * vp.height));
    else if (f === 44) letras++;
  }
  return { maior, letras };
}

function cinza(canvas, w) {
  const h = Math.max(8, Math.round((w * canvas.height) / canvas.width));
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const x = c.getContext('2d', { willReadFrequently: true });
  x.imageSmoothingQuality = 'high';
  x.drawImage(canvas, 0, 0, w, h);
  const px = x.getImageData(0, 0, w, h).data;
  const L = new Uint8Array(w * h);
  for (let i = 0; i < L.length; i++) L[i] = (px[i * 4] * 77 + px[i * 4 + 1] * 151 + px[i * 4 + 2] * 28) >> 8;
  return { L, w, h, px };
}

/** Onde fica a lombada numa imagem com duas páginas: 0…1, null (não parece haver) ou undefined (página vazia). */
export function lombada(canvas) {
  const { L, w, h } = cinza(canvas, 480);
  const papel = [...L].sort((a, b) => a - b)[Math.floor(L.length * 0.8)];
  const col = new Float32Array(w); // tinta em cada coluna
  const y0 = Math.round(0.04 * h);
  const y1 = Math.round(0.96 * h);
  for (let i = 0; i < w; i++) {
    let k = 0;
    for (let y = y0; y < y1; y++) if (L[y * w + i] < 0.62 * papel) k++;
    col[i] = k / (y1 - y0);
  }
  const media = (a, b) => {
    let s = 0;
    for (let i = Math.max(0, a); i < Math.min(w, b); i++) s += col[i];
    return s / Math.max(1, b - a);
  };
  const a = Math.round(0.4 * w);
  const b = Math.round(0.6 * w);
  const esq = media(Math.round(0.08 * w), Math.round(0.4 * w));
  const dir = media(Math.round(0.6 * w), Math.round(0.92 * w));
  // uma faixa escura de alto a baixo
  const J = Math.round(0.025 * w);
  let melhor = 0;
  let onde = 0;
  for (let i = a; i < b; i++) {
    const s = media(i - (J >> 1), i + (J >> 1) + 1);
    if (s > melhor) (melhor = s), (onde = i);
  }
  if (melhor > 0.22 && melhor > 1.7 * Math.max(esq, dir)) {
    let s = 0;
    let p = 0;
    for (let i = onde - J; i <= onde + J; i++) (s += col[i]), (p += col[i] * i);
    return (p / s + 0.5) / w;
  }
  if (esq < 0.012 && dir < 0.012) return undefined;
  // ou uma faixa sem tinta entre dois blocos de texto (a mais larga)
  let ini = -1;
  let larga = null;
  for (let i = a; i <= b; i++) {
    const vazia = i < b && col[i] < 0.012;
    if (vazia && ini < 0) ini = i;
    if (!vazia && ini >= 0) {
      if (!larga || i - ini > larga[1] - larga[0]) larga = [ini, i];
      ini = -1;
    }
  }
  if (!larga || larga[1] - larga[0] < 0.028 * w || Math.min(esq, dir) < 0.012) return null;
  // (dentro dela, onde a dobra faz sombra; senão, o meio)
  return (larga[0] + larga[1]) / 2 / w;
}

/** Quanto da página é cor de verdade (0 … 1): num gibi ou num livro ilustrado não se mexe. papel: [r, g, b]. */
function cores(px, N, papel) {
  let k = 0;
  for (let i = 0; i < N; i++) {
    const r = px[i * 4] / papel[0];
    const g = px[i * 4 + 1] / papel[1];
    const b = px[i * 4 + 2] / papel[2];
    if (Math.max(r, g, b) - Math.min(r, g, b) > 0.2) k++;
  }
  return k / N;
}
const COLORIDA = 0.06;

/** Olha umas páginas de um PDF: → meta.escan, ou null se não é uma digitalização. desenhar: renderPageToCanvas. */
export async function examinar(doc, desenhar) {
  const N = doc.numPages;
  const amostra = [...new Set([0.08, 0.18, 0.3, 0.42, 0.5, 0.6, 0.7, 0.82, 0.92].map((k) => Math.max(1, Math.min(N, Math.round(1 + k * (N - 1))))))];
  let fotos = 0;
  let vistas = 0;
  for (const n of amostra.filter((_, i) => i % 2 === 0)) {
    const page = await doc.getPage(n);
    const { maior } = await retrato(page);
    vistas++;
    if (maior > 0.7) fotos++;
    if (vistas === 3 && !fotos) return null;
  }
  if (fotos < 0.6 * vistas) return null;
  const out = { v: ESCAN_V, limpa: true, dupla: null };
  let cor = 0;
  const olhadas = amostra.filter((_, i) => i % 2 === 0);
  for (const n of olhadas) {
    const vp = (await doc.getPage(n)).getViewport({ scale: 1 });
    const c = await desenhar(doc, n, 240, Math.round((240 * vp.height) / vp.width));
    const { px, w, h } = cinza(c, 240);
    c.width = c.height = 1;
    // (o papel: o mais claro dela)
    const claros = [...Array(w * h).keys()].sort((a, b) => px[b * 4 + 1] - px[a * 4 + 1]);
    const q = claros[Math.floor(0.15 * claros.length)] * 4;
    if (cores(px, w * h, [0, 1, 2].map((k) => Math.max(60, px[q + k]))) > COLORIDA) cor++;
  }
  if (cor > 0.4 * olhadas.length) out.limpa = false;
  // duas em uma?
  const em = [];
  let sim = 0;
  let nao = 0;
  for (const n of amostra) {
    const page = await doc.getPage(n);
    const vp = page.getViewport({ scale: 1 });
    if (vp.width / vp.height < LARGA) {
      nao++;
      continue;
    }
    const c = await desenhar(doc, n, 480, Math.round((480 * vp.height) / vp.width));
    const x = lombada(c);
    c.width = c.height = 1;
    if (x === undefined) continue;
    if (x === null) nao++;
    else sim++, em.push([n, x]);
  }
  if (sim < 2 && !(sim === 1 && !nao)) return out;
  if (sim < 1.5 * nao) return out;
  // uma medida fora do comum não conta; entre duas, a lombada anda aos poucos
  const m = meio(em.map(([, x]) => x));
  const bons = em.filter(([, x]) => Math.abs(x - m) < 0.03).map(([n, x]) => [n, Math.round(x * 1e4) / 1e4]);
  const sos = [];
  for (let n = 1; n <= N; n++) {
    const vp = (await doc.getPage(n)).getViewport({ scale: 1 });
    if (vp.width / vp.height < LARGA) sos.push(n);
  }
  out.dupla = { em: bons.length ? bons : [[1, m]], sos };
  return out;
}

// ------------------------------------------------------------------ páginas do livro ↔ páginas do PDF
function corte({ em }, n) {
  if (n <= em[0][0]) return em[0][1];
  for (let i = 1; i < em.length; i++) {
    const [a, xa] = em[i - 1];
    const [b, xb] = em[i];
    if (n <= b) return xa + ((xb - xa) * (n - a)) / (b - a);
  }
  return em[em.length - 1][1];
}

/**
 * As páginas do livro, em ordem: { de (página do PDF), x0, w (a parte dela, 0…1) }. avesso: lido da direita para a esquerda; como
 * nos livros que o Folio compõe (textbook.js), a primeira página é então a última da lista, e folhear não muda em nada.
 */
export function partes(dupla, N, avesso = false) {
  const out = [];
  const sos = new Set(dupla ? dupla.sos : []);
  for (let i = 1; i <= N; i++) {
    const n = avesso ? N + 1 - i : i;
    if (!dupla || sos.has(n)) {
      out.push({ de: n, x0: 0, w: 1 });
      continue;
    }
    const c = corte(dupla, n);
    const w = Math.max(c, 1 - c); // (as duas da mesma largura; o que passa da folha vira papel)
    out.push({ de: n, x0: c - w, w, lado: 0 }, { de: n, x0: c, w, lado: 1 });
  }
  // (o livro começa à esquerda, que é a página par; uma digitalização dupla, à direita: se não der, uma folha em branco no fim)
  if (avesso && out.length % 2 !== (out.at(-1).lado === 1 ? 1 : 0)) out.unshift({ de: N, x0: 0, w: 1, vazia: true });
  return out;
}

const por = (obj, novo) =>
  new Proxy(obj, {
    get(o, k) {
      if (k in novo) return novo[k];
      const v = o[k];
      return typeof v === 'function' ? v.bind(o) : v;
    },
    set(o, k, v) {
      if (k in novo) novo[k] = v;
      else o[k] = v;
      return true;
    },
  });

/** O documento como o livro que ele é: as páginas separadas, e a limpeza ligada ou não. */
export function comoLivro(doc, escan) {
  if (!escan || (!escan.dupla && !escan.limpa && !escan.avesso)) return doc;
  const { avesso } = escan;
  if (!escan.dupla && !avesso) return por(doc, { limpa: !!escan.limpa });
  const P = partes(escan.dupla, doc.numPages, avesso);
  const primeira = [];
  P.forEach((p, i) => !p.vazia && (primeira[p.de] = avesso ? i : primeira[p.de] ?? i));
  return por(doc, {
    limpa: !!escan.limpa,
    numPages: P.length,
    // (ao contrário, cada uma diz que número tem; uma dupla não sabe os seus)
    getPageLabels: async () => {
      if (!avesso) return null;
      const l = escan.dupla ? null : await doc.getPageLabels().catch(() => null);
      return P.map((p, i) => (p.vazia ? '' : l ? l[p.de - 1] : String(P.length - i)));
    },
    getPageIndex: async (ref) => primeira[(await doc.getPageIndex(ref)) + 1],
    getPage: async (n) => {
      const p = P[n - 1];
      if (!p) throw new Error(tr('there is no such page'));
      const page = await doc.getPage(p.de);
      return p.vazia ? emBranco(page) : p.w === 1 ? page : metade(page, p);
    },
  });
}

/** Uma folha sem nada, do tamanho desta. */
const emBranco = (page) =>
  por(page, {
    render: () => ({ promise: Promise.resolve(), cancel() {} }),
    getTextContent: async () => ({ items: [], styles: {} }),
    getAnnotations: async () => [],
  });

/** Um PDF que se lê da direita para a esquerda: ele mesmo diz, ou quase tudo o que está escrito nele é árabe ou hebraico. */
export async function daDireita(doc) {
  const v = await doc.getViewerPreferences().catch(() => null);
  if (v && v.Direction === 'R2L') return true;
  const N = doc.numPages;
  let dele = 0;
  let todas = 0;
  for (const n of new Set([0.1, 0.3, 0.5, 0.7, 0.9].map((k) => Math.max(1, Math.round(k * N))))) {
    const { items } = await (await doc.getPage(n)).getTextContent().catch(() => ({ items: [] }));
    const s = items.map((t) => t.str || '').join('');
    dele += (s.match(/[\u0590-\u08ff\ufb1d-\ufdff\ufe70-\ufeff]/g) || []).length;
    todas += (s.match(/\p{L}/gu) || []).length;
  }
  return dele > 60 && dele > 0.6 * todas;
}

function metade(page, { x0, w, lado }) {
  const vista = (op = {}) => {
    const cheia = page.getViewport(op);
    const vp = page.getViewport({ ...op, offsetX: (op.offsetX || 0) - x0 * cheia.width });
    return Object.assign(Object.create(Object.getPrototypeOf(vp)), vp, { width: w * cheia.width });
  };
  const v1 = vista({ scale: 1 });
  const aqui = (x) => x >= 0 && x < v1.width;
  return por(page, {
    getViewport: vista,
    // (o que passa da folha: sem nada nela)
    fora: { e: Math.max(0, -x0 / w), d: Math.max(0, (x0 + w - 1) / w), lombada: lado ? 'e' : 'd' },
    // (a outra metade cai fora da imagem, ou na faixa que paperBeyond cobre; um `clip` aqui o pdf.js não respeita)
    getTextContent: async (op) => {
      const t = await page.getTextContent(op);
      let ult = false;
      const items = t.items.filter((it) => {
        if (!it.transform) return true;
        if (!it.str && !it.width) return ult;
        const [a, b, , , e, f] = it.transform;
        const k = (it.width || 0) / 2 / (Math.hypot(a, b) || 1);
        return (ult = aqui(v1.convertToViewportPoint(e + a * k, f + b * k)[0]));
      });
      return { ...t, items };
    },
    getAnnotations: async (op) =>
      (await page.getAnnotations(op)).filter((a) => a.rect && aqui(v1.convertToViewportPoint((a.rect[0] + a.rect[2]) / 2, (a.rect[1] + a.rect[3]) / 2)[0])),
  });
}

// ------------------------------------------------------------------ a limpeza
const ANALISE = 620; // px de largura em que se procura o que tirar

/** A página como o papel a mostraria: sem lombada, bordas, fios e verso. Muda a imagem. fora: ver `metade`. */
export function limpar(canvas, fora = null, tudo = true) {
  const W = canvas.width;
  const H = canvas.height;
  const { L, w, h, px } = cinza(canvas, Math.min(W, ANALISE));
  const N = w * h;
  const sai = new Uint8Array(N); // o que sai: 1
  if (fora) {
    const a = Math.ceil(fora.e * w + (fora.e ? 1 : 0));
    const b = Math.floor(w - fora.d * w - (fora.d ? 1 : 0));
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (x < a || x >= b) sai[y * w + x] = 1;
  }
  // o papel em cada canto da página: o mais claro (quase) de cada quadro, depois alisado
  const Q = 20;
  const qw = Math.ceil(w / Q);
  const qh = Math.ceil(h / Q);
  const claro = () => {
    const g = new Float32Array(qw * qh * 3).fill(-1);
    for (let j = 0; j < qh; j++)
      for (let i = 0; i < qw; i++) {
        const l = [];
        for (let y = j * Q; y < Math.min(h, (j + 1) * Q); y++) for (let x = i * Q; x < Math.min(w, (i + 1) * Q); x++) if (!sai[y * w + x]) l.push(y * w + x);
        if (l.length < 0.25 * Q * Q) continue;
        l.sort((a, b) => L[b] - L[a]);
        const a = Math.floor(0.05 * l.length);
        const b = Math.max(a + 1, Math.floor(0.45 * l.length));
        for (let k = a; k < b; k++) for (let c = 0; c < 3; c++) g[(j * qw + i) * 3 + c] += px[l[k] * 4 + c];
        for (let c = 0; c < 3; c++) g[(j * qw + i) * 3 + c] = (g[(j * qw + i) * 3 + c] + 1) / (b - a);
      }
    return g;
  };
  const lum = (g, i) => (g[i * 3] < 0 ? -1 : 0.3 * g[i * 3] + 0.59 * g[i * 3 + 1] + 0.11 * g[i * 3 + 2]);
  let g = claro();
  const ls = [...Array(qw * qh).keys()].map((i) => lum(g, i)).filter((v) => v >= 0).sort((a, b) => a - b);
  if (!ls.length) return false;
  const papel = ls[Math.floor(0.7 * ls.length)];
  if (papel < 110) return false; // (uma capa, uma foto: não é papel)

  const doPapel = [0, 1, 2].map((c) => Math.max(60, meio([...Array(qw * qh).keys()].filter((i) => lum(g, i) >= 0.85 * papel).map((i) => g[i * 3 + c])) ?? 245));
  if (cores(px, N, doPapel) > COLORIDA) tudo = false; // (uma página ilustrada: só o que passa da folha)

  // manchas escuras: as que tocam a borda e não vão longe dela, e os fios compridos na margem
  const escuro = new Uint8Array(N);
  let quantos = 0;
  for (let i = 0; i < N; i++) if (sai[i] || L[i] < 0.66 * papel) (escuro[i] = 1), quantos++;
  if (quantos > 0.42 * N) return false;
  const visto = new Uint8Array(N);
  const fila = new Int32Array(N);
  const e = fora ? Math.round(fora.e * w) : 0;
  const d = w - 1 - (fora ? Math.round(fora.d * w) : 0);
  const toca = Math.max(2, Math.round(0.012 * w));
  let tirou = !!(fora && (fora.e || fora.d));
  for (let s = 0; s < N && tudo; s++) {
    if (!escuro[s] || visto[s] || sai[s]) continue;
    let a = 0;
    let b = 0;
    fila[b++] = s;
    visto[s] = 1;
    let [x0, x1, y0, y1] = [w, 0, h, 0];
    let longe = 0;
    while (a < b) {
      const i = fila[a++];
      const x = i % w;
      const y = (i / w) | 0;
      if (x < x0) x0 = x;
      if (x > x1) x1 = x;
      if (y < y0) y0 = y;
      if (y > y1) y1 = y;
      const m = Math.min(x - e, d - x, y, h - 1 - y);
      if (m > longe) longe = m;
      for (let dy = -1; dy <= 1; dy++)
        for (let dx = -1; dx <= 1; dx++) {
          const X = x + dx;
          const Y = y + dy;
          if (X < 0 || Y < 0 || X >= w || Y >= h) continue;
          const k = Y * w + X;
          if (escuro[k] && !visto[k] && !sai[k]) (visto[k] = 1), (fila[b++] = k);
        }
    }
    const lw = x1 - x0 + 1;
    const lh = y1 - y0 + 1;
    const perto = Math.min(x0 - e, d - x1, y0, h - 1 - y1);
    const naLombada = fora && fora.lombada && (fora.lombada === 'e' ? x0 - e : d - x1) < 0.03 * w;
    const borda = (perto <= toca || naLombada) && longe < 0.15 * w;
    const fino = Math.min(lw, lh) <= Math.max(3, 0.014 * w) && b < 3.2 * Math.max(lw, lh);
    const naMargem = Math.max(x1 - e, 0) < 0.07 * w || d - x0 < 0.07 * w || y1 < 0.045 * h || h - 1 - y0 < 0.06 * h;
    const fio = naMargem && fino && Math.max(lw, lh) > (lw > lh ? 0.1 * w : 0.05 * h);
    if (!borda && !fio) continue;
    tirou = true;
    for (let k = 0; k < b; k++) sai[fila[k]] = 2;
  }
  // a sombra em volta de cada mancha vai junto
  if (tirou) {
    const r = Math.max(2, Math.round(0.008 * w));
    const cresce = (passo, max) => {
      for (let y = 0; y < h; y++) {
        let u = -1e9;
        for (let x = 0; x < w; x++) if (sai[y * w + x] === 2) u = x; else if (x - u <= max && !sai[y * w + x]) sai[y * w + x] = 3;
        u = 1e9;
        for (let x = w - 1; x >= 0; x--) if (sai[y * w + x] === 2) u = x; else if (u - x <= max && !sai[y * w + x]) sai[y * w + x] = 3;
      }
      for (let x = 0; x < w; x++) {
        let u = -1e9;
        for (let y = 0; y < h; y++) if (sai[y * w + x] === 2) u = y; else if (y - u <= passo && !sai[y * w + x]) sai[y * w + x] = 3;
        u = 1e9;
        for (let y = h - 1; y >= 0; y--) if (sai[y * w + x] === 2) u = y; else if (u - y <= passo && !sai[y * w + x]) sai[y * w + x] = 3;
      }
    };
    cresce(2, r);
  }

  // o papel sem o que saiu: os quadros vazios ou sombreados demais tomam o dos vizinhos
  g = claro();
  for (let i = 0; i < qw * qh; i++) if (lum(g, i) < 0.72 * papel) g[i * 3] = g[i * 3 + 1] = g[i * 3 + 2] = -1;
  for (let v = 0; v < 60; v++) {
    let falta = false;
    const n = g.slice();
    for (let j = 0; j < qh; j++)
      for (let i = 0; i < qw; i++) {
        const k = (j * qw + i) * 3;
        if (g[k] >= 0) continue;
        let q = 0;
        const s = [0, 0, 0];
        for (const [a, b] of [[i - 1, j], [i + 1, j], [i, j - 1], [i, j + 1]]) {
          if (a < 0 || b < 0 || a >= qw || b >= qh || g[(b * qw + a) * 3] < 0) continue;
          q++;
          for (let c = 0; c < 3; c++) s[c] += g[(b * qw + a) * 3 + c];
        }
        if (q) for (let c = 0; c < 3; c++) n[k + c] = s[c] / q;
        else falta = true;
      }
    g = n;
    if (!falta) break;
  }
  const tom = [0, 1, 2].map((c) => meio([...Array(qw * qh).keys()].filter((i) => lum(g, i) >= 0.85 * papel).map((i) => g[i * 3 + c])) ?? 245);
  // onde há uma figura (muitos meios-tons) não se mexe no fundo
  const foto = new Float32Array(qw * qh);
  for (let j = 0; j < qh; j++)
    for (let i = 0; i < qw; i++) {
      let k = 0;
      let n = 0;
      const p = Math.max(1, lum(g, j * qw + i));
      for (let y = j * Q; y < Math.min(h, (j + 1) * Q); y++)
        for (let x = i * Q; x < Math.min(w, (i + 1) * Q); x++) {
          const v = L[y * w + x] / p;
          if (!sai[y * w + x]) n++, v < 0.84 && v > 0.25 && k++;
        }
      foto[j * qw + i] = n && k / n > 0.5 ? 1 : 0;
    }

  const ctx = canvas.getContext('2d');
  if (tirou) {
    // por cima do que saiu, papel (alisado na borda, com um pouco do grão)
    const c = document.createElement('canvas');
    c.width = w;
    c.height = h;
    const x = c.getContext('2d');
    const im = x.createImageData(w, h);
    for (let y = 0; y < h; y++)
      for (let i = 0; i < w; i++) {
        const k = y * w + i;
        const q = (Math.min(qh - 1, (y / Q) | 0) * qw + Math.min(qw - 1, (i / Q) | 0)) * 3;
        for (let c2 = 0; c2 < 3; c2++) im.data[k * 4 + c2] = g[q + c2] < 0 ? tom[c2] : g[q + c2];
        im.data[k * 4 + 3] = sai[k] ? 255 : 0;
      }
    x.putImageData(im, 0, 0);
    ctx.save();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(c, 0, 0, W, H);
    ctx.restore();
    c.width = c.height = 1;
  }

  if (!tudo) return true;
  // o verso e as sombras: o que é quase papel vira papel
  const im = ctx.getImageData(0, 0, W, H);
  const D = im.data;
  const curva = new Float32Array(1025); // claridade em relação ao papel dali → quanto multiplicar
  for (let i = 0; i <= 1024; i++) {
    const r = i / 1024;
    const t = Math.min(1, Math.max(0, (r - 0.62) / (0.86 - 0.62)));
    curva[i] = r > 0 ? (r + (1 - r) * t * t * (3 - 2 * t)) / r : 1;
  }
  const kx = qw / (W * (qw * Q) / w);
  const ky = qh / (H * (qh * Q) / h);
  const colA = new Int32Array(W);
  const colF = new Float32Array(W);
  for (let x = 0; x < W; x++) {
    const f = Math.min(qw - 1, Math.max(0, x * kx - 0.5));
    colA[x] = Math.min(qw - 2, f | 0);
    if (qw < 2) colA[x] = 0;
    colF[x] = f - colA[x];
  }
  const linha = new Float32Array(qw * 4);
  for (let y = 0; y < H; y++) {
    const f = Math.min(qh - 1, Math.max(0, y * ky - 0.5));
    const j = Math.max(0, Math.min(qh - 2, f | 0));
    const t = f - j;
    for (let i = 0; i < qw; i++) {
      const a = j * qw + i;
      const b = Math.min(qh - 1, j + 1) * qw + i;
      for (let c = 0; c < 3; c++) linha[i * 4 + c] = Math.max(60, g[a * 3 + c] * (1 - t) + g[b * 3 + c] * t);
      linha[i * 4 + 3] = foto[a] * (1 - t) + foto[b] * t;
    }
    for (let x = 0; x < W; x++) {
      const a = colA[x] * 4;
      const b = qw > 1 ? a + 4 : a;
      const u = colF[x];
      const o = (y * W + x) * 4;
      const fig = linha[a + 3] + (linha[b + 3] - linha[a + 3]) * u;
      if (fig > 0.98) continue;
      const pr = linha[a] + (linha[b] - linha[a]) * u;
      const pg = linha[a + 1] + (linha[b + 1] - linha[a + 1]) * u;
      const pb = linha[a + 2] + (linha[b + 2] - linha[a + 2]) * u;
      const r = Math.min(1, (0.3 * D[o] + 0.59 * D[o + 1] + 0.11 * D[o + 2]) / (0.3 * pr + 0.59 * pg + 0.11 * pb));
      const k = curva[(r * 1024) | 0];
      const s = 1 - fig;
      D[o] += (Math.min(255, (D[o] / pr) * k * tom[0]) - D[o]) * s;
      D[o + 1] += (Math.min(255, (D[o + 1] / pg) * k * tom[1]) - D[o + 1]) * s;
      D[o + 2] += (Math.min(255, (D[o + 2] / pb) * k * tom[2]) - D[o + 2]) * s;
    }
  }
  ctx.putImageData(im, 0, 0);
  return true;
}

// ------------------------------------------------------------------ marcas, de um jeito para o outro
/** Leva um ponto da caixa de uma página (u, v) para a página inteira do PDF, e de volta. asp: largura/altura da folha. */
const encaixe = (asp, folha) => (asp > folha ? { sx: 1, ox: 0, sy: folha / asp, oy: (1 - folha / asp) / 2 } : { sx: asp / folha, ox: (1 - asp / folha) / 2, sy: 1, oy: 0 });

/** Marcas e lugares passam das páginas de antes para as de agora ({ dupla, avesso }). formas: largura/altura de cada página do PDF. */
export function mudarPaginas(antes, agora, formas, folhaAntes, folhaAgora) {
  const A = partes(antes.dupla, formas.length, antes.avesso);
  const B = partes(agora.dupla, formas.length, agora.avesso);
  const onde = (p, x) => {
    const a = A[Math.max(1, Math.min(A.length, p)) - 1];
    const cx = a.x0 + x * a.w;
    const l = B.map((b, i) => [b, i + 1]).filter(([b]) => b.de === a.de && !b.vazia);
    return (l.find(([b]) => b.lado === undefined || (b.lado ? cx >= b.x0 : cx < b.x0 + b.w)) || l[0])[1];
  };
  const marcas = (marks) => {
    const out = new Map();
    for (const [p, strokes] of marks) {
      const a = A[p - 1];
      if (!a) continue;
      const ea = encaixe(formas[a.de - 1] * a.w, folhaAntes);
      for (const s of strokes) {
        const us = s.pts.filter((_, i) => i % 2 === 0);
        const mu = (Math.min(...us) + Math.max(...us)) / 2;
        const n = onde(p, (mu - ea.ox) / ea.sx);
        const b = B[n - 1];
        const eb = encaixe(formas[b.de - 1] * b.w, folhaAgora);
        const pts = s.pts.map((q, i) => (i % 2 ? ((q - ea.oy) / ea.sy) * eb.sy + eb.oy : (((q - ea.ox) / ea.sx) * a.w + a.x0 - b.x0) / b.w * eb.sx + eb.ox));
        const k = ((a.w / ea.sx) * eb.sx) / b.w;
        if (!out.has(n)) out.set(n, []);
        out.get(n).push({ ...s, pts, w: s.w * k });
      }
    }
    return out;
  };
  return { pagina: (p) => onde(p, 0.25), marcas, total: B.length };
}
