// Um artigo da Wikipédia em parágrafos, para ser impresso nas páginas do segundo livro (js/dicpaginas.js): o texto, os títulos
// das partes, as listas e as ligações para outros artigos. Tabelas, notas e referências ficam lá.
const CAB = { 'user-agent': 'FolioLeitor/1.0' };
const LINGUAS = ['pt', 'en'];
const MAX = 60000; // letras de um artigo
const FORA = /\b(?:reference|reflist|mw-references-wrap|references|navbox|metadata|infobox|sidebar|gallery|noprint|mw-editsection|mw-empty-elt|toc|thumb|printfooter|catlinks|stub|ambox|coordinates|geo-nondefault|sistersitebox|portal|mw-cite-backlink|haudio|IPA-audio)\b/;
const TIRA = new Set(['table', 'style', 'script', 'figure', 'math', 'svg', 'audio', 'video', 'noscript']);
const VAZIAS = new Set(['br', 'img', 'hr', 'link', 'meta', 'input', 'wbr', 'source', 'track']);
const FIM = /^(?:Referências|Referência|Notas|Notas e referências|Bibliografia|Ligações externas|Ver também|Leitura adicional|Leituras? recomendadas?|Fontes|References|Notes|Footnotes|Notes and references|Bibliography|Sources|Citations|External links|See also|Further reading|Works cited)$/i;

const ENT = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' };
const solto = (s) => s.replace(/&(?:#x([\da-f]+)|#(\d+)|(\w+));/gi, (t, x, d, n) => (x ? String.fromCodePoint(parseInt(x, 16)) : d ? String.fromCodePoint(+d) : ENT[n] ?? t)).replace(/[\u200b\u200e\u200f\u2060]/g, '').replace(/\u00a0/g, ' ');
const atr = (t, n) => solto((new RegExp(`\\s${n}="([^"]*)"`).exec(t) || [])[1] || '');

/** HTML → [{ h, s }] (título de uma parte) e [{ li, r: [{ s, l, i, b }] }] (parágrafo ou item, em trechos). */
export function lerArtigo(html) {
  const out = [];
  const abertos = [];
  let trechos = [];
  let pula = 0; // fundo, dentro do que fica de fora
  let calado = false; // numa parte que não interessa
  let titulo = 0;
  let li = 0;
  let nota = 0;
  let total = 0;
  let cortado = false;
  const larga = () => {
    const r = [];
    for (const t of trechos) {
      const u = r[r.length - 1];
      if (u && u.l === t.l && u.i === t.i && u.b === t.b) u.s += t.s;
      else r.push({ ...t });
    }
    trechos = [];
    for (const t of r) t.s = t.s.replace(/\s+/g, ' ');
    if (r.length) r[0].s = r[0].s.trimStart();
    const inteiro = r.map((t) => t.s).join('').trim();
    if (!inteiro || calado || cortado) return;
    if (total > MAX) return void (cortado = true);
    total += inteiro.length;
    out.push({ ...(li && { li }), ...(nota && { nota: 1 }), r: r.filter((t) => t.s).map(({ s, l, i, b }) => ({ s, ...(l && { l }), ...(i && { i: 1 }), ...(b && { b: 1 }) })) });
  };
  for (const [t, fim, nome] of html.replace(/<!--[\s\S]*?-->/g, '').matchAll(/<(\/?)([a-zA-Z][\w-]*)[^>]*>|[^<]+|</g)) {
    const tag = nome && nome.toLowerCase();
    if (!tag) {
      if (pula) continue;
      const cima = (k) => abertos.some((x) => x[k]);
      const a = abertos.findLast((x) => x.l);
      trechos.push({ s: solto(t), l: a && a.l, i: cima('i'), b: cima('b') });
      continue;
    }
    if (VAZIAS.has(tag)) {
      if (tag === 'img' && /mwe-math-fallback/.test(t) && pula <= 1) trechos.push({ s: atr(t, 'alt').replace(/^\{\\(?:displaystyle|textstyle)\s*|\}$/g, '') });
      if (tag === 'br' && !pula) trechos.push({ s: ' ' });
      continue;
    }
    if (!fim) {
      if (/\/>$/.test(t)) continue;
      const classe = atr(t, 'class');
      const x = { tag };
      if (pula || TIRA.has(tag) || FORA.test(classe) || /display:\s*none/.test(atr(t, 'style'))) {
        x.pula = 1;
        pula++;
      } else if (/^h[1-6]$/.test(tag)) {
        larga();
        titulo = +tag[1];
      } else if (/^(?:p|div|blockquote|dl|dd|dt)$/.test(tag)) larga();
      else if (/^[uo]l$/.test(tag)) {
        larga();
        x.lista = 1;
        li++;
      } else if (tag === 'li') larga();
      else if (tag === 'a') {
        const alvo = atr(t, 'title');
        if (/href="\/wiki\/[^":]+"/.test(t) && alvo && !/\bnew\b/.test(classe)) x.l = alvo;
      } else if (tag === 'i' || tag === 'em') x.i = 1;
      else if (tag === 'b' || tag === 'strong') x.b = 1;
      if (/\bhatnote\b/.test(classe) && !x.pula) {
        larga();
        x.nota = 1;
        nota++;
      }
      abertos.push(x);
      continue;
    }
    // fecha a última destas que está aberta (e o que ficou aberto dentro dela)
    const k = abertos.findLastIndex((x) => x.tag === tag);
    if (k < 0) continue;
    if (!pula && /^(?:p|div|li|blockquote|dl|dd|dt|ul|ol)$/.test(tag)) larga();
    if (!pula && /^h[1-6]$/.test(tag)) {
      const s = trechos.map((x) => x.s).join('').replace(/\s+/g, ' ').trim();
      trechos = [];
      if (titulo <= 2) calado = FIM.test(s);
      if (s && !calado && !cortado && !FIM.test(s)) out.push({ h: titulo, s });
      titulo = 0;
    }
    for (const x of abertos.splice(k)) {
      if (x.pula) pula--;
      if (x.lista) li--;
      if (x.nota) nota--;
    }
  }
  larga();
  // (um título sem nada debaixo, porque era uma tabela)
  const partes = out.filter((x, n) => !x.h || (out[n + 1] && (!out[n + 1].h || out[n + 1].h > x.h)));
  return { partes, cortado };
}

let livreEm = 0;
async function api(lingua, dados) {
  const falta = Math.ceil((livreEm - Date.now()) / 1000);
  if (falta > 0) throw Object.assign(new Error('Wikipedia asked for a pause'), { espera: falta });
  const r = await fetch(`https://${lingua}.wikipedia.org/w/api.php?${new URLSearchParams({ format: 'json', formatversion: '2', ...dados })}`, { headers: CAB, signal: AbortSignal.timeout(20000) });
  if (r.status === 429 || r.status === 503) {
    const s = Math.min(120, Math.max(5, +r.headers.get('retry-after') || 30));
    livreEm = Date.now() + s * 1000;
    throw Object.assign(new Error('Wikipedia asked for a pause'), { espera: s });
  }
  const j = await r.json();
  if (j.error) throw new Error(j.error.info);
  return j;
}

/** Como um artigo sobre isto pode chamar-se. */
function nomes(t) {
  const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);
  const baixo = t.toLowerCase();
  const cada = baixo.replace(/(^|[\s-])(\p{L})(?=\p{L}{3}|\p{L}\b(?!\s))/gu, (m, a, b) => a + b.toUpperCase());
  return [...new Set([cap(t), cap(baixo), cap(cada)])];
}

/** O artigo com este nome ou, se não há, os que falam disto: { achou, titulo, url, partes, figura } ou { achou: false, parecidas }. */
export async function artigo(termo, lingua, exato = false) {
  const tenta = exato ? [termo] : nomes(termo);
  const { query } = await api(lingua, { action: 'query', titles: tenta.join('|'), redirects: '1', prop: 'info|pageimages', inprop: 'url', piprop: 'thumbnail', pithumbsize: '640' });
  const vai = new Map([...(query.normalized || []), ...(query.redirects || [])].map((x) => [x.from, x.to]));
  const ha = new Map((query.pages || []).filter((p) => !p.missing && !p.invalid && p.ns === 0).map((p) => [p.title, p]));
  let p = null;
  for (let t of tenta) {
    for (let n = 0; n < 3 && vai.has(t); n++) t = vai.get(t);
    if ((p = ha.get(t))) break;
  }
  if (!p) {
    const r = await api(lingua, { action: 'query', list: 'search', srsearch: termo, srlimit: '8', srprop: 'snippet' });
    return { achou: false, parecidas: r.query.search.map((x) => ({ titulo: x.title, trecho: solto(x.snippet.replace(/<[^>]+>/g, '')).replace(/\s+/g, ' ').trim() })) };
  }
  const { parse } = await api(lingua, { action: 'parse', pageid: String(p.pageid), prop: 'text', disableeditsection: '1', disabletoc: '1', disablelimitreport: '1' });
  const f = p.thumbnail;
  return { achou: true, lingua, titulo: p.title, url: p.canonicalurl, ...lerArtigo(parse.text), ...(f && f.width > 90 && { figura: { url: f.source, w: f.width, h: f.height } }) };
}

/** A figura de um artigo, só de onde a Wikimedia as guarda. */
export async function figura(url) {
  const u = new URL(url);
  if (u.protocol !== 'https:' || !/^(?:upload|thumb)\.wikimedia\.org$/.test(u.hostname)) throw new Error('not a Wikimedia picture');
  const r = await fetch(u, { headers: CAB, signal: AbortSignal.timeout(20000), redirect: 'manual' }); // (a redirect is not ok: the Worker has no 'error')
  const tipo = (r.headers.get('content-type') || '').split(';')[0];
  if (!r.ok || !/^image\/(?:jpeg|png|webp|gif)$/.test(tipo)) throw new Error(`picture: ${r.status} ${tipo}`);
  const b = Buffer.from(await r.arrayBuffer());
  if (b.length > 12e6) throw new Error('picture: too large');
  return { tipo, b };
}
export const linguaCerta = (l) => (LINGUAS.includes(l) ? l : 'pt');
