// Public profiles + leaderboard (opt-in). Only workouts (exercises, sets, reps — no weights), PRs, streak,
// a username and an optional photo are ever published. Body weight, food and notes never leave the device this way.
import { SUPABASE_URL, SUPABASE_KEY, validToken } from './sync';
import { planFor } from './calc';
import { workoutMinutes } from './summary';
import { addDays } from './dates';
import type { AppData, ISODate } from './types';

export interface PublicProfile { user_id?: string; username: string; display_name: string | null; avatar_url: string | null; prs: PR[]; streak: number; streak_as_of: string | null; enabled: boolean }
export interface PR { name: string; weight: number | null; reps: number; date: string }
export interface PublicWorkout { id: string; date: string; title: string; minutes: number | null; exercises: { name: string; sets: number[] }[]; sets: number; reps: number }
export interface BoardRow { username: string; display_name: string | null; avatar_url: string | null; week_workouts: number; streak: number; last_workout: string | null }

export const USERNAME_RE = /^[A-Za-z0-9_]{3,20}$/;
export const profileUrl = (u: string) => `${location.origin}/?u=${encodeURIComponent(u)}`;
export const boardUrl = () => `${location.origin}/?board`;

export const sameUser = (a: string, b?: string | null) => !!b && a.toLowerCase() === b.toLowerCase();
const PKEY = 'p175.public';
export const publicOn = () => { try { return localStorage.getItem(PKEY) === '1'; } catch { return false; } };
const setPublicOn = (on: boolean) => { try { if (on) localStorage.setItem(PKEY, '1'); else localStorage.removeItem(PKEY); } catch { /* */ } };

async function api(path: string, init: RequestInit = {}, auth = false): Promise<Response> {
  const headers: Record<string, string> = { apikey: SUPABASE_KEY, 'Content-Type': 'application/json', ...(init.headers as Record<string, string> ?? {}) };
  if (auth) headers.Authorization = `Bearer ${(await validToken()).access_token}`;
  let r: Response;
  try { r = await fetch(`${SUPABASE_URL}${path}`, { ...init, headers }); } catch { throw new Error("Can't reach the server. Check your connection."); }
  return r;
}
async function json<T>(r: Response): Promise<T> {
  if (!r.ok) { const t = await r.text().catch(() => ''); throw new Error(`Server error ${r.status}${t ? `: ${t.slice(0, 160)}` : ''}`); }
  const t = r.status === 204 ? '' : await r.text();
  return (t ? JSON.parse(t) : null) as T;
}

/* ---------- reading (works signed out, on the public pages too) ---------- */
export async function fetchBoard(): Promise<BoardRow[]> {
  return json<BoardRow[]>(await api('/rest/v1/leaderboard?select=*&order=week_workouts.desc,streak.desc,username.asc&limit=500'));
}
export async function fetchProfile(username: string): Promise<{ profile: PublicProfile; workouts: PublicWorkout[] } | null> {
  const ps = await json<PublicProfile[]>(await api(`/rest/v1/public_profiles?select=user_id,username,display_name,avatar_url,prs,streak,streak_as_of,enabled&handle=eq.${encodeURIComponent(username.toLowerCase())}&enabled=is.true&limit=1`));
  if (!ps.length) return null;
  const workouts = await json<PublicWorkout[]>(await api(`/rest/v1/public_workouts?select=id,date,title,minutes,exercises,sets,reps&user_id=eq.${ps[0].user_id}&order=date.desc&limit=60`));
  return { profile: ps[0], workouts };
}

/* ---------- my profile ---------- */
export async function fetchMine(): Promise<PublicProfile | null> {
  const s = await validToken();
  const rows = await json<PublicProfile[]>(await api(`/rest/v1/public_profiles?select=*&user_id=eq.${s.user.id}`, {}, true));
  const p = rows[0] ?? null;
  setPublicOn(!!p?.enabled);
  return p;
}
export async function usernameFree(u: string): Promise<boolean> {
  const s = await validToken();
  const rows = await json<{ user_id: string }[]>(await api(`/rest/v1/public_profiles?select=user_id&handle=eq.${encodeURIComponent(u.toLowerCase())}`, {}, true));
  return !rows.length || rows[0].user_id === s.user.id;
}
export async function saveMine(p: { username: string; display_name: string | null; avatar_url: string | null; enabled: boolean }, d: AppData, today: ISODate): Promise<void> {
  const s = await validToken();
  if (!USERNAME_RE.test(p.username)) throw new Error('Username: 3–20 letters, numbers or _');
  const r = await api('/rest/v1/public_profiles?on_conflict=user_id', {
    method: 'POST', headers: { Prefer: 'resolution=merge-duplicates,return=minimal' },
    body: JSON.stringify({ user_id: s.user.id, ...p, ...stats(d, today), updated_at: new Date().toISOString() }),
  }, true);
  if (r.status === 409) throw new Error('That username is taken.');
  await json(r);
  setPublicOn(p.enabled);
  if (p.enabled) await publishWorkouts(d);
}

export async function uploadAvatar(file: Blob): Promise<string> {
  const s = await validToken();
  const img = await shrink(file, 512);
  const path = `${s.user.id}/avatar.jpg`;
  const r = await api(`/storage/v1/object/avatars/${path}`, { method: 'POST', headers: { 'Content-Type': 'image/jpeg', 'x-upsert': 'true' }, body: img }, true);
  await json(r);
  return `${SUPABASE_URL}/storage/v1/object/public/avatars/${path}?v=${Date.now()}`;
}

async function shrink(file: Blob, max: number): Promise<Blob> {
  const bmp = await createImageBitmap(file);
  const k = Math.min(1, max / Math.max(bmp.width, bmp.height));
  const cv = document.createElement('canvas');
  cv.width = Math.round(bmp.width * k); cv.height = Math.round(bmp.height * k);
  cv.getContext('2d')!.drawImage(bmp, 0, 0, cv.width, cv.height);
  return new Promise((res, rej) => cv.toBlob((b) => (b ? res(b) : rej(new Error('Could not read that image'))), 'image/jpeg', 0.85));
}

/* ---------- what gets published ---------- */
/** Planned training days in a row that were done, counting back from today. Rest days don't break it; today
 *  only counts once it's done. */
export function trainingStreak(d: AppData, today: ISODate): number {
  const done = new Set(d.sessions.filter((s) => s.status === 'finished').map((s) => s.date));
  let n = 0;
  for (let i = 0; i < 400; i++) {
    const date = addDays(today, -i);
    if (done.has(date)) { n++; continue; }
    const { plan } = planFor(d.programs, d.overrides, date);
    if (plan.type === 'rest' || date === today) continue;
    break;
  }
  return n;
}

/** Best set per exercise: heaviest weight (most reps at it); body-weight moves: most reps. */
export function personalRecords(d: AppData): PR[] {
  const best = new Map<string, PR>();
  const dateOf = new Map(d.sessions.map((s) => [s.id, s.date]));
  for (const x of d.sets) {
    if (x.warmup || x.reps <= 0) continue;
    const ex = d.exercises.find((e) => e.id === x.exerciseId);
    if (!ex) continue;
    const bw = ex.loadType === 'bodyweight' && !x.weight;
    const cur = best.get(ex.id);
    const pr: PR = { name: ex.name, weight: bw ? null : x.weight, reps: x.reps, date: dateOf.get(x.sessionId) ?? '' };
    const better = !cur || (bw ? cur.weight == null && x.reps > cur.reps
      : (cur.weight ?? 0) < x.weight || (cur.weight === x.weight && x.reps > cur.reps));
    if (better) best.set(ex.id, pr);
  }
  return [...best.values()].sort((a, b) => (b.weight ?? 0) - (a.weight ?? 0) || b.reps - a.reps).slice(0, 40);
}

function stats(d: AppData, today: ISODate) {
  return { prs: personalRecords(d), streak: trainingStreak(d, today), streak_as_of: today };
}

export function workoutRows(d: AppData): PublicWorkout[] {
  return d.sessions.filter((s) => s.status === 'finished').map((s) => {
    const sets = d.sets.filter((x) => x.sessionId === s.id && !x.warmup && x.reps > 0);
    const exercises = s.exercises
      .map((se) => ({ name: d.exercises.find((e) => e.id === se.exerciseId)?.name ?? 'Exercise', sets: sets.filter((x) => x.sessionExerciseId === se.id).sort((a, b) => a.index - b.index).map((x) => x.reps) }))
      .filter((e) => e.sets.length);
    return { id: s.id, date: s.date, title: s.title, minutes: workoutMinutes(s, d.sets), exercises, sets: sets.length, reps: sets.reduce((t, x) => t + x.reps, 0) };
  }).filter((w) => w.sets > 0);
}

let publishing: Promise<void> | null = null;
/** Make the public copy match this device: upsert finished workouts, drop ones deleted here, refresh PRs/streak. */
export function publishWorkouts(d: AppData, today?: ISODate): Promise<void> {
  if (publishing) return publishing;
  publishing = (async () => {
    const s = await validToken();
    const rows = workoutRows(d).map((w) => ({ user_id: s.user.id, ...w, updated_at: new Date().toISOString() }));
    for (let i = 0; i < rows.length; i += 200)
      await json(await api('/rest/v1/public_workouts?on_conflict=user_id,id', { method: 'POST', headers: { Prefer: 'resolution=merge-duplicates,return=minimal' }, body: JSON.stringify(rows.slice(i, i + 200)) }, true));
    const there = await json<{ id: string }[]>(await api(`/rest/v1/public_workouts?select=id&user_id=eq.${s.user.id}`, {}, true));
    const keep = new Set(rows.map((r) => r.id));
    const gone = there.map((r) => r.id).filter((id) => !keep.has(id));
    if (gone.length) await json(await api(`/rest/v1/public_workouts?user_id=eq.${s.user.id}&id=in.(${gone.map((g) => `"${g}"`).join(',')})`, { method: 'DELETE' }, true));
    if (today) await json(await api(`/rest/v1/public_profiles?user_id=eq.${s.user.id}`, { method: 'PATCH', headers: { Prefer: 'return=minimal' }, body: JSON.stringify({ ...stats(d, today), updated_at: new Date().toISOString() }) }, true));
  })();
  publishing.finally(() => { publishing = null; });
  return publishing;
}

export async function unpublish(): Promise<void> {
  const s = await validToken();
  await json(await api(`/rest/v1/public_profiles?user_id=eq.${s.user.id}`, { method: 'PATCH', headers: { Prefer: 'return=minimal' }, body: JSON.stringify({ enabled: false }) }, true));
  await json(await api(`/rest/v1/public_workouts?user_id=eq.${s.user.id}`, { method: 'DELETE' }, true));
  setPublicOn(false);
}
