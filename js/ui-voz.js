// A barra da leitura em voz alta, as notas escritas e o que um QR code diz.
import { tr, number } from './i18n.js';
import { ICON, nameIt } from './icons.js';
import { clamp } from './anim.js';
import { $, choose, esc } from './ui-common.js';
import { LINGUAS, VELOCIDADES, VOZES } from './voz.js';

const TEMPOS = [0, 15, 30, 60];
const vel = (v) => `${number(v)}×`;

export class VozUI {
  initVoz() {
    const v = () => this.app.voz;
    const on = (id, fn) => $(id).addEventListener('click', fn);
    on('rb-voz', () => (v().aberta ? v().fechar() : v().abrir()));
    on('voz-play', () => v().alternar());
    on('voz-ant', () => v().pular(-1));
    on('voz-prox', () => v().pular(1));
    on('voz-volta', () => v().voltar());
    on('voz-fim', () => v().fechar());
    on('voz-op', () => {
      if (!this.pop('voz-pop')) return;
      this.fillVoz();
      this.placeVoz();
    });
    $('voz-pop').addEventListener('click', (e) => {
      const b = e.target.closest('button');
      if (!b) return;
      if (b.dataset.lingua) v().mudarLingua(b.dataset.lingua);
      if (b.dataset.voz) v().mudar({ voz: +b.dataset.voz });
      if (b.dataset.vel) v().mudar({ vel: +b.dataset.vel });
      if ('notas' in b.dataset) v().mudar({ notas: !v().op.notas });
      if (b.dataset.min) v().fimEm = +b.dataset.min ? Date.now() + b.dataset.min * 60e3 : 0;
      this.tempo = b.dataset.min ? +b.dataset.min : this.tempo;
      this.fillVoz();
    });
    // uma nota
    const area = $('nota-texto');
    area.addEventListener('keydown', (e) => {
      e.stopPropagation();
      if (e.key === 'Escape' || (e.key === 'Enter' && (e.metaKey || e.ctrlKey))) this.fecharNota();
    });
    area.addEventListener('input', () => {
      area.style.height = 'auto';
      area.style.height = `${Math.min(260, area.scrollHeight)}px`;
      clearTimeout(this.notaT);
      this.notaT = setTimeout(() => this.salvarNota(), 500);
    });
    on('nota-ok', () => this.fecharNota());
    on('nota-tirar', () => {
      const n = this.nota;
      this.nota = null;
      clearTimeout(this.notaT);
      $('nota').hidden = true;
      if (n && this.app.reader.notas.includes(n)) this.app.reader.apagarNota(n);
      this.refazNotas();
    });
    document.addEventListener('pointerdown', (e) => {
      if (this.nota && !e.target.closest('#nota')) this.fecharNota();
      if (!$('qr-pop').hidden && !e.target.closest('#qr-pop')) $('qr-pop').hidden = true;
    }, true);
  }

  // ------------------------------------------------------------------ a barra
  syncVoz() {
    const v = this.app.voz;
    if (!v) return;
    const el = $('voz');
    el.hidden = !v.aberta;
    this.body.toggleAttribute('data-voz', v.aberta);
    $('rb-voz').setAttribute('aria-pressed', String(v.aberta));
    if (!v.aberta) return this.shut('voz-pop');
    const espera = !v.pronta || (v.tocando && !v.agora);
    const b = $('voz-play');
    const icon = v.tocando ? 'pause' : 'play';
    if (b.dataset.now !== icon) {
      b.innerHTML = ICON[icon];
      b.dataset.now = icon;
      nameIt(b, v.tocando ? tr('Pause') : tr('Go on reading aloud'));
    }
    b.toggleAttribute('data-espera', espera);
    b.style.setProperty('--p', v.pronta ? 0 : (v.feito || 0).toFixed(2));
    $('voz-op').textContent = vel(v.op.vel);
    nameIt($('voz-op'), tr('Voice and speed'));
    $('voz-volta').hidden = v.seguir;
  }

  fillVoz() {
    const v = this.app.voz;
    if (!v.fimEm) this.tempo = 0;
    $('voz-pop').innerHTML = `<h3>${tr('This book is read in')}</h3><div class="seg" role="radiogroup" aria-label="${tr('This book is read in')}">${LINGUAS.map((x) => `<button type="button" role="radio" data-lingua="${x.id}" lang="${x.id}">${x.nome}</button>`).join('')}</div>
      <h3>${tr('Voice')}</h3><div class="seg" role="radiogroup" aria-label="${tr('Voice')}">${VOZES.map((x) => `<button type="button" role="radio" data-voz="${x.id}">${x.nome}</button>`).join('')}</div>
      <h3>${tr('Speed')}</h3><div class="vels" role="radiogroup" aria-label="${tr('Speed')}">${VELOCIDADES.map((x) => `<button type="button" role="radio" data-vel="${x}">${vel(x)}</button>`).join('')}</div>
      <h3>${tr('Pause after')}</h3><div class="seg" role="radiogroup" aria-label="${tr('Pause after')}">${TEMPOS.map((m) => `<button type="button" role="radio" data-min="${m}">${m ? `${m} min` : tr('Never')}</button>`).join('')}</div>
      <div class="line"><span>${tr('Read the footnotes')}</span><button type="button" class="switch" role="switch" aria-label="${tr('Read the footnotes')}" aria-checked="${!!v.op.notas}" data-notas></button></div>`;
    choose($('voz-pop'), 'lingua', v.lingua);
    choose($('voz-pop'), 'voz', v.op.voz);
    choose($('voz-pop'), 'vel', v.op.vel);
    choose($('voz-pop'), 'min', this.tempo || 0);
  }

  placeVoz() {
    const el = $('voz-pop');
    const b = $('voz').getBoundingClientRect();
    el.style.left = `${Math.round(clamp(b.left + b.width / 2 - el.offsetWidth / 2, 10, window.innerWidth - el.offsetWidth - 10))}px`;
    el.style.top = 'auto';
    el.style.bottom = `${Math.round(window.innerHeight - b.top + 10)}px`;
  }

  // ------------------------------------------------------------------ perto de umas palavras
  pertoDe(el, box) {
    const w = el.offsetWidth;
    const h = el.offsetHeight;
    const W = window.innerWidth;
    const H = window.innerHeight;
    const c = box || { l: W / 2, r: W / 2, t: H / 2, b: H / 2 };
    const over = c.t - h - 14;
    el.style.left = `${Math.round(clamp((c.l + c.r) / 2 - w / 2, 10, W - w - 10))}px`;
    el.style.top = `${Math.round(c.b + 14 + h < H - 10 ? c.b + 14 : over > 10 ? over : clamp(c.b + 14, 10, H - h - 10))}px`;
  }

  // ------------------------------------------------------------------ uma nota
  abrirNota(n, box = this.app.reader.caixaDaNota(n)) {
    this.fecharNota();
    this.nota = n;
    $('nota-trecho').textContent = n.trecho;
    const area = $('nota-texto');
    area.value = n.texto || '';
    $('nota').hidden = false;
    area.style.height = 'auto';
    area.style.height = `${Math.min(260, area.scrollHeight)}px`;
    this.pertoDe($('nota'), box);
    area.focus({ preventScroll: true });
  }
  salvarNota() {
    clearTimeout(this.notaT);
    const n = this.nota;
    if (!n) return;
    const texto = $('nota-texto').value.trim();
    if (texto === (n.texto || '') && (texto || !this.app.reader.notas.includes(n))) return;
    n.texto = texto;
    this.app.reader.guardarNota(n).catch(() => this.toast(tr('The note was not saved'), 5000));
  }
  fecharNota() {
    if (!this.nota) return;
    this.salvarNota();
    this.nota = null;
    $('nota').hidden = true;
    $('nota-texto').blur();
    this.refazNotas();
  }
  refazNotas() {
    const p = this.panelMode === 'book' && this.panelBody.querySelector('[data-pane="notes"]');
    if (p && !p.hidden) this.fillNotes(p);
  }

  // ------------------------------------------------------------------ um QR code
  mostrarQR(e, box) {
    const el = $('qr-pop');
    el.innerHTML = `<p>${esc(e.qr)}</p><div class="line">${e.url ? `<a class="btn main" href="${esc(e.url)}" target="_blank" rel="noopener noreferrer">${tr('Open')}</a>` : ''}<button type="button" class="btn">${tr('Copy')}</button></div>`;
    el.querySelector('button').addEventListener('click', () => this.copy(e.qr));
    el.hidden = false;
    this.pertoDe(el, box);
  }
}
