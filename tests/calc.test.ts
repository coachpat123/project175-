import { test } from 'node:test';
import assert from 'node:assert/strict';
import { seedData } from '../src/lib/seed';
import { PROFILE_SEED } from '../src/lib/profile-seed';
import { emptyData, type AppData, type MealEntry, type CheckIn, type Goal } from '../src/lib/types';
import {
  progression, dayTotals, scaleRecipe, remaining, carbsFor, weeklyReview, previewGoalChange, trailingAverage,
  shoppingList, planFor, goalOn, previousSets, sleepFromTimes, metricAverage,
} from '../src/lib/calc';
import { lateNightChoice, localDate, addDays, weekStart, weekday } from '../src/lib/dates';
import { buildBackup, validateBackup, csvExports } from '../src/lib/backup';
import { estimateTargets, TEMPLATES, dayOptions } from '../src/lib/templates';
import { FOOD_LIBRARY, macrosForGrams, defaultPortion, unitsFor, amountLabel } from '../src/lib/foodlib';
import { weeklySummary } from '../src/lib/summary';

const NOW = Date.UTC(2026, 11, 15, 20, 0); // Tue Dec 15 2026, 2 PM Chicago
const TODAY = '2026-12-15';

function seeded(): AppData {
  return { ...emptyData(), ...seedData(TODAY, NOW) } as AppData;
}

const meal = (date: string, name: string, kcal: number | null, protein: number | null = null, amount = 1): MealEntry => ({
  id: Math.random().toString(36), date, time: '12:00', name, source: 'manual', recipeId: null, recipeVersionId: null, foodId: null,
  amount, kcal, protein, carbs: null, fat: null, createdAt: 0, updatedAt: 0,
});
const ck = (date: string, weight: number | null, foodComplete = false): CheckIn => ({
  id: date, weight, sleepHours: null, napMin: null, energy: null, appetite: null, discomfort: '', notes: '', supplements: {}, foodComplete, updatedAt: 0,
});

test('fresh profile uses the editable starting values, 2,900 kcal, no invented history', () => {
  const d = seeded();
  const p = d.profile[0];
  assert.equal(p.startWeight, PROFILE_SEED.startWeight); assert.equal(p.goalWeight, PROFILE_SEED.goalWeight);
  assert.equal(goalOn(d.goals, TODAY)!.kcal, 2900);
  assert.equal(d.sessions.length, 0); assert.equal(d.sets.length, 0); assert.equal(d.meals.length, 0); assert.equal(d.checkins.length, 0);
});

test('seed uses stable ids so re-seeding cannot duplicate templates', () => {
  const a = seedData(TODAY, NOW), b = seedData(TODAY, NOW + 1000);
  assert.deepEqual(a.exercises!.map((e) => e.id), b.exercises!.map((e) => e.id));
  assert.deepEqual(a.recipes!.map((e) => e.id), b.recipes!.map((e) => e.id));
  const ids = a.exercises!.map((e) => e.id);
  assert.equal(new Set(ids).size, ids.length);
});

test('starter day totals ≈ 2,899 kcal and two half shakes = 745', () => {
  const d = seeded();
  const v = (id: string) => d.recipeVersions.find((r) => r.recipeId === id)!;
  const half = scaleRecipe(v('rc-shake'), 0.5);
  const meals = [meal(TODAY, 'Oat shake', half.kcal, half.protein, 0.5), meal(TODAY, 'Oat shake', half.kcal, half.protein, 0.5)];
  assert.equal(dayTotals(meals, TODAY).kcal, 745);
  const full = ['rc-bagel', 'rc-shake', 'rc-chicken-bowl', 'rc-travel-snack', 'rc-beef-bowl'].map((id) => meal('2026-12-16', id, scaleRecipe(v(id), 1).kcal, null));
  const t = dayTotals(full, '2026-12-16');
  assert.equal(t.kcal, 2899);
  assert.equal(t.unknown.protein, 5, 'unknown protein is flagged as partial, not zero');
  assert.deepEqual(remaining(2900, 3020), { value: 120, over: true });
});

test('progression: 135×8/8/7 repeats; 135×8/8/8 @2 RIR clean suggests 140', () => {
  const base = { repMin: 6, repMax: 8, prescribedSets: 3, increment: 5, bodyweight: false, symptomFlagged: false };
  const r1 = progression({ ...base, formClean: true, workingSets: [{ weight: 135, reps: 8, rir: 2 }, { weight: 135, reps: 8, rir: 2 }, { weight: 135, reps: 7, rir: 1 }] });
  assert.equal(r1.kind, 'repeat');
  const r2 = progression({ ...base, formClean: true, workingSets: [{ weight: 135, reps: 8, rir: 2 }, { weight: 135, reps: 8, rir: 2 }, { weight: 135, reps: 8, rir: 2 }] });
  assert.equal(r2.kind, 'increase'); assert.equal((r2 as { weight: number }).weight, 140);
  const ask = progression({ ...base, formClean: null, workingSets: [{ weight: 135, reps: 8, rir: null }, { weight: 135, reps: 8, rir: 2 }, { weight: 135, reps: 8, rir: 2 }] });
  assert.equal(ask.kind, 'ask');
  const flagged = progression({ ...base, symptomFlagged: true, formClean: true, workingSets: [{ weight: 135, reps: 8, rir: 2 }, { weight: 135, reps: 8, rir: 2 }, { weight: 135, reps: 8, rir: 2 }] });
  assert.equal(flagged.kind, 'suppressed');
  const bw = progression({ ...base, bodyweight: true, repMin: 8, repMax: 12, formClean: true, workingSets: [{ weight: 0, reps: 12, rir: 1 }, { weight: 0, reps: 12, rir: 1 }, { weight: 0, reps: 12, rir: 1 }] });
  assert.equal(bw.kind, 'reps');
});

test('late night: 12:30 AM offers yesterday; snack saved to yesterday leaves today unchanged', () => {
  const at = Date.UTC(2026, 11, 16, 6, 30); // 12:30 AM Chicago, Dec 16
  const ch = lateNightChoice(at, 'America/Chicago');
  assert.deepEqual(ch, { today: '2026-12-16', yesterday: '2026-12-15' });
  assert.equal(lateNightChoice(Date.UTC(2026, 11, 16, 9, 30), 'America/Chicago'), null); // 3:30 AM
  const meals = [meal('2026-12-15', 'Late snack', 300)];
  assert.equal(dayTotals(meals, '2026-12-16').kcal, 0);
  assert.equal(dayTotals(meals, '2026-12-15').kcal, 300);
  assert.equal(localDate(at, 'America/Chicago'), '2026-12-16');
});

function weekData(means: [number, number], completeDays = 5, kcal = 2900): AppData {
  const d = seeded();
  const latestStart = addDays(weekStart(TODAY), -7);
  const prevStart = addDays(latestStart, -7);
  const fill = (start: string, mean: number) => {
    const offs = [-0.2, 0.2, -0.1, 0.1]; // 4 weigh-ins averaging to mean
    offs.forEach((o, i) => d.checkins.push(ck(addDays(start, i), +(mean + o).toFixed(2), i < completeDays)));
    for (let i = 4; i < completeDays; i++) d.checkins.push(ck(addDays(start, i), null, true));
    for (let i = 0; i < completeDays; i++) d.meals.push(meal(addDays(start, i), 'Day', kcal, 150));
  };
  fill(prevStart, means[0]); fill(latestStart, means[1]);
  return d;
}

test('weekly review: means 153.0 → 153.5 show +0.5 and hold', () => {
  const rv = weeklyReview(weekData([153.0, 153.5]), TODAY);
  assert.ok(Math.abs(rv.change! - 0.5) < 1e-9);
  assert.equal(rv.action.kind, 'hold');
});

test('weekly review: missing weeks never create recommendations', () => {
  const rv = weeklyReview(seeded(), TODAY);
  assert.equal(rv.action.kind, 'insufficient');
  const rv2 = weeklyReview(weekData([153, 153.1], 4), TODAY); // only 4 complete food logs
  assert.equal(rv2.action.kind, 'insufficient');
});

test('weekly review branches', () => {
  assert.equal((weeklyReview(weekData([153, 153.1]), TODAY).action as { delta: number }).delta, 150);
  assert.equal((weeklyReview(weekData([153, 152.8]), TODAY).action as { delta: number }).delta, 250);
  const slowPace = weeklyReview(weekData([153, 153.3]), TODAY).action as { kind: string; belowPace?: boolean };
  assert.equal(slowPace.kind, 'hold'); assert.equal(slowPace.belowPace, true);
  assert.equal(weeklyReview(weekData([153, 153.1], 5, 2600), TODAY).action.kind, 'eat-to-target');
  const fast = weeklyReview(weekData([153, 154.5]), TODAY).action as { kind: string; reviewWaist?: boolean };
  assert.equal(fast.kind, 'hold'); assert.equal(fast.reviewWaist, true); // first >1 lb comparison only
});

test('weekly review holds after a target change until two full weeks', () => {
  const d = weekData([153, 153.1]);
  const g: Goal = { ...d.goals[0], id: 'g2', effectiveDate: addDays(weekStart(TODAY), -3), kcal: 3050, carbs: 432.5, createdAt: NOW };
  d.goals.push(g);
  assert.equal(weeklyReview(d, TODAY).action.kind, 'settling');
});

test('accepting +150 from 2,900 previews 3,050 and keeps protein/fat, recalculates carbs', () => {
  const g = seeded().goals[0];
  const p = previewGoalChange(g, 150);
  assert.deepEqual(p, { kcal: 3050, protein: 150, fat: 80, carbs: 432.5 });
  assert.equal(carbsFor(2900, 150, 80), 395);
  assert.equal(carbsFor(1000, 150, 80), null, 'negative carbs rejected');
});

test('effective-dated goals preserve old targets', () => {
  const d = seeded();
  d.goals.push({ ...d.goals[0], id: 'g2', effectiveDate: '2026-12-21', kcal: 3050, createdAt: NOW + 1 });
  assert.equal(goalOn(d.goals, '2026-12-20')!.kcal, 2900);
  assert.equal(goalOn(d.goals, '2026-12-21')!.kcal, 3050);
});

test('trailing seven-day average uses recorded days only', () => {
  const t = trailingAverage([{ date: '2026-12-01', weight: 150 }, { date: '2026-12-05', weight: 152 }, { date: '2026-12-09', weight: 154 }]);
  assert.equal(t[2].avg, 153); assert.equal(t[2].n, 2);
});

test('program versions: future template change leaves earlier dates untouched', () => {
  const d = seeded();
  const v2 = structuredClone(d.programs[0]);
  v2.id = 'p2'; v2.effectiveFrom = '2026-12-21'; v2.createdAt = NOW + 1;
  v2.days['1'].items[2].exerciseId = 'ex-hammer';
  d.programs.push(v2);
  assert.equal(planFor(d.programs, [], '2026-12-14').plan.items[2].exerciseId, 'ex-preacher');
  assert.equal(planFor(d.programs, [], '2026-12-21').plan.items[2].exerciseId, 'ex-hammer');
  // moving a session to another date only touches those two dates
  const ov = [{ id: '2026-12-14', weekday: null, note: '', createdAt: 0 }, { id: '2026-12-15', weekday: 1, note: '', createdAt: 0 }];
  assert.equal(planFor(d.programs, ov, '2026-12-15').plan.title, 'Chest, biceps & abs');
  assert.equal(planFor(d.programs, ov, '2026-12-14').plan.type, 'rest');
  assert.equal(planFor(d.programs, ov, '2026-12-22').plan.title, 'Back & triceps');
  assert.equal(weekday('2026-12-14'), 1);
});

test('previous sets come from the latest earlier session for the same exercise, excluding warm-ups', () => {
  const sessions = [{ id: 's1', date: '2026-12-07', startedAt: 1, status: 'finished' }, { id: 's2', date: '2026-12-14', startedAt: 2, status: 'active' }] as never[];
  const mk = (sessionId: string, index: number, weight: number, reps: number, warmup = false) => ({ id: `${sessionId}${index}${warmup}`, sessionId, sessionExerciseId: 'x', exerciseId: 'ex-bench', date: '', index, side: 'both', weight, reps, rir: null, warmup, completedAt: 0, updatedAt: 0 });
  const sets = [mk('s1', 0, 135, 8), mk('s1', 1, 135, 7), mk('s1', 2, 135, 6), mk('s1', 0, 95, 5, true)] as never[];
  const prev = previousSets(sessions, sets, 'ex-bench', 's2', '2026-12-14');
  assert.deepEqual(prev.map((s: { weight: number; reps: number }) => `${s.weight}×${s.reps}`), ['135×8', '135×7', '135×6']);
});

test('shopping list merges matching units only', () => {
  const l = shoppingList([
    { ingredients: [{ name: 'Cooked rice', qty: 1.5, unit: 'cup' }, { name: 'Avocado', qty: 0.5, unit: '' }], portions: 2 },
    { ingredients: [{ name: 'cooked rice', qty: 1.5, unit: 'cup' }, { name: 'Cooked rice', qty: 200, unit: 'g' }, { name: 'Vegetables', qty: null, unit: '' }], portions: 1 },
  ]);
  assert.deepEqual(l, ['Cooked rice — 4.5 cup', 'Avocado — 1', 'Cooked rice — 200 g', 'Vegetables']);
});

test('backup round-trip, malformed and duplicate-id files are rejected', () => {
  const d = weekData([153, 153.5]);
  const file = JSON.parse(JSON.stringify(buildBackup(d, false, NOW)));
  const v = validateBackup(file);
  assert.ok(v.ok);
  if (v.ok) { assert.equal(v.counts.checkins, d.checkins.length); assert.deepEqual(v.data.meals, d.meals); assert.deepEqual(v.data.goals, d.goals); }
  assert.equal(validateBackup({ hello: 1 }).ok, false);
  assert.equal(validateBackup('nope').ok, false);
  const dup = JSON.parse(JSON.stringify(file)); dup.data.checkins.push(dup.data.checkins[0]);
  const vd = validateBackup(dup); assert.equal(vd.ok, false);
  const bad = JSON.parse(JSON.stringify(file)); bad.data.meals[0].date = '2026-13-45';
  assert.equal(validateBackup(bad).ok, false);
  const csvs = csvExports(d);
  assert.ok(csvs['checkins.csv'].startsWith('date,weight_lb'));
});

test('weekly summary text includes coverage and next steps, symptoms only when selected', () => {
  const d = weekData([153, 153.5]);
  d.symptoms.push({ id: 'sy', date: addDays(weekStart(TODAY), -6), sessionId: null, exerciseId: 'ex-bench', kind: 'tingling', location: 'wrist', notes: '', createdAt: 0 });
  const s = weeklySummary(d, TODAY, false);
  assert.match(s, /Coverage: 4\/7 weigh-ins/);
  assert.match(s, /\+0\.50 lb/);
  assert.doesNotMatch(s, /tingling/);
  assert.match(weeklySummary(d, TODAY, true), /tingling wrist/);
});

test('everyday foods are seeded with stable ids, ordered first, and unknown values stay unknown', () => {
  const d = seeded();
  const ids = d.recipes.map((r) => r.id);
  for (const id of ['rc-chicken-rice', 'rc-double-cheeseburger', 'rc-canes-box-combo', 'rc-cfa-nuggets-12', 'rc-egg-potato-taco', 'rc-turkey-sandwich', 'rc-goldfish', 'rc-protein-water', 'rc-healthy-cookie', 'rc-twix', 'rc-shake']) assert.ok(ids.includes(id), id);
  assert.equal(new Set(ids).size, ids.length);
  const first = [...d.recipes].filter((r) => !/^rc-[pdm]-/.test(r.id)).sort((a, b) => a.order - b.order)[0];
  assert.equal(first.id, 'rc-chicken-rice');
  const pw = d.recipeVersions.find((v) => v.recipeId === 'rc-protein-water')!;
  assert.equal(pw.protein, 20);
  const ck = d.recipeVersions.find((v) => v.recipeId === 'rc-healthy-cookie')!;
  assert.equal(ck.kcal, null);
});

test('sleep from bed/wake times crosses midnight; daily averages skip missing days', () => {
  assert.equal(sleepFromTimes('23:30', '07:45'), 8.25);
  assert.equal(sleepFromTimes('01:15', '09:00'), 7.75);
  assert.equal(sleepFromTimes('23:30', null), null);
  const cks = [{ ...ck('2026-12-01', null), steps: 8000 }, { ...ck('2026-12-02', null) }, { ...ck('2026-12-03', null), steps: 10000 }];
  assert.deepEqual(metricAverage(cks, 'steps', null, '2026-12-31'), { avg: 9000, n: 2 });
});

test('setup estimate: Mifflin-St Jeor with a modest surplus, carbs from the remainder', () => {
  const t = estimateTargets({ sex: 'male', age: 28, heightIn: 72, weightLb: 153, goal: 'gain', liftDays: 5 })!;
  assert.equal(t.kcal % 50, 0);
  assert.ok(t.kcal >= 2900 && t.kcal <= 3100, String(t.kcal));
  assert.equal(t.protein, 138);
  assert.equal(Math.round((t.kcal - 4 * t.protein - 9 * t.fat) / 4), t.carbs);
  const lose = estimateTargets({ sex: 'female', age: 35, heightIn: 65, weightLb: 170, goal: 'lose', liftDays: 3 })!;
  assert.ok(lose.kcal < lose.maintenance && lose.protein === 170);
  assert.equal(estimateTargets({ sex: 'male', age: 0, heightIn: 72, weightLb: 153, goal: 'gain', liftDays: 4 }), null);
});

test('program templates only reference real exercises and offer run/rest options', () => {
  const ids = new Set(seeded().exercises.map((e) => e.id));
  for (const t of TEMPLATES) {
    for (const d of Object.values(t.days)) for (const i of d.items) assert.ok(ids.has(i.exerciseId), `${t.id}: ${i.exerciseId}`);
    assert.equal(Object.keys(t.days).length, 7);
    const opts = dayOptions(t); assert.ok(opts.some((o) => o.type === 'rest') && opts.some((o) => o.type === 'run'));
  }
});

test('weekly review never suggests eating more for a fat-loss goal', () => {
  const d = weekData([153, 152.6]);
  d.profile[0] = { ...d.profile[0], goalType: 'lose' };
  const a = weeklyReview(d, TODAY).action;
  assert.equal(a.kind, 'hold');
});

test('food library: portions, units and macro math', () => {
  const ck = FOOD_LIBRARY.find((f) => f.id === 'lib-chicken-breast')!;
  const p = defaultPortion(ck);
  assert.equal(amountLabel(p.count, p.unit), '6 oz');
  assert.equal(Math.round(macrosForGrams(ck.per100, p.grams).kcal), 281);
  const rice = FOOD_LIBRARY.find((f) => f.id === 'lib-rice-white')!;
  const bowl = macrosForGrams(ck.per100, p.grams).kcal + macrosForGrams(rice.per100, 158).kcal;
  assert.equal(Math.round(bowl), 486);
  assert.ok(unitsFor(rice.units).some((u) => u.label === 'g') && unitsFor(rice.units).some((u) => u.label === 'oz'));
  assert.equal(new Set(FOOD_LIBRARY.map((f) => f.id)).size, FOOD_LIBRARY.length);
  // Label calories can sit below 4/4/9 (fibre), never far above it.
  for (const f of FOOD_LIBRARY.filter((x) => !/extract|Cocoa|Baking powder/.test(x.name))) { const k = f.per100; const calc = 4 * k.protein + 4 * k.carbs + 9 * k.fat; assert.ok(k.kcal <= calc * 1.1 + 15 && k.kcal >= calc * 0.6 - 5, `${f.name}: ${k.kcal} vs ${calc}`); }
});

test('new installs hide the example meals', () => {
  const d = seeded();
  assert.ok(d.recipes.filter((r) => !r.tags?.includes('mug-cake')).every((r) => r.archived && !r.favorite));
  assert.ok(d.recipes.filter((r) => r.tags?.includes('mug-cake')).every((r) => !r.archived && !r.favorite && r.category === 'dessert'));
});

/* ---------------- Nutrition plan ---------------- */
import { PLAN_RECIPES, nutritionFromIngredients, planTemplate, rotationDessert, planRecipeRecords } from '../src/lib/recipes2';
import { fillWeek, copyWeek, groceryFor, consumeInventory, prepWindow, reminders, planPackAdditions, planPackActivate, plannedTotals, defaultSplit } from '../src/lib/plan';

const def = (id: string) => PLAN_RECIPES.find((r) => r.id === id)!;
const per = (id: string) => nutritionFromIngredients(def(id).ings, def(id).yield);

test('plan recipes: estimates line up with the plan', () => {
  const shake = per('rc-p-shake'), lemon = per('rc-p-lemon-chicken'), taco = per('rc-p-taco-beef'), snack = per('rc-p-snack');
  assert.ok(Math.abs(shake.kcal! - 515) < 40, `shake ${shake.kcal}`);
  assert.ok(Math.abs(lemon.kcal! - 667) < 60, `lemon ${lemon.kcal}`);
  assert.ok(Math.abs(taco.kcal! - 670) < 60, `taco ${taco.kcal}`);
  assert.ok(Math.abs(snack.kcal! - 235) < 30, `snack ${snack.kcal}`);
  const d1 = per('rc-d-1');
  assert.ok(Math.abs(d1.kcal! - 450) < 60 && Math.abs(d1.protein! - 33) < 6, `dough ${d1.kcal} / ${d1.protein}`);
  for (const id of ['rc-d-2', 'rc-d-3', 'rc-d-4', 'rc-d-5', 'rc-d-6', 'rc-d-icecream', 'rc-d-oats']) assert.ok(per(id).kcal! > 250 && per(id).kcal! < 650, id);
  assert.notEqual(Math.round(per('rc-d-3').kcal!), Math.round(d1.kcal!), 'each variation gets its own estimate');
  assert.equal(def('rc-d-1').yield, 5);
});

test('unlinked ingredients make nutrition partial, never zero', () => {
  const n = nutritionFromIngredients([{ name: 'Mystery sauce', qty: 1, unit: 'tbsp' }, ...def('rc-p-snack').ings], 1);
  assert.equal(n.kcal, null); assert.deepEqual(n.unlinked, ['Mystery sauce']);
});

test('weekly template rotates bowls and desserts', () => {
  const t = planTemplate('2026-12-14');
  const wk = fillWeek(t, '2026-12-14', []);
  const at = (date: string, slot: string) => wk.find((p) => p.date === date && p.slot === slot)!.recipeId;
  assert.equal(wk.length, 42);
  assert.equal(at('2026-12-14', 'Lunch'), 'rc-p-lemon-chicken'); assert.equal(at('2026-12-17', 'Lunch'), 'rc-p-garlic-chicken');
  assert.equal(at('2026-12-16', 'Dinner'), 'rc-p-taco-beef'); assert.equal(at('2026-12-20', 'Dinner'), 'rc-p-burger-bowl');
  assert.equal(at('2026-12-14', 'Dessert'), 'rc-d-1'); assert.equal(at('2026-12-19', 'Dessert'), 'rc-d-icecream'); assert.equal(at('2026-12-20', 'Dessert'), 'rc-d-oats');
  assert.equal(rotationDessert(t, '2026-12-21'), 'rc-d-2'); assert.equal(rotationDessert(t, '2027-01-25'), 'rc-d-1'); // week 7 wraps to recipe 1
  assert.equal(fillWeek(t, '2026-12-14', wk).length, 0, 'never duplicates a filled day');
  const next = copyWeek(wk, '2026-12-14', '2026-12-21');
  assert.equal(next.length, 42); assert.ok(next.every((p) => p.mealId === null && p.date >= '2026-12-21'));
});

function planData(): AppData {
  const d = seeded();
  d.profile[0] = { ...d.profile[0], name: 'Patrick' };
  for (const o of planPackAdditions(d, NOW, true)) (d as unknown as Record<string, unknown[]>)[o.store].push(o.put);
  for (const o of planPackActivate(d, '2026-12-16', NOW)) {
    const arr = (d as unknown as Record<string, Record<string, unknown>[]>)[o.store];
    const id = (o.put as Record<string, unknown>).id; const i = arr.findIndex((x) => x.id === id);
    if (i >= 0) arr[i] = o.put as Record<string, unknown>; else arr.push(o.put as Record<string, unknown>);
  }
  return d;
}

test('plan pack adds recipes without duplicating or changing existing ones', () => {
  const d = seeded();
  const before = JSON.stringify(d.recipeVersions);
  const ops = planPackAdditions(d, NOW, true);
  assert.equal(ops.filter((o) => o.store === 'recipeVersions').length, 0, 'fresh seed already contains the pack');
  assert.equal(JSON.stringify(d.recipeVersions), before);
  const pd = planData();
  const names = pd.recipes.filter((r) => !r.archived).map((r) => r.name.toLowerCase());
  assert.equal(new Set(names).size, names.length, 'no duplicate visible recipe names');
  assert.equal(pd.plan.filter((p) => p.date >= '2026-12-14' && p.date <= '2026-12-20').length, 42);
  const day = plannedTotals(pd, '2026-12-16');
  assert.ok(day.kcal > 2600 && day.kcal < 3200 && day.unknown === 0, `planned day ${day.kcal}`);
});

test('grocery list combines ingredients by food and aisle', () => {
  const pd = planData();
  const g = groceryFor(pd, '2026-12-14', '2026-12-16');
  const rice = g.find((l) => /Jasmine rice/.test(l.text))!;
  assert.match(rice.text, /^Jasmine rice, cooked — 9 cup/); // 2 bowls × 1.5 cups × 3 days
  assert.equal(rice.aisle, 'Grains, bread & pasta');
  const chicken = g.find((l) => /Chicken breast/.test(l.text))!;
  assert.match(chicken.text, /12 oz/);
  assert.equal(new Set(g.map((l) => l.key)).size, g.length, 'no duplicate lines');
});

test('inventory: fridge first, oldest first; prep never counts as eating', () => {
  const inv = [
    { id: 'a', recipeId: 'r', name: 'R', portions: 2, total: 3, preparedDate: '2026-12-14', storage: 'freezer' as const, createdAt: 0, updatedAt: 0 },
    { id: 'b', recipeId: 'r', name: 'R', portions: 1, total: 3, preparedDate: '2026-12-15', storage: 'fridge' as const, createdAt: 0, updatedAt: 0 },
  ];
  const used = consumeInventory(inv, 'r', 2);
  assert.deepEqual(used.map((i) => [i.id, i.portions]), [['b', 0], ['a', 1]]);
  assert.deepEqual(defaultSplit(['2026-12-15', '2026-12-16', '2026-12-17', '2026-12-18', '2026-12-19'], '2026-12-14', true), { fridge: 3, freezer: 2 });
  assert.deepEqual(defaultSplit(['2026-12-18', '2026-12-19', '2026-12-20', '2026-12-21'], '2026-12-17', false), { fridge: 3, freezer: 1 });
  const pd = planData();
  assert.equal(dayTotals(pd.meals, '2026-12-16').kcal, 0, 'planning and prepping log nothing');
});

test('prep windows and thaw/storage reminders', () => {
  assert.deepEqual(prepWindow('2026-12-20'), { prepDay: '2026-12-20', from: '2026-12-21', to: '2026-12-23', label: 'Sunday prep · Mon–Wed' });
  assert.equal(prepWindow('2026-12-16').label, 'Wednesday prep · Thu–Sun');
  const pd = planData();
  pd.inventory.push({ id: 'z', recipeId: 'rc-p-garlic-chicken', name: 'Garlic chicken bowl', portions: 2, total: 2, preparedDate: '2026-12-16', storage: 'freezer', createdAt: 0, updatedAt: 0 });
  pd.inventory.push({ id: 'y', recipeId: 'rc-p-burger-bowl', name: 'Burger bowl', portions: 1, total: 4, preparedDate: '2026-12-12', storage: 'fridge', createdAt: 0, updatedAt: 0 });
  const r = reminders(pd, '2026-12-16');
  assert.ok(r.some((x) => x.kind === 'thaw' && /Garlic chicken bowl/.test(x.text)));
  assert.ok(r.some((x) => x.kind === 'storage' && /Burger bowl/.test(x.text)));
});

test('fresh installs carry the plan recipes hidden', () => {
  assert.ok(planRecipeRecords(NOW, false).recipes.every((r) => r.archived));
  const d = seeded();
  assert.ok(d.recipes.some((r) => r.id === 'rc-d-1' && r.archived));
});

test('mug cakes: computed nutrition, dry/wet split, dessert switch replaces without double counting', async () => {
  const { MUG_RECIPES, MUG_ROTATION, mugRecipeRecords, planRecipeRecords: prr, planTemplate: pt } = await import('../src/lib/recipes2');
  const { mugPackAdditions, setDessertMode, dessertMode, fillWeek: fw, plannedTotals: ptot, prepNeeds: pn, isDryMix, groceryFor: gf } = await import('../src/lib/plan');
  assert.equal(MUG_RECIPES.length, 5);
  const recs = mugRecipeRecords(0, true);
  for (const v of recs.recipeVersions) {
    assert.ok(v.kcal! > 400 && v.kcal! < 560 && v.protein! >= 30, `${v.name} ${v.kcal}/${v.protein}`);
    assert.ok(v.estimated && v.batchYield === 1 && isDryMix(v));
    assert.ok(v.ingredients.some((i) => i.prep === 'wet' && /Egg/.test(i.name)), 'egg is added fresh');
  }
  const d = emptyData();
  const pr = prr(0, true); d.recipes = pr.recipes; d.recipeVersions = pr.recipeVersions;
  d.profile = [{ ...seeded().profile[0] }];
  // existing recipe with the same name is never duplicated
  d.recipes.push({ ...recs.recipes[1], id: 'rc-mine' }); d.recipeVersions.push({ ...recs.recipeVersions[1], id: 'rv-mine', recipeId: 'rc-mine' });
  const add = mugPackAdditions(d, 0);
  assert.equal(add.filter((o) => 'put' in o && o.store === 'recipes').length, 4);
  for (const o of add) if ('put' in o) (d as any)[o.store].push(o.put);
  d.recipes = d.recipes.filter((r) => r.id !== 'rc-mine'); d.recipeVersions = d.recipeVersions.filter((v) => v.id !== 'rv-mine');
  d.recipes.push(recs.recipes[1]); d.recipeVersions.push(recs.recipeVersions[1]);
  const t = pt('2026-12-14'); d.profile[0].mealTemplate = t;
  d.plan = fw(t, '2026-12-14', []);
  assert.equal(dessertMode(t), 'dough');
  const before = d.plan.length, kcalBefore = ptot(d, '2026-12-17').kcal;
  const ops = setDessertMode(d, 'mug', '2026-12-16');
  for (const o of ops) if ('put' in o) { const st = (d as any)[o.store] as { id: string }[]; const i = st.findIndex((x) => x.id === (o.put as { id: string }).id); if (i >= 0) st[i] = o.put as never; else st.push(o.put as never); }
  assert.equal(d.plan.length, before, 'replaced, not added');
  assert.equal(dessertMode(d.profile[0].mealTemplate), 'mug');
  assert.equal(d.plan.find((p) => p.date === '2026-12-17' && p.slot === 'Dessert')!.recipeId, MUG_ROTATION[3]);
  assert.equal(d.plan.find((p) => p.date === '2026-12-15' && p.slot === 'Dessert')!.recipeId, 'rc-d-1', 'past days untouched');
  assert.equal(d.plan.filter((p) => p.date === '2026-12-17' && p.slot === 'Dessert').length, 1);
  assert.ok(Math.abs(ptot(d, '2026-12-17').kcal - kcalBefore) < 120);
  const need = pn(d, '2026-12-16', '2026-12-19').find((n) => n.recipeId === 'rc-m-banana');
  assert.equal(need?.servings, 1);
  const g = gf(d, '2026-12-16', '2026-12-19');
  assert.ok(g.some((l) => /Oat flour — ¾ cup/.test(l.text)), g.map((l) => l.text).join('|'));
});

test('recipe library: 27 new recipes import once, matches are not duplicated, categories assigned', async () => {
  const { libraryPackAdditions, archivedImportMatches, categorizeOps, guessCategory, refreshSeedEstimates, traits } = await import('../src/lib/library');
  const { LIBRARY_RECIPES, LIBRARY_MATCHES } = await import('../src/lib/library30');
  assert.equal(LIBRARY_RECIPES.length + LIBRARY_MATCHES.length, 30);
  const d = seeded();
  const apply = (ops: any[]) => { for (const o of ops) { const st = (d as any)[o.store] as any[]; if ('del' in o) { const i = st.findIndex((x) => (x.id ?? x.key) === o.del); if (i >= 0) st.splice(i, 1); } else { const i = st.findIndex((x) => (x.id ?? x.key) === (o.put.id ?? o.put.key)); if (i >= 0) st[i] = o.put; else st.push(o.put); } } };
  // an archived copy of one library recipe already exists → not re-imported, offered for restore
  d.recipes.push({ id: 'rc-old-burrito', name: 'Breakfast Burrito', favorite: false, time: '08:00', currentVersionId: 'rv-old', archived: true, order: 0, createdAt: 0 });
  const before = d.recipes.length;
  apply(libraryPackAdditions(d, 0));
  assert.equal(d.recipes.length - before, 26);
  apply(libraryPackAdditions(d, 0));
  assert.equal(d.recipes.length - before, 26, 'running the import again adds nothing');
  assert.deepEqual(archivedImportMatches(d).map((r) => r.id), ['rc-old-burrito']);
  for (const m of LIBRARY_MATCHES) assert.ok(d.recipes.some((r) => r.id === m.existingId), m.existingId);
  apply(categorizeOps(d));
  assert.ok(d.recipes.every((r) => r.category), 'every recipe has a category');
  assert.equal(d.recipes.find((r) => r.id === 'rc-old-burrito')!.category, 'breakfast');
  for (const [n, cat] of [['Protein mug cake', 'dessert'], ['Cookie dough', 'dessert'], ['Protein smoothie', 'shake'], ['Overnight oats', 'breakfast'], ['Chicken rice bowl', 'lunch'], ['Steak and potatoes', 'dinner'], ['Protein balls', 'snack']] as const)
    assert.equal(guessCategory(n), cat, n);
  const v = (id: string) => d.recipeVersions.find((x) => x.recipeId === id)!;
  assert.ok(Math.abs(v('rc-l-sh01').kcal! - 745) < 40 && Math.abs(v('rc-l-l01').protein! - 53) < 6);
  // estimates refresh only touches untouched seeded versions
  const lemon = d.recipes.find((r) => r.id === 'rc-p-lemon-chicken')!;
  d.recipeVersions.push({ ...v('rc-p-lemon-chicken'), id: 'rv-mine', version: 2, kcal: 999 }); lemon.currentVersionId = 'rv-mine';
  const shakeV = v('rc-p-shake'); shakeV.kcal = 1;
  const ops = refreshSeedEstimates(d);
  assert.ok(ops.some((o: any) => o.put?.id === shakeV.id) && !ops.some((o: any) => o.put?.recipeId === 'rc-p-lemon-chicken'));
  const t = traits(d.recipes.find((r) => r.id === 'rc-l-sh02')!, v('rc-l-sh02'));
  assert.ok(t.noCook && t.quick5 && t.dairyFree);
});

test('build my day: hits calories and protein, never touches eaten or locked meals', async () => {
  const { libraryPackAdditions, buildDay, regenerateMeal, recommend, copyPreviousDay } = await import('../src/lib/library');
  const d = seeded();
  for (const o of libraryPackAdditions(d, 0) as any[]) (d as any)[o.store].push(o.put);
  for (const r of d.recipes) if (!r.category) r.category = 'snack';
  const date = '2026-12-16';
  const g = d.goals[0];
  const res = buildDay(d, date, null, 3)!;
  assert.equal(res.planned.length, 6);
  assert.ok(Math.abs(res.totals.kcal - g.kcal) / g.kcal < 0.08, `kcal ${res.totals.kcal}`);
  assert.ok(res.totals.protein >= g.protein * 0.9, `protein ${res.totals.protein}`);
  for (const p of res.planned) assert.ok(p.servings >= 0.5 && p.servings <= 2);
  // with breakfast eaten and dinner locked
  d.plan = res.planned.map((p) => ({ ...p }));
  const bf = d.plan.find((p) => p.slot === 'Breakfast')!;
  d.meals.push({ id: 'm-bf', date, time: '08:20', name: 'x', source: 'recipe', recipeId: bf.recipeId, recipeVersionId: null, foodId: null, amount: 1, kcal: 600, protein: 40, carbs: 70, fat: 15, createdAt: 0, updatedAt: 0 });
  bf.mealId = 'm-bf';
  const dinner = d.plan.find((p) => p.slot === 'Dinner')!; dinner.locked = true;
  const res2 = buildDay(d, date, null, 9)!;
  const deleted = res2.ops.filter((o: any) => 'del' in o).map((o: any) => o.del);
  assert.ok(!deleted.includes(bf.id) && !deleted.includes(dinner.id));
  assert.equal(res2.planned.length, 4);
  assert.ok(!res2.planned.some((p) => p.slot === 'Breakfast' || p.slot === 'Dinner'));
  // later in the day, past slots are skipped
  const res3 = buildDay({ ...d, plan: [] }, date, '17:00', 2)!;
  assert.ok(res3.planned.length && res3.planned.every((p) => ['Snack', 'Dinner', 'Dessert'].includes(p.slot)), res3.planned.map((p) => p.slot).join());
  // regenerate one meal: same slot/category, different recipe
  const lunch = d.plan.find((p) => p.slot === 'Lunch')!;
  const rg = regenerateMeal(d, lunch.id, 5) as any[];
  assert.equal(rg.length, 1); assert.notEqual(rg[0].put.recipeId, lunch.recipeId);
  assert.equal(d.recipes.find((r) => r.id === rg[0].put.recipeId)!.category, 'lunch');
  assert.deepEqual(regenerateMeal(d, bf.id), [], 'eaten meals are never regenerated');
  // copy previous day
  const cp = copyPreviousDay(d, addDays(date, 1), 1) as any[];
  assert.equal(cp.filter((o) => o.put).length, d.plan.length);
  // what should I eat: 450 kcal / 30 g left late at night → a dessert or shake
  const d2 = seeded(); for (const o of libraryPackAdditions(d2, 0) as any[]) (d2 as any)[o.store].push(o.put);
  d2.meals.push({ id: 'm1', date, time: '19:00', name: 'day', source: 'manual', recipeId: null, recipeVersionId: null, foodId: null, amount: 1, kcal: g.kcal - 450, protein: g.protein - 30, carbs: g.carbs - 60, fat: g.fat - 15, createdAt: 0, updatedAt: 0 });
  const late = recommend(d2, date, '21:30', false)!;
  assert.equal(late.recs.length, 3);
  for (const r of late.recs) { assert.ok(['dessert', 'shake'].includes(r.r.category!), late.recs.map((x) => x.r.name + ':' + x.r.category).join('|')); assert.ok(r.after.kcal >= -30, `${r.r.name} ${r.after.kcal}`); }
  d2.meals[d2.meals.length - 1] = { ...d2.meals[d2.meals.length - 1], kcal: g.kcal - 700, protein: g.protein - 45 };
  const noon = recommend(d2, date, '13:00', false)!;
  assert.ok(/bowl|wrap|club|chicken|beef/i.test(noon.recs[0].r.name), noon.recs[0].r.name);
  const low = recommend(d2, date, '15:00', true)!;
  assert.ok(low.recs.some((r) => r.r.category === 'shake'));
});

test('push workout to tomorrow: shifts up to the rest day, keeps the rest day, next week unchanged', async () => {
  const { pushWorkout, planFor } = await import('../src/lib/calc');
  const d = seeded();
  // find a lift day
  let date = '2026-12-14'; while (planFor(d.programs, d.overrides, date).plan.type !== 'lift') date = addDays(date, 1);
  const before = Array.from({ length: 14 }, (_, i) => planFor(d.programs, d.overrides, addDays(date, i)).plan.title);
  const r = pushWorkout(d.programs, d.overrides, date, 0);
  const ov = [...d.overrides];
  for (const o of r.ops as any[]) { const i = ov.findIndex((x) => x.id === (o.put?.id ?? o.del)); if (i >= 0) ov.splice(i, 1); if (o.put) ov.push(o.put); }
  const after = Array.from({ length: 14 }, (_, i) => planFor(d.programs, ov, addDays(date, i)));
  assert.equal(after[0].plan.type, 'rest');
  assert.equal(after[1].plan.title, before[0]);
  const restIdx = before.findIndex((t, i) => i > 0 && planFor(d.programs, d.overrides, addDays(date, i)).plan.type === 'rest');
  for (let i = 1; i < restIdx; i++) assert.equal(after[i].plan.title, before[i - 1], `day ${i}`);
  for (let i = restIdx; i < 14; i++) assert.equal(after[i].plan.title, before[i], `day ${i} unchanged (rest day kept)`);
  assert.equal(r.dropped, restIdx > 1 ? before[restIdx - 1] : null);
  assert.equal(pushWorkout(d.programs, ov, date).ops.length, 0, 'a rest day cannot be pushed');
});

test('push workout the day before a rest day uses the rest day', async () => {
  const { pushWorkout, planFor } = await import('../src/lib/calc');
  const d = seeded();
  let date = '2026-12-14'; while (!(planFor(d.programs, d.overrides, date).plan.type === 'lift' && planFor(d.programs, d.overrides, addDays(date, 1)).plan.type === 'rest')) date = addDays(date, 1);
  const title = planFor(d.programs, d.overrides, date).plan.title;
  const r = pushWorkout(d.programs, d.overrides, date, 0);
  assert.equal(r.dropped, null);
  assert.deepEqual(r.moves.map((m) => m.title), [title]);
});

test('session goal: top of the rep range; add weight once every set got there', async () => {
  const { sessionGoal } = await import('../src/lib/calc');
  const base = { repMin: 12, repMax: 20, refWeight: 10, increment: 5, bodyweight: false, flagged: false };
  const p = (w: number, r: number) => ({ weight: w, reps: r });
  assert.deepEqual(sessionGoal({ ...base, prev: [p(25, 12), p(25, 12), p(25, 12)] }), { weight: 25, reps: 20, why: 'last time 12 — go for 20' });
  assert.deepEqual(sessionGoal({ ...base, repMin: 8, repMax: 12, prev: [p(120, 12), p(120, 12), p(120, 12)] }), { weight: 125, reps: 12, why: 'all sets hit 12 — add 5 lb' });
  assert.deepEqual(sessionGoal({ ...base, prev: [] }), { weight: 10, reps: 20, why: 'starting weight' });
  assert.equal(sessionGoal({ ...base, prev: [p(25, 15), p(30, 10)] })!.weight, 30, 'goal uses the heaviest load');
  assert.equal(sessionGoal({ ...base, flagged: true, prev: [p(25, 12)] })!.reps, 12, 'flagged holds');
  assert.equal(sessionGoal({ ...base, bodyweight: true, refWeight: null, prev: [p(0, 10), p(0, 9)] })!.reps, 20);
});

test('plates per side', async () => {
  const { perSide } = await import('../src/lib/calc');
  assert.deepEqual(perSide('barbell', 170), { side: 62.5, plates: [45, 10, 5, 2.5] });
  assert.deepEqual(perSide('barbell', 135), { side: 45, plates: [45] });
  assert.equal(perSide('barbell', 45), null);
  assert.deepEqual(perSide('plates', 120), { side: 60, plates: [45, 10, 5] });
  assert.equal(perSide('dumbbell', 50), null);
});

test('stale approved weights are ignored', async () => {
  const { approvalValid } = await import('../src/lib/calc');
  const at = 1000, start = 5000;
  const set = (w: number, r: number, t = 500) => ({ weight: w, reps: r, completedAt: t });
  assert.equal(approvalValid({ weight: 37.5, reps: null, approvedAt: at }, [set(35, 15), set(35, 15)], 2.5, start), true);
  assert.equal(approvalValid({ weight: 122.5, reps: null, approvedAt: at }, [set(35, 15), set(35, 15)], 2.5, start), false, 'not one step up');
  assert.equal(approvalValid({ weight: 37.5, reps: null, approvedAt: at }, [set(35, 15, 2000)], 2.5, start), false, 'a later session replaced it');
  assert.equal(approvalValid({ weight: 37.5, reps: null, approvedAt: 6000 }, [set(35, 15)], 2.5, start), false, 'approved during this session');
});

test('plate-loaded machines split the total per side', async () => {
  const { perSide, plateKind } = await import('../src/lib/calc');
  assert.deepEqual(perSide(plateKind({ loadType: 'machine', plateLoaded: true }), 165), { side: 82.5, plates: [45, 35, 2.5] });
  assert.equal(perSide(plateKind({ loadType: 'machine' }), 165), null);
});
