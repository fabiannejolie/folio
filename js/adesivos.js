// Os marcadores recortados: 25 formas de papel colorido. Cada desenho é feito de caminhos em cm, com y para cima e a borda da
// folha em y = 0 (o que está abaixo fica colado na página). Todos vão para uma só imagem, que não tem cores e sim o que cada
// ponto é: claro ou escuro (r), da segunda cor (g), a que distância da beira (b), e se há papel (a). As cores vêm depois.
import { tr } from './i18n.js';
import * as THREE from 'three';

export const CELA = { W: 2.4, baixo: 0.55, alto: 1.85 }; // cm: o que cabe em cada desenho
export const BEIRA = 0.4; // cm: até onde se conta a distância da beira
const LADO = 5; // formas por fileira na imagem
const PX = 320;

const C = (x, y, r) => `M${x - r},${y}a${r},${r} 0 1 0 ${2 * r},0a${r},${r} 0 1 0 ${-2 * r},0z`;
/** Uma elipse, girada g graus. */
const E = (x, y, a, b, g = 0) => {
  const t = (g * Math.PI) / 180;
  const dx = a * Math.cos(t);
  const dy = a * Math.sin(t);
  return `M${x - dx},${y - dy}A${a},${b} ${g} 1 0 ${x + dx},${y + dy}A${a},${b} ${g} 1 0 ${x - dx},${y - dy}z`;
};
const estrela = (x, y, R, r, n, g = 90) =>
  `M${Array.from({ length: 2 * n }, (_, i) => {
    const t = ((g + (180 * i) / n) * Math.PI) / 180;
    const k = i % 2 ? r : R;
    return `${(x + k * Math.cos(t)).toFixed(3)},${(y + k * Math.sin(t)).toFixed(3)}`;
  }).join('L')}z`;
const olhos = (x, y, r = 0.1) => [['e', C(-x, y, r) + C(x, y, r)], ['c', C(-x + r * 0.35, y + r * 0.35, r * 0.36) + C(x + r * 0.35, y + r * 0.35, r * 0.36)]];
const sorriso = (y, a = 0.14, f = 0.12) => ['e', `M${-a},${y}Q0,${y - 2 * f} ${a},${y}`, 0.055];
const bochechas = (x, y, r = 0.11) => ['a', C(-x, y, r) + C(x, y, r)];
const petala = (g) => {
  const t = (g * Math.PI) / 180;
  const at = (x, y) => `${(x * Math.cos(t) - y * Math.sin(t)).toFixed(3)},${(0.78 + x * Math.sin(t) + y * Math.cos(t)).toFixed(3)}`;
  return `M${at(0, 0)}C${at(-0.3, 0.2)} ${at(-0.62, 0.42)} ${at(-0.52, 0.76)}C${at(-0.44, 0.98)} ${at(-0.1, 0.98)} ${at(0, 0.76)}C${at(0.1, 0.98)} ${at(0.44, 0.98)} ${at(0.52, 0.76)}C${at(0.62, 0.42)} ${at(0.3, 0.2)} ${at(0, 0)}z`;
};

// corpo: o papel. tinta: por cima dele, em ordem: [tom, caminho, grossura do traço (sem ela, cheio)]; tom: e escuro, m meio
// escuro, c claro, a segunda cor
export const FORMAS = {
  tira: { nome: tr('Strip'), corpo: 'M-.48,-.5H.48V1.32Q.48,1.5 .3,1.5H-.3Q-.48,1.5 -.48,1.32z', tinta: [] },
  fita: { nome: tr('Ribbon'), corpo: 'M-.52,-.5H.52V1.66L0,1.2L-.52,1.66z', tinta: [['m', 'M-.36,-.6V1.7M.36,-.6V1.7', 0.045]] },
  lapis: { nome: tr('Pencil'), corpo: 'M-.42,-.5H.42V.85L0,1.72L-.42,.85z', tinta: [['m', 'M-.15,-.6V.86M.15,-.6V.86', 0.04], ['c', 'M-.6,.85Q-.28,1 -.14,.86Q0,1 .14,.86Q.28,1 .6,.85V2H-.6z'], ['e', 'M-.3,1.42H.3V2H-.3z'], ['a', 'M-.6,-.6H.6V-.12H-.6z'], ['c', 'M-.6,-.12H.6V.04H-.6z']] },
  coracao: { nome: tr('Heart'), corpo: 'M0,-.5C-.3,-.1 -1.08,.35 -1.08,1C-1.08,1.42 -.76,1.68 -.5,1.68C-.24,1.68 -.07,1.52 0,1.3C.07,1.52 .24,1.68 .5,1.68C.76,1.68 1.08,1.42 1.08,1C1.08,.35 .3,-.1 0,-.5z', tinta: [['c', E(-0.62, 1.22, 0.22, 0.1, 42)], ['c', C(-0.84, 0.9, 0.055)]] },
  estrela: { nome: tr('Star'), corpo: estrela(0, 0.58, 1.14, 0.56, 5), gordo: 0.16, tinta: [...olhos(0.24, 0.66, 0.085), sorriso(0.46, 0.13, 0.09), bochechas(0.44, 0.46, 0.09)] },
  gato: { nome: tr('Cat'), corpo: `M-.86,1.72L-.3,1.28H.3L.86,1.72Q1.02,1 .92,.5Q.8,-.1 0,-.12Q-.8,-.1 -.92,.5Q-1.02,1 -.86,1.72z${E(-0.42, -0.22, 0.27, 0.27)}${E(0.42, -0.22, 0.27, 0.27)}`, tinta: [['a', 'M-.74,1.46L-.46,1.24L-.8,1.02zM.74,1.46L.46,1.24L.8,1.02z'], ['m', 'M0,1.24V1M-.2,1.22V1.06M.2,1.22V1.06', 0.09], ...olhos(0.4, 0.66, 0.13), ['a', 'M-.09,.46H.09L0,.35z'], ['e', 'M0,.36Q-.02,.22 -.18,.24M0,.36Q.02,.22 .18,.24', 0.045], ['e', 'M-.55,.38L-.98,.46M-.55,.28L-.96,.24M.55,.38L.98,.46M.55,.28L.96,.24', 0.03], ['m', 'M-.48,-.5V-.36M-.36,-.5V-.36M.48,-.5V-.36M.36,-.5V-.36', 0.035]] },
  coelho: { nome: tr('Rabbit'), corpo: `${E(-0.34, 1.18, 0.6, 0.22, 98)}${E(0.34, 1.18, 0.6, 0.22, 82)}${E(0, 0.22, 0.74, 0.68)}`, tinta: [['a', `${E(-0.35, 1.2, 0.42, 0.11, 98)}${E(0.35, 1.2, 0.42, 0.11, 82)}`], ...olhos(0.32, 0.36, 0.105), ['a', E(0, 0.17, 0.085, 0.06)], ['c', 'M-.09,-.04H.09V-.22H-.09z'], ['e', 'M0,-.04V-.22', 0.025], ['e', 'M0,.12Q-.03,-.04 -.2,0M0,.12Q.03,-.04 .2,0', 0.045], bochechas(0.52, 0.12, 0.12)] },
  urso: { nome: tr('Bear'), corpo: `${E(0, 0.42, 0.9, 0.8)}${C(-0.64, 1.18, 0.34)}${C(0.64, 1.18, 0.34)}`, tinta: [['a', C(-0.64, 1.18, 0.18) + C(0.64, 1.18, 0.18)], ['c', E(0, 0.18, 0.4, 0.3)], ['e', E(0, 0.32, 0.13, 0.09)], ['e', 'M0,.3V.14M-.14,.1Q0,-.02 .14,.1', 0.045], ...olhos(0.38, 0.62, 0.1), bochechas(0.62, 0.28, 0.11)] },
  raposa: { nome: tr('Fox'), corpo: 'M-.98,1.74L-.38,1.26H.38L.98,1.74Q1.1,1.1 1,.68Q.62,-.12 0,-.5Q-.62,-.12 -1,.68Q-1.1,1.1 -.98,1.74z', tinta: [['e', 'M-1.2,2L-.98,1.74L-.72,1.52L-.98,1.32zM1.2,2L.98,1.74L.72,1.52L.98,1.32z'], ['c', 'M-1.06,.72Q-.42,.76 -.14,.24L0,-.6Q-.62,-.2 -1.06,.66zM1.06,.72Q.42,.76 .14,.24L0,-.6Q.62,-.2 1.06,.66z'], ...olhos(0.42, 0.76, 0.105), ['e', E(0, -0.32, 0.13, 0.1)]] },
  coruja: { nome: tr('Owl'), corpo: 'M-.78,-.5V.8Q-.92,1.3 -.86,1.74Q-.5,1.44 0,1.44Q.5,1.44 .86,1.74Q.92,1.3 .78,.8V-.5z', tinta: [['m', 'M-.9,.55Q-.42,.2 -.5,-.6H-.9zM.9,.55Q.42,.2 .5,-.6H.9z'], ['c', C(-0.37, 0.92, 0.35) + C(0.37, 0.92, 0.35)], ['e', C(-0.33, 0.9, 0.18) + C(0.33, 0.9, 0.18)], ['c', C(-0.27, 0.97, 0.06) + C(0.39, 0.97, 0.06)], ['a', 'M-.13,.76H.13L0,.46z'], ['m', 'M-.3,.24Q-.2,.1 -.1,.24Q0,.1 .1,.24Q.2,.1 .3,.24M-.2,0Q-.1,-.14 0,0Q.1,-.14 .2,0', 0.05]] },
  sapo: { nome: tr('Frog'), corpo: `${E(0, 0.28, 1.04, 0.68)}${C(-0.54, 0.98, 0.38)}${C(0.54, 0.98, 0.38)}`, tinta: [['c', C(-0.54, 1.02, 0.25) + C(0.54, 1.02, 0.25)], ['e', C(-0.5, 1, 0.14) + C(0.5, 1, 0.14)], ['c', C(-0.45, 1.06, 0.05) + C(0.55, 1.06, 0.05)], ['e', 'M-.6,.3Q0,-.28 .6,.3', 0.06], ['e', C(-0.1, 0.5, 0.03) + C(0.1, 0.5, 0.03)], bochechas(0.74, 0.28, 0.12)] },
  pinguim: { nome: tr('Penguin'), corpo: `${E(0, 0.6, 0.8, 1.1)}${E(-0.76, 0.42, 0.46, 0.16, 68)}${E(0.76, 0.42, 0.46, 0.16, 112)}`, tinta: [['c', `${C(-0.25, 0.98, 0.33)}${C(0.25, 0.98, 0.33)}${E(0, 0.3, 0.55, 0.78)}`], ...olhos(0.24, 1.04, 0.085), ['a', 'M-.15,.86Q0,.94 .15,.86L0,.66z'], ['a', E(-0.28, -0.42, 0.22, 0.1) + E(0.28, -0.42, 0.22, 0.1)], bochechas(0.44, 0.82, 0.08)] },
  abelha: { nome: tr('Bee'), corpo: `${E(0, 0.3, 0.62, 0.78)}${C(0, 1.02, 0.46)}${E(-0.72, 0.78, 0.46, 0.28, 155)}${E(0.72, 0.78, 0.46, 0.28, 25)}M-.24,1.36L-.34,1.7L-.24,1.72L-.12,1.4zM.24,1.36L.34,1.7L.24,1.72L.12,1.4z`, tinta: [['c', `${E(-0.76, 0.8, 0.38, 0.21, 155)}${E(0.76, 0.8, 0.38, 0.21, 25)}`], ['f', E(0, 0.3, 0.62, 0.78) + C(0, 1.02, 0.46)], ['e', 'M-.5,.62Q0,.46 .5,.62L.56,.4Q0,.24 -.56,.4zM-.6,.2Q0,.04 .6,.2L.55,-.02Q0,-.18 -.55,-.02zM-.42,-.24Q0,-.36 .42,-.24L.2,-.6H-.2z'], ...olhos(0.18, 1.08, 0.075), sorriso(0.94, 0.09, 0.06), ['e', C(-0.29, 1.7, 0.07) + C(0.29, 1.7, 0.07)]] },
  joaninha: { nome: tr('Ladybird'), corpo: `${E(0, 0.42, 0.94, 0.9)}${E(0, 1.26, 0.5, 0.36)}M-.2,1.5L-.36,1.76L-.26,1.8L-.08,1.56zM.2,1.5L.36,1.76L.26,1.8L.08,1.56z`, tinta: [['e', `${E(0, 1.26, 0.54, 0.4)}M-.24,1.5L-.42,1.8H-.2L-.06,1.56zM.24,1.5L.42,1.8H.2L.06,1.56z`], ['f', E(0, 0.36, 0.96, 0.84)], ['e', 'M0,1.2V-.6', 0.06], ['e', C(-0.45, 0.72, 0.17) + C(0.45, 0.72, 0.17) + C(-0.56, 0.16, 0.16) + C(0.56, 0.16, 0.16) + C(-0.24, -0.16, 0.12) + C(0.24, -0.16, 0.12)], ['c', C(-0.22, 1.34, 0.09) + C(0.22, 1.34, 0.09)]] },
  borboleta: { nome: tr('Butterfly'), corpo: `${E(-0.6, 1.02, 0.66, 0.5, 145)}${E(0.6, 1.02, 0.66, 0.5, 35)}${E(-0.46, 0.08, 0.5, 0.4, 50)}${E(0.46, 0.08, 0.5, 0.4, 130)}${E(0, 0.55, 0.13, 0.95)}`, tinta: [['a', `${E(-0.66, 1.06, 0.36, 0.24, 145)}${E(0.66, 1.06, 0.36, 0.24, 35)}`], ['c', C(-0.52, 0.02, 0.15) + C(0.52, 0.02, 0.15) + C(-0.98, 1.3, 0.06) + C(0.98, 1.3, 0.06)], ['e', E(0, 0.52, 0.09, 0.78)], ['e', 'M0,1.2Q-.1,1.5 -.26,1.52M0,1.2Q.1,1.5 .26,1.52', 0.04]] },
  peixe: { nome: tr('Fish'), corpo: `${E(-0.16, 0.42, 0.88, 0.62)}M.5,.42Q.8,.66 1.1,1.04Q1.16,.42 1.1,-.2Q.8,.18 .5,.42zM-.4,.9Q-.1,1.5 .4,1.44Q.3,1.1 .42,.8zM-.3,0Q-.14,-.42 .22,-.46Q.2,-.2 .3,.02z`, tinta: [['m', 'M-.2,1.02L.2,1.3M0,.98L.32,1.2M.78,.62L1.02,.84M.74,.42H1.06M.78,.22L1.02,0', 0.045], ['m', 'M-.1,.78Q.06,.64 -.1,.5Q.06,.36 -.1,.22M.18,.78Q.34,.64 .18,.5Q.34,.36 .18,.22M.44,.62Q.56,.52 .44,.42Q.56,.32 .44,.24', 0.045], ['c', C(-0.6, 0.56, 0.15)], ['e', C(-0.62, 0.55, 0.08)], ['e', 'M-.98,.28Q-.82,.18 -.72,.28', 0.045], ['a', C(-0.48, 0.24, 0.09)]] },
  flor: { nome: tr('Flower'), corpo: `${[0, 60, 120, 180, 240, 300].map((g) => C(+(0.56 * Math.cos((g * Math.PI) / 180)).toFixed(3), +(0.82 + 0.56 * Math.sin((g * Math.PI) / 180)).toFixed(3), 0.4)).join('')}${C(0, 0.82, 0.5)}M-.12,.3H.12V-.5H-.12z${E(0.32, -0.24, 0.32, 0.14, 35)}`, tinta: [['m', [30, 90, 150, 210, 270, 330].map((g) => `M${(0.36 * Math.cos((g * Math.PI) / 180)).toFixed(3)},${(0.82 + 0.36 * Math.sin((g * Math.PI) / 180)).toFixed(3)}L${(0.66 * Math.cos((g * Math.PI) / 180)).toFixed(3)},${(0.82 + 0.66 * Math.sin((g * Math.PI) / 180)).toFixed(3)}`).join(''), 0.04], ['a', C(0, 0.82, 0.32)], ...olhos(0.11, 0.88, 0.05), sorriso(0.76, 0.08, 0.05), ['m', 'M-.12,.08H.12V-.6H-.12z']] },
  trevo: { nome: tr('Clover'), corpo: `${[45, 135, 225, 315].map(petala).join('')}M-.08,.78Q-.02,0 -.3,-.42L-.1,-.5Q.16,0 .1,.78z`, tinta: [['c', [45, 135, 225, 315].map((g) => { const t = ((g + 90) * Math.PI) / 180; return `M${(0.12 * Math.cos(t)).toFixed(3)},${(0.78 + 0.12 * Math.sin(t)).toFixed(3)}L${(0.62 * Math.cos(t)).toFixed(3)},${(0.78 + 0.62 * Math.sin(t)).toFixed(3)}`; }).join(''), 0.05]] },
  cogumelo: { nome: tr('Mushroom'), corpo: 'M-1.04,.7Q-1.06,1.72 0,1.72Q1.06,1.72 1.04,.7Q.8,.52 .4,.52Q.34,.1 .46,-.5H-.46Q-.34,.1 -.4,.52Q-.8,.52 -1.04,.7z', tinta: [['c', 'M-.42,.56Q0,.44 .42,.56Q.34,.1 .6,-.6H-.6Q-.34,.1 -.42,.56z'], ['c', C(-0.52, 1.1, 0.19) + C(0.12, 1.36, 0.17) + C(0.6, 0.98, 0.15) + C(0.02, 0.88, 0.1)], ...olhos(0.15, 0.2, 0.06), sorriso(0.06, 0.08, 0.05)] },
  nuvem: { nome: tr('Cloud'), corpo: `${C(-0.6, 0.32, 0.46)}${C(-0.08, 0.72, 0.62)}${C(0.58, 0.42, 0.52)}M-.6,-.14H.58V.5H-.6zM-.36,-.5L-.5,-.2H-.2zM.36,-.5L.22,-.2H.52z`, tinta: [['a', 'M-.6,-.14H.7V-.6H-.6z'], ...olhos(0.26, 0.48, 0.085), sorriso(0.3, 0.12, 0.08), bochechas(0.48, 0.28, 0.1)] },
  lua: { nome: tr('Moon'), corpo: 'M.42,1.66A1.12,1.12 0 1 1 .5,-.44A.9,.9 0 1 0 .42,1.66z', tinta: [['e', 'M-.72,.76Q-.6,.64 -.48,.76', 0.05], ['e', 'M-.4,.36Q-.5,.26 -.62,.32', 0.045], ['a', C(-0.74, 0.46, 0.09)], ['c', C(-0.3, 1.3, 0.07) + C(-0.58, 1.1, 0.045) + C(-0.26, -0.12, 0.06)]] },
  sol: { nome: tr('Sun'), corpo: estrela(0, 0.6, 1.16, 0.78, 11), gordo: 0.08, tinta: [['m', C(0, 0.6, 0.72), 0.045], ...olhos(0.26, 0.7, 0.09), sorriso(0.5, 0.18, 0.12), bochechas(0.46, 0.48, 0.1)] },
  raio: { nome: tr('Lightning'), corpo: 'M-.06,1.72H.62L.26,.98H.74L-.34,-.5L-.08,.5H-.62z', tinta: [['c', 'M.06,1.5L-.34,.72', 0.07]] },
  coroa: { nome: tr('Crown'), corpo: `M-.92,-.42H.92L1.02,1.2L.5,.66L0,1.52L-.5,.66L-1.02,1.2z${C(0, 1.56, 0.15)}${C(-1.02, 1.24, 0.13)}${C(1.02, 1.24, 0.13)}`, tinta: [['m', 'M-1,-.6H1V-.02H-1z'], ['c', C(-0.55, -0.22, 0.09) + C(0.55, -0.22, 0.09)], ['a', 'M0,-.08L.16,-.23L0,-.38L-.16,-.23z'], ['a', C(0, 1.56, 0.1) + C(-1.02, 1.24, 0.08) + C(1.02, 1.24, 0.08)]] },
  foguete: { nome: tr('Rocket'), corpo: 'M0,1.78Q.62,1.3 .5,.24L.98,-.1V-.36L.42,-.14L.24,-.1Q.2,-.4 0,-.54Q-.2,-.4 -.24,-.1L-.42,-.14L-.98,-.36V-.1L-.5,.24Q-.62,1.3 0,1.78z', tinta: [['m', 'M.5,.26L1.1,-.14V-.5L.4,-.12zM-.5,.26L-1.1,-.14V-.5L-.4,-.12z'], ['a', 'M-.6,-.12H.6V-.7H-.6z'], ['e', 'M-.6,1.32Q0,1.18 .6,1.32V2H-.6z'], ['m', C(0, 0.76, 0.29)], ['c', C(0, 0.76, 0.21)]] },
};
export const NOMES = Object.keys(FORMAS);

/** As cores do papel, e a segunda cor de cada uma. */
export const CORES = {
  vermelho: { nome: tr('Red'), hex: '#d6402f', par: '#f3b53f' },
  laranja: { nome: tr('Orange'), hex: '#ec8b2c', par: '#d9432f' },
  amarelo: { nome: tr('Yellow'), hex: '#f3c63a', par: '#e8743b' },
  verde: { nome: tr('Green'), hex: '#6aa84f', par: '#f2a99a' },
  agua: { nome: tr('Teal'), hex: '#3fa99f', par: '#f6c65a' },
  azul: { nome: tr('Blue'), hex: '#3d7cc4', par: '#f4b54a' },
  violeta: { nome: tr('Violet'), hex: '#8a63b3', par: '#f2a7bb' },
  rosa: { nome: tr('Pink'), hex: '#e87fa2', par: '#c93c62' },
  marrom: { nome: tr('Brown'), hex: '#a06a42', par: '#e79b7d' },
  creme: { nome: tr('Cream'), hex: '#efe3c6', par: '#e58d86' },
};
export const TINTAS = Object.keys(CORES);
const TOM = { e: 'rgb(8,0,0)', m: 'rgb(78,0,0)', f: 'rgb(128,0,0)', c: 'rgb(250,0,0)', a: 'rgb(128,255,0)' };

function desenhar(g, forma, cores) {
  const { tinta } = FORMAS[forma];
  g.fillStyle = g.strokeStyle = cores.f;
  recorte(g, forma);
  g.lineCap = 'round';
  for (const [tom, d, traco] of tinta) {
    const q = new Path2D(d);
    g.fillStyle = g.strokeStyle = cores[tom];
    if (traco) {
      g.lineWidth = traco;
      g.stroke(q);
    } else g.fill(q);
  }
}

/** Só o recorte de uma forma, na cor que o traço tiver (a marca que fica na cartela). */
export function recorte(g, forma, folga = 0) {
  const { corpo, gordo = 0.07 } = FORMAS[forma];
  g.lineJoin = 'round';
  g.lineWidth = gordo + 2 * folga;
  // (parte por parte: juntas, as que giram ao contrário abririam buracos umas nas outras)
  for (const parte of corpo.split(/(?=M)/)) {
    const p = new Path2D(parte);
    g.fill(p);
    g.stroke(p);
  }
}

const lousa = (w, h) => Object.assign(document.createElement('canvas'), { width: w, height: h });
let folha = null;
/** A imagem com todas as formas (feita na primeira vez que se precisa dela). */
export function imagem() {
  if (folha) return folha;
  const N = LADO * PX;
  const S = PX / CELA.W;
  const [tons, cheio] = [0, 1].map((so) => {
    const g = lousa(N, N).getContext('2d', { willReadFrequently: true });
    g.fillStyle = so ? '#000' : TOM.f;
    g.fillRect(0, 0, N, N);
    NOMES.forEach((f, i) => {
      g.save();
      g.setTransform(1, 0, 0, 1, (i % LADO) * PX, Math.floor(i / LADO) * PX);
      g.beginPath();
      g.rect(0, 0, PX, PX);
      g.clip();
      g.scale(S, S);
      g.translate(CELA.W / 2, CELA.baixo);
      if (so) {
        g.fillStyle = g.strokeStyle = '#fff';
        recorte(g, f);
      } else desenhar(g, f, TOM);
      g.restore();
    });
    return g.getImageData(0, 0, N, N).data;
  });
  // a distância da beira, em meia resolução: para a frente e para trás, pelos vizinhos
  const M = N / 2;
  const longe = BEIRA * S * 0.5;
  const d = new Float32Array(M * M);
  for (let y = 0; y < M; y++) for (let x = 0; x < M; x++) d[y * M + x] = cheio[(2 * y * N + 2 * x) * 4] > 127 ? longe : 0;
  for (let y = 1; y < M - 1; y++)
    for (let x = 1; x < M - 1; x++) {
      const i = y * M + x;
      if (d[i]) d[i] = Math.min(d[i], d[i - 1] + 1, d[i - M] + 1, d[i - M - 1] + 1.414, d[i - M + 1] + 1.414);
    }
  for (let y = M - 2; y > 0; y--)
    for (let x = M - 2; x > 0; x--) {
      const i = y * M + x;
      if (d[i]) d[i] = Math.min(d[i], d[i + 1] + 1, d[i + M] + 1, d[i + M + 1] + 1.414, d[i + M - 1] + 1.414);
    }
  const out = new Uint8Array(N * N * 4);
  for (let y = 0; y < N; y++)
    for (let x = 0; x < N; x++) {
      const i = (y * N + x) * 4;
      out[i] = tons[i];
      out[i + 1] = tons[i + 1];
      out[i + 2] = (255 * d[(y >> 1) * M + (x >> 1)]) / longe;
      out[i + 3] = cheio[i];
    }
  folha = new THREE.DataTexture(out, N, N, THREE.RGBAFormat);
  folha.minFilter = THREE.LinearMipmapLinearFilter;
  folha.magFilter = THREE.LinearFilter;
  folha.generateMipmaps = true;
  folha.anisotropy = 4;
  folha.needsUpdate = true;
  return folha;
}
/** Onde uma forma está na imagem: { u, v, k } (canto e tamanho). */
export const lugarNa = (forma) => {
  const i = Math.max(0, NOMES.indexOf(forma));
  return { u: (i % LADO) / LADO, v: Math.floor(i / LADO) / LADO, k: 1 / LADO };
};

const fotos = new Map();
/** Um retrato pequeno, para os painéis. */
export function retrato(forma, cor, px = 56) {
  const k = `${forma}|${cor}|${px}`;
  if (!fotos.has(k)) {
    const c = lousa(px, px);
    const g = c.getContext('2d');
    const S = px / CELA.W;
    g.setTransform(S, 0, 0, -S, px / 2, CELA.alto * S);
    const { hex, par } = CORES[cor];
    const mix = (h, t, a) => `#${[1, 3, 5].map((i) => Math.round(parseInt(h.slice(i, i + 2), 16) * (1 - a) + t * a).toString(16).padStart(2, '0')).join('')}`;
    desenhar(g, forma, { f: hex, e: mix(hex, 20, 0.86), m: mix(hex, 20, 0.34), c: mix(hex, 250, 0.86), a: par });
    // (só o que está no papel)
    const m = lousa(px, px);
    const q = m.getContext('2d');
    q.setTransform(S, 0, 0, -S, px / 2, CELA.alto * S);
    recorte(q, forma);
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.globalCompositeOperation = 'destination-in';
    g.drawImage(m, 0, 0);
    fotos.set(k, c.toDataURL());
  }
  return fotos.get(k);
}

const SEMPRE = 'folio-marcador';
/** O último marcador escolhido: { f: forma, c: cor, ou null para sortidas }. */
export function marcadorDeSempre() {
  try {
    const { f, c } = JSON.parse(localStorage.getItem(SEMPRE)) || {};
    return { f: FORMAS[f] ? f : 'tira', c: CORES[c] ? c : null };
  } catch {
    return { f: 'tira', c: null };
  }
}
export function lembrarMarcador(o) {
  try {
    localStorage.setItem(SEMPRE, JSON.stringify({ ...marcadorDeSempre(), ...o }));
  } catch {
    /* sem armazenamento: vale só agora */
  }
}
/** A cor de cada forma quando a cartela tem de todas. */
export const corNatural = { tira: 'vermelho', fita: 'azul', lapis: 'amarelo', coracao: 'vermelho', estrela: 'amarelo', gato: 'laranja', coelho: 'rosa', urso: 'marrom', raposa: 'laranja', coruja: 'violeta', sapo: 'verde', pinguim: 'azul', abelha: 'amarelo', joaninha: 'vermelho', borboleta: 'violeta', peixe: 'agua', flor: 'rosa', trevo: 'verde', cogumelo: 'vermelho', nuvem: 'azul', lua: 'violeta', sol: 'amarelo', raio: 'laranja', coroa: 'amarelo', foguete: 'agua' };
