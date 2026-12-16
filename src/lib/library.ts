// Recipe library logic: import (no duplicates), categories, traits/filters, storage notes,
// "Build my day" meal generation and "What should I eat?" recommendations.
import type { AppData, ISODate, PlannedMeal, Recipe, RecipeVersion, RecipeCategory, MealEntry } from './types';
import type { Op } from '../store';
import { LIBRARY_RECIPES, PERSONAL_RECIPES } from './library30';
import { libraryRecords, nutritionFromIngredients, PLAN_RECIPES, MUG_RECIPES } from './recipes2';
import { versionOf } from './plan';
import { addDays } from './dates';
import { goalOn, dayTotals } from './calc';

const norm = (s: string) => s.trim().toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();

/* ---------- Import ---------- */

/** Add the library recipes once. Skips any recipe whose id or name already exists (active or archived). */
export function libraryPackAdditions(d: AppData, now: number): Op[] {
  const pack = libraryRecords(LIBRARY_RECIPES, now);
  const ids = new Set(d.recipes.map((r) => r.id));
  const names = new Set(d.recipes.map((r) => norm(r.name)));
  const ops: Op[] = [];
  pack.recipes.forEach((r, i) => { if (!ids.has(r.id) && !names.has(norm(r.name))) ops.push({ store: 'recipes', put: r }, { store: 'recipeVersions', put: pack.recipeVersions[i] }); });
  return ops;
}

/** Add personal saved meals once (as one-tap favorites); skips any id or name that already exists. */
export function personalAdditions(d: AppData, now: number): Op[] {
  const pack = libraryRecords(PERSONAL_RECIPES, now);
  const ids = new Set(d.recipes.map((r) => r.id));
  const names = new Set(d.recipes.map((r) => norm(r.name)));
  const ops: Op[] = [];
  pack.recipes.forEach((r, i) => { if (!ids.has(r.id) && !names.has(norm(r.name))) ops.push({ store: 'recipes', put: { ...r, favorite: true } }, { store: 'recipeVersions', put: pack.recipeVersions[i] }); });
  return ops;
}

/** Library recipes that exist only in the archive (so importing skipped them) — offer to restore instead. */
export function archivedImportMatches(d: AppData): Recipe[] {
  const libNames = new Set(LIBRARY_RECIPES.map((x) => norm(x.name)));
  const libIds = new Set(LIBRARY_RECIPES.map((x) => x.id));
  return d.recipes.filter((r) => r.archived && (libIds.has(r.id) || libNames.has(norm(r.name))));
}

/** Re-estimate built-in recipes after ingredient data changes. Only touches the original seeded version
 *  (`<id>-v1`, marked estimated) — anything you've edited has a newer version and is left alone. */
export function refreshSeedEstimates(d: AppData): Op[] {
  const defs = new Map([...PLAN_RECIPES, ...MUG_RECIPES, ...LIBRARY_RECIPES, ...PERSONAL_RECIPES].map((x) => [x.id, x]));
  const ops: Op[] = [];
  for (const r of d.recipes) {
    const def = defs.get(r.id);
    if (!def || r.currentVersionId !== `${r.id}-v1`) continue;
    const v = d.recipeVersions.find((x) => x.id === r.currentVersionId);
    if (!v || !v.estimated) continue;
    const n = nutritionFromIngredients(v.ingredients, v.batchYield || 1);
    if (n.kcal == null) continue;
    if (Math.abs((v.kcal ?? 0) - n.kcal) < 0.5 && Math.abs((v.protein ?? 0) - (n.protein ?? 0)) < 0.2) continue;
    ops.push({ store: 'recipeVersions', put: { ...v, kcal: n.kcal, protein: n.protein, carbs: n.carbs, fat: n.fat } });
  }
  return ops;
}

/* ---------- Categories ---------- */

export const CATEGORY_ORDER: RecipeCategory[] = ['breakfast', 'lunch', 'dinner', 'snack', 'shake', 'dessert'];

/** Best-guess category from the name, for recipes that don't have one. */
export function guessCategory(name: string): RecipeCategory {
  const n = name.toLowerCase();
  if (/shake|smoothie|protein water|latte/.test(n)) return 'shake';
  if (/cookie|cake|brownie|pudding|ice cream|dessert|twix|dough|candy|donut|cheesecake/.test(n)) return 'dessert';
  if (/pancake|waffle|bagel|oats|oatmeal|breakfast|egg|burrito|french toast|cereal|granola/.test(n)) return 'breakfast';
  if (/steak|burger|pasta|salmon|dinner|stir fry|curry|lasagna|chili|nuggets|combo|box|pizza/.test(n)) return 'dinner';
  if (/bowl|sandwich|wrap|salad|club|sub|lunch|quesadilla|taco/.test(n)) return 'lunch';
  return 'snack';
}

/** Give every uncategorized recipe a category (never changes one you've set). */
export function categorizeOps(d: AppData): Op[] {
  return d.recipes.filter((r) => !r.category).map((r) => ({ store: 'recipes' as const, put: { ...r, category: guessCategory(r.name) } }));
}

/* ---------- Traits, filters, storage ---------- */

const DAIRY = /\b(milk|cheese|cheddar|cream|whey|yogurt|butter|mozzarella|parmesan|ranch|queso)\b/i;
const DAIRY_OK = /oat milk|almond milk|soy milk|coconut|plant|dairy-free|peanut butter|almond butter|cashew butter|sunflower|nut butter|cocoa butter/i;
const DAIRY_FOODS = new Set(['lib-milk-2', 'lib-cheddar', 'lib-whey', 'lib-greek-yogurt', 'lib-cottage-cheese', 'lib-butter']);

export interface Traits { quick5: boolean; quick15: boolean; highProtein: boolean; highCal: boolean; mealPrep: boolean; noCook: boolean; dairyFree: boolean | null }

export function traits(r: Recipe, v: RecipeVersion | undefined): Traits {
  const t = r.tags ?? [];
  const name = r.name.toLowerCase();
  const ings = v?.ingredients ?? [];
  const steps = (v?.instructions ?? '').toLowerCase();
  const dairy = ings.some((i) => (i.foodId && DAIRY_FOODS.has(i.foodId)) || (DAIRY.test(i.name) && !DAIRY_OK.test(i.name)));
  const noCook = t.includes('no-cook') || r.category === 'shake' || (/overnight|dough|trail mix|protein water/.test(name) && !/mug/.test(name))
    || (!!ings.length && !/microwave|bake|cook|fry|toast|sear|roast|boil|grill|heat|scramble|simmer/.test(steps));
  return {
    quick5: v?.prepMin != null && v.prepMin <= 5,
    quick15: v?.prepMin != null && v.prepMin <= 15,
    highProtein: (v?.protein ?? 0) >= 35,
    highCal: (v?.kcal ?? 0) >= 600,
    mealPrep: t.includes('meal-prep') || t.includes('mug-cake') || (v?.batchYield ?? 1) > 1 || (/bowl/.test(name) && (r.category === 'lunch' || r.category === 'dinner')),
    noCook,
    dairyFree: ings.length ? !dairy : null,
  };
}

/** Food-safety and storage guidance for a recipe (shown on the recipe and in meal prep). */
export function storageNote(r: Recipe, v: RecipeVersion | undefined): string {
  const name = r.name.toLowerCase();
  const steps = (v?.instructions ?? '').toLowerCase();
  const hasEgg = (v?.ingredients ?? []).some((i) => /egg/i.test(i.name));
  if (r.tags?.includes('mug-cake') || (/microwave/.test(steps) && hasEgg))
    return 'Microwave egg batter until it reaches 165°F throughout, then let it stand covered for 2 minutes. Never eat raw batter. Pre-mixed dry ingredients keep in a sealed container in the pantry for about a month; add egg and liquid fresh.';
  if (r.category === 'shake') return 'Best blended fresh. To prep ahead, pack the dry and frozen ingredients for each shake in a freezer bag (up to 3 months) and blend with the liquid when you’re ready.';
  if (/overnight/.test(name)) return 'Keeps sealed in the fridge for up to 4 days. Add fresh fruit just before eating.';
  if (/dough|pudding|balls/.test(name)) return 'Keeps covered in the fridge for 4–5 days, or freeze up to 2 months and thaw overnight in the fridge.';
  if (/ice cream/.test(name)) return 'Best eaten right after blending. Freeze leftovers in a sealed container and let soften 10 minutes before eating.';
  if (/trail mix/.test(name)) return 'Keeps in a sealed container at room temperature for 2–3 weeks.';
  if (/salmon/.test(name)) return 'Cook salmon to 145°F. Cool leftovers within 2 hours; refrigerate up to 2–3 days or freeze up to 2 months. Reheat gently to 165°F.';
  if (/sandwich|club|wrap|toast|roll-ups|bagel|dip/.test(name)) return 'Best assembled fresh. Prep the fillings ahead: cooked meats keep 3–4 days in the fridge; keep sauces and avocado separate until serving.';
  if (/pancake|burrito/.test(name)) return 'Cook eggs until fully set. Cool, then refrigerate up to 4 days or freeze individually up to 2 months. Reheat to 165°F.';
  if (r.category === 'lunch' || r.category === 'dinner' || r.category === 'breakfast')
    return 'Cook chicken to 165°F, ground beef to 160°F and steak to 145°F. Cool within 2 hours; refrigerate up to 3–4 days or freeze up to 3 months. Reheat to 165°F.';
  return 'Refrigerate leftovers within 2 hours and eat within 3–4 days.';
}

/* ---------- Usage stats ---------- */

export function usage(meals: MealEntry[]): Map<string, { count: number; last: string }> {
  const m = new Map<string, { count: number; last: string }>();
  for (const e of meals) if (e.recipeId) { const x = m.get(e.recipeId) ?? { count: 0, last: '' }; x.count++; if (e.date > x.last) x.last = e.date; m.set(e.recipeId, x); }
  return m;
}

/* ---------- Build my day ---------- */

export const DAY_SLOTS: { slot: string; time: string; cat: RecipeCategory }[] = [
  { slot: 'Breakfast', time: '08:15', cat: 'breakfast' },
  { slot: 'Shake', time: '10:30', cat: 'shake' },
  { slot: 'Lunch', time: '13:30', cat: 'lunch' },
  { slot: 'Snack', time: '16:30', cat: 'snack' },
  { slot: 'Dinner', time: '19:00', cat: 'dinner' },
  { slot: 'Dessert', time: '22:00', cat: 'dessert' },
];
const SLOT_ALIASES: Record<string, string> = { 'Pre-workout': 'Breakfast', 'Post-workout': 'Shake' };
export const slotKey = (slot: string) => SLOT_ALIASES[slot] ?? slot;
const mins = (t: string) => { const [h, m] = t.split(':').map(Number); return h * 60 + (m || 0); };

interface Macro { kcal: number; protein: number; carbs: number; fat: number }
const zero = (): Macro => ({ kcal: 0, protein: 0, carbs: 0, fat: 0 });
const add = (a: Macro, b: Macro, k = 1): Macro => ({ kcal: a.kcal + b.kcal * k, protein: a.protein + b.protein * k, carbs: a.carbs + b.carbs * k, fat: a.fat + b.fat * k });
const per = (v: RecipeVersion): Macro => ({ kcal: v.kcal ?? 0, protein: v.protein ?? 0, carbs: v.carbs ?? 0, fat: v.fat ?? 0 });
const known = (v: RecipeVersion | undefined): v is RecipeVersion => !!v && v.kcal != null && v.protein != null;
const q = (x: number) => Math.round(x * 4) / 4;

/** Small deterministic RNG so "regenerate" gives a new result each time but tests are repeatable. */
function rng(seed: number) { let s = seed >>> 0 || 1; return () => { s ^= s << 13; s ^= s >>> 17; s ^= s << 5; return ((s >>> 0) % 1e6) / 1e6; }; }

function score(t: Macro, target: Macro): number {
  const under = Math.max(0, target.protein - t.protein);
  return 3 * Math.abs(t.kcal - target.kcal) / target.kcal + 2.5 * under / target.protein + 0.3 * Math.max(0, t.protein - target.protein) / target.protein
    + 0.6 * Math.abs(t.carbs - target.carbs) / target.carbs + 0.6 * Math.abs(t.fat - target.fat) / target.fat;
}

export interface DayContext { eaten: Macro; fixed: Macro; filled: Set<string>; open: { slot: string; time: string; cat: RecipeCategory }[]; replace: PlannedMeal[]; target: Macro }

/** What's already fixed for a date: logged food, locked or eaten planned meals, and which slots still need a meal. */
export function dayContext(d: AppData, date: ISODate, nowTime: string | null): DayContext | null {
  const g = goalOn(d.goals, date);
  if (!g) return null;
  const target = { kcal: g.kcal, protein: g.protein, carbs: g.carbs, fat: g.fat };
  const tot = dayTotals(d.meals, date);
  const eaten = { kcal: tot.kcal, protein: tot.protein, carbs: tot.carbs, fat: tot.fat };
  const plan = d.plan.filter((p) => p.date === date);
  const filled = new Set<string>();
  let fixed = zero();
  const replace: PlannedMeal[] = [];
  for (const p of plan) {
    const eatenIt = !!p.mealId && d.meals.some((m) => m.id === p.mealId);
    if (eatenIt) { filled.add(slotKey(p.slot)); continue; }
    if (p.locked) { filled.add(slotKey(p.slot)); const v = versionOf(d, p.recipeId)?.v; if (known(v)) fixed = add(fixed, per(v), p.servings); continue; }
    replace.push(p);
  }
  // Logged food outside the plan fills the slot it was eaten in (by time, within 90 minutes).
  for (const m of d.meals.filter((x) => x.date === date)) {
    if (plan.some((p) => p.mealId === m.id)) continue;
    const t = mins(m.time || '12:00');
    const near = DAY_SLOTS.reduce((b, s) => (Math.abs(mins(s.time) - t) < Math.abs(mins(b.time) - t) ? s : b));
    if (Math.abs(mins(near.time) - t) <= 90) filled.add(near.slot);
  }
  const cutoff = nowTime ? mins(nowTime) - 45 : -1;
  const open = DAY_SLOTS.filter((s) => !filled.has(s.slot) && mins(s.time) >= cutoff);
  return { eaten, fixed, filled, open, replace, target };
}

function candidates(d: AppData, cat: RecipeCategory): { r: Recipe; v: RecipeVersion }[] {
  return d.recipes.filter((r) => !r.archived && r.category === cat).map((r) => ({ r, v: versionOf(d, r.id)?.v })).filter((x): x is { r: Recipe; v: RecipeVersion } => known(x.v) && (x.v.kcal ?? 0) > 50);
}

/** Pick recipes and portions for the open slots that bring the day closest to the targets (calories and protein first). */
export function buildDay(d: AppData, date: ISODate, nowTime: string | null, seed = 1, now = Date.now()): { ops: Op[]; planned: PlannedMeal[]; totals: Macro; ctx: DayContext } | null {
  const ctx = dayContext(d, date, nowTime);
  if (!ctx) return null;
  const pools = ctx.open.map((s) => ({ s, list: candidates(d, s.cat) })).filter((x) => x.list.length);
  const base = add(ctx.eaten, ctx.fixed);
  const need = { kcal: ctx.target.kcal - base.kcal, protein: ctx.target.protein - base.protein, carbs: ctx.target.carbs - base.carbs, fat: ctx.target.fat - base.fat };
  const rand = rng(seed * 7919 + Number(date.replace(/-/g, '')) % 100000);
  const yesterday = new Set(d.plan.filter((p) => p.date === addDays(date, -1)).map((p) => p.recipeId));
  let best: { picks: { s: typeof pools[number]['s']; r: Recipe; v: RecipeVersion; servings: number }[]; total: Macro; sc: number } | null = null;
  const tries = pools.length ? 500 : 0;
  for (let n = 0; n < tries; n++) {
    const picks = pools.map(({ s, list }) => {
      // favorites twice as likely; yesterday's meals half as likely
      const w = list.map(({ r }) => (r.favorite ? 2 : 1) * (yesterday.has(r.id) ? 0.5 : 1));
      let x = rand() * w.reduce((a, b) => a + b, 0), i = 0;
      while (i < list.length - 1 && (x -= w[i]) > 0) i++;
      return { s, ...list[i], servings: 1 };
    });
    const sum = picks.reduce((m, p) => add(m, per(p.v)), zero());
    if (need.kcal <= 0) break;
    // Scale all portions together to hit the calorie gap, then let protein-dense meals take a bit more.
    const k = need.kcal / Math.max(1, sum.kcal);
    for (const p of picks) {
      const dens = (p.v.protein ?? 0) * 4 / Math.max(1, p.v.kcal ?? 1);
      const tilt = need.protein > sum.protein * k ? 1 + 0.6 * (dens - 0.25) : 1;
      p.servings = Math.min(2, Math.max(0.5, q(k * tilt)));
    }
    const total = picks.reduce((m, p) => add(m, per(p.v), p.servings), base);
    const sc = score(total, ctx.target) + (new Set(picks.map((p) => p.r.id)).size < picks.length ? 1 : 0);
    if (!best || sc < best.sc) best = { picks, total, sc };
  }
  const ops: Op[] = ctx.replace.map((p) => ({ store: 'plan' as const, del: p.id }));
  const planned: PlannedMeal[] = (best?.picks ?? []).map((p, i) => ({ id: `pl-b${now.toString(36)}${i}${Math.floor(rand() * 1e4)}`, date, slot: p.s.slot, time: p.s.time, recipeId: p.r.id, servings: p.servings, mealId: null, createdAt: now + i }));
  for (const p of planned) ops.push({ store: 'plan', put: p });
  return { ops, planned, totals: best?.total ?? base, ctx };
}

/** Swap one planned meal for a different recipe in the same category, sized to fill the day's gap. */
export function regenerateMeal(d: AppData, plannedId: string, seed = 1): Op[] {
  const p = d.plan.find((x) => x.id === plannedId);
  if (!p || p.mealId) return [];
  const g = goalOn(d.goals, p.date);
  if (!g) return [];
  const cat = DAY_SLOTS.find((s) => s.slot === slotKey(p.slot))?.cat ?? versionOf(d, p.recipeId)?.r.category ?? 'snack';
  const others = d.plan.filter((x) => x.date === p.date && x.id !== p.id && !x.mealId).reduce((m, x) => { const v = versionOf(d, x.recipeId)?.v; return known(v) ? add(m, per(v), x.servings) : m; }, zero());
  const tot = dayTotals(d.meals, p.date);
  const base = add({ kcal: tot.kcal, protein: tot.protein, carbs: tot.carbs, fat: tot.fat }, others);
  const target = { kcal: g.kcal, protein: g.protein, carbs: g.carbs, fat: g.fat };
  const gap = Math.max(150, target.kcal - base.kcal);
  const opts = candidates(d, cat).filter((x) => x.r.id !== p.recipeId).map((x) => {
    const servings = Math.min(2, Math.max(0.5, q(gap / (x.v.kcal ?? 1))));
    return { ...x, servings, sc: score(add(base, per(x.v), servings), target) };
  }).sort((a, b) => a.sc - b.sc).slice(0, 3);
  if (!opts.length) return [];
  const pick = opts[Math.floor(rng(seed + p.id.length * 31)() * opts.length)];
  return [{ store: 'plan', put: { ...p, recipeId: pick.r.id, servings: pick.servings } }];
}

/** Copy the previous day's meals (planned, or logged from recipes) into this day's open slots. */
export function copyPreviousDay(d: AppData, date: ISODate, now = Date.now()): Op[] {
  const prev = addDays(date, -1);
  const ctx = dayContext(d, date, null);
  if (!ctx) return [];
  const src: { slot: string; time: string; recipeId: string; servings: number }[] = d.plan.filter((p) => p.date === prev).map((p) => ({ slot: slotKey(p.slot), time: p.time, recipeId: p.recipeId, servings: p.servings }));
  if (!src.length) for (const m of d.meals.filter((x) => x.date === prev && x.recipeId)) {
    const t = mins(m.time || '12:00');
    const s = DAY_SLOTS.reduce((b, x) => (Math.abs(mins(x.time) - t) < Math.abs(mins(b.time) - t) ? x : b));
    src.push({ slot: s.slot, time: s.time, recipeId: m.recipeId!, servings: m.amount ?? 1 });
  }
  const ops: Op[] = ctx.replace.map((p) => ({ store: 'plan' as const, del: p.id }));
  src.filter((x) => !ctx.filled.has(x.slot)).forEach((x, i) => ops.push({ store: 'plan', put: { id: `pl-c${now.toString(36)}${i}`, date, slot: x.slot, time: x.time, recipeId: x.recipeId, servings: x.servings, mealId: null, createdAt: now + i } as PlannedMeal }));
  return ops;
}

/* ---------- What should I eat? ---------- */

export interface Rec { r: Recipe; v: RecipeVersion; servings: number; after: Macro; why: string }

/** The three best recipes for what's left today, with the portion that fits and the effect on what's left. */
export function recommend(d: AppData, date: ISODate, nowTime: string, lowAppetite: boolean): { left: Macro; recs: Rec[] } | null {
  const g = goalOn(d.goals, date);
  if (!g) return null;
  const tot = dayTotals(d.meals, date);
  const left = { kcal: g.kcal - tot.kcal, protein: g.protein - tot.protein, carbs: g.carbs - tot.carbs, fat: g.fat - tot.fat };
  const t = mins(nowTime);
  const slotsLeft = Math.max(1, DAY_SLOTS.filter((s) => mins(s.time) >= t - 30).length);
  // How many more meals the remaining calories really amount to (about one per 650 kcal), capped by the meal times left.
  const mealsLeft = Math.max(1, Math.min(slotsLeft, Math.round(left.kcal / 650)));
  const mealTarget = Math.max(200, left.kcal / mealsLeft * (lowAppetite ? 1.25 : 1));
  const prefer: RecipeCategory[] = t >= 21 * 60 ? ['dessert', 'shake'] : t < 10 * 60 ? ['breakfast', 'shake'] : t < 11 * 60 + 30 ? ['shake', 'breakfast'] : t < 15 * 60 ? ['lunch'] : t < 17 * 60 + 30 ? ['snack', 'shake'] : ['dinner'];
  const out: (Rec & { sc: number })[] = [];
  for (const r of d.recipes) {
    if (r.archived) continue;
    const v = versionOf(d, r.id)?.v;
    if (!known(v) || (v.kcal ?? 0) < 80) continue;
    let bestS = 1, bestSc = Infinity;
    for (const s of [0.5, 0.75, 1, 1.25, 1.5, 2]) {
      const k = (v.kcal ?? 0) * s, p = (v.protein ?? 0) * s;
      if (k > Math.max(left.kcal, 150) * 1.05) continue;
      const sc = Math.abs(k - mealTarget) / mealTarget + 1.2 * Math.max(0, Math.min(left.protein, mealTarget * 0.06) - p) / Math.max(10, mealTarget * 0.06) + (s !== 1 ? 0.08 : 0);
      if (sc < bestSc) { bestSc = sc; bestS = s; }
    }
    if (!isFinite(bestSc)) continue;
    let sc = bestSc;
    if (r.category && prefer.includes(r.category)) sc -= prefer[0] === r.category ? 0.5 : 0.35;
    else if (t >= 21 * 60) sc += 0.6; // late at night: sweet desserts and shakes first
    if (lowAppetite && r.category === 'shake') sc -= 0.35;
    if (lowAppetite && (v.kcal ?? 0) >= 450 && r.category !== 'shake') sc -= 0.1;
    if (r.favorite) sc -= 0.05;
    const after = { kcal: left.kcal - (v.kcal ?? 0) * bestS, protein: left.protein - (v.protein ?? 0) * bestS, carbs: left.carbs - (v.carbs ?? 0) * bestS, fat: left.fat - (v.fat ?? 0) * bestS };
    const why = r.category === 'shake' && lowAppetite ? 'Easy calories to drink' : prefer.includes(r.category as RecipeCategory) ? (t >= 21 * 60 ? 'Sweet and fits tonight' : 'Right for this time of day') : (v.protein ?? 0) * bestS >= 30 ? 'High protein' : 'Fits what’s left';
    out.push({ r, v, servings: bestS, after, why, sc });
  }
  out.sort((a, b) => a.sc - b.sc);
  return { left, recs: out.slice(0, 3) };
}
