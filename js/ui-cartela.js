// A cartela de marcadores, do lado de quem lê: abre a folha na mesa (cartela.js), escolhe a cor, cola e tira.
import { tr } from './i18n.js';
import { CORES, FORMAS, NOMES, TINTAS, corNatural, lembrarMarcador, marcadorDeSempre } from './adesivos.js';
import { Cartela } from './cartela.js';
import { ICON } from './icons.js';

export class CartelaUI {
  initCartela() {
    this.cartelaAberta = false;
    const el = (this.cartelaBarra = document.createElement('div'));
    el.id = 'cartela-barra';
    el.setAttribute('role', 'dialog');
    el.setAttribute('aria-label', tr('Markers'));
    el.hidden = true;
    const cor = (c, nome, estilo) => `<button type="button" class="tinta" role="radio" data-cor="${c}" aria-label="${nome}" title="${nome}"><i style="${estilo}"></i></button>`;
    el.innerHTML = `<div class="tintas" role="radiogroup" aria-label="${tr('Colour of the markers')}">${cor('', tr('Assorted'), `background:conic-gradient(${[...TINTAS, TINTAS[0]].map((c) => CORES[c].hex).join(',')})`)}${TINTAS.map((c) => cor(c, CORES[c].nome, `background:${CORES[c].hex}`)).join('')}</div>
      <button type="button" class="ib" data-act="tirar" aria-label="${tr('Take the marker off these pages')}" title="${tr('Take the marker off these pages')}">${ICON.trash || ICON.undo}</button><button type="button" class="ib" data-act="fechar" aria-label="${tr('Put the sheet away')}" title="${tr('Put the sheet away')}">${ICON.close}</button>
      <div class="lido">${NOMES.map((f) => `<button type="button" data-forma="${f}">${tr('Stick {0}', FORMAS[f].nome.toLowerCase())}</button>`).join('')}</div>`;
    document.body.append(el);
    el.addEventListener('click', (e) => {
      const b = e.target.closest('button');
      if (!b) return;
      if (b.dataset.cor !== undefined) this.corDaCartela(b.dataset.cor || null);
      else if (b.dataset.forma) this.colarDaCartela(this.app.cartela.itens.find((it) => it.forma === b.dataset.forma));
      else if (b.dataset.act === 'fechar') this.fecharCartela();
      else if (this.temMarcador()) this.app.reader.toggleBookmark();
      this.syncCartela();
    });
    window.addEventListener('resize', () => {
      clearTimeout(this._carT);
      if (this.cartelaAberta)
        this._carT = setTimeout(() => {
          if (!this.cartelaAberta) return;
          this.fecharCartela(true);
          this.app.desviar(0, 0, true);
          this.abrirCartela();
        }, 250);
    });
  }

  temMarcador() {
    const { meta, s } = this.app.reader;
    return !!meta && (meta.bookmarks || []).includes(s);
  }

  alternarCartela() {
    if (!this.fecharCartela()) this.abrirCartela();
  }

  abrirCartela() {
    const { app } = this;
    const r = app.reader;
    if (!r.isOpen || r.phase !== 'reading') return;
    this.closePanel();
    this.fecharDicionario(true);
    app.lexicon.drop();
    this.closePopovers();
    if (r.tool) r.setTool(r.tool); // (a caneta fica no estojo)
    if (r.zoomed) r.home();
    const C = (app.cartela ||= new Cartela(app));
    const sobre = window.innerWidth < 700 || r.solo;
    C.fechar(true);
    C.abrir({ sobre, x: r.solo ? (r.sideWith(r.pageHere()) ? 0.5 : -0.5) * r.d.Wp : 0 });
    C.pintar(marcadorDeSempre().c);
    this.cartelaAberta = true;
    document.body.dataset.cartela = '';
    this.cartelaBarra.hidden = false;
    // a vista anda até caberem a página da direita e a cartela
    const barra = this.cartelaBarra.style;
    const x = (cm) => app.naTela(cm, 0, 0)[0];
    if (sobre) {
      const [, y] = app.naTela(0, r.d.Hp / 2, r.d.tp / 2);
      app.desviar(0, Math.min(0, Math.round(0.16 * app.height - y)));
      barra.left = '50%';
    } else {
      const dx = Math.round(app.width / 2 - x(r.halfWidth + 0.65));
      // (se couber, vê-se mais do livro)
      const folga = app.width - 24 - (x(C.lugar.x + C.W / 2) + dx);
      const anda = Math.round(Math.min(0, dx + Math.max(0, folga)));
      app.desviar(anda, 0);
      barra.left = `${Math.round(x(C.lugar.x) + anda)}px`;
    }
    this.syncCartela();
  }

  fecharCartela(ja = false) {
    if (!this.cartelaAberta) return false;
    if (this.cartelaBarra.contains(document.activeElement)) document.activeElement.blur();
    this.cartelaAberta = false;
    this.app.cartela.sobMouse = null;
    this.app.cartela.fechar(ja);
    this.cartelaBarra.hidden = true;
    delete document.body.dataset.cartela;
    this.app.desviar(0, 0);
    this.syncCartela();
    return true;
  }

  syncCartela() {
    document.getElementById('rb-cartela').setAttribute('aria-pressed', String(this.cartelaAberta));
    if (!this.cartelaAberta) return;
    const c = marcadorDeSempre().c || '';
    for (const b of this.cartelaBarra.querySelectorAll('[data-cor]')) b.setAttribute('aria-checked', String(b.dataset.cor === c));
    this.cartelaBarra.querySelector('[data-act="tirar"]').disabled = !this.temMarcador();
  }

  corDaCartela(c) {
    lembrarMarcador({ c });
    this.app.cartela.pintar(c);
    this.syncCartela();
  }

  /** onde: { e: na página da esquerda, u: em que ponto do alto }; sem isso, na página da direita, num lugar livre. */
  colarDaCartela(it, onde = null) {
    const { app } = this;
    const r = app.reader;
    const c = app.cartela.cor || corNatural[it.forma];
    const look = { f: it.forma, c };
    const e = onde ? onde.e : r.solo && !r.sideWith(r.pageHere());
    if ((e && r.s > 0) || r.s >= r.d.leaves) look.e = 1;
    if (onde) look.u = Math.round(1000 * onde.u) / 1000;
    const de = app.cartela.lugarDe(it);
    app.cartela.largar();
    lembrarMarcador({ f: it.forma });
    r.colar(look, de);
    this.syncCartela();
  }

  // ------------------------------------------------------------------ o dedo e o mouse
  /** Verdade: o toque era na cartela. */
  cartelaPointerDown(e) {
    const C = this.app.cartela;
    const s = C.sob(e.clientX, e.clientY);
    if (!s) return false;
    const { item } = s;
    const { clientX: x0, clientY: y0, pointerId } = e;
    if (!item) return true;
    C.sobMouse = item;
    this.app.invalidate();
    let onde = null;
    const move = (m) => {
      if (m.pointerId !== pointerId) return;
      if (!C.solto && Math.hypot(m.clientX - x0, m.clientY - y0) < 9) return;
      const { d } = this.app.reader;
      const o = C.levar(item, m.clientX, m.clientY);
      const dentro = Math.abs(o.x) < this.app.reader.halfWidth && Math.abs(o.y) < d.Hc / 2 + 3;
      onde = dentro ? { e: o.x < 0, u: Math.min(0.93, Math.max(0.09, Math.abs(o.x) / d.Wp)) } : null;
    };
    const solta = (u) => {
      if (u.pointerId !== pointerId) return;
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', solta);
      window.removeEventListener('pointercancel', solta);
      if (e.pointerType !== 'mouse') C.sobMouse = null;
      if (!this.cartelaAberta) return;
      const levado = !!C.solto;
      if (u.type === 'pointerup' && (!levado || onde)) this.colarDaCartela(item, onde);
      else C.largar();
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', solta);
    window.addEventListener('pointercancel', solta);
    return true;
  }

  cartelaHover(e) {
    const C = this.app.cartela;
    if (e.buttons || e.pointerType !== 'mouse') return !!C.solto;
    const s = e.target === this.app.canvas ? C.sob(e.clientX, e.clientY) : null;
    const item = s ? s.item : null;
    if (item !== C.sobMouse) {
      C.sobMouse = item;
      this.app.invalidate();
    }
    if (!s) return false;
    this.app.canvas.style.cursor = item ? 'grab' : 'default';
    return true;
  }
}
