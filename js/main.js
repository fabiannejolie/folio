// Folio — app bootstrap: renderer, scene, lights, camera framing, input routing, library state.

import { tr } from './i18n.js';
import * as THREE from 'three';
import { Shelf, SHELF_Z } from './shelf.js';
import { Bookcase } from './bookcase.js';
import { Haze } from './haze.js';
import { Table } from './table.js';
import { Lexicon } from './lexicon.js';
import { Reader } from './reader.js';
import { Lighting } from './lighting.js';
import { Palette, WALLS } from './palette.js';
import { estrear } from './ambiente.js';
import { Stage } from './stage.js';
import { LampShow } from './lampshow.js';
import { Titles } from './titles.js';
import { edgesPicture } from './bookmats.js';
import { defaultBinding, loadBindings, setDefaultBinding } from './binding.js';
import { ICON } from './icons.js';
import { bookDims, restyleBookMaterials } from './book3d.js';
import { UI } from './ui.js';
import { Voz } from './voz.js';
import { Vestir } from './ui-ia.js';
import { Loupe } from './loupe.js';
import * as store from './store.js';
import { acervo, anotar, buscar, mapaDe, mudarMapa, notasDe, porNota } from './acervo.js';
import { makeBackup, openBackup, restoreBackup } from './backup.js';
import { Sync } from './sync.js';
import { telaGerada } from './capas.js';
import { importFiles, exportAnnotated, folderFiles, filesFromDrop, newId } from './library.js';
import { bare, destine, partsOf, rename, tidy, within } from './places.js';
import { fromFor, fromOf, pageOf, pagesAt, pagesFor, realPage, relay, spreadOf } from './leaves.js';
import { NUMS } from './text.js';
import { ESCAN_V, comoLivro, examinar, mudarPaginas } from './escan.js';
import * as pagestore from './pagestore.js';
import { turnAround } from './turned.js';
import { canvasToBlob, openPdf, turnedDoc, readMeta, readOutline, renderPageToCanvas, samplePages, TONE_V } from './pdfdoc.js';
import { COVER_V, analyseCover, coverCut, judgeCover } from './cover.js';
import { GROUPS, ORDERS, layout as arrangeLayout, sortBooks, loadShelves, saveShelves, reconcileShelves, newShelfId, seedManualOrder, orderBetween } from './arrange.js';
import { chooseLook, coverPicture, hexToRgb, luminance } from './textures.js';
import { PaperMaps } from './papermaps.js';
import { resetBook } from './textbook.js';
import { papelDe, fromType, reliefOf, resolvePaper, loadLibraryPaper, saveLibraryPaper, loadLivingWear, saveLivingWear, loadStrongThrough, saveStrongThrough } from './paper.js';
import { back, isApp, handOver, pickTree, receive, turnPixels } from './native.js';
import { clamp, easeInOutCubic, lerp, smoothDamp } from './anim.js';
import { Mesa } from './mesa.js';

const DEG = Math.PI / 180;

const FOV = 18;

/** Titles of books that could not be had, as a part of what is said ([]: none). */
const lacking = (t) => (t.length ? [tr('missing: {0}{1}', t.slice(0, 2).join(', '), t.length > 2 ? ' ' + tr('and {0} more', t.length - 2) : '')] : []);
/** Two colours the same but for rounding? */
const near = (a, b) => hexToRgb(a).every((v, i) => Math.abs(v - hexToRgb(b)[i]) <= 8);

function pref(key, fallback) {
  try {
    const v = localStorage.getItem('folio.' + key);
    return v ?? fallback;
  } catch {
    return fallback;
  }
}
function setPref(key, value) {
  try {
    localStorage.setItem('folio.' + key, value);
  } catch {}
}

/**
 * A font face that failed to load (a hiccup while the offline cache was filling, say) stays failed for the
 * whole visit, and the browser quietly draws with Georgia or the system mono instead. Load any such face again
 * from its own @font-face rule before the first spine or title is drawn.
 */
async function retryFailedFonts() {
  const failed = [...document.fonts].filter((f) => f.status === 'error');
  if (!failed.length) return;
  const rules = [];
  for (const sheet of document.styleSheets) {
    let list;
    try {
      list = sheet.cssRules;
    } catch {
      continue;
    }
    for (const r of list) if (r.type === CSSRule.FONT_FACE_RULE) rules.push(r);
  }
  const norm = (v) => String(v || '').replace(/['"]/g, '').trim().toLowerCase();
  const jobs = [];
  for (const f of failed) {
    for (const r of rules) {
      const st = r.style;
      if (norm(st.getPropertyValue('font-family')) !== norm(f.family)) continue;
      if (norm(st.getPropertyValue('font-weight') || '400') !== norm(f.weight)) continue;
      if (norm(st.getPropertyValue('font-style') || 'normal') !== norm(f.style)) continue;
      const m = /url\((['"]?)(.*?)\1\)/.exec(st.getPropertyValue('src'));
      if (!m) continue;
      const url = new URL(m[2], r.parentStyleSheet.href || location.href).href;
      const range = st.getPropertyValue('unicode-range');
      const face = new FontFace(f.family, `url(${url})`, { weight: f.weight, style: f.style, ...(range ? { unicodeRange: range } : {}) });
      document.fonts.add(face);
      jobs.push(face.load().catch(() => {}));
    }
  }
  await Promise.all(jobs);
}

// with these you read on, or look closer: they don't call the bars over the text
const READING_KEYS = new Set(['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', ' ', 'PageUp', 'PageDown', '+', '=', '-', '0', 'Control', 'Shift', 'Alt', 'AltGraph', 'Meta', 'CapsLock']);

// Livros de saída (removeBooks): quanto dura a despedida, e quem são
const DESPEDIDA = 9000; // ms
const SAIDA = 'folio-saindo';
function anotarSaida(ids) {
  try {
    if (ids.length) localStorage.setItem(SAIDA, JSON.stringify(ids));
    else localStorage.removeItem(SAIDA);
  } catch {
    /* sem onde anotar */
  }
}
function saidaAnotada() {
  try {
    return JSON.parse(localStorage.getItem(SAIDA) || '[]').map((id) => [id, null]);
  } catch {
    return [];
  }
}

class App {
  constructor() {
    estrear(); // (a sala da primeira vez, antes de se ler o que está guardado)
    this.recuo = { k: 1, y: 0, paraK: 1, paraY: 0, vk: { v: 0 }, vy: { v: 0 } };
    this.desvio = { x: 0, y: 0, de: [0, 0], para: [0, 0], t: 1, dur: 0.62 };
    this.canvas = document.getElementById('stage');
    this.isTouch = matchMedia('(pointer: coarse)').matches || navigator.maxTouchPoints > 1;
    this.penSeen = false;
    this.metas = [];
    this.saindo = new Map(saidaAnotada()); // (os que ficaram a meio, se a página fechou)
    this.sort = ORDERS.some((o) => o.key === pref('sort', 'added')) ? pref('sort', 'added') : 'added';
    this.group = GROUPS.some((g) => g.key === pref('group', 'none')) ? pref('group', 'none') : 'none';
    this.reverse = pref('reverse', '0') === '1';
    this.shelves = loadShelves();
    this.marks = new Map();
    this.libraryPaper = loadLibraryPaper(); // the paper of every book that hasn't one of its own
    this.livingWear = loadLivingWear(); // books wear as you read them (an option in Settings)
    this.strongThrough = loadStrongThrough(); // the other side's print shows more than it would (another)
    this.handledCache = new WeakMap();
    this.theme = WALLS.some((w) => w.key === pref('theme', 'light')) ? pref('theme', 'light') : 'light';
    this.dirty = 3;
    this.lastT = performance.now() / 1000;
    this.pending = null;
    this.clock = 0; // app time in seconds (scaled), drives every animation
    this.timeScale = 1; // debugging: < 1 for slow motion
    this.tapMs = 450; // longest press that still counts as a tap
  }

  async init() {
    // canvas text needs the faces loaded before any spine / cover is drawn
    await Promise.all([
      document.fonts.load('400 40px "Folio Serif"'),
      document.fonts.load('italic 400 40px "Folio Serif"'),
      document.fonts.load('400 40px "Folio Caps"'),
      document.fonts.load('400 40px "Folio Display"'),
      document.fonts.load('italic 400 40px "Folio Display"'),
    ]).catch(() => {});
    await retryFailedFonts();

    this.initRenderer();
    this.initScene();
    this.table = new Table(this);
    this.table.set(pref('plank', 'none').replace('glass', 'walnut'), this.theme === 'dark');
    this.ui = new UI(this);
    this.mesa = new Mesa(this);
    this.scene.add(this.mesa.grupo);
    this.shelf = new Shelf(this);
    this.bookcase = new Bookcase(this);
    this.reader = new Reader(this);
    this.lighting = new Lighting(this);
    this.lexicon = new Lexicon(this);
    this.magnifier = new Loupe();
    this.voz = new Voz(this);
    setInterval(() => document.hidden && this.voz.passo(), 500); // (com a aba escondida não há quadros, mas a leitura segue)
    this.shelf.onSelect = (e) => this.onSelect(e);
    this.setTheme(null, true);
    this.ui.setSortLabel(this.arrangeLabel());
    this.shelf.onRowChange = (row) => this.onRowChange(row);
    this.resize();
    this.bindInput();
    await this.loadLibrary();
    if (!this.metas.length) {
      // (um aparelho novo: antes de mostrar a estante vazia, o que já há noutro)
      await Promise.race([buscar(), new Promise((ok) => setTimeout(ok, 2500))]);
      this.shelves = loadShelves();
      await this.loadLibrary();
    }
    if (isApp()) receive(this);
    this.sync = new Sync(this);
    acervo.aoMudar = () => this.fromAfar();
    buscar(); // (o que veio de outro aparelho entra depois, sem segurar a estante)
    setInterval(() => {
      if (document.hidden || this.reader.isOpen) return;
      if (this.libraryDirty && !this.ui.panelMode && !this.importing) {
        this.libraryDirty = false;
        this.fromAfar();
      }
      buscar();
    }, 60e3);
    if (this.saindo.size) this.saidaT = setTimeout(() => this.despedir(), DESPEDIDA);
    this.lighting.restore(); // the room light left on last time
    this.ui.syncLight(this.lighting);
    store.persist();
    requestAnimationFrame((t) => this.frame(t));
    setTimeout(() => this.reader.warm(), 1500); // the open book's parts and shaders, before the first one opens
  }

  // ================================================================= renderer & scene
  initRenderer() {
    const r = new THREE.WebGLRenderer({ canvas: this.canvas, antialias: true, alpha: true, powerPreference: 'high-performance' });
    this.ratio = Math.min(window.devicePixelRatio || 1, 2); // (the screen's own: a turn is drawn with less, turnPixels)
    r.setPixelRatio(this.ratio);
    r.setClearColor(0x000000, 0);
    r.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer = r;
    this.haze = new Haze(r); // what is out of focus
    this.maxAniso = Math.min(8, r.capabilities.getMaxAnisotropy());
    this.canvas.addEventListener('webglcontextlost', (e) => e.preventDefault()); // (it comes back)
    this.canvas.addEventListener('webglcontextrestored', () => this.repaint());
  }

  /**
   * The system took the graphics chip away for a while, as an iPad may from an app in the background. What is still in
   * memory three.js sends again by itself; this draws again what was only kept on the chip.
   */
  repaint() {
    loadBindings(this.renderer, () => this.invalidate());
    this.shared.paper.restore();
    this.lighting.beams.restore();
    this.stage.stale = true;
    this.reader.repaint();
    this.lexicon.repaint();
    this.invalidate();
  }

  initScene() {
    const scene = new THREE.Scene();
    this.scene = scene;
    this.camera = new THREE.PerspectiveCamera(FOV, 1, 1, 1200);
    this.cameraBase = new THREE.Vector3(0, 0, 54);

    this.palette = new Palette();
    this.stage = new Stage(this); // what the books stand on
    scene.add(this.stage.mesh);
    this.lamps = new LampShow(this); // the candle and the lamps
    scene.add(this.lamps.group);
    this.titles = new Titles(this); // the titles, in a row behind the books
    scene.add(this.titles.group);

    // shared textures / materials
    const redraw = () => this.invalidate();
    // (a paper's picture loads when a book opens, or once you rest on a book on the shelf: onSelect)
    const paper = new PaperMaps(this.renderer, { aniso: this.maxAniso, changed: redraw, relief: reliefOf });
    // cloth and leather
    loadBindings(this.renderer, () => {
      this.table.refresh();
      redraw();
    });
    this.shared = { paper, edges: edgesPicture(this.maxAniso, redraw) };
  }

  get width() {
    return this.w || window.innerWidth;
  }
  get height() {
    return this.h || window.innerHeight;
  }

  resize() {
    const w = window.innerWidth;
    const h = window.innerHeight;
    this.w = w;
    this.h = h;
    this.lightRate = 30; // how often a second moving light is drawn; frame() lowers it where the device can't keep up
    this.strain = 0;
    const ratio = (this.ratio = Math.min(window.devicePixelRatio || 1, 2)); // (another screen, or the browser's own zoom, changes it)
    if (this.renderer.getPixelRatio() !== ratio) this.renderer.setPixelRatio(ratio);
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    // framing: books ≈ 64 % of the height, but always show a few volumes either side
    const tanH = Math.tan((FOV * DEG) / 2);
    const bookH = 24.3 * 0.8;
    const aspect = w / h;
    const dH = bookH / (0.64 * 2 * tanH);
    const minW = aspect < 0.8 ? 27 : 34;
    const dW = minW / (2 * tanH * aspect);
    const dist = Math.max(dH, dW);
    const centerPx = h * 0.515;
    const yOff = ((centerPx - h / 2) / h) * 2 * tanH * dist;
    this.cameraBase.set(0, yOff, SHELF_Z + dist);
    this.camera.position.copy(this.cameraBase);
    this.camera.updateProjectionMatrix();
    this.stage.stale = true;
    this.magnifier && this.magnifier.setSize(w, h, this.renderer.getPixelRatio(), this.renderer.capabilities.maxTextureSize);
    this.titles.layout();
    if (this.reader) this.reader.resize();
    if (this.lexicon) this.lexicon.resize();
    if (this.bookcase) this.bookcase.resize();
    if (this.ui) this.ui.placePop(), this.ui.syncName();
    this.invalidate();
  }

  worldPerPx(z) {
    const dist = this.cameraBase.z - z;
    return (2 * Math.tan((FOV * DEG) / 2) * dist) / this.height;
  }

  invalidate() {
    this.dirty = Math.max(this.dirty, 2);
    this.stirred = true;
  }

  // ================================================================= library
  /** Outro aparelho mudou o acervo: a estante se refaz, assim que nada estiver aberto. */
  fromAfar() {
    this.shelves = loadShelves();
    if (this.reader.isOpen || this.ui.panelMode || this.importing) this.libraryDirty = true;
    else this.loadLibrary(this.currentMeta() && this.currentMeta().id);
  }

  async loadLibrary(selectId, { animate = false } = {}) {
    this.metas = await this.guardados();
    // books from before one type system for every spine were given a random style (serif, mono or sans): they
    // take the house style once; a style picked later in Details stays
    const retype = this.metas.filter((m) => m.look && (m.look.type || 0) < 2);
    for (const m of retype) {
      m.look = { ...m.look, spineStyle: 'serif', type: 2 };
      // and the foils that stood apart from the rest (coral, mint) become gold
      if (['#e58a6a', '#9fd0c0'].includes(m.look.accent)) m.look.accent = '#d9ab5f';
    }
    if (retype.length) store.putBooks(retype).catch((e) => console.warn('retype', e));
    // (a picture of your own from before other devices were told of it)
    for (const m of this.metas.filter((x) => x.look?.coverMode === 'own' && !x.ownV)) {
      const v = await store.ownCoverV(m.id).catch(() => null);
      if (!v) continue;
      m.ownV = v;
      store.putBook(m).then(() => anotar('propria', m.id, m.id)).catch((e) => console.warn('ownV', e));
    }
    this.marks = await store.countMarks().catch(() => new Map());
    const laid = [];
    for (const m of this.metas) if (await this.lay(m)) laid.push(m);
    if (laid.length) store.putBooks(laid).catch((e) => console.warn('lay', e));
    if (reconcileShelves(this.shelves, this.metas)) saveShelves(this.shelves);
    if (!selectId) {
      const recent = [...this.metas].sort((a, b) => (b.openedAt || 0) - (a.openedAt || 0))[0];
      selectId = recent ? recent.id : null;
    }
    this.arrange(selectId, { animate });
    this.ui.setCount(this.metas.length);
    this.invalidate();
    this.backfillPaperTone();
  }

  /**
   * A cover printed on the outside is not a page inside as well (leaves.js): when that has changed for a book, or more is
   * known about it, its pages are laid on the leaves anew. Whether anything changed (then it wants saving).
   */
  async lay(meta) {
    let kept = false;
    const r = this.reader;
    const open = r.isOpen && r.meta.id === meta.id;
    const out = meta.turned ? pagesFor(meta) < meta.turned : fromFor(meta) > 1;
    if (meta.cut == null && out) {
      // (you wrote on page 1: it stays inside too)
      const marks = open ? r.ink.marks : await store.getMarks(meta.id).catch(() => new Map());
      if ((marks.get(realPage(meta, 1)) || []).length) {
        meta.cut = 1;
        kept = true;
      }
    }
    const to = fromFor(meta);
    const pages = pagesFor(meta);
    if ((to === fromOf(meta) && pages === meta.pages) || (open && r.phase !== 'reading')) return kept; // (one just being opened: once it is shut)
    meta.pages = pages;
    relay(meta, to);
    if (open) r.relaid(to, pages);
    else this.shelf.relaid(meta);
    return true;
  }

  /** Livros do Gutenberg sem capa própria vieram com um desenho feito por computador: esses são encadernados aqui. Uma vez só. */
  async tirarGeradas() {
    for (const m of this.metas.filter((x) => x.text && !x.capaV)) {
      m.capaV = 1;
      if (m.look && m.look.coverMode === 'image') {
        const blob = await store.getCover(m.id).catch(() => null);
        const im = blob && (await createImageBitmap(blob).catch(() => null));
        const e = im && telaGerada(im);
        if (im) im.close();
        const cur = this.metas.find((x) => x.id === m.id);
        if (!cur || (this.reader.isOpen && this.reader.meta.id === m.id)) continue;
        cur.capaV = 1;
        if (e) {
          const { cloth, ink, accent } = chooseLook(cur.id, cur.title, null);
          this.setLook(cur, { cloth, ink, accent, coverMode: 'cloth' });
          continue;
        }
      }
      await store.putBook(m).catch(() => {});
    }
  }

  /**
   * The colour of a book's pages (a scan's yellowed leaves), for its page block on the shelf: measured in the background
   * after it was added, one book at a time, never while one is being read (its own pages come first) and not the very
   * large files (they get it when opened).
   */
  async backfillPaperTone() {
    if (this.toneBusy) return;
    this.toneBusy = true;
    const tried = (this.toneTried = this.toneTried || new Set());
    const wait = (ms) => new Promise((r) => setTimeout(r, ms));
    try {
      await wait(700);
      if (!this.reader.active) await this.tirarGeradas();
      for (;;) {
        await wait(1200);
        while (this.reader.active) await wait(2500);
        // (page 1 is outside: is it a cover, and what comes behind it?)
        const unsure = (x) => x.look && x.look.coverMode === 'image' && x.pages > 1 && (x.cut == null || x.coverV !== COVER_V);
        // (de antes de haver a limpeza das digitalizações)
        const novo = (x) => !x.text && !(x.escanV >= ESCAN_V);
        // (the books you are reading first)
        const m = this.metas
          .filter((x) => (!x.pageTone || x.inner == null || unsure(x) || novo(x)) && !tried.has(x.id))
          .sort((a, b) => (b.openedAt || 0) - (a.openedAt || 0))[0];
        if (!m) break;
        tried.add(m.id);
        const blob = await store.getFile(m.id, true).catch(() => null);
        if (!blob) continue;
        if (blob.size > 150e6) {
          if (unsure(m) && m.pageTone) await this.judge(m, null).catch((err) => console.warn('cover', m.title, err));
          continue;
        }
        let doc = null;
        try {
          doc = await openPdf(blob, novo(m) ? null : m.escan);
          if (novo(m)) {
            const escan = await examinar(doc, renderPageToCanvas);
            const cur = this.metas.find((x) => x.id === m.id);
            if (!cur || this.reader.active) {
              tried.delete(m.id);
              continue;
            }
            if (escan) {
              await this.mudarEscan(m.id, { limpa: escan.limpa, dupla: !!escan.dupla }, escan);
              tried.delete(m.id);
              continue;
            }
            cur.escanV = ESCAN_V;
            delete cur.escan;
            await store.putBook(cur);
          }
          if (unsure(m)) await this.judge(m, doc);
          if (m.pageTone && m.inner != null) continue;
          const { tone, inner } = await samplePages(m.turned ? turnedDoc(doc) : doc, fromOf(m));
          // the library may have been reloaded meanwhile: write to the book as it is now
          const cur = this.metas.find((x) => x.id === m.id);
          if (!cur) continue;
          cur.inner ??= inner;
          const toned = !tone || cur.pageTone;
          if (!toned) {
            cur.pageTone = tone;
            cur.toneV = TONE_V;
          }
          await store.putBook(cur);
          const e = this.shelf.all.get(cur.id);
          if (e) e.meta.inner = cur.inner;
          if (toned) continue;
          if (e) {
            e.meta.pageTone = tone;
            if (e !== this.shelf.hiddenEntry) this.shelf.syncPaper(e);
          }
          this.invalidate();
        } catch (err) {
          console.warn('paper tone', m.title, err);
        } finally {
          if (doc) doc.destroy();
        }
      }
    } finally {
      this.toneBusy = false;
    }
  }

  /**
   * Page 1 is on the outside of this book: is that right (cover.js)? If it only got there by its colour, as it did before
   * COVER_V 2, it comes back inside and the book gets a cloth like any other; what you chose yourself stays. A page of print
   * is inside either way. `doc` is null for a very large file: its cover's picture and its paper's colour have to do.
   */
  async judge(meta, doc) {
    let canvas;
    if (doc) {
      const { width, height } = (await doc.getPage(1)).getViewport({ scale: 1 });
      canvas = await renderPageToCanvas(doc, 1, 1024, Math.round((1024 * height) / width));
    } else {
      const pic = await createImageBitmap(await store.getCover(meta.id));
      canvas = document.createElement('canvas');
      canvas.width = pic.width;
      canvas.height = pic.height;
      canvas.getContext('2d').drawImage(pic, 0, 0);
      pic.close();
    }
    const v = await judgeCover(canvas, doc, meta.pageTone);
    canvas.width = canvas.height = 1;
    const cut = v.text ? 1 : meta.cut ?? (doc ? await coverCut(doc) : undefined);
    const cur = this.metas.find((x) => x.id === meta.id); // (the library may have been reloaded meanwhile)
    const r = this.reader;
    if (!cur || !cur.look || cur.look.coverMode !== 'image') return;
    if (r.isOpen && r.meta.id === cur.id) {
      this.toneTried.delete(cur.id); // (its pages stay where they are while you read: again when it is shut)
      return;
    }
    const wrong = cur.coverV !== COVER_V && v.filled && !v.designed;
    if (cur.cut !== 1) cur.cut = cut;
    cur.coverV = COVER_V;
    if (wrong) {
      const was = chooseLook(cur.id, cur.title, { ...v, designed: true });
      const { cloth, ink, accent, coverMode } = chooseLook(cur.id, cur.title, v);
      // (a cloth of your own choice stays)
      this.setLook(cur, near(cur.look.cloth, was.cloth) ? { cloth, ink, accent, coverMode } : { coverMode });
    } else {
      await this.lay(cur);
      await store.putBook(cur);
    }
  }

  // ---------------------------------------------------------------- flags
  /**
   * A tap on a flag. The first only raises it and shows where it leads, so a stray tap never takes you away;
   * tapping it again (or its label) goes there, keeping your place to go back to.
   */
  flagTap(hit, where) {
    const pk = this.peek;
    if (pk && pk.where === where && pk.flag.key === hit.flag.key && pk.entry === hit.entry) {
      this.goToFlag();
      return;
    }
    this.clearPeek();
    this.peek = { ...hit, where };
    if (where === 'shelf') this.shelf.liftFlag(hit.entry, hit.flag.key);
    this.ui.showFlagTip(hit.flag, () => this.goToFlag());
    clearTimeout(this.peekT);
    this.peekT = setTimeout(() => this.clearPeek(), this.peekMs || 6000);
    this.invalidate();
  }

  clearPeek() {
    const pk = this.peek;
    if (!pk) return;
    this.peek = null;
    clearTimeout(this.peekT);
    if (pk.where === 'shelf') this.shelf.liftFlag(pk.entry, null);
    this.ui.hideFlagTip();
    this.invalidate();
  }

  goToFlag() {
    const pk = this.peek;
    if (!pk) return;
    this.clearPeek();
    if (pk.where === 'reader') this.reader.jumpTo(pk.flag.spread);
    else if (!this.reader.isOpen) {
      this.ui.closePanel();
      this.reader.open(pk.entry, { at: pk.flag.page });
    }
  }

  /** Keep a raised flag's label beside it (or drop the flag when it has gone from view). */
  placePeek() {
    const pk = this.peek;
    if (!pk) return;
    let box = null;
    if (pk.where === 'reader') box = this.reader.isOpen ? this.reader.flagBox(pk.flag.key) : null;
    else if (!this.reader.isOpen) {
      const it = this.shelf.flagBoxes(pk.entry).find((x) => x.flag.key === pk.flag.key);
      box = it ? it.box : null;
    }
    if (!box) this.clearPeek();
    else this.ui.placeFlagTip(box);
  }

  /** Stand the books on the shelf as the current grouping and order say. */
  arrange(selectId = null, { animate = false } = {}) {
    const L = arrangeLayout(this.metas, { group: this.group, order: this.sort, reverse: this.reverse, shelves: this.shelves, marks: this.marks });
    this.shelf.setLayout(L, selectId, { animate });
    this.titles.layout();
    this.sayTitles();
    this.bookcase.stale();
    this.ui.setSortLabel(this.arrangeLabel());
  }

  arrangeLabel() {
    const g = GROUPS.find((x) => x.key === this.group) || GROUPS[0];
    const o = ORDERS.find((x) => x.key === this.sort) || ORDERS[0];
    return `${g.title} · ${o.short}${this.reverse ? ' ↓' : ''}`;
  }

  /** Change how the books stand: { group, order, reverse }, and on which table. The books glide to their new places. */
  async setArrangement(patch) {
    if (patch.table) this.setTable(patch.table);
    if (patch.group) {
      this.group = patch.group;
      setPref('group', this.group);
    }
    if (patch.order) {
      if (patch.order === 'manual' && this.sort !== 'manual' && !this.metas.some((m) => m.order != null)) {
        // "My order" starts from the order the shelf shows now
        store.putBooks(seedManualOrder(sortBooks(this.metas, this.sort, this.reverse, this.marks))).catch((e) => console.warn('save order', e));
      }
      this.sort = patch.order;
      setPref('sort', this.sort);
    }
    if (patch.reverse != null) {
      this.reverse = !!patch.reverse;
      setPref('reverse', this.reverse ? '1' : '0');
    }
    this.ui.setSortLabel(this.arrangeLabel());
    if (patch.group || patch.order || patch.reverse != null) {
      if (this.reader.isOpen) {
        this.libraryDirty = true;
        return;
      }
      if (patch.order === 'marked') this.marks = await store.countMarks().catch(() => this.marks);
      const cur = this.currentMeta();
      this.arrange(cur && cur.id, { animate: true });
    }
    this.invalidate();
  }

  // ---------------------------------------------------------------- paper
  /** A book's paper, ready for the renderer: its own, or the library's (paper.js). */
  paperFor(meta) {
    return resolvePaper(papelDe(meta, this.libraryPaper), {
      scanTone: meta.pageTone || null,
      lived: this.livingWear ? this.livedWear(meta) : 0,
      type: fromType(meta),
      strong: this.strongThrough,
      margens: meta.margens,
    });
  }

  /**
   * Give a book its own paper (settings, see paper.fullSettings), or back to the library's (null). `final`:
   * the change is done (a slider let go): save it and stand the shelf again (a new weight is a new thickness).
   * While the slider moves, an open book shows it at once.
   */
  setBookPaper(meta, settings, { final = true } = {}) {
    if (settings) meta.paper = { ...settings };
    else delete meta.paper;
    if (this.reader.isOpen && this.reader.meta === meta) this.reader.applyPaper(!final);
    if (!final) return;
    store.putBook(meta).catch(() => {});
    this.repaper();
  }

  /** The library's paper (every book without its own). */
  setLibraryPaper(settings, { final = true } = {}) {
    this.libraryPaper = { ...settings };
    if (this.reader.isOpen && !this.reader.meta.paper) this.reader.applyPaper(!final);
    if (!final) return;
    saveLibraryPaper(this.libraryPaper);
    // (foi escolhido para todos: os que ainda estavam como chegaram passam a segui-lo)
    const novos = this.metas.filter((m) => m.estreia);
    for (const m of novos) delete m.estreia;
    if (novos.length) store.putBooks(novos).catch((e) => console.warn('papel', e));
    this.repaper();
  }

  setLivingWear(on) {
    this.livingWear = !!on;
    saveLivingWear(this.livingWear);
    if (this.reader.isOpen) this.reader.applyPaper();
    this.repaper();
  }

  setStrongThrough(on) {
    this.strongThrough = !!on;
    saveStrongThrough(this.strongThrough);
    if (this.reader.isOpen) this.reader.applyPaper();
    this.invalidate();
  }

  /**
   * Um livro digitalizado muda de jeito: { limpa } e/ou { dupla: true | false }; qualquer PDF, { avesso } (lido da direita). Aberto, continua aberto onde está; marcas,
   * marcadores e notas vão para as páginas novas.
   */
  async mudarEscan(id, { limpa, dupla, avesso }, achado = null) {
    const r = this.reader;
    const achar = () => (r.isOpen && r.meta.id === id ? r.meta : this.metas.find((m) => m.id === id));
    let meta = achar();
    // (virado como o Folio original vira, veio de uma cópia de lá: primeiro como o arquivo é, depois do nosso jeito)
    if (meta && meta.turned) {
      await this.turnBook(id);
      avesso ??= true;
      if (avesso === false && limpa === undefined && dupla === undefined) return;
      meta = achar();
    }
    const doc = await openPdf(await store.getFile(id));
    let preso = false;
    try {
      // (nunca examinado, ou a separação ainda não foi procurada)
      const visto = achado || (meta.escan && meta.escanV >= ESCAN_V ? meta.escan : null) || (await examinar(doc, renderPageToCanvas)) || { v: ESCAN_V, limpa: false, dupla: null };
      const podia = visto.dupla || visto.podia || null;
      const antes = (meta.escan && meta.escan.dupla) || null;
      const agora = (dupla === undefined ? antes : dupla) ? podia || { em: [[1, 0.5]], sos: [] } : null;
      const era = !!(meta.escan && meta.escan.avesso);
      const vira = avesso ?? era;
      const escan = { v: ESCAN_V, limpa: limpa ?? visto.limpa, dupla: agora, ...(podia && !agora && { podia }), ...(vira && { avesso: true }) };
      const outras = era !== vira || JSON.stringify(antes) !== JSON.stringify(agora);
      while (r.isOpen && r.meta.id === id && r.phase !== 'reading') await new Promise((ok) => setTimeout(ok, 120));
      meta = achar();
      if (r.isOpen && r.meta.id === id) {
        preso = true;
        this.voz.fechar();
        r.hold();
      }
      meta.escan = escan;
      meta.escanV = ESCAN_V;
      let marcas = null;
      if (outras) {
        const formas = [];
        for (let n = 1; n <= doc.numPages; n++) {
          const vp = (await doc.getPage(n)).getViewport({ scale: 1 });
          formas.push(vp.width / vp.height);
        }
        const d0 = bookDims(meta.pages, meta.aspect);
        const livro = comoLivro(doc, escan);
        const m = await readMeta(livro, meta.fileName);
        const d1 = bookDims(m.pages, m.aspect);
        const muda = mudarPaginas({ dupla: antes, avesso: era }, { dupla: agora, avesso: vira }, formas, d0.Wp / d0.Hp, d1.Wp / d1.Hp);
        marcas = muda.marcas(preso ? r.ink.marks : await store.getMarks(id));
        const de = fromOf(meta);
        const aqui = muda.pagina(era === vira ? pageOf(de, meta.pages, meta.spread || 0) : this.paginaDeLeitura(meta, era));
        const flagsDe = (meta.bookmarks || []).map((s) => [s, muda.pagina(pageOf(de, meta.pages, s))]);
        Object.assign(meta, { pages: m.pages, aspect: m.aspect, pageW: m.pageW, pageH: m.pageH, outline: (await readOutline(livro)).slice(0, 400) });
        for (const k of ['side', 'near', 'back', 'nums', 'own', 'from', 'inner', 'pageTone', 'handled', 'voz']) delete meta[k];
        if (vira) Object.assign(meta, { rtl: true, cut: 1, nums: { v: NUMS, labels: await livro.getPageLabels() } }); // (todas as páginas ficam dentro)
        else if (era) {
          delete meta.rtl;
          delete meta.cut;
        }
        const nomes = {};
        const formasDe = {};
        meta.spread = spreadOf(1, aqui);
        meta.bookmarks = [...new Set(flagsDe.map(([s, p]) => {
          const n = spreadOf(1, p);
          if ((meta.flagNames || {})[s]) nomes[n] = meta.flagNames[s];
          if ((meta.flagLooks || {})[s]) formasDe[n] = meta.flagLooks[s];
          return n;
        }))].sort((a, b) => a - b);
        meta.flagNames = nomes;
        meta.flagLooks = formasDe;
        for (const n of await notasDe(id)) await porNota({ ...n, page: muda.pagina(n.page), a: 0, b: 0 }); // (voltam às palavras pelo trecho)
        const mapa = await mapaDe(id);
        if (mapa) for (const l of [mapa.capitulos, mapa.episodios]) for (const x of l) x.pagina = muda.pagina(x.pagina);
        if (mapa) await mudarMapa({ ...mapa, paginas: m.pages });
        await store.resetBook(meta, await store.getFile(id), {}, marcas);
      } else {
        delete meta.pageTone;
        await pagestore.drop(id);
        await store.putBook(meta);
      }
      // a capa também: a primeira página pode ser outra, ou estar limpa
      const livro = comoLivro(doc, escan);
      const frente = vira ? livro.numPages : 1;
      const vp = (await livro.getPage(frente)).getViewport({ scale: 1 });
      const c = await renderPageToCanvas(livro, frente, 1024, Math.round((1024 * vp.height) / vp.width));
      await store.putCover(id, await canvasToBlob(c, 'image/jpeg', 0.86));
      c.width = c.height = 1;
    } finally {
      doc.destroy();
      if (preso) await r.reopen();
    }
    if (!preso) this.loadLibrary(id);
    this.backfillPaperTone();
  }

  /** A página em que se está, das duas abertas a que se lê primeiro (na estante, a do lugar guardado). */
  paginaDeLeitura(meta, avesso) {
    const { left, right } = pagesAt(fromOf(meta), meta.pages, meta.spread || 0);
    return (avesso ? right || left : left || right) || 1;
  }

  /**
   * A book made from a text is set in another way (textbook.js); lying open, it stays open at your place. step(0 … 1).
   */
  resetText(id, choice, step = null) {
    const go = () => this.resetNow(id, choice, step);
    const run = (this.resetting || Promise.resolve()).then(go, go); // (one after another)
    this.resetting = run;
    return run;
  }

  async resetNow(id, choice, step) {
    const r = this.reader;
    const find = () => this.metas.find((m) => m.id === id);
    const mine = () => r.isOpen && r.meta.id === id;
    const still = async () => {
      while (r.isOpen && r.phase !== 'reading') await new Promise((ok) => setTimeout(ok, 120));
    };
    let held = false;
    await still();
    this.setting = true;
    try {
      await resetBook(find(), choice, {
        step,
        ready: () => {
          if (mine() && r.phase === 'reading') {
            held = true;
            r.hold();
            return { meta: r.meta, marks: r.ink.marks };
          }
          return { meta: find(), marks: null };
        },
      });
    } finally {
      if (held) await r.reopen();
      this.setting = false;
    }
    if (held) return;
    await still();
    if (r.isOpen) this.libraryDirty = true;
    else {
      const cur = this.currentMeta();
      this.arrange(cur && cur.id);
      this.invalidate();
    }
  }

  /** Read a PDF from right to left, or no more. Lying open, it stays open where you are. */
  async turnBook(id) {
    const r = this.reader;
    const meta = () => (r.isOpen && r.meta.id === id ? r.meta : this.metas.find((m) => m.id === id));
    while (r.isOpen && r.phase !== 'reading') await new Promise((ok) => setTimeout(ok, 120));
    const open = r.isOpen && r.meta.id === id;
    if (open) r.hold();
    try {
      const m = meta();
      const marks = open ? r.ink.marks : await store.getMarks(id);
      await store.turnBook(m, turnAround(m, marks));
      const same = this.metas.find((x) => x.id === id);
      if (same && same !== m) Object.assign(same, m);
    } finally {
      if (open) await r.reopen();
    }
    if (!open) {
      const cur = this.currentMeta();
      this.arrange(cur && cur.id);
      this.invalidate();
    }
  }

  /** Papers changed: page blocks recoloured, and books whose paper got thicker or thinner rebuilt. */
  repaper() {
    if (this.reader.isOpen) {
      // the open book keeps its shape until it is closed
      this.libraryDirty = true;
      for (const e of this.shelf.all.values()) if (e !== this.shelf.hiddenEntry) this.shelf.syncPaper(e);
      return;
    }
    const cur = this.currentMeta();
    this.arrange(cur && cur.id);
    this.invalidate();
  }

  /** Wear from reading (0…1): grows with the pages turned by hand, ≈ 0.15 after reading a 600-page book once. */
  livedWear(meta) {
    return 1 - Math.exp(-(meta.turns || 0) / 1800);
  }

  /** Whether leaf k of a book has been turned by hand (books wear as you read them). */
  handled(meta, k) {
    const bits = this.handledBits(meta);
    return k >= 0 && (bits[k >> 3] & (1 << (k & 7))) !== 0;
  }

  handledBits(meta) {
    let c = this.handledCache.get(meta);
    if (!c || c.src !== meta.handled) {
      const n = Math.ceil(Math.ceil((meta.pages || 1) / 2) / 8);
      const bits = new Uint8Array(n);
      try {
        if (meta.handled) {
          const raw = atob(meta.handled);
          for (let i = 0; i < Math.min(n, raw.length); i++) bits[i] = raw.charCodeAt(i);
        }
      } catch {
        /* start afresh */
      }
      c = { src: meta.handled, bits };
      this.handledCache.set(meta, c);
    }
    return c.bits;
  }

  /** A leaf turned by hand: remember it and count the turn (saved a moment later). */
  noteTurn(meta, k) {
    const bits = this.handledBits(meta);
    if (k >> 3 < bits.length) bits[k >> 3] |= 1 << (k & 7);
    meta.handled = btoa(String.fromCharCode(...bits));
    this.handledCache.get(meta).src = meta.handled;
    meta.turns = (meta.turns || 0) + 1;
    clearTimeout(this.turnSaveT);
    this.turnSave = () => {
      this.turnSave = null;
      store.putBook(meta).catch(() => {});
    };
    this.turnSaveT = setTimeout(() => this.turnSave && this.turnSave(), 2000);
  }

  /** The app is being put away or closed: whatever was still waiting to be saved is saved at once. */
  saveNow() {
    clearTimeout(this.turnSaveT);
    if (this.turnSave) this.turnSave();
    this.reader.saveNow();
  }

  // ---------------------------------------------------------------- your shelves
  createShelf(name) {
    const s = { id: newShelfId(), name: (name || '').trim() || tr('New shelf') };
    this.shelves.push(s);
    saveShelves(this.shelves);
    this.relayout(null, true);
    return s;
  }

  renameShelf(id, name) {
    const s = this.shelves.find((x) => x.id === id);
    const n = (name || '').trim();
    if (!s || !n) return;
    s.name = n;
    saveShelves(this.shelves);
    const books = this.metas.filter((m) => m.shelf === id);
    for (const m of books) m.shelfName = n;
    store.putBooks(books).catch(() => {});
    this.relayout();
  }

  moveShelf(id, dir) {
    const i = this.shelves.findIndex((x) => x.id === id);
    const j = i + dir;
    if (i < 0 || j < 0 || j >= this.shelves.length) return;
    [this.shelves[i], this.shelves[j]] = [this.shelves[j], this.shelves[i]];
    saveShelves(this.shelves);
    this.relayout();
  }

  async deleteShelf(id) {
    const changed = this.metas.filter((m) => m.shelf === id);
    for (const m of changed) {
      m.shelf = null;
      m.shelfName = null;
      m.section = null;
    }
    await store.putBooks(changed);
    this.shelves = this.shelves.filter((x) => x.id !== id);
    saveShelves(this.shelves);
    this.relayout();
  }

  /** Several books onto one shelf at once (null: on none). */
  async shelve(metas, shelfId) {
    const s = this.shelves.find((x) => x.id === shelfId);
    for (const m of metas) {
      m.shelf = s ? s.id : null; // (its folders stay with it: it may come back)
      m.shelfName = s ? s.name : null;
    }
    await store.putBooks(metas);
    this.relayout(metas[0].id);
  }

  /** Put a book on one of your shelves (null: on none). One shelf per book. */
  async setBookShelf(meta, shelfId, section = null) {
    const s = this.shelves.find((x) => x.id === shelfId);
    if (section != null) meta.section = tidy(section); // (else its folders stay with it: it may come back)
    meta.shelf = s ? s.id : null;
    meta.shelfName = s ? s.name : null;
    await store.putBook(meta);
    this.relayout(meta.id);
  }

  /** A book's section on its shelf ('' or null: none), "Franks / Campaign". */
  async setBookSection(meta, name) {
    const v = tidy(name);
    if ((meta.section || null) === v) return;
    meta.section = v;
    await store.putBook(meta);
    this.relayout(meta.id);
  }

  /** A folder of a shelf gets another name, with all that is in it; none: what is in it goes up into the one it lies in. */
  async renameFolder(shelfId, path, name) {
    const { changes, into } = rename(this.metas, shelfId, path, name);
    if (!changes.length) return;
    const was = changes.map(([m]) => [m, m.section]);
    const put = async (all) => {
      for (const [m, v] of all) m.section = v;
      await store.putBooks(all.map(([m]) => m));
      this.relayout();
    };
    await put(changes);
    // (two that become one, or one that is gone, could not be told apart again)
    if (into || !partsOf(name).length) this.ui.undoable(`${ICON.shelf}<b>${changes.length}</b>`, tr('One folder now: {0}', changes.length), () => put(was));
  }

  /** Re-stand the books after a change, keeping the face-out book (or `selectId`). */
  relayout(selectId = null, toNewShelf = false) {
    if (this.reader.isOpen) {
      this.libraryDirty = true;
      return;
    }
    const cur = this.currentMeta();
    this.arrange(selectId || (cur && cur.id), { animate: true });
    if (toNewShelf && this.group === 'shelves') this.shelf.goToRow(this.shelves.length - 1);
    this.invalidate();
  }

  onRowChange() {
    this.sayTitles();
    this.sayPlace();
  }
  /** The line of titles over the table. (Over the bookcase it names the folders: bookcase.js.) */
  sayTitles() {
    if (!this.bookcase.on) this.titles.set(this.shelf.entries.map((e) => e.meta));
  }
  /** Over the shelf: which it is, and the folders the book in front stands in. */
  sayPlace(entry = this.shelf.entries[this.shelf.selected]) {
    if (this.bookcase.open) return this.ui.setShelfName(this.bookcase.way);
    const { row, mode } = this.shelf;
    this.ui.setShelfName && this.ui.setShelfName(mode === 'case' ? [row.label, ...partsOf(entry && row.shelfId && entry.meta.section).map(bare)] : null);
  }
  /** To a folder of a shelf: its first book comes to the front. */
  goToFolder(shelfId, path) {
    if (this.reader.isOpen) return;
    if (this.group !== 'shelves') {
      this.group = 'shelves';
      setPref('group', this.group);
      this.ui.setSortLabel(this.arrangeLabel());
      this.arrange(null);
    }
    const row = this.shelf.rows.find((r) => r.shelfId === shelfId);
    const e = row && row.entries.find((x) => within(partsOf(x.meta.section), path));
    if (e) this.selectBook(e.meta.id);
  }

  sortedMetas() {
    return sortBooks(this.metas, this.sort, this.reverse, this.marks);
  }

  currentMeta() {
    if (this.reader.isOpen) return this.reader.meta;
    const e = this.shelf.entries[this.shelf.front];
    return e ? e.meta : null;
  }

  onSelect(entry) {
    if (this.peek && this.peek.where === 'shelf' && this.peek.entry !== entry) this.clearPeek();
    this.sayPlace(entry);
    // its paper's maps, ready by the time it opens: once you've rested on it a moment (not for every book scrolled
    // past, nor at launch)
    clearTimeout(this.paperPrepT);
    this.paperPrepT = setTimeout(() => {
      const paper = this.paperFor(entry.meta);
      this.shared.paper.prepare(paper.type);
      this.reader.warmPaper(paper);
    }, 2500);
    if (this.theme === 'color') this.setTheme(entry.look);
  }

  /** The theme's colours, or a book's ('color'). */
  setTheme(look, now = false) {
    // (dark pages want a dark room: while you read, the wall and the bars are black too, unless you choose another then)
    const reading = this.reader && this.atTable;
    const theme = reading && this.lighting.dark && !this.ownWall ? 'dark' : this.theme;
    this.ui.setTheme(theme);
    this.palette.set(theme, look, now);
    this.invalidate();
  }

  /** The wall: plaster ('light'), black ('dark'), or the colour of the book you are at ('color'). */
  setWall(theme) {
    this.theme = theme;
    this.ownWall = this.reader.isOpen;
    setPref('theme', theme);
    this.reTheme();
    this.setTable();
  }

  /** The table they stand on (table.js); its paint goes with the wall, and the bookcase is made of the same wood. */
  setTable(style = this.table.style) {
    if (style !== this.table.style) setPref('plank', style);
    this.table.set(style, this.theme === 'dark');
    this.bookcase.stale();
  }

  /** A book has been opened or shut, or its pages turned dark or light. */
  reTheme() {
    const e = this.shelf.entries[this.shelf.selected];
    this.setTheme(this.reader.isOpen ? this.reader.entry.look : e && e.look);
  }

  selectBook(id) {
    if (this.reader.isOpen) return;
    if (this.bookcase.on) this.bookcase.toTable(id);
    else this.shelf.selectById(id);
  }

  openSelected() {
    if (this.reader.isOpen || !this.shelf.entries.length || this.bookcase.on) return;
    const i = this.shelf.front;
    const e = this.shelf.entries[i];
    if (!e) return;
    this.ui.closePanel();
    if (Math.abs(this.shelf.p - i) > 0.02 || Math.abs(e.yaw) > 0.05) {
      // let the book finish turning face-out first
      this.pending = { id: e.meta.id };
      this.shelf.select(i);
      return;
    }
    this.reader.open(e);
  }

  /** busca: { q, n, a }, what was looked for in all the books and the find to go to (words.js). */
  openBookById(id, page, busca = null) {
    const meta = this.metas.find((m) => m.id === id);
    if (!meta) return;
    if (this.reader.isOpen) {
      if (this.reader.meta.id === id) {
        if (busca) {
          this.reader.busca = busca;
          this.reader.lookFor(busca.q);
          this.ui.syncFinder();
        }
        if (page) this.reader.goToPage(page);
        return;
      }
      this.pending = { id, page, busca };
      this.lexicon.drop();
      this.reader.close();
      return;
    }
    // opened at a page: where you were reading is kept to go back to
    this.pending = { id, at: page || null, busca };
    this.selectBook(id);
  }

  async onReaderClosed(entry) {
    if (this.magnifier.enabled) this.toggleMagnifier();
    if (this.theme === 'color') this.setTheme(this.shelf.entries[this.shelf.selected]?.look);
    if (await this.lay(entry.meta)) await store.putBook(entry.meta).catch(() => {});
    if (this.pending && this.pending.removeMany) {
      const metas = this.pending.removeMany;
      this.pending = null;
      this.removeBooks(metas);
      return;
    }
    if (this.libraryDirty) {
      // books were added or the order changed while reading
      this.libraryDirty = false;
      await this.loadLibrary(entry && entry.meta.id);
    }
    this.sync.soon(1000);
    if (this.pending && this.pending.id) {
      const { id, page, busca } = this.pending;
      this.pending = null;
      this.openBookById(id, page, busca);
    }
  }

  async updateMeta(meta, { retexture = false } = {}) {
    await store.putBook(meta);
    if (retexture) {
      this.shelf.refreshEntry(meta);
      this.sayTitles();
      this.bookcase.stale();
      if (this.reader.isOpen && this.reader.meta.id === meta.id) this.reader.applyPaper(); // (its boards and endpapers, as it lies open)
    }
    this.invalidate();
  }

  setLook(meta, patch) {
    // (the colour it came in stays on offer)
    if (patch.cloth && patch.cloth !== meta.look.cloth && !meta.look.first) patch = { ...patch, first: meta.look.cloth };
    const look = { ...meta.look, ...patch };
    if (patch.cloth) {
      const dark = luminance(look.cloth) < 0.3;
      look.ink = dark ? '#efebe2' : '#1f1d1a';
      if (dark && luminance(look.accent) < 0.3) look.accent = '#d9ab5f';
      if (!dark && luminance(look.accent) > 0.4) look.accent = '#1d1b19';
    }
    meta.look = look;
    const e = this.shelf.all.get(meta.id);
    if (e) e.look = look;
    if (patch.coverMode) {
      if (meta.coverV !== COVER_V && meta.cut !== 1) delete meta.cut; // (a page of print, perhaps: to be looked at)
      meta.coverV = COVER_V;
      this.recover(meta);
    }
    this.updateMeta(meta, { retexture: true });
    if (this.theme === 'color') this.setTheme(look);
  }

  /** A picture of yours on the front board; the binding takes its colour, as it does from a printed cover. */
  async setOwnCover(meta, file) {
    const url = URL.createObjectURL(file);
    let c;
    try {
      const im = new Image();
      im.src = url;
      await im.decode();
      const k = Math.min(1, 1800 / Math.max(im.naturalWidth || 1200, im.naturalHeight || 1800));
      c = document.createElement('canvas');
      c.width = Math.max(1, Math.round((im.naturalWidth || 1200) * k));
      c.height = Math.max(1, Math.round((im.naturalHeight || 1800) * k));
      const x = c.getContext('2d', { willReadFrequently: true });
      x.imageSmoothingQuality = 'high';
      x.fillStyle = '#fff';
      x.fillRect(0, 0, c.width, c.height);
      x.drawImage(im, 0, 0, c.width, c.height);
    } finally {
      URL.revokeObjectURL(url);
    }
    // (as it will be seen: cut to the board)
    const e = this.shelf.all.get(meta.id);
    const { cloth, ink, accent } = chooseLook(meta.id, meta.title, { ...analyseCover(coverPicture(c, e ? e.d.Wc / e.d.Hc : meta.aspect)), designed: true });
    const jpg = await canvasToBlob(c, 'image/jpeg', 0.9);
    meta.ownV = newId();
    await store.putOwnCover(meta.id, jpg, meta.ownV);
    c.width = c.height = 1;
    this.setLook(meta, { coverMode: 'own', cloth, ink, accent });
  }


  /** Its cover went outside or came back in. */
  async recover(meta) {
    if (await this.lay(meta)) await store.putBook(meta).catch(() => {});
    if (this.toneTried) this.toneTried.delete(meta.id);
    this.backfillPaperTone(); // (what isn't known about it yet)
  }

  /** Bind every book in cloth or leather, and new books too. */
  async setMaterialAll(kind) {
    const was = defaultBinding();
    const before = new Map(this.metas.map((m) => [m.id, m.look.material]).filter(([, k]) => (k || 'cloth') !== kind));
    setDefaultBinding(kind);
    if (!before.size) return;
    const bind = async (kindOf) => {
      const metas = this.metas.filter((m) => before.has(m.id));
      for (const meta of metas) {
        meta.look = { ...meta.look, material: kindOf(meta) };
        const e = this.shelf.all.get(meta.id);
        if (!e) continue;
        e.meta = meta;
        e.look = meta.look;
        if (e.mats && meta.look.spineStyle === 'sans') this.shelf.refreshEntry(meta); // (raised bands come or go)
        else if (e.mats) restyleBookMaterials(e.mats, meta.look);
      }
      this.invalidate();
      await store.putBooks(metas);
    };
    await bind(() => kind);
    this.ui.undoable(`${ICON.book}<b>${before.size}</b>`, tr('Bound anew: {0}', before.size), () => {
      setDefaultBinding(was);
      if (this.ui.panelMode === 'details') this.ui.closePanel();
      return bind((m) => before.get(m.id));
    });
  }

  async removeBook(meta) {
    return this.removeBooks([meta]); // (so that it can be taken back)
  }

  /**
   * Tira vários livros de uma vez. Saem da estante já; de verdade só daqui a uns segundos, enquanto o aviso ainda oferece
   * desfazer. O que está de saída fica anotado, para que fechar a página no meio não os traga de volta.
   */
  async removeBooks(metas) {
    if (!metas.length) return;
    const ids = new Set(metas.map((m) => m.id));
    if (this.reader.isOpen && ids.has(this.reader.meta.id)) {
      this.pending = { removeMany: metas };
      this.lexicon.drop();
      this.reader.close();
      return;
    }
    // (a estante fica no vizinho que sobra)
    const fila = this.shelf.entries.map((e) => e.meta.id);
    const i = this.shelf.selected;
    const perto = [...fila.slice(i), ...fila.slice(0, i).reverse()].find((id) => !ids.has(id));
    for (const m of metas) this.saindo.set(m.id, m);
    anotarSaida([...this.saindo.keys()]);
    clearTimeout(this.saidaT);
    this.saidaT = setTimeout(() => this.despedir(), DESPEDIDA);
    await this.loadLibrary(perto || null);
    const n = this.saindo.size;
    const msg = n === 1 ? tr('Removed: {0}', [...this.saindo.values()][0].title) : tr('{0} books removed', n);
    if (await this.ui.offer(msg, [tr('Undo')], DESPEDIDA - 300)) {
      clearTimeout(this.saidaT);
      const volta = metas[0].id;
      this.saindo.clear();
      anotarSaida([]);
      await this.loadLibrary(volta);
    }
  }

  /** Os que estavam de saída vão-se de vez. */
  async despedir() {
    clearTimeout(this.saidaT);
    const ids = [...this.saindo.keys()];
    if (!ids.length) return;
    if (this.ui.taken) this.ui.hideToast();
    this.sync.removed((await store.listBooks()).filter((m) => this.saindo.has(m.id)));
    for (const id of ids) await store.deleteBook(id).catch((e) => console.warn('remover', e));
    for (const id of ids) this.saindo.delete(id);
    anotarSaida([...this.saindo.keys()]);
  }

  /** Os livros guardados, menos os que estão de saída. */
  async guardados() {
    const l = await store.listBooks();
    return this.saindo.size ? l.filter((m) => !this.saindo.has(m.id)) : l;
  }

  async exportBook(meta) {
    try {
      this.ui.toast(tr('Exporting…'), 6000);
      const { blob, name, count, fotos } = await exportAnnotated(meta);
      if (await this.giveFile(new File([blob], name, { type: 'application/pdf' }), meta.title)) this.ui.toast(fotos ? tr('Exported. The PDF is protected, so its pages went as pictures.') : count ? tr(count === 1 ? 'Exported with {0} mark' : 'Exported with {0} marks', count) : tr('Exported'));
    } catch (err) {
      console.error(err);
      this.ui.toast((tr('Export failed:') + ' ') + (err.message || err));
    }
  }

  /** Hand a file over: on a tablet to its share sheet, else as a download. False: it was turned down. */
  async giveFile(file, title, tapped = false) {
    if (isApp()) return handOver(this, file, title);
    if (navigator.canShare && this.isTouch && navigator.canShare({ files: [file] })) {
      try {
        await navigator.share({ files: [file], title });
        return true;
      } catch (err) {
        if (err.name === 'AbortError') return false;
        // (it took longer to make than a tap counts for: one more)
        if (err.name === 'NotAllowedError' && !tapped) return (await this.ui.offer(file.name)) ? this.giveFile(file, title, true) : false;
      }
    }
    const url = URL.createObjectURL(file);
    const a = document.createElement('a');
    a.href = url;
    a.download = file.name;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 120000);
    return true;
  }

  /** Everything in one file (backup.js). */
  async backUp() {
    if (this.backing) return;
    this.backing = true;
    try {
      this.saveNow();
      const missing = [];
      const file = await makeBackup(this.metas, (i, n, title) => this.ui.toast(title || tr('Backup'), 60000, (i + 0.5) / n), missing);
      const n = this.metas.length - missing.length;
      this.ui.hideToast();
      if (await this.giveFile(file, 'Folio')) this.ui.toast([tr(n === 1 ? '{0} book saved' : '{0} books saved', n), ...lacking(missing)].join(', '), missing.length ? 9000 : 3000);
    } catch (err) {
      console.error('backup', err);
      this.ui.toast((tr('The backup failed:') + ' ') + (err.message || err), 7000);
    } finally {
      this.backing = false;
    }
  }

  /** … and brought back: what is missing here is added, nothing is taken away. */
  bringBack(file) {
    return this.queueImport(1, async () => {
      const back = await openBackup(file);
      if (!back) return this.ui.toast(tr('That is not a Folio backup'), 5000);
      this.saveNow();
      const res = await restoreBackup(back, this.metas, (i, n, title) => this.ui.toast(title, 60000, (i + 0.5) / n));
      if (res.settings) {
        location.reload(); // (the settings came along: they count from the start)
        return;
      }
      this.shelves = loadShelves();
      const parts = [tr(res.added.length === 1 ? '{0} added|one' : '{0} added', res.added.length)];
      if (res.joined) parts.push(tr('{0} already here', res.joined));
      parts.push(...lacking(res.lost));
      this.ui.toast(parts.join(', '), res.lost.length ? 9000 : 3000);
      if (this.reader.isOpen) {
        this.metas = await this.guardados().then((all) => all.map((m) => this.metas.find((x) => x.id === m.id) || m)); // (the open book stays the same object)
        this.libraryDirty = true;
        if (res.marked.includes(this.reader.meta.id)) await this.reader.reloadMarks();
        this.reader.syncFlags();
      } else await this.loadLibrary(res.added.length ? res.added[res.added.length - 1].id : null);
    });
  }

  pickFiles() {
    const input = document.getElementById('file-input');
    input.value = '';
    input.click();
  }

  pickFolder() {
    if (isApp()) return void pickTree(this).catch((err) => this.ui.toast('Import failed: ' + (err.message || err), 6000));
    const input = document.getElementById('folder-input');
    input.value = '';
    input.click();
  }

  /**
   * Add a whole folder as one of your shelves; its subfolders become sections on it. Several folders (dropped
   * together) give several shelves. A shelf of the same name gets the new books; books already in the library
   * that stand on no shelf join it. The bookcase shows the shelf while it fills.
   */
  addFolder(files, pathOf) {
    return this.queueImport(files.length, () => this.takeFolder(files, pathOf));
  }

  async takeFolder(files, pathOf) {
    const list = folderFiles(files, pathOf);
    if (!list.length) {
      this.ui.toast(tr('No books in that folder'), 2600);
      return;
    }
    // (a shelf's name was cut off once: it has all of it again)
    for (const top of new Set(list.filter((x) => x.parts.length > 1).map((x) => x.parts[0])))
      if (top.length > 40) for (const x of this.shelves) if (x.name === top.slice(0, 40).trim()) this.renameShelf(x.id, top);
    let groups = destine(list, this.metas, this.shelves);
    // without folder paths (an older iPad) the files still make one new shelf; loose files dropped beside
    // folders are added the ordinary way
    const loose = groups.find((g) => !g.name);
    if (loose && groups.length === 1) loose.name = tr('New shelf');
    else if (loose) groups = groups.filter((g) => g !== loose);
    const total = groups.reduce((n, g) => n + g.files.length, 0);
    const reading = this.reader.isOpen;
    let done = 0;
    let lastId = null;
    const report = { added: 0, moved: 0, skipped: 0, failed: [], shelves: [], twins: [], first: null };
    try {
      if (this.group !== 'shelves') {
        this.group = 'shelves';
        setPref('group', this.group);
        this.ui.setSortLabel(this.arrangeLabel());
      }
      for (const g of groups) {
        const name = g.name.trim() || tr('New shelf');
        let s = this.shelves.find((x) => x.name.toLowerCase() === name.toLowerCase());
        const made = !s;
        if (made) {
          s = { id: newShelfId(), name };
          this.shelves.push(s);
          saveShelves(this.shelves);
        }
        report.shelves.push(s);
        // show the shelf straight away, and let it fill
        if (!reading) {
          this.arrange(null, { animate: true });
          const ri = this.shelf.rows.findIndex((r) => r.shelfId === s.id);
          if (ri >= 0) this.shelf.goToRow(ri);
        }
        const order = this.sort === 'manual' ? Math.max(0, ...this.metas.map((m) => m.order || 0)) + 1024 : null;
        const res = await importFiles(
          g.files,
          this.metas,
          (i, n, fname) => this.ui.toast(fname, 60000, (done + i + 0.5) / total),
          {
            shelf: s.id,
            shelfName: s.name,
            order,
            sectionFor: (f) => g.sectionOf.get(f),
            onAdded: (m) => {
              this.metas.push(m);
              lastId = m.id;
              this.importTick(m.id);
            },
          },
        );
        done += g.files.length;
        const moved = [];
        const changed = [];
        for (const { meta, file } of res.known) {
          const its = g.sectionOf.get(file) || null;
          if (!meta.shelf) {
            meta.shelf = s.id;
            meta.shelfName = s.name;
            meta.section = its;
            moved.push(meta);
          } else if (meta.section && its && its.length > 60 && meta.section.length > 56 && meta.section.length <= 60 && its.startsWith(meta.section)) {
            meta.section = its; // (cut off once, when it was typed)
            changed.push(meta);
          }
        }
        // the same file in two folders: it is one book, and stands where it was put with more care, not in the first box it was found in
        for (const { meta, file, at } of res.twins) {
          const its = g.sectionOf.get(file) || null;
          if (partsOf(its).length > partsOf(meta.section).length) changed.push(Object.assign(meta, at, { section: its, fileName: file.name }));
          report.twins.push(meta);
        }
        if (moved.length + changed.length) await store.putBooks([...new Set([...moved, ...changed])]);
        if (made && !this.metas.some((m) => m.shelf === s.id)) {
          // (all of it was here already, somewhere else: no empty shelf for that)
          this.shelves = this.shelves.filter((x) => x !== s);
          saveShelves(this.shelves);
          report.shelves.pop();
        }
        report.first ||= res.known.length ? res.known[0].meta : null;
        report.added += res.added.length;
        report.moved += moved.length;
        report.skipped += res.skipped.length - moved.length - res.twins.length;
        report.failed.push(...res.failed);
      }
      // the summary
      const said = [];
      const shelfNames = report.shelves.map((x) => `“${x.name}”`).join(', ');
      if (report.added || report.moved) {
        const n = report.added + report.moved;
        const secs = new Set(this.metas.filter((m) => report.shelves.some((x) => x.id === m.shelf) && m.section).map((m) => m.shelf + '|' + m.section)).size;
        said.push(tr(n === 1 ? '{0} added to {1}|one' : '{0} added to {1}', n, shelfNames) + (secs && !report.twins.length ? tr(secs === 1 ? ' in {0} folder' : ' in {0} folders', secs) : ''));
      } else said.push(shelfNames ? tr('Nothing new for {0}', shelfNames) : tr('Nothing new'));
      const t = [...new Set(report.twins)];
      if (t.length) said.push(tr('twice there: {0}', t.slice(0, 3).map((m) => m.title).join(', ')) + (t.length > 3 ? tr(' and {0} more', t.length - 3) : ''));
      this.importDone({ skipped: report.skipped, failed: report.failed, said }, t.length ? 9000 : 4200);
      clearTimeout(this.importT);
      this.importT = 0;
      if (reading) this.libraryDirty = true;
      else {
        await this.loadLibrary(lastId || (report.first && report.first.id) || (this.currentMeta() && this.currentMeta().id));
        const last = report.shelves[report.shelves.length - 1];
        const ri = last ? this.shelf.rows.findIndex((r) => r.shelfId === last.id) : -1;
        if (ri >= 0 && ri !== this.shelf.r) this.shelf.goToRow(ri);
      }
    } finally {
      clearTimeout(this.importT);
      this.importT = 0;
    }
    if (loose && loose.name === '') this.addFiles(loose.files); // (next in the queue)
  }

  /** While a folder comes in: stand the new books on the shelf every couple of seconds. */
  importTick(id) {
    if (this.reader.isOpen || this.importT) return;
    this.importT = setTimeout(() => {
      this.importT = 0;
      if (this.reader.isOpen || this.shelf.lift) return;
      const cur = this.currentMeta();
      const r = this.shelf.r;
      this.arrange(this.shelf.entries.length ? cur && cur.id : id, { animate: true });
      if (this.shelf.r !== r && r < this.shelf.rows.length) this.shelf.goToRow(r);
      this.ui.setCount(this.metas.length);
    }, 1800);
  }

  /** What a finished import has to say; while more waits, it is kept for the end. `said`: about a folder's shelves. */
  importDone({ added = 0, skipped = 0, failed = [], said = [] }, ms) {
    const t = (this.imported ||= { added: 0, skipped: 0, failed: [], said: [] });
    t.added += added;
    t.skipped += skipped;
    t.failed.push(...failed);
    t.said.push(...said);
    if (this.importing > 1) return;
    this.imported = null;
    const parts = t.said;
    if (t.added) parts.push(tr(t.added === 1 ? '{0} added|one' : '{0} added', t.added));
    if (t.skipped) parts.push(tr('{0} already here', t.skipped));
    const n = t.failed.length;
    const short = (f) => (f.length > 30 ? `${f.slice(0, 27)}…` : f);
    if (n) parts.push(tr('can’t read {0}{1}', t.failed.slice(0, 8).map(short).join(', '), n > 8 ? (' ' + tr('and {0} more', n - 8)) : ''));
    const msg = parts.join(', ') || tr('Nothing new');
    this.ui.toast(msg[0].toUpperCase() + msg.slice(1), n ? 9000 : ms);
  }

  /**
   * One lot of books comes in at a time. What is chosen meanwhile waits its turn, and says so. `importing`: how many lots
   * are still to be done.
   */
  queueImport(count, job) {
    if (this.importing) this.ui.toast(tr('{0} more to come', count), 1600);
    this.importing = (this.importing || 0) + 1;
    this.imports = (this.imports || Promise.resolve()).then(() => this.despedir()).then(job).catch((err) => { // (o que estava de saída sai antes: pode ser o mesmo livro a voltar)
      console.error('import', err);
      this.ui.toast((tr('Import failed:') + ' ') + (err.message || err), 6000);
      // (what did come in before it stopped)
      if (this.reader.isOpen) this.libraryDirty = true;
      else return this.loadLibrary();
    }).finally(() => this.importing--);
    return this.imports;
  }

  addFiles(files) {
    const back = files.filter((f) => /\.zip$/i.test(f.name));
    for (const f of back) this.bringBack(f);
    files = files.filter((f) => !back.includes(f));
    if (!files.length) return this.imports;
    // in the bookcase, new books go onto the shelf you are looking at (now, not when their turn comes)
    const shelfId = this.shelf.mode === 'case' ? this.shelf.row.shelfId : null;
    return this.queueImport(files.length, () => this.takeFiles(files, shelfId));
  }

  async takeFiles(files, shelfId, about = null) {
    const s = this.shelves.find((x) => x.id === shelfId);
    const res = await importFiles(
      files,
      this.metas,
      (i, n, name) => (about ? about.step((i + 0.5) / n) : this.ui.toast(name, 60000, (i + 0.5) / n)),
      { about, shelf: s ? s.id : null, shelfName: s ? s.name : null, order: this.sort === 'manual' ? Math.max(0, ...this.metas.map((m) => m.order || 0)) + 1024 : null },
    );
    this.importDone({ added: res.added.length, skipped: res.skipped.length, failed: res.failed }, 2200);
    if (res.added.length && !this.reader.isOpen) {
      this.metas = await this.guardados();
      await this.loadLibrary(res.added[res.added.length - 1].id);
    } else if (res.added.length) {
      this.metas = await this.guardados();
      this.libraryDirty = true;
    }
    return res;
  }

  toggleMagnifier() {
    this.magnifier.enabled = !this.magnifier.enabled;
    if (this.magnifier.enabled) this.magnifier.point(this.width / 2, this.height / 2, true);
    this.ui.setMagnifier(this.magnifier.enabled);
    this.reader.onZoomSettled(); // (finer pages for it to look at)
    this.invalidate();
  }

  // ================================================================= input
  /** (MainActivity asks this on the system's Back) */
  back() {
    return back(this);
  }

  bindInput() {
    const c = this.canvas;
    window.addEventListener('resize', () => this.resize());
    // moved to another screen: the same size, but other pixels
    const watch = () =>
      matchMedia(`(resolution: ${window.devicePixelRatio}dppx)`).addEventListener('change', () => (this.resize(), watch()), { once: true });
    watch();
    document.addEventListener('gesturestart', (e) => e.preventDefault());
    document.addEventListener('dblclick', (e) => e.preventDefault(), { passive: false });
    c.addEventListener('contextmenu', (e) => e.preventDefault());
    const input = document.getElementById('file-input');
    input.addEventListener('change', () => {
      const files = [...(input.files || [])];
      input.value = ''; // (so that the same file can be chosen again)
      if (files.length) this.addFiles(files);
    });
    const back = document.getElementById('backup-input');
    back.addEventListener('change', () => {
      const [file] = back.files || [];
      back.value = '';
      if (file) this.bringBack(file);
    });
    const folder = document.getElementById('folder-input');
    folder.addEventListener('change', () => {
      const files = [...(folder.files || [])];
      folder.value = '';
      if (files.length) this.addFolder(files);
    });

    c.addEventListener('pointerdown', (e) => this.onPointerDown(e));
    window.addEventListener('pointermove', (e) => this.onPointerMove(e));
    window.addEventListener('pointerup', (e) => this.onPointerUp(e));
    window.addEventListener('pointercancel', (e) => this.onPointerUp(e));
    c.addEventListener('wheel', (e) => this.onWheel(e), { passive: false });
    // is it the keyboard that goes from button to button?
    window.addEventListener('keydown', (e) => e.key === 'Tab' && (this.tabbing = true), true);
    window.addEventListener('pointerdown', () => (this.tabbing = this.woke = false), true);
    window.addEventListener(
      'click',
      (e) => {
        if (!this.woke) return;
        this.woke = false;
        e.preventDefault();
        e.stopPropagation();
      },
      true,
    );
    window.addEventListener('keydown', (e) => this.onKey(e));
    // is Ctrl (⌘) really held? a pinch on a touchpad only says so (see wheelZoom)
    for (const type of ['keydown', 'keyup']) window.addEventListener(type, (e) => (this.ctrlDown = e.ctrlKey || e.metaKey), true);
    window.addEventListener('blur', () => (this.ctrlDown = false));
    window.addEventListener('pagehide', () => this.saveNow());
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) this.saveNow();
      else {
        this.lastT = performance.now() / 1000;
        this.invalidate();
        buscar(this.reader.isOpen ? this.reader.meta.id : null);
      }
    });

    // drag & drop
    let dragDepth = 0;
    const drop = document.getElementById('drop');
    window.addEventListener('dragenter', (e) => {
      if (![...(e.dataTransfer?.types || [])].includes('Files')) return;
      dragDepth++;
      drop.hidden = false;
    });
    window.addEventListener('dragleave', () => {
      dragDepth = Math.max(0, dragDepth - 1);
      if (!dragDepth) drop.hidden = true;
    });
    window.addEventListener('dragover', (e) => e.preventDefault());
    window.addEventListener('drop', (e) => {
      e.preventDefault();
      dragDepth = 0;
      drop.hidden = true;
      const files = [...(e.dataTransfer?.files || [])];
      const items = e.dataTransfer?.items;
      // a dropped folder becomes a shelf (the entries must be taken while the event lasts)
      const walk = items && items.length && items[0].webkitGetAsEntry ? filesFromDrop(items) : null;
      if (walk)
        walk
          .then(({ pairs, hasFolder }) => {
            if (!hasFolder) return files.length && this.addFiles(files);
            const paths = new Map(pairs);
            return this.addFolder(
              pairs.map((p) => p[0]),
              (f) => paths.get(f),
            );
          })
          .catch(() => files.length && this.addFiles(files));
      else if (files.length) this.addFiles(files);
    });
  }

  ndc(x, y) {
    return new THREE.Vector2((x / this.width) * 2 - 1, -(y / this.height) * 2 + 1);
  }

  onPointerDown(e) {
    if (this.lexicon.alone && this.ui.chromeHidden && e.clientY < 70) {
      this.woke = true;
      return this.ui.pokeChrome(); // (as over your own book, below)
    }
    if (this.lexicon.on) return this.besideDown(e);
    if (this.ui.dic && this.ui.dicPointerDown(e)) return;
    if (this.ui.cartelaAberta && this.ui.cartelaPointerDown(e)) return;
    if (this.reader.isOpen && this.ui.chromeHidden && (e.clientY < 70 || e.clientY > this.height - 90) && !this.reader.hitBook(e.clientX, e.clientY) && !this.reader.pickFlag(e.clientX, e.clientY)) {
      if (e.pointerType !== 'mouse') {
        this.ui.pokeChrome(); // a touch at the top or bottom edge brings the bars back (but a page's corner is there to be taken hold of)
        this.woke = true; // (it only shows them: the button that is there now isn't meant by it)
        return;
      }
    }
    try {
      this.canvas.setPointerCapture?.(e.pointerId);
    } catch {
      /* a pointer the browser no longer tracks: carry on without capture */
    }
    const wrote = this.reader.texting.done(); // (a tap beside what you are typing puts it on the page, and does nothing else)
    if (document.activeElement && document.activeElement !== document.body) document.activeElement.blur();
    const beside = this.ui.panelMode && e.pointerType !== 'mouse'; // (a tap beside a panel closes it, and turns nothing)
    if (beside) this.ui.closePanel();
    // a touch beside a popover closes it, and does nothing else (but a pen that comes down writes at once, if it's more than a tap)
    const shut = this.ui.closePopovers();
    if (shut && !(this.reader.isOpen && this.reader.tool && e.pointerType === 'pen')) return;
    this.reader.tapOnly = shut;
    if (this.lens) {
      // two fingers move and zoom the page, glass or not
      const l = this.lens;
      this.lens = null;
      this.reader.pointerDown({ pointerId: l.id, pointerType: 'touch', clientX: l.x, clientY: l.y, timeStamp: e.timeStamp });
    } else if (this.magnifier.enabled && this.reader.isOpen && e.pointerType === 'touch' && !this.reader.tool && !this.reader.pointers.size) {
      // take hold of it where the finger is; anywhere else, it comes to the finger
      const m = this.magnifier;
      const on = m.holds(e.clientX, e.clientY);
      this.lens = { id: e.pointerId, x0: e.clientX, y0: e.clientY, t0: performance.now(), x: e.clientX, y: e.clientY, dx: on ? m.target.x - e.clientX : 0, dy: on ? m.target.y - e.clientY : -70 };
      m.point(e.clientX + this.lens.dx, e.clientY + this.lens.dy);
      this.invalidate();
      return;
    }
    if (this.reader.isOpen) {
      this.reader.pointerDown(e);
      if ((beside || wrote) && this.reader.gesture) this.reader.gesture.quiet = true;
      if (wrote && this.reader.drawing) this.reader.drawing.quiet = true;
      return;
    }
    if (this.bookcase.on || this.bookcase.pinch) return this.bookcase.down(e);
    const one = this.shelfPointer;
    if (one && one.type === 'touch' && e.pointerType === 'touch' && !one.lift) {
      // two fingers: you step back from the table
      clearTimeout(this.liftTimer);
      this.shelfPointer = null;
      if (one.moved) one.axis === 'y' ? this.shelf.rowDragEnd(0) : this.shelf.dragEnd(0);
      return this.bookcase.pinchStart([[one.id, { x: one.lx, y: one.ly }], [e.pointerId, { x: e.clientX, y: e.clientY }]]);
    }
    const sp = { id: e.pointerId, x0: e.clientX, y0: e.clientY, t0: performance.now(), moved: false, lx: e.clientX, ly: e.clientY, lt: performance.now(), vx: 0, vy: 0, type: e.pointerType, axis: null, lift: false };
    this.shelfPointer = sp;
    // press and hold a book to lift it and carry it to a new place
    clearTimeout(this.liftTimer);
    this.liftTimer = setTimeout(() => {
      if (this.shelfPointer !== sp || sp.moved || this.reader.isOpen) return;
      const hit = this.shelf.pick(this.ndc(sp.x0, sp.y0));
      if (!hit || !hit.entry || hit.entry.row !== this.shelf.r) return;
      if (this.shelf.liftStart(hit.entry, sp.x0)) {
        sp.lift = true;
        navigator.vibrate && navigator.vibrate(8);
      }
    }, this.liftMs || 430);
  }

  /** The lexicon is out: a touch on its part of the screen is for it, one on your book for that (gestures.js: aside). */
  besideDown(e) {
    try {
      this.canvas.setPointerCapture?.(e.pointerId);
    } catch {
      /* as above */
    }
    if (this.ui.panelMode) this.ui.closePanel();
    if (this.ui.closePopovers()) return;
    if (this.lexicon.has(e.clientX, e.clientY)) {
      (this.forLexicon ||= new Set()).add(e.pointerId);
      this.lexicon.input('pointerDown', e);
    } else if (this.reader.isOpen) this.reader.pointerDown(e);
  }

  onPointerMove(e) {
    if (this.lexicon.alone && e.pointerType === 'mouse' && !e.buttons && e.clientY < 80) this.ui.pokeChrome();
    if (this.lexicon.on && (e.buttons ? this.forLexicon?.has(e.pointerId) : this.lexicon.has(e.clientX, e.clientY))) return this.lexicon.input('pointerMove', e);
    if (this.lexicon.on && !this.lexicon.alone) return void this.reader.pointerMove(e); // (the desk's things stay away meanwhile)
    this.ui.beira(e); // the mouse at the top or the bottom edge brings what lies on the table there
    if (this.magnifier.enabled && this.reader.isOpen) {
      if (this.lens && this.lens.id === e.pointerId) {
        this.magnifier.point(e.clientX + this.lens.dx, e.clientY + this.lens.dy);
        this.lens.x = e.clientX;
        this.lens.y = e.clientY;
        this.invalidate();
        return;
      }
      if (e.pointerType === 'mouse') {
        this.magnifier.point(e.clientX, e.clientY);
        this.invalidate();
      }
    }
    if (this.ui.dic && e.pointerType === 'mouse' && !e.buttons && e.target === this.canvas && this.ui.dicHover(e)) return;
    if (this.ui.cartelaAberta && this.ui.cartelaHover(e)) return;
    if (this.reader.isOpen) {
      this.reader.pointerMove(e);
      return;
    }
    if (this.bookcase.on || this.bookcase.pinch) return this.bookcase.move(e);
    const sp = this.shelfPointer;
    if (sp && sp.id === e.pointerId) {
      const dx = e.clientX - sp.x0;
      const dy = e.clientY - sp.y0;
      const now = performance.now();
      const dt = Math.max(1, now - sp.lt);
      sp.vx = sp.vx * 0.5 + (((e.clientX - sp.lx) / dt) * 1000) * 0.5;
      sp.vy = sp.vy * 0.5 + (((e.clientY - sp.ly) / dt) * 1000) * 0.5;
      sp.lx = e.clientX;
      sp.ly = e.clientY;
      sp.lt = now;
      if (sp.lift) {
        this.shelf.liftMove(e.clientX);
        return;
      }
      if (!sp.moved && Math.hypot(dx, dy) > 6) {
        sp.moved = true;
        clearTimeout(this.liftTimer);
        this.clearPeek();
        // up and down moves between the bookcase's shelves; sideways browses
        sp.axis = this.shelf.mode === 'case' && Math.abs(dy) > Math.abs(dx) * 1.2 ? 'y' : 'x';
        if (sp.axis === 'y') this.shelf.rowDragStart();
        else this.shelf.dragStart();
      }
      if (sp.moved) {
        if (sp.axis === 'y') this.shelf.rowDragMove(dy);
        else this.shelf.dragMove(dx);
      }
      return;
    }
    if (e.pointerType === 'mouse' && !e.buttons) this.shelfHover(e.clientX, e.clientY);
  }

  onPointerUp(e) {
    if (this.forLexicon?.delete(e.pointerId)) return void (this.lexicon.on && this.lexicon.input('pointerUp', e));
    if (this.lens && this.lens.id === e.pointerId) {
      const l = this.lens;
      this.lens = null;
      // (a tap still shows or hides the bars: there is no other way to them when the page fills the screen)
      if (e.type !== 'pointercancel' && performance.now() - l.t0 < this.tapMs && Math.hypot(e.clientX - l.x0, e.clientY - l.y0) < 10) this.ui.toggleChrome();
      return;
    }
    if (this.reader.isOpen) {
      this.reader.pointerUp(e);
      return;
    }
    if (this.bookcase.on || this.bookcase.pinch) return this.bookcase.up(e);
    const sp = this.shelfPointer;
    if (!sp || sp.id !== e.pointerId) return;
    this.shelfPointer = null;
    clearTimeout(this.liftTimer);
    if (sp.lift) {
      this.placeLifted(this.shelf.liftEnd());
      return;
    }
    if (sp.moved) {
      const still = performance.now() - sp.lt > 80;
      if (sp.axis === 'y') this.shelf.rowDragEnd(still ? 0 : sp.vy);
      else this.shelf.dragEnd(still ? 0 : sp.vx);
      return;
    }
    if (e.type === 'pointercancel') return;
    // tap / click on the shelf: the face-out book opens; a spine is brought forward first; a section's label
    // brings that section; a shelf's name plate opens the shelf's settings
    // a flag on the face-out book: the first tap raises it, a second opens the book there
    const fh = this.shelf.pickFlag(e.clientX, e.clientY);
    if (fh) return void this.flagTap(fh, 'shelf');
    this.clearPeek();
    const hit = this.shelf.pick(this.ndc(e.clientX, e.clientY));
    if (!hit) return;
    if (hit.tab) return void this.shelf.select(hit.tab.section.from);
    if (hit.entry.row !== this.shelf.r) {
      // a book on another shelf of the bookcase: go there
      this.shelf.selectById(hit.entry.meta.id);
      return;
    }
    const i = this.shelf.entryIndex(hit.entry);
    if (i === this.shelf.selected && Math.abs(hit.entry.yaw) < 0.3) this.openSelected();
    else this.shelf.select(i);
  }

  /** A carried book was put down: give it its place in your own order. */
  placeLifted(res) {
    if (!res) return Promise.resolve();
    let changed;
    // on your own shelves a book can be carried into another section
    const meta = res.entry.meta;
    const newSection = res.section !== undefined && (meta.section || '') !== res.section;
    if (newSection) meta.section = res.section || null;
    if (this.sort !== 'manual') {
      // from now on the shelf keeps the order you make; start from what it shows (with the move)
      const shown = [];
      for (const r of this.shelf.rows) for (const e of r.entries) shown.push(e.meta);
      const rest = this.metas.filter((m) => !shown.includes(m));
      changed = seedManualOrder([...shown, ...rest]);
      this.sort = 'manual';
      this.reverse = false;
      setPref('sort', this.sort);
      setPref('reverse', '0');
      this.ui.setSortLabel(this.arrangeLabel());
    } else {
      res.entry.meta.order = orderBetween(res.prev && res.prev.meta, res.next && res.next.meta);
      changed = [res.entry.meta];
    }
    if (newSection && !changed.includes(meta)) changed.push(meta);
    this.sayTitles();
    this.bookcase.stale();
    if (newSection) {
      // a section may have emptied: stand the shelf again from the books
      this.arrange(meta.id, { animate: true });
    }
    this.invalidate();
    return store.putBooks(changed).catch((e) => console.warn('save order', e));
  }

  shelfHover(x, y) {
    const hit = this.shelf.pickFlag(x, y) || this.shelf.pick(this.ndc(x, y));
    this.canvas.style.cursor = hit ? 'pointer' : 'default';
  }

  onWheel(e) {
    e.preventDefault();
    if (this.ui.dic && this.ui.dicWheel(e)) return;
    if (this.lexicon.has(e.clientX, e.clientY)) return this.lexicon.input('wheel', e);
    if (this.lexicon.alone) return; // (on its way)
    if (this.reader.isOpen) return this.reader.wheel(e);
    if (this.bookcase.on) return this.bookcase.wheel(e);
    if (e.ctrlKey || e.metaKey) return void (e.deltaY > 4 && this.bookcase.stepBack());
    // on a table with several shelves, a vertical wheel moves between them (one shelf per gesture)
    if (this.shelf.mode === 'case' && Math.abs(e.deltaY) > Math.abs(e.deltaX) * 1.5) {
      const now = performance.now();
      if (Math.abs(e.deltaY) > 4 && now - (this.rowWheelT || 0) > 380) this.shelf.stepRow(e.deltaY > 0 ? 1 : -1);
      if (Math.abs(e.deltaY) > 4) this.rowWheelT = now;
      return;
    }
    const d = Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : e.deltaY;
    this.shelf.wheel(e.deltaMode === 1 ? d * 30 : d);
  }

  onKey(e) {
    const tag = (e.target && e.target.tagName) || '';
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
    // a button reached with Tab is pressed by Enter and Space (one that was clicked isn't in the way of either)
    if ((e.key === 'Enter' || e.key === ' ') && this.tabbing && e.target.closest?.('button, a, summary, [role="button"]')) return;
    if ((e.key === 'f' || e.key === 'F') && !e.ctrlKey && !e.metaKey && !e.altKey && !e.repeat) {
      this.ui.trocarTela();
      e.preventDefault();
      return;
    }
    if (this.reader.isOpen && e.key === 'Tab') this.ui.mostrarTudo();
    else if (this.reader.isOpen && !READING_KEYS.has(e.key)) this.ui.pokeChrome();
    if (/^\d$/.test(e.key) && this.ui.popped?.id === 'goto') return void document.getElementById('goto-num').focus({ preventScroll: true }); // (a page's number: it goes into its field)
    if (e.key === 'Escape') {
      if (this.ui.escape()) return;
      if (this.peek) return this.clearPeek();
      if (this.magnifier.enabled && this.reader.isOpen) return this.toggleMagnifier();
    }
    if (e.key === '/' || ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'f')) {
      if (this.metas.length || this.lexicon.alone) this.ui.openSearch();
      e.preventDefault();
      return;
    }
    if (this.ui.panelMode) return; // (what lies behind an open panel isn't meant)
    const plain = !e.ctrlKey && !e.metaKey;
    if ((plain || this.lexicon.alone) && this.lexicon.on && this.lexicon.key(e)) return e.preventDefault();
    if (plain && (e.key === 'l' || (e.key === 'c' && this.reader.isOpen))) {
      this.ui.toggleLightPop();
      e.preventDefault();
      return;
    }
    if (this.lexicon.alone) return;
    if (this.reader.isOpen && this.reader.phase === 'closing' && (e.key === 'Enter' || e.key === ' ')) {
      // (on its way back to the shelf: open again as soon as it's there)
      this.pending = { id: this.reader.meta.id };
      e.preventDefault();
      return;
    }
    if (this.reader.isOpen) {
      if (e.key === 'm') {
        this.toggleMagnifier();
        e.preventDefault();
        return;
      }
      if (this.reader.key(e)) e.preventDefault();
      return;
    }
    if (this.bookcase.on && plain && this.bookcase.key(e)) return e.preventDefault();
    switch (e.key) {
      case '-':
        this.bookcase.stepBack();
        e.preventDefault();
        break;
      case 'ArrowRight':
        this.shelf.step(1);
        e.preventDefault();
        break;
      case 'ArrowLeft':
        this.shelf.step(-1);
        e.preventDefault();
        break;
      case 'ArrowDown':
      case 'ArrowUp':
        if (this.shelf.mode === 'case') {
          this.shelf.stepRow(e.key === 'ArrowDown' ? 1 : -1);
          e.preventDefault();
        }
        break;
      case 'Enter':
      case ' ':
        this.openSelected();
        e.preventDefault();
        break;
      case 'Delete':
      case 'Backspace': {
        const m = this.currentMeta();
        if (m && !e.repeat && !this.ui.panelMode) this.removeBooks([m]);
        e.preventDefault();
        break;
      }
      case 'd':
        this.ui.openDetails(this.currentMeta());
        break;
      case 'i':
        this.ui.openIndex();
        break;
      case 'o':
        if (e.metaKey || e.ctrlKey) {
          e.preventDefault();
          this.pickFiles();
        }
        break;
    }
  }

  /** The candle (kept for scripts and old tests). */
  get candle() {
    return this.lighting.candle;
  }
  lightCandle(minutes) {
    this.lighting.lightCandle(minutes);
    this.ui.syncLight(this.lighting);
  }

  /** Does a book lie on the table (yours, or a dictionary by itself), and is not on its way back? */
  get atTable() {
    const { reader, lexicon } = this;
    return (reader.isOpen && reader.phase !== 'closing') || !!(lexicon && lexicon.alone && !lexicon.leaving);
  }

  /** Debug/testing: step the simulation by `sec` seconds without waiting for frames. */
  advance(sec, step = 1 / 60) {
    const n = Math.max(1, Math.round(sec / step));
    this.stepping = true; // (work that is spread over frames is done at once)
    for (let i = 0; i < n; i++) {
      const dt = sec / n;
      this.clock += dt;
      this.shelf.update(dt);
      this.bookcase.update(dt);
      this.reader.update(dt, this.clock);
      this.lexicon.update(dt, this.clock);
      this.lighting.update(dt);
      this.palette.update(dt, this.lighting.evening);
    }
    this.stepping = false;
    this.aim(); // (what is under a finger is asked of the camera)
    this.invalidate();
  }

  /** The camera follows zoom and pan while you read, and the step aside for the dictionary. True if it moved. */
  aim() {
    const cam = this.camera;
    const { isOpen, zoom, pan } = this.reader;
    const { desvio: D, recuo: R } = this;
    const z = (isOpen ? zoom : 1) * R.k;
    const wpp = D.x || D.y || R.y ? this.reader.worldPerPx(z) : 0;
    const x = this.cameraBase.x + (isOpen ? pan.x : 0) - D.x * wpp;
    const y = this.cameraBase.y + (isOpen ? pan.y : 0) + (D.y + R.y) * wpp;
    // (moved over for the lexicon: the picture goes, not the book)
    const { aside } = this.reader;
    const ax = aside ? aside.x * aside.k : 0;
    const ay = aside ? aside.y * aside.k : 0;
    const off = cam.view && cam.view.enabled ? cam.view : null;
    if (cam.zoom === z && cam.position.x === x && cam.position.y === y && (off ? off.offsetX === -ax && off.offsetY === -ay : !ax && !ay)) return false;
    if (ax || ay) cam.setViewOffset(this.width, this.height, -ax, -ay, this.width, this.height);
    else if (off) cam.clearViewOffset();
    cam.zoom = z;
    cam.position.set(x, y, this.cameraBase.z);
    cam.updateProjectionMatrix();
    cam.updateMatrixWorld(); // (a touch may ask what lies under it before the next picture is drawn)
    this.stage.stale = true;
    this.dirty = Math.max(this.dirty, 2);
    return true;
  }

  // ================================================================= loop
  /** Um ponto do livro que se lê (cm), deitado para ler e sem desvio, em pontos da tela. */
  naTela(x, y, z) {
    const { reader } = this;
    const { pos, quat, scale } = reader.readPose({ pos: new THREE.Vector3(), quat: new THREE.Quaternion(), scale: 1 }, reader.zoomTarget);
    const p = new THREE.Vector3(x, y, z).sub(reader.d.center).multiplyScalar(scale).applyQuaternion(quat).add(pos);
    const cam = (this.camFixa ||= new THREE.PerspectiveCamera());
    cam.fov = this.camera.fov;
    cam.aspect = this.width / this.height;
    cam.zoom = reader.zoomTarget;
    cam.position.copy(this.cameraBase);
    cam.position.x += reader.panTarget.x;
    cam.position.y += reader.panTarget.y;
    cam.updateMatrixWorld();
    cam.updateProjectionMatrix();
    p.project(cam);
    return [((p.x + 1) / 2) * this.width, ((1 - p.y) / 2) * this.height];
  }

  /** O livro aberto anda (x, y) pontos da tela para o lado, e volta com (0, 0). */
  desviar(x, y, ja = false) {
    const D = this.desvio;
    if (ja) Object.assign(D, { x, y });
    if (D.para[0] === x && D.para[1] === y && !ja) return;
    Object.assign(D, { de: [D.x, D.y], para: [x, y], t: ja ? 1 : 0, dur: matchMedia('(prefers-reduced-motion: reduce)').matches ? 0.01 : 0.8 });
    this.invalidate();
  }

  /** O livro aberto afasta-se até deixar livres `cima` e `baixo` pontos da tela (mesa.js); perto do texto, não. */
  recuar(cima, baixo) {
    const R = this.recuo;
    const r = this.reader;
    let [k, y] = [1, 0];
    if ((cima || baixo) && r.isOpen && r.phase === 'reading' && !r.zoomed) {
      const H = this.height;
      const { Hc, tp } = r.d;
      const a = this.naTela(0, Hc / 2, tp / 2)[1];
      const b = this.naTela(0, -Hc / 2, 0)[1];
      const [A, B] = [cima ? cima + 6 : Math.min(a, 10), H - (baixo ? baixo + 2 : Math.min(H - b, 10))];
      k = clamp((B - A) / (b - a), 0.6, 1);
      const [a1, b1] = [a, b].map((v) => H / 2 + (v - H / 2) * k);
      y = a1 < A ? A - a1 : b1 > B ? B - b1 : 0;
    }
    if (R.paraK === k && R.paraY === y) return;
    Object.assign(R, { paraK: k, paraY: y });
    this.invalidate();
  }

  frame(tms) {
    requestAnimationFrame((t) => this.frame(t));
    if (document.hidden) return;
    const t = tms / 1000;
    const gap = t - this.lastT;
    const dt = Math.min(0.05, Math.max(0, gap)) * this.timeScale;
    this.lastT = t;
    if (this.lightOnly && gap < 1) this.strain += ((gap > 0.025 ? 1 : 0) - this.strain) * 0.08;
    this.lightOnly = false;
    if (this.strain > 0.5) this.lightRate = 15; // (this device can't draw them faster without working hard all the time)
    this.clock += dt;

    let busy = false;
    if (this.shelf.update(dt)) busy = true;
    if (this.reader.update(dt, this.clock)) busy = true;
    this.voz.passo();
    if (this.livroDic && this.livroDic.update(dt)) busy = true;
    if (this.mesa && this.mesa.velha) this.mesa.medir();
    if (this.cartela && this.cartela.update(dt)) busy = true;
    if (this.magnifier.enabled && this.magnifier.update(dt)) busy = true;
    const lightFps = this.lighting.update(dt) * !this.bookcase.still; // (a flame that stayed on the table)
    if (this.palette.update(dt, this.lighting.evening)) busy = true;
    if (this.lighting.candleLit && t - (this.lightUiT || 0) > 0.5) {
      this.lightUiT = t;
      this.ui.syncLight(this.lighting);
    }

    // pending open once the shelf has settled
    if (this.pending && this.pending.id && !this.pending.page && !this.reader.isOpen && !this.bookcase.on) {
      const e = this.shelf.entries[this.shelf.selected];
      if (e && e.meta.id === this.pending.id && Math.abs(this.shelf.p - this.shelf.selected) < 0.02 && Math.abs(e.yaw) < 0.04) {
        const at = this.pending.at ?? null;
        this.reader.busca = this.pending.busca || null;
        this.pending = null;
        this.reader.open(e, { at });
      }
    }

    if (this.bookcase.update(dt)) busy = true;
    if (this.titles.update(dt, this.bookcase.on ? this.bookcase.line : this.shelf.p)) busy = true;
    if (this.peek) this.placePeek();

    // camera: zoom/pan while reading, and the step aside for the dictionary
    const D = this.desvio;
    if (D.t < 1) {
      D.t = Math.min(1, D.t + dt / D.dur);
      const k = easeInOutCubic(D.t);
      D.x = D.de[0] + (D.para[0] - D.de[0]) * k;
      D.y = D.de[1] + (D.para[1] - D.de[1]) * k;
      busy = true;
      if (this.reader.picked) this.ui.placePicked();
    }
    const R = this.recuo;
    if (R.k !== R.paraK || R.y !== R.paraY) {
      const T = matchMedia('(prefers-reduced-motion: reduce)').matches ? 0.001 : 0.13;
      R.k = smoothDamp(R.k, R.paraK, R.vk, T, dt);
      R.y = smoothDamp(R.y, R.paraY, R.vy, T, dt);
      if (Math.abs(R.k - R.paraK) < 2e-4 && Math.abs(R.y - R.paraY) < 0.1) Object.assign(R, { k: R.paraK, y: R.paraY, vk: { v: 0 }, vy: { v: 0 } });
      busy = true;
      if (this.reader.picked) this.ui.placePicked();
    }
    const beside = this.lexicon.update(dt, this.clock); // (that alone: your book lies still)
    if (this.aim()) busy = true;
    // (o lugar delas é na tela: depois da câmara)
    if (this.mesa && this.mesa.update(dt)) busy = true;
    if (busy) this.stirred = true;
    if (busy || beside) this.dirty = Math.max(this.dirty, 2);
    turnPixels(this, dt, gap);
    // a light alone needs only the frames it asks for (flames, leaves and rain 30 a second, or 15 where that is
    // hard work, a lamp none): kinder to the battery during a long sitting
    if (lightFps && !busy && !beside && this.dirty === 0 && t - (this.lastRenderT || 0) >= 1 / (lightFps + 1)) {
      this.dirty = 1;
      this.lightOnly = this.stirred = true;
    }
    if (this.dirty > 0) {
      this.lastRenderT = t;
      this.dirty--;
      this.draw();
    }
    if (this.reader.isOpen) this.reader.carrier.step(busy);
  }

  /** What there is to see, onto the canvas. */
  draw() {
    const cam = this.camera;
    this.lighting.beforeRender(this.renderer);
    this.lamps.update();
    this.reader.beforeRender(this.renderer, cam);
    if (this.livroDic) this.livroDic.beforeRender(this.renderer, cam);
    this.asked ||= !!this.renderer.compile(this.scene, cam); // (no primeiro quadro, os programas todos pedidos juntos: o navegador os traduz ao mesmo tempo, e não um por um)
    this.stage.render(this.renderer, cam);
    // The page's background is drawn here too, so that every pixel leaves this canvas finished. (A clear canvas over the
    // page would have to ask the browser to add light to it, and not every browser does: some cut it off.)
    this.renderer.setClearColor(this.palette.bg, 1);
    const mine = () => this.renderer.render(this.scene, cam);
    if (this.bookcase.on) this.bookcase.draw(this.renderer, cam);
    else if (this.lexicon.on) this.lexicon.draw(this.renderer, mine, this.stirred);
    else if (this.shelf.parting && !this.reader.isOpen) this.shelf.drawParting(this.renderer, this.scene, cam, this.palette.bg);
    else mine();
    this.stirred = false;
    this.renderer.setClearColor(0x000000, 0);
    if (this.magnifier.enabled && this.reader.isOpen) this.magnifier.render(this.renderer, this.scene, cam, this.stage.uniforms.under.value, this.reader.model.group.position.z);
  }
}

// (o livro vestido como o que conta: ui-ia.js)
for (const [k, p] of Object.entries(Object.getOwnPropertyDescriptors(Vestir.prototype))) if (k !== 'constructor') Object.defineProperty(App.prototype, k, p);

const app = new App();
window.folio = app;
app.init().catch((err) => {
  console.error(err);
  document.body.insertAdjacentHTML('beforeend', `<p style="position:fixed;left:16px;bottom:60px;font:12px monospace">${tr('Could not start: {0}', String(err.message || err))}</p>`);
});

// Offline support. Service workers need a secure context (https:// or localhost); add ?dev to the URL
// while editing the app so a cached copy never shadows your changes.
if ('serviceWorker' in navigator && window.isSecureContext && !window.Capacitor?.isNativePlatform()) {
  if (!new URLSearchParams(location.search).has('dev')) {
    const sw = navigator.serviceWorker;
    // O código vem da cópia guardada (sw.js). Uma versão nova é baixada inteira por trás e então assume: a página recarrega na
    // estante; com um livro ou um painel aberto, avisa e espera que se feche.
    let tinha = !!sw.controller; // (na primeira visita quem assume é a mesma versão que já está na tela)
    let espera = 0;
    sw.addEventListener('controllerchange', () => {
      if (!tinha) return void (tinha = true);
      if (espera) return;
      const parada = () => !app.reader.isOpen && !app.ui.panelMode && !app.importing;
      if (!parada()) app.ui.toast(tr('There is a new version of Folio: it comes in when you go back to the shelf'), 5000);
      espera = setInterval(() => parada() && location.reload(), 700);
    });
    const reg = sw.register('sw.js').catch(() => null);
    const ver = async () => !document.hidden && (await reg)?.update().catch(() => {});
    setInterval(ver, 60000);
    document.addEventListener('visibilitychange', ver);
  } else
    // ?dev: let go of a worker registered on an earlier visit, so its cache can't serve old files
    navigator.serviceWorker
      .getRegistrations()
      .then((regs) => regs.forEach((r) => r.unregister()))
      .catch(() => {});
}
