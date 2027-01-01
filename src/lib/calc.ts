import type {
  AppData, CheckIn, Goal, ISODate, MealEntry, ProgramVersion, RecipeVersion, ScheduleOverride, Session, SetLog,
  Ingredient, DayPlan, SessionExercise,
} from './types';
import { addDays, diffDays, range, weekStart, weekday } from './dates';

/* ---------------- Nutrition ---------------- */

export type Macro = 'kcal' | 'protein' | 'carbs' | 'fat';
export const MACROS: Macro[] = ['kcal', 'protein', 'carbs', 'fat'];

/** Scale per-serving recipe values to an amount; unknown stays unknown (null). Full precision kept. */
export function scaleRecipe(v: RecipeVersion, servings: number): Record<Macro, number | null> {
  const s = (x: number | null) => (x == null ? null : x * servings);
  return { kcal: s(v.kcal), protein: s(v.protein), carbs: s(v.carbs), fat: s(v.fat) };
}

export interface DayTotals {
  kcal: number; protein: number; carbs: number; fat: number;
  /** Count of entries whose value for that macro is unknown. */
  unknown: Record<Macro, number>;
  entries: number;
}

export function dayTotals(meals: MealEntry[], date: ISODate): DayTotals {
  const t: DayTotals = { kcal: 0, protein: 0, carbs: 0, fat: 0, unknown: { kcal: 0, protein: 0, carbs: 0, fat: 0 }, entries: 0 };
  for (const m of meals) {
    if (m.date !== date) continue;
    t.entries++;
    for (const k of MACROS) {
      const v = m[k];
      if (v == null) t.unknown[k]++; else t[k] += v;
    }
  }
  return t;
}

/** "X left" or "X over" — never negative remaining. */
export function remaining(target: number, eaten: number): { value: number; over: boolean } {
  const r = target - eaten;
  return r >= 0 ? { value: r, over: false } : { value: -r, over: true };
}

/** Recalculate carbs keeping protein and fat fixed. Returns null if impossible (negative). */
export function carbsFor(kcal: number, protein: number, fat: number): number | null {
  const c = (kcal - 4 * protein - 9 * fat) / 4;
  if (!isFinite(c) || c < 0 || kcal <= 0 || protein < 0 || fat < 0) return null;
  return Math.round(c * 10) / 10;
}

export function goalOn(goals: Goal[], date: ISODate): Goal | null {
  let best: Goal | null = null;
  for (const g of goals) {
    if (g.effectiveDate <= date && (!best || g.effectiveDate > best.effectiveDate ||
      (g.effectiveDate === best.effectiveDate && g.createdAt > best.createdAt))) best = g;
  }
  return best;
}

/* ---------------- Weight ---------------- */

export function weighIns(checkins: CheckIn[]): { date: ISODate; weight: number }[] {
  return checkins.filter((c) => c.weight != null).map((c) => ({ date: c.id, weight: c.weight as number }))
    .sort((a, b) => (a.date < b.date ? -1 : 1));
}

/** Trailing seven-calendar-day average using recorded days only. */
export function trailingAverage(points: { date: ISODate; weight: number }[]): { date: ISODate; avg: number; n: number }[] {
  return points.map((p) => {
    const win = points.filter((q) => q.date <= p.date && diffDays(p.date, q.date) <= 6);
    return { date: p.date, avg: win.reduce((s, q) => s + q.weight, 0) / win.length, n: win.length };
  });
}

export function latestWeight(checkins: CheckIn[]): { date: ISODate; weight: number } | null {
  const w = weighIns(checkins);
  return w.length ? w[w.length - 1] : null;
}

/* ---------------- Daily stats ---------------- */

/** Hours slept from bed and wake clock times ('HH:MM'); crosses midnight. Null if either is missing or invalid. */
export function sleepFromTimes(bed: string | null | undefined, wake: string | null | undefined): number | null {
  const m = (t: string | null | undefined) => { const x = /^(\d{1,2}):(\d{2})$/.exec(t ?? ''); return x ? Number(x[1]) * 60 + Number(x[2]) : null; };
  const b = m(bed), w = m(wake);
  if (b == null || w == null) return null;
  const mins = (w - b + 1440) % 1440;
  return mins === 0 ? null : Math.round((mins / 60) * 100) / 100;
}

export type DailyMetric = 'sleepHours' | 'sleepQuality' | 'waterOz' | 'steps' | 'energy' | 'mood' | 'stress' | 'soreness' | 'appetite';

/** Average of a daily metric over a date range, using logged days only (missing days are never zero). */
export function metricAverage(checkins: CheckIn[], key: DailyMetric, start: ISODate | null, end: ISODate): { avg: number | null; n: number } {
  const vals = checkins.filter((c) => (!start || c.id >= start) && c.id <= end).map((c) => c[key]).filter((v): v is number => v != null);
  return { avg: vals.length ? vals.reduce((a, b) => a + b, 0) / vals.length : null, n: vals.length };
}

/* ---------------- Progression ---------------- */

export interface ProgressionInput {
  repMin: number;
  repMax: number;
  prescribedSets: number;
  workingSets: { weight: number; reps: number; rir: number | null }[];
  formClean: boolean | null;
  increment: number;
  bodyweight: boolean;
  symptomFlagged: boolean;
}
export type ProgressionResult =
  | { kind: 'suppressed'; reason: string }
  | { kind: 'incomplete' }
  | { kind: 'ask' }
  | { kind: 'repeat'; reason: string }
  | { kind: 'increase'; weight: number; reason: string }
  | { kind: 'reps'; reps: number; reason: string };

export function progression(i: ProgressionInput): ProgressionResult {
  if (i.symptomFlagged) return { kind: 'suppressed', reason: 'Symptom flagged — no progression for this movement.' };
  const sets = i.workingSets.slice(0, i.prescribedSets);
  if (sets.length < i.prescribedSets) return { kind: 'incomplete' };
  const load = sets[0].weight;
  const sameLoad = sets.every((s) => s.weight === load);
  const allTop = sets.every((s) => s.reps >= i.repMax);
  if (!sameLoad) return { kind: 'repeat', reason: 'Loads varied between sets — repeat a single load next time.' };
  if (!allTop) return { kind: 'repeat', reason: `Not every set reached ${i.repMax} reps — repeat ${fmtW(load)}.` };
  const rirKnown = sets.every((s) => s.rir != null);
  if (!rirKnown || i.formClean == null) return { kind: 'ask' };
  const rirOk = sets.every((s) => (s.rir as number) >= 1);
  if (!rirOk || !i.formClean) return { kind: 'repeat', reason: 'Top reps reached but effort or form says hold — repeat.' };
  if (i.bodyweight) return { kind: 'reps', reps: i.repMax + 1, reason: 'All sets hit the top of the range. Aim for one more rep per set.' };
  return { kind: 'increase', weight: load + i.increment, reason: `All ${sets.length} sets hit ${i.repMax} at ${fmtW(load)} with ≥1 RIR and clean form.` };
}

export const fmtW = (w: number) => `${+w.toFixed(2)} lb`;

/** Plates for one side of the bar: barbell weights include a 45 lb bar; plate-loaded machines are split evenly.
 *  Null when there's nothing to load (empty bar, light loads, other load types). */
export function perSide(loadType: string, w: number | null | undefined): { side: number; plates: number[] } | null {
  if (w == null || !isFinite(w)) return null;
  const side = loadType === 'barbell' ? (w - 45) / 2 : loadType === 'plates' ? w / 2 : 0;
  if (side < 2.5) return null;
  const plates: number[] = [];
  let left = side;
  for (const p of [45, 35, 25, 10, 5, 2.5]) while (left >= p - 1e-9) { plates.push(p); left -= p; }
  return { side, plates };
}
export const plateKind = (ex: { loadType: string; plateLoaded?: boolean }) => (ex.loadType === 'machine' && ex.plateLoaded ? 'plates' : ex.loadType);
export const perSideText = (ps: { side: number; plates: number[] }) => `${+ps.side.toFixed(2)}/side: ${ps.plates.join('+')}`;

/** An approved "next time" weight only counts if it is exactly one step up from the heaviest working set of the
 *  last session it followed. Anything else (a typo, or a later session at a different weight) is stale. */
export function approvalValid(approved: { weight: number; reps: number | null; approvedAt: number } | null | undefined,
  prev: { weight: number; reps: number; warmup?: boolean; completedAt?: number }[], increment: number, sessionStart: number): boolean {
  if (!approved || approved.approvedAt >= sessionStart) return false;
  const work = prev.filter((p) => !p.warmup && p.reps > 0);
  if (!work.length) return false;
  const top = Math.max(...work.map((p) => p.weight));
  if (work.some((p) => p.completedAt != null && p.completedAt > approved.approvedAt)) return false;
  return Math.abs(approved.weight - (top + increment)) < 1e-6 || (approved.reps != null && approved.weight === top);
}

/** Today's target for an exercise: the top of the rep range, every set. Once every set reached it last time,
 *  the weight goes up by one increment (still aiming for the top). No history → the plan's starting weight. */
export function sessionGoal(i: { prev: { weight: number; reps: number; warmup?: boolean }[]; repMin: number; repMax: number; refWeight: number | null;
  increment: number; bodyweight: boolean; flagged: boolean; approved?: { weight: number; reps: number | null } | null }): { weight: number | null; reps: number; why: string } | null {
  if (i.approved) return { weight: i.approved.weight, reps: i.approved.reps ?? i.repMax, why: 'approved after last session' };
  const work = i.prev.filter((p) => !p.warmup && p.reps > 0);
  if (!work.length) return i.refWeight != null ? { weight: i.refWeight, reps: i.repMax, why: 'starting weight' } : i.bodyweight ? { weight: null, reps: i.repMax, why: 'first time' } : null;
  const top = Math.max(...work.map((p) => p.weight));
  const atTop = work.filter((p) => p.weight === top);
  const low = Math.min(...atTop.map((p) => p.reps));
  const bw = i.bodyweight && top === 0; // body-weight moves done holding a plate progress like weighted ones
  if (i.flagged) return { weight: bw ? null : top, reps: low, why: 'hold — symptom flagged' };
  if (low >= i.repMax) return bw ? { weight: null, reps: i.repMax + 1, why: 'all sets hit the top — one more rep' } : { weight: top + i.increment, reps: i.repMax, why: `all sets hit ${i.repMax} — add ${+i.increment.toFixed(2)} lb` };
  return { weight: bw ? null : top, reps: i.repMax, why: `last time ${low} — go for ${i.repMax}` };
}

/** Previous completed working sets for the same exercise (exercise id encodes equipment). */
export function previousSets(sessions: Session[], sets: SetLog[], exerciseId: string, beforeSessionId: string | null, beforeDate: ISODate): SetLog[] {
  const candidates = sessions
    .filter((s) => s.id !== beforeSessionId && s.date <= beforeDate && s.status !== 'skipped')
    .sort((a, b) => (a.date === b.date ? b.startedAt - a.startedAt : a.date < b.date ? 1 : -1));
  for (const s of candidates) {
    const got = sets.filter((x) => x.sessionId === s.id && x.exerciseId === exerciseId && !x.warmup)
      .sort((a, b) => a.index - b.index || (a.side < b.side ? -1 : 1));
    if (got.length) return got;
  }
  return [];
}

/* ---------------- Schedule ---------------- */

export function programOn(programs: ProgramVersion[], date: ISODate): ProgramVersion | null {
  let best: ProgramVersion | null = null;
  for (const p of programs) if (p.effectiveFrom <= date && (!best || p.effectiveFrom > best.effectiveFrom ||
    (p.effectiveFrom === best.effectiveFrom && p.createdAt > best.createdAt))) best = p;
  return best;
}

export function planFor(programs: ProgramVersion[], overrides: ScheduleOverride[], date: ISODate):
  { weekday: number; plan: DayPlan; program: ProgramVersion | null; moved: boolean } {
  const prog = programOn(programs, date);
  const ov = overrides.find((o) => o.id === date);
  const wd = ov ? ov.weekday : weekday(date);
  if (wd == null || !prog) return { weekday: weekday(date), plan: { title: ov ? 'Moved — rest' : 'Rest', type: 'rest', items: [] }, program: prog, moved: !!ov };
  return { weekday: wd, plan: prog.days[String(wd)], program: prog, moved: !!ov };
}

/** Push a day's workout to tomorrow and slide the following workouts one day later,
 *  until one lands on a rest day (which absorbs it) — so the next week is back to normal.
 *  Returns override writes plus a short description of what moved. */
export function pushWorkout(programs: ProgramVersion[], overrides: ScheduleOverride[], date: ISODate, now = Date.now()):
  { ops: ({ store: 'overrides'; put: ScheduleOverride } | { store: 'overrides'; del: string })[]; moves: { date: ISODate; title: string }[]; dropped: string | null } {
  const first = planFor(programs, overrides, date);
  if (first.plan.type === 'rest') return { ops: [], moves: [], dropped: null };
  const ops: ({ store: 'overrides'; put: ScheduleOverride } | { store: 'overrides'; del: string })[] = [
    { store: 'overrides', put: { id: date, weekday: null, note: 'Pushed to the next day', createdAt: now } },
  ];
  const moves: { date: ISODate; title: string }[] = [];
  let carry: number = first.weekday, carryTitle = first.plan.title;
  for (let i = 1; i <= 7; i++) {
    const d = addDays(date, i);
    const here = planFor(programs, overrides, d);
    const natural = weekday(d);
    // The weekly rest day stays a rest day; the workout that would land on it is skipped for this week.
    // (Only a push right before a rest day uses it, or the push would just be a skip.)
    if (here.plan.type === 'rest' && i > 1) return { ops, moves, dropped: carryTitle };
    ops.push(carry === natural && !overrides.some((o) => o.id === d && o.weekday !== natural)
      ? { store: 'overrides', del: d }
      : { store: 'overrides', put: { id: d, weekday: carry, note: `Pushed from ${addDays(d, -1)}`, createdAt: now } });
    moves.push({ date: d, title: carryTitle });
    if (here.plan.type === 'rest') return { ops, moves, dropped: null };
    carry = here.weekday; carryTitle = here.plan.title;
  }
  return { ops, moves, dropped: carryTitle };
}

/** Bring an in-progress workout up to the current plan: keeps every logged set and setting,
 *  updates targets, adds new exercises, keeps any extras you added yourself. */
export function upgradeSession(d: AppData, s: Session, plan: DayPlan): Session {
  const left = [...s.exercises];
  const exercises: SessionExercise[] = plan.items.map((i) => {
    const at = left.findIndex((x) => x.exerciseId === i.exerciseId);
    const cur = at >= 0 ? left.splice(at, 1)[0] : null;
    const ex = d.exercises.find((e) => e.id === i.exerciseId);
    return cur
      ? { ...cur, sets: Math.max(cur.sets, i.sets), repMin: i.repMin, repMax: i.repMax, refNote: i.refNote, refWeight: cur.refWeight ?? i.refWeight }
      : { id: `se-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`, exerciseId: i.exerciseId, sets: i.sets, repMin: i.repMin, repMax: i.repMax, refNote: i.refNote, refWeight: i.refWeight,
          skipped: false, done: false, formClean: null, progressionDecision: null, warmups: 0, extraSets: 0,
          equipment: ex ? [ex.machineName, ex.grip, ex.seat].filter(Boolean).join(' · ') : '' };
  });
  return { ...s, title: plan.title, exercises: [...exercises, ...left], updatedAt: Date.now() };
}

/* ---------------- Shopping list ---------------- */

export function shoppingList(selections: { ingredients: Ingredient[]; portions: number }[]): string[] {
  const merged = new Map<string, { name: string; unit: string; qty: number | null; count: number }>();
  const order: string[] = [];
  for (const sel of selections) for (const ing of sel.ingredients) {
    const key = `${ing.name.trim().toLowerCase()}|${ing.unit.trim().toLowerCase()}`;
    const ex = merged.get(key);
    const q = ing.qty == null ? null : ing.qty * sel.portions;
    if (ex) { ex.qty = ex.qty == null || q == null ? null : ex.qty + q; ex.count++; }
    else { merged.set(key, { name: ing.name.trim(), unit: ing.unit.trim(), qty: q, count: 1 }); order.push(key); }
  }
  return order.map((k) => {
    const m = merged.get(k)!;
    if (m.qty == null) return m.unit ? `${m.name} (${m.unit})` : m.name;
    const q = +m.qty.toFixed(2);
    return `${m.name} — ${q}${m.unit ? ' ' + m.unit : ''}`;
  });
}

/* ---------------- Weekly review ---------------- */

export interface WeekStats {
  start: ISODate; end: ISODate;
  weighIns: number; meanWeight: number | null;
  completeFoodDays: number; avgKcal: number | null; avgProtein: number | null;
  sleepNights: number; avgSleep: number | null;
  avgSleepQuality: number | null; avgWater: number | null; avgSteps: number | null; avgEnergy: number | null;
  scheduledLifts: number; completedLifts: number; skipped: number; workingSets: number;
  eligible: boolean;
}

export function weekStats(d: AppData, start: ISODate, minWeighIns: number, minFood: number): WeekStats {
  const end = addDays(start, 6);
  const days = range(start, end);
  const ck = d.checkins.filter((c) => c.id >= start && c.id <= end);
  const w = ck.filter((c) => c.weight != null).map((c) => c.weight as number);
  const complete = ck.filter((c) => c.foodComplete).map((c) => c.id);
  const totals = complete.map((date) => dayTotals(d.meals, date));
  const protKnown = totals.filter((t) => t.unknown.protein === 0);
  const sleep = ck.filter((c) => c.sleepHours != null).map((c) => c.sleepHours as number);
  let scheduled = 0;
  for (const day of days) if (planFor(d.programs, d.overrides, day).plan.type === 'lift') scheduled++;
  const sess = d.sessions.filter((s) => s.date >= start && s.date <= end && s.type === 'lift');
  const completed = sess.filter((s) => s.status === 'finished').length;
  const skipped = sess.filter((s) => s.status === 'skipped').length;
  const ids = new Set(sess.map((s) => s.id));
  const workingSets = d.sets.filter((s) => ids.has(s.sessionId) && !s.warmup).length;
  const mean = (a: number[]) => (a.length ? a.reduce((x, y) => x + y, 0) / a.length : null);
  return {
    start, end, weighIns: w.length, meanWeight: mean(w),
    completeFoodDays: complete.length, avgKcal: mean(totals.map((t) => t.kcal)),
    avgProtein: protKnown.length ? mean(protKnown.map((t) => t.protein)) : null,
    sleepNights: sleep.length, avgSleep: mean(sleep),
    avgSleepQuality: metricAverage(ck, 'sleepQuality', null, end).avg, avgWater: metricAverage(ck, 'waterOz', null, end).avg,
    avgSteps: metricAverage(ck, 'steps', null, end).avg, avgEnergy: metricAverage(ck, 'energy', null, end).avg,
    scheduledLifts: scheduled, completedLifts: completed, skipped, workingSets,
    eligible: w.length >= minWeighIns && complete.length >= minFood,
  };
}

export type ReviewAction =
  | { kind: 'insufficient'; missing: string[] }
  | { kind: 'settling'; message: string }
  | { kind: 'eat-to-target'; message: string }
  | { kind: 'hold'; message: string; belowPace?: boolean; reviewWaist?: boolean }
  | { kind: 'change'; delta: number; message: string };

export interface Review {
  latest: WeekStats; previous: WeekStats;
  change: number | null;
  goal: Goal | null;
  action: ReviewAction;
  calculation: string;
}

/** Latest *completed* Monday–Sunday week relative to `today`. */
export function lastCompletedWeekStart(today: ISODate): ISODate {
  const ws = weekStart(today);
  return addDays(ws, -7);
}

function classify(change: number): 'loss' | 'slow' | 'hold' | 'fastish' | 'fast' {
  if (change < 0) return 'loss';
  if (change < 0.25) return 'slow';
  if (change <= 0.75) return 'hold';
  if (change <= 1) return 'fastish';
  return 'fast';
}

export function weeklyReview(d: AppData, today: ISODate): Review {
  const p = d.profile[0];
  const minW = p?.reviewMinWeighIns ?? 4, minF = p?.reviewMinFoodLogs ?? 5;
  const ls = lastCompletedWeekStart(today);
  const latest = weekStats(d, ls, minW, minF);
  const previous = weekStats(d, addDays(ls, -7), minW, minF);
  const goal = goalOn(d.goals, latest.end);
  const base = { latest, previous, goal };
  const missing: string[] = [];
  for (const [label, w] of [['Latest week', latest], ['Previous week', previous]] as const) {
    if (w.weighIns < minW) missing.push(`${label}: ${w.weighIns}/${minW} weigh-ins`);
    if (w.completeFoodDays < minF) missing.push(`${label}: ${w.completeFoodDays}/${minF} completed food logs`);
  }
  const change = latest.meanWeight != null && previous.meanWeight != null ? latest.meanWeight - previous.meanWeight : null;
  if (missing.length || change == null || !goal) {
    return { ...base, change, action: { kind: 'insufficient', missing: missing.length ? missing : ['No goal set'] }, calculation: 'Holding targets until both weeks have enough data.' };
  }
  const calc = `Mean ${latest.meanWeight!.toFixed(2)} − ${previous.meanWeight!.toFixed(2)} = ${change >= 0 ? '+' : ''}${change.toFixed(2)} lb/week`;
  // Hold after any target change until two full weeks on the new goal.
  if (goal.effectiveDate > previous.start) {
    return { ...base, change, action: { kind: 'settling', message: `Targets changed on ${goal.effectiveDate}. Hold until two full weeks on the new goal.` }, calculation: calc };
  }
  const goalType = p?.goalType ?? 'gain';
  if (goalType !== 'gain') {
    const dir = change < 0 ? 'down' : change > 0 ? 'up' : 'flat';
    return { ...base, change, action: { kind: 'hold', message: `Trend is ${dir} ${Math.abs(change).toFixed(2)} lb/week. Automatic calorie suggestions are tuned for gaining, so targets hold — adjust them in Plan if the trend isn't what you want.` }, calculation: calc };
  }
  if (latest.avgKcal != null && latest.avgKcal < goal.kcal - 150) {
    return { ...base, change, action: { kind: 'eat-to-target', message: `You averaged ${Math.round(latest.avgKcal)} kcal vs ${goal.kcal} target. Reach the existing goal first.` }, calculation: calc };
  }
  const c = classify(change);
  if (c === 'loss') return { ...base, change, action: { kind: 'change', delta: 250, message: 'Weight went down. Suggest +250 kcal/day.' }, calculation: calc };
  if (c === 'slow') return { ...base, change, action: { kind: 'change', delta: 150, message: 'Gain under 0.25 lb/week. Suggest +150 kcal/day.' }, calculation: calc };
  if (c === 'hold') {
    const below = change < goal.weeklyGainMin;
    return { ...base, change, action: { kind: 'hold', belowPace: below, message: below ? `Hold. Gain is below your preferred ${goal.weeklyGainMin}–${goal.weeklyGainMax} lb pace.` : 'On pace. Hold targets.' }, calculation: calc };
  }
  if (c === 'fastish') return { ...base, change, action: { kind: 'hold', reviewWaist: true, message: 'Gaining 0.75–1 lb/week. Check your waist measurement and hold.' }, calculation: calc };
  // > 1 lb: need two consecutive eligible comparisons
  const prev2 = weekStats(d, addDays(ls, -14), minW, minF);
  const prevChange = previous.eligible && prev2.eligible && previous.meanWeight != null && prev2.meanWeight != null
    ? previous.meanWeight - prev2.meanWeight : null;
  if (prevChange != null && prevChange > 1) {
    return { ...base, change, action: { kind: 'change', delta: -150, message: 'Above 1 lb/week for two comparisons in a row. Suggest −150 kcal/day.' }, calculation: `${calc}; previous comparison +${prevChange.toFixed(2)}` };
  }
  return { ...base, change, action: { kind: 'hold', reviewWaist: true, message: 'Above 1 lb/week once. Check waist and hold; a second fast week would suggest −150.' }, calculation: calc };
}

/** Preview a calorie change: keep protein & fat, recalc carbs. */
export function previewGoalChange(goal: Goal, delta: number): { kcal: number; protein: number; fat: number; carbs: number | null } {
  const kcal = goal.kcal + delta;
  return { kcal, protein: goal.protein, fat: goal.fat, carbs: carbsFor(kcal, goal.protein, goal.fat) };
}

/* ---------------- Lift comparisons ---------------- */

/** Best set per rep count, for comparing weights at matching reps. */
export function bestByReps(sets: SetLog[]): Map<number, number> {
  const m = new Map<number, number>();
  for (const s of sets) if (!s.warmup) m.set(s.reps, Math.max(m.get(s.reps) ?? 0, s.weight));
  return m;
}

export function liftComparison(d: AppData, exerciseId: string, a: { start: ISODate; end: ISODate }, b: { start: ISODate; end: ISODate }) {
  const inR = (r: { start: ISODate; end: ISODate }) => d.sets.filter((s) => s.exerciseId === exerciseId && s.date >= r.start && s.date <= r.end && !s.warmup);
  const A = bestByReps(inR(a)), B = bestByReps(inR(b));
  const rows: { reps: number; before: number; after: number }[] = [];
  for (const [reps, w] of B) if (A.has(reps)) rows.push({ reps, before: A.get(reps)!, after: w });
  return { rows: rows.sort((x, y) => x.reps - y.reps), beforeCount: inR(a).length, afterCount: inR(b).length };
}
