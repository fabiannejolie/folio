// O Dicionário Aberto: o Novo Dicionário da Língua Portuguesa de Cândido de Figueiredo (1913, em domínio público), transcrito e
// posto na rede com uma API livre (CC BY-SA). É o que conhece as palavras dos livros antigos.
const API = 'https://api.dicionario-aberto.net/word/';
const JUNTOS = 4;

const CLASSES = [
  [/^m\. e f\.?$/i, 'Substantivo de dois gêneros'],
  [/^m\. pl\.?$/i, 'Substantivo masculino plural'],
  [/^f\. pl\.?$/i, 'Substantivo feminino plural'],
  [/^m\.?$/i, 'Substantivo masculino'],
  [/^f\.?$/i, 'Substantivo feminino'],
  [/^adj\. m\. e f\.?$/i, 'Adjetivo'],
  [/^adj\.?$/i, 'Adjetivo'],
  [/^adv\.?$/i, 'Advérbio'],
  [/^prep\.?$/i, 'Preposição'],
  [/^conj\.?$/i, 'Conjunção'],
  [/^interj\.?$/i, 'Interjeição'],
  [/^pron\.?/i, 'Pronome'],
  [/^v\. t\. e i\.?$/i, 'Verbo transitivo e intransitivo'],
  [/^v\. i\. e p\.?$/i, 'Verbo intransitivo e pronominal'],
  [/^v\. t\.?$/i, 'Verbo transitivo'],
  [/^v\. i\.?$/i, 'Verbo intransitivo'],
  [/^v\. p\.?$/i, 'Verbo pronominal'],
];
const USOS = { 'prov.': 'provincianismo', 'ant.': 'antigo', 'bras.': 'Brasil', 'des.': 'desusado', 'fig.': 'figurado', 'ext.': 'por extensão', 'pop.': 'popular', 'gír.': 'gíria', 'poét.': 'poético', 'fam.': 'familiar', 'náut.': 'náutica', 'mil.': 'militar', 'bot.': 'botânica', 'zool.': 'zoologia', 'med.': 'medicina', 'jur.': 'direito', 'mús.': 'música' };

const ENT = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" };
const limpo = (s) =>
  s
    .replace(/<[^>]+>/g, '')
    .replace(/&(?:#x([\da-f]+)|#(\d+)|(\w+));/gi, (t, x, d, n) => (x ? String.fromCodePoint(parseInt(x, 16)) : d ? String.fromCodePoint(+d) : ENT[n] ?? t))
    .replace(/_/g, '')
    .replace(/\s+/g, ' ')
    .trim();
const dentro = (x, tag) => [...x.matchAll(new RegExp(`<${tag}\\b[^>]*>([\\s\\S]*?)</${tag}>`, 'g'))].map((m) => m[1]);

/** O XML de uma ou mais entradas (homônimos) → { palavra, classes: [{ classe, cab, sentidos }], origem }, ou null. */
export function lerAberto(palavra, entradas) {
  const v = { palavra, classes: [], origem: '' };
  for (const xml of entradas) {
    let classe = '';
    for (const s of dentro(xml, 'sense')) {
      const g = limpo(dentro(s, 'gramGrp')[0] || '').replace(/\s+/g, ' ');
      if (g) classe = (CLASSES.find(([re]) => re.test(g)) || [0, g])[1];
      const usos = dentro(s, 'usg').map(limpo).map((u) => USOS[u.toLowerCase()] || u);
      const sentidos = [];
      for (const linha of (dentro(s, 'def')[0] || '').split(/\r?\n/)) {
        const t = limpo(linha);
        if (!t) continue;
        if (/^\((?:Cast|Do |Da |De |Lat|Fr|It|Cp|Cf|Or|Por |B\. ?lat)/.test(t)) {
          v.origem ||= t.replace(/^\(|\)$/g, '');
          continue;
        }
        const ex = /^([^_]{2,}?):\s*(?:<[^>]+>|«)*_(.+)_/.exec(linha.trim());
        sentidos.push(ex ? { texto: limpo(ex[1]), exemplo: limpo(ex[2]).replace(/[.»]+$/, '') } : { texto: t });
      }
      if (!sentidos.length) continue;
      if (usos.length) sentidos[0].texto = `(${usos.join(', ')}) ${sentidos[0].texto}`;
      const ultima = v.classes[v.classes.length - 1];
      if (ultima && ultima.classe === classe) ultima.sentidos.push(...sentidos);
      else v.classes.push({ classe, cab: '', sentidos });
    }
    const et = limpo(dentro(xml, 'etym')[0] || '').replace(/^\(|\)$/g, '');
    if (et) v.origem ||= et;
  }
  for (const c of v.classes) c.sentidos = c.sentidos.slice(0, 14);
  return v.classes.length ? v : null;
}

async function uma(w) {
  const r = await fetch(API + encodeURIComponent(w), { headers: { 'user-agent': 'FolioLeitor/1.0' }, signal: AbortSignal.timeout(8000) });
  if (!r.ok) throw new Error(`Dicionário Aberto: ${r.status}`);
  const l = await r.json();
  return Array.isArray(l) && l.length ? lerAberto(w, l.filter((x) => !x.deleted && x.xml).map((x) => x.xml)) : null;
}

/** candidatas: Map palavra → [formas a tentar, pela ordem] → Map palavra → verbete, null (não há) ou undefined (não respondeu). */
export async function abertos(candidatas) {
  const out = new Map();
  const fila = [...candidatas];
  await Promise.all(
    Array.from({ length: JUNTOS }, async () => {
      for (let it; (it = fila.shift()); ) {
        const [palavra, formas] = it;
        try {
          let v = null;
          for (const f of formas) if ((v = await uma(f))) break;
          out.set(palavra, v);
        } catch (e) {
          console.error(e.message);
          out.set(palavra, undefined);
        }
      }
    }),
  );
  return out;
}
