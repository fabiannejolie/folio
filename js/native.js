// What only the Android app does (window.Capacitor is there only inside it); in a browser nothing here is used.

export const isApp = () => !!globalThis.window?.Capacitor?.isNativePlatform();

/** The system's Back: close one level, as Escape does. False: nothing is open, and the app may be put away. */
export function back(app) {
  if (!(app.reader.isOpen || app.ui.popped || app.ui.panelMode || app.peek)) return false;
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

/** Hand a file to Android's share sheet, by way of the app's cache. False: it was turned down. */
export async function shareFile(file, title) {
  const Filesystem = plugin('Filesystem');
  const at = { path: `out/${file.name.replace(/[\\/]/g, '_')}`, directory: 'CACHE' };
  await Filesystem.rmdir({ path: 'out', directory: 'CACHE', recursive: true }).catch(() => {}); // (the one before)
  await Filesystem.writeFile({ ...at, data: await base64(file.slice(0, PIECE)), recursive: true });
  for (let i = PIECE; i < file.size; i += PIECE) await Filesystem.appendFile({ ...at, data: await base64(file.slice(i, i + PIECE)) });
  const { uri } = await Filesystem.getUri(at);
  try {
    await plugin('Share').share({ files: [uri], title });
  } catch (err) {
    if (/cancel/i.test(err.message)) return false;
    throw err;
  }
  return true;
}
