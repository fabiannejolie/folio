// Typing onto the page: a field lies over the spot in the hand's own letters, as large and as tilted as they will stand
// there, with a small bar for their colour and size. Let go of it, and the words are on the page (handtext.js, ink.js).
import { clamp } from './anim.js';
import { TEXT_LINE, handReady, makeText, roomAt } from './handtext.js';
import { inkSettings, PEN_COLORS } from './ink.js';
import { $ } from './ui-common.js';

const SIZE = 0.036; // the letters, in page widths
const SIZES = [0.016, 0.13];
const TILT = 0.02; // radians, either way: nobody writes quite level
const HELD = 6; // px a text has to be drawn before it comes along

export class Texting {
  constructor(reader) {
    this.reader = reader;
    this.open = null; // what is being written: { page, u, v, w, c, tilt, mark: the text it was, or null }
    const area = (this.area = $('writing'));
    const bar = (this.bar = $('writing-bar'));
    bar.querySelector('.dots').innerHTML = PEN_COLORS.map(
      (c) => `<button type="button" class="ib" role="radio" data-ink="${c.id}" aria-label="${c.name}" title="${c.name}"><i class="dot" style="background:rgb(${c.rgb.join(',')})"></i></button>`,
    ).join('');
    area.addEventListener('input', () => this.place());
    area.addEventListener('blur', () => this.done());
    area.addEventListener('keydown', (e) => {
      e.stopPropagation();
      if (!e.isComposing && (e.key === 'Escape' || (e.key === 'Enter' && (e.ctrlKey || e.metaKey)))) this.done();
    });
    // (the field keeps the keyboard while the bar, or the tap that opened it, is under the finger)
    bar.addEventListener('pointerdown', (e) => e.preventDefault());
    bar.addEventListener('mousedown', (e) => e.preventDefault());
    reader.app.canvas.addEventListener('mousedown', (e) => this.open && e.preventDefault());
    bar.addEventListener('click', (e) => {
      const b = e.target.closest('button');
      if (!b || !this.open) return;
      const { ink, act } = b.dataset;
      if (ink) {
        inkSettings.set('text', 'color', ink);
        this.open.c = inkSettings.penColor('text').rgb;
      } else if (act === 'smaller' || act === 'larger') {
        this.open.w = clamp(this.open.w * (act === 'larger' ? 1.15 : 1 / 1.15), ...SIZES);
        inkSettings.set('text', 'size', this.open.w / SIZE);
      } else {
        if (act === 'remove') area.value = '';
        return this.done();
      }
      this.place();
    });
  }

  /** Write at a spot of a page, or on in the text that stands there. */
  edit(page, u, v) {
    this.done();
    const { ink, app } = this.reader;
    const mark = ink.textAt(page, u, v);
    const w = SIZE * inkSettings.get('text').size;
    this.open = mark
      ? { page, u: mark.pts[0], v: mark.pts[1], w: mark.w, c: mark.c, tilt: mark.tilt, mark }
      : { page, u, v: v - 0.55 * w * ink.aspect, w, c: inkSettings.penColor('text').rgb, tilt: (Math.random() * 2 - 1) * TILT, mark: null };
    if (mark) ink.lift(page, mark);
    app.ui.writing();
    this.area.value = mark ? mark.text : '';
    this.area.hidden = this.bar.hidden = false;
    this.place();
    if (!this.open) return;
    this.area.focus({ preventScroll: true });
    handReady().then(() => this.open && this.place());
    app.invalidate();
  }

  /** Over its spot, wherever that is on the screen by now; once the page turns, what was written stays on it. */
  place() {
    const o = this.open;
    if (!o) return;
    const { reader, area, bar } = this;
    const at = reader.pagePx(o.page, o.u, o.v);
    const a = at && reader.pagePx(o.page, 0.3, o.v);
    const b = at && reader.pagePx(o.page, 0.7, o.v);
    if (!a || !b) return void this.done();
    const page = Math.hypot(b[0] - a[0], b[1] - a[1]) / 0.4;
    Object.assign(area.style, {
      left: `${at[0]}px`,
      top: `${at[1]}px`,
      width: `${roomAt(o.u) * page + 2}px`,
      fontSize: `${o.w * page}px`,
      lineHeight: String(TEXT_LINE),
      color: `rgb(${o.c.join(',')})`,
      transform: `rotate(${o.tilt}rad)`,
    });
    area.style.height = '0';
    area.style.height = `${area.scrollHeight}px`;
    for (const d of bar.querySelectorAll('[data-ink]')) d.setAttribute('aria-checked', String(PEN_COLORS.find((c) => c.id === d.dataset.ink).rgb.join() === o.c.join()));
    const over = at[1] - bar.offsetHeight - 14;
    const under = at[1] + area.offsetHeight + 14;
    bar.style.left = `${Math.round(clamp(at[0], 8, Math.max(8, window.innerWidth - bar.offsetWidth - 8)))}px`;
    bar.style.top = `${Math.round(over > 8 ? over : Math.min(under, window.innerHeight - bar.offsetHeight - 8))}px`;
  }

  /** What was written goes onto the page (nothing: off it). True if there was something to finish. */
  done() {
    const o = this.open;
    if (!o) return false;
    this.open = null; // (first of all: hiding the field makes it blur, and that leads here again)
    const { ink, app } = this.reader;
    const text = this.area.value.replace(/\s+$/, '');
    this.area.hidden = this.bar.hidden = true;
    const same = o.mark && o.mark.text === text && o.mark.w === o.w && o.mark.c.join() === o.c.join();
    if (same || (!text && !o.mark)) ink.lift(o.page, null);
    else ink.swap(o.page, o.mark, text ? makeText({ ...o, text, aspect: ink.aspect }) : null);
    this.reader.updateBar();
    app.invalidate();
    return true;
  }

  // -------------------------------------------------------------- a text drawn to another place
  /** Take hold of the text under the finger, if there is one. */
  grab(e, hit) {
    const mark = this.reader.ink.textAt(hit.page, hit.u, hit.v);
    return mark && { mode: 'text', page: hit.page, mark, u: hit.u, v: hit.v, x: e.clientX, y: e.clientY, quiet: false, by: null, pen: e.pointerType === 'pen', id: e.pointerId };
  }

  drag(g, e) {
    if (!g.by && Math.hypot(e.clientX - g.x, e.clientY - g.y) < HELD) return;
    const { ink, app } = this.reader;
    const hit = this.reader.hitPage(e.clientX, e.clientY);
    if (!hit || hit.page !== g.page) return;
    ink.lift(g.page, g.mark);
    // (all of it stays on the page)
    const within = (d, i) => {
      const xs = g.mark.pts.filter((_, k) => k % 2 === i);
      return clamp(d, Math.min(0, -Math.min(...xs)), Math.max(0, 1 - Math.max(...xs)));
    };
    g.by = [within(hit.u - g.u, 0), within(hit.v - g.v, 1)];
    ink.carry(g.page, ...g.by);
    app.invalidate();
  }

  drop(g, cancelled) {
    const { ink } = this.reader;
    if (cancelled) ink.lift(g.page, null);
    else if (g.by) ink.swap(g.page, g.mark, ink.over.strokes[0]);
    else if (!g.quiet) this.edit(g.page, g.u, g.v);
  }
}
