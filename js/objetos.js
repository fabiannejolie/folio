// As coisas que estão sobre a mesa (mesa.js) no lugar de botões: canetas, lápis, óculos, cartões, uma carta lacrada… Cada
// uma é feita aqui de formas simples, deitada no plano XY com Z para quem olha, numa medida em que 64 é a largura de um
// botão. A luz é a da sala (roomlight.js): à vela ficam douradas, de dia têm o brilho da janela.
import * as THREE from 'three';
import { COMMON } from './bookmats.js';
import { roomUniforms, ROOM_GLSL } from './room.js';
import { roomLight, ROOM_LIGHT_GLSL, OPEN } from './roomlight.js';
import { canvasTexture } from './textures.js';

const VERT = /* glsl */ `
attribute vec3 cor;
attribute vec4 feito; // aspereza, metal, quanto é da tinta, quanto é do desenho
varying vec3 vP;
varying vec3 vN;
varying vec3 vL;
varying vec2 vUv;
varying vec3 vCor;
varying vec4 vFeito;
void main() {
  vec4 w = modelMatrix * vec4(position, 1.0);
  vP = w.xyz;
  vN = mat3(modelMatrix) * normal;
  vL = position;
  vUv = uv;
  vCor = cor;
  vFeito = feito;
  gl_Position = projectionMatrix * viewMatrix * w;
}`;
const FRAG = /* glsl */ `
varying vec3 vP;
varying vec3 vN;
varying vec3 vL;
varying vec2 vUv;
varying vec3 vCor;
varying vec4 vFeito;
uniform sampler2D arte;
uniform vec3 tinta;
uniform float vidro; // > 0: é a lente
${COMMON}
${ROOM_GLSL}
${ROOM_LIGHT_GLSL}
void main() {
  vec3 N = normalize(vN);
  if (!gl_FrontFacing) N = -N;
  vec3 V = normalize(cameraPosition - vP);
  float rough = vFeito.x;
  float metal = vFeito.y;
  vec3 cor = mix(vCor, tinta, vFeito.z);
  float grao = folioNoise(vL.xy * 1.7) - 0.5;
  if (vFeito.w > 0.0) {
    vec4 a = texture2D(arte, vUv);
    cor = mix(cor, a.rgb, a.a * vFeito.w);
  }
  cor *= 1.0 + 0.09 * grao * (1.0 - metal) * rough;
  vec2 gate;
  vec3 glint;
  vec3 E = folioAdapt(roomLightAt(vP, N, N, V, rough, gate, glint));
  float nv = clamp(dot(N, V), 0.0, 1.0);
  vec3 F0 = mix(vec3(0.045), cor, metal);
  vec3 F = F0 + (max(vec3(1.0 - rough), F0) - F0) * pow(1.0 - nv, 5.0);
  vec3 espelho = folioRoomEnv(reflect(-V, N), rough);
  if (vidro > 0.5) {
    float k = 0.05 + 0.5 * pow(1.0 - nv, 3.0);
    vec3 c = espelho * 0.5 + glint * 0.3;
    gl_FragColor = vec4(folioOut(c), k);
    return;
  }
  // rente à mesa há menos luz
  float perto = mix(0.62, 1.0, smoothstep(-1.0, 7.0, vL.z + 5.0 * max(0.0, N.z)));
  vec3 c = cor * (1.0 - metal) * E * perto + (espelho * mix(1.0, 0.8, rough) + glint * 0.6) * F * mix(perto, 1.0, metal * 0.5);
  gl_FragColor = vec4(folioOut(c), 1.0);
}`;

const branco = (() => {
  const t = new THREE.DataTexture(new Uint8Array([0, 0, 0, 0]), 1, 1);
  t.needsUpdate = true;
  return t;
})();
export const material = (arte = branco, vidro = false) =>
  new THREE.ShaderMaterial({
    uniforms: { ...roomUniforms, ...roomLight, ...OPEN, arte: { value: arte }, tinta: { value: new THREE.Color(0, 0, 0) }, vidro: { value: vidro ? 1 : 0 } },
    vertexShader: VERT,
    fragmentShader: FRAG,
    transparent: vidro,
    depthWrite: !vidro,
    side: THREE.DoubleSide,
  });

// ------------------------------------------------------------------ do que são feitas
const M = {
  latao: ['#e0b264', 0.3, 1],
  latao2: ['#a87a38', 0.42, 1],
  aco: ['#b9bcc0', 0.28, 1],
  chumbo: ['#6d7075', 0.5, 0.85],
  resina: ['#0d0d10', 0.22, 0],
  borracha: ['#17171a', 0.6, 0],
  couro: ['#2a1d16', 0.55, 0],
  madeira: ['#d8a86c', 0.6, 0],
  nogueira: ['#5a3218', 0.38, 0],
  papel: ['#efe6d2', 0.9, 0],
  papel2: ['#e2d5b8', 0.9, 0],
  kraft: ['#b58a58', 0.9, 0],
  osso: ['#ece0c6', 0.42, 0],
  goma: ['#eceae4', 0.75, 0],
  lacre: ['#a01f1a', 0.32, 0],
  barbante: ['#e6dcc4', 0.85, 0],
  verde: ['#2f5a45', 0.6, 0],
  vinho: ['#7a2230', 0.6, 0],
  azul: ['#28466b', 0.6, 0],
  tinta: ['#000000', 0.35, 0, 1],
  tintaPano: ['#000000', 0.7, 0, 1],
};

/** Junta as peças de uma coisa numa malha só. */
class Peca {
  constructor() {
    this.p = [];
    this.n = [];
    this.u = [];
    this.c = [];
    this.f = [];
  }

  /** g: a forma; de que é; onde: [x, y, z], giro: [x, y, z]; desenho: quanto do desenho leva. */
  por(g, de, [x, y, z] = [0, 0, 0], [rx, ry, rz] = [0, 0, 0], desenho = 0) {
    const s = g.index ? g.toNonIndexed() : g;
    s.applyMatrix4(new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz)), new THREE.Vector3(1, 1, 1)));
    const [hex, rough, metal, tinta = 0] = Array.isArray(de) ? de : M[de];
    const cor = new THREE.Color(hex);
    const { position: P, normal: N, uv: U } = s.attributes;
    for (let i = 0; i < P.count; i++) {
      this.p.push(P.getX(i), P.getY(i), P.getZ(i));
      this.n.push(N.getX(i), N.getY(i), N.getZ(i));
      this.u.push(U ? U.getX(i) : 0, U ? U.getY(i) : 0);
      this.c.push(cor.r, cor.g, cor.b);
      this.f.push(rough, metal, tinta, desenho);
    }
    g.dispose();
    if (s !== g) s.dispose();
    return this;
  }

  get geo() {
    const g = new THREE.BufferGeometry();
    for (const [nome, a, n] of [['position', this.p, 3], ['normal', this.n, 3], ['uv', this.u, 2], ['cor', this.c, 3], ['feito', this.f, 4]]) g.setAttribute(nome, new THREE.Float32BufferAttribute(a, n));
    return g;
  }
}

const caixa = (w, h, d, r = 1.2) => {
  // (as quinas de cima quebradas, para que apanhem a luz)
  const s = new THREE.Shape();
  const [a, b] = [w / 2 - r, h / 2 - r];
  s.moveTo(-a, -b).lineTo(a, -b).lineTo(a, b).lineTo(-a, b).lineTo(-a, -b);
  return chapa(s, d, r);
};
const chapa = (forma, d, r = 0.8, curvas = 10) => {
  const g = new THREE.ExtrudeGeometry(forma, { depth: Math.max(0.01, d - 2 * r), bevelEnabled: r > 0, bevelThickness: r, bevelSize: r, bevelSegments: 2, curveSegments: curvas });
  g.translate(0, 0, r);
  return g;
};
/** Um rolo deitado ao longo de Y: pontos [raio, y]. */
const torno = (pts, n = 28) => new THREE.LatheGeometry(pts.map(([r, y]) => new THREE.Vector2(r, y)), n);
/** Uma face com o desenho, a essa altura. */
const face = (w, h) => new THREE.PlaneGeometry(w, h);
const poligono = (pts) => {
  const s = new THREE.Shape();
  pts.forEach(([x, y], i) => (i ? s.lineTo(x, y) : s.moveTo(x, y)));
  s.closePath();
  return s;
};

// ------------------------------------------------------------------ os desenhos
const RES = 4;
const SERIF = '"Folio Serif", Georgia, serif';
export function tela(w, h, pinta) {
  const c = document.createElement('canvas');
  c.width = Math.round(w * RES);
  c.height = Math.round(h * RES);
  const g = c.getContext('2d');
  g.scale(RES, RES);
  g.translate(w / 2, h / 2);
  g.lineCap = g.lineJoin = 'round';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  pinta(g, w, h);
  return canvasTexture(c, { aniso: 8 });
}
const traco = (g, cor, larg, ...linhas) => {
  g.strokeStyle = cor;
  g.lineWidth = larg;
  for (const l of linhas) {
    g.beginPath();
    l.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y)));
    g.stroke();
  }
};
const estrela = (g, r, x = 0, y = 0) => {
  g.beginPath();
  for (let i = 0; i < 8; i++) {
    const a = (i * Math.PI) / 4 - Math.PI / 2;
    const q = i % 2 ? r * 0.3 : r;
    g.lineTo(x + Math.cos(a) * q, y + Math.sin(a) * q);
  }
  g.closePath();
  g.fill();
};
const volta = (g, para) => {
  // a seta que volta (ou, espelhada, a que refaz)
  g.scale(para, 1);
  g.beginPath();
  g.arc(1, 2, 7, -Math.PI * 0.95, Math.PI * 0.55);
  g.stroke();
  traco(g, g.strokeStyle, g.lineWidth, [[-10.5, -3.5], [-6, 2], [-0.6, -2.6]]);
};

// ------------------------------------------------------------------ as coisas
/** Cada uma: () => { geo, arte?, vidro?: geo }. `w`, `h`: o tamanho, para as que têm o do seu botão. */
export const COISAS = {
  pen() {
    const q = new Peca();
    const z = 9.5;
    q.por(torno([[0, -110], [9.5, -110], [9.5, -6], [9, -1], [8.2, 0]]), 'resina', [0, 0, z]);
    q.por(torno([[8.4, -40], [10.1, -39.5], [10.1, -35.5], [8.4, -35]]), 'latao', [0, 0, z]);
    q.por(torno([[8.2, 0], [9.3, 0.4], [9.3, 3.2], [8, 3.6]]), 'latao', [0, 0, z]);
    q.por(torno([[8, 3.6], [7.4, 8], [6.4, 15], [6.8, 17], [5.6, 17.6], [0, 17.6]]), 'resina', [0, 0, z]);
    q.por(torno([[9.55, -31], [9.9, -30.6], [9.9, -20.4], [9.55, -20]]), 'tinta', [0, 0, z]); // de que cor escreve
    // a pena
    const s = new THREE.Shape();
    s.moveTo(-4.6, 16).bezierCurveTo(-7, 23, -5.6, 28, -0.5, 41).lineTo(0.5, 41).bezierCurveTo(5.6, 28, 7, 23, 4.6, 16);
    const furo = new THREE.Path();
    furo.absarc(0, 25.5, 1.3, 0, Math.PI * 2);
    s.holes.push(furo);
    q.por(chapa(s, 2, 0.6, 14), 'latao', [0, 0, z + 1.2], [0.06, 0, 0]);
    q.por(face(0.7, 13), ['#1a1208', 0.9, 0], [0, 33, z + 1.75], [0.06, 0, 0]);
    return { geo: q.geo, risca: 41 };
  },
  pencil() {
    const q = new Peca();
    const z = 7;
    q.por(torno([[8, -110], [8, 5]], 6).rotateY(Math.PI / 6), 'tinta', [0, 0, z]);
    q.por(torno([[8, 5], [2.4, 27]], 30), 'madeira', [0, 0, z]);
    q.por(torno([[2.5, 26.6], [0.5, 34.5], [0, 34.8]], 18), 'tinta', [0, 0, z]);
    q.por(torno([[8.35, -52], [8.35, -48]], 6).rotateY(Math.PI / 6), 'latao', [0, 0, z]);
    return { geo: q.geo, risca: 35 };
  },
  marker() {
    const q = new Peca();
    const z = 11;
    q.por(torno([[0, -110], [11, -110], [11, -8], [10.2, 1], [8.8, 3]]), 'borracha', [0, 0, z]);
    q.por(torno([[11.1, -46], [11.3, -45.6], [11.3, -20.4], [11.1, -20]]), 'tinta', [0, 0, z]);
    q.por(torno([[8.8, 3], [8.4, 9], [7, 12], [0, 12]]), 'borracha', [0, 0, z]);
    q.por(chapa(poligono([[-5, 11], [5, 11], [5, 22], [-5, 29]]), 8, 1), 'tintaPano', [0, 0, z - 4]);
    return { geo: q.geo, risca: 29 };
  },
  eraser() {
    const q = new Peca();
    q.por(caixa(30, 52, 14, 3), 'goma', [0, 0, 0]);
    q.por(caixa(31.4, 32, 15.2, 0.6), 'azul', [0, -14, -0.4]);
    q.por(face(31, 5), 'papel', [0, -14, 15.1]);
    return { geo: q.geo, risca: 26, gira: 0.16 };
  },
  fone() {
    const q = new Peca();
    q.por(new THREE.TorusGeometry(21, 2.3, 12, 44, Math.PI), 'couro', [0, 2, 5]);
    q.por(new THREE.TorusGeometry(21, 0.9, 8, 44, Math.PI), 'aco', [0, 2, 7.1]);
    for (const s of [-1, 1]) {
      q.por(new THREE.CylinderGeometry(1.5, 1.5, 13, 12), 'aco', [21 * s, -2, 5.4]);
      const copo = torno([[0, 0], [10.6, 0], [11.4, 2.5], [11.2, 6], [9, 8], [8.4, 11], [0, 11.6]], 34).rotateX(Math.PI / 2);
      q.por(copo, 'resina', [19.5 * s, -11, 0], [0, 0.16 * s, 0]);
      q.por(torno([[8.2, 10.8], [8.6, 11.6], [6.6, 12], [0, 11.9]], 34).rotateX(Math.PI / 2), 'latao', [19.5 * s, -11, 0], [0, 0.16 * s, 0]);
    }
    return { geo: q.geo, gira: -0.12 };
  },
  carta() {
    const q = new Peca();
    const [w, h] = [54, 37];
    q.por(caixa(w, h, 2.4, 0.5), 'papel2');
    q.por(face(w - 1, h - 1), 'papel', [0, 0, 2.45], [0, 0, 0], 1);
    q.por(torno([[0, 0], [8.4, 0], [8.8, 1.4], [7.6, 2.6], [6.4, 2.2], [0, 2.3]], 26).rotateX(Math.PI / 2), 'lacre', [0, -1.5, 2.3]);
    const arte = tela(w - 1, h - 1, (g, W, H) => {
      traco(g, 'rgba(96,74,44,.5)', 0.6, [[-W / 2, -H / 2], [0, 1.5], [W / 2, -H / 2]]);
      traco(g, 'rgba(96,74,44,.28)', 0.5, [[-W / 2, H / 2], [-5, -2]], [[W / 2, H / 2], [5, -2]]);
      g.fillStyle = 'rgba(96,74,44,.1)';
      g.beginPath();
      g.moveTo(-W / 2, -H / 2);
      g.lineTo(0, 2.6);
      g.lineTo(W / 2, -H / 2);
      g.fill();
    });
    // o sinete: uma estrela no lacre
    const s = new THREE.Shape();
    for (let i = 0; i < 8; i++) {
      const a = (i * Math.PI) / 4 + Math.PI / 2;
      const r = i % 2 ? 1.4 : 4.6;
      s[i ? 'lineTo' : 'moveTo'](Math.cos(a) * r, Math.sin(a) * r);
    }
    q.por(chapa(s, 0.9, 0.25), ['#c8403a', 0.3, 0], [0, -1.5, 4.4]);
    return { geo: q.geo, arte, gira: 0.09 };
  },
  oculos() {
    const q = new Peca();
    const v = new Peca();
    for (const s of [-1, 1]) {
      q.por(new THREE.TorusGeometry(12, 1.25, 12, 44), 'latao', [15 * s, -5, 3.4]);
      v.por(new THREE.CircleGeometry(11.6, 40), 'aco', [15 * s, -5, 3.8]);
      // as hastes, dobradas para trás
      q.por(new THREE.CylinderGeometry(0.95, 0.95, 38, 10), 'latao', [9 * s, 11.5 + s, 1.4], [0, 0, Math.PI / 2 - 0.05 * s]);
      q.por(new THREE.CylinderGeometry(0.95, 0.95, 11, 10), 'latao', [27.4 * s, 5, 2.4], [0, 0, 0.13 * s]);
    }
    q.por(new THREE.TorusGeometry(4.4, 1.1, 10, 20, Math.PI), 'latao', [0, -4, 3.6]);
    return { geo: q.geo, vidro: v.geo, gira: 0.1 };
  },
  lupa() {
    const q = new Peca();
    const v = new Peca();
    q.por(new THREE.TorusGeometry(15.5, 2, 14, 52), 'latao', [-7, 7, 4]);
    q.por(new THREE.TorusGeometry(15.5, 0.8, 8, 52), 'latao2', [-7, 7, 6]);
    v.por(new THREE.CircleGeometry(14.6, 44), 'aco', [-7, 7, 4.6]);
    const a = (-3 * Math.PI) / 4; // do aro para o canto de baixo
    q.por(torno([[0, 15], [2.1, 15], [2.1, 21], [3, 21.4], [3, 23.4]], 20), 'latao', [-7, 7, 4], [0, 0, a]);
    q.por(torno([[2.7, 23.4], [3.6, 27], [3.1, 36], [3.9, 44], [2.6, 47], [0, 47.4]], 22), 'nogueira', [-7, 7, 4], [0, 0, a]);
    return { geo: q.geo, vidro: v.geo };
  },
  livros() {
    const q = new Peca();
    const um = (w, h, d, de, z, r, x = 0, y = 0) => {
      q.por(caixa(w, h, 1.6, 0.4), de, [x, y, z], [0, 0, r]);
      q.por(caixa(w - 2.4, h - 2.6, d, 0.2), 'papel', [x + 0.8, y, z + 1.4], [0, 0, r]);
      q.por(caixa(w, h, 1.6, 0.4), de, [x, y, z + d + 1], [0, 0, r]);
      return z + d + 2.6;
    };
    let z = um(38, 50, 7, 'vinho', 0, 0.12);
    z = um(35, 46, 6, 'azul', z, -0.1, 0.5, 0.6);
    z = um(31, 41, 5, 'verde', z, 0.03, -0.4, 0);
    q.por(face(27, 36), 'verde', [-0.4, 0, z + 0.12], [0, 0, 0.03], 1);
    const arte = tela(27, 36, (g, W, H) => {
      g.strokeStyle = '#e2bd6a';
      g.lineWidth = 0.7;
      g.strokeRect(-W / 2 + 1.6, -H / 2 + 1.6, W - 3.2, H - 3.2);
      traco(g, '#ecc877', 2, [[7, 0], [-7, 0]], [[-1.6, -6], [-7.6, 0], [-1.6, 6]]);
    });
    return { geo: q.geo, arte, gira: 0.05 };
  },
  estante() {
    const q = new Peca();
    q.por(caixa(46, 52, 1.6, 0.4), 'nogueira', [0, 0, 0]);
    for (const x of [-21.5, 21.5]) q.por(caixa(3, 52, 9, 0.4), 'nogueira', [x, 0, 1.6]);
    for (const y of [-24.5, -8.2, 8.2, 24.5]) q.por(caixa(40, 3, 9, 0.4), 'nogueira', [0, y, 1.6]);
    const cores = ['vinho', 'azul', 'verde'];
    [-23, -6.7, 9.7].forEach((y, l) => {
      for (let i = 0; i < 6; i++) q.por(caixa(4.6, 9 + ((i * 2 + l) % 3), 6, 0.4), cores[(i + l) % 3], [-16 + 5.4 * i, y + 4.5 + ((i * 2 + l) % 3) / 2, 1.6]);
    });
    return { geo: q.geo, gira: 0.03 };
  },
  lexico() {
    const q = new Peca();
    q.por(caixa(40, 52, 1.6, 0.4), 'azul', [0, 0, 0]);
    q.por(caixa(37.6, 49.4, 10, 0.2), 'papel', [0.8, 0, 1.4]);
    q.por(caixa(40, 52, 1.6, 0.4), 'azul', [0, 0, 11]);
    q.por(face(34, 46), 'azul', [0, 0, 12.7], [0, 0, 0], 1);
    const arte = tela(34, 46, (g, W, H) => {
      g.strokeStyle = '#e2bd6a';
      g.lineWidth = 0.8;
      g.strokeRect(-W / 2 + 1.6, -H / 2 + 1.6, W - 3.2, H - 3.2);
      g.font = '400 25px "Folio Serif", Georgia, serif';
      g.fillStyle = '#ecc877';
      g.fillText('α', 0, -1);
    });
    return { geo: q.geo, arte, gira: 0.05 };
  },
  indice() {
    // três fichas, a de cima com o sumário
    const q = new Peca();
    q.por(caixa(50, 35, 0.9, 0.2), 'papel2', [2, 2.6, 0], [0, 0, 0.1]);
    q.por(caixa(50, 35, 0.9, 0.2), 'papel', [-1, 1, 1], [0, 0, -0.05]);
    q.por(caixa(50, 35, 0.9, 0.2), 'papel', [0, -1, 2]);
    q.por(face(50, 35), 'papel', [0, -1, 2.98], [0, 0, 0], 1);
    const arte = tela(50, 35, (g, W, H) => {
      traco(g, '#b8392f', 0.8, [[-W / 2, -9], [W / 2, -9]]);
      traco(g, 'rgba(60,96,140,.4)', 0.45, ...[-3, 3, 9, 15].map((y) => [[-W / 2, y], [W / 2, y]]));
      traco(g, '#3b342b', 1.5, [[-19, -13], [-3, -13]]);
      [[-19, 8], [-15, 17], [-15, 12], [-19, 15]].forEach(([x, l], i) => traco(g, '#4a4238', 1.15, [[x, -5 + 6 * i], [x + l, -5 + 6 * i]], [[17, -5 + 6 * i], [19.5, -5 + 6 * i]]));
    });
    return { geo: q.geo, arte, gira: -0.06 };
  },
  fita() {
    // o marcador de tecido, da cor dele quando a página está marcada
    const s = poligono([[-8, 27], [8, 27], [8, -27], [0, -18], [-8, -27]]);
    const q = new Peca().por(chapa(s, 1.4, 0.4), 'tintaPano');
    q.por(face(0.7, 44), ['#ffffff', 0.8, 0, 0.72], [-5.6, 4, 1.5]).por(face(0.7, 44), ['#ffffff', 0.8, 0, 0.72], [5.6, 4, 1.5]);
    // (não está bem assente)
    for (let i = 0; i < q.p.length; i += 3) q.p[i + 2] += 1.6 + 1.5 * Math.sin(q.p[i + 1] * 0.13 + 0.8);
    return { geo: q.geo, gira: 0.14 };
  },
  folhinha() {
    const q = new Peca();
    q.por(caixa(40, 50, 0.9, 0.2), 'papel');
    q.por(face(40, 50), 'papel', [0, 0, 1], [0, 0, 0], 1);
    const arte = tela(40, 50, (g) => {
      const cor = ['#d3392f', '#e0a52c', '#3d8f6a', '#3f77b5'];
      g.fillStyle = cor[0];
      g.beginPath();
      g.moveTo(-9, -5);
      g.bezierCurveTo(-23, -14, -13, -23, -9, -16);
      g.bezierCurveTo(-5, -23, 5, -14, -9, -5);
      g.fill();
      g.fillStyle = cor[1];
      g.beginPath();
      for (let i = 0; i < 10; i++) {
        const a = (i * Math.PI) / 5 - Math.PI / 2;
        const r = i % 2 ? 3.4 : 7.6;
        g.lineTo(9.5 + Math.cos(a) * r, -12 + Math.sin(a) * r);
      }
      g.fill();
      g.fillStyle = cor[2];
      g.beginPath();
      g.moveTo(-9, 19);
      g.quadraticCurveTo(-19, 11, -9, 2);
      g.quadraticCurveTo(1, 11, -9, 19);
      g.fill();
      g.fillStyle = cor[3];
      g.beginPath();
      g.arc(9.5, 11, 7, 0, Math.PI * 2);
      g.arc(12.6, 8.6, 5.8, 0, Math.PI * 2, true);
      g.fill('evenodd');
    });
    return { geo: q.geo, arte, gira: -0.1 };
  },
  tipo() {
    // um tipo de chumbo, a letra de pé (a do avesso não se leria)
    const q = new Peca();
    q.por(caixa(31, 40, 16, 1.4), 'chumbo');
    q.por(face(26, 34), 'chumbo', [0, 0, 16.1], [0, 0, 0], 1);
    q.por(caixa(31.4, 2, 6, 0.3), ['#3c3e42', 0.7, 0.6], [0, -15, 10.4]);
    const arte = tela(26, 34, (g) => {
      g.fillStyle = '#111215';
      g.font = `400 33px ${SERIF}`;
      g.fillText('A', 0.8, 0.4);
      g.fillStyle = '#d6d8dc';
      g.fillText('A', 0, -0.6);
    });
    return { geo: q.geo, arte, gira: 0.12 };
  },
  exlibris() {
    const q = new Peca();
    q.por(caixa(38, 50, 0.9, 0.2), 'papel');
    q.por(face(38, 50), 'papel', [0, 0, 1], [0, 0, 0], 1);
    const arte = tela(38, 50, (g, W, H) => {
      g.strokeStyle = g.fillStyle = '#4a2a1c';
      g.lineWidth = 1.1;
      g.strokeRect(-W / 2 + 3, -H / 2 + 3, W - 6, H - 6);
      g.lineWidth = 0.4;
      g.strokeRect(-W / 2 + 4.8, -H / 2 + 4.8, W - 9.6, H - 9.6);
      g.font = `italic 400 7.4px ${SERIF}`;
      g.fillText('Ex Libris', 0, -13);
      // um livro aberto, e uma linha para o nome
      g.lineWidth = 1;
      g.beginPath();
      g.moveTo(0, 7);
      g.bezierCurveTo(-3, 3.4, -8, 3, -11, 4.4);
      g.lineTo(-11, -5);
      g.bezierCurveTo(-8, -6.4, -3, -6, 0, -2.6);
      g.bezierCurveTo(3, -6, 8, -6.4, 11, -5);
      g.lineTo(11, 4.4);
      g.bezierCurveTo(8, 3, 3, 3.4, 0, 7);
      g.lineTo(0, -2.6);
      g.stroke();
      traco(g, '#4a2a1c', 0.6, [[-11, 16], [11, 16]]);
      estrela(g, 2, 0, 12);
    });
    return { geo: q.geo, arte, gira: 0.07 };
  },
  fosforos() {
    const q = new Peca();
    q.por(caixa(44, 28, 11, 0.6), ['#c43a27', 0.8, 0], [0, 4, 0]);
    q.por(face(42, 26), ['#c43a27', 0.8, 0], [0, 4, 11.1], [0, 0, 0], 1);
    const arte = tela(42, 26, (g, W, H) => {
      g.strokeStyle = '#f2d9a0';
      g.lineWidth = 0.8;
      g.strokeRect(-W / 2 + 2, -H / 2 + 2, W - 4, H - 4);
      g.fillStyle = '#f7dfa2';
      g.beginPath();
      g.moveTo(0, -9.4);
      g.bezierCurveTo(8, -1, 7, 8.6, 0, 8.8);
      g.bezierCurveTo(-7, 8.6, -6.6, 1, -2.6, -2.4);
      g.bezierCurveTo(-1.6, -0.6, -0.4, -3, 0, -9.4);
      g.fill();
      g.fillStyle = '#d9602c';
      g.beginPath();
      g.moveTo(0.4, 0);
      g.bezierCurveTo(4, 4, 3, 7.4, 0, 7.4);
      g.bezierCurveTo(-3, 7.4, -2.6, 3.6, 0.4, 0);
      g.fill();
      for (const s of [-1, 1]) {
        g.fillStyle = '#f2d9a0';
        estrela(g, 2.6, 13.5 * s, 0);
      }
    });
    // um deles cá fora
    q.por(caixa(38, 2, 2, 0.3), 'madeira', [0, -17, 0], [0, 0, 0.09]);
    q.por(new THREE.SphereGeometry(2, 14, 10).scale(1.3, 1, 1), 'vinho', [19.4, -15.3, 1.7]);
    return { geo: q.geo, arte, gira: -0.08 };
  },
  moldura() {
    // um quadro de moldura dourada: a cena toda, sem mais nada em volta
    const q = new Peca();
    const aro = (w, h, l) => {
      const s = poligono([[-w, -h], [w, -h], [w, h], [-w, h]]);
      const f = new THREE.Path();
      f.moveTo(-w + l, -h + l).lineTo(-w + l, h - l).lineTo(w - l, h - l).lineTo(w - l, -h + l).closePath();
      s.holes.push(f);
      return s;
    };
    q.por(caixa(46, 36, 1.6, 0.2), 'nogueira');
    q.por(chapa(aro(24, 19, 6), 4.4, 1.3), 'latao');
    q.por(chapa(aro(25.5, 20.5, 2.6), 6, 1), 'latao');
    for (const x of [-1, 1]) for (const y of [-1, 1]) q.por(torno([[0, 0], [2.7, 0], [2.7, 6.4], [1.6, 7.6], [0, 7.8]], 18).rotateX(Math.PI / 2), 'latao', [22.6 * x, 17.6 * y, 0]);
    q.por(face(37, 27), 'papel', [0, 0, 1.8], [0, 0, 0], 1);
    const arte = tela(37, 27, (g, W, H) => {
      const ceu = g.createLinearGradient(0, -H / 2, 0, 5);
      ceu.addColorStop(0, '#5d86a3');
      ceu.addColorStop(0.65, '#e9c58c');
      ceu.addColorStop(1, '#f3dcae');
      g.fillStyle = ceu;
      g.fillRect(-W / 2, -H / 2, W, H);
      g.fillStyle = '#fbeec4';
      g.beginPath();
      g.arc(5, 0.5, 3, 0, Math.PI * 2);
      g.fill();
      for (const [cor, y, a, b] of [['#7f9a8c', 3, 5, 0.5], ['#557a5c', 6.5, 3.4, 2.4], ['#2f5140', 10, 2.4, 4.6]]) {
        g.fillStyle = cor;
        g.beginPath();
        g.moveTo(-W / 2, H / 2);
        for (let x = -W / 2; x <= W / 2; x += 1) g.lineTo(x, y - a * Math.sin(x * 0.16 + b));
        g.lineTo(W / 2, H / 2);
        g.fill();
      }
    });
    return { geo: q.geo, arte, gira: -0.05 };
  },
  cesto() {
    // um cesto de papéis, de arame, com duas folhas amassadas
    const q = new Peca();
    const alto = 38;
    const raio = (k) => 12.5 + 6 * k; // (k: 0 no fundo, 1 na boca)
    const deitado = 0.36; // (visto um pouco de cima)
    q.por(new THREE.CylinderGeometry(raio(1) - 1.4, raio(0) - 1, alto - 2, 30, 1, true).rotateX(deitado), ['#6b5136', 0.8, 0], [0, 0, 12]);
    for (const [k, r] of [[0, 1.3], [0.34, 0.7], [0.67, 0.7], [1, 1.7]]) q.por(new THREE.TorusGeometry(raio(k), r, 9, 40).rotateX(Math.PI / 2).translate(0, alto * (k - 0.5), 0).rotateX(deitado), k === 1 || !k ? 'latao' : 'latao2', [0, 0, 12]);
    for (let i = 0; i < 22; i++) {
      const a = (i / 22) * 2 * Math.PI;
      const torto = Math.atan2(raio(1) - raio(0), alto);
      q.por(new THREE.CylinderGeometry(0.55, 0.55, alto, 6).rotateZ(-torto).translate((raio(0) + raio(1)) / 2, 0, 0).rotateY(a).rotateX(deitado), 'latao2', [0, 0, 12]);
    }
    for (const [x, y, z, r, s] of [[-5, 18.5, 17, 8, 1], [7, 17, 19, 7, 2]]) {
      const g = new THREE.IcosahedronGeometry(r, 2);
      const P = g.attributes.position;
      for (let i = 0; i < P.count; i++) {
        const [a, b, c] = [P.getX(i), P.getY(i), P.getZ(i)];
        const m = 1 + 0.13 * Math.sin(a * 1.7 + s) * Math.cos(b * 1.9 - s) + 0.09 * Math.sin(c * 2.6 + a + 2 * s);
        P.setXYZ(i, a * m, b * m, c * m);
      }
      g.computeVertexNormals();
      q.por(g, s === 1 ? 'papel' : 'papel2', [x, y, z]);
    }
    return { geo: q.geo };
  },
  engrenagem() {
    const s = new THREE.Shape();
    const n = 10;
    for (let i = 0; i < n; i++) {
      for (const [a, r] of [[-0.31, 17.5], [-0.19, 22], [0.19, 22], [0.31, 17.5]]) {
        const t = ((i + a) * 2 * Math.PI) / n;
        s[i || a > -0.31 ? 'lineTo' : 'moveTo'](Math.cos(t) * r, Math.sin(t) * r);
      }
    }
    s.closePath();
    // cinco janelas entre os raios
    for (let i = 0; i < 5; i++) {
      const [a, b] = [((i + 0.12) * 2 * Math.PI) / 5, ((i + 0.88) * 2 * Math.PI) / 5];
      const f = new THREE.Path();
      f.absarc(0, 0, 13.6, a, b, false);
      f.absarc(0, 0, 7, b - 0.12, a + 0.12, true);
      f.closePath();
      s.holes.push(f);
    }
    const q = new Peca().por(chapa(s, 5, 0.8, 8), 'latao');
    q.por(torno([[0, 0], [4.4, 0], [4.4, 7.4], [3.4, 8.4], [0, 8.4]], 24).rotateX(Math.PI / 2), 'aco');
    return { geo: q.geo, gira: 0.1 };
  },
  pacote() {
    const q = new Peca();
    q.por(caixa(46, 38, 13, 1.4), 'kraft');
    q.por(caixa(46.8, 1.8, 13.8, 0.4), 'barbante', [0, 3, -0.2]);
    q.por(caixa(1.8, 38.8, 13.8, 0.4), 'barbante', [-9, 0, -0.2]);
    for (const s of [-1, 1]) q.por(new THREE.TorusGeometry(4, 0.8, 8, 22).scale(1, 0.62, 1), 'barbante', [-9 + 4.4 * s, 4.4, 14.4], [0.3, 0.2 * s, 0.5 * s]);
    q.por(caixa(20, 15, 0.8, 0.2), 'papel', [8, -8, 13.4], [0, 0, -0.08]);
    q.por(face(20, 15), 'papel', [8, -8, 14.3], [0, 0, -0.08], 1);
    const arte = tela(20, 15, (g) => traco(g, '#3b342b', 2, [[-4.4, 0], [4.4, 0]], [[0, -4.4], [0, 4.4]]));
    return { geo: q.geo, arte, gira: 0.06 };
  },
  lombadas() {
    // três livros por tamanho: a ordem da estante
    const q = new Peca();
    [[26, 'vinho'], [36, 'azul'], [46, 'verde']].forEach(([h, de], i) => {
      const x = -14 + 14 * i;
      q.por(caixa(12.4, h, 9, 2), de, [x, -23 + h / 2, 0]);
      for (const y of [4.5, h - 5]) q.por(face(12, 1.1), 'latao', [x, -23 + y, 9.1]);
    });
    return { geo: q.geo };
  },
  voltar: () => ficha(1),
  refazer: () => ficha(-1),
  tira(w, h) {
    // a tira de papel com o número das páginas (o que diz, desenha mesa.js)
    const q = new Peca();
    q.por(caixa(w, h, 1, 0.2), 'papel');
    q.por(face(w, h), 'papel', [0, 0, 1.1], [0, 0, 0], 1);
    return { geo: q.geo };
  },
  placa(w, h) {
    const q = new Peca();
    q.por(caixa(w, h, 3, 1), 'latao');
    q.por(face(w - 3, h - 3), 'latao', [0, 0, 3.05], [0, 0, 0], 1);
    for (const s of [-1, 1]) q.por(new THREE.SphereGeometry(2.1, 14, 10).scale(1, 1, 0.55), 'latao2', [s * (w / 2 - 6.5), 0, 3]);
    return { geo: q.geo };
  },
};

/** Uma ficha de osso com a seta gravada. */
function ficha(para) {
  const q = new Peca();
  q.por(torno([[0, 0], [17, 0], [18, 1.2], [18, 4], [16.6, 5.4], [14.6, 5.4], [14, 4.8], [0, 4.8]], 44).rotateX(Math.PI / 2), 'osso');
  q.por(face(27, 27), 'osso', [0, 0, 4.9], [0, 0, 0], 1);
  const arte = tela(27, 27, (g) => {
    g.strokeStyle = '#4b3726';
    g.lineWidth = 2.1;
    volta(g, para);
  });
  return { geo: q.geo, arte };
}

// ------------------------------------------------------------------ a sombra de cada uma
const A = 128;
/** O vulto da coisa, desfocado: { mapa, w, h } (o tamanho do pano em que cai). */
export function vulto(geo, esfuma = 5) {
  geo.computeBoundingBox();
  const b = geo.boundingBox;
  const x0 = b.min.x - 2.5 * esfuma;
  const y0 = b.min.y - 2.5 * esfuma;
  const w = b.max.x - x0 + 2.5 * esfuma;
  const h = b.max.y - y0 + 2.5 * esfuma;
  const S = (2 * A) / Math.max(w, h);
  const faz = () => {
    const c = document.createElement('canvas');
    c.width = Math.max(2, Math.round(w * S));
    c.height = Math.max(2, Math.round(h * S));
    return c;
  };
  const c = faz();
  const g = c.getContext('2d');
  const P = geo.attributes.position;
  g.beginPath();
  for (let i = 0; i < P.count; i += 3) {
    const q = [0, 1, 2].map((j) => [(P.getX(i + j) - x0) * S, c.height - (P.getY(i + j) - y0) * S]);
    // (todos no mesmo sentido, ou os de um lado apagariam os do outro)
    if ((q[1][0] - q[0][0]) * (q[2][1] - q[0][1]) - (q[2][0] - q[0][0]) * (q[1][1] - q[0][1]) < 0) q.reverse();
    g.moveTo(...q[0]);
    g.lineTo(...q[1]);
    g.lineTo(...q[2]);
  }
  g.fill();
  // o desfoque é o da sombra do próprio canvas (o `filter` não existe em todos os navegadores)
  const d = faz();
  const k = d.getContext('2d');
  const longe = 4 * d.width;
  for (const [raio, forca] of [[esfuma, 0.55], [0.4 * esfuma, 0.5]]) {
    k.shadowColor = `rgba(0,0,0,${forca})`;
    k.shadowBlur = 2 * raio * S;
    k.shadowOffsetX = longe;
    k.drawImage(c, -longe, 0);
  }
  return { mapa: canvasTexture(d, { srgb: false }), w, h, x: x0 + w / 2, y: y0 + h / 2 };
}
