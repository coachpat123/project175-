import { STORES, keyOf, emptyData, type AppData, type StoreName } from './types';

const DB_NAME = 'project175';
const DB_VERSION = 3; // v2 adds the sync outbox; v3 adds meal plan and prep inventory
export const SCHEMA_VERSION = 1;

let dbp: Promise<IDBDatabase> | null = null;

/* ---------- Sync outbox: keys of records changed locally since the last push ---------- */
const OUTBOX = 'outbox';
/** Stores that sync to the cloud. Photos and device metadata stay on the device. */
export const SYNC_STORES: StoreName[] = STORES.filter((s) => s !== 'meta' && s !== 'photos') as StoreName[];
let tracking = false;
export const setTracking = (on: boolean) => { tracking = on; };
export interface OutboxEntry { key: string; store: StoreName; id: string }
const okey = (store: string, id: string) => `${store}:${id}`;


export function openDB(): Promise<IDBDatabase> {
  if (dbp) return dbp;
  dbp = new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      for (const s of STORES) if (!db.objectStoreNames.contains(s)) db.createObjectStore(s, { keyPath: keyOf(s) });
      if (!db.objectStoreNames.contains(OUTBOX)) db.createObjectStore(OUTBOX, { keyPath: 'key' });
    };
    req.onsuccess = () => {
      const db = req.result;
      // Let a newer version of the app upgrade the database instead of being blocked by this copy.
      db.onversionchange = () => { db.close(); dbp = null; };
      resolve(db);
    };
    req.onerror = () => { dbp = null; reject(req.error); };
    // An older copy of the app still has the database open. The open request continues once it closes,
    // so wait rather than fail; the boot screen explains if it takes long.
    req.onblocked = () => { window.dispatchEvent(new Event('p175:db-blocked')); };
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
export async function write(ops: { store: StoreName; put?: unknown; del?: string }[], opts: { track?: boolean } = {}): Promise<void> {
  if (!ops.length) return;
  const db = await openDB();
  const track = tracking && opts.track !== false;
  const names: string[] = [...new Set(ops.map((o) => o.store))];
  if (track) names.push(OUTBOX);
  const tx = db.transaction(names, 'readwrite');
  let queued = false;
  for (const o of ops) {
    const st = tx.objectStore(o.store);
    if (o.put !== undefined) st.put(o.put);
    if (o.del !== undefined) st.delete(o.del);
    if (track && SYNC_STORES.includes(o.store)) {
      const id = o.del ?? String((o.put as Record<string, unknown>)[keyOf(o.store)]);
      tx.objectStore(OUTBOX).put({ key: okey(o.store, id), store: o.store, id });
      queued = true;
    }
  }
  await done(tx);
  if (queued) window.dispatchEvent(new Event('p175:dirty'));
}

/** Queue every record of the given data for upload (keys only; values are read at push time). */
export async function enqueueAll(...sets: AppData[]): Promise<void> {
  const db = await openDB();
  const tx = db.transaction(OUTBOX, 'readwrite');
  for (const d of sets) for (const s of SYNC_STORES) for (const r of (d as unknown as Record<string, Record<string, unknown>[]>)[s] ?? [])
    tx.objectStore(OUTBOX).put({ key: okey(s, String(r[keyOf(s)])), store: s, id: String(r[keyOf(s)]) });
  await done(tx);
}

export async function readOutbox(): Promise<OutboxEntry[]> {
  const db = await openDB();
  return new Promise((res, rej) => { const r = db.transaction(OUTBOX).objectStore(OUTBOX).getAll(); r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); });
}

export async function clearOutbox(keys: string[]): Promise<void> {
  if (!keys.length) return;
  const db = await openDB();
  const tx = db.transaction(OUTBOX, 'readwrite');
  for (const k of keys) tx.objectStore(OUTBOX).delete(k);
  await done(tx);
}

export async function getRecord(store: StoreName, id: string): Promise<unknown> {
  const db = await openDB();
  return new Promise((res, rej) => { const r = db.transaction(store).objectStore(store).get(id); r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); });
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
