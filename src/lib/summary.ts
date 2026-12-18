import type { AppData, ISODate, Session, SetLog } from './types';
import { dayTotals, goalOn, liftComparison, weeklyReview, previousSets } from './calc';
import { addDays, fmtDate } from './dates';

const r1 = (n: number | null | undefined) => (n == null ? '—' : String(Math.round(n * 10) / 10));

export function todaySummary(d: AppData, date: ISODate): string {
  const g = goalOn(d.goals, date);
  const t = dayTotals(d.meals, date);
  const c = d.checkins.find((x) => x.id === date);
  const sess = d.sessions.filter((s) => s.date === date);
  const exName = new Map(d.exercises.map((e) => [e.id, e.name]));
  const lines = [`CryptoFit — ${fmtDate(date, { weekday: true, year: true })}`];
  lines.push(`Weight: ${c?.weight != null ? c.weight + ' lb' : 'not logged'}`);
  const part = (k: 'protein' | 'carbs' | 'fat') => (t.unknown[k] ? ` (partial: ${t.unknown[k]} entr${t.unknown[k] > 1 ? 'ies' : 'y'} unknown)` : '');
  lines.push(`Food: ${Math.round(t.kcal)} / ${g?.kcal ?? '—'} kcal · protein ${r1(t.protein)} / ${g?.protein ?? '—'} g${part('protein')} · carbs ${r1(t.carbs)} g${part('carbs')} · fat ${r1(t.fat)} g${part('fat')}${c?.foodComplete ? ' · day marked complete' : ' · log not marked complete'}`);
  for (const m of d.meals.filter((m) => m.date === date).sort((a, b) => (a.time < b.time ? -1 : 1)))
    lines.push(`  - ${m.time} ${m.name} ×${+m.amount.toFixed(2)}: ${r1(m.kcal)} kcal, P ${r1(m.protein)}`);
  for (const s of sess) {
    lines.push(`Training: ${s.title} (${s.status})`);
    for (const ex of s.exercises) {
      const sets = d.sets.filter((x) => x.sessionId === s.id && x.sessionExerciseId === ex.id && !x.warmup).sort((a, b) => a.index - b.index);
      if (sets.length) lines.push(`  - ${exName.get(ex.exerciseId)}: ${sets.map((x) => `${x.weight}×${x.reps}${x.side !== 'both' ? x.side : ''}${x.rir != null ? ` @${x.rir}RIR` : ''}`).join(', ')}`);
      else if (ex.skipped) lines.push(`  - ${exName.get(ex.exerciseId)}: skipped`);
    }
    if (s.run) lines.push(`  - ${s.run.kind}: ${s.run.minutes ?? '—'} min, ${s.run.distance ?? '—'} mi, effort ${s.run.effort ?? '—'}/10`);
  }
  if (c) {
    if (c.sleepHours != null) lines.push(`Sleep: ${c.sleepHours} h${c.bedTime && c.wakeTime ? ` (${c.bedTime}–${c.wakeTime})` : ''}${c.sleepQuality != null ? `, quality ${c.sleepQuality}/10` : ''}${c.napMin ? ` + ${c.napMin} min nap` : ''}`);
    if (c.waterOz != null || c.steps != null) lines.push(`Water ${c.waterOz ?? '—'} oz · Steps ${c.steps ?? '—'}`);
    const sc = ([['Energy', c.energy], ['Mood', c.mood], ['Stress', c.stress], ['Soreness', c.soreness], ['Appetite', c.appetite]] as [string, number | null | undefined][]).filter(([, v]) => v != null);
    if (sc.length) lines.push(sc.map(([k, v]) => `${k} ${v}/10`).join(' · '));
    if (c.discomfort) lines.push(`Discomfort: ${c.discomfort}`);
    if (c.notes) lines.push(`Notes: ${c.notes}`);
  }
  return lines.join('\n');
}

export function weeklySummary(d: AppData, today: ISODate, includeSymptoms: boolean): string {
  const rv = weeklyReview(d, today);
  const L = rv.latest, P = rv.previous;
  const lines = [`CryptoFit weekly check-in — ${fmtDate(L.start)} to ${fmtDate(L.end, { year: true })}`];
  lines.push(`Coverage: ${L.weighIns}/7 weigh-ins, ${L.completeFoodDays}/7 completed food logs, ${L.sleepNights}/7 nights of sleep logged (previous week: ${P.weighIns} weigh-ins, ${P.completeFoodDays} food logs)`);
  lines.push(`Average weight: ${r1(L.meanWeight)} lb (previous ${r1(P.meanWeight)} lb) · change ${rv.change == null ? 'n/a' : (rv.change >= 0 ? '+' : '') + rv.change.toFixed(2) + ' lb'}`);
  lines.push(`Average intake on complete days: ${L.avgKcal == null ? '—' : Math.round(L.avgKcal)} kcal, protein ${r1(L.avgProtein)} g`);
  if (rv.goal) lines.push(`Targets: ${rv.goal.kcal} kcal, P ${rv.goal.protein} g, C ${rv.goal.carbs} g, F ${rv.goal.fat} g; pace ${rv.goal.weeklyGainMin}–${rv.goal.weeklyGainMax} lb/week`);
  lines.push(`Sleep: ${L.avgSleep == null ? '—' : r1(L.avgSleep) + ' h avg'}${L.avgSleepQuality != null ? `, quality ${r1(L.avgSleepQuality)}/10` : ''} · Water ${L.avgWater == null ? '—' : Math.round(L.avgWater) + ' oz/day'} · Steps ${L.avgSteps == null ? '—' : Math.round(L.avgSteps).toLocaleString('en-US') + '/day'} · Energy ${r1(L.avgEnergy)}/10 (averages of logged days)`);
  lines.push(`Training: ${L.completedLifts}/${L.scheduledLifts} scheduled lifts completed, ${L.skipped} skipped, ${L.workingSets} working sets`);
  for (const id of ['ex-bench', 'ex-incline-db', 'ex-incline-bb', 'ex-preacher', 'ex-ez-curl', 'ex-incline-curl', 'ex-hammer', 'ex-bayesian']) {
    const ex = d.exercises.find((e) => e.id === id); if (!ex) continue;
    const cmp = liftComparison(d, id, { start: P.start, end: P.end }, { start: L.start, end: L.end });
    if (cmp.afterCount === 0) continue;
    const best = previousSets(d.sessions, d.sets, id, null, L.end).filter((s) => s.date >= L.start);
    const top = best.length ? best.reduce((a, b) => (b.weight > a.weight || (b.weight === a.weight && b.reps > a.reps) ? b : a)) : null;
    const comp = cmp.rows.length ? ' · ' + cmp.rows.map((r) => `${r.reps} reps: ${r.before}→${r.after}`).join(', ') : ' · no matching-rep comparison';
    lines.push(`  - ${ex.name}: best ${top ? `${top.weight}×${top.reps}` : '—'}${comp}`);
  }
  if (includeSymptoms) {
    const sy = d.symptoms.filter((s) => s.date >= L.start && s.date <= L.end);
    lines.push(sy.length ? `Symptoms: ${sy.map((s) => `${s.date} ${s.kind} ${s.location}${s.notes ? ` (${s.notes})` : ''}`).join('; ')}` : 'Symptoms: none flagged');
  }
  lines.push(`Calculation: ${rv.calculation}`);
  const a = rv.action;
  const next = a.kind === 'insufficient' ? `Hold targets — missing data: ${a.missing.join('; ')}` : a.message;
  lines.push(`Next steps: ${next}`);
  lines.push(`Questions: Am I gaining at the intended pace? Which lifts improved? What should I change next week?`);
  return lines.join('\n');
}

export const weekRangeLabel = (start: ISODate) => `${fmtDate(start)}–${fmtDate(addDays(start, 6))}`;

/** Shareable workout for a day: one totals line per exercise (sets · weight · reps) and a day total. Warm-ups left out. */
/** Workout length = start → last logged set (so forgetting to tap Finish doesn't inflate it).
 *  No sets yet: finished workouts use Finish; ones in progress count the time so far. */
export function workoutMinutes(s: Session, sets: SetLog[]): number | null {
  const last = sets.filter((x) => x.sessionId === s.id).reduce((m, x) => Math.max(m, x.completedAt), 0);
  const end = last > 0 ? last : s.finishedAt ?? (s.status === 'active' ? Date.now() : null);
  if (end == null) return null;
  const min = Math.round(Math.max(0, end - s.startedAt) / 60000);
  return min > 0 ? Math.min(min, 300) : null;
}

export function workoutSummary(d: AppData, date: ISODate): string | null {
  const sess = d.sessions.filter((s) => s.date === date && s.type !== 'rest');
  if (!sess.length) return null;
  const exName = new Map(d.exercises.map((e) => [e.id, e.name]));
  const lines: string[] = [];
  let allSets = 0, allReps = 0;
  for (const s of sess) {
    const mins = workoutMinutes(s, d.sets);
    lines.push(`💪 ${s.title} — ${fmtDate(date, { weekday: true })}${mins ? ` · ${mins} min` : ''}`, '');
    if (s.run) { lines.push(`${s.run.kind === 'walk' ? 'Walk' : s.run.kind === 'rest' ? 'Rest' : 'Run'}: ${s.run.minutes ?? '—'} min${s.run.distance ? `, ${s.run.distance} mi` : ''}${s.run.effort ? ` · effort ${s.run.effort}/10` : ''}`); }
    for (const ex of s.exercises) {
      const sets = d.sets.filter((x) => x.sessionId === s.id && x.sessionExerciseId === ex.id && !x.warmup).sort((a, b) => a.index - b.index || a.completedAt - b.completedAt);
      if (!sets.length) continue;
      const reps = sets.reduce((n, x) => n + x.reps, 0);
      const ws = sets.map((x) => x.weight).filter((w) => w > 0);
      const lo = ws.length ? Math.min(...ws) : 0, hi = ws.length ? Math.max(...ws) : 0;
      const w = !ws.length ? 'BW' : lo === hi ? `${+hi.toFixed(1)} lb` : `${+lo.toFixed(1)}–${+hi.toFixed(1)} lb`;
      lines.push(`${exName.get(ex.exerciseId) ?? 'Exercise'}: ${sets.length} sets · ${w} · ${reps} reps`);
      allSets += sets.length; allReps += reps;
    }
  }
  if (!allSets && !sess.some((s) => s.run)) return null;
  if (allSets) lines.push('', `Total: ${allSets} sets · ${allReps} reps`);
  return lines.join('\n');
}

export interface FlexStats {
  label: string; title: string; volume: number; sets: number; reps: number; workouts: number; minutes: number;
  top: { name: string; weight: number; reps: number } | null; prs: number;
}

/** Numbers for the shareable flex card: the day (or last 7/30 days) ending on `end`. Warm-ups left out. */
export function flexStats(d: AppData, end: ISODate, days: 1 | 7 | 30): FlexStats | null {
  const start = addDays(end, -(days - 1));
  const sess = d.sessions.filter((s) => s.date >= start && s.date <= end && s.status !== 'skipped' && s.type === 'lift');
  const ids = new Set(sess.map((s) => s.id));
  const sets = d.sets.filter((x) => ids.has(x.sessionId) && !x.warmup);
  if (!sets.length) return null;
  const exName = new Map(d.exercises.map((e) => [e.id, e.name]));
  let top: FlexStats['top'] = null;
  for (const x of sets) if (x.weight > 0 && (!top || x.weight > top.weight || (x.weight === top.weight && x.reps > top.reps))) top = { name: exName.get(x.exerciseId) ?? 'Lift', weight: x.weight, reps: x.reps };
  // PRs: exercises whose best weight in the period beats every earlier session
  let prs = 0;
  const byEx = new Map<string, number>();
  for (const x of sets) if (x.weight > 0) byEx.set(x.exerciseId, Math.max(byEx.get(x.exerciseId) ?? 0, x.weight));
  const before = new Set(d.sessions.filter((s) => s.date < start && s.status !== 'skipped').map((s) => s.id));
  for (const [ex, best] of byEx) {
    const prev = d.sets.filter((x) => x.exerciseId === ex && before.has(x.sessionId) && !x.warmup).reduce((m, x) => Math.max(m, x.weight), 0);
    if (prev > 0 && best > prev) prs++;
  }
  const worked = sess.filter((s) => sets.some((x) => x.sessionId === s.id));
  const minutes = worked.reduce((m, s) => m + (workoutMinutes(s, d.sets) ?? 0), 0);
  const label = days === 1 ? fmtDate(end, { weekday: true }) : `${fmtDate(start)} – ${fmtDate(end)}`;
  const title = days === 1 ? (worked.map((s) => s.title).join(' + ') || 'Workout') : days === 7 ? 'Last 7 days' : 'Last 30 days';
  return {
    label, title, volume: sets.reduce((n, x) => n + x.weight * x.reps, 0), sets: sets.length, reps: sets.reduce((n, x) => n + x.reps, 0),
    workouts: worked.length, minutes: Math.round(minutes), top, prs,
  };
}
