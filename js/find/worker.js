// The lists (texts.js), out of the way of the page.   in: { id, books }   out: { id, known: [… | null] | null }
import { Finder, LISTS } from './texts.js';

const get = async (path) => {
  const r = await fetch(new URL(`../../assets/${path}.txt`, import.meta.url));
  if (!r.ok) throw new Error(`${path}: ${r.status}`);
  return (await r.text()).replace(/\r/g, ''); // (git on Windows may add them)
};
async function open() {
  const [people, about, ...lists] = await Promise.all([...['people', 'about'].map((n) => get(`about/${n}`)), ...LISTS.map((n) => get(`catalogue/${n}`))]);
  // (headings: only the catalogue's search needs them)
  return new Finder().load(Object.fromEntries(LISTS.map((n, i) => [n, lists[i]]))).tell({ people, about, headings: '' });
}

let ready = null;
self.onmessage = async ({ data: { id, books } }) => {
  try {
    self.postMessage({ id, known: (await (ready ??= open())).know(books) });
  } catch (e) {
    ready = null; // (asked for again the next time)
    console.warn('lists', e);
    self.postMessage({ id, known: null });
  }
};
