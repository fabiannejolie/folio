// O Wikcionário em português: verbetes de várias palavras em dois ou três pedidos (a API limita os pedidos por minuto).
// Primeiro o texto cru das páginas, todas juntas; dele fica só o que é da língua portuguesa e do verbete em si (sem as
// traduções, que são o grosso), e esse resto vai de uma vez para virar HTML, cada palavra no seu <div>.
const API = 'https://pt.wiktionary.org/w/api.php';
const JUNTAS = 50; // páginas por pedido
const CLASSE = /^(?:Substantivo|Adjetivo|Verbo|Advérbio|Pronome|Preposição|Conjunção|Interjeição|Numeral|Artigo|Contração|Locução|Expressão|Forma|Prefixo|Sufixo|Abreviatura|Sigla|Acrônimo)/i;

const ENT = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' };
const texto = (h) =>
  h
    .replace(/<[^>]+>/g, '')
    .replace(/&(?:#x([\da-f]+)|#(\d+)|(\w+));/gi, (t, x, d, n) => (x ? String.fromCodePoint(parseInt(x, 16)) : d ? String.fromCodePoint(+d) : ENT[n] ?? t))
    .replace(/[\u200b\u200e\u200f]/g, '')
    .replace(/\s+/g, ' ')
    .replace(/ ([,.;:)])/g, '$1')
    .trim();
const curto = (s, n) => (s.length > n ? `${s.slice(0, n).replace(/\s+\S*$/, '')} …` : s);

/** O que há de fora: estilos, tabelas (também umas dentro das outras), figuras, notas. */
function limpar(h) {
  h = h.replace(/<style[\s\S]*?<\/style>|<link[^>]*>|<!--[\s\S]*?-->|<figure[\s\S]*?<\/figure>|<sup[^>]*class="[^"]*reference[\s\S]*?<\/sup>|<sup[^>]*>[\s\d]*<\/sup>/g, '');
  for (let era; era !== h; ) h = (era = h).replace(/<table(?:(?!<table)[\s\S])*?<\/table>/g, '');
  return h;
}

/** As listas e os parágrafos de um trecho: { paras, itens: [{ ol, texto, dentro: [] }] }. */
function ler(h) {
  const paras = [];
  const itens = [];
  let fundo = 0;
  let ol = false;
  let buf = '';
  let item = null;
  const larga = () => {
    const t = texto(buf);
    buf = '';
    if (!t) return;
    if (!fundo) paras.push(t);
    else if (fundo === 1 || !item) itens.push((item = { ol, texto: t, dentro: [] }));
    else item.dentro.push(t);
  };
  for (const [t, fim, tag] of h.matchAll(/<(\/?)(\w+)[^>]*>|[^<]+/g)) {
    if (/^(?:ol|ul|dl)$/.test(tag)) {
      larga();
      if (!fim && !fundo) ol = tag === 'ol';
      fundo = Math.max(0, fundo + (fim ? -1 : 1));
      if (!fundo) item = null;
    } else if (/^(?:li|dd|dt|p|div|br)$/.test(tag)) {
      larga();
      if (tag === 'li' && !fim && fundo === 1) item = null;
    } else buf += t;
  }
  larga();
  return { paras, itens };
}

export function lerVerbete(palavra, html) {
  const partes = limpar(html).split(/<div class="mw-heading mw-heading(\d)"><h\d[^>]*>([\s\S]*?)<\/h\d>\s*<\/div>/);
  const v = { palavra, classes: [], origem: '' };
  let pt = false;
  for (let i = 1; i < partes.length; i += 3) {
    const nivel = +partes[i];
    const nome = texto(partes[i + 1]);
    if (nivel === 1) {
      pt = /^Português/i.test(nome);
      continue;
    }
    if (!pt) continue;
    const { paras, itens } = ler(partes[i + 2]);
    if (/^Etimologia/i.test(nome) && !v.origem) v.origem = curto([...paras, ...itens.map((x) => x.texto)].join(' ').replace(/^[:*]\s*/, ''), 400);
    if (nivel !== 2 || !CLASSE.test(nome)) continue;
    const cab = paras.length && paras[0].length < 110 && (itens.length || paras.length > 1) ? paras.shift() : '';
    const daLista = itens.some((x) => x.ol) ? itens.filter((x) => x.ol) : itens;
    const sentidos = (daLista.length ? daLista : paras.map((t) => ({ texto: t, dentro: [] })))
      .map((x) => ({ texto: curto(x.texto.replace(/[;:]$/, ''), 1500), ...(x.dentro.length ? { exemplo: curto(x.dentro[0].replace(/\s*\((?:notícia|trecho|do livro|de )[^)]*\)\s*$/i, ''), 240) } : {}) }))
      .filter((s) => s.texto.length > 1 && s.texto.toLowerCase() !== palavra.toLowerCase());
    if (sentidos.length) v.classes.push({ classe: nome.replace(/[¹²³\d]/g, '').trim(), cab, sentidos: sentidos.slice(0, 8) });
  }
  return v.classes.length ? v : null;
}

/** De que palavra esta pode ser o plural ou o feminino, da mais para a menos provável. */
export function formas(p) {
  const w = p.toLowerCase();
  const out = [];
  const troca = (re, ...por) => re.test(w) && out.push(...por.map((x) => w.replace(re, x)));
  troca(/(?:ões|ães|ãos)$/, 'ão');
  troca(/ns$/, 'm');
  troca(/([aou])is$/, '$1l');
  troca(/éis$/, 'el');
  troca(/eis$/, 'il', 'el');
  troca(/is$/, 'il');
  troca(/([rzs])es$/, '$1', '$1e');
  troca(/s$/, '');
  if (/oras?$/.test(w)) out.push(w.replace(/as?$/, ''));
  if (/as?$/.test(w)) out.push(w.replace(/as?$/, 'o'));
  return [...new Set(out)].filter((x) => x.length > 1 && x !== w).slice(0, 4);
}

export class Pausa extends Error {
  constructor(s) {
    super(`o Wikcionário pediu ${s} s de pausa`);
    this.espera = s;
  }
}
let livreEm = 0; // até quando ele pediu que se espere
let vez = Promise.resolve(); // uma procura de cada vez

async function pedido(dados) {
  const falta = Math.ceil((livreEm - Date.now()) / 1000);
  if (falta > 0) throw new Pausa(falta);
  const r = await fetch(API, {
    method: 'POST',
    headers: { 'user-agent': 'FolioLeitor/1.0' },
    body: new URLSearchParams({ format: 'json', formatversion: '2', ...dados }),
    signal: AbortSignal.timeout(20000),
  });
  if (r.status === 429 || r.status === 503) {
    const s = Math.min(120, Math.max(5, +r.headers.get('retry-after') || 30));
    livreEm = Date.now() + s * 1000;
    throw new Pausa(s);
  }
  const j = await r.json();
  if (j.error) throw new Error(j.error.info);
  return j;
}

/** Só o que interessa do texto de uma página: { texto, de: a palavra de que esta é uma forma }, ou null. */
export function cortar(cru, titulo) {
  const pt = /(?:^|\n)=\s*(?:\{\{-pt-\}\}|Português)\s*=[^\n]*\n([\s\S]*?)(?=\n=[^=]|$)/i.exec(cru);
  if (!pt) return null;
  const partes = pt[1].split(/\n(?===[^=])/).map((p) => p.replace(/^\n+/, '').split(/\n===/)[0].trim());
  const fica = partes.filter((p) => {
    const m = /^==\s*(.+?)\s*==/.exec(p);
    return m && (CLASSE.test(m[1].replace(/^\{\{|['\[]/g, '')) || /etimologia/i.test(m[1]));
  });
  if (!fica.length) return null;
  const texto = fica.join('\n\n').replace(/\[\[(?:Imagem|Ficheiro|Arquivo|File|Image|Categoria|Category):(?:[^[\]]|\[\[[^\]]*\]\])*\]\]/gi, '').replace(/\{\{\s*PAGENAME\s*\}\}/g, titulo);
  // (é forma de outra, se todas as classes o disserem, ou uma de adjetivo, ou o único sentido)
  const classes = fica.filter((p) => !/^==\s*(?:\{\{)?etim/i.test(p));
  const forma = classes.every((p) => /^==\s*Forma/i.test(p)) || classes.some((p) => /^==\s*Forma de adjetivo/i.test(p)) || (classes.length === 1 && (texto.match(/^#[^*:#]/gm) || []).length === 1 && /^#\s*(?:plural|feminino)/im.test(texto));
  const m = forma && (/\{\{aviso\.flexão\|([\p{L}-]+)/u.exec(texto) || /(?:\bverbo|(?:plural|feminino|masculino|diminutivo|aumentativo|superlativo|particípio|gerúndio|infinitivo)(?: \p{L}+)* d[eo])\W*(?:verbo\W*)?\[\[([\p{L}-]+)/iu.exec(texto));
  return { texto, de: m ? m[1] || m[2] : null };
}

/** O texto cru destas palavras, em `tem`: palavra → { texto, de } ou null. */
async function buscar(palavras, tem) {
  const falta = [...new Set(palavras)].filter((p) => !tem.has(p));
  for (let i = 0; i < falta.length; i += JUNTAS) {
    const lote = falta.slice(i, i + JUNTAS);
    const { query } = await pedido({ action: 'query', prop: 'revisions', rvprop: 'content', rvslots: 'main', redirects: '1', titles: lote.join('|') });
    const vai = new Map([...(query.normalized || []), ...(query.redirects || [])].map((x) => [x.from, x.to]));
    const paginas = new Map(query.pages.map((p) => [p.title, p.revisions ? p.revisions[0].slots.main.content : null]));
    for (const p of lote) {
      let t = p;
      for (let n = 0; n < 3 && vai.has(t); n++) t = vai.get(t);
      tem.set(p, paginas.get(t) ? cortar(paginas.get(t), t) : null);
    }
  }
}

async function procurar(palavras) {
  const tem = new Map();
  const alts = new Map(palavras.map((p) => [p, [...new Set([p.toLowerCase(), ...formas(p)])].filter((x) => x !== p)]));
  await buscar([...palavras, ...[...alts.values()].flat()], tem);
  // cada palavra: ela mesma, ou a primeira das que podem ser a sua; e, se é uma forma, a palavra de origem
  const quem = new Map(palavras.map((p) => [p, [p, ...alts.get(p)].find((x) => tem.get(x)) || null]));
  const de = (w) => (w && tem.get(w).de !== w ? tem.get(w).de : null);
  await buscar([...quem.values()].map(de).filter(Boolean), tem);
  const usa = [...new Set([...quem.values()].flatMap((w) => [w, de(w)]))].filter((w) => w && tem.get(w));
  const lidos = new Map();
  for (let i = 0; i < usa.length; i += 25) {
    const lote = usa.slice(i, i + 25);
    const text = lote.map((w, k) => `<div class="folio-${k}">\n=Português=\n${tem.get(w).texto}\n</div>`).join('\n');
    const j = await pedido({ action: 'parse', contentmodel: 'wikitext', prop: 'text', disableeditsection: '1', disablelimitreport: '1', disabletoc: '1', title: 'Folio', text });
    const partes = j.parse.text.split(/<div class="folio-(\d+)">/);
    for (let k = 1; k < partes.length; k += 2) lidos.set(lote[+partes[k]], lerVerbete(lote[+partes[k]], partes[k + 1]));
  }
  return new Map(
    palavras.map((p) => {
      const w = quem.get(p);
      const verbete = (w && lidos.get(w)) || null;
      return [p, { achou: !!verbete, verbete, base: (verbete && lidos.get(de(w))) || null }];
    }),
  );
}

/** Os verbetes destas palavras: Map palavra → { achou, verbete, base }. Lança Pausa se é preciso esperar. */
export const verbetes = (palavras) => (vez = vez.catch(() => {}).then(() => procurar(palavras)));
