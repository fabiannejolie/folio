// Lê QR codes numa imagem (ISO/IEC 18004), para os navegadores que não sabem sozinhos (qr.js). Roda num worker.

// ------------------------------------------------------------------ preto e branco
function binario({ px, w, h }) {
  const L = new Uint8Array(w * h);
  for (let i = 0; i < L.length; i++) L[i] = (px[i * 4] * 77 + px[i * 4 + 1] * 151 + px[i * 4 + 2] * 28) >> 8;
  // o limiar de cada ponto: a média em volta (soma acumulada), um pouco para o escuro
  const S = new Float64Array((w + 1) * (h + 1));
  for (let y = 0; y < h; y++) {
    let s = 0;
    for (let x = 0; x < w; x++) {
      s += L[y * w + x];
      S[(y + 1) * (w + 1) + x + 1] = S[y * (w + 1) + x + 1] + s;
    }
  }
  const R = Math.max(12, Math.round(Math.min(w, h) / 14));
  const B = new Uint8Array(w * h);
  for (let y = 0; y < h; y++) {
    const y0 = Math.max(0, y - R);
    const y1 = Math.min(h, y + R + 1);
    for (let x = 0; x < w; x++) {
      const x0 = Math.max(0, x - R);
      const x1 = Math.min(w, x + R + 1);
      const m = (S[y1 * (w + 1) + x1] - S[y0 * (w + 1) + x1] - S[y1 * (w + 1) + x0] + S[y0 * (w + 1) + x0]) / ((x1 - x0) * (y1 - y0));
      B[y * w + x] = L[y * w + x] < Math.min(0.88 * m, 200) ? 1 : 0;
    }
  }
  return B;
}

// ------------------------------------------------------------------ os três cantos
const razao = (c) => {
  const t = c[0] + c[1] + c[2] + c[3] + c[4];
  if (t < 7) return 0;
  const m = t / 7;
  const v = m * 0.62;
  return Math.abs(c[0] - m) < v && Math.abs(c[1] - m) < v && Math.abs(c[2] - 3 * m) < 3 * v && Math.abs(c[3] - m) < v && Math.abs(c[4] - m) < v ? m : 0;
};

/** Pelo ponto (x, y), na direção (dx, dy): o meio e o módulo do alvo, ou null. */
function cruza(B, w, h, x, y, dx, dy) {
  const em = (k) => {
    const X = Math.round(x + dx * k);
    const Y = Math.round(y + dy * k);
    return X < 0 || Y < 0 || X >= w || Y >= h ? -1 : B[Y * w + X];
  };
  if (em(0) !== 1) return null;
  const lado = (s) => {
    const c = [0, 0, 0];
    let k = s;
    for (let i = 0; i < 3; i++) {
      const cor = i === 1 ? 0 : 1;
      while (em(k) === cor) c[i]++, (k += s);
      if (!c[i] && i) return null;
    }
    return c;
  };
  const a = lado(-1);
  const b = lado(1);
  if (!a || !b) return null;
  const m = razao([a[2], a[1], a[0] + b[0] + 1, b[1], b[2]]);
  return m ? { d: (b[0] - a[0]) / 2, m } : null;
}

function alvos(B, w, h) {
  const out = [];
  for (let y = 0; y < h; y++) {
    const c = [0, 0, 0, 0, 0];
    let ini = 0;
    let cor = 0;
    for (let x = 0; x <= w; x++) {
      const v = x < w ? B[y * w + x] : 1 - cor;
      if (v === cor) continue;
      c.shift();
      c.push(x - ini);
      ini = x;
      const era = cor;
      cor = v;
      if (era !== 1) continue;
      const m0 = razao(c);
      if (!m0) continue;
      let cx = x - 1 - c[4] - c[3] - (c[2] - 1) / 2;
      const v1 = cruza(B, w, h, cx, y, 0, 1);
      if (!v1) continue;
      const cy = y + v1.d;
      const h1 = cruza(B, w, h, cx, cy, 1, 0);
      if (!h1 || h1.m > 2 * v1.m || v1.m > 2 * h1.m) continue;
      cx += h1.d;
      if (!cruza(B, w, h, cx, cy, 1, 1) && !cruza(B, w, h, cx, cy, 1, -1)) continue;
      const m = (h1.m + v1.m) / 2;
      const ja = out.find((q) => Math.hypot(q.x - cx, q.y - cy) < 3 * m);
      if (ja) {
        ja.x = (ja.x * ja.n + cx) / (ja.n + 1);
        ja.y = (ja.y * ja.n + cy) / (ja.n + 1);
        ja.m = (ja.m * ja.n + m) / (ja.n + 1);
        ja.n++;
      } else out.push({ x: cx, y: cy, m, n: 1 });
    }
  }
  return out.sort((a, b) => b.n - a.n).slice(0, 24);
}

function trios(P) {
  const out = [];
  for (let i = 0; i < P.length; i++)
    for (let j = i + 1; j < P.length; j++)
      for (let k = j + 1; k < P.length; k++) {
        const t = [P[i], P[j], P[k]];
        const ms = t.map((p) => p.m);
        if (Math.max(...ms) > 1.6 * Math.min(...ms)) continue;
        const d = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
        const ds = [[d(t[1], t[2]), 0], [d(t[0], t[2]), 1], [d(t[0], t[1]), 2]].sort((a, b) => b[0] - a[0]);
        const [dia, l1, l2] = ds.map((q) => q[0]);
        if (l1 > 1.35 * l2 || Math.abs(dia * dia - l1 * l1 - l2 * l2) > 0.28 * dia * dia) continue;
        const canto = t[ds[0][1]];
        let [a, b] = t.filter((p) => p !== canto);
        // a: em cima à direita, b: embaixo à esquerda (y cresce para baixo)
        if ((a.x - canto.x) * (b.y - canto.y) - (a.y - canto.y) * (b.x - canto.x) < 0) [a, b] = [b, a];
        out.push({ canto, a, b, erro: Math.abs(l1 / l2 - 1) + Math.abs((dia * dia) / (l1 * l1 + l2 * l2) - 1) + (Math.max(...ms) / Math.min(...ms) - 1) });
      }
  return out.sort((p, q) => p.erro - q.erro).slice(0, 40);
}

// ------------------------------------------------------------------ da imagem para os módulos
/** A perspectiva que leva quatro pontos (u, v) a quatro (x, y). */
function perspectiva(de, para) {
  const A = [];
  for (let i = 0; i < 4; i++) {
    const [u, v] = de[i];
    const [x, y] = para[i];
    A.push([u, v, 1, 0, 0, 0, -u * x, -v * x, x], [0, 0, 0, u, v, 1, -u * y, -v * y, y]);
  }
  for (let i = 0; i < 8; i++) {
    let p = i;
    for (let r = i + 1; r < 8; r++) if (Math.abs(A[r][i]) > Math.abs(A[p][i])) p = r;
    [A[i], A[p]] = [A[p], A[i]];
    if (Math.abs(A[i][i]) < 1e-12) return null;
    for (let r = 0; r < 8; r++) {
      if (r === i) continue;
      const f = A[r][i] / A[i][i];
      for (let c = i; c < 9; c++) A[r][c] -= f * A[i][c];
    }
  }
  const h = A.map((l, i) => l[8] / l[i]);
  return (u, v) => {
    const k = h[6] * u + h[7] * v + 1;
    return [(h[0] * u + h[1] * v + h[2]) / k, (h[3] * u + h[4] * v + h[5]) / k];
  };
}

/** O alvo pequeno (1:1:1) perto de onde devia estar. */
function alinhamento(B, w, h, ex, ey, ux, uy, vx, vy) {
  const em = (x, y) => {
    const X = Math.round(x);
    const Y = Math.round(y);
    return X < 0 || Y < 0 || X >= w || Y >= h ? 0 : B[Y * w + X];
  };
  let melhor = null;
  const passo = 0.25;
  for (let a = -5; a <= 5; a += passo)
    for (let b = -5; b <= 5; b += passo) {
      const x = ex + a * ux + b * vx;
      const y = ey + a * uy + b * vy;
      if (!em(x, y)) continue;
      let ok = 1;
      for (let j = -2; j <= 2; j++)
        for (let i = -2; i <= 2; i++) {
          if (!i && !j) continue;
          const escuro = Math.max(Math.abs(i), Math.abs(j)) === 2 ? 1 : 0;
          if (em(x + i * ux + j * vx, y + i * uy + j * vy) === escuro) ok++;
        }
      const nota = ok - 0.12 * Math.hypot(a, b);
      if (ok >= 21 && (!melhor || nota > melhor.nota + 1e-6)) melhor = { nota, soma: [x, y, 1] };
      else if (melhor && Math.abs(nota - melhor.nota) < 0.3) (melhor.soma[0] += x), (melhor.soma[1] += y), melhor.soma[2]++;
    }
  return melhor && [melhor.soma[0] / melhor.soma[2], melhor.soma[1] / melhor.soma[2]];
}

function amostrar(B, w, h, { canto, a, b }, N) {
  const L = N - 7;
  const [ux, uy] = [(a.x - canto.x) / L, (a.y - canto.y) / L];
  const [vx, vy] = [(b.x - canto.x) / L, (b.y - canto.y) / L];
  let de4 = [N - 3.5, N - 3.5];
  let p4 = [a.x + b.x - canto.x, a.y + b.y - canto.y];
  if (N > 21) {
    const k = N - 10; // (do centro do canto ao do alinhamento)
    const q = alinhamento(B, w, h, canto.x + k * (ux + vx), canto.y + k * (uy + vy), ux, uy, vx, vy);
    if (q) (de4 = [N - 6.5, N - 6.5]), (p4 = q);
  }
  const f = perspectiva([[3.5, 3.5], [N - 3.5, 3.5], [3.5, N - 3.5], de4], [[canto.x, canto.y], [a.x, a.y], [b.x, b.y], p4]);
  if (!f) return null;
  const M = new Uint8Array(N * N);
  for (let y = 0; y < N; y++)
    for (let x = 0; x < N; x++) {
      let s = 0;
      for (const [i, j] of [[0, 0], [-0.2, 0], [0.2, 0], [0, -0.2], [0, 0.2]]) {
        const [X, Y] = f(x + 0.5 + i, y + 0.5 + j).map(Math.round);
        if (X >= 0 && Y >= 0 && X < w && Y < h) s += B[Y * w + X] ? 1 : -1;
      }
      M[y * N + x] = s > 0 ? 1 : 0;
    }
  return { M, pontos: [[0, 0], [N, 0], [N, N], [0, N]].map(([x, y]) => f(x, y)) };
}

// ------------------------------------------------------------------ dos módulos para o texto
const ECC = [
  // letras de correção por bloco, e blocos, em cada versão (L, M, Q, H)
  [7, 10, 15, 20, 26, 18, 20, 24, 30, 18, 20, 24, 26, 30, 22, 24, 28, 30, 28, 28, 28, 28, 30, 30, 26, 28, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30],
  [10, 16, 26, 18, 24, 16, 18, 22, 22, 26, 30, 22, 22, 24, 24, 28, 28, 26, 26, 26, 26, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28],
  [13, 22, 18, 26, 18, 24, 18, 22, 20, 24, 28, 26, 24, 20, 30, 24, 28, 28, 26, 30, 28, 30, 30, 30, 30, 28, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30],
  [17, 28, 22, 16, 22, 28, 26, 26, 24, 28, 24, 28, 22, 24, 24, 30, 28, 28, 26, 28, 30, 24, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30],
];
const BLOCOS = [
  [1, 1, 1, 1, 1, 2, 2, 2, 2, 4, 4, 4, 4, 4, 6, 6, 6, 6, 7, 8, 8, 9, 9, 10, 12, 12, 12, 13, 14, 15, 16, 17, 18, 19, 19, 20, 21, 22, 24, 25],
  [1, 1, 1, 2, 2, 4, 4, 4, 5, 5, 5, 8, 9, 9, 10, 10, 11, 13, 14, 16, 17, 17, 18, 20, 21, 23, 25, 26, 28, 29, 31, 33, 35, 37, 38, 40, 43, 45, 47, 49],
  [1, 1, 2, 2, 4, 4, 6, 6, 8, 8, 8, 10, 12, 16, 12, 17, 16, 18, 21, 20, 23, 23, 25, 27, 29, 34, 34, 35, 38, 40, 43, 45, 48, 51, 53, 56, 59, 62, 65, 68],
  [1, 1, 2, 4, 4, 4, 5, 6, 8, 8, 11, 11, 16, 16, 18, 16, 19, 21, 25, 25, 25, 34, 30, 32, 35, 37, 40, 42, 45, 48, 51, 54, 57, 60, 63, 66, 70, 74, 77, 81],
];
const MASCARA = [
  (x, y) => (x + y) % 2 === 0,
  (x, y) => y % 2 === 0,
  (x) => x % 3 === 0,
  (x, y) => (x + y) % 3 === 0,
  (x, y) => (Math.floor(x / 3) + Math.floor(y / 2)) % 2 === 0,
  (x, y) => ((x * y) % 2) + ((x * y) % 3) === 0,
  (x, y) => (((x * y) % 2) + ((x * y) % 3)) % 2 === 0,
  (x, y) => (((x + y) % 2) + ((x * y) % 3)) % 2 === 0,
];
const bits = (v) => {
  let n = 0;
  for (; v; v &= v - 1) n++;
  return n;
};
const bch = (d, g, n) => {
  let r = d << n;
  const alto = 32 - Math.clz32(g);
  while (32 - Math.clz32(r) >= alto) r ^= g << (32 - Math.clz32(r) - alto);
  return (d << n) | r;
};

const EXP = new Uint8Array(512);
const LOG = new Uint8Array(256);
for (let i = 0, x = 1; i < 255; i++) {
  EXP[i] = EXP[i + 255] = x;
  LOG[x] = i;
  x = (x << 1) ^ (x & 128 ? 0x11d : 0);
}
const vezes = (a, b) => (a && b ? EXP[LOG[a] + LOG[b]] : 0);

/** Reed-Solomon: conserta o bloco no lugar. Falso: não dá. */
function consertar(d, n) {
  const S = [];
  let ruim = false;
  for (let i = 0; i < n; i++) {
    let s = 0;
    for (const v of d) s = vezes(s, EXP[i]) ^ v;
    S.push(s);
    if (s) ruim = true;
  }
  if (!ruim) return true;
  let C = [1];
  let P = [1];
  let L = 0;
  let m = 1;
  let b = 1;
  for (let i = 0; i < n; i++) {
    let e = S[i];
    for (let k = 1; k <= L; k++) e ^= vezes(C[k] || 0, S[i - k]);
    if (!e) {
      m++;
      continue;
    }
    const T = C.slice();
    const q = EXP[LOG[e] + 255 - LOG[b]];
    for (let k = 0; k < P.length; k++) C[k + m] = (C[k + m] || 0) ^ vezes(q, P[k]);
    if (2 * L <= i) (L = i + 1 - L), (P = T), (b = e), (m = 1);
    else m++;
  }
  if (2 * L > n) return false;
  C = Array.from(C, (v) => v || 0).slice(0, L + 1);
  const O = Array.from({ length: n }, (_, i) => {
    let v = 0;
    for (let k = 0; k <= Math.min(i, L); k++) v ^= vezes(C[k], S[i - k]);
    return v;
  });
  let achados = 0;
  for (let p = 0; p < d.length; p++) {
    const inv = (255 - p) % 255; // x⁻¹
    let z = 0;
    let dz = 0;
    for (let k = 0; k <= L; k++) {
      const t = vezes(C[k], EXP[(inv * k) % 255]);
      z ^= t;
      if (k % 2) dz ^= t;
    }
    if (z) continue;
    achados++;
    let o = 0;
    for (let k = 0; k < n; k++) o ^= vezes(O[k], EXP[(inv * k) % 255]);
    if (!dz) return false;
    // (dz é x⁻¹·C′(x⁻¹), e as síndromes começam em α⁰)
    d[d.length - 1 - p] ^= EXP[LOG[o] + 255 - LOG[dz]] * (o ? 1 : 0);
  }
  return achados === L;
}

function alinhos(v) {
  if (v < 2) return [];
  const n = Math.floor(v / 7) + 2;
  const passo = v === 32 ? 26 : Math.ceil((v * 4 + 4) / (n * 2 - 2)) * 2;
  const out = [6];
  for (let p = v * 4 + 10; out.length < n; p -= passo) out.splice(1, 0, p);
  return out;
}

const ALFA = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ $%*+-./:';
export function decifrar(M, N) {
  const v = (N - 17) / 4;
  const em = (x, y) => M[y * N + x];
  // que correção e que máscara
  let f1 = 0;
  let f2 = 0;
  const c1 = [[8, 0], [8, 1], [8, 2], [8, 3], [8, 4], [8, 5], [8, 7], [8, 8], [7, 8], [5, 8], [4, 8], [3, 8], [2, 8], [1, 8], [0, 8]];
  c1.forEach(([x, y], i) => (f1 |= em(x, y) << i));
  for (let i = 0; i < 8; i++) f2 |= em(N - 1 - i, 8) << i;
  for (let i = 8; i < 15; i++) f2 |= em(8, N - 15 + i) << i;
  let melhor = [99, 0];
  for (let d = 0; d < 32; d++) {
    const c = bch(d, 0x537, 10) ^ 0x5412;
    const e = Math.min(bits(c ^ f1), bits(c ^ f2));
    if (e < melhor[0]) melhor = [e, d];
  }
  if (melhor[0] > 3) return null;
  const nivel = [1, 0, 3, 2][melhor[1] >> 3];
  const mask = MASCARA[melhor[1] & 7];
  // o que não é dado
  const F = new Uint8Array(N * N);
  const bloco = (x0, y0, w, h) => {
    for (let y = Math.max(0, y0); y < Math.min(N, y0 + h); y++) for (let x = Math.max(0, x0); x < Math.min(N, x0 + w); x++) F[y * N + x] = 1;
  };
  bloco(0, 0, 9, 9);
  bloco(N - 8, 0, 8, 9);
  bloco(0, N - 8, 9, 8);
  bloco(6, 0, 1, N);
  bloco(0, 6, N, 1);
  const A = alinhos(v);
  for (const y of A) for (const x of A) if (!((x === 6 && y === 6) || (x === 6 && y === N - 7) || (x === N - 7 && y === 6))) bloco(x - 2, y - 2, 5, 5);
  if (v >= 7) bloco(N - 11, 0, 3, 6), bloco(0, N - 11, 6, 3);
  // as letras, em zigue-zague
  const cru = [];
  let b = 0;
  let nb = 0;
  let sobe = true;
  for (let x = N - 1; x > 0; x -= 2) {
    if (x === 6) x--;
    for (let k = 0; k < N; k++) {
      const y = sobe ? N - 1 - k : k;
      for (const X of [x, x - 1]) {
        if (F[y * N + X]) continue;
        b = (b << 1) | (em(X, y) ^ (mask(X, y) ? 1 : 0));
        if (++nb === 8) cru.push(b), (b = nb = 0);
      }
    }
    sobe = !sobe;
  }
  const nE = ECC[nivel][v - 1];
  const nB = BLOCOS[nivel][v - 1];
  const curtos = nB - (cru.length % nB);
  const curto = Math.floor(cru.length / nB) - nE;
  const bl = Array.from({ length: nB }, () => []);
  let p = 0;
  for (let i = 0; i <= curto; i++) for (let j = 0; j < nB; j++) if (i < curto || j >= curtos) bl[j].push(cru[p++]);
  for (let i = 0; i < nE; i++) for (let j = 0; j < nB; j++) bl[j].push(cru[p++]);
  const dados = [];
  for (const d of bl) {
    if (!consertar(d, nE)) return null;
    dados.push(...d.slice(0, d.length - nE));
  }
  // os segmentos
  let at = 0;
  const ler = (n) => {
    let r = 0;
    for (; n > 0; n--, at++) r = r * 2 + ((dados[at >> 3] >> (7 - (at & 7))) & 1);
    return r;
  };
  const total = dados.length * 8;
  const g = v < 10 ? 0 : v < 27 ? 1 : 2;
  let texto = '';
  let bytes = [];
  const soltar = () => {
    if (!bytes.length) return;
    const u = Uint8Array.from(bytes);
    bytes = [];
    try {
      texto += new TextDecoder('utf-8', { fatal: true }).decode(u);
    } catch {
      texto += new TextDecoder('windows-1252').decode(u);
    }
  };
  while (total - at >= 4) {
    const modo = ler(4);
    if (!modo) break;
    if (modo !== 4 && modo !== 7) soltar();
    if (modo === 1) {
      let n = ler([10, 12, 14][g]);
      for (; n >= 3; n -= 3) texto += String(ler(10)).padStart(3, '0');
      if (n === 2) texto += String(ler(7)).padStart(2, '0');
      else if (n) texto += ler(4);
    } else if (modo === 2) {
      let n = ler([9, 11, 13][g]);
      for (; n >= 2; n -= 2) {
        const q = ler(11);
        texto += ALFA[Math.floor(q / 45)] + ALFA[q % 45];
      }
      if (n) texto += ALFA[ler(6)];
    } else if (modo === 4) {
      let n = ler([8, 16, 16][g]);
      if (at + 8 * n > total) return null;
      while (n--) bytes.push(ler(8));
    } else if (modo === 7) {
      const q = ler(8);
      if (q >= 192) ler(16);
      else if (q >= 128) ler(8);
    } else if (modo === 8) {
      const n = ler([8, 10, 12][g]);
      const sj = [];
      for (let i = 0; i < n; i++) {
        const q = ler(13);
        const c = (Math.floor(q / 0xc0) << 8) | q % 0xc0;
        const s = c + (c < 0x1f00 ? 0x8140 : 0xc140);
        sj.push(s >> 8, s & 255);
      }
      texto += new TextDecoder('shift_jis').decode(Uint8Array.from(sj));
    } else return null;
  }
  soltar();
  return texto || null;
}

// ------------------------------------------------------------------ tudo junto
export function lerImagem({ px, w, h }) {
  const B = binario({ px, w, h });
  const out = [];
  const usados = new Set();
  for (const t of trios(alvos(B, w, h))) {
    if ([t.canto, t.a, t.b].some((p) => usados.has(p))) continue;
    const m = (t.canto.m + t.a.m + t.b.m) / 3;
    const lado = (Math.hypot(t.a.x - t.canto.x, t.a.y - t.canto.y) + Math.hypot(t.b.x - t.canto.x, t.b.y - t.canto.y)) / 2;
    const v0 = Math.round((lado / m + 7 - 17) / 4);
    for (const v of [v0, v0 + 1, v0 - 1, v0 + 2, v0 - 2]) {
      if (v < 1 || v > 40) continue;
      const N = 17 + 4 * v;
      const s = amostrar(B, w, h, t, N);
      const texto = s && decifrar(s.M, N);
      if (!texto) continue;
      out.push({ texto, pontos: s.pontos });
      for (const p of [t.canto, t.a, t.b]) usados.add(p);
      break;
    }
  }
  return out;
}

if (typeof WorkerGlobalScope !== 'undefined')
  onmessage = ({ data: { id, w, h, px } }) => {
    let achados = [];
    try {
      achados = lerImagem({ px: new Uint8ClampedArray(px), w, h });
    } catch (e) {
      console.warn('qr', e);
    }
    postMessage({ id, achados });
  };
