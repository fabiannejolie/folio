// The library on all of a person's devices, by way of their own Google Drive (drive.js). There, in a folder "Folio", lies
// every book as the PDF it is, and beside it one file with all Folio knows of it (syncstate.js). A round: see what is on
// Drive, join it with what is here, show the outcome here and put it there. Everything works without, as it always did.
import { notasDe, porNota, tirarNota } from './acervo.js';
import { loadShelves, saveShelves } from './arrange.js';
import { tr } from './i18n.js';
import * as drive from './drive.js';
import { handReady } from './handtext.js';
import { newId } from './library.js';
import { openPdf } from './pdfdoc.js';
import * as store from './store.js';
import { alive, apply, bookFor, bookOf, clock, differs, empty, equal, flip, hash, isTurned, merge, same, snapshot, stamp, take } from './syncstate.js';
import { carry, readMap, setAlike } from './textbook.js';
import { turnAround } from './turned.js';

const ON = 'folio.sync.on';
const GONE = 'folio.sync.gone'; // books deleted here that Drive hasn't been told of
const SHELVES = 'shelves';
const DAY = 864e5;

// ------------------------------------------------------------------ what this device was at the last time
let dbp = null;
const db = () =>
  (dbp ||= new Promise((resolve, reject) => {
    const req = indexedDB.open('folio-sync', 1);
    req.onupgradeneeded = () => req.result.createObjectStore('states', { keyPath: 'key' });
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  }));
/** { key, state, here: the library held it, md5: the file on Drive it was joined with, told: that file says the same } */
async function records(mode, go) {
  const t = (await db()).transaction('states', mode);
  const req = go(t.objectStore('states'));
  return new Promise((resolve, reject) => {
    t.oncomplete = () => resolve(req.result);
    t.onerror = t.onabort = () => reject(t.error);
  });
}
const recall = (key) => records('readonly', (s) => s.get(key));
const note = (rec) => records('readwrite', (s) => s.put(rec));

// ------------------------------------------------------------------ a book, as Drive knows it
const keyOf = (meta) => hash(meta.fingerprint || meta.id);
const jsonOf = (x) => new Blob([JSON.stringify(x)], { type: 'application/json' });

/** What a book is added with on another device; what has an entry of its own, or is this device's own business, is not in it. */
const OWN = new Set(['id', 'title', 'author', 'look', 'own', 'order', 'addedAt', 'shelf', 'shelfName', 'section', 'spread', 'side', 'near', 'back', 'bookmarks', 'flagNames', 'openedAt', 'from', 'paper', 'turns', 'handled', 'ownV', 'fresh']);
const madeOf = (meta) => {
  if (meta.turned) flip((meta = { ...meta })); // (as the PDF is; which way it is read has an entry of its own)
  return { ...Object.fromEntries(Object.entries(meta).filter(([k]) => !OWN.has(k))), fingerprint: meta.fingerprint || meta.id };
};

function readState(text, name) {
  let st = null;
  try {
    st = JSON.parse(text);
  } catch {}
  if (st?.v > 1) throw new Error(tr('Drive was written by a newer Folio: update this one'));
  if (st?.v !== 1 || !st.e || typeof st.gone !== 'number') throw new Error(tr('Can’t read {0}', name));
  return st;
}

/** How a scan's pages are cut and ordered (escan.js): the marks are counted in those pages. */
const layout = (m) => JSON.stringify([m.escan?.dupla || null, !!m.escan?.avesso, !!m.escan?.limpa]);

const assign = (meta, want) => {
  for (const [k, v] of Object.entries(want)) if (v === undefined) delete meta[k];
    else meta[k] = v;
};

export class Sync {
  constructor(app) {
    this.app = app;
    this.on = localStorage.getItem(ON) === '1';
    this.said = '';
    this.dirty = new Set(); // ids of the books changed since the last round
    this.all = true; // … or look at every one
    this.leaving = new Set(); // ids of books being deleted here
    this.gone = new Set(JSON.parse(localStorage.getItem(GONE) || '[]'));
    addEventListener('folio:saved', (e) => {
      if (!this.on) return;
      for (const id of e.detail || []) this.dirty.add(id);
      this.soon(document.hidden ? 0 : 5000);
    });
    addEventListener('online', () => this.soon(1000));
    document.addEventListener('visibilitychange', () => {
      if (!document.hidden || this.timer) this.soon(0); // (back again; or put away with something still to tell)
    });
    store.elsewhere.bring = (id) => this.bring(id);
    this.soon(0);
  }

  async turn(on) {
    localStorage.setItem(ON, on ? '1' : '0');
    this.on = on;
    this.all = true;
    clearTimeout(this.timer);
    this.timer = 0;
    if (!on) {
      this.say('');
      return drive.signOut();
    }
    try {
      await drive.signIn();
      this.soon(0);
    } catch (err) {
      this.failed(err);
    }
  }

  say(text) {
    this.said = text;
    this.onSay && this.onSay();
  }

  soon(ms) {
    clearTimeout(this.timer);
    this.timer = this.on ? setTimeout(() => this.run(), ms) : 0;
  }

  /** These are being deleted here: so they are everywhere, once Drive knows. */
  removed(metas) {
    if (!this.on) return;
    for (const m of metas) {
      this.leaving.add(m.id);
      this.gone.add(keyOf(m));
    }
    this.keepGone();
    this.soon(3000);
  }
  keepGone() {
    localStorage.setItem(GONE, JSON.stringify([...this.gone]));
  }

  async run() {
    this.timer = 0;
    if (!this.on) return;
    if (this.running) return (this.again = true);
    const { app } = this;
    if (app.importing || app.setting || app.saindo.size) return this.soon(5000);
    this.running = true;
    this.touched = false;
    try {
      // (one window at a time)
      await navigator.locks.request('folio-sync', { ifAvailable: true }, (lock) => (lock ? this.round() : this.soon(20000)));
    } catch (err) {
      this.all = true;
      this.failed(err);
    }
    try {
      if (this.touched) await this.show();
    } finally {
      this.running = false;
    }
    this.fill();
    if (this.again) {
      this.again = false;
      this.soon(1000);
    }
  }

  failed(err) {
    if (err.signin) {
      localStorage.setItem(ON, '0');
      this.on = false;
      this.say(err.message);
      this.app.ui.toast(tr('Google Drive: turn it on again in Settings'), 7000);
      return;
    }
    if (!err.offline) console.error('sync', err);
    this.say(err.message);
    this.soon(300000);
  }

  // ---------------------------------------------------------------- a round
  async round() {
    const { app } = this;
    const { dirty, all } = this;
    this.dirty = new Set();
    this.all = false;
    this.say(tr('Syncing…'));
    const files = await drive.list();
    this.ids = new Set(files.map((f) => f.id));
    this.folder = files.find((f) => f.props.folio === 'folder')?.id;
    const own = new Map(); // key → the pictures put on it by hand. (They go by `of`, for an older Folio bins what has a `key` it doesn't know)
    for (const f of files) if (f.props.of) own.set(f.props.of, (own.get(f.props.of) || []).concat(f));
    const on = new Map(); // key → its files there
    for (const f of files) if (f.props.key) on.set(f.props.key, (on.get(f.props.key) || []).concat(f));
    const wrong = [];
    const one = async (key, go) => {
      if (!this.on) return;
      try {
        await go();
      } catch (err) {
        if (err instanceof drive.DriveError && err.status !== 404) throw err;
        console.error('sync', key, err);
        wrong.push(err);
      }
    };
    await one(SHELVES, () => this.shelves(on.get(SHELVES) || []));
    on.delete(SHELVES);
    const here = new Map(app.metas.map((m) => [keyOf(m), m.id]));
    const known = await records('readonly', (s) => s.getAllKeys());
    const keys = [...new Set([...here.keys(), ...on.keys(), ...known.filter((k) => k !== SHELVES)])];
    let i = 0;
    const next = async (key) => {
      if (++i % 5 === 0 || !here.has(key)) this.say(tr('Syncing {0} of {1}…', i, keys.length));
      await one(key, () => this.book(key, here.get(key), on.get(key) || [], own.get(key) || [], all || dirty.has(here.get(key))));
    };
    // the books that aren't here yet, a few at a time (only their covers come now): the shelf fills as they do
    const fresh = keys.filter((k) => !here.has(k));
    let fault = null;
    const lane = async () => {
      while (fresh.length && !fault) {
        try {
          await next(fresh.shift());
          if (this.touched && !app.reader.isOpen && Date.now() - (this.shown || 0) > 3000) {
            this.shown = Infinity; // (one at a time)
            await this.show().finally(() => (this.shown = Date.now()));
          }
        } catch (err) {
          fault ||= err;
        }
      }
    };
    await Promise.all([lane(), lane(), lane(), lane()]);
    if (fault) throw fault;
    for (const key of keys) if (here.has(key)) await next(key);
    if (wrong.length) {
      this.all = true;
      this.say(wrong[0].message);
      this.soon(300000);
    } else if (this.on) this.synced();
  }
  synced() {
    this.say(tr('Synced {0}', new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })));
  }

  /** What Drive says of a key, joined with what this device last knew. */
  async hear(rec, files) {
    const states = files.filter((f) => f.props.folio === 'state');
    let st = rec ? rec.state : empty();
    const got = [];
    for (const f of states.filter((f) => f.md5 !== rec?.md5)) {
      got.push(readState(await (await drive.download(f.id)).text(), f.name));
      st = merge(st, got[got.length - 1]);
    }
    return { states, got, st };
  }

  /** Remember the outcome, and tell Drive if it says anything else. */
  async tell(rec, { states, got }, name) {
    const told = states.length === 1 && (got.length ? same(rec.state, got[0]) : rec.told);
    // (here first: should the telling fail, it is made good the next time)
    await note({ ...rec, md5: told ? states[0].md5 : rec.md5, told });
    if (told) return;
    const blob = jsonOf(rec.state);
    const f = states.length ? await drive.replace(states[0].id, blob) : await drive.create(`${name}.folio.json`, { folio: 'state', key: rec.key }, blob, await this.place());
    for (const x of states.slice(1)) await drive.trash(x.id); // (two devices began at once; all is in the first now)
    await note({ ...rec, md5: f.md5, told: true });
  }

  async place() {
    return (this.folder ||= await drive.createFolder('Folio'));
  }

  async shelves(files) {
    const { app } = this;
    const rec = await recall(SHELVES);
    const heard = await this.hear(rec, files);
    const list = loadShelves();
    const was = loadShelves();
    if (!rec) {
      // the first time: a shelf called the same is the same
      for (const s of list) {
        const same = !heard.st.e[`s:${s.id}`] && Object.entries(heard.st.e).find(([, [, v]]) => v && v[0] === s.name);
        if (!same) continue;
        const id = same[0].slice(2);
        const books = app.metas.filter((m) => m.shelf === s.id);
        for (const m of books) m.shelf = id;
        await store.putBooks(books);
        s.id = id;
      }
    }
    const snap = Object.fromEntries(list.map((s, i) => [`s:${s.id}`, [s.name, i]]));
    const state = rec ? merge(heard.st, stamp(rec.state, snap, Math.max(Date.now(), clock(heard.st) + 1))) : stamp(heard.st, snap, Date.now(), true);
    const now = Object.entries(state.e).filter(([, [, v]]) => v).sort(([a, [, x]], [b, [, y]]) => x[1] - y[1] || (a < b ? -1 : 1)).map(([k, [, [name]]]) => ({ ...was.find((s) => s.id === k.slice(2)), id: k.slice(2), name })); // (its empty folders and the names it had stay on this device)
    if (!equal(now, was)) {
      saveShelves(now);
      app.shelves = now;
      this.touched = true;
    }
    if (!rec && !now.length) return;
    await this.tell({ key: SHELVES, md5: rec?.md5, told: !!rec?.told && same(state, rec.state), state }, heard, SHELVES);
  }

  // ---------------------------------------------------------------- a book
  meta(id) {
    const r = this.app.reader;
    return r.isOpen && r.meta.id === id ? r.meta : this.app.metas.find((m) => m.id === id);
  }
  open(id) {
    return this.app.reader.isOpen && this.app.reader.meta.id === id;
  }
  /** Being written in, opened, shut or set anew: not now. */
  busy(id) {
    if (this.app.setting) return true;
    const r = this.app.reader;
    return this.open(id) && !(r.phase === 'reading' && r.ink?.loaded && !r.held && !r.ink.live && !r.ink.lifted && !r.texting.open && !r.note && !r.flights.length && !r.fan && !r.lifted);
  }
  later(id) {
    this.dirty.add(id);
    if (!this.timer) this.soon(this.busy(id) ? 8000 : 60000); // (and when it is shut: main.js)
  }

  async book(key, id, files, own, look) {
    if (id && this.leaving.has(id)) return;
    if (id && this.gone.delete(key)) this.keepGone(); // (added again since)
    const rec = await recall(key);
    const quiet = rec?.told && files.filter((f) => f.props.folio === 'state').length === 1 && files.every((f) => f.props.folio !== 'state' || f.md5 === rec.md5);
    const whole = (st) => Object.values(st.e.set?.[1].files || { none: 0 }).every((f) => this.ids.has(f));
    const picture = (st) => st.e.ownV?.[1];
    const pictured = !picture(rec?.state || empty()) || rec.own === picture(rec.state);
    if (quiet && !look && (id ? whole(rec.state) && pictured : !alive(rec.state))) return;
    const heard = await this.hear(rec, files);
    let state = heard.st;
    let here = false;
    let now = id; // (its id here)
    if (id) {
      state = await this.join(key, id, files, heard.st, rec?.here ? rec.state : null, whole);
      if (!state) return this.later(id);
      here = alive(state);
    } else {
      if (this.gone.has(key) && rec) state = { ...state, gone: Math.max(state.gone, clock(rec.state)) };
      if (alive(state) && whole(state)) here = !!(now = await this.fetch(state));
    }
    const pic = here && picture(state) ? await this.picture(key, now, picture(state), own) : null;
    const { files: refs = {} } = state.e.set?.[1] || {};
    await this.tell({ key, here, own: pic, md5: rec?.md5, told: !!rec?.told && same(state, rec.state), state }, heard, nameOf(state));
    if (!id && this.gone.delete(key)) this.keepGone();
    // what is no longer the book, or a book no longer there (a stray may be another device's, just being sent: a day's grace)
    const keep = new Set(Object.values(refs));
    for (const f of files) if (f.props.folio !== 'state' && (!alive(state) || (!keep.has(f.id) && Date.now() - f.at > DAY))) await drive.trash(f.id);
    for (const f of own) if (!alive(state) || (f.props.sig !== picture(state) && Date.now() - f.at > DAY)) await drive.trash(f.id);
  }

  /** The picture you put on a book, `v`: there if it is here, and here if it is there. → v, or null: not (yet) in both places. */
  async picture(key, id, v, own) {
    const there = own.find((f) => f.props.sig === v);
    if ((await store.ownCoverV(id)) === v) {
      if (!there) await drive.create(`${nameFor(this.meta(id))}.own.jpg`, { folio: 'own', of: key, sig: v }, await store.getOwnCover(id), await this.place());
      return v;
    }
    if (!there) return null;
    const blob = await drive.download(there.id);
    if (this.meta(id) && this.meta(id).ownV !== v) return null; // (another one chosen meanwhile)
    await store.putOwnCover(id, blob, v);
    const meta = this.meta(id);
    if (meta && !this.app.reader.isOpen) this.app.shelf.refreshEntry(meta);
    this.touched = true;
    return v;
  }

  /** A book that is here. → its state, or null: not now. */
  async join(key, id, files, st, known, whole) {
    if (this.busy(id)) return null;
    let meta = this.meta(id);
    const marksOf = () => (this.open(id) ? this.app.reader.ink.marks : store.getMarks(id));
    if (!alive(st) && known && alive(known)) {
      // deleted on another device; unless something was changed here
      if (!differs(known, snapshot(meta, await marksOf(), await notasDe(id)))) {
        if (this.open(id)) return null; // (not out of your hands)
        await store.deleteBook(id);
        this.app.metas = this.app.metas.filter((m) => m.id !== id);
        this.touched = true;
        return st;
      }
    }
    let set = st.e.set?.[1];
    let mine = false;
    if (meta.text && set?.meta.text && !setAlike(meta, set.meta)) {
      if (this.open(id) || !whole(st)) return null;
      const anew = await this.reset(id, st, known);
      if (!anew) return null;
      ({ st, known, mine } = anew);
      meta = this.meta(id);
    }
    // a scan split, cleaned or turned round on another device: first so here, or the marks would land on other pages
    if (set && !meta.text && !mine && layout(meta) !== layout(set.meta) && !(known?.e.set && layout(known.e.set[1].meta) === layout(set.meta))) {
      if (this.open(id)) return null;
      const { escan } = set.meta;
      await this.app.mudarEscan(id, { limpa: !!escan?.limpa, dupla: !!escan?.dupla, avesso: !!escan?.avesso });
      this.touched = true;
      if (layout(this.meta(id)) !== layout(set.meta)) return null;
      return this.join(key, id, files, st, known, whole);
    }
    if (!meta.text && set && layout(meta) !== layout(set.meta)) mine = true; // (changed here)
    if (!set || mine || !whole(st)) {
      const said = madeOf(meta);
      const value = await this.send(key, id, files, said);
      const now = this.meta(id);
      if (!now || !value || (now.text && !setAlike(now, said))) return null;
      st = { ...st, e: { ...st.e, set: [Math.max(Date.now(), clock(st) + 1), value] } };
    }
    if (Object.values(st.e).some(([, v]) => v?.[1]?.tool === 'text')) await handReady();

    const marks = await marksOf();
    const notes = await notasDe(id);
    // (from here on nothing may come in between, for a book that is open)
    meta = this.meta(id);
    if (!meta || this.leaving.has(id) || this.busy(id) || (this.open(id) && marks !== this.app.reader.ink.marks)) return null;
    if (this.open(id) && this.app.reader._saveT) this.app.reader.saveNow(); // (a page just turned)
    const next = take(st, known, snapshot(meta, marks, notes), Date.now());
    if (isTurned(next) !== !!meta.turned) {
      // read from the other end on another device: so it is here, once it is shut
      if (this.open(id)) return null;
      const turned = turnAround(meta, marks);
      this.touched = true;
      await store.turnBook(meta, turned);
      if (this.open(id)) await this.app.reader.reloadMarks(); // (opened this very moment)
      return this.join(key, id, files, st, known, whole);
    }
    await this.put(meta, next, marks, notes);
    return next;
  }

  /** Show here what the state says. */
  async put(meta, st, marks, notes) {
    const { app } = this;
    const r = app.reader;
    const open = this.open(meta.id);
    const want = bookFor(st, meta);
    const pages = apply(marks, want.marks, meta);
    const moved = want.meta.spread !== (meta.spread || 0) || (want.meta.side != null && meta.side != null && want.meta.side !== meta.side);
    if (!moved) delete want.meta.side; // (seen as one page or as two: this device's own business)
    if (moved && !open) want.meta.back = undefined; // (the way back was from the place it had here)
    const news = Object.fromEntries(Object.entries(want.meta).filter(([k, v]) => !equal(meta[k], v)));
    if (Object.keys(news).length) {
      for (const m of new Set([meta, ...app.metas.filter((x) => x.id === meta.id)])) assign(m, news);
      this.touched = true;
    }
    if (pages.size) this.touched = true;
    if (open) {
      r.ink.adopt(pages);
      r.syncFlags();
      if (moved) r.goToSpread(want.meta.spread, want.meta.side ?? 0);
      r.updateBar();
    } else {
      for (const [page, strokes] of pages) await store.putMarks(meta.id, page, strokes);
      if (pages.size && this.open(meta.id)) await r.reloadMarks(); // (opened this very moment)
    }
    if (news.look && !r.isOpen) app.shelf.refreshEntry(meta);
    if (Object.keys(news).length) await store.putBook(meta);
    const had = new Map(notes.map(({ livro, ...n }) => [n.id, n]));
    let noted = false;
    for (const n of want.notes) {
      if (!equal(had.get(n.id), n)) await porNota({ ...n, livro: meta.id }), (noted = true);
      had.delete(n.id);
    }
    for (const n of had.values()) await tirarNota({ ...n, livro: meta.id }), (noted = true);
    if (noted && this.open(meta.id)) await r.recarregarNotas();
  }

  /** Its files on Drive: → { files, srcName, meta }, or null. Those that got there before are not sent again. */
  async send(key, id, files, meta) {
    const made = await store.getMade(id);
    if (!made?.blob) return null;
    const cover = await store.getCover(id);
    const name = nameFor(this.meta(id));
    const ext = (made.srcName?.match(/\.\w+$/) || ['.txt'])[0].toLowerCase();
    const parts = { pdf: [made.blob, '.pdf'], cover: [cover, '.jpg'], ...(made.src && { src: [made.src, ext], map: [jsonOf(made.map), '.map.json'] }) };
    const ids = {};
    for (const [kind, [blob, end]] of Object.entries(parts)) {
      if (!blob) continue;
      const sig = hash(`${blob.size} ${meta.pages} ${JSON.stringify([meta.text?.style, meta.text?.choice])}`);
      const there = files.find((f) => f.props.folio === kind && f.props.sig === sig);
      const f = there || (await drive.create(name + end, { folio: kind, key, sig }, blob, await this.place()));
      ids[kind] = f.id;
      this.ids.add(f.id);
    }
    return { files: ids, srcName: made.srcName, meta };
  }

  /** A book that isn't here yet: all but its files, which come after (fill), or when it is opened. → its id here */
  async fetch(st) {
    const { files, meta: said } = st.e.set[1];
    let { meta: fields, marks, notes } = bookOf(st, 1);
    const meta = { ...said, id: newId() };
    assign(meta, fields);
    if (isTurned(st)) marks = turnAround(meta, marks);
    this.say(meta.title);
    await store.addBook(meta, null, files.cover && (await drive.download(files.cover)));
    for (const [page, strokes] of marks) await store.putMarks(meta.id, page, strokes);
    for (const n of notes) await porNota({ ...(isTurned(st) ? { ...n, page: meta.turned + 1 - n.page } : n), livro: meta.id });
    this.touched = true;
    return meta.id;
  }

  /** The files of a book whose cover alone came (store.js asks, when somebody wants them). */
  async bring(id) {
    const meta = this.meta(id);
    const set = meta && (await recall(keyOf(meta)))?.state.e.set?.[1];
    if (!set) return null;
    if (!this.on) throw new Error(tr('Google Drive: turn it on again in Settings'));
    if (this.open(id)) this.app.ui.toast(tr('Fetching this book from Google Drive…'), 4000);
    const { pdf, src, map } = set.files;
    const blob = await drive.download(pdf);
    return { id, blob, ...(src && { src: await drive.download(src), srcName: set.srcName, map: readMap(await (await drive.download(map)).text()) }) };
  }

  /** All the files that aren't here yet, one by one, the book you read last first: so that they can be read offline too. */
  async fill() {
    if (this.filling || !this.on) return;
    this.filling = true;
    const tried = new Set();
    let left = [];
    const missing = async () => {
      const have = new Set(await store.fileKeys(''));
      return this.app.metas.filter((m) => !have.has(m.id) && !tried.has(m.id)).sort((a, b) => (b.openedAt || 0) - (a.openedAt || 0));
    };
    const all = async () => {
      while (this.on && (left = await missing()).length) {
        const { id } = left[0];
        tried.add(id);
        this.say(tr('Fetching the books: {0} to go', left.length));
        try {
          if ((await store.getMade(id)) && !(await store.fileKeys(id)).includes(id) && this.meta(id)) throw Object.assign(new Error(tr('No room left on this device')), { full: true });
        } catch (err) {
          if (err.full || (err instanceof drive.DriveError && err.status !== 404)) throw err;
          console.error('sync', id, err);
        }
      }
      if (tried.size && this.on) this.synced();
    };
    try {
      // (one window at a time)
      await navigator.locks.request('folio-sync-files', { ifAvailable: true }, (lock) => lock && all());
    } catch (err) {
      this.failed(err);
    } finally {
      this.filling = false;
    }
  }

  /**
   * A book made from a text is set in one way here and in another there: marks lie where the words are, so those one side
   * made meanwhile are carried over (textbook.js). Set anew on Drive: so it is here; only here: this one goes there.
   */
  async reset(id, st, known) {
    const meta = this.meta(id);
    const { files, meta: said } = st.e.set[1];
    const mine = !!known?.e.set && setAlike(known.e.set[1].meta, said);
    const own = await store.getMade(id);
    const theirs = { meta: said, blob: await drive.download(files.pdf), map: readMap(await (await drive.download(files.map)).text()) };
    const ours = { meta: madeOf(meta), blob: own.blob, map: own.map };
    const [from, to] = mine ? [theirs, ours] : [ours, theirs];
    const have = await store.getMarks(id);
    const now = mine ? Object.fromEntries(Object.entries(st.e).map(([k, [, v]]) => [k, v])) : snapshot(meta, have);
    const strays = Object.entries(now).filter(([k, v]) => /^[mb]:/.test(k) && v != null && known?.e[k]?.[1] == null);
    const lost = bookOf({ v: 1, gone: 0, e: Object.fromEntries(strays.map(([k, v]) => [k, [1, v]])) }, 1);
    let came = { marks: null, bookmarks: [], flagNames: {} };
    if (strays.length) {
      const doc = await openPdf(await to.blob.arrayBuffer());
      try {
        came = await carry({ ...from, meta: { ...from.meta, bookmarks: lost.meta.bookmarks, flagNames: lost.meta.flagNames }, marks: lost.marks }, { doc, map: to.map, rtl: !!to.meta.rtl, pages: to.meta.pages });
      } finally {
        doc.destroy();
      }
    }
    if (this.busy(id) || this.open(id) || !this.meta(id) || !setAlike(this.meta(id), ours.meta)) return null;
    const at = clock(st) + 1;
    const e = { ...st.e };
    if (mine) {
      for (const [k] of strays) e[k] = [at, null];
      const all = new Map(have);
      for (const [page, list] of came.marks || []) all.set(page, [...(have.get(page) || []), ...list]);
      for (const [page, list] of apply(have, all)) await store.putMarks(id, page, list);
      meta.bookmarks = [...new Set([...(meta.bookmarks || []), ...came.bookmarks])].sort((a, b) => a - b);
      meta.flagNames = { ...came.flagNames, ...meta.flagNames };
      await store.putBook(meta);
      return { st: { ...st, e }, known, mine };
    }
    const { place, opened, shelf, ...rest } = snapshot({ bookmarks: came.bookmarks, flagNames: came.flagNames }, came.marks || new Map());
    for (const [k, v] of Object.entries(rest)) if (/^[mb]:/.test(k) && e[k]?.[1] == null) e[k] = [at, v];
    const next = { ...st, e };
    const whole = bookOf(next, 1);
    for (const k of ['rtl', 'from', 'side', 'near', 'back', 'nums', 'own']) delete meta[k];
    assign(meta, { ...said, ...whole.meta });
    await store.resetBook(meta, theirs.blob, { src: own.src, srcName: own.srcName, map: theirs.map }, whole.marks);
    this.touched = true;
    return { st: next, known: next, mine };
  }

  /** Something came in: the shelf shows it (once an open book is shut). */
  async show() {
    const { app } = this;
    const r = app.reader;
    app.shelves = loadShelves();
    if (r.isOpen) {
      const all = await store.listBooks();
      app.metas = all.map((m) => (m.id === r.meta?.id ? r.meta : app.metas.find((x) => x.id === m.id) || m)); // (the open book stays the same object)
      app.libraryDirty = true;
    } else await app.loadLibrary(app.currentMeta()?.id);
  }
}

const nameFor = (m) => [m.author, m.title].filter(Boolean).join(' - ').replace(/[\\/:*?"<>|\u0000-\u001f]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 110) || 'Book';
const nameOf = (st) => nameFor(bookOf(st, 1).meta);
