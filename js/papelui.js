// O papel de que são feitos os menus: uma folha gasta, de beira irregular, com a sombra que ela faz. É pintada uma vez só,
// num quadrado que o CSS estica em nove partes (border-image): os cantos ficam, as beiras e o miolo repetem-se sem emenda.
const FORA = 14; // o que a sombra ocupa em volta (como no CSS)
const CANTO = 40;
const P = 220; // de quanto em quanto se repete
const LADO = CANTO * 2 + P;

/** Ruído que se repete de P em P. */
function ruido(semente) {
  const h = (i, j) => {
    const s = Math.sin(i * 127.1 + j * 311.7 + semente * 74.7) * 43758.5453;
    return s - Math.floor(s);
  };
  const suave = (t) => t * t * (3 - 2 * t);
  return (x, y, n) => {
    const u = (((x - CANTO) / P) * n + 8 * n) % n;
    const v = (((y - CANTO) / P) * n + 8 * n) % n;
    const i = Math.floor(u);
    const j = Math.floor(v);
    const a = suave(u - i);
    const b = suave(v - j);
    const i1 = (i + 1) % n;
    const j1 = (j + 1) % n;
    return (h(i, j) * (1 - a) + h(i1, j) * a) * (1 - b) + (h(i, j1) * (1 - a) + h(i1, j1) * a) * b;
  };
}

function folha([r, g, b], [qr, qg, qb], sombra) {
  const k = (window.devicePixelRatio || 1) > 1.2 ? 1.5 : 1;
  const N = LADO * k;
  const cv = document.createElement('canvas');
  cv.width = cv.height = N;
  const x = cv.getContext('2d');
  const im = x.createImageData(N, N);
  const n = ruido(3);
  const d = im.data;
  for (let j = 0; j < N; j++)
    for (let i = 0; i < N; i++) {
      const X = (i + 0.5) / k;
      const Y = (j + 0.5) / k;
      // a quanto está da beira, e quanto a beira ali entra
      const dx = Math.min(X, LADO - X) - FORA;
      const dy = Math.min(Y, LADO - Y) - FORA;
      const lado = X < LADO / 2 ? 0 : 60;
      const cima = Y < LADO / 2 ? 0 : 90;
      const ex = 2.6 * n(lado, Y, 14) + 1.5 * n(lado + 20, Y, 44);
      const ey = 2.6 * n(X, cima, 14) + 1.5 * n(X, cima + 20, 44);
      const cx = Math.max(0, 7 - (dx - ex));
      const cy = Math.max(0, 7 - (dy - ey));
      const dentro = cx && cy ? 7 - Math.hypot(cx, cy) : Math.min(dx - ex, dy - ey);
      const o = (j * N + i) * 4;
      const a = Math.min(1, Math.max(0, dentro * k + 0.5));
      if (!a) continue;
      // manchas largas, grão fino, e a beira mais tostada
      const nuvem = n(X, Y, 3) * 0.6 + n(X, Y, 7) * 0.4 - 0.5;
      const grao = n(X, Y, 110) - 0.5;
      const fibra = n(X * 1, Y, 55) - 0.5;
      const beira = Math.exp(-dentro / 5.5) * (0.5 + 0.7 * n(X, Y, 11)) + 0.55 * Math.exp(-dentro / 1.3);
      const q = Math.min(1, Math.max(0, beira * 0.62));
      const l = 1 + 0.075 * nuvem + 0.045 * grao + 0.03 * fibra;
      d[o] = (r + (qr - r) * q) * l;
      d[o + 1] = (g + (qg - g) * q) * l;
      d[o + 2] = (b + (qb - b) * q) * (l + 0.05 * nuvem);
      d[o + 3] = a * 255;
    }
  const so = document.createElement('canvas');
  so.width = so.height = N;
  so.getContext('2d').putImageData(im, 0, 0);
  for (const [cor, borrao, desce] of [
    [`rgb(24 14 4 / ${sombra})`, 11, 3],
    [`rgb(24 14 4 / ${sombra * 0.8})`, 2.5, 1],
  ]) {
    x.shadowColor = cor;
    x.shadowBlur = borrao * k;
    x.shadowOffsetY = desce * k;
    x.drawImage(so, 0, 0);
  }
  return new Promise((ok) => cv.toBlob((bl) => ok(bl && { url: URL.createObjectURL(bl), k }), 'image/png'));
}

/** Pinta a folha do dia e a da noite, e diz ao CSS que as há. */
export async function papelDosMenus() {
  // (uma de cada vez, quando não há mais nada a fazer)
  const folga = () => new Promise((ok) => (window.requestIdleCallback ? requestIdleCallback(ok, { timeout: 1500 }) : setTimeout(ok, 300)));
  await folga();
  const dia = await folha([246, 236, 212], [176, 128, 70], 0.34);
  await folga();
  const noite = await folha([214, 190, 143], [112, 70, 32], 0.6);
  if (!dia || !noite) return; // (ficam as cores lisas)
  const { style, dataset } = document.body;
  style.setProperty('--folha-dia', `url(${dia.url})`);
  style.setProperty('--folha-noite', `url(${noite.url})`);
  style.setProperty('--folha-corte', String(CANTO * dia.k));
  dataset.papel = '';
}
