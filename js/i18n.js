// The language of the interface. English is written in the code, as tr('Text'); every other language is a table from that
// text to its own (js/lang). What stands after a bar in a key tells two uses of a word apart and is never shown.
// The language is read once, when the page loads: changing it loads the page again.
import { PT } from './lang/pt.js';

const TABLES = { 'pt-BR': PT };
export const LANGS = [
  { id: 'en', name: 'English' },
  { id: 'pt-BR', name: 'Português' },
];
const KEY = 'folio.lang';

export const LANG = (() => {
  try {
    const v = localStorage.getItem(KEY);
    return TABLES[v] ? v : 'en';
  } catch {
    return 'en'; // (a worker, or storage turned off)
  }
})();
const table = TABLES[LANG] || {};

/** This text in the reader's language; {0}, {1} … stand for the values that follow it. */
export function tr(text, ...values) {
  const s = table[text] ?? text.replace(/\|[^|]*$/, '');
  return values.length ? s.replace(/\{(\d)\}/g, (m, i) => values[i] ?? '') : s;
}

/** A message from elsewhere (the server, another module), in English, perhaps with a number in it. */
export function trMessage(m) {
  const n = [];
  const k = String(m).replace(/\d+/g, (d) => `{${n.push(d) - 1}}`);
  return table[m] ?? (table[k] ? tr(k, ...n) : String(m));
}

export const number = (v, places) => (places === undefined ? v : Number(v)).toLocaleString(LANG, places === undefined ? { useGrouping: false } : { minimumFractionDigits: places, maximumFractionDigits: places, useGrouping: false });

export function setLang(id) {
  if (id === LANG) return;
  localStorage.setItem(KEY, id);
  location.reload();
}

/** The page's own markup, which is in English. */
function page() {
  document.documentElement.lang = LANG;
  if (LANG === 'en') return;
  for (const el of document.body.querySelectorAll('[data-n], [aria-label], [placeholder], [title]'))
    for (const a of ['data-n', 'aria-label', 'placeholder', 'title']) if (el.hasAttribute(a)) el.setAttribute(a, tr(el.getAttribute(a)));
  const walk = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  while (walk.nextNode()) {
    const s = walk.currentNode.data.trim();
    if (s && table[s]) walk.currentNode.data = walk.currentNode.data.replace(s, table[s]);
  }
}
if (typeof document !== 'undefined') page();
