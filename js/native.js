// What only the Android app does (window.Capacitor is there only inside it); in a browser nothing here is used.

export const isApp = () => !!globalThis.window?.Capacitor?.isNativePlatform();

/** The system's Back: close one level, as Escape does. False: nothing is open, and the app may be put away. */
export function back(app) {
  if (!(app.reader.isOpen || app.ui.popped || app.ui.panelMode || app.peek)) return false;
  window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
  return true;
}
