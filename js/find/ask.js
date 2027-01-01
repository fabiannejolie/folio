// The page's end of the original's lists (worker.js). Of its catalogue only this is here: what the lists know of your own books.
let worker = null;
let count = 0;
const waiting = new Map();

/** What they know of these books (texts.js: know); null: they aren't to be had now. */
export function know(books) {
  if (!worker) {
    worker = new Worker(new URL('./worker.js', import.meta.url), { type: 'module' });
    worker.onmessage = ({ data }) => {
      waiting.get(data.id)?.(data.known);
      waiting.delete(data.id);
    };
    worker.onerror = (e) => {
      console.warn('lists', e.message);
      for (const done of waiting.values()) done(null);
      waiting.clear();
      forget();
    };
  }
  const id = ++count;
  return new Promise((done) => {
    waiting.set(id, done);
    worker.postMessage({ id, books });
  });
}
/** The lists take room: gone when nobody waits for an answer. */
export function forget() {
  if (waiting.size) return void setTimeout(forget, 3000);
  if (worker) worker.terminate();
  worker = null;
}
