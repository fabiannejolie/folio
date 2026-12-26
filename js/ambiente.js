// A sala da primeira vez: em vez da parede lisa e sem luz, uma destas, sorteada, com a luz um pouco diferente a cada
// sorteio. São combinações escolhidas, não peças ao acaso. Quem já arrumou a sua sala nunca a vê mudar sozinha; o dado
// no menu da luz sorteia outra.
import { LIGHTS } from './lighting.js';

// parede, tábua, luz; de quanto a quanto vão os ajustes dela (o que falta fica como é de costume)
export const SALAS = [
  { nome: 'escritorio', wall: 'color', plank: 'oak', luz: 'desk', warmth: [2550, 2850], brightness: [0.95, 1.15] },
  { nome: 'galeria', wall: 'dark', plank: 'glass', luz: 'desk', warmth: [2700, 3100], brightness: [1.05, 1.25] },
  { nome: 'lareira', wall: 'color', plank: 'oak', luz: 'fire', warmth: [1850, 2050], brightness: [1.1, 1.35] },
  { nome: 'cabana', wall: 'light', plank: 'oak', luz: 'fire', warmth: [1900, 2150], brightness: [1, 1.3] },
  { nome: 'lampiao', wall: 'light', plank: 'painted', luz: 'oil', warmth: [1950, 2200], brightness: [1.05, 1.3] },
  { nome: 'serao', wall: 'color', plank: 'painted', luz: 'oil', warmth: [1950, 2200], brightness: [1.1, 1.35] },
  { nome: 'manha', wall: 'light', plank: 'painted', luz: 'sun', time: [8, 10], brightness: [0.9, 1.1] },
  { nome: 'tarde', wall: 'light', plank: 'oak', luz: 'sun', time: [15.5, 17.5], brightness: [0.9, 1.15] },
  { nome: 'crepusculo', wall: 'color', plank: 'glass', luz: 'sun', time: [17.5, 18.75], brightness: [1, 1.25] },
  { nome: 'chuva', wall: 'light', plank: 'glass', luz: 'rain', warmth: [6000, 7000], brightness: [0.9, 1.15] },
  { nome: 'temporal', wall: 'color', plank: 'oak', luz: 'rain', warmth: [6200, 7200], brightness: [1, 1.25], liveliness: [1, 1.4] },
];
const PASSO = { warmth: 25, time: 0.25, brightness: 0.05, liveliness: 0.05 };
const CHAVES = ['folio.theme', 'folio.plank', 'folio.light.v1'];

/** Uma sala que não seja a de agora: { nome, wall, plank, luz, ajustes }. */
export function sortear({ wall, plank, luz } = {}, acaso = Math.random) {
  const outras = SALAS.filter((s) => s.wall !== wall || s.plank !== plank || s.luz !== luz);
  const s = outras[Math.floor(acaso() * outras.length)];
  const ajustes = { side: acaso() < 0.5 ? -1 : 1 };
  if (LIGHTS[s.luz].time) ajustes.clock = false;
  for (const [k, passo] of Object.entries(PASSO)) if (s[k]) ajustes[k] = +(Math.round((s[k][0] + acaso() * (s[k][1] - s[k][0])) / passo) * passo).toFixed(2);
  return { nome: s.nome, wall: s.wall, plank: s.plank, luz: s.luz, ajustes };
}

/** Na primeira vez (nada guardado sobre a sala), guarda uma sorteada, antes de o resto ler o que está guardado. */
export function estrear() {
  try {
    if (CHAVES.some((k) => localStorage.getItem(k) != null)) return;
    const s = sortear();
    localStorage.setItem('folio.theme', s.wall);
    localStorage.setItem('folio.plank', s.plank);
    localStorage.setItem('folio.light.v1', JSON.stringify({ choice: s.luz, room: s.luz, day: 1, dark: false, settings: { [s.luz]: s.ajustes } }));
  } catch {
    /* sem onde guardar: a sala de sempre */
  }
}

/** Outra sala, já. */
export function mudarDeSala(app) {
  const L = app.lighting;
  const s = sortear({ wall: app.theme, plank: app.plank, luz: L.room });
  for (const [k, v] of Object.entries(s.ajustes)) L.set(s.luz, k, v);
  L.setChoice(s.luz);
  L.toggle(s.luz, true);
  app.setWall(s.wall);
  app.setArrangement({ plank: s.plank });
  return s;
}
