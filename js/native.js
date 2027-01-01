import { tr } from './i18n.js';
// What only the Android app does (window.Capacitor is there only inside it); in a browser nothing here is used.

export const isApp = () => !!globalThis.window?.Capacitor?.isNativePlatform();

/** The system's Back: close one level, as Escape does. False: nothing is open, and the app may be put away. */
export function back(app) {
  if (!(app.reader.isOpen || app.ui.popped || app.ui.panelMode || app.peek || app.lexicon?.on || app.bookcase?.on)) return false;
  window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
  return true;
}

const plugin = (name) => window.Capacitor.Plugins[name];
const PIECE = 3 << 20; // what crosses to Android at once: never a whole backup as one string

async function base64(blob) {
  const b = new Uint8Array(await blob.arrayBuffer());
  let s = '';
  for (let i = 0; i < b.length; i += 0x8000) s += String.fromCharCode(...b.subarray(i, i + 0x8000));
  return btoa(s);
}

/** The file written to the app's cache, where Android can take it from. */
async function toCache(file) {
  const Filesystem = plugin('Filesystem');
  const at = { path: `out/${file.name.replace(/[\\/]/g, '_')}`, directory: 'CACHE' };
  await Filesystem.rmdir({ path: 'out', directory: 'CACHE', recursive: true }).catch(() => {}); // (the one before)
  await Filesystem.writeFile({ ...at, data: await base64(file.slice(0, PIECE)), recursive: true });
  for (let i = PIECE; i < file.size; i += PIECE) await Filesystem.appendFile({ ...at, data: await base64(file.slice(i, i + PIECE)) });
  const { uri } = await Filesystem.getUri(at);
  return { path: at.path, uri };
}

/** Hand a file to Android's share sheet. False: it was turned down. */
export async function shareFile(file, title) {
  const { uri } = await toCache(file);
  try {
    await plugin('Share').share({ files: [uri], title });
  } catch (err) {
    if (/cancel/i.test(err.message)) return false;
    throw err;
  }
  return true;
}

/** Where should a finished file go: into a folder you choose, or to another app? False: it went nowhere. */
export async function handOver(app, file, title) {
  const choice = await app.ui.offer(file.name, [tr('Save to tablet'), tr('Share')]);
  if (!choice) return false;
  if (choice === tr('Share')) return shareFile(file, title);
  const { path } = await toCache(file);
  const { saved } = await plugin('Incoming').save({ path, name: path.slice(4), type: file.type || 'application/octet-stream' });
  return saved;
}

/** Android's files ({uri, name, rel?}) as Files. One that can't be read comes empty, so the import names it. */
export async function toFiles(list) {
  const out = [];
  // shortcut: all are read before the first is imported; read one at a time if very large folders run out of memory
  for (const { uri, name, rel = name } of list) {
    let blob = new Blob();
    try {
      const res = await fetch(window.Capacitor.convertFileSrc(uri));
      if (res.ok) blob = await res.blob();
    } catch (err) {
      console.error('receive', name, err);
    }
    out.push({ file: new File([blob], name, { type: 'application/pdf' }), rel });
  }
  return out;
}

/** PDFs opened with Folio or shared to it: those waiting now, and those that arrive later. */
export function receive(app) {
  const incoming = plugin('Incoming');
  const take = async () => {
    const { files } = await incoming.take();
    if (files.length) app.addFiles((await toFiles(files)).map((x) => x.file));
  };
  incoming.addListener('incoming', take);
  take();
}

/** Android's own folder chooser (the page's can't choose folders here): the folder becomes a shelf. */
export async function pickTree(app) {
  const { files, cancelled } = await plugin('Incoming').pickFolder();
  if (cancelled) return;
  if (files.length) app.ui.toast(tr('Reading the folder…'), 60000);
  const got = await toFiles(files);
  const paths = new Map(got.map((x) => [x.file, x.rel]));
  app.addFolder([...paths.keys()], (f) => paths.get(f));
}

/** navigator.storage.estimate(), but in the app with the disk's own free room (the WebView reports usage + 10 GiB). */
export async function estimate() {
  const est = await navigator.storage?.estimate?.();
  if (!est || !isApp()) return est;
  const { free } = await plugin('Incoming').space();
  return { usage: est.usage, quota: est.usage + free };
}

const FRAMES = 12; // so many frames of moving leaves tell how fast this device is
/** Would fewer pixels help here? Tried where a turn has under 40 frames a second, and kept if it then goes clearly faster. */
function slowTurn(app, gap) {
  const s = (app.turnPace ||= { gaps: [], less: false, before: 0, sure: false });
  if (s.sure || s.gaps.push(gap) < FRAMES) return s.less;
  const usual = s.gaps.sort((a, b) => a - b)[FRAMES >> 1]; // (the median: a single hitch is no slow device)
  s.gaps = [];
  if (s.less) {
    s.sure = true;
    s.less = usual < s.before * 0.8;
  } else if (usual > 0.025) {
    s.less = true;
    s.before = usual;
  }
  return s.less;
}

/**
 * A turning leaf is drawn with half the pixels each way where the chip can't paint it at full size in time: always in the
 * app, for the tablet's (docs/medicao-virada.md), in a browser if it proves slow. `app.ratio`: the screen's own. A moment
 * after the leaf rests, the page is sharp again. gap: seconds since the last frame.
 */
export function turnPixels(app, dt, gap) {
  const r = app.reader;
  const glass = app.magnifier.enabled;
  const moving = !glass && r.isOpen && !!(r.flights.length || r.lifted || r.fan);
  app.still = moving ? 0 : (app.still || 0) + dt;
  if (!moving && !glass && app.still < 0.15) return;
  const ratio = moving && (isApp() || slowTurn(app, gap)) ? Math.min(app.ratio, Math.max(0.75, app.ratio / 2)) : app.ratio;
  if (app.renderer.getPixelRatio() === ratio) return;
  app.renderer.setPixelRatio(ratio);
  app.renderer.setSize(app.width, app.height, false); // (which clears it: a frame must follow)
  app.stage.stale = true;
  app.dirty = Math.max(app.dirty, 2);
}
