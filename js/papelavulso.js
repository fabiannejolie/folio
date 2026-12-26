// Papel que não está no bloco do livro: os marcadores e a cartela de onde saem. É o mesmo papel das páginas (as mesmas
// uniforms: fibra, relevo, tom, pele) e sofre o mesmo que elas: o que os ajustes de Papel fazem ao livro, fazem a eles.
import * as THREE from 'three';
import { BEIRA, imagem } from './adesivos.js';
import { COMMON, paperUniforms } from './bookmats.js';
import { applyPaper } from './paper.js';
import { FAR_CM, NEAR_CM } from './papermaps.js';
import { roomUniforms, ROOM_GLSL } from './room.js';
import { roomLight, ROOM_LIGHT_GLSL, OPEN } from './roomlight.js';
import { CLEAN, FALTA_GLSL, faltaUniforms, LEAF_YEARS_GLSL, YEARS_GLSL } from './years.js';

const VERT = /* glsl */ `
varying vec3 vP;
varying vec3 vN;
varying vec2 vUv;
varying vec2 vCm;
#ifndef FOLHA
attribute vec2 cm; // o lugar no papel de que foi recortado
attribute vec3 cor;
attribute vec3 par;
attribute float sorte; // cada um é outro pedaço
varying vec3 vCor;
varying vec3 vPar;
varying float vSorte;
varying vec2 vPos;
varying vec3 vOlhar;
uniform float ergue; // (cm) até logo acima da folha de cima
#else
uniform vec2 pageSize;
#endif
void main() {
  vec4 w = modelMatrix * vec4(position, 1.0);
  vP = w.xyz;
  vN = mat3(modelMatrix) * normal;
  vUv = uv;
#ifndef FOLHA
  vCm = cm;
  vCor = cor;
  vPar = par;
  vSorte = sorte;
#else
  vCm = uv * pageSize;
#endif
  gl_Position = projectionMatrix * viewMatrix * w;
#ifndef FOLHA
  // o que está dentro do livro fica à frente da folha de cima: se ela o tapa ou não, diz o papel que resta (FRAG)
  vPos = position.xy;
  vOlhar = position - (inverse(modelMatrix) * vec4(cameraPosition, 1.0)).xyz;
  if (ergue != 0.0) {
    vec4 l = projectionMatrix * viewMatrix * modelMatrix * vec4(position + vec3(0.0, 0.0, ergue), 1.0);
    gl_Position.z = l.z / l.w * gl_Position.w;
  }
#endif
}`;

const FRAG = /* glsl */ `
varying vec3 vP;
varying vec3 vN;
varying vec2 vUv;
varying vec2 vCm;
uniform sampler2D paperNear;
uniform sampler2D paperFar;
uniform sampler2D paperSkin;
uniform vec4 skinK;
uniform vec3 skinMean;
uniform vec3 paperTint;
uniform vec2 reliefK;
uniform float grainK;
uniform float laidK;
uniform vec4 vida; // o tom da idade, as manchas, o uso, o ondulado
uniform vec4 dano; // rasgos, queimado
uniform sampler2D arte;
#ifdef FOLHA
uniform vec2 pageSize;
${LEAF_YEARS_GLSL}
#else
varying vec3 vCor;
varying vec3 vPar;
varying float vSorte;
varying vec2 vPos;
varying vec3 vOlhar;
uniform vec2 pageSize;
uniform vec4 tampa; // quantas folhas há por cima (0: nenhuma), a de cima, para que lado se conta, a quantas folhas ele está
uniform vec3 lugar; // o pé dele na página (cm), e se está colado na frente (1) ou no verso (-1)
#endif
${COMMON}
${YEARS_GLSL}
#ifndef FOLHA
${FALTA_GLSL}
/** A que distância (cm) está o papel das folhas de cima: negativa, por um buraco de todas elas; senão está tapado. */
float porCima() {
  float lado = tampa.z > 0.0 ? 0.0 : 1.0;
  float restam = max(1.0, lado < 0.5 ? faltaK.y - 1.0 - tampa.y : tampa.y);
  vec2 vai = vec2(vOlhar.x * lugar.z, vOlhar.y) / max(1e-3, abs(vOlhar.z));
  vec2 p = lugar.xy + vec2(vPos.x * lugar.z, vPos.y) - vai * tampa.w * faltaK.z;
  p.x += avanca(lado, tampa.w / restam);
  if (p.y > pageSize.y) return -9.0;
  float perto = -9.0, j = 0.0, passo = 1.0;
  for (int i = 0; i < 26; i++) {
    float jj = min(j, tampa.x - 1.0);
    vec2 a = p + vai * jj * faltaK.z;
    a.x -= avanca(lado, jj / restam);
    perto = max(perto, resta(a, tampa.y + tampa.z * jj, log2(passo)));
    if (perto > 0.0 || j >= tampa.x - 1.0) break;
    j += passo;
    if (i > 9) passo *= 1.25;
  }
  return perto;
}
#endif
${ROOM_GLSL}
${ROOM_LIGHT_GLSL}
void main() {
  vec3 N = normalize(vN);
  if (!gl_FrontFacing) N = -N;
  vec3 V = normalize(cameraPosition - vP);
#ifdef FOLHA
  vec2 q = vCm + vec2(4.3, 7.7);
#else
  vec2 q = vCm + 9.0 * vec2(vSorte, fract(vSorte * 7.31));
#endif
  vec3 fibres = texture2D(paperNear, q / ${NEAR_CM.toFixed(1)}).rgb;
  vec4 pulp = texture2D(paperFar, q / ${FAR_CM.toFixed(1)});
  vec3 pele = vec3(1.0);
  if (skinK.x > 0.5) pele = texture2D(paperSkin, q / ${FAR_CM.toFixed(1)}).rgb / skinMean;
  vec3 massa = pele * pulp.a * (1.0 + (fibres.b - 0.5) * (grainK + 0.05));
  vec2 g = (1.0 - 2.0 * fibres.xy) * reliefK.x + (1.0 - 2.0 * pulp.xy) * reliefK.y;
  vec3 col;
  float alfa = 1.0;
#ifdef FOLHA
  vec4 bend = texture2D(tBend, vCm * bendAt.xy + bendAt.zw);
  float dentro = (2.0 * bend.b - 1.0) * RIM_CM + 0.03 * (fibres.b - 0.5) * step(bend.b, 0.95);
  float px = 0.7 * fwidth(vCm.x) + 1e-4;
  alfa = smoothstep(-px, px, dentro);
  if (alfa < 0.02) discard;
  col = paperTint * massa * texture2D(arte, vUv).rgb;
  vec4 st = texture2D(tStain, vUv) * STAIN_FULL;
  col *= folioStain(st.r, st.g, st.b * (1.0 + 1.1 * (0.5 - fibres.b)) + 0.3 * bend.a);
  g += (1.0 - 2.0 * bend.xy) * bendK;
#else
  float cima = -9.0;
  if (tampa.x > 0.5) {
    cima = porCima();
    if (cima > 0.0) discard;
  }
  vec4 a = texture2D(arte, vUv);
  float beira = a.b * ${BEIRA.toFixed(2)}; // cm
  float largo = folioNoise(q * 1.1 + 31.0 * vSorte);
  float fino = folioNoise(q * 5.3 + 17.0 * vSorte);
  // rasgos: a beira comida, um dente aqui e ali
  float R = dano.x;
  float resta = beira - R * (0.045 * fino + 0.2 * smoothstep(0.56, 0.86, largo) * (0.4 + 0.6 * fino));
  // e o fogo, que deixa a beira preta e o papel em volta tostado
  float Q = dano.y;
  float brasa = 9.0;
  if (Q > 0.002) {
    brasa = beira - Q * (0.015 + 0.13 * smoothstep(0.42, 0.85, folioNoise(q * 0.9 + 53.0 * vSorte)) + 0.04 * fino);
    resta = min(resta, brasa);
  }
  float px = 0.7 * fwidth(vCm.x) + 1e-4;
  alfa = a.a * (R + Q > 0.002 ? smoothstep(-px, px, resta) : 1.0);
  if (alfa < 0.02) discard;
  float t = a.r * 2.0 - 1.004;
  vec3 tinta = mix(vCor, vPar, a.g);
  tinta = mix(tinta, tinta * tinta * 0.12 + vec3(0.006), max(0.0, -t));
  tinta = mix(tinta, vec3(0.86, 0.84, 0.78), max(0.0, t));
  col = tinta * (paperTint / 0.8) * massa;
  // o tempo entra pela beira; as mãos sujam e gastam
  float perto = exp(-beira / 0.14);
  col = mix(col, vec3(dot(col, vec3(0.3, 0.55, 0.15))), 0.22 * min(1.0, vida.x)); // (a cor desbota)
  col *= folioStain(vida.x * (0.35 + 0.75 * perto + 0.5 * largo), vida.y * 0.8 * smoothstep(0.62, 0.8, fino) * largo, vida.z * (0.12 + 0.35 * perto * fino) * (1.0 + 1.1 * (0.5 - fibres.b)));
  float gasto = vida.z * smoothstep(0.35, 0.75, 0.55 * fino + 0.6 * fibres.b) * exp(-beira / 0.05);
  col = mix(col, col * 0.5 + vec3(0.36, 0.34, 0.29), 0.75 * gasto);
  // uma dobra velha
  float vinco = vida.z * smoothstep(0.045, 0.0, abs(vCm.y - 0.55 - 0.5 * (vSorte - 0.5) - 0.12 * vCm.x + 0.05 * (fino - 0.5)));
  col = mix(col, col * 0.7 + 0.16, 0.5 * vinco * fibres.b);
  g.y += 0.3 * vinco;
  if (Q > 0.002) {
    col *= mix(vec3(0.62, 0.4, 0.2), vec3(1.0), smoothstep(0.02, 0.2, brasa));
    col = mix(vec3(0.012, 0.009, 0.007), col, smoothstep(0.0, 0.055, brasa + 0.02 * (fino - 0.5)));
  }
  // o corte: o papel tem grossura
  col *= mix(0.8, 1.0, smoothstep(0.0, 0.035, beira));
  if (cima > -8.0) {
    // no fundo de um buraco: menos luz, e a sombra da beira de cima
    float cm = tampa.w * faltaK.z;
    col *= (0.5 + 0.5 * exp(-1.1 * cm)) * (1.0 - 0.6 * exp(cima / (0.06 + 0.5 * cm)));
    alfa *= smoothstep(0.0, -px, cima);
  }
#endif
  if (laidK > 0.0) {
    float lf = vCm.y * 9.0;
    col *= 1.0 - laidK * 0.02 * (abs(fract(lf) - 0.5) * 2.0 - 0.5) * (1.0 - smoothstep(0.15, 0.35, fwidth(lf)));
  }
  vec3 p1 = dFdx(vP);
  vec3 p2 = dFdy(vP);
  vec2 u1 = dFdx(vCm);
  vec2 u2 = dFdy(vCm);
  vec3 q2 = cross(p2, N);
  vec3 q1 = cross(N, p1);
  vec3 T = q2 * u1.x + q1 * u2.x;
  vec3 B = q2 * u1.y + q1 * u2.y;
  float k = max(dot(T, T), dot(B, B));
  vec3 n = k > 0.0 ? normalize(N + (T * g.x + B * g.y) * inversesqrt(k)) : N;
  vec2 gate;
  vec3 glint;
  vec3 E = roomLightAt(vP, n, N, V, 0.8, gate, glint);
  gl_FragColor = vec4(folioOut(col * folioAdapt(E)), alfa);
}`;

/** O papel de um livro que não é o que está aberto (os marcadores dele, na estante). */
export function papelDe(paper, r, W = 15, H = 22.6) {
  const u = paperUniforms({ ...paper, u: null });
  applyPaper(u, r, W, H);
  return { ...u, ...estado(r) };
}
/** O que o tempo e as mãos fizeram: { vida, dano }. */
export const estado = (r, em = { vida: { value: new THREE.Vector4() }, dano: { value: new THREE.Vector4() } }) => {
  em.vida.value.set(r.ageTone, r.foxK, r.wear, r.cockleK);
  em.dano.value.set(r.dano[0], r.dano[1], 0, 0);
  return em;
};

const comum = (u, mais, defines = {}) =>
  new THREE.ShaderMaterial({
    defines,
    uniforms: { ...roomUniforms, ...roomLight, ...OPEN, ...u, ...mais },
    vertexShader: VERT,
    fragmentShader: FRAG,
    side: THREE.DoubleSide,
    transparent: true,
    depthWrite: true,
  });
/** u: as uniforms do papel, com `vida` e `dano`. */
export const materialMarcador = (u) =>
  comum(u, { arte: { value: imagem() }, ...faltaUniforms(), pageSize: { value: new THREE.Vector2(15, 22.6) }, tampa: { value: new THREE.Vector4() }, lugar: { value: new THREE.Vector3() }, ergue: { value: 0 } });
/** O que há por cima de um marcador num livro rasgado (reader.js, updateMarkers); null: nada de que cuidar. */
export function tapar(m, t, e) {
  const u = m.uniforms;
  u.tampa.value.set(0, 0, 0, 0);
  u.ergue.value = t ? t.ergue : 0;
  if (t) {
    u.tampa.value.fromArray(t.tampa);
    u.lugar.value.fromArray(t.lugar);
    u.pageSize.value.set(t.W, t.H);
    u.tFalta.value = e.tFalta.value;
    u.talude.value = e.talude.value;
    u.faltaK.value.copy(e.faltaK.value);
  }
  m.uniformsNeedUpdate = true;
}
export const materialFolha = (u, arte) =>
  comum(u, { arte: { value: arte }, tStain: { value: CLEAN }, tBend: { value: CLEAN }, bendAt: { value: new THREE.Vector4(1, 1, 0, 0) }, bendK: { value: 0 } }, { FOLHA: 1 });
