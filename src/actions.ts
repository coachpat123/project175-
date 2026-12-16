import type { Ctx, Op } from './store';
import { uid } from './store';
import type { CheckIn, ISODate, MealEntry, Session, SessionExercise, SetLog, ProgramVersion, Goal } from './lib/types';
import { planFor, scaleRecipe, programOn } from './lib/calc';
import { localTime, addDays } from './lib/dates';

export function emptyCheckin(date: ISODate): CheckIn {
  return { id: date, weight: null, sleepHours: null, napMin: null, energy: null, appetite: null, discomfort: '', notes: '', supplements: {}, foodComplete: false, updatedAt: Date.now() };
}

/** Save one or more check-in fields independently (merges with the latest stored record). */
export function saveCheckin(c: Ctx, date: ISODate, patch: Partial<CheckIn>, toast?: string) {
  const cur = c.latest().checkins.find((x) => x.id === date) ?? emptyCheckin(date);
  return c.commit([{ store: 'checkins', put: { ...cur, ...patch, id: date, updatedAt: Date.now() } }], { toast, undo: !!toast });
}

export function nowTimeFor(c: Ctx, date: ISODate, fallback = '12:00'): string {
  // Today (or a late-night entry saved to yesterday) keeps the real clock time; other dates use the usual meal time.
  const lateNight = c.lateNight && date === c.lateNight.yesterday;
  return date === c.today || lateNight ? localTime(Date.now(), c.profile.timezone) : fallback;
}

export function logRecipe(c: Ctx, recipeId: string, amount: number, date: ISODate = c.activeDate) {
  const r = c.data.recipes.find((x) => x.id === recipeId)!;
  const v = c.data.recipeVersions.find((x) => x.id === r.currentVersionId)!;
  const m = scaleRecipe(v, amount);
  const e: MealEntry = {
    id: uid('m-'), date, time: nowTimeFor(c, date, r.time), name: v.name, source: 'recipe', recipeId: r.id, recipeVersionId: v.id, foodId: null,
    amount, ...m, createdAt: Date.now(), updatedAt: Date.now(),
  };
  const label = amount === 1 ? v.name : `${+amount.toFixed(2)} × ${v.name}`;
  return c.commit([{ store: 'meals', put: e }], { toast: `Logged ${label}`, undo: true });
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
