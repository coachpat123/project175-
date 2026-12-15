import { STORES, keyOf, emptyData, type AppData, type StoreName } from './types';

const DB_NAME = 'project175';
const DB_VERSION = 1;
export const SCHEMA_VERSION = 1;

let dbp: Promise<IDBDatabase> | null = null;

export function openDB(): Promise<IDBDatabase> {
  if (dbp) return dbp;
  dbp = new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      for (const s of STORES) if (!db.objectStoreNames.contains(s)) db.createObjectStore(s, { keyPath: keyOf(s) });
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
    req.onblocked = () => reject(new Error('Database is open in another tab with an older version. Close other tabs and reload.'));
  });
  return dbp;
}

const done = (tx: IDBTransaction) => new Promise<void>((res, rej) => {
  tx.oncomplete = () => res();
  tx.onerror = () => rej(tx.error);
  tx.onabort = () => rej(tx.error ?? new Error('Transaction aborted'));
});

export async function loadAll(): Promise<AppData> {
  const db = await openDB();
  const tx = db.transaction(STORES as unknown as string[], 'readonly');
  const data = emptyData() as unknown as Record<string, unknown[]>;
  await Promise.all(STORES.map((s) => new Promise<void>((res, rej) => {
    const r = tx.objectStore(s).getAll();
    r.onsuccess = () => { data[s] = r.result; res(); };
    r.onerror = () => rej(r.error);
  })));
  return data as unknown as AppData;
}

/** Write several records (possibly across stores) atomically. */
export async function write(ops: { store: StoreName; put?: unknown; del?: string }[]): Promise<void> {
  if (!ops.length) return;
  const db = await openDB();
  const names = [...new Set(ops.map((o) => o.store))];
  const tx = db.transaction(names, 'readwrite');
  for (const o of ops) {
    const st = tx.objectStore(o.store);
    if (o.put !== undefined) st.put(o.put);
    if (o.del !== undefined) st.delete(o.del);
  }
  await done(tx);
}

/** Replace the entire database in one transaction (used by restore). */
export async function replaceAll(data: AppData): Promise<void> {
  const db = await openDB();
  const tx = db.transaction(STORES as unknown as string[], 'readwrite');
  for (const s of STORES) {
    const st = tx.objectStore(s);
    st.clear();
    for (const r of (data as unknown as Record<string, unknown[]>)[s] ?? []) st.put(r);
  }
  await done(tx);
}

export async function requestPersistence(): Promise<boolean> {
  try { return (await navigator.storage?.persist?.()) ?? false; } catch { return false; }
}
