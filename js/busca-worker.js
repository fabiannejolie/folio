// Procura no texto que já foi lido dos livros (textstore.js), fora do caminho da página: buscatudo.js pergunta.
// entra: { turn, q, livros: [{ id, pages, first, rtl }], um }   um: um livro só, que acabou de ser lido; { turn }: chega
// sai:   { turn, id, n: quantas vezes aparece, hits: as primeiras [{ n, a, b, round }], vazio: o livro não tem texto }
//        { turn, id, falta }   ainda não foi lido          { turn, fim }   passou por todos
import { foldAll } from './dict/folded.js';
import { BookText, foldQuery } from './text.js';
import { getText } from './textstore.js';

const MOSTRA = 50; // trechos por livro; os outros, só dentro dele
const MAIS = 1e5;
let agora = 0;

/** Onde q está nas páginas de um livro, como a busca dentro dele acha (words.js: lookFor). */
export function noTexto(pages, q, { first = 1, rtl = false } = {}) {
  const f = foldQuery(q);
  const livro = new BookText({ pages: pages.length }, 0);
  if (pages.reduce((s, p) => s + (p || '').length, 0) < 12 * pages.length) return { n: 0, hits: [], vazio: true };
  const { all, from } = foldAll(pages.map((p) => p || ''));
  // (só as páginas que têm algo são olhadas letra por letra)
  livro.pages = pages.map(() => null);
  livro.done = pages.length;
  for (let i = all.indexOf(f), n = 0; f && i >= 0; i = all.indexOf(f, from[n])) {
    while (from[n + 1] <= i) n++;
    livro.pages[n] = pages[n];
    if (++n >= from.length) break;
  }
  const hits = livro.find(q, MAIS).filter((h) => h.n >= first);
  if (rtl) hits.sort((a, b) => b.n - a.n || a.a - b.a);
  return { n: hits.length, hits: hits.slice(0, MOSTRA).map((h) => ({ ...h, round: livro.around(h) })), vazio: false };
}

async function passar({ turn, q, livros, um }) {
  for (const { id, pages, first, rtl } of livros) {
    const texto = await getText(id);
    if (turn !== agora) return;
    postMessage(texto && texto.length === pages ? { turn, id, ...noTexto(texto, q, { first, rtl }) } : { turn, id, falta: true });
  }
  if (!um) postMessage({ turn, fim: true });
}

globalThis.onmessage = ({ data }) => {
  agora = data.turn;
  if (data.q) passar(data);
};
