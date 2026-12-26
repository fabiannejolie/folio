// Os desenhos dos menus: cada opção é a figura da coisa, a nanquim e aguada, 32 × 32, como as coisas que estão na mesa
// (objetos.js). O que não é coisa nenhuma (fechar, setas, desfazer) continua a ser só um traço (icons.js).
const T = '#3b2a1a'; // o nanquim
const f = (d) => `<svg class="fig" viewBox="0 0 32 32" aria-hidden="true" fill="none" stroke="${T}" stroke-width="1.15" stroke-linecap="round" stroke-linejoin="round">${d}</svg>`;
const p = (d, cor, mais = '') => `<path d="${d}" fill="${cor}" ${mais}/>`;
const l = (d, cor = T, w = 0.9, mais = '') => `<path d="${d}" stroke="${cor}" stroke-width="${w}" ${mais}/>`;
const luz = (d, k = 0.45, w = 1) => l(d, '#fff', w, `opacity="${k}"`);
const nada = 'stroke="none"';

const livro = (x, y, w, h, cor, fita = '#e0bf72') =>
  `${p(`M${x} ${y}h${w}v${h}h-${w}z`, cor)}${l(`M${x + 0.6} ${y + 3}h${w - 1.2}M${x + 0.6} ${y + h - 3.4}h${w - 1.2}`, fita, 1.1)}${luz(`M${x + 1.5} ${y + 5}v${h - 10}`, 0.3)}`;
const aberto = (dy = 0) =>
  `${p(`M3.6 ${11.4 + dy}h24.8v15.4H3.6z`, '#7d3b2a')}${p(`M16 ${11.6 + dy}c-2.8-2.4-7-2.7-11-1.7v14.8c4-1 8.2-.7 11 1.6z`, '#f7ecd2')}${p(`M16 ${11.6 + dy}c2.8-2.4 7-2.7 11-1.7v14.8c-4-1-8.2-.7-11 1.6z`, '#eadbb8')}${l(`M7.2 ${13.4 + dy}c2.2-.4 4.5-.2 6.6.8M7.2 ${16.4 + dy}c2.2-.4 4.5-.2 6.6.8M7.2 ${19.4 + dy}c2.2-.4 4.5-.2 6.6.8M18.2 ${14.2 + dy}c2.1-1 4.4-1.2 6.6-.8M18.2 ${17.2 + dy}c2.1-1 4.4-1.2 6.6-.8`, '#8d7756', 0.8)}`;
const chama = (x, y, k) =>
  `${p(`M${x} ${y - 7 * k}c${2.6 * k} ${3 * k} ${2.8 * k} ${4.4 * k} ${2.2 * k} ${5.6 * k}c-.8 ${1.8 * k}-${3.6 * k} ${1.8 * k}-${4.4 * k} 0c-.6-${1.2 * k}-.4-${2.6 * k} ${2.2 * k}-${5.6 * k}z`, '#f2a32c', 'stroke="#b5541a" stroke-width=".8"')}<ellipse cx="${x}" cy="${y - 1.3 * k}" rx="${0.9 * k}" ry="${1.5 * k}" fill="#fff0b8" stroke="none"/>`;
const vela = (x, y, h, k) => `${p(`M${x - 2.4} ${y - h}h4.8v${h}h-4.8z`, '#f3e6c4')}${l(`M${x} ${y - h}v-1.4`)}${chama(x, y - h - 0.8, k)}${p(`M${x - 4.6} ${y}h9.2l-1.4 2h-6.4z`, '#c2923e')}`;
const arca = (tampa) =>
  `${tampa}${p('M4.6 16.4h22.8v10.8H4.6z', '#9a6231')}${l('M4.8 21.8h22.4', '#6d4320')}${p('M8 16.4h2.4v10.8H8zM21.6 16.4H24v10.8h-2.4z', '#c79a45', 'stroke-width=".8"')}${p('M14.2 15.6h3.6v4.6h-3.6z', '#d8ae57', 'stroke-width=".9"')}<circle cx="16" cy="17.7" r=".75" fill="${T}" stroke="none"/>`;
const seta = (d) => l(d, '#a3301f', 2);
const folha = (x, y, w, h, cor, giro = 0) => `<path d="M${x} ${y}h${w}v${h}h-${w}z" fill="${cor}" transform="rotate(${giro} ${x + w / 2} ${y + h / 2})"/>`;

export const FIGURA = {
  // folhas impressas, com o canto dobrado
  file: f(`${folha(7, 5, 16, 22, '#e2d1a8', -7)}${p('M8.5 4.5h11.5l5 5v18h-16.5z', '#faf0d8')}${p('M20 4.5v5h5z', '#dcc797')}${l('M11.2 9.5h6M11.2 12.8h10.8M11.2 15.6h10.8M11.2 18.4h10.8M11.2 21.2h10.8M11.2 24h6.5', '#8d7756')}`),
  // a pasta de cartolina, com papéis dentro
  folder: f(`${p('M3.5 9V7.2h9l2.2 2.6h13v4H3.5z', '#c7994d')}${folha(7, 7.8, 17, 12, '#fbf2dc', -3)}${l('M9.5 11.2l11-.6', '#8d7756')}${p('M2.8 13.2h26.4l-1.7 14H4.5z', '#e2b765')}${luz('M4.7 14.7h22.6', 0.5)}${p('M11 17.5h10v4.4H11z', '#f8eccd', 'stroke-width=".8"')}${l('M12.8 19.7h6.4', '#8d7756')}`),
  // uma prateleira de livros
  shelf: f(`${livro(4, 7, 5, 18, '#37507a')}${livro(9, 5, 4.6, 20, '#8c2f26')}${livro(13.6, 9, 4.4, 16, '#c08a35', '#7a4a1c')}${livro(18, 6.5, 5, 18.5, '#2f5a4a')}${livro(23, 8.5, 4.6, 16.5, '#5d3a5e')}${p('M2 25h28v3.2H2z', '#8a5a30')}`),
  loupe: f(`${l('M19.5 19.5l8 8', T, 5)}${l('M20.3 20.3l7 7', '#8a4f2a', 3)}<circle cx="13" cy="13" r="8.8" fill="#c79a45"/><circle cx="13" cy="13" r="6.7" fill="#dbeaec"/>${luz('M8.8 12c.4-2 1.8-3.3 3.7-3.7', 0.95, 1.6)}`),
  index: f(`${folha(6, 6.5, 19, 19, '#dcc797', 6)}${p('M5.5 5.5h20.5v21H5.5z', '#fbf2dc')}${l('M5.8 10h20', '#b5402c', 1.1)}${l('M9 13.8h9M9 17h11M9 20.2h8M9 23.4h10', '#8d7756')}${l('M22.7 13.8h.6M22.7 17h.6M22.7 20.2h.6M22.7 23.4h.6', T, 1.3)}`),
  mapa: f(`${p('M3.5 8.5l8-3v18l-8 3z', '#f1e0b4')}${p('M11.5 5.5l9 3v18l-9-3z', '#dfca94')}${p('M20.5 8.5l8-3v18l-8 3z', '#f1e0b4')}${p('M3.9 18c3-2.5 5 .5 7.6-1.5v6.6l-7.6 2.9z', '#8fb0a5', nada)}${l('M6 12.5c4-2 6 5 10 2.5s4-1.5 5.5-3', '#a3301f', 1.2, 'stroke-dasharray="1.6 2"')}${l('M23 9.8l3 3M26 9.8l-3 3', '#a3301f', 1.5)}`),
  pages: f(`${folha(9, 4.5, 15, 20, '#dcc797', 9)}${folha(8, 5.5, 15, 20, '#ecdcb4', 3)}${folha(7, 6.5, 15, 20, '#fbf2dc', -4)}<g transform="rotate(-4 14.5 16.5)">${l('M9.5 10.5h10M9.5 13.5h10M9.5 16.5h10M9.5 19.5h10', '#8d7756')}${l('M13.5 23.5h2', T)}</g>`),
  mark: f(`${l('M5 27.5c5-1.5 8 1 13-.5', '#8d7756', 1.1)}<g transform="rotate(45 16 14)">${p('M13.3 3.5h5.4v17h-5.4z', '#d9a032')}${l('M16 6v14.5', '#a86f1c')}${p('M13.3 1.5h5.4v3.6h-5.4z', '#c9594a')}${l('M13.3 5.2h5.4', '#d8d0c0', 1.6)}${p('M13.3 20.5h5.4L16 26.8z', '#f0d9ae')}${p('M15 24.5h2l-1 2.3z', T, nada)}</g>`),
  nota: f(`<g transform="rotate(-4 16 17)">${p('M5.5 7.5h21v14.5l-6 6h-15z', '#f3d878')}${p('M26.5 22h-6v6z', '#d3b04c')}${l('M9 14.5h14M9 18h14M9 21.5h8', '#8a6c2a')}</g><circle cx="16" cy="7.3" r="2.9" fill="#c23b2c"/>${luz('M15 6.5c.3-.5.7-.7 1.2-.7', 0.8)}`),
  dic: f(`${p('M7 5.5h17.5v21.5H8.5A2.5 2.5 0 0 1 6 24.5V7a1.5 1.5 0 0 1 1-1.5z', '#31473c')}${p('M8.5 24h16v3.2h-16a1.6 1.6 0 0 1 0-3.2z', '#f7ecd2')}${p('M24.5 8h2.7v3.6h-2.7z', '#b5402c', 'stroke-width=".8"')}${p('M24.5 12.8h2.7v3.6h-2.7z', '#d6a43c', 'stroke-width=".8"')}${p('M24.5 17.6h2.7v3.6h-2.7z', '#44698c', 'stroke-width=".8"')}${l('M11.6 18.5l3.7-9 3.7 9M12.8 15.6h5', '#e0bf72', 1.5)}`),
  ia: f(`${p('M3.5 8h25v17.5h-25z', '#f4e6c5')}${l('M3.8 25.2l9.7-8.7M28.2 25.2l-9.7-8.7', '#8d7756')}${p('M3.5 8h25L16 18.8z', '#e8d5a8')}<circle cx="16" cy="17.5" r="4.2" fill="#ab2f24"/><circle cx="16" cy="17.5" r="2.6" stroke="#7a1c14" stroke-width=".8"/>${luz('M13.4 15.9c.5-.9 1.3-1.3 2.2-1.4', 0.55)}`),
  ouvir: f(`${l('M6 19v-3a10 10 0 0 1 20 0v3', T, 3.6)}${l('M6 18.5V16a10 10 0 0 1 20 0v2.5', '#c79a45', 1.7)}${p('M4 17.5h4.5a1.5 1.5 0 0 1 1.5 1.5v7a1.5 1.5 0 0 1-1.5 1.5H6.5a2.5 2.5 0 0 1-2.5-2.5z', '#6b3a26')}${p('M28 17.5h-4.5A1.5 1.5 0 0 0 22 19v7a1.5 1.5 0 0 0 1.5 1.5h2a2.5 2.5 0 0 0 2.5-2.5z', '#6b3a26')}${luz('M5.7 19.5v5M26.3 19.5v5', 0.35)}`),
  copy: f(`${folha(10.5, 4.5, 15.5, 19, '#33506e', 5)}${folha(6, 8, 15.5, 19, '#fbf2dc', -3)}<g transform="rotate(-3 13.7 17.5)">${l('M9 12.5h9.5M9 15.8h9.5M9 19.1h9.5M9 22.4h6', '#8d7756')}</g>`),
  // a arca onde se guarda tudo, e de onde volta
  keep: f(`${arca(p('M4.6 16.4c0-3.8 1.5-5.4 3.4-5.4h16c1.9 0 3.4 1.6 3.4 5.4z', '#b3763d'))}${seta('M16 1.8v6.4M13.2 5.7l2.8 2.8 2.8-2.8')}`),
  bring: f(`${arca(`${p('M6.5 9.5h19l1.9 6.9H4.6z', '#5a3617')}${folha(10, 9.5, 12, 8, '#fbf2dc', -4)}`)}${seta('M16 8.4V2M13.2 4.6L16 1.8l2.8 2.8')}`),
  trash: f(`<circle cx="13" cy="8.5" r="3.6" fill="#fbf2dc"/>${l('M11 8l2 1 1.7-1.6', '#8d7756')}<circle cx="19" cy="9.2" r="3" fill="#ecdcb4"/>${p('M6.5 11.5h19L23 28H9z', '#b98444')}${l('M10.3 12l2 15.8M14.2 12l.8 15.8M17.8 12l-.8 15.8M21.7 12l-2 15.8M7.2 16.5h17.6M8 21.5h16', '#7d5223')}${p('M5.5 10.3h21v2.4h-21z', '#cf9b57')}`),
  settings: f(`${l('M16 3.5v25M3.5 16h25M7.2 7.2l17.6 17.6M24.8 7.2L7.2 24.8', T, 5.6, 'stroke-linecap="butt"')}${l('M16 4.2v23.6M4.2 16h23.6M7.7 7.7l16.6 16.6M24.3 7.7L7.7 24.3', '#c2923e', 3.6, 'stroke-linecap="butt"')}<circle cx="16" cy="16" r="8.6" fill="#c2923e"/><circle cx="16" cy="16" r="3.4" fill="#5a4020"/>${luz('M10 14.5c.6-2.3 2.2-3.9 4.5-4.5', 0.6, 1.3)}`),
  // a bússola: para quem não sabe o caminho
  help: f(`<circle cx="16" cy="16.5" r="11.5" fill="#c79a45"/><circle cx="16" cy="16.5" r="8.8" fill="#fbf2dc"/>${l('M16 9.3v1.4M16 22.3v1.4M8.8 16.5h1.4M21.8 16.5h1.4', T, 1.1)}${p('M19.8 11.2l-2.3 6.8-3-3z', '#b5402c', 'stroke-width=".8"')}${p('M12.2 21.8l2.3-6.8 3 3z', '#4a5a66', 'stroke-width=".8"')}<path d="M13.6 5a2.4 2.4 0 1 1 4.8 0" stroke-width="1.5"/>`),
  clock: f(`<circle cx="16" cy="4.8" r="2.4" stroke="#a87a30" stroke-width="1.6"/>${p('M14.3 6.8h3.4v2.7h-3.4z', '#c79a45')}<circle cx="16" cy="18.5" r="10" fill="#c79a45"/><circle cx="16" cy="18.5" r="7.7" fill="#fbf2dc"/>${l('M16 12.3v1.2M16 23.5v1.2M9.8 18.5H11M21 18.5h1.2')}${l('M16 14.3v4.2l3 1.8', T, 1.5)}`),
  moon: f(`${p('M6 4.5h20v23H6z', '#28303f')}${p('M19.5 19.5a6.5 6.5 0 1 1-4.5-9.8 5.3 5.3 0 0 0 4.5 9.8z', '#f0d58a', 'stroke="#b8923f" stroke-width=".8"')}${l('M21.5 9.5v2M20.5 10.5h2M9.5 23.5v1.4M8.8 24.2h1.4', '#f0d58a', 0.9)}`),
  lampLeft: f(`<g transform="translate(5.5 4.5) scale(.82)">${aberto(1)}</g>${vela(5.5, 26, 8, 0.8)}`),
  lampRight: f(`<g transform="translate(.3 4.5) scale(.82)">${aberto(1)}</g>${vela(26.5, 26, 8, 0.8)}`),
  type: f(`${p('M7 11.5l5-5.5h14l-5 5.5z', '#c9ccce')}${p('M21 11.5L26 6v15.5l-5 6z', '#777d82')}${p('M7 11.5h14v16H7z', '#a3a9ad')}${l('M10.3 23.5l3.7-9 3.7 9M11.6 20.4h4.8', '#33383c', 1.7)}`),
  open: f(aberto()),
  flag: f(`${p('M10.5 3.5h11v25L16 23.5l-5.5 5z', '#c23b2c')}${l('M12.5 4v19.5M19.5 4v19.5', '#8f2218', 0.9)}`),
  certo: f(l('M6 17.5c2.3 1.5 4.2 3.9 5.7 7C14.5 17 19 11 26.5 6.5', '#a3301f', 3)),
  select: f(`${p('M6 4.5h20v23H6z', '#fbf2dc')}${l('M9 9.5h3v3H9zM9 15h3v3H9zM9 20.5h3v3H9z')}${l('M15 11h8M15 16.5h8M15 22h8', '#8d7756')}${l('M9 10.5l1.7 1.7L14 7.7M9 16l1.7 1.7 3.3-4.5', '#a3301f', 1.6)}`),
  // da vela que quase se apaga à que arde
  dim: f(vela(16, 26, 9, 0.6)),
  bright: f(`${vela(16, 27, 11, 1.15)}${l('M9 10.5L6.5 9M8.8 5.5L7 3.5M23 10.5L25.5 9M23.2 5.5L25 3.5', '#d08a1e', 1.3)}`),
  // como se arruma a estante
  pena: f(`${l('M4 28l6-7', T, 1.5)}${p('M9 22.5C9 13 16 5 28 3.5c-.3 5-2 8-4.5 10l-3 .3 1.5 1.2c-3 3.5-7 6-12.5 7.5z', '#f4e6c5')}${l('M9 22.5C13 15.5 18.5 10 25 6', '#8d7756')}${l('M13 17.5l-1.5-4M17 13.5l-1-4.5', '#8d7756', 0.8)}`),
  tintas: f(`${p('M16 5.5C8 5.5 3 10.5 3 16.5S7.5 27 13 27c3 0 1.5-3.5 3.5-4.5s4 1 7.5 0 5-3.5 5-7C29 9.5 23.5 5.5 16 5.5z', '#c99a5b')}<circle cx="9.5" cy="14" r="2.2" fill="#b5402c"/><circle cx="15" cy="10.5" r="2.2" fill="#e0ad3a"/><circle cx="21.5" cy="11.5" r="2.2" fill="#4b7a4e"/><circle cx="24" cy="17" r="2.2" fill="#37638c"/><circle cx="10.5" cy="21" r="1.7" fill="#5a3617"/>`),
  dado: f(`<g transform="rotate(-9 16 16)">${p('M16 3.5l11.5 5.5v13L16 28.5 4.5 22V9z', '#efe2c4')}${p('M16 3.5l11.5 5.5L16 14.8 4.5 9z', '#fbf3df')}${p('M16 14.8L27.5 9v13L16 28.5z', '#d9c79f')}<g fill="#a5362b"><ellipse cx="16" cy="9.2" rx="2.3" ry="1.2"/><ellipse cx="7.6" cy="14.2" rx="1.1" ry="1.5"/><ellipse cx="12.8" cy="23.2" rx="1.1" ry="1.5"/><ellipse cx="24.6" cy="13.7" rx="1.1" ry="1.5"/><ellipse cx="21.7" cy="18.5" rx="1.1" ry="1.5"/><ellipse cx="18.9" cy="23.3" rx="1.1" ry="1.5"/></g></g>`),
  regua: f(`<g transform="rotate(-38 16 16)">${p('M2 11.5h28v9.5H2z', '#dfb365')}${l('M5 11.8v4M8 11.8v2.4M11 11.8v4M14 11.8v2.4M17 11.8v4M20 11.8v2.4M23 11.8v4M26 11.8v2.4')}</g>`),
  ampulheta: f(`${p('M9 6.5c0 6 5 6.5 5 9.5s-5 3.5-5 9.5h14c0-6-5-6.5-5-9.5s5-3.5 5-9.5z', '#e6eeea')}${p('M11 9.5c1 3 3.5 3.8 5 5.5 1.5-1.7 4-2.5 5-5.5z', '#d9a032', 'stroke="none"')}${p('M10.3 25c.5-2.6 3.5-3 5.7-4.5 2.2 1.5 5.2 1.9 5.7 4.5z', '#d9a032', 'stroke="none"')}${l('M16 14.5v6', '#d9a032', 1)}${p('M7 3.5h18v3.2H7zM7 25.3h18v3.2H7z', '#8a5a30')}`),
  pacote: f(`${p('M4.5 9h23v17.5h-23z', '#c08c50')}${l('M16 9v17.5M4.5 16.5h23', '#f4e6c5', 1.7)}${p('M16 9C12 9 9.5 7 10.5 5s4 0 5.5 4zM16 9c4 0 6.5-2 5.5-4s-4 0-5.5 4z', '#f4e6c5')}`),
  titulo: f(`${livro(8, 4, 16.5, 24, '#8c2f26')}${p('M11 9.5h10.5v8H11z', '#f4e6c5', 'stroke-width=".8"')}${l('M13 12.3h6.5M14 14.9h4.5')}`),
  mao: f(`${livro(4, 6, 5, 20, '#37507a')}${livro(23, 6, 5, 20, '#2f5a4a')}<g transform="translate(0 -1)">${livro(13.3, 3.5, 5, 19, '#c08a35', '#7a4a1c')}</g>${seta('M9.5 29h13M12 26.8L9.5 29l2.5 2.2M20 26.8l2.5 2.2-2.5 2.2')}`),
  solto: f(`${livro(5, 7, 5.5, 20, '#8c2f26')}${livro(12.5, 7, 5.5, 20, '#c08a35', '#7a4a1c')}${livro(20, 7, 5.5, 20, '#2f5a4a')}`),
};
