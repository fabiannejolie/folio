// O acervo também fica no servidor (servidor.mjs, SQLite): livros, marcações, notas, mapas e estantes. O navegador continua
// tendo tudo o que precisa para ler sem rede; aqui se cuida de levar para lá o que mudou e de trazer o que veio de outro
// aparelho. Sem servidor (ou sem rede) nada disto atrapalha: a fila espera.
//
// Num banco próprio, `folio-acervo`:
//   fila    { k: "tipo|chave", tipo, chave, livro, em, apagado }  o que falta mandar (só o aviso: o conteúdo é lido na hora)
//   notas   { id, livro, page, a, b, trecho, texto, cor, criada, em }
//   mapas   { id, ... }  o mapa de cada livro (mapa.js)
//   estado  { k, v }     até onde já se viu, e o nome deste aparelho
import { tr, trMessage } from './i18n.js';
import { loadShelves, saveShelves } from './arrange.js';
import * as store from './store.js';

const NOME = 'folio-acervo';
let dbp = null;
function abrir() {
  return (dbp ||= new Promise((ok, erro) => {
    const req = indexedDB.open(NOME, 1);
    req.onupgradeneeded = () => {
      const db = req.result;
      db.createObjectStore('fila', { keyPath: 'k' });
      db.createObjectStore('notas', { keyPath: 'id' }).createIndex('livro', 'livro');
      db.createObjectStore('mapas', { keyPath: 'id' });
      db.createObjectStore('estado', { keyPath: 'k' });
    };
    req.onsuccess = () => ok(req.result);
    req.onerror = () => erro(req.error);
  }));
}
const feito = (req) =>
  new Promise((ok, erro) => {
    req.onsuccess = () => ok(req.result);
    req.onerror = () => erro(req.error);
  });
const caixa = async (nome, modo = 'readonly') => (await abrir()).transaction(nome, modo).objectStore(nome);
const estado = async (k) => ((await feito((await caixa('estado')).get(k))) || {}).v;
const guardar = async (k, v) => feito((await caixa('estado', 'readwrite')).put({ k, v }));

const CAB = { 'x-folio': '1' };
export const acervo = {
  ligado: false, // o servidor respondeu
  ia: null, // o que ele diz da IA: { pronta, modelo }
  pendentes: 0,
  aoMudar: null, // (itens que chegaram) => …
  aoVer: null, // a situação mudou: para os Ajustes
};

/** Pede algo ao servidor. Erros vêm com o que ele disse. */
export async function pedir(caminho, { dados, ...op } = {}) {
  const r = await fetch(`api/${caminho}`, {
    ...op,
    ...(dados !== undefined && { method: op.method || 'POST', body: JSON.stringify(dados) }),
    headers: { ...CAB, ...(dados !== undefined && { 'content-type': 'application/json' }), ...op.headers },
  });
  if (!r.ok) {
    const e = await r.json().catch(() => ({}));
    throw Object.assign(new Error((e.erro && trMessage(e.erro)) || tr('the server answered {0}', r.status)), { status: r.status });
  }
  return r;
}

// ------------------------------------------------------------------ a fila do que falta mandar
let mandando = null;
let espera = 0;
/** Algo mudou aqui. */
export async function anotar(tipo, chave, livro = null, { apagado = false, em = Date.now() } = {}) {
  try {
    await feito((await caixa('fila', 'readwrite')).put({ k: `${tipo}|${chave}`, tipo, chave, livro, em, apagado }));
    acervo.pendentes++;
    clearTimeout(espera);
    espera = setTimeout(mandar, 900);
  } catch (e) {
    console.warn('acervo', e);
  }
}

const PARTES = { pdf: (m) => m.blob, origem: (m) => m.src, linhas: (m) => m.map && new Blob([store.linhasEmTexto({ map: m.map, srcName: m.srcName })]) };
/** Leva os arquivos de um livro. */
async function levarArquivos(id) {
  const m = await store.getMade(id);
  if (!m || !m.blob) return;
  for (const [parte, de] of Object.entries(PARTES)) {
    const b = de(m);
    if (b) await pedir(`arquivos/${encodeURIComponent(id)}/${parte}`, { method: 'PUT', body: b instanceof Blob ? b : new Blob([b]) });
  }
  const capa = await store.getCover(id);
  if (capa) await pedir(`arquivos/${encodeURIComponent(id)}/capa`, { method: 'PUT', body: capa });
}
/** A capa que a pessoa escolheu: vai sozinha, sem o livro. */
async function levarPropria(id) {
  const capa = await store.getOwnCover(id);
  if (capa) await pedir(`arquivos/${encodeURIComponent(id)}/propria`, { method: 'PUT', body: capa });
}

/** O conteúdo de um registro, como está agora; undefined: não existe mais. */
async function conteudo(it, livros) {
  if (it.tipo === 'livro') return livros.get(it.chave);
  if (it.tipo === 'marca') return store.getMarkRow(it.chave);
  if (it.tipo === 'nota') return feito((await caixa('notas')).get(it.chave));
  if (it.tipo === 'mapa') return feito((await caixa('mapas')).get(it.chave));
  if (it.tipo === 'ajuste' && it.chave === 'estantes') return loadShelves();
}

export function mandar() {
  return (mandando ||= mandarJa().finally(() => (mandando = null)));
}
async function mandarJa() {
  try {
    if (!acervo.ligado && !(await ver())) return;
    const fila = await feito((await caixa('fila')).getAll());
    if (!acervo.guarda) return await apagarLa(fila);
    acervo.pendentes = fila.length;
    if (!fila.length) return acervo.aoVer && acervo.aoVer();
    const livros = new Map((await store.listBooks()).map((b) => [b.id, b]));
    // primeiro os arquivos: um livro só aparece noutro aparelho quando já dá para abrir
    const sem = new Set();
    for (const it of fila.filter((x) => x.tipo === 'arquivo' || x.tipo === 'propria')) {
      try {
        if (livros.has(it.chave)) await (it.tipo === 'propria' ? levarPropria : levarArquivos)(it.chave);
        await tirar(it);
      } catch (e) {
        console.warn(tr('library: file'), it.chave, e);
        sem.add(it.chave);
      }
      acervo.aoVer && acervo.aoVer();
    }
    const itens = [];
    for (const it of fila) {
      if (it.tipo === 'arquivo' || it.tipo === 'propria' || sem.has(it.chave) || sem.has(it.livro)) continue;
      const dados = it.apagado ? null : await conteudo(it, livros);
      itens.push({ it, tipo: it.tipo, chave: it.chave, livro: it.livro, em: it.em, apagado: it.apagado || dados === undefined, dados });
    }
    const aparelho = await nome();
    for (let i = 0; i < itens.length; i += 200) {
      const lote = itens.slice(i, i + 200);
      const visto = (await estado('visto')) || 0;
      const r = await (await pedir('mudancas', { dados: { aparelho, visto, itens: lote.map(({ it, ...x }) => x) } })).json();
      for (const { it } of lote) await tirar(it);
      if (r.recusados.length) await aplicar(r.recusados);
    }
    acervo.pendentes = (await feito((await caixa('fila')).count())) || 0;
    if (sem.size) setTimeout(mandar, 30e3);
  } catch (e) {
    if (!e.status) acervo.ligado = false; // (sem rede: fica para a próxima)
    else console.warn('acervo', e);
  }
  acervo.aoVer && acervo.aoVer();
}
/** O site não guarda livros, só o mapa e as conversas deles: vão-se com o livro. */
async function apagarLa(fila) {
  const livros = new Set((await store.listBooks()).map((b) => b.id));
  for (const it of fila) {
    if (it.tipo !== 'livro' || !it.apagado || livros.has(it.chave)) continue;
    await pedir(`livros/${encodeURIComponent(it.chave)}`, { method: 'DELETE' });
    await tirar(it);
  }
}
/** Fora da fila, a não ser que tenha mudado de novo enquanto ia. */
async function tirar(it) {
  const s = await caixa('fila', 'readwrite');
  const cur = await feito(s.get(it.k));
  if (cur && cur.em === it.em) await feito(s.delete(it.k));
}

async function nome() {
  let n = await estado('aparelho');
  if (!n) await guardar('aparelho', (n = `a-${crypto.randomUUID().slice(0, 13)}`));
  return n;
}

// ------------------------------------------------------------------ o que vem de lá
async function ver() {
  try {
    const r = await (await pedir('estado', { signal: AbortSignal.timeout(4000) })).json();
    acervo.ligado = true;
    acervo.guarda = r.acervo !== false; // (the site answers questions but keeps no library)
    acervo.ia = r.ia;
    acervo.quantos = r.quantos;
    acervo.pasta = r.pasta;
  } catch {
    acervo.ligado = false;
  }
  acervo.aoVer && acervo.aoVer();
  return acervo.ligado;
}

/** Busca o que mudou nos outros aparelhos. → os itens aplicados. fora: o livro aberto agora, que não se mexe. */
let buscando = null;
export function buscar(fora = null) {
  return (buscando ||= buscarJa(fora).finally(() => (buscando = null)));
}
async function buscarJa(fora) {
  if (!(await ver())) return [];
  if (!acervo.guarda) return mandar(), [];
  const todos = [];
  try {
    const aparelho = await nome();
    for (let mais = true; mais; ) {
      const desde = (await estado('visto')) || 0;
      const r = await (await pedir(`mudancas?desde=${desde}&aparelho=${aparelho}`)).json();
      if (fora && r.itens.some((x) => x.chave === fora || x.livro === fora)) break; // (quando ele for fechado)
      await aplicar(r.itens);
      todos.push(...r.itens);
      await guardar('visto', r.seq);
      mais = r.mais;
    }
    if (!(await estado('semeado'))) await semear();
  } catch (e) {
    console.warn('acervo', e);
  }
  if (todos.length && acervo.aoMudar) acervo.aoMudar(todos);
  mandar();
  return todos;
}

async function aplicar(itens) {
  if (!itens.length) return;
  const fila = new Set((await feito((await caixa('fila')).getAllKeys())) || []);
  for (const it of itens) {
    if (fila.has(`${it.tipo}|${it.chave}`)) continue; // (o daqui é mais novo e ainda vai)
    try {
      await por(it);
    } catch (e) {
      console.warn('acervo', it.tipo, it.chave, e);
    }
  }
}
async function por(it) {
  if (it.tipo === 'livro') {
    if (it.apagado) return store.deleteBook(it.chave, true);
    let capa = null;
    if (!(await store.getCover(it.chave))) capa = await trazer(it.chave, 'capa');
    const { ownV } = it.dados;
    if (ownV && (await store.ownCoverV(it.chave)) !== ownV) {
      const propria = await trazer(it.chave, 'propria');
      if (propria) await store.putOwnCover(it.chave, propria, ownV, true);
    }
    return store.takeBook(it.dados, capa);
  }
  if (it.tipo === 'marca') return store.takeMarkRow(it.chave, it.apagado ? null : it.dados);
  if (it.tipo === 'nota' || it.tipo === 'mapa') {
    const s = await caixa(it.tipo === 'nota' ? 'notas' : 'mapas', 'readwrite');
    return feito(it.apagado ? s.delete(it.chave) : s.put(it.dados));
  }
  if (it.tipo === 'ajuste' && it.chave === 'estantes' && !it.apagado) saveShelves(it.dados, true);
}

/** Um arquivo do servidor, ou null. */
async function trazer(id, parte) {
  try {
    return await (await pedir(`arquivos/${encodeURIComponent(id)}/${parte}`)).blob();
  } catch {
    return null;
  }
}
/** O PDF (e a origem) de um livro que veio de outro aparelho e ainda não foi aberto aqui. */
export async function trazerLivro(id) {
  const blob = await trazer(id, 'pdf');
  if (!blob) return null;
  const linhas = await trazer(id, 'linhas');
  const src = linhas && (await trazer(id, 'origem'));
  const feito = src ? { src, ...store.linhasDoTexto(await linhas.text()) } : {};
  return { id, blob: new Blob([blob], { type: 'application/pdf' }), ...feito };
}

/** A primeira vez com um servidor: tudo o que já há neste navegador vai para lá. */
async function semear() {
  for (const b of await store.listBooks()) {
    await anotar('arquivo', b.id, b.id);
    await anotar('livro', b.id, b.id, { em: b.openedAt || b.addedAt || 1 });
  }
  for (const k of await store.markKeys()) await anotar('marca', k, k.slice(0, k.lastIndexOf('|')), { em: 1 });
  if (loadShelves().length) await anotar('ajuste', 'estantes', null, { em: 1 });
  await guardar('semeado', true);
}

// ------------------------------------------------------------------ notas e mapas
export async function notasDe(livro) {
  const l = await feito((await caixa('notas')).index('livro').getAll(livro));
  return l.sort((a, b) => a.page - b.page || a.a - b.a);
}
const dito = (livro) => globalThis.dispatchEvent?.(new CustomEvent('folio:saved', { detail: [livro] }));
export async function porNota(n) {
  dito(n.livro);
  await feito((await caixa('notas', 'readwrite')).put(n));
  return anotar('nota', n.id, n.livro);
}
export async function tirarNota(n) {
  dito(n.livro);
  await feito((await caixa('notas', 'readwrite')).delete(n.id));
  return anotar('nota', n.id, n.livro, { apagado: true });
}
/** Um livro saiu daqui: as notas e o mapa vão junto (lá, o servidor cuida disso). */
export async function esquecer(livro) {
  const s = await caixa('notas', 'readwrite');
  for (const k of await feito(s.index('livro').getAllKeys(livro))) s.delete(k);
  (await caixa('mapas', 'readwrite')).delete(livro);
}
export const mapaDe = async (livro) => (await feito((await caixa('mapas')).get(livro))) || null;
/** O servidor fez o mapa e já o tem: aqui só se guarda. */
export const porMapa = async (m) => feito((await caixa('mapas', 'readwrite')).put(m));
export const mudarMapa = async (m) => (await porMapa(m), anotar('mapa', m.id, m.id));
