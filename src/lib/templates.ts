import type { DayPlan, PlanItem } from './types';
import { SEED_DAYS } from './seed';
import { carbsFor } from './calc';

// Starting programs offered during setup. Every exercise, set and rep range stays editable in Train → Program.

const it = (ex: string, sets: number, repMin: number, repMax: number): PlanItem =>
  ({ exerciseId: `ex-${ex}`, sets, repMin, repMax, refNote: '', refWeight: null });
const day = (title: string, items: PlanItem[]): DayPlan => ({ title, type: 'lift', items });
export const REST_DAY: DayPlan = { title: 'Rest', type: 'rest', items: [] };
export const RUN_DAY: DayPlan = { title: 'Recovery run & mobility', type: 'run', items: [] };

const PUSH = day('Push', [it('bench', 3, 6, 10), it('incline-db', 3, 8, 12), it('db-ohp', 3, 8, 12), it('lateral', 3, 12, 20), it('rope-pd', 3, 10, 15), it('cable-fly', 2, 12, 15)]);
const PULL = day('Pull', [it('pulldown', 3, 8, 12), it('cs-row', 3, 8, 12), it('cable-row', 2, 10, 12), it('face-pull', 3, 12, 20), it('ez-curl', 3, 8, 12), it('hammer', 2, 8, 12)]);
const LEGS = day('Legs', [it('squat', 3, 6, 10), it('rdl', 3, 8, 10), it('leg-press', 3, 10, 12), it('leg-curl', 3, 10, 15), it('calf', 4, 12, 20), it('knee-raise', 3, 10, 15)]);
const UPPER = day('Upper', [it('bench', 3, 6, 10), it('cs-row', 3, 8, 12), it('db-ohp', 3, 8, 12), it('pulldown', 3, 8, 12), it('ez-curl', 2, 8, 12), it('rope-pd', 2, 10, 15)]);
const LOWER = day('Lower', [it('squat', 3, 6, 10), it('rdl', 3, 8, 10), it('leg-press', 3, 10, 12), it('leg-curl', 3, 10, 15), it('calf', 3, 12, 20), it('ab-wheel', 3, 8, 12)]);
const FULL = day('Full body', [it('squat', 3, 6, 10), it('bench', 3, 6, 10), it('cs-row', 3, 8, 12), it('db-ohp', 2, 8, 12), it('leg-curl', 2, 10, 15), it('ez-curl', 2, 8, 12)]);

export interface ProgramTemplate { id: string; name: string; blurb: string; days: Record<string, DayPlan> }

const mass5: Record<string, DayPlan> = {};
for (const [k, v] of Object.entries(SEED_DAYS)) mass5[k] = { ...v, items: v.items.map((i) => ({ ...i, exerciseId: `ex-${i.exerciseId}` })) };

export const TEMPLATES: ProgramTemplate[] = [
  { id: 'fb3', name: 'Full body, 3 days', blurb: 'Mon / Wed / Fri. Best for starting out or a busy week.', days: { 1: FULL, 2: REST_DAY, 3: FULL, 4: REST_DAY, 5: FULL, 6: REST_DAY, 0: REST_DAY } },
  { id: 'ul4', name: 'Upper / lower, 4 days', blurb: 'Mon upper, Tue lower, Thu upper, Fri lower.', days: { 1: UPPER, 2: LOWER, 3: REST_DAY, 4: UPPER, 5: LOWER, 6: REST_DAY, 0: REST_DAY } },
  { id: 'mass5', name: 'Muscle builder, 5 days', blurb: 'Chest/arms, back, legs, upper, arms + an easy run. Built for gaining size.', days: mass5 },
  { id: 'ppl6', name: 'Push / pull / legs, 6 days', blurb: 'Each muscle twice a week. For experienced lifters.', days: { 1: PUSH, 2: PULL, 3: LEGS, 4: PUSH, 5: PULL, 6: LEGS, 0: REST_DAY } },
];

/** Distinct workout days a template offers, plus run and rest, for assigning to weekdays. */
export function dayOptions(t: ProgramTemplate): DayPlan[] {
  const seen = new Map<string, DayPlan>();
  for (const d of Object.values(t.days)) if (d.type === 'lift' && !seen.has(d.title)) seen.set(d.title, d);
  return [...seen.values(), RUN_DAY, REST_DAY];
}

/* ---------------- Starting targets ---------------- */

export type GoalType = 'gain' | 'lose' | 'maintain';

export interface TargetInput { sex: 'male' | 'female'; age: number; heightIn: number; weightLb: number; goal: GoalType; liftDays: number }
export interface TargetOutput { kcal: number; protein: number; fat: number; carbs: number; paceMin: number; paceMax: number; maintenance: number }

/** Starting estimate only: Mifflin–St Jeor × activity, ± a modest surplus/deficit. Users adjust with weekly reviews. */
export function estimateTargets(i: TargetInput): TargetOutput | null {
  if (!(i.age > 12 && i.age < 100 && i.heightIn > 48 && i.heightIn < 96 && i.weightLb > 70 && i.weightLb < 600)) return null;
  const kg = i.weightLb * 0.453592, cm = i.heightIn * 2.54;
  const bmr = 10 * kg + 6.25 * cm - 5 * i.age + (i.sex === 'male' ? 5 : -161);
  const activity = i.liftDays >= 5 ? 1.55 : i.liftDays >= 3 ? 1.45 : 1.35;
  const maintenance = bmr * activity;
  const adj = i.goal === 'gain' ? 350 : i.goal === 'lose' ? -450 : 0;
  const kcal = Math.round((maintenance + adj) / 50) * 50;
  const protein = Math.round(i.weightLb * (i.goal === 'lose' ? 1.0 : 0.9));
  const fat = Math.round((kcal * 0.28) / 9);
  const carbs = carbsFor(kcal, protein, fat);
  if (carbs == null) return null;
  const pace = i.goal === 'gain' ? [0.25, 0.5] : i.goal === 'lose' ? [0.5, 1] : [0, 0.25];
  return { kcal, protein, fat, carbs: Math.round(carbs), paceMin: pace[0], paceMax: pace[1], maintenance: Math.round(maintenance) };
}
