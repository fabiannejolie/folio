// O que há sobre a mesa: cada botão da barra de cima e da de baixo é uma coisa de verdade, deitada junto do livro
// (objetos.js), à luz da sala. Os botões continuam lá, sem figura, por cima delas: quem usa o teclado ou um leitor de tela
// não nota diferença, e o lugar de cada coisa é o que o CSS dá ao seu botão. Lendo, só aparecem quando o mouse vai à beira
// (ui.js); o livro afasta-se um pouco para lhes dar lugar. Na estante, estão presas na parede.
import * as THREE from 'three';
import { CORES } from './adesivos.js';
import { clamp } from './anim.js';
import { flagsOf } from './markers.js';
import { COISAS, material, tela, vulto } from './objetos.js';
import { SHELF_Z } from './shelf.js';
import { $ } from './ui-common.js';

// o botão, a coisa, de que lado; soma: não está lá enquanto não serve
const TUDO = [
  ['rb-close', 'livros', 'cima'],
  ['now-btn', 'indice', 'cima', { soma: true }],
  ['find-btn', 'lupa', 'cima', { soma: true }],
  ['sort-btn', 'lombadas', 'cima', { soma: true }],
  ['case-btn', 'estante', 'cima'],
  ['bar-name', 'placa', 'cima', { larga: true, lendo: true }],
  ['rb-bookmark', 'fita', 'cima'],
  ['rb-cartela', 'folhinha', 'cima'],
  ['type-btn', 'tipo', 'cima'],
  ['details-btn', 'exlibris', 'cima', { soma: true }],
  ['cesto-btn', 'cesto', 'cima', { soma: true }],
  ['dict-btn', 'lexico', 'cima'],
  ['light-btn', 'fosforos', 'cima'],
  ['add-btn', 'pacote', 'cima'],
  ['settings-btn', 'engrenagem', 'cima'],
  ['cheia-btn', 'moldura', 'cima', { soma: true }],
  ['tray-pages', 'tira', 'baixo', { larga: true }],
  ['rb-pen', 'pen', 'baixo', { mao: 'pen' }],
  ['rb-pencil', 'pencil', 'baixo', { mao: 'pencil' }],
  ['rb-yellow', 'marker', 'baixo', { mao: 'yellow' }],
  ['rb-pink', 'marker', 'baixo', { mao: 'pink' }],
  ['rb-eraser', 'eraser', 'baixo', { mao: 'eraser' }],
  ['rb-text', 'tipo', 'baixo'],
  ['rb-undo', 'voltar', 'baixo', { soma: true }],
  ['rb-redo', 'refazer', 'baixo', { soma: true }],
  ['rb-voz', 'fone', 'baixo'],
  ['rb-ia', 'carta', 'baixo'],
  ['rb-mag', 'oculos', 'baixo'],
  ['tray-zoom', 'tira', 'baixo', { larga: true }],
];
const CHEGA = 0.46; // s
const SAI = 0.3;
const calmo = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
const passa = (k) => 1 + 2.1 * Math.pow(k - 1, 3) + 1.1 * Math.pow(k - 1, 2); // chega, passa um nada e volta
const _n = new THREE.Vector3();
const _o = new THREE.Vector3();
const _d = new THREE.Vector3();
const _p = new THREE.Vector3();
const _s = new THREE.Vector3();
const _z = new THREE.Vector3(0, 0, 1);
const _g = new THREE.Quaternion();

export class Mesa {
  constructor(app) {
    this.app = app;
    this.grupo = new THREE.Group();
    this.itens = TUDO.map(([id, coisa, lado, op = {}], i) => {
      const el = id.startsWith('tray-') ? document.querySelector(`#tray .${id}`) : $(id);
      return { id, coisa, lado, ...op, i, el, k: 0, quer: 0, espera: 0, sobe: 0, tira: 0, r: null, q: new THREE.Quaternion(), P: new THREE.Vector3(), modo: null };
    });
    this.velha = true; // os botões podem ter mudado de lugar
    const muda = () => this.medirJa();
    const olho = new MutationObserver(muda);
    for (const id of ['bar', 'tray']) olho.observe($(id), { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ['hidden', 'disabled', 'aria-pressed', 'aria-expanded', 'data-on', 'data-side'] });
    olho.observe(document.body, { attributes: true, attributeFilter: ['data-mode', 'data-cima', 'data-baixo', 'data-tool', 'data-dic', 'data-consult', 'data-cartela', 'data-lampada'] });
    window.addEventListener('resize', muda);
    if (document.fonts) document.fonts.ready.then(() => this.refazer());
    this.nomes();
  }

  medirJa() {
    this.velha = true;
    this.app.invalidate();
  }

  /** As letras chegaram: o que tem letras desenha-se de novo. */
  refazer() {
    for (const it of this.itens) if (it.no && (it.arte || it.dizia)) this.desfazer(it);
    this.medirJa();
  }

  // ---------------------------------------------------------------- o nome de cada uma, num papelinho
  nomes() {
    const n = (this.nome = document.createElement('div'));
    n.id = 'mesa-nome';
    n.hidden = true;
    n.setAttribute('aria-hidden', 'true');
    document.body.append(n);
    const mostra = (b, on) => {
      clearTimeout(this.nomeT);
      this.sob = on ? b : null;
      this.medirJa();
      if (!on) return (n.hidden = true);
      // (o do navegador apareceria por cima deste)
      if (b.title) {
        b.dataset.nome = b.title;
        b.removeAttribute('title');
      }
      this.nomeT = setTimeout(() => {
        const r = b.getBoundingClientRect();
        if (!r.width || this.sob !== b || b.getAttribute('aria-expanded') === 'true') return;
        n.textContent = b.dataset.nome || b.getAttribute('aria-label') || b.textContent;
        n.hidden = false;
        const w = n.offsetWidth;
        n.style.left = `${Math.round(clamp(r.left + r.width / 2 - w / 2, 8, innerWidth - w - 8))}px`;
        const alto = r.top < innerHeight / 2;
        n.style.top = alto ? `${Math.round(r.bottom + 4)}px` : 'auto';
        n.style.bottom = alto ? 'auto' : `${Math.round(innerHeight - r.top + 6)}px`;
      }, 160);
    };
    for (const id of ['bar', 'tray']) {
      $(id).addEventListener('pointerover', (e) => {
        const b = e.target.closest('button');
        if (e.pointerType === 'mouse' && b && b !== this.sob && !b.disabled) mostra(b, true);
      });
      $(id).addEventListener('pointerout', (e) => {
        if (this.sob && !this.sob.contains(e.relatedTarget)) mostra(this.sob, false);
      });
      $(id).addEventListener('pointerdown', () => (n.hidden = true));
      $(id).addEventListener('focusin', (e) => e.target.matches(':focus-visible') && mostra(e.target, true));
      $(id).addEventListener('focusout', (e) => mostra(e.target, false));
    }
  }

  // ---------------------------------------------------------------- fazer cada uma, quando for precisa
  fazer(it) {
    const [w, h] = it.larga ? [it.r.w, it.r.h] : [64, 64];
    const { geo, arte, vidro, gira = 0 } = COISAS[it.coisa](w, h);
    const no = new THREE.Group();
    const corpo = new THREE.Group();
    it.mat = material(arte);
    const malha = new THREE.Mesh(geo, it.mat);
    malha.renderOrder = 21;
    corpo.add(malha);
    if (vidro) {
      const v = new THREE.Mesh(vidro, material(undefined, true));
      v.renderOrder = 22;
      corpo.add(v);
    }
    const v = vulto(geo);
    const sombra = new THREE.Mesh(new THREE.PlaneGeometry(v.w, v.h), new THREE.MeshBasicMaterial({ color: 0x000000, map: v.mapa, transparent: true, depthWrite: false }));
    sombra.renderOrder = 20;
    no.add(sombra, corpo);
    no.traverse((o) => (o.frustumCulled = false));
    Object.assign(it, { no, corpo, sombra, v, arte, gira, dizia: null, feita: w });
    this.grupo.add(no);
  }

  desfazer(it) {
    if (!it.no) return;
    this.grupo.remove(it.no);
    it.no.traverse((o) => {
      if (!o.geometry) return;
      o.geometry.dispose();
      if (o.material.map) o.material.map.dispose();
      o.material.dispose();
    });
    if (it.arte) it.arte.dispose();
    it.no = it.arte = it.dizia = null;
  }

  // ---------------------------------------------------------------- o que muda nelas
  /** As cores, o que dizem a tira das páginas e a placa. */
  vestir(it) {
    const { ui, reader } = this.app;
    if (it.mao) {
      const [r, g, b] = ui.inkRgb(it.mao);
      it.mat.uniforms.tinta.value.setRGB(r / 255, g / 255, b / 255, THREE.SRGBColorSpace);
    } else if (it.id === 'rb-bookmark') {
      const posto = reader.isOpen && reader.meta && flagsOf(reader.meta).find((f) => f.spread === reader.s);
      it.mat.uniforms.tinta.value.set(posto ? (CORES[posto.cor] || CORES.vermelho).hex : '#a89a82');
    } else if (it.id === 'bar-name') this.escrever(it, it.el.textContent, (g, w) => this.placa(g, w, it.el.textContent));
    else if (it.coisa === 'tira') {
      const bs = [...it.el.querySelectorAll('button')].filter((b) => b.offsetWidth);
      const diz = bs.map((b) => `${b.id}${b.textContent}${b.disabled}${b === this.sob}${b.offsetWidth}`).join('|');
      this.escrever(it, diz, (g) => this.tira(g, it, bs));
    }
  }

  escrever(it, diz, pinta) {
    if (it.dizia === diz) return;
    it.dizia = diz;
    const era = it.arte;
    it.arte = tela(it.r.w, it.r.h, pinta);
    it.mat.uniforms.arte.value = it.arte;
    if (era) era.dispose();
  }

  placa(g, w, nome) {
    g.scale(1, 1.14); // (deitada, vê-se mais baixa)
    g.font = '400 18px "Folio Serif", Georgia, serif';
    let t = nome;
    while (t.length > 3 && g.measureText(t).width > w - 40) t = `${t.slice(0, -2).trimEnd()}…`;
    g.fillStyle = 'rgba(255,238,190,.5)';
    g.fillText(t, 0, 1.3);
    g.fillStyle = '#1f1204';
    g.fillText(t, 0, 0.7);
  }

  tira(g, it, bs) {
    const { w, h } = it.r;
    g.strokeStyle = 'rgba(120,84,48,.55)';
    g.lineWidth = 0.7;
    g.save();
    g.strokeRect(-w / 2 + 3, -h / 2 + 3, w - 6, h - 6);
    g.scale(1, 1.08);
    const caixa = it.el.getBoundingClientRect();
    for (const b of bs) {
      const r = b.getBoundingClientRect();
      const x = r.left + r.width / 2 - caixa.left - w / 2;
      g.globalAlpha = b.disabled ? 0.25 : 1;
      if (b === this.sob && !b.disabled) {
        g.fillStyle = 'rgba(150,104,52,.16)';
        g.beginPath();
        g.roundRect(x - r.width / 2 + 3, -h / 2 + 5, r.width - 6, h - 10, 5);
        g.fill();
      }
      g.fillStyle = g.strokeStyle = '#21170c';
      g.lineWidth = 1.9;
      const seta = b.id === 'rb-prev' ? -1 : b.id === 'rb-next' ? 1 : 0;
      if (seta) {
        g.beginPath();
        g.moveTo(x - 3.4 * seta, -7);
        g.lineTo(x + 3.6 * seta, 0);
        g.lineTo(x - 3.4 * seta, 7);
        g.stroke();
      } else {
        const volta = b.id === 'rb-back';
        g.font = `400 ${volta ? 18 : 22}px "Folio Serif", Georgia, serif`;
        const sinal = { 'rb-out': '−', 'rb-in': '+' }[b.id];
        const spans = [...b.querySelectorAll('span')].map((s) => s.textContent).filter(Boolean);
        const partes = sinal ? [sinal] : spans.length ? spans : [b.textContent]; // (the zoom's size is bare text)
        g.fillText((volta ? '↩ ' : '') + partes.join(' – '), x, 0.8, r.width - 8);
      }
    }
    g.restore();
  }

  // ---------------------------------------------------------------- onde
  medir() {
    this.velha = false;
    const { dataset: d } = document.body;
    const lendo = d.mode === 'reading' && d.consult === undefined; // (com um dicionário sozinho na mesa os botões têm figura)
    const modo = lendo ? 'mesa' : 'parede';
    // um castiçal ou um candeeiro num canto: arrumam-se ao lado dele
    const luz = lendo && d.dic === undefined && d.cartela === undefined && this.app.lighting.active.find((l) => l.id === 'candle' || l.id === 'oil');
    const larga = 0.4 * this.app.height;
    for (const [lado, s] of [['paddingLeft', -1], ['paddingRight', 1]]) {
      const quer = luz && this.app.lighting.sideOf(luz.id) === s && this.app.width - larga > 900 ? `${Math.round(larga)}px` : '';
      if ($('bar').style[lado] !== quer) $('bar').style[lado] = quer;
    }
    const mini = lendo && d.tool && d.baixo === undefined && d.dic === undefined && d.cartela === undefined ? $('tray-mini').getBoundingClientRect() : null;
    for (const it of this.itens) {
      let on = lendo ? d[it.lado] !== undefined : d.mode === 'shelf' && it.lado === 'cima' && !it.lendo;
      const r = it.el.getBoundingClientRect();
      if (!r.width || !r.height || (it.soma && it.el.disabled) || it.el.hidden) on = false;
      it.guarda = !!(mini && it.mao === d.tool);
      if (on) it.r = { x: r.left + r.width / 2, y: r.top + r.height / 2, w: Math.round(r.width), h: Math.round(r.height) };
      else if (it.guarda) {
        it.r = { x: mini.left + mini.width / 2, y: mini.top + mini.height / 2 + 14, w: 50, h: 50 };
        on = true;
      }
      if (on && it.modo !== modo && it.k > 0) on = false; // (primeiro sai de onde estava)
      it.modoQuer = modo;
      const quer = on ? 1 : 0;
      if (quer !== it.quer) {
        it.quer = quer;
        it.espera = quer && !it.guarda ? 0.016 * (it.lado === 'cima' ? Math.min(it.i, 12 - it.i) : Math.abs(it.i - 17)) : 0;
      }
      it.preso = it.el.getAttribute('aria-pressed') === 'true' || it.el.getAttribute('aria-expanded') === 'true';
      if (!quer) continue;
      if (it.larga && it.no && it.feita !== it.r.w) this.desfazer(it);
      if (!it.no) this.fazer(it);
      this.vestir(it);
    }
    // o livro afasta-se para lhes dar lugar
    const alto = (id, lado) => (lendo && d[lado] !== undefined ? $(id).offsetHeight : 0);
    this.app.recuar(alto('bar', 'cima'), d.dic === undefined && d.cartela === undefined ? alto('tray', 'baixo') : 0);
  }

  /** O plano em que se pousa: { n, o, q }: logo acima das páginas, ou à frente da parede. */
  plano(modo) {
    if (modo === 'parede') {
      _n.set(0, 0, 1);
      _o.set(0, 0, SHELF_Z + 1);
      return this._q0 || (this._q0 = new THREE.Quaternion());
    }
    const { model } = this.app.reader;
    model.group.updateWorldMatrix(true, false);
    const q = (this._q1 ||= new THREE.Quaternion());
    model.group.matrixWorld.decompose(_p, q, _s);
    _n.copy(_z).applyQuaternion(q);
    _o.set(0, 0, Math.max(0, ...model.tops.map((t) => t.h)) + 0.5).applyMatrix4(model.group.matrixWorld);
    return q;
  }

  update(dt) {
    const { app } = this;
    if (this.velha) this.medir();
    let anda = false;
    const ja = calmo();
    for (const it of this.itens) {
      if (it.quer && it.modo !== it.modoQuer && it.k === 0) it.modo = it.modoQuer;
      if (it.k !== it.quer) {
        anda = true;
        if (it.espera > 0 && !ja) it.espera -= dt;
        else it.k = ja ? it.quer : clamp(it.k + (it.quer ? dt / CHEGA : -dt / SAI), 0, 1);
        if (it.k === 0) this.velha = true; // (talvez tenha de aparecer noutro lugar)
      }
      if (!it.no) continue;
      it.no.visible = it.k > 0;
      if (!it.k) continue;
      const meu = this.sob && (this.sob === it.el || (it.mao && this.sob === it.el));
      const alvo = (it.mao ? 0 : it.preso ? 7 : 0) + (meu ? 5 : 0);
      const tira = it.mao && !it.guarda ? (it.preso ? 24 : 0) + (meu ? 5 : 0) : 0;
      const f = 1 - Math.exp(-dt * 15);
      for (const [c, q] of [['sobe', alvo + (it.mao && it.preso && !it.guarda ? 9 : 0)], ['tira', tira]]) {
        if (Math.abs(it[c] - q) > 0.03) {
          it[c] += (q - it[c]) * f;
          anda = true;
        } else it[c] = q;
      }
      this.pousar(it);
    }
    if (this.velha) anda = true;
    return anda;
  }

  pousar(it) {
    const { app } = this;
    const cam = app.camera;
    const parede = it.modo === 'parede';
    if (!parede && !app.reader.model) return void (it.no.visible = false);
    const q = this.plano(it.modo);
    const e = it.quer ? passa(it.k) : it.k * it.k * (3 - 2 * it.k);
    const y = it.r.y + (it.lado === 'cima' ? -1 : 1) * (1 - e) * 130;
    // do ponto da tela ao plano
    cam.updateMatrixWorld();
    const v = app.ndc(it.r.x, y);
    _d.set(v.x, v.y, 0.5).unproject(cam).sub(cam.position).normalize();
    const t = _p.copy(_o).sub(cam.position).dot(_n) / _d.dot(_n);
    it.no.position.copy(cam.position).addScaledVector(_d, t);
    const fundo = cam.position.z - it.no.position.z;
    const px = (2 * Math.tan((cam.fov * Math.PI) / 360) * fundo) / (app.height * cam.zoom);
    it.no.scale.setScalar(px * (it.larga ? 1 : Math.min(1.12, Math.max(it.r.w, 42) / (it.mao ? 54 : 62))));
    it.no.quaternion.copy(q).multiply(_g.setFromAxisAngle(_z, (it.larga ? 0 : it.gira) + (1 - e) * (it.i % 2 ? 0.3 : -0.3)));
    const s = it.sobe + (1 - e) * 18;
    it.corpo.position.set(0, it.tira, s);
    it.corpo.rotation.x = -0.012 * it.sobe;
    const { v: sv, sombra } = it;
    sombra.position.set(sv.x + 1.2 + 0.5 * s, sv.y + it.tira - 1.8 - 0.8 * s, 0.2);
    sombra.material.opacity = clamp(e, 0, 1) * (0.72 / (1 + 0.045 * s)) * (parede ? 0.7 : 1);
  }
}
