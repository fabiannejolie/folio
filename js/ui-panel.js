// The panel: every book, one book, one of your shelves, the settings. What a book is made of is shown as swatches of the
// real thing and as this very book's covers and spines.
import { LANG, LANGS, number, setLang, tr } from './i18n.js';
import { ICON, nameIt } from './icons.js';
import { sectionsOf } from './arrange.js';
import { bare, folders, partsOf, way, within } from './places.js';
import { BuscaTudo, basta } from './buscatudo.js';
import { subjectOf } from './facts.js';
import { SUBJECTS } from './find/subjects.js';
import { fromOf, pageOf, readTo } from './leaves.js';
import { BINDINGS, bindingKind, defaultBinding, setDefaultBinding } from './binding.js';
import { GSM_RANGE, PAPER_ORDER, PAPER_TYPES, fullSettings, papelDe } from './paper.js';
import { SPINES } from './stamping.js';
import * as store from './store.js';
import { estimate, isApp } from './native.js';
import { CLOTHS, CLOTH_NAMES } from './textures.js';
import { flagsOf } from './markers.js';
import { retrato } from './adesivos.js';
import { Numbers, fold } from './text.js';
import { $, books, choose, esc, field, fill, slider, typing, clearing } from './ui-common.js';
import { SKIN_TILES, coverPic, spinePic, spineSize, tile } from './ui-pictures.js';

const bytes = (n) => (n > 1e9 ? `${number(n / 1e9, 1)} GB` : n > 1e6 ? `${number(n / 1e6, n > 1e7 ? 0 : 1)} MB` : `${Math.max(1, Math.round((n || 0) / 1e3))} KB`);
const byTitle = (a, b) => (a.title || '').localeCompare(b.title || '', undefined, { sensitivity: 'base', numeric: true });
const read = (m) => (m.pages ? Math.min(100, Math.round((100 * readTo(m)) / m.pages)) : 0);

/** A bin that asks before it acts: ✓ does it, × doesn't. */
const binRow = (act, name, sure) => `<div class="confirm" data-ask="${act}">
  <button type="button" class="btn" data-act="${act}" aria-label="${name}" title="${name}">${ICON.trash}</button>
  <button type="button" class="btn red" data-act="${act}-yes" aria-label="${sure}" title="${sure}" hidden>${ICON.trash}${ICON.check}</button>
  <button type="button" class="btn" data-act="${act}-no" aria-label="${tr('Keep it')}" hidden>${ICON.close}</button></div>`;
function ask(body, act, go) {
  const row = body.querySelector(`[data-ask="${act}"]`);
  const [bin, yes, no] = row.children;
  const open = (on) => {
    bin.hidden = on;
    yes.hidden = no.hidden = !on;
  };
  bin.addEventListener('click', () => open(true));
  no.addEventListener('click', () => open(false));
  yes.addEventListener('click', () => go(open));
}

export class PanelUI {
  initPanel() {
    const toggle = (id, mode, open) => $(id).addEventListener('click', () => (this.panelMode === mode ? this.closePanel() : open()));
    $('now-btn').addEventListener('click', () => {
      if (['index', 'book'].includes(this.panelMode)) this.closePanel();
      else if (this.reading) this.openBook();
      else this.openIndex();
    });
    toggle('details-btn', 'details', () => this.openDetails(this.app.meantMeta()));
    toggle('type-btn', 'type', () => this.openType());
    toggle('settings-btn', 'settings', () => this.openSettings());
    $('panel-close').addEventListener('click', () => this.closePanel());
    // (a book's own head scrolls away: then its name stands beside the ×, on a strip of its own)
    this.panelBody.addEventListener('scroll', () => this.panel.toggleAttribute('data-scrolled', this.panelBody.scrollTop > 12), { passive: true });
    this.panel.addEventListener('keydown', (e) => e.key !== 'Escape' && e.target.matches('input, select') && e.stopPropagation());
  }

  openPanel(mode, name, html, tools = '') {
    if (!this.panel.contains(document.activeElement)) this.opener = this.app.tabbing ? document.activeElement : null;
    const inside = this.app.tabbing;
    this.fecharDicionario();
    this.fecharCartela();
    this.closePopovers();
    this.fecharBusca();
    this.panelMode = mode;
    this.anew = null; // how it is shown again when what it shows has changed under it (something was taken back)
    this.panel.dataset.side = mode === 'index' || mode === 'book' ? 'left' : 'right';
    this.panel.setAttribute('aria-label', name || tr('About this book'));
    this.panel.toggleAttribute('data-bare', !name && !tools);
    $('panel-name').hidden = tools.includes('class="find"');
    $('panel-name').textContent = name;
    $('panel-tools').innerHTML = tools;
    this.panelBody.onclick = null;
    this.panelBody.innerHTML = html;
    this.panel.hidden = false;
    this.panelBody.scrollTop = 0;
    this.panel.removeAttribute('data-scrolled');
    if (inside) this.panel.focus({ preventScroll: true });
    for (const [id, m] of [['now-btn', 'index'], ['now-btn', 'bin'], ['now-btn', 'book'], ['details-btn', 'details'], ['type-btn', 'type'], ['settings-btn', 'settings'], ['dict-btn', 'dicts']]) if (id !== 'now-btn' || m === mode || m === 'index') $(id).setAttribute('aria-pressed', String(m === mode));
    return this.panelBody;
  }

  closePanel() {
    const was = this.panelMode;
    if (this.panel.contains(document.activeElement)) document.activeElement.blur(); // (a name being typed is kept)
    this.fecharBusca();
    this.panel.hidden = true;
    this.panelMode = null;
    if (this.opener && this.app.tabbing && this.opener.isConnected) this.opener.focus();
    this.opener = null;
    if (was === 'book') {
      this.app.reader.forgetThumbs();
      this.syncFinder();
    }
    if (was === 'dicts') this.app.lexicon.rest();
    for (const id of ['now-btn', 'details-btn', 'type-btn', 'settings-btn', 'dict-btn']) $(id).setAttribute('aria-pressed', 'false');
  }

  // ------------------------------------------------------------------ every book
  /** Tap one to go to it. With the ticks: tap several (or tick them all), and the bin takes them. */
  openIndex(tirar = false) {
    const app = this.app;
    const metas = app.sortedMetas();
    const cur = app.currentMeta();
    const body = this.openPanel(
      'index',
      books(metas.length),
      `<div id="leva-fora" hidden><button type="button" class="btn" data-act="all"></button><label class="btn onto" title="${tr('Put the ticked books on a shelf')}">${ICON.shelf}<select id="f-onto" aria-label="${tr('Put the ticked books on a shelf')}"></select></label><button type="button" class="btn red" data-act="delete"></button></div>
       <ul class="rows books" id="found-folders" hidden></ul>
       <ul class="rows books" id="all-books">${metas
         .map((m) => {
           const s = spineSize(app, m);
           const p = read(m);
           return `<li><button type="button" data-id="${esc(m.id)}" class="${cur && cur.id === m.id ? 'here' : ''}"><span class="tick" aria-hidden="true">${ICON.check}</span><span class="sp" aria-hidden="true"><i class="cloth" data-kind="${bindingKind(m.look)}" style="--w:${s.w};--h:${s.h};--c:${m.look.cloth}"></i></span><span class="w"><b>${esc(m.title)}</b>${m.author ? `<small>${esc(m.author)}</small>` : ''}</span>${p ? `<span class="ring" style="--p:${p}" role="img" aria-label="${tr('{0} percent read', p)}"></span>` : ''}</button></li>`;
         })
         .join('')}</ul>
       <section id="no-texto" hidden><h3>${tr('In the text')}</h3><div></div><footer class="quiet"></footer></section>`,
      `${field('f-books', tr('Search your books'))}<button type="button" class="ib" data-act="select" aria-label="${tr('Tick several')}" title="${tr('Tick several')}" aria-pressed="false">${ICON.select}</button>`,
    );
    this.anew = () => {
      const words = $('f-books')?.value;
      this.openIndex();
      if (words && $('f-books')) ($('f-books').value = words), $('f-books').dispatchEvent(new Event('input'));
    };
    const list = body.querySelector('#all-books');
    const here = list.querySelector('.here');
    if (here) here.scrollIntoView({ block: 'center' });

    const find = $('f-books');
    if (find) {
      clearing(find);
      const shelfOf = new Map(app.shelves.map((s) => [s.id, s.name]));
      const its = new Map(
        metas.map((m) => {
          const at = shelfOf.has(m.shelf) ? [shelfOf.get(m.shelf), ...partsOf(m.section).map(bare)] : [];
          return [m.id, { own: fold(`${m.title} ${m.author || ''}`).f, place: fold(at.join(' ')).f, said: way(at) }];
        }),
      );
      const all = app.shelves.flatMap((s) => [
        { s, path: [], name: s.name, above: '', count: metas.filter((m) => m.shelf === s.id).length },
        ...folders(metas, s.id, s.made).map((x) => ({ s, path: x.path, name: bare(x.name), above: way([s.name, ...x.path.slice(0, -1).map(bare)]), count: x.count })),
      ]).map((x) => ({ ...x, f: fold(x.name).f }));
      body.querySelector('#found-folders').addEventListener('click', (e) => {
        const b = e.target.closest('[data-folder]');
        if (!b) return;
        const { s, path } = all[+b.dataset.folder];
        this.closePanel();
        if (app.reader.isOpen) return void app.openBookById(metas.find((m) => m.shelf === s.id && within(partsOf(m.section), path)).id);
        app.goToFolder(s.id, path);
      });
      let nomes = '';
      find.addEventListener('input', () => {
        const words = fold(find.value).f.split(' ').filter(Boolean);
        let n = 0;
        for (const b of list.querySelectorAll('[data-id]')) {
          const { own, place, said } = its.get(b.dataset.id);
          const hit = words.every((w) => own.includes(w) || place.includes(w));
          b.parentElement.hidden = !hit;
          n += hit;
          // (where it stands is always said; found by that, it is said instead of who wrote it)
          const tell = hit && words.length > 0 && !!said;
          const p = b.querySelector('.place');
          if (tell && !p) b.querySelector('.w').append(Object.assign(document.createElement('small'), { className: 'place', textContent: said }));
          else if (!tell && p) p.remove();
          for (const x of b.querySelectorAll('small:not(.place)')) x.hidden = tell && !words.every((w) => own.includes(w));
        }
        // … and the folders that are called so: a tap goes there
        const found = words.length ? all.filter((x) => words.every((w) => x.f.includes(w))).slice(0, 6) : [];
        const box = body.querySelector('#found-folders');
        box.hidden = !found.length;
        box.innerHTML = found.map((x) => `<li><button type="button" data-folder="${all.indexOf(x)}"><span class="sp" aria-hidden="true">${ICON.shelf}</span><span class="w"><b>${esc(x.name)}</b>${x.above ? `<small>${esc(x.above)}</small>` : ''}</span><span class="n">${x.count}</span></button></li>`).join('');
        nomes = words.length ? n : '';
        this.panel.querySelector('.find .n').textContent = nomes;
        sync();
        clearTimeout(this.buscaT);
        this.buscaT = setTimeout(() => this.buscarNoTexto(find.value.trim(), metas, () => nomes), 250);
      });
      typing(find, () => {
        const b = [...list.querySelectorAll('[data-id]')].find((x) => !x.parentElement.hidden);
        const t = body.querySelector('#no-texto [data-hit]');
        if (b && !on()) b.click();
        else if (t && !on()) t.click();
        else find.blur();
      });
    }
    const picked = new Set();
    const act = (a) => this.panel.querySelector(`[data-act="${a}"]`);
    const on = () => list.classList.contains('selecting');
    // (depois de uma busca: só os que ela deixou)
    const vistos = () => [...list.querySelectorAll('[data-id]')].filter((b) => !b.parentElement.hidden).map((b) => b.dataset.id);
    const todos = () => {
      const v = vistos();
      return v.length > 0 && v.every((id) => picked.has(id));
    };
    const sync = () => {
      this.tirando = on();
      act('select').setAttribute('aria-pressed', String(on()));
      $('leva-fora').hidden = !on();
      act('all').textContent = todos() ? tr('None of them') : tr('All {0}', vistos().length);
      act('delete').disabled = $('f-onto').disabled = !picked.size;
      act('delete').innerHTML = `${ICON.trash}<span>${picked.size === 1 ? tr('Remove 1 book') : picked.size ? tr('Remove {0} books', picked.size) : tr('Remove')}</span>`;
      list.querySelectorAll('[data-id]').forEach((b) => {
        b.parentElement.classList.toggle('picked', picked.has(b.dataset.id));
        if (on()) b.setAttribute('aria-pressed', String(picked.has(b.dataset.id)));
        else b.removeAttribute('aria-pressed');
      });
    };
    const marcar = (id, sim) => (sim ? picked.add(id) : picked.delete(id));
    act('select').addEventListener('click', () => {
      list.classList.toggle('selecting');
      picked.clear();
      sync();
    });
    act('all').addEventListener('click', () => {
      const sim = !todos();
      for (const id of vistos()) marcar(id, sim);
      sync();
    });
    const onto = $('f-onto');
    onto.innerHTML = `<option value="" selected disabled hidden></option>${app.shelves.map((s) => `<option value="${esc(s.id)}">${esc(s.name)}</option>`).join('')}<option value="__new">${tr('New shelf')}</option><option value="__none">${tr('On no shelf')}</option>`;
    onto.addEventListener('change', () => {
      const v = onto.value;
      const some = metas.filter((m) => picked.has(m.id));
      const s = v === '__new' ? app.createShelf('') : null;
      this.closePanel();
      app.shelve(some, s ? s.id : v === '__none' ? null : v);
      if (s) this.openShelfPanel({ shelfId: s.id, label: s.name }); // (to give it its name)
    });
    // (sem perguntar: o aviso que vem oferece desfazer)
    act('delete').addEventListener('click', () => {
      const gone = metas.filter((m) => picked.has(m.id));
      this.closePanel();
      app.removeBooks(gone);
    });
    // marcar vários: arrastar o mouse por cima, ou Shift do último ao de agora
    let ultimo = null;
    let pincel = null; // o que o mouse, apertado, vai fazendo por onde passa
    let doRato = false;
    const um = (id, faixa) => {
      const sim = !picked.has(id);
      const v = vistos();
      const [a, b] = [v.indexOf(ultimo), v.indexOf(id)];
      if (faixa && a >= 0) for (const x of v.slice(Math.min(a, b), Math.max(a, b) + 1)) marcar(x, true);
      else marcar(id, sim);
      ultimo = id;
      sync();
      return picked.has(id);
    };
    list.addEventListener('pointerdown', (e) => {
      const b = e.target.closest('[data-id]');
      doRato = false;
      if (!b || !on() || e.pointerType !== 'mouse' || e.button) return;
      doRato = true;
      pincel = um(b.dataset.id, e.shiftKey);
      e.preventDefault();
    });
    list.addEventListener('pointerover', (e) => {
      if (pincel === null) return;
      if (!(e.buttons & 1)) return void (pincel = null);
      const b = e.target.closest('[data-id]');
      if (!b || picked.has(b.dataset.id) === pincel) return;
      marcar(b.dataset.id, pincel);
      ultimo = b.dataset.id;
      sync();
    });
    list.addEventListener('dragstart', (e) => e.preventDefault());
    list.addEventListener('click', (e) => {
      const b = e.target.closest('[data-id]');
      pincel = null;
      if (!b) return;
      const { id } = b.dataset;
      if (on()) {
        if (!doRato) um(id, e.shiftKey);
        doRato = false;
        return;
      }
      this.closePanel();
      if (app.reader.isOpen) app.openBookById(id);
      else if (!app.bookcase.find({ id })) app.selectBook(id); // (before the bookcase, you are shown where it stands)
    });
    if (tirar) list.classList.add('selecting');
    sync();
  }

  // ------------------------------------------------------------------ … and in the text of them all
  /** What is typed over the shelf, looked for in the books' text too (buscatudo.js). nomes(): how many are called so. */
  buscarNoTexto(q, metas, nomes) {
    const sec = $('no-texto');
    if (!sec || (!this.busca && !basta(q))) return;
    const [, lista, pe] = sec.children;
    const POUCOS = 3;
    let total = 0;
    const linha = (m, nums, h) =>
      `<li><button type="button" data-hit="${esc(m.id)}" data-n="${h.n}" data-a="${h.a}"><span class="w">… ${esc(h.round[0])}<b>${esc(h.round[1])}</b>${esc(h.round[2])} …</span><span class="n">${esc(nums.name(h.n))}</span></button></li>`;
    const partes = {
      novo: () => {
        lista.textContent = '';
        total = 0;
      },
      achou: (m, { n, hits }) => {
        total += n;
        const nums = new Numbers(m);
        const s = spineSize(this.app, m);
        const el = document.createElement('div');
        el.innerHTML = `<ul class="rows books"><li><button type="button" data-hit="${esc(m.id)}" data-n="${hits[0].n}" data-a="${hits[0].a}"><span class="sp" aria-hidden="true"><i class="cloth" data-kind="${bindingKind(m.look)}" style="--w:${s.w};--h:${s.h};--c:${m.look.cloth}"></i></span><span class="w"><b>${esc(m.title)}</b>${m.author ? `<small>${esc(m.author)}</small>` : ''}</span><span class="n">${n}</span></button></li></ul><ul class="rows finds">${hits.slice(0, POUCOS).map((h) => linha(m, nums, h)).join('')}${n > POUCOS ? `<li><button type="button" class="outros">${tr('{0} more in this book', n - POUCOS)}</button></li>` : ''}</ul>`;
        el.querySelector('.outros')?.addEventListener('click', (e) => {
          const li = e.currentTarget.parentElement;
          li.insertAdjacentHTML('beforebegin', hits.slice(POUCOS).map((h) => linha(m, nums, h)).join(''));
          if (n > hits.length) li.innerHTML = `<p class="quiet">${tr('Open the book to go through the other {0}.', n - hits.length)}</p>`;
          else li.remove();
        });
        lista.append(el);
      },
      andou: () => {
        const b = this.busca;
        if (!b) return; // (fechada)
        sec.hidden = !b.q;
        this.panel.querySelector('.find .n').textContent = (b.q && total) || nomes();
        const lendo = b.lidos < b.total;
        const ditos = [
          b.passou && !lendo && !total && tr('Not found in the text of the books.'),
          b.longe.size && tr('Not on this device yet: {0}', b.longe.size),
          b.vazios.size && tr('Scans, without words to search: {0}', b.vazios.size),
          b.falhou.size && tr('Could not be read: {0}', b.falhou.size),
        ].filter(Boolean);
        pe.innerHTML = `${lendo ? `<p>${tr('Reading the books for the first time: {0} of {1}', b.lidos + 1, b.total)}</p><div class="meter"><i style="width:${(100 * b.lidos) / b.total}%"></i></div>` : ''}${ditos.map((x) => `<p>${x}</p>`).join('')}`;
      },
    };
    if (!this.busca) {
      this.busca = new BuscaTudo(metas, {});
      lista.addEventListener('click', (e) => {
        const b = e.target.closest('[data-hit]');
        if (!b) return;
        const { hit, n, a } = b.dataset;
        const { q } = this.busca;
        this.closePanel();
        this.app.openBookById(hit, +n, { q, n: +n, a: +a });
      });
    }
    Object.assign(this.busca, partes).procurar(q);
    partes.andou();
  }

  fecharBusca() {
    clearTimeout(this.buscaT);
    if (this.busca) this.busca.fechar();
    this.busca = null;
  }

  // ------------------------------------------------------------------ one of your shelves
  openShelfPanel(row) {
    const app = this.app;
    if (!row) return;
    const s = app.shelves.find((x) => x.id === row.shelfId);
    if (!s) {
      // the books that stand on no shelf yet: they can be given one
      const body = this.openPanel('shelf', row.label || tr('On no shelf'), `<div class="card with"><input id="f-new" placeholder="${tr('New shelf')}" aria-label="${tr('Name of the new shelf')}" autocomplete="off" enterkeyhint="done"><button type="button" class="ib" data-act="create" aria-label="${tr('Make the shelf')}">${ICON.plus}</button></div>`);
      const f = body.querySelector('#f-new');
      const make = () => {
        const v = f.value.trim();
        if (!v) return f.focus();
        const made = app.createShelf(v);
        this.openShelfPanel({ shelfId: made.id, label: made.name });
      };
      body.querySelector('[data-act="create"]').addEventListener('click', make);
      typing(f, make);
      return;
    }
    const tree = folders(app.metas, s.id, s.made);
    const nameOf = (id) => (app.shelves.find((x) => x.id === id) || {}).name || '';
    const body = this.openPanel(
      'shelf',
      s.name,
      `<section><div class="card"><input id="f-shelf-name" value="${esc(s.name)}" aria-label="${tr("The shelf's name")}" autocomplete="off" enterkeyhint="done"></div></section>
       ${tree.length ? `<section><h3>${tr('Folders')}</h3><div class="card tree">${tree.map((x, k) => `<div class="branch" style="--d:${x.depth}"><input data-k="${k}" value="${esc(x.name)}" placeholder="–" aria-label="${tr('{0}: its name', esc(x.path.join(', ')))}" autocomplete="off" enterkeyhint="done"><button type="button" class="n" data-go="${k}" aria-label="${tr('Go to {0}', esc(x.name))}">${x.count}${ICON.right}</button></div>`).join('')}</div></section>` : ''}
       <section><ul class="rows checks">${[...app.metas]
         .sort(byTitle)
         .map((m) => `<li><label><input type="checkbox" data-id="${esc(m.id)}"${m.shelf === s.id ? ' checked' : ''}><span class="tick" aria-hidden="true">${ICON.check}</span><span class="w">${esc(m.title)}</span>${m.shelf && m.shelf !== s.id ? `<span class="n">${esc(nameOf(m.shelf))}</span>` : ''}</label></li>`)
         .join('')}</ul></section>
       <section>${binRow('shelf', tr('Remove the shelf; its books stay'), tr('Remove the shelf'))}</section>`,
    );
    this.anew = () => (app.shelfOf(s.id) ? this.openShelfPanel({ shelfId: s.id, label: s.name }) : this.closePanel());
    body.querySelectorAll('[data-k]').forEach((f) => {
      typing(f);
      f.addEventListener('change', async () => {
        const at = body.scrollTop;
        await app.renameFolder(s.id, tree[+f.dataset.k].path, f.value);
        this.openShelfPanel(row);
        this.panelBody.scrollTop = at;
      });
    });
    body.querySelectorAll('[data-go]').forEach((b) =>
      b.addEventListener('click', () => {
        this.closePanel();
        app.goToFolder(s.id, tree[+b.dataset.go].path);
      }),
    );
    const name = body.querySelector('#f-shelf-name');
    typing(name);
    name.addEventListener('change', () => {
      app.renameShelf(s.id, name.value);
      $('panel-name').textContent = s.name;
    });
    body.querySelectorAll('[type="checkbox"]').forEach((c) =>
      c.addEventListener('change', async () => {
        const m = app.metas.find((x) => x.id === c.dataset.id);
        if (!m) return;
        await app.setBookShelf(m, c.checked ? s.id : null);
        const n = c.parentElement.querySelector('.n');
        if (n) n.remove();
      }),
    );
    ask(body, 'shelf', async () => {
      this.closePanel();
      await app.deleteShelf(s.id);
    });
  }

  // ------------------------------------------------------------------ settings
  openSettings(tab = 'app') {
    const app = this.app;
    const body = this.openPanel(
      'settings',
      tr('Settings'),
      `<div class="seg" role="tablist"><button type="button" role="tab" data-tab="app" aria-label="${tr('Settings')}">${ICON.settings}</button><button type="button" role="tab" data-tab="help" aria-label="${tr('How to')}">${ICON.help}</button></div>
       <div data-pane="app">
         <section><h3>${tr('Language')}</h3><div class="seg" id="st-lang" role="radiogroup" aria-label="${tr('Language')}">${LANGS.map((l) => `<button type="button" role="radio" lang="${l.id}" data-lang="${l.id}" aria-checked="${l.id === LANG}">${l.name}</button>`).join('')}</div></section>
         <section><h3>${tr('Paper')}</h3><div id="pe-lib"></div></section>
         <section><div class="line"><span>${tr('Wears as you read')}</span><button type="button" class="switch" id="st-wear" role="switch" aria-checked="${app.livingWear}" aria-label="${tr('Books wear as you read them')}"></button></div>
         <div class="line"><span>${tr('Strong shine-through')}</span><button type="button" class="switch" id="st-through" role="switch" aria-checked="${app.strongThrough}" aria-label="${tr('The other side’s print shows through more strongly')}"></button></div></section>
         <section id="st-ia"></section>
         <section><h3>${tr('New books')}</h3><div class="kinds" id="st-bind" role="radiogroup" aria-label="${tr('Binding for new books')}">${this.kinds(defaultBinding(), '#6b2238')}</div></section>
         <section><div class="line"><span>Google Drive</span><button type="button" class="switch" id="st-drive" role="switch" aria-checked="${app.sync.on}" aria-label="${tr('Keep the library in your Google Drive, on all your devices')}"></button></div><p class="quiet" id="st-synced" role="status"></p></section>
         <section><div class="line"><span>${tr('Storage')}</span><span class="quiet" id="st-storage"></span></div><div class="meter"><i id="st-bar"></i></div><div class="line" style="margin-top:6px"><span>${tr('Backup')}</span><span style="display:flex"><button type="button" class="ib" id="st-save" aria-label="${tr('Save everything in one file')}" title="${tr('Save everything in one file')}"${app.metas.length ? '' : ' disabled'}>${ICON.keep}</button><button type="button" class="ib" id="st-back" aria-label="${tr('Bring a backup back')}" title="${tr('Bring a backup back')}">${ICON.bring}</button></span></div><p class="quiet" id="st-keep" hidden>${tr('Add Folio to the Home Screen to keep your books safe.')}</p></section>
       </div>
       <div data-pane="help">${HOW}</div>`,
    );
    this.tabs(body, tab);
    this.mountPaperEditor(body.querySelector('#pe-lib'), app.libraryPaper, (st, final) => app.setLibraryPaper(st, { final }));
    for (const b of body.querySelectorAll('[data-lang]')) b.addEventListener('click', () => setLang(b.dataset.lang));
    this.fillIa(body.querySelector('#st-ia'));
    const wear = body.querySelector('#st-wear');
    wear.addEventListener('click', () => {
      app.setLivingWear(!app.livingWear);
      wear.setAttribute('aria-checked', String(app.livingWear));
    });
    const through = body.querySelector('#st-through');
    through.addEventListener('click', () => {
      app.setStrongThrough(!app.strongThrough);
      through.setAttribute('aria-checked', String(app.strongThrough));
    });
    const drive = body.querySelector('#st-drive');
    const synced = body.querySelector('#st-synced');
    const { sync } = app;
    sync.onSay = () => {
      drive.setAttribute('aria-checked', String(sync.on));
      synced.textContent = sync.said;
      synced.hidden = !sync.said;
    };
    sync.onSay();
    drive.addEventListener('click', () => sync.turn(!sync.on).then(sync.onSay));
    body.querySelector('#st-save').addEventListener('click', () => app.backUp());
    body.querySelector('#st-back').addEventListener('click', () => $('backup-input').click());
    const bind = body.querySelector('#st-bind');
    bind.addEventListener('click', (e) => {
      const b = e.target.closest('[data-material]');
      if (!b) return;
      setDefaultBinding(b.dataset.material);
      choose(bind, 'material', b.dataset.material);
    });
    const { storage } = navigator;
    Promise.all([estimate(), storage && storage.persisted ? storage.persisted() : null])
      .then(([est, kept]) => {
        if (est && est.usage != null) {
          body.querySelector('#st-storage').textContent = est.quota ? tr('{0} of {1}', bytes(est.usage), bytes(est.quota)) : bytes(est.usage);
          if (est.quota) body.querySelector('#st-bar').style.width = `${Math.max(1, (100 * est.usage) / est.quota).toFixed(1)}%`;
        }
        // (the one thing that has to be said: the browser may clear it all unless the app is on the Home Screen)
        body.querySelector('#st-keep').hidden = isApp() || kept !== false; // (the app's own store isn't cleared behind your back)
      })
      .catch(() => {});
  }

  tabs(body, tab, then) {
    const show = (t) => {
      choose(body, 'tab', t, 'aria-selected');
      body.querySelectorAll('[data-pane]').forEach((p) => (p.hidden = p.dataset.pane !== t));
      if (then) then(t);
    };
    body.querySelectorAll('[data-tab]').forEach((b) => b.addEventListener('click', () => show(b.dataset.tab)));
    show(tab);
  }

  kinds(now, cloth) {
    return Object.entries(BINDINGS)
      .filter(([, b]) => !b.wrap)
      .map(([k, b]) => `<button type="button" role="radio" class="pic cloth" data-material="${k}" data-kind="${k}" style="--c:${cloth}" aria-checked="${k === now}" aria-label="${b.label}" title="${b.label}"></button>`)
      .join('');
  }

  // ------------------------------------------------------------------ paper
  /**
   * What a book is printed on, for the library (Settings) or one book (its details): the sheet, then what may be changed
   * about it. onChange(settings, final): final=false while a slider moves (an open book shows it at once).
   */
  mountPaperEditor(host, settings, onChange, more = null) {
    const all = [...new Set([...(more ? [more] : []), ...PAPER_ORDER, 'parchment', 'papyrus'])]; // (what its style is written on, papyrus say)
    const s = fullSettings(settings);
    const own = fullSettings({ type: s.type });
    // weight on a logarithmic scale (20 … 300 g/m²), the rest 0 … 1
    const [g0, g1] = GSM_RANGE;
    const pos = (k, v) => (k === 'gsm' ? Math.log(v / g0) / Math.log(g1 / g0) : v);
    const val = (k, p) => (k === 'gsm' ? Math.round(g0 * Math.pow(g1 / g0, p)) : Math.round(p * 100) / 100);
    const said = (k) => (k === 'gsm' ? `${Math.round(s.gsm)} g` : '');
    const row = (k, name) => slider({ k, min: 0, max: 1, step: 0.005, value: pos(k, s[k]), name, from: `<span>${name}</span>`, to: `<span data-v="${k}">${said(k)}</span>` }).replace('</span><span data-v', `<i style="left:calc(13px + (100% - 26px) * ${pos(k, own[k]).toFixed(4)})"></i></span><span data-v`);
    host.innerHTML = `<div class="papers" role="radiogroup" aria-label="${tr('Paper')}">${all.map((k) => `<button type="button" role="radio" data-ptype="${k}" aria-checked="${k === s.type}"><span class="pic" style="${PAPER_ORDER.includes(k) ? tile('papers', PAPER_ORDER.indexOf(k), PAPER_ORDER.length) : tile('skins', SKIN_TILES.indexOf(k), SKIN_TILES.length).replace(/100%;/, 'auto;')}"></span><small>${PAPER_TYPES[k].label}</small></button>`).join('')}
      <button type="button" class="ib" data-act="pe-reset" aria-label="${tr('{0} as it came', esc(PAPER_TYPES[s.type].label))}" title="${tr('{0} as it came', esc(PAPER_TYPES[s.type].label))}" style="justify-self:center;align-self:center">${ICON.reset}</button></div>
      ${row('gsm', tr('Weight'))}${row('surface', tr('Tooth'))}${row('sheen', tr('Sheen'))}${row('shade', tr('Shade'))}${row('age', tr('Age'))}${row('wear', tr('Wear'))}${row('rasgos', tr('Tears'))}${row('queimado', tr('Burnt'))}`;
    host.querySelectorAll('input[type="range"]').forEach((f) => {
      const { k } = f.dataset;
      f.addEventListener('input', () => {
        s[k] = val(k, parseFloat(f.value));
        // close to the paper's own value it falls into place, so that is easy to find again
        if (Math.abs(parseFloat(f.value) - pos(k, own[k])) < 0.012) s[k] = own[k];
        fill(f);
        host.querySelector(`[data-v="${k}"]`).textContent = said(k);
        onChange({ ...s }, false);
      });
      f.addEventListener('change', () => onChange({ ...s }, true));
    });
    const next = (st) => {
      this.mountPaperEditor(host, st, onChange, more);
      onChange(fullSettings(st), true);
    };
    host.querySelectorAll('[data-ptype]').forEach((b) =>
      b.addEventListener('click', () => {
        // another sheet comes with its own weight, tooth, sheen and shade; the book's age and wear stay
        if (b.dataset.ptype !== s.type) next({ type: b.dataset.ptype, age: s.age, wear: s.wear, rasgos: s.rasgos, queimado: s.queimado });
      }),
    );
    host.querySelector('[data-act="pe-reset"]').addEventListener('click', () => next({ type: s.type }));
  }

  // ------------------------------------------------------------------ one book
  async openDetails(meta) {
    if (!meta) return;
    const app = this.app;
    const reading = app.reader.isOpen && app.reader.meta && app.reader.meta.id === meta.id;
    const spread = reading ? app.reader.s : meta.spread || 0;
    const page = pageOf(fromOf(meta), meta.pages, spread);
    // (an open book has its contents and notes in a panel of their own: ui-book.js)
    const outline = reading ? [] : (meta.outline || []).slice(0, 400);
    let here = -1;
    outline.forEach((o, i) => o.page && o.page <= page + 1 && (here = i));
    const flags = reading ? [] : flagsOf(meta);
    const nums = new Numbers(meta);
    const { look } = meta;
    const go = spread ? tr('Go on reading at page {0}', esc(nums.name(page))) : tr('Open the book');

    const body = this.openPanel(
      'details',
      '',
      `<div class="this-book"><div id="d-cover"></div><div><h1>${esc(meta.title)}</h1>${meta.author ? `<p>${esc(meta.author)}</p>` : ''}</div></div>
       <div class="goon">${reading ? '' : `<button type="button" class="btn main" data-act="open" aria-label="${go}" title="${go}">${ICON.open}${spread ? esc(nums.name(page)) : ''}</button>`}<div class="meter"><i style="width:${read({ ...meta, spread })}%"></i></div><span class="quiet">${reading ? `${esc(nums.name(page))} / ` : ''}${reading ? esc(nums.name(meta.pages)) : meta.pages}</span></div>
       <div class="seg" role="tablist" style="margin-top:22px"${reading ? ' hidden' : ''}><button type="button" role="tab" data-tab="reading" aria-label="${tr('Contents and marks')}" title="${tr('Contents and marks')}">${ICON.index}</button><button type="button" role="tab" data-tab="book" aria-label="${tr('The book itself')}" title="${tr('The book itself')}">${ICON.book}</button></div>
       <div data-pane="reading">
         <section id="d-flags"${flags.length ? '' : ' hidden'}><div class="chips">${flags.map((f) => `<button type="button" class="strip" data-page="${f.page}" aria-label="${tr('Bookmark, page {0}', esc(f.label))}"><img src="${retrato(f.forma, f.cor)}" alt="">${esc(f.name || f.label)}</button>`).join('')}</div></section>
         <section id="d-marks" hidden></section>
         ${outline.length ? `<section><ul class="rows">${outline.map((o, i) => `<li><button type="button" class="d${Math.min(3, o.depth)}${i === here ? ' here' : ''}" data-page="${o.page || ''}"><span>${esc(o.title)}</span><span class="n">${o.page ? esc(nums.name(o.page)) : ''}</span></button></li>`).join('')}</ul></section>` : ''}
       </div>
       <div data-pane="book">
         <section><div class="card"><input id="f-title" value="${esc(meta.title)}" aria-label="${tr('Title')}" autocomplete="off" enterkeyhint="done"><input id="f-author" value="${esc(meta.author)}" placeholder="${tr('Author')}" aria-label="${tr('Author')}" autocomplete="off" enterkeyhint="done"></div></section>
         <section><div class="card"><div class="line"><input id="f-series" value="${esc(meta.facts?.series?.[0] || '')}" placeholder="${tr('Series')}" aria-label="${tr('Series')}" autocomplete="off" enterkeyhint="done"><input id="f-no" value="${esc(meta.facts?.series?.[1] ?? '')}" placeholder="${tr('No.')}" aria-label="${tr('Its number in the series')}" inputmode="decimal" autocomplete="off" enterkeyhint="done" style="width:76px;flex:none"></div>
           <select id="f-sub" aria-label="${tr('Subject')}"><option value="">${tr('Subject')}</option>${Object.entries(SUBJECTS).map(([k, n]) => [k, tr(n)]).sort((a, b) => a[1].localeCompare(b[1])).map(([k, n]) => `<option value="${k}"${subjectOf(meta) === k ? ' selected' : ''}>${esc(n)}</option>`).join('')}</select></div></section>
         <section><div class="card">
           <select id="f-shelf" aria-label="${tr('Shelf')}"><option value="">${tr('On no shelf')}</option>${app.shelves.map((x) => `<option value="${esc(x.id)}"${meta.shelf === x.id ? ' selected' : ''}>${esc(x.name)}</option>`).join('')}<option value="__new">${tr('New shelf …')}</option></select>
           <input id="f-new-shelf" placeholder="${tr('Its name')}" aria-label="${tr('Name of the new shelf')}" autocomplete="off" enterkeyhint="done" hidden>
           <input id="f-section" value="${esc(meta.section || '')}" placeholder="${tr('Section')}" aria-label="${tr('Section')}" autocomplete="off" enterkeyhint="done" list="f-sections"${meta.shelf ? '' : ' hidden'}>
           <datalist id="f-sections">${sectionsOf(app.metas, meta.shelf).map((x) => `<option value="${esc(x)}">`).join('')}</datalist></div></section>
         <section><div class="cloths" role="radiogroup" aria-label="${tr('Colour')}">${this.clothTiles(look)}</div></section>
         <section><div class="kinds" role="radiogroup" aria-label="${tr('Bound in')}">${this.kinds(bindingKind(look), look.cloth)}<div class="confirm" data-ask="material-all"><button type="button" class="btn" data-act="material-all">${tr('All books')}</button><button type="button" class="btn" data-act="material-all-yes" aria-label="${tr('Bind all books like this')}" title="${tr('Bind all books like this')}" hidden>${ICON.check}</button><button type="button" class="btn" data-act="material-all-no" aria-label="${tr('Leave them')}" hidden>${ICON.close}</button></div></div></section>
         <section><div class="covers" id="d-covers"></div></section>
         ${meta.text ? `<section><button type="button" class="more" data-act="type">${ICON.type}<span>${tr('Type')}</span>${ICON.right}</button></section>` : ''}
         ${meta.text ? '' : `<section><h3>${tr('Scan')}</h3><div class="line"><span>${tr('Clean shadows and edges')}</span><button type="button" class="switch" role="switch" id="es-limpa" aria-checked="${!!(meta.escan && meta.escan.limpa)}" aria-label="${tr('Clean shadows and edges')}"></button></div><div class="line"><span>${tr('Split double pages')}</span><button type="button" class="switch" role="switch" id="es-dupla" aria-checked="${!!(meta.escan && meta.escan.dupla)}" aria-label="${tr('Split double pages')}"></button></div></section>
         <section><h3>${tr('Reading|way')}</h3><div class="line"><span>${tr('From right to left')}</span><button type="button" class="switch" role="switch" id="es-avesso" aria-checked="${!!meta.rtl}" aria-label="${tr('From right to left')}"></button></div></section>`}
         <section><h3>${tr('Paper')}</h3><div id="pe-book"></div><button type="button" class="btn" data-act="paper-lib"${meta.paper || meta.estreia ? '' : ' hidden'}>${tr('Like the others')}</button></section>
         <section><p class="quiet">${esc(meta.fileName || '')}<br>${tr('{0}, {1} pages', bytes(meta.size), meta.turned || meta.pages)}</p>
           <div class="confirm" style="margin-top:12px"><button type="button" class="btn" data-act="export" aria-label="${tr('Export the PDF with its marks')}" title="${tr('Export the PDF with its marks')}" style="flex:1">${ICON.share}</button><div style="flex:1">${binRow('remove', tr('Remove the book'), tr('Remove it, with its marks'))}</div></div></section>
       </div>`,
    );
    $('panel-name').textContent = meta.title;
    const q = (sel) => body.querySelector(sel);
    const still = () => this.panelMode === 'details' && body.contains(cover);
    const cover = q('#d-cover');
    const showCover = async () => {
      const c = await coverPic(app, meta, meta.look, 116);
      if (still()) cover.replaceChildren(c);
    };
    showCover();
    let made = false;
    this.tabs(body, reading ? 'book' : this.detailsTab || 'reading', (t) => {
      if (!reading) this.detailsTab = t;
      if (t === 'book' && !made) {
        made = true;
        this.bookLooks(meta, body, showCover);
      }
    });

    if (!reading)
      q('[data-act="open"]').addEventListener('click', () => {
        this.closePanel();
        app.openBookById(meta.id);
      });
    body.addEventListener('click', this.goPage ??= (e) => {
      const b = e.target.closest('[data-page]');
      const p = b && parseInt(b.dataset.page, 10);
      if (!p) return;
      this.closePanel();
      app.openBookById(this.detailsOf, p);
    });
    this.detailsOf = meta.id;
    this.anew = () => {
      const m = app.metas.find((x) => x.id === meta.id);
      return m ? this.openDetails(m) : this.closePanel();
    };

    for (const k of ['limpa', 'dupla', 'avesso']) {
      const b = q(`#es-${k}`);
      if (!b) continue;
      b.addEventListener('click', async () => {
        const on = b.getAttribute('aria-checked') !== 'true';
        b.setAttribute('aria-checked', String(on));
        b.disabled = true;
        this.toast(tr('Preparing the pages'), 60000);
        try {
          await app.mudarEscan(meta.id, { [k]: on });
          this.hideToast();
        } catch (e) {
          console.error(tr('scan'), e);
          b.setAttribute('aria-checked', String(!on));
          this.toast(tr('Could not change the pages: ') + e.message, 6000);
        }
        b.disabled = false;
      });
    }
    const saveText = () => {
      const t = q('#f-title').value.trim();
      const a = q('#f-author').value.trim();
      if (!((t && t !== meta.title) || a !== (meta.author || ''))) return;
      app.renameBook(meta, t || meta.title, a);
      q('h1').textContent = meta.title;
      showCover();
      this.syncName();
    };
    for (const id of ['#f-title', '#f-author']) {
      q(id).addEventListener('change', saveText);
      typing(q(id));
    }
    // (what you say of a book counts more than what anybody else does: facts.js)
    const tell = () => app.tellOf(meta, { series: q('#f-series').value.trim() ? [q('#f-series').value.trim(), parseFloat(q('#f-no').value.replace(',', '.')) || null] : null, sub: q('#f-sub').value || null });
    for (const id of ['#f-series', '#f-no']) (q(id).addEventListener('change', tell), typing(q(id)));
    q('#f-sub').addEventListener('change', tell);
    const sel = q('#f-shelf');
    const sec = q('#f-section');
    sel.addEventListener('change', async () => {
      const fresh = sel.value === '__new';
      q('#f-new-shelf').hidden = !fresh;
      if (fresh) return q('#f-new-shelf').focus();
      await app.setBookShelf(meta, sel.value || null);
      sec.hidden = !meta.shelf;
      sec.value = meta.section || '';
      q('#f-sections').innerHTML = sectionsOf(app.metas, meta.shelf).map((x) => `<option value="${esc(x)}">`).join('');
    });
    typing(q('#f-new-shelf'), async () => {
      const v = q('#f-new-shelf').value.trim();
      if (!v) return;
      await app.setBookShelf(meta, app.createShelf(v).id);
      this.openDetails(meta);
    });
    typing(sec);
    sec.addEventListener('change', async () => {
      await app.setBookSection(meta, sec.value);
      sec.value = meta.section || ''; // (what is kept is what is seen)
    });
    if (meta.text) q('[data-act="type"]').addEventListener('click', () => this.openType(meta));
    q('[data-act="export"]').addEventListener('click', () => app.exportBook(meta));
    const rtl = q('#d-rtl');
    if (rtl) rtl.addEventListener('click', async () => {
      if (rtl.disabled) return;
      rtl.disabled = true;
      rtl.setAttribute('aria-checked', String(rtl.getAttribute('aria-checked') !== 'true'));
      await app.turnBook(meta.id);
      rtl.disabled = false;
    });
    ask(body, 'remove', () => {
      this.closePanel();
      app.removeBook(meta);
    });

    // the pages you wrote on
    if (reading) return;
    const marks = await store.getMarks(meta.id);
    if (!still()) return;
    const on = [...marks.keys()].filter((p) => marks.get(p).length).sort((a, b) => a - b);
    const box = q('#d-marks');
    box.hidden = !on.length;
    box.innerHTML = `<div class="chips"><span style="align-self:center;color:var(--text2)">${ICON.mark}</span>${on.slice(0, 300).map((p) => `<button type="button" data-page="${p}" aria-label="${tr('Your marks on page {0}', esc(nums.name(p)))}">${esc(nums.name(p))}</button>`).join('')}</div>`;
  }

  /** The colours a binding comes in; one of its own stands first. */
  clothTiles(look) {
    const cloths = [...new Set([look.first, look.cloth])].filter((c) => c && !CLOTHS.includes(c)).concat(CLOTHS);
    return cloths.map((c) => `<button type="button" role="radio" class="pic cloth" data-cloth="${c}" data-kind="${bindingKind(look)}" style="--c:${c}" aria-checked="${c === look.cloth}" aria-label="${CLOTH_NAMES[c] || tr('Its own colour')}" title="${CLOTH_NAMES[c] || tr('Its own colour')}"></button>`).join('');
  }
  cloths(box, look) {
    box.innerHTML = this.clothTiles(look);
  }

  /** How it is bound and what it is printed on. */
  bookLooks(meta, body, showCover) {
    const app = this.app;
    const q = (sel) => body.querySelector(sel);
    const box = q('#d-covers');
    let turn = 0;
    // its covers (the PDF's first page, a stamped one, a picture of yours), and its spine in the three ways there are
    const covers = async () => {
      const t = ++turn;
      const { look } = meta;
      const pics = [];
      for (const [mode, name] of [['image', meta.text ? tr('Its own cover') : tr("The PDF's first page")], ['cloth', tr('Stamped')]]) pics.push([`data-cover="${mode}"`, name, look.coverMode === mode, await coverPic(app, meta, { ...look, coverMode: mode }, 104)]);
      const own = await store.getOwnCover(meta.id).catch(() => null);
      const place = document.createElement('span');
      if (own) place.append(await coverPic(app, meta, { ...look, coverMode: 'own' }, 104));
      else place.style.width = pics[1][3].style.width;
      place.insertAdjacentHTML('beforeend', ICON.picture);
      pics.push([`data-cover="own" class="own${own ? '' : ' empty'}"`, tr('A picture of your own'), look.coverMode === 'own', place]);
      for (const s of SPINES) pics.push([`data-spine="${s.key}"`, s.label, look.spineStyle === s.key, await spinePic(app, meta, { ...look, spineStyle: s.key }, 104)]);
      if (t !== turn || this.panelMode !== 'details' || !document.contains(box)) return;
      box.replaceChildren(
        ...pics.flatMap(([attr, name, on, pic], i) => {
          const b = document.createElement('div');
          b.innerHTML = `<button type="button" ${attr} aria-pressed="${on}"></button>`;
          const k = b.firstChild;
          nameIt(k, name);
          k.appendChild(pic);
          if (i !== 3) return [k];
          const gap = document.createElement('span');
          gap.className = 'gap';
          return [gap, k];
        }),
      );
    };
    covers();
    const change = (patch) => {
      app.setLook(meta, patch);
      covers();
      showCover();
    };
    box.addEventListener('click', (e) => {
      const b = e.target.closest('button');
      // (yours, for the first time or once more: which picture?)
      if (b && b.dataset.cover === 'own' && (b.classList.contains('empty') || b.getAttribute('aria-pressed') === 'true')) return $('cover-input').click();
      if (b) change(b.dataset.cover ? { coverMode: b.dataset.cover } : { spineStyle: b.dataset.spine });
    });
    $('cover-input').onchange = async (e) => {
      const file = e.target.files[0];
      e.target.value = '';
      if (!file) return;
      try {
        await app.setOwnCover(meta, file);
      } catch {
        this.toast(tr('Can’t read {0}', file.name), 3000);
        return;
      }
      if (this.panelMode !== 'details' || !document.contains(box)) return;
      covers();
      showCover();
      this.cloths(q('.cloths'), meta.look);
      q('.kinds').querySelectorAll('.pic').forEach((x) => x.style.setProperty('--c', meta.look.cloth));
    };
    q('.cloths').addEventListener('click', (e) => {
      const b = e.target.closest('[data-cloth]');
      if (!b) return;
      change({ cloth: b.dataset.cloth });
      choose(q('.cloths'), 'cloth', b.dataset.cloth);
      q('.kinds').querySelectorAll('.pic').forEach((x) => x.style.setProperty('--c', b.dataset.cloth));
    });
    q('.kinds').addEventListener('click', (e) => {
      const b = e.target.closest('[data-material]');
      if (!b) return;
      change({ material: b.dataset.material });
      choose(q('.kinds'), 'material', b.dataset.material);
      q('.cloths').querySelectorAll('.pic').forEach((x) => (x.dataset.kind = b.dataset.material));
    });
    ask(body, 'material-all', (open) => {
      open(false);
      app.setMaterialAll(bindingKind(meta.look));
    });

    // its paper: the library's, until changed here
    const back = q('[data-act="paper-lib"]');
    const own = (st, final) => {
      app.setBookPaper(meta, st, { final });
      back.hidden = false;
    };
    const base = () => papelDe({ ...meta, paper: null }, app.libraryPaper);
    const sheet = meta.text && meta.text.sheet && meta.text.sheet.type;
    this.mountPaperEditor(q('#pe-book'), meta.paper || base(), own, sheet);
    back.addEventListener('click', () => {
      delete meta.estreia;
      app.setBookPaper(meta, null);
      this.mountPaperEditor(q('#pe-book'), base(), own, sheet);
      back.hidden = true;
    });
  }

  onOutline() {
    if (this.panelMode === 'details') this.openDetails(this.app.meantMeta());
  }

  onOpened() {
    this.pokeChrome();
    if (!this.rato) return;
    try {
      if (localStorage.getItem('folio.hint.mesa')) return;
      localStorage.setItem('folio.hint.mesa', '1');
    } catch {
      return;
    }
    this.toast(tr('Mouse to the top or the bottom edge: your tools'), 6500);
  }
}

// ------------------------------------------------------------------ how it is done: each with a small drawing
const draw = (d) => `<svg viewBox="0 0 74 52" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path opacity=".45" d="M37 46c-6-4-17-5-30-3V11c13-2 24-1 30 3 6-4 17-5 30-3v32c-13-2-24-1-30 3zM37 14v32"/>${d}</svg>`;
const tip = (x, y) => `<circle cx="${x}" cy="${y}" r="5" fill="currentColor" stroke="none"/>`;
const HOW = `<section><div class="how">
  ${draw(`${tip(61, 29)}<path d="M53 29H33M38 24l-5 5 5 5"/>`)}<span>${tr('Swipe, tap a side, or take the page by a corner')}</span>
  ${draw(`${tip(37, 27)}<circle cx="37" cy="27" r="9.5"/>`)}<span>${tr('Tap the middle to show or hide the buttons')}</span>
  ${draw(`${tip(28, 34)}${tip(46, 20)}<path d="M23 38l-5 4M51 16l5-4"/>`)}<span>${tr('Pinch, or tap the text twice')}</span>
  ${draw(`<path d="M16 24h12M54 24h12"/><path d="M30 16h22v16H30z" fill="currentColor" fill-opacity=".3" stroke="none"/><path d="M34 24h14"/>${tip(43, 31)}`)}<span>${tr('Hold a word to copy, mark or look it up; draw on for more')}</span>
  ${draw(`<path d="M37 14C42 5 50 2 58 4c-7 7-12 17-21 42"/>${tip(54, 12)}`)}<span>${tr('Touch a page in the air and it stops')}</span>
  ${draw(`<path d="M16 14h34M16 24h34M16 34h20"/><path d="M16 19h34v10H16z" fill="currentColor" fill-opacity=".2" stroke="none"/>${tip(56, 26)}`)}<span>${tr('With reading aloud open, tap a sentence and it goes on from there')}</span>
  ${draw(`<path d="M18 10h30v28H18z"/><path d="M24 18h18M24 25h18M24 32h9"/>${tip(52, 32)}`)}<span>${tr('Hold a word for the dictionary, a note or an explanation')}</span>
  ${draw('<path d="M50 12V3h6v8" fill="var(--flag)" stroke="none"/><path d="M50 12V3h6v8" stroke="var(--flag)"/>')}<span>${tr('Tap a flag, then once more to go there')}</span>
  ${draw('<path d="M17 34c4-6 7-6 9-2s5 1 7-1"/><path d="M33 31l3-6L52 9l4 4-16 16z"/>')}<span>${tr('Hold a tool for its colours and more')}</span>
  ${draw(`<path d="M22 14v22M19 14h6M19 36h6"/><path d="M31 31c3-6 6-6 7-2s4 2 6-2 5-3 6 1 4 1 7-2"/>`)}<span>${tr('Pen in hand, tap the paper and type')}</span>
  ${draw(`<path d="M30 16h9v26h-9z" fill="var(--panel)"/>${tip(34.5, 29)}<path d="M21 29h-7M17 25l-4 4 4 4M48 29h8M53 25l4 4-4 4"/>`)}<span>${tr('Hold a book, a folder’s card or a box, and carry it to its place')}</span>
  ${draw(`<path d="M18 12h40v11H18z" fill="var(--panel)"/><path d="M18 12v32M23 17.5h9"/><path d="M35.5 15v5"/>${tip(52, 30)}`)}<span>${tr('Hold a card, or the bare wood, and let go to write on it')}</span>
  ${draw(`${tip(28, 27)}${tip(46, 27)}<path d="M31 8h11a5 5 0 0 1 0 10h-5M34 4.500l-4 3.500 4 3.500"/>`)}<span>${tr('In the bookcase, tap with two fingers to undo')}</span>
</div></section>
<section class="keys">${[
  ['← →', tr('Page, or book')],
  ['Enter', tr('Open')],
  ['Esc', tr('Close')],
  ['H P G E', tr('Highlighter, pen, pencil, eraser')],
  ['T', tr('Type on the page')],
  [tr('⌘ F'), tr('Search')],
  [tr('⌘ Z'), tr('Undo, on the shelves too; with ⇧, redo')],
  ['B', tr('Bookmark')],
  ['X', tr('Zoomed in: the page beside it')],
  ['R', tr('Back to where you were')],
  ['+ − 0', 'Zoom'],
  ['M', tr('Reading glass')],
  ['V', tr('Read aloud; Space pauses')],
  ['L', tr('Light and room')],
  ['F', tr('Full screen')],
  ['Delete', tr('Remove the book in front')],
]
  .map(([k, w]) => `<kbd>${k}</kbd><span>${w}</span>`)
  .join('')}</section>`;
