// The interface's icons: 24 × 24, drawn in currentColor with one round-ended line, at the weight iPad's own symbols have
// beside text of this size. They stand only where the sign is one everybody knows; anything else is a picture of the
// thing itself (ui-pictures.js) or a word. Every button keeps its name for VoiceOver, and a mouse's tooltip.

import { FIGURA } from './figuras.js';

const svg = (d) =>
  `<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round">${d}</svg>`;
const dot = (x, y, r = 1.15) => `<circle cx="${x}" cy="${y}" r="${r}" fill="currentColor" stroke="none"/>`;
const BOOK = 'M12 20c-2.3-1.4-5-1.7-8.2-1.2v-8.6c3.2-.5 5.9-.2 8.2 1.2 2.3-1.4 5-1.7 8.2-1.2v8.6C17 18.3 14.3 18.6 12 20zM12 11.4V20';

export const ICON = {
  ...FIGURA,
  // the library
  // (one of several: its dot is seen when it is the one)
  one: svg('<circle cx="12" cy="12" r="7.6"/><circle class="in" cx="12" cy="12" r="3.9" fill="currentColor" stroke="none"/>'),
  arrange: svg('<path d="M8 19.2V5M4.2 8.8 8 5l3.8 3.8M16 4.8V19M12.2 15.2 16 19l3.8-3.8"/>'),
  plus: svg('<path d="M12 4.8v14.4M4.8 12h14.4"/>'),
  minus: svg('<path d="M4.8 12h14.4"/>'),
  file: svg('<path d="M6.3 3.6h7.4L18 7.9v12.5H6.3zM13.5 3.8V8.2h4.3"/>'),
  folder: svg('<path d="M3.4 18.8V5.6h6.1l2 2.5h9.1v10.7z"/>'),
  info: svg(`<circle cx="12" cy="12" r="8.6"/><path d="M12 11.2v5.2"/>${dot(12, 7.9, 1.1)}`),
  lamp: svg('<path d="M8.7 4h6.6l3.3 7.4H5.4zM12 11.4v8.4M8 19.9h8M15.4 11.6v2.9"/>'),
  // to act
  close: svg('<path d="M6.4 6.4l11.2 11.2M17.6 6.4 6.4 17.6"/>'),
  fetch: svg('<path d="M12 4.6v10.6M7.4 10.8l4.6 4.6 4.6-4.6M5 19.4h14"/>'),
  globe: svg('<circle cx="12" cy="12" r="8.2"/><path d="M3.8 12h16.4M12 3.8c2.4 2.3 3.6 5 3.6 8.2s-1.2 5.9-3.6 8.2c-2.4-2.3-3.6-5-3.6-8.2s1.2-5.9 3.6-8.2z"/>'),
  check: svg('<path d="M4.8 12.6l4.7 4.7L19.4 7"/>'),
  all: svg('<path d="M4 8.6h11.4V20H4zM8.4 8.4V4H20v11.4h-4.4M6.9 14.4l2.1 2.1 3.7-4.1"/>'),
  picture: svg('<path d="M12.6 5H5.4A1.6 1.6 0 0 0 3.8 6.6v11a1.6 1.6 0 0 0 1.6 1.6h12.2a1.6 1.6 0 0 0 1.6-1.6v-6.2M4 16.4l4.4-4.3 4.2 4.2 2.2-2.1 4.2 4M18.6 3v6.4M15.4 6.2h6.4"/>'),
  share: svg('<path d="M12 14.6V3.4M8.2 7 12 3.2 15.8 7M8.4 10.4H5.8v10h12.4v-10h-2.6"/>'),
  up: svg('<path d="M12 18.8V5.6M6.2 11.2 12 5.4l5.8 5.8"/>'),
  down: svg('<path d="M12 5.2v13.2M6.2 12.8l5.8 5.8 5.8-5.8"/>'),
  reset: svg('<path d="M4.6 4.8v4.9h4.9M5 9.6a7.6 7.6 0 1 1-.5 4.6"/>'),
  // a book
  left: svg('<path d="M14.8 4.8 7.6 12l7.2 7.2"/>'),
  right: svg('<path d="M9.2 4.8l7.2 7.2-7.2 7.2"/>'),
  cartela: svg('<path d="M4.6 3.8h14.8v11.4l-5 5H4.6z"/><path d="M14.4 20v-4.8h4.8"/><path d="M11.6 13.4c-1.6-1.2-3.4-2.5-3.4-4.2 0-1.1.8-1.8 1.7-1.8.8 0 1.4.5 1.7 1.2.3-.7.9-1.2 1.7-1.2.9 0 1.7.7 1.7 1.8 0 1.7-1.8 3-3.4 4.2z" fill="currentColor" stroke-width="0.8"/>'),
  lexicon: svg('<path d="M5.4 19.2V5.4a2 2 0 0 1 2-2h11.4v14H7.3a1.9 1.9 0 0 0-1.9 1.8zm0 0A1.6 1.6 0 0 0 7.1 20.8h11.7v-3.4"/><path stroke-width="1.5" d="M15.4 7.1c-.6 3.6-1.8 6-3.5 6-1.3 0-2.1-1-2.1-2.8s.9-3.1 2.2-3.1c1.7 0 2.3 2.7 3.6 5.8"/>'),
  book: svg('<path d="M6 19V5.6a2 2 0 0 1 2-2h10.4v13.6H7.9A1.9 1.9 0 0 0 6 19zm0 0a1.6 1.6 0 0 0 1.7 1.5h10.7v-3.3"/>'),
  // (a lens over a letter, not the loupe that stands for a search)
  glass: svg('<circle cx="11" cy="10.6" r="7.3"/><path d="M16.4 15.9l4.2 4.4M8.2 13.7l2.8-6.6 2.8 6.6M9.1 11.7h3.8"/>'),
  bookcase: svg('<path d="M4.4 3.8h15.2v16.4H4.4zM4.4 9.3h15.2M4.4 14.8h15.2M7.4 9.1V6.3M9.9 9.1V5.9M16.6 14.6v-2.9M14.1 14.6v-3.4M7.4 20v-2.9M9.9 20v-3.3"/>'),
  redo: svg('<path d="M15.6 4.8l4 4.1-4 4.1M19.2 8.9H9.8a5.2 5.2 0 0 0 0 10.4h3.4"/>'),
  fora: svg('<path d="M13.6 4.6h5.8v5.8M19 5l-8.2 8.2M17 13.6v4.2a1.6 1.6 0 0 1-1.6 1.6H6.2a1.6 1.6 0 0 1-1.6-1.6V8.6A1.6 1.6 0 0 1 6.2 7h4.2"/>'),
  undo: svg('<path d="M8.4 4.8 4.4 8.9l4 4.1M4.8 8.9h9.4a5.2 5.2 0 0 1 0 10.4h-3.4"/>'),
  // (the bookcase as it is, taken on)
  keepit: svg('<path d="M4.4 20.2V3.8h15.2v7.4M4.4 9.3h15.2M4.4 14.8h6.8M4.4 20.2h6.8M7.4 9.1V6.3M9.9 9.1V5.9"/><path d="M13.8 17.6l2.6 2.7 5-5.8"/>'),
  lines: svg('<path d="M4 6.2h16M4 18h16"/><path d="M4.6 12.1h11.6" stroke-width="5" opacity=".45"/><path d="M4 12.1h16"/>'),
  type: svg('<path d="M2.8 18.4 7.9 5.4l5.1 13M4.6 14h6.6"/><circle cx="17.3" cy="15.2" r="3.2"/><path d="M20.5 11.8v6.6"/>'),
  write: svg('<path d="M5 7V4.8h14V7M12 4.8v14.4M9.2 19.2h5.6"/>'),
  // ouvir, anotar, perguntar
  play: svg('<path d="M8 5.2 18.6 12 8 18.8z" fill="currentColor"/>'),
  pause: svg('<path d="M8.6 5.6v12.8M15.4 5.6v12.8" stroke-width="3.2"/>'),
  antes: svg('<path d="M17.8 6v12L9.4 12zM6.6 6v12" />'),
  depois: svg('<path d="M6.2 6v12l8.4-6zM17.4 6v12"/>'),
  // the ends of a slider
  small: svg('<path d="M8.4 16.4 12 7.4l3.6 9M9.6 13.4h4.8"/>'),
  large: svg('<path d="M5 19.6 12 3.6l7 16M7.4 14.2h9.2"/>'),
  tight: svg('<path d="M4.4 7.2h15.2M4.4 10.4h15.2M4.4 13.6h15.2M4.4 16.8h15.2"/>'),
  airy: svg('<path d="M4.4 5.4h15.2M4.4 12h15.2M4.4 18.6h15.2"/>'),
  narrow: svg('<path d="M5 3.6h14v16.8H5z"/><path d="M7.6 7.4h8.8M7.6 10.6h8.8M7.6 13.8h8.8M7.6 17h8.8" stroke-width="1.3"/>'),
  broad: svg('<path d="M5 3.6h14v16.8H5z"/><path d="M9.6 9.2h4.8M9.6 12h4.8M9.6 14.8h4.8" stroke-width="1.3"/>'),
  cheia: svg('<path d="M4.4 9V4.4H9M15 4.4h4.6V9M19.6 15v4.6H15M9 19.6H4.4V15"/>'),
  calm: svg('<path d="M4 12h16"/>'),
  lively: svg('<path d="M3.4 12c1.4-6.4 2.9-6.4 4.3 0s2.9 6.4 4.3 0 2.9-6.4 4.3 0 2.9 6.4 4.3 0"/>'),
  press: svg('<path d="M2.8 13.4c4.6-5.2 8.4-7.6 18.4-4.6-6.4.6-10.6 7.4-18.4 4.6z" fill="currentColor"/>'),
  steady: svg('<path d="M3 12c.9-4.4 1.9-4.4 2.8 0s1.9 4.2 2.8 0 1.6-2.6 2.5-1.2c.7 1.1 1.4 1.2 2.5 1.2H21"/>'),
  chisel: svg('<path d="M6.2 17.5 13.6 6.5h4.2L10.4 17.5z" fill="currentColor"/>'),
  round: svg('<circle cx="12" cy="12" r="5" fill="currentColor"/>'),
};

/** A button (or other element) shows an icon and keeps its name: for VoiceOver, and as a mouse's tooltip. */
export function setIcon(el, icon, name = null) {
  if (!el) return el;
  el.innerHTML = ICON[icon];
  if (name) nameIt(el, name);
  return el;
}

export function nameIt(el, name) {
  el.setAttribute('aria-label', name);
  el.title = name;
}
