import type { Ctx, Op } from './store';
import { uid } from './store';
import type { CheckIn, ISODate, MealEntry, Session, SessionExercise, SetLog, ProgramVersion, Goal } from './lib/types';
import { planFor, scaleRecipe, programOn, upgradeSession } from './lib/calc';
export { upgradeSession };
import { consumeInventory } from './lib/plan';
import { localTime, addDays } from './lib/dates';

export function emptyCheckin(date: ISODate): CheckIn {
  return { id: date, weight: null, sleepHours: null, napMin: null, energy: null, appetite: null, discomfort: '', notes: '', supplements: {}, foodComplete: false, updatedAt: Date.now() };
}

/** Save one or more check-in fields independently (merges with the latest stored record). */
export function saveCheckin(c: Ctx, date: ISODate, patch: Partial<CheckIn>, toast?: string) {
  const cur = c.latest().checkins.find((x) => x.id === date) ?? emptyCheckin(date);
  return c.commit([{ store: 'checkins', put: { ...cur, ...patch, id: date, updatedAt: Date.now() } }], { toast, undo: !!toast });
}

/** "Logging for an earlier time": a time chosen for new entries on one date. Lasts an hour after the last use. */
const LT_KEY = 'p175.logTime';
export function getLogTime(date: ISODate): string | null {
  try {
    const v = JSON.parse(localStorage.getItem(LT_KEY) ?? 'null') as { date: string; time: string; at: number } | null;
    return v && v.date === date && Date.now() - v.at < 3600e3 ? v.time : null;
  } catch { return null; }
}
export function setLogTime(date: ISODate, time: string | null) {
  try { if (time) localStorage.setItem(LT_KEY, JSON.stringify({ date, time, at: Date.now() })); else localStorage.removeItem(LT_KEY); } catch { /* private mode */ }
  window.dispatchEvent(new Event('p175:logtime'));
}

export function nowTimeFor(c: Ctx, date: ISODate, fallback = '12:00'): string {
  const chosen = getLogTime(date);
  if (chosen) { setLogTime(date, chosen); return chosen; }
  // Today (or a late-night entry saved to yesterday) keeps the real clock time; other dates use the usual meal time.
  const lateNight = c.lateNight && date === c.lateNight.yesterday;
  return date === c.today || lateNight ? localTime(Date.now(), c.profile.timezone) : fallback;
}

/** Log servings of a saved meal. Takes prepped portions from inventory (fridge first) and, if given, completes a planned meal. */
export function logRecipe(c: Ctx, recipeId: string, amount: number, date: ISODate = c.activeDate, opts: { plannedId?: string | null; toast?: boolean } = {}) {
  const d = c.latest();
  // Eating something that's on today's plan ticks off that planned meal, so it's never counted twice.
  if (opts.plannedId === undefined) {
    const p = d.plan.find((x) => x.date === date && x.recipeId === recipeId && !(x.mealId && d.meals.some((m) => m.id === x.mealId)));
    if (p) opts = { ...opts, plannedId: p.id };
  }
  const r = d.recipes.find((x) => x.id === recipeId)!;
  const v = d.recipeVersions.find((x) => x.id === r.currentVersionId)!;
  const m = scaleRecipe(v, amount);
  const e: MealEntry = {
    id: uid('m-'), date, time: nowTimeFor(c, date, r.time), name: v.name, source: 'recipe', recipeId: r.id, recipeVersionId: v.id, foodId: null,
    amount, ...m, createdAt: Date.now(), updatedAt: Date.now(),
  };
  const ops: Op[] = [{ store: 'meals', put: e }];
  const used = consumeInventory(d.inventory, recipeId, amount);
  for (const i of used) ops.push({ store: 'inventory', put: i });
  const invUsed = used.map((i) => ({ id: i.id, n: +((d.inventory.find((x) => x.id === i.id)?.portions ?? 0) - i.portions).toFixed(3) }));
  if (opts.plannedId) { const p = d.plan.find((x) => x.id === opts.plannedId); if (p) ops.push({ store: 'plan', put: { ...p, servings: amount, mealId: e.id, invUsed } }); }
  const label = amount === 1 ? v.name : `${+amount.toFixed(2)} × ${v.name}`;
  const left = used.length ? ` · ${+(d.inventory.filter((i) => i.recipeId === recipeId).reduce((s, i) => s + i.portions, 0) - invUsed.reduce((s, u) => s + u.n, 0)).toFixed(2)} prepped left` : '';
  return c.commit(ops, { toast: opts.toast === false ? undefined : `Logged ${label}${left}`, undo: true });
}

/** Undo a completed planned meal: delete its log entry and put any prepped portions back. */
export function uncompletePlanned(c: Ctx, plannedId: string) {
  const d = c.latest();
  const p = d.plan.find((x) => x.id === plannedId); if (!p) return Promise.resolve(false);
  const ops: Op[] = [{ store: 'plan', put: { ...p, mealId: null, invUsed: [] } }];
  if (p.mealId) ops.push({ store: 'meals', del: p.mealId });
  for (const u of p.invUsed ?? []) { const i = d.inventory.find((x) => x.id === u.id); if (i) ops.push({ store: 'inventory', put: { ...i, portions: +(i.portions + u.n).toFixed(3), updatedAt: Date.now() } }); }
  return c.commit(ops, { toast: 'Marked not eaten', undo: true });
}

export function activeSession(c: Ctx, fresh = false): Session | null {
  return (fresh ? c.latest() : c.data).sessions.find((s) => s.status === 'active') ?? null;
}

export function buildSession(c: Ctx, date: ISODate): Session {
  const d = c.latest();
  const { plan, program, weekday } = planFor(d.programs, d.overrides, date);
  const exercises: SessionExercise[] = plan.items.map((i) => {
    const ex = d.exercises.find((e) => e.id === i.exerciseId);
    return {
      id: uid('se-'), exerciseId: i.exerciseId, sets: i.sets, repMin: i.repMin, repMax: i.repMax, refNote: i.refNote, refWeight: i.refWeight,
      skipped: false, done: false, formClean: null, progressionDecision: null, warmups: 0, extraSets: 0,
      equipment: ex ? [ex.machineName, ex.grip, ex.seat].filter(Boolean).join(' · ') : '',
    };
  });
  return {
    id: uid('s-'), date, weekday, title: plan.title, type: plan.type, programVersionId: program?.id ?? null, status: 'active',
    startedAt: Date.now(), finishedAt: null, exercises, drafts: {}, restEndsAt: null, restTotal: 0,
    run: plan.type === 'run' ? { minutes: null, distance: null, effort: null, kind: 'run' } : null, notes: '', updatedAt: Date.now(),
  };
}

export async function startSession(c: Ctx, date: ISODate): Promise<Session | null> {
  const act = activeSession(c, true);
  if (act) { c.setTab('train'); return act; }
  const s = buildSession(c, date);
  const ok = await c.commit([{ store: 'sessions', put: s }]);
  if (ok) c.setTab('train');
  return ok ? s : null;
}

export function saveSession(c: Ctx, s: Session, extra: Op[] = [], toast?: string) {
  return c.commit([{ store: 'sessions', put: { ...s, updatedAt: Date.now() } }, ...extra], { toast, undo: !!toast });
}

export function newSet(s: Session, se: SessionExercise, index: number, side: SetLog['side'], weight: number, reps: number, rir: number | null, warmup: boolean): SetLog {
  return { id: uid('set-'), sessionId: s.id, sessionExerciseId: se.id, exerciseId: se.exerciseId, date: s.date, index, side, weight, reps, rir, warmup, completedAt: Date.now(), updatedAt: Date.now() };
}

/** Create a new program version effective from `from`, derived from the version in force on that date. */
export function programChange(c: Ctx, from: ISODate, mutate: (p: ProgramVersion) => void, note: string): Op {
  const base = programOn(c.data.programs, from) ?? c.data.programs[0];
  const next: ProgramVersion = JSON.parse(JSON.stringify(base));
  next.id = uid('prog-'); next.effectiveFrom = from; next.note = note; next.createdAt = Date.now();
  mutate(next);
  return { store: 'programs', put: next };
}

export function newGoal(from: Goal, patch: Partial<Goal>, effectiveDate: ISODate): Goal {
  return { ...from, ...patch, id: uid('goal-'), effectiveDate, createdAt: Date.now() };
}

/** Did the user already start a session today (so template edits should start tomorrow)? */
export function templateEffectiveDefault(c: Ctx): ISODate {
  return c.data.sessions.some((s) => s.date === c.today) ? addDays(c.today, 1) : c.today;
}
