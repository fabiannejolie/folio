// For the tests only: as much of a browser's storage as Folio uses (IndexedDB and localStorage), kept in memory.
const all = new Map(); // database → store → { path, indexes, rows: Map(key → row) }

class Range {
  constructor(a, b) { this.a = a; this.b = b; }
  static only(k) { return new Range(k, k); }
  static bound(a, b) { return new Range(a, b); }
  has(k) { return k >= this.a && k <= this.b; }
}
const within = (q) => (q === undefined ? () => true : q instanceof Range ? (k) => q.has(k) : (k) => k === q);

function transaction(stores) {
  const t = {};
  let waiting = 0;
  const settle = () => setImmediate(() => waiting || t.over || ((t.over = true), t.oncomplete?.()));
  const ask = (does) => {
    if (t.over) throw new Error('TransactionInactiveError');
    const req = { result: structuredClone(does()) };
    waiting++;
    setImmediate(() => (req.onsuccess?.(), waiting--, settle()));
    return req;
  };
  t.objectStore = (name) => {
    const s = stores.get(name);
    const rows = (test) => [...s.rows].filter(([k, r]) => test(k, r)).sort(([a], [b]) => (a < b ? -1 : 1));
    const reader = (key) => ({
      getAll: (q) => ask(() => rows((k, r) => within(q)(key(k, r))).map(([, r]) => r)),
      getAllKeys: (q) => ask(() => rows((k, r) => within(q)(key(k, r))).map(([k]) => k)),
    });
    return {
      ...reader((k) => k),
      get: (k) => ask(() => s.rows.get(k)),
      put: (r) => ask(() => void s.rows.set(r[s.path], structuredClone(r))),
      delete: (q) => ask(() => rows((k) => within(q)(k)).forEach(([k]) => s.rows.delete(k))),
      index: (n) => reader((k, r) => r[s.indexes.get(n)]),
    };
  };
  settle();
  return t;
}

globalThis.IDBKeyRange = Range;
globalThis.indexedDB = {
  open(name) {
    const fresh = !all.has(name);
    if (fresh) all.set(name, new Map());
    const stores = all.get(name);
    const createObjectStore = (n, { keyPath }) => {
      const s = { path: keyPath, indexes: new Map(), rows: new Map() };
      stores.set(n, s);
      return { createIndex: (i, path) => s.indexes.set(i, path) };
    };
    const req = { result: { objectStoreNames: { contains: (n) => stores.has(n) }, createObjectStore, transaction: () => transaction(stores) } };
    setImmediate(() => (fresh && req.onupgradeneeded?.(), req.onsuccess?.()));
    return req;
  },
};

const said = new Map();
const localStorage = {
  get length() { return said.size; },
  key: (i) => [...said.keys()][i] ?? null,
  getItem: (k) => said.get(k) ?? null,
  setItem: (k, v) => void said.set(k, String(v)),
  removeItem: (k) => void said.delete(k),
};
Object.defineProperty(globalThis, 'localStorage', { value: localStorage, configurable: true });

/** Another device, with nothing on it. */
export function anotherDevice() {
  for (const stores of all.values()) for (const s of stores.values()) s.rows.clear();
  said.clear();
}
