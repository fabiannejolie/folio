// O dicionário sobre a mesa: um segundo livro aberto, com as medidas do que se lê, feito das mesmas peças (openbook.js,
// leaf.js) e na mesma luz (a dele, bookmats.ownLight, porque está em outro lugar da mesa). Fica ao lado da página em que
// está a palavra; o que se vê dele é a página que encosta no livro. O que está escrito nela é de dicpaginas.js.
import * as THREE from 'three';
import { NN } from './airleaf.js';
import { clamp, easeInOutSine, lerp, smoothstep } from './anim.js';
import { bendLeaf, uncurled } from './bend.js';
import { bindingMaps } from './binding.js';
import { bookDims } from './book3d.js';
import { BookLight } from './booklight.js';
import { dressOpenBook, fitPages, openBookMaterials, ownLight } from './bookmats.js';
import { Leaf } from './leaf.js';
import { OpenBook } from './openbook.js';
import { applyPaper, resolvePaper } from './paper.js';
import { canvasTexture } from './textures.js';

const FOLHAS = 480; // páginas: a grossura
const VAO = 1.1; // cm entre os dois livros
const CHEGA = 0.85; // s
const SAI = 0.5;
const VIRA = 0.46; // uma folha
const PASSA = 0.095; // entre uma e outra, quando ele procura
const EXTREMOS = [0.07, 0.93]; // onde ficam o A e o Z, do começo ao fim do livro
const _m = new THREE.Matrix4();
const _q = new THREE.Quaternion();
const _v = new THREE.Vector3();
const _s = new THREE.Vector3(1, 1, 1);
const _z = new THREE.Vector3(0, 0, 1);

export class LivroDic {
  constructor(app) {
    this.app = app;
    this.U = ownLight();
    this.aberto = false;
    this.voos = [];
    this.fila = []; // folhas por virar; em: quanto esta espera depois da anterior
    this.folhasNoAr = [];
    this.amostras = [];
    this.raycaster = new THREE.Raycaster();
    this.quadro = new THREE.Object3D(); // onde ele está deitado, para as luzes
    this.quadro.matrixAutoUpdate = false;
    this.luz = new BookLight(app, this.U);
  }

  /** As peças, uma vez só; e as medidas do livro que se lê. */
  montar() {
    const { app, U } = this;
    const { d: dele } = app.reader;
    if (!this.model) {
      const { paper, edges } = app.shared;
      this.paper = { ...paper, u: null, skin: { value: null }, pages: null, fitted: null, ready: null };
      this.model = new OpenBook(openBookMaterials(edges, { over: true }), U);
      this.model.table.mesh.renderOrder = -1;
      for (const m of Object.values(this.model.mats)) Object.assign(m.uniforms, U);
      this.grupo = this.model.group;
      this.sobras = [];
      this.deitadas = [this.folha(), this.folha()]; // a de cima à direita, e à esquerda
    }
    const chave = `${dele.aspect}`;
    if (chave !== this.chave) {
      this.chave = chave;
      const d = (this.d = bookDims(FOLHAS, dele.aspect, 0.55));
      this.model.use(d);
      this.largo = d.Wp + d.ov + OpenBook.reach(d);
      this.h = null;
    }
    this.vestir();
  }

  folha() {
    const leaf = this.sobras.pop() || new Leaf(this.paper);
    if (!leaf.minha) {
      leaf.minha = true;
      for (const m of [...leaf.restMat, ...leaf.airMat]) Object.assign(m.uniforms, this.U);
    }
    leaf.become((this.conta = (this.conta || 0) + 1));
    leaf.setPast(null, 0.05);
    this.grupo.add(leaf.mesh);
    leaf.mesh.visible = true;
    return leaf;
  }

  guardar(leaf) {
    this.grupo.remove(leaf.mesh);
    leaf.setPages(null, null, null, null);
    this.sobras.push(leaf);
  }

  /** Couro, de uma cor que não se confunda com a do livro; papel creme, um pouco manuseado. */
  vestir() {
    const { d } = this;
    const hsl = new THREE.Color(this.app.reader.meta.look.cloth).getHSL({});
    const quente = hsl.s > 0.12 && (hsl.h < 0.12 || hsl.h > 0.88);
    const cloth = quente ? '#1f4037' : '#6a1f28';
    const r = (this.r = resolvePaper({ type: 'wove', age: 0.22, wear: 0.08, shade: 0.72 }));
    applyPaper(this.paper.u, r, d.Wp, d.Hp);
    dressOpenBook(this.model.mats, { cloth, maps: bindingMaps({ material: 'leather' }), paper: r, book: { seed: 0.37, leaves: d.leaves, W: d.Wp, H: d.Hp, leather: true } });
  }

  // ---------------------------------------------------------------- na mesa
  /**
   * lado: a página que fica à mostra, 0 a da direita (o dicionário está à esquerda do livro), 1 a da esquerda.
   * sobre: por cima do livro, com o alto logo abaixo de y (numa tela estreita). y: cm, a altura da palavra na página.
   */
  abrir({ lado, sobre = false, y = 0, letra = 0.5 }) {
    this.montar();
    const { d, app } = this;
    const { reader } = app;
    this.lado = lado;
    this.sobre = sobre;
    const chao = d.bt - reader.d.bt;
    if (sobre) this.lugar = new THREE.Vector3(0, y - 0.9 - d.Hc / 2, Math.max(...reader.model.tops.map((t) => t.h)) + d.bt + 0.06);
    else this.lugar = new THREE.Vector3((lado ? 1 : -1) * (reader.halfWidth + VAO + this.largo), 0, chao);
    this.torto = sobre ? 0 : (lado ? -1 : 1) * 0.006;
    reader.root.add(this.grupo);
    this.aberto = true;
    this.fim = false;
    this.t = 0;
    this.soltarVoos();
    this.letra = this.alvo = letra;
    this.deitar();
    this.pousar();
    this.iluminar(true);
    app.invalidate();
  }

  fechar(ja = false) {
    if (!this.aberto) return;
    if (ja) return this.sumir();
    this.fim = true;
    this.t0 = Math.min(1, this.t / CHEGA);
    this.t = 0;
    this.app.invalidate();
  }

  sumir() {
    this.aberto = false;
    this.soltarVoos();
    if (this.grupo.parent) this.grupo.parent.remove(this.grupo);
    this.app.invalidate();
  }

  soltarVoos() {
    for (const v of this.voos) this.guardar(v.leaf);
    this.voos.length = this.fila.length = 0;
  }

  /** A grossura de cada lado, conforme a letra. */
  deitar() {
    const { tp } = this.d;
    const f = lerp(...EXTREMOS, this.letra);
    if (this.h === f) return false;
    this.h = f;
    this.model.set(tp * f, tp * (1 - f), 1);
    return true;
  }

  /** Onde ele está agora: na mesa, ou ainda no ar, a caminho. */
  pousar() {
    const g = this.grupo;
    const c = this.app.reader.d.center;
    const k = this.fim ? this.t0 * (1 - smoothstep(0, 1, this.t / SAI)) : clamp(this.t / CHEGA, 0, 1);
    const anda = this.fim ? k : 1 - Math.pow(1 - k, 3);
    const desce = this.fim ? smoothstep(0, 1, k) : smoothstep(0.25, 1, k);
    this.anda = anda;
    const fora = this.sobre ? [0, -1.15 * this.d.Hc] : [(this.lado ? 1 : -1) * 1.5 * this.d.Wp, -1.5];
    g.position.set(this.lugar.x + fora[0] * (1 - anda) - c.x, this.lugar.y + fora[1] * (1 - anda) - c.y, this.lugar.z + 4.5 * (1 - desce) - c.z);
    g.rotation.set(0, (this.lado ? -1 : 1) * 0.1 * (1 - desce), this.torto + (this.lado ? -1 : 1) * 0.13 * (1 - anda));
    this.model.mats.table.uniforms.strength.value = Math.pow(desce, 3);
  }

  /** Para onde vai a luz da mesa, que serve aos dois livros: cm à direita do meio do que se lê. */
  get meio() {
    return this.aberto && !this.sobre ? (this.lugar.x / 2) * this.anda : 0;
  }

  iluminar(tudo = false) {
    const { reader } = this.app;
    _q.setFromAxisAngle(_z, this.torto);
    this.quadro.matrix.multiplyMatrices(reader.lightFrame.matrix, _m.compose(this.lugar, _q, _s));
    const rig = this.luz.read(this.quadro);
    if (rig) this.model.setRig(rig);
    if (rig || tudo) {
      this.model.relight(true);
      this.model.lightPages();
    }
  }

  // ---------------------------------------------------------------- as folhas
  /** texturas: { frente } a página à mostra, { lista } o que há nas outras. */
  mostrar(tex, lista) {
    this.tex = tex;
    this.lista = lista;
    this.deitadas[0].setPages(this.lado ? lista : tex, null);
    this.deitadas[1].setPages(null, this.lado ? tex : lista);
    this.app.invalidate();
  }

  /** Procura outra letra: as folhas passam, e a página que se via vai com a primeira. */
  procurar(letra, n = 6, antes = null) {
    this.alvo = letra;
    if (calmo()) {
      this.letra = letra;
      if (this.deitar()) this.iluminar(true);
      return;
    }
    const dir = this.lado ? -1 : 1;
    for (let i = 0; i < n; i++) this.fila.push({ em: i ? PASSA : 0.02, dir, face: i || !antes ? this.lista : antes, verso: this.lista });
    this.app.invalidate();
  }

  /** Vira uma folha: mais = 1 a página seguinte, −1 a anterior. tex: a que vai ficar à mostra. */
  virar(mais, tex) {
    if (calmo()) return this.mostrar(tex, this.lista);
    const { lado, lista, tex: era } = this;
    const dir = mais; // (a seguinte: a folha vai da direita para a esquerda)
    const sai = lado === 0 ? dir > 0 : dir < 0;
    if (sai) {
      this.fila.push({ em: 0, dir, face: era, verso: lista, dur: VIRA });
      this.mostrar(tex, lista);
    } else this.fila.push({ em: 0, dir, face: tex, verso: lista, dur: VIRA, depois: () => this.mostrar(tex, lista) });
    this.app.invalidate();
  }

  get virando() {
    return this.voos.length + this.fila.length > 0;
  }

  lancar({ dir, face, verso, dur = VIRA * 0.92, depois }) {
    const leaf = this.folha();
    // (a frente de uma folha é o que se vê com ela à direita)
    leaf.setPages(...(this.lado ? [verso, face] : [face, verso]));
    this.voos.push({ leaf, dir, dur, depois, age: 0, t: dir > 0 ? 0 : 1, bend: 0, curl: uncurled(0.12, 0.7), n: (this.ordem = (this.ordem || 0) + 1) });
  }

  // ---------------------------------------------------------------- quadro a quadro
  update(dt) {
    if (!this.aberto) return false;
    let anda = false;
    const T = this.fim ? SAI : CHEGA;
    if (this.t < T) {
      this.t = calmo() ? T : this.t + dt;
      anda = true;
      if (this.t >= T && this.fim) return this.sumir(), true;
    }
    this.pousar();
    if (this.fila.length) {
      anda = true;
      const f = this.fila[0];
      f.em -= dt;
      if (f.em <= 0 && this.voos.length < 5) this.lancar(this.fila.shift());
    }
    const flex = this.r.flex;
    for (const v of [...this.voos]) {
      anda = true;
      v.age += dt;
      const tau = clamp(v.age / v.dur, 0, 1);
      const e = easeInOutSine(tau);
      v.t = v.dir > 0 ? e : 1 - e;
      v.bend = v.dir * 0.55 * Math.pow(flex, 0.8) * Math.sin(2 * Math.PI * tau) * (1 - tau * 0.35);
      v.curl.amount = 2.1 * flex * Math.pow(Math.sin(Math.PI * Math.min(1, tau * 1.45)), 0.8) * (1 - tau);
      if (tau < 1) continue;
      this.voos.splice(this.voos.indexOf(v), 1);
      this.guardar(v.leaf);
      v.depois && v.depois();
    }
    if (this.letra !== this.alvo) {
      anda = true;
      this.letra = Math.abs(this.alvo - this.letra) < 0.002 ? this.alvo : this.letra + (this.alvo - this.letra) * (1 - Math.exp(-dt * 6));
      if (this.deitar()) this.model.lightPages();
      if (this.letra === this.alvo) this.model.relight();
    }
    const { rest } = this.model;
    const { Hp, Wp } = this.d;
    this.deitadas.forEach((leaf, sd) => leaf.rest(rest, sd, Hp));
    // (da direita para a esquerda, como a luz e a sombra as veem)
    const ar = [...this.voos].sort((a, b) => a.t - b.t || (a.dir > 0 ? b.n - a.n : a.n - b.n));
    this.folhasNoAr.length = 0;
    ar.forEach((v, i) => {
      v.leaf.fly(i, i);
      bendLeaf(v.leaf, v, this.model, i, ar.length - 1 - i);
      const s = (this.amostras[i] ||= { p: new Float64Array(NN * 3), n: new Float64Array(NN * 3), H: 0, W: 0 });
      s.H = Hp;
      s.W = Wp;
      this.folhasNoAr.push(v.leaf.sample(s));
    });
    if (this.model.job && this.model.work(anda ? 3 : 8)) anda = true;
    return anda;
  }

  beforeRender(renderer, camera) {
    if (!this.aberto) return;
    this.iluminar();
    this.app.palette.under(this.model.mats.table.uniforms);
    fitPages(this.paper);
    if (this.folhasNoAr.length || this.voou) this.model.fly(renderer, this.folhasNoAr);
    this.voou = this.folhasNoAr.length > 0;
    const g = this.grupo;
    g.updateWorldMatrix(true, false);
    this.U.eye.value.copy(camera.position).applyMatrix4(_m.copy(g.matrixWorld).invert());
    this.U.toWorld.value.setFromMatrix4(_m.extractRotation(g.matrixWorld));
  }

  // ---------------------------------------------------------------- na tela
  naTela(x, y, z) {
    return this.app.naTela(x, y, z);
  }

  /** O que há dele sob o ponteiro: { u, v } da página à mostra (da margem esquerda, do alto), { fora } a capa; null: nada. */
  sob(x, y) {
    if (!this.aberto || this.fim) return null;
    this.raycaster.setFromCamera(this.app.reader.ndc(x, y), this.app.camera);
    const leaf = this.deitadas[this.lado];
    const hit = this.raycaster.intersectObject(leaf.mesh, false)[0];
    if (hit) return { u: this.lado ? 1 - hit.uv.x : hit.uv.x, v: 1 - hit.uv.y };
    const { origin, direction } = this.raycaster.ray;
    _m.copy(this.grupo.matrixWorld).invert();
    const o = origin.clone().applyMatrix4(_m);
    const d = direction.clone().transformDirection(_m);
    o.addScaledVector(d, (this.d.tp / 2 - o.z) / d.z);
    return Math.abs(o.x) < this.largo && Math.abs(o.y) < this.d.Hc / 2 ? { fora: true } : null;
  }

  /** Quantos pontos da tela tem um cm da página, para desenhá-la nítida. */
  get porCm() {
    const [, a] = this.naTela(0, -5, 1);
    const [, b] = this.naTela(0, 5, 1);
    return Math.abs(a - b) / 10;
  }
}

const calmo = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
