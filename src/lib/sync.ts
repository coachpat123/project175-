// Optional account + cloud sync via Supabase (Auth REST + PostgREST, no SDK).
// The app keeps working fully offline; signing in adds backup and sync between devices.
// Each row belongs to one user and is protected by row-level security on the server.
import { readOutbox, clearOutbox, getRecord, enqueueAll, setTracking, SYNC_STORES, type OutboxEntry } from './db';
import { keyOf, type AppData, type StoreName } from './types';

export const SUPABASE_URL = 'https://pmlpozxleuphfjrjcdjd.supabase.co';
// Publishable key: safe in client code; it only identifies the project. Access is enforced by row-level security.
export const SUPABASE_KEY = 'sb_publishable_Fn3k1IuxpesH8FLgDae7pQ_O7foPNZw';

export interface Session { access_token: string; refresh_token: string; expires_at: number; user: { id: string; email: string } }
const SKEY = 'p175.session';
const ckey = (uid: string) => `p175.cursor.${uid}`;

const ls = {
  get: (k: string) => { try { return localStorage.getItem(k); } catch { return null; } },
  set: (k: string, v: string) => { try { localStorage.setItem(k, v); } catch { /* storage unavailable */ } },
  del: (k: string) => { try { localStorage.removeItem(k); } catch { /* */ } },
};

export function getSession(): Session | null {
  const raw = ls.get(SKEY);
  if (!raw) return null;
  try { const s = JSON.parse(raw) as Session; return s?.access_token && s.user?.id ? s : null; } catch { return null; }
}
function saveSession(j: Record<string, unknown>): Session {
  const u = j.user as { id: string; email: string };
  const s: Session = { access_token: String(j.access_token), refresh_token: String(j.refresh_token), expires_at: Date.now() + Number(j.expires_in ?? 3600) * 1000, user: { id: u.id, email: u.email } };
  ls.set(SKEY, JSON.stringify(s));
  return s;
}

export class AuthError extends Error {}

async function authCall(path: string, body: unknown, token?: string): Promise<Record<string, unknown>> {
  let r: Response;
  try {
    r = await fetch(`${SUPABASE_URL}/auth/v1/${path}`, { method: 'POST', headers: { apikey: SUPABASE_KEY, 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) }, body: JSON.stringify(body) });
  } catch { throw new AuthError("Can't reach the sync server. Check your connection and try again."); }
  const j = (await r.json().catch(() => ({}))) as Record<string, unknown>;
  if (!r.ok) {
    const code = String(j.error_code ?? j.code ?? '');
    const msg = String(j.msg ?? j.error_description ?? j.message ?? 'Something went wrong');
    if (code === 'invalid_credentials') throw new AuthError('Wrong email or password.');
    if (code === 'email_not_confirmed') throw new AuthError('Confirm your email first (check your inbox), then sign in.');
    if (code === 'user_already_exists') throw new AuthError('That email already has an account. Sign in instead.');
    if (code === 'weak_password') throw new AuthError('Pick a longer password (at least 8 characters).');
    if (code === 'email_address_not_authorized') throw new AuthError("Sign-ups aren't open yet. The app owner needs to finish email setup.");
    if (code === 'over_email_send_rate_limit') throw new AuthError('Too many emails sent. Try again in an hour.');
    throw new AuthError(msg);
  }
  return j;
}

export async function signUp(email: string, password: string): Promise<{ session: Session | null; needsConfirm: boolean }> {
  const j = await authCall('signup', { email, password });
  if (j.access_token) return { session: saveSession(j), needsConfirm: false };
  return { session: null, needsConfirm: true };
}
export async function signIn(email: string, password: string): Promise<Session> {
  return saveSession(await authCall('token?grant_type=password', { email, password }));
}
export async function signOut(): Promise<void> {
  const s = getSession();
  ls.del(SKEY);
  setTracking(false);
  if (s) { try { await authCall('logout', {}, s.access_token); } catch { /* already signed out locally */ } }
}
export async function sendPasswordReset(email: string): Promise<void> {
  await authCall('recover', { email });
}

export async function validToken(): Promise<Session> {
  const s = getSession();
  if (!s) throw new AuthError('Signed out');
  if (s.expires_at - Date.now() > 60_000) return s;
  try { return saveSession(await authCall('token?grant_type=refresh_token', { refresh_token: s.refresh_token })); }
  catch (e) { if (e instanceof AuthError && !/reach/.test(e.message)) { ls.del(SKEY); setTracking(false); throw new AuthError('Your session expired. Sign in again to keep syncing.'); } throw e; }
}

async function rest(method: string, query: string, body?: unknown, prefer?: string): Promise<unknown> {
  const s = await validToken();
  let r: Response;
  try {
    r = await fetch(`${SUPABASE_URL}/rest/v1/records${query}`, {
      method, headers: { apikey: SUPABASE_KEY, Authorization: `Bearer ${s.access_token}`, 'Content-Type': 'application/json', ...(prefer ? { Prefer: prefer } : {}) },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  } catch { throw new Error('offline'); }
  if (!r.ok) throw new Error(`Sync error ${r.status}: ${(await r.text().catch(() => '')).slice(0, 200)}`);
  return r.status === 204 || r.headers.get('content-length') === '0' ? null : r.json().catch(() => null);
}

interface Row { store: string; id: string; data: unknown; deleted: boolean; updated_at: string }

async function pullSince(cursor: string): Promise<Row[]> {
  const out: Row[] = [];
  for (let page = 0; page < 200; page++) {
    const rows = (await rest('GET', `?select=store,id,data,deleted,updated_at&updated_at=gt.${encodeURIComponent(cursor)}&order=updated_at.asc&limit=1000`)) as Row[] | null;
    if (!rows?.length) break;
    out.push(...rows);
    cursor = rows[rows.length - 1].updated_at;
    if (rows.length < 1000) break;
  }
  return out;
}

async function push(): Promise<number> {
  const box = await readOutbox();
  if (!box.length) return 0;
  for (let i = 0; i < box.length; i += 400) {
    const chunk: OutboxEntry[] = box.slice(i, i + 400);
    const rows = await Promise.all(chunk.map(async (e) => {
      const rec = await getRecord(e.store, e.id);
      return { store: e.store, id: e.id, data: rec ?? null, deleted: rec == null };
    }));
    await rest('POST', '?on_conflict=user_id,store,id', rows, 'resolution=merge-duplicates,return=minimal');
    await clearOutbox(chunk.map((e) => e.key));
  }
  return box.length;
}

export type ApplyRemote = (ops: { store: StoreName; put?: unknown; del?: string }[]) => Promise<void>;

export interface SyncResult { pushed: number; pulled: number; at: number; stores: string[] }

let running: Promise<SyncResult> | null = null;

/** Push local changes, then pull remote changes. First sync on a device merges both ways. */
export function syncNow(apply: ApplyRemote, local: () => AppData): Promise<SyncResult> {
  if (running) return running;
  running = (async () => {
    const s = await validToken();
    setTracking(true);
    const first = ls.get(ckey(s.user.id)) == null;
    let cursor = ls.get(ckey(s.user.id)) ?? '1970-01-01T00:00:00Z';
    let pushed = 0;
    let rows: Row[];
    if (first) {
      // Merge: remote wins where both have a record; everything only on this device is uploaded.
      rows = await pullSince(cursor);
      const remote = new Set(rows.map((r) => `${r.store}:${r.id}`));
      const d = local();
      const onlyLocal = {} as Record<string, unknown[]>;
      for (const st of SYNC_STORES) onlyLocal[st] = ((d as unknown as Record<string, Record<string, unknown>[]>)[st] ?? []).filter((r) => !remote.has(`${st}:${String(r[keyOf(st)])}`));
      await applyRows(rows, apply);
      await enqueueAll(onlyLocal as unknown as AppData);
      pushed = await push();
    } else {
      pushed = await push();
      rows = await pullSince(cursor);
      const pending = new Set((await readOutbox()).map((e) => e.key));
      await applyRows(rows.filter((r) => !pending.has(`${r.store}:${r.id}`)), apply);
    }
    if (rows.length) cursor = rows[rows.length - 1].updated_at;
    ls.set(ckey(s.user.id), cursor);
    return { pushed, pulled: rows.length, at: Date.now(), stores: [...new Set(rows.map((r) => r.store))] };
  })();
  running.finally(() => { running = null; });
  return running;
}

async function applyRows(rows: Row[], apply: ApplyRemote) {
  const ops = rows.filter((r) => (SYNC_STORES as string[]).includes(r.store)).map((r) => (r.deleted || r.data == null
    ? { store: r.store as StoreName, del: r.id }
    : { store: r.store as StoreName, put: r.data }));
  for (let i = 0; i < ops.length; i += 500) await apply(ops.slice(i, i + 500));
}

/** Called after a full local restore so the cloud matches: upload the new data and delete what's gone. */
export async function queueRestore(before: AppData, after: AppData) {
  if (getSession()) await enqueueAll(before, after);
}

export function resumeTracking() { if (getSession()) setTracking(true); }
