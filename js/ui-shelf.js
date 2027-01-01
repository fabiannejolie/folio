// Adding books, and how they stand: grouped, in which order, on which of your own shelves.
import { tr } from './i18n.js';
import { ICON, nameIt } from './icons.js';
import { GROUPS, ORDERS } from './arrange.js';
import { $, choose, esc, typing } from './ui-common.js';

// o desenho de cada maneira de arrumar
const FIGURA_DE = { none: 'solto', author: 'pena', series: 'index', subject: 'mapa', period: 'ampulheta', letter: 'type', status: 'flag', shelves: 'shelf', added: 'pacote', recent: 'clock', title: 'titulo', colour: 'tintas', size: 'regua', progress: 'ampulheta', marked: 'mark', manual: 'mao' };

export class ShelfUI {
  initShelf() {
    const app = this.app;
    const files = () => (this.toggleAddMenu(false), app.pickFiles());
    const folder = () => (this.toggleAddMenu(false), app.pickFolder());
    $('add-btn').addEventListener('click', () => this.toggleAddMenu());
    $('add-files').addEventListener('click', files);
    $('add-folder-btn').addEventListener('click', folder);
    $('empty-add').addEventListener('click', files);
    $('empty-folder').addEventListener('click', folder);

    $('sort-btn').addEventListener('click', () => this.toggleArrangePop());
    $('cesto-btn').addEventListener('click', () => (this.panelMode === 'index' && this.tirando ? this.closePanel() : this.openIndex(true)));
    const menu = (box, list, attr) =>
      box.insertAdjacentHTML('beforeend', list.map((o) => `<button type="button" role="radio" data-${attr}="${o.key}">${ICON[FIGURA_DE[o.key]]}<span>${esc(o.label)}</span><i class="v">${ICON.certo}</i></button>`).join(''));
    menu($('ap-group'), GROUPS, 'group');
    menu($('ap-order'), ORDERS, 'order');
    $('ap-group').addEventListener('click', (e) => {
      const b = e.target.closest('[data-group]');
      if (!b) return;
      app.setArrangement({ group: b.dataset.group });
      this.syncArrangePop();
    });
    // the order: tap it once more to turn it round
    $('ap-order').addEventListener('click', (e) => {
      const b = e.target.closest('[data-order]');
      if (!b) return;
      if (b.dataset.order === app.sort && app.sort === 'manual') return; // (your own order has no other way round)
      app.setArrangement(b.dataset.order === app.sort ? { reverse: !app.reverse } : { order: b.dataset.order, reverse: false });
      this.syncArrangePop();
    });
  }

  toggleAddMenu(force) {
    if (this.pop('add-menu', force)) this.placePop();
  }

  setSortLabel(label) {
    nameIt($('sort-btn'), tr('Arrange the shelf: {0}', label.toLowerCase()));
  }

  toggleArrangePop(force) {
    if (this.reading && force !== false) return;
    if (!this.pop('arrange-pop', force)) return;
    this.syncArrangePop();
  }

  syncArrangePop() {
    const app = this.app;
    choose($('ap-group'), 'group', app.group);
    choose($('ap-order'), 'order', app.sort);
    for (const b of $('ap-order').querySelectorAll('[data-order]')) {
      const on = b.dataset.order === app.sort;
      b.querySelector('.v').innerHTML = on && app.sort !== 'manual' ? ICON[app.reverse ? 'up' : 'down'] : ICON.certo;
      nameIt(b, on && app.sort !== 'manual' ? tr('{0}{1}: tap to turn round', b.textContent, app.reverse ? tr(', reversed') : '') : b.textContent);
    }
    const box = $('ap-shelves');
    box.hidden = app.group !== 'shelves';
    if (!box.hidden) {
      box.innerHTML = `<ul class="rows" style="margin:0">${app.shelves
        .map(
          (s, i) => `<li class="line" style="gap:0"><button type="button" data-shelf="${esc(s.id)}"><span>${esc(s.name)}</span><span class="n">${app.metas.filter((m) => m.shelf === s.id).length}</span></button>
            <button type="button" class="ib" style="width:42px" data-up="${esc(s.id)}" aria-label="${tr('{0}: up', esc(s.name))}"${i ? '' : ' disabled'}>${ICON.up}</button><button type="button" class="ib" style="width:42px" data-down="${esc(s.id)}" aria-label="${tr('{0}: down', esc(s.name))}"${i < app.shelves.length - 1 ? '' : ' disabled'}>${ICON.down}</button></li>`,
        )
        .join('')}</ul><div class="card with"><input id="ap-new-shelf" placeholder="${tr('New shelf')}" aria-label="${tr('Name of a new shelf')}" autocomplete="off" enterkeyhint="done"><button type="button" class="ib" data-add aria-label="${tr('Make the shelf')}">${ICON.plus}</button></div>`;
      const add = () => {
        const f = $('ap-new-shelf');
        const name = f.value.trim();
        if (!name) return f.focus();
        app.createShelf(name);
        this.syncArrangePop();
      };
      typing($('ap-new-shelf'), add);
      box.querySelector('[data-add]').addEventListener('click', add);
      box.querySelector('ul').addEventListener('click', (e) => {
        const b = e.target.closest('button');
        if (!b) return;
        const { shelf, up, down } = b.dataset;
        if (up || down) {
          app.moveShelf(up || down, up ? -1 : 1);
          this.syncArrangePop();
          return;
        }
        const s = app.shelves.find((x) => x.id === shelf);
        const ri = app.shelf.rows.findIndex((r) => r.shelfId === shelf);
        this.closePopovers();
        if (ri >= 0) app.shelf.goToRow(ri);
        this.openShelfPanel(app.shelf.rows[ri] || { shelfId: s.id, label: s.name });
      });
    }
    this.placePop();
  }
}
