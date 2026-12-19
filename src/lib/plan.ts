// Meal planner, grocery list and meal-prep inventory logic (pure functions; tested).
import type { AppData, ISODate, PlannedMeal, InventoryItem, MealTemplate, Recipe, RecipeVersion, Ingredient } from './types';
import { addDays, weekStart, weekday, diffDays, range } from './dates';
import { FOOD_LIBRARY, aisleOf } from './foodlib';
import { slotsFor, rotationDessert, planRecipeRecords, planTemplate, mugRecipeRecords, MUG_ROTATION } from './recipes2';

export const versionOf = (d: Pick<AppData, 'recipes' | 'recipeVersions'>, recipeId: string): { r: Recipe; v: RecipeVersion } | null => {
  const r = d.recipes.find((x) => x.id === recipeId); if (!r) return null;
  const v = d.recipeVersions.find((x) => x.id === r.currentVersionId); return v ? { r, v } : null;
};

/** Planned meals for a week built from the template, skipping dates that already have plans. */
export function fillWeek(t: MealTemplate, start: ISODate, existing: PlannedMeal[], now = Date.now()): PlannedMeal[] {
  const out: PlannedMeal[] = [];
  for (const date of range(start, addDays(start, 6))) {
    if (existing.some((p) => p.date === date)) continue;
    slotsFor(t, date).forEach((s, i) => {
      const recipeId = s.recipeId === 'rotation:dessert' ? rotationDessert(t, date) : s.recipeId;
      out.push({ id: `pl-${date}-${i}-${Math.random().toString(36).slice(2, 6)}`, date, slot: s.slot, time: s.time, recipeId, servings: s.servings, mealId: null, createdAt: now + i });
    });
  }
  return out;
}

/** Copy one week's plan to another (not completion status). Dates that already have plans are left alone. */
export function copyWeek(all: PlannedMeal[], from: ISODate, to: ISODate, now = Date.now()): PlannedMeal[] {
  const out: PlannedMeal[] = [];
  for (let i = 0; i < 7; i++) {
    const src = addDays(from, i), dst = addDays(to, i);
    if (all.some((p) => p.date === dst)) continue;
    all.filter((p) => p.date === src).forEach((p, j) => out.push({ ...p, id: `pl-${dst}-${j}-${Math.random().toString(36).slice(2, 6)}`, date: dst, mealId: null, createdAt: now + j }));
  }
  return out;
}

export interface PlanTotals { kcal: number; protein: number; carbs: number; fat: number; unknown: number }
export function plannedTotals(d: AppData, date: ISODate): PlanTotals {
  const t: PlanTotals = { kcal: 0, protein: 0, carbs: 0, fat: 0, unknown: 0 };
  for (const p of d.plan.filter((x) => x.date === date)) {
    const rv = versionOf(d, p.recipeId);
    if (!rv || rv.v.kcal == null) { t.unknown++; continue; }
    t.kcal += rv.v.kcal * p.servings; t.protein += (rv.v.protein ?? 0) * p.servings; t.carbs += (rv.v.carbs ?? 0) * p.servings; t.fat += (rv.v.fat ?? 0) * p.servings;
  }
  return t;
}

/** Recipes that fit the calories left in a slot, same category first. */
export function suggestions(d: AppData, kcalBudget: number, category: string | undefined, excludeId?: string) {
  return d.recipes.filter((r) => !r.archived && r.id !== excludeId).map((r) => ({ r, v: versionOf(d, r.id)?.v }))
    .filter((x) => x.v && x.v.kcal != null && x.v.kcal <= kcalBudget + 100)
    .sort((a, b) => Number(b.r.category === category) - Number(a.r.category === category) || Math.abs((a.v!.kcal as number) - kcalBudget) - Math.abs((b.v!.kcal as number) - kcalBudget));
}

/* ---------------- Prep windows ---------------- */

/** Sunday prep covers Mon–Wed; Wednesday prep covers Thu–Sun. Returns the next (or today's) prep day and its window. */
export function prepWindow(today: ISODate): { prepDay: ISODate; from: ISODate; to: ISODate; label: string } {
  for (let i = 0; i < 7; i++) {
    const d = addDays(today, i), wd = weekday(d);
    if (wd === 0) return { prepDay: d, from: addDays(d, 1), to: addDays(d, 3), label: 'Sunday prep · Mon–Wed' };
    if (wd === 3) return { prepDay: d, from: addDays(d, 1), to: addDays(d, 4), label: 'Wednesday prep · Thu–Sun' };
  }
  return { prepDay: today, from: today, to: addDays(today, 6), label: 'This week' };
}

/* ---------------- Grocery list ---------------- */

const FRAC: Record<string, number> = { '½': 0.5, '¼': 0.25, '¾': 0.75, '⅓': 1 / 3, '⅔': 2 / 3 };
/** "½ avocado" × 7 → ["avocado", 3.5]; "2 tbsp" × 3 → ["tbsp", 6]. */
export function normUnit(unit: string, qty: number): [string, number] {
  const m = /^(\d+(?:\.\d+)?|[½¼¾⅓⅔])\s+(.+)$/.exec(unit.trim());
  if (!m) return [unit, qty];
  const n = FRAC[m[1]] ?? parseFloat(m[1]);
  return [m[2], qty * n];
}

export interface GroceryLine { key: string; text: string; aisle: string }

/** Kitchen-friendly quantity: 1.5 → "1 ½", 0.333 → "⅓", 2.37 → "2.37". */
export function fmtQty(n: number): string {
  const whole = Math.floor(n + 1e-9), frac = n - whole;
  const F: [number, string][] = [[0, ''], [0.25, '¼'], [1 / 3, '⅓'], [0.5, '½'], [2 / 3, '⅔'], [0.75, '¾'], [1, '']];
  for (const [v, g] of F) if (Math.abs(frac - v) < 0.02) { const w = v === 1 ? whole + 1 : whole; return g ? (w ? `${w} ${g}` : g) : String(w); }
  return String(+n.toFixed(2));
}
function prettyGrams(g: number): string { return g >= 453.6 ? `${fmtQty(g / 453.6)} lb` : g >= 100 ? `${Math.round(g)} g` : `${fmtQty(g)} g`; }

/** Combine ingredients for planned servings in a date range. Linked foods sum by weight; others sum when units match. */
export function groceryFor(d: AppData, from: ISODate, to: ISODate, extra: { recipeId: string; servings: number }[] = []): GroceryLine[] {
  const want = new Map<string, number>(); // recipeId -> servings
  for (const p of d.plan) if (p.date >= from && p.date <= to) want.set(p.recipeId, (want.get(p.recipeId) ?? 0) + p.servings);
  for (const e of extra) want.set(e.recipeId, (want.get(e.recipeId) ?? 0) + e.servings);
  const lines = new Map<string, { name: string; aisle: string; grams: number; units: Map<string, number>; linked: boolean; firstUnit: string }>();
  for (const [rid, servings] of want) {
    const rv = versionOf(d, rid); if (!rv) continue;
    const factor = servings / Math.max(rv.v.batchYield || 1, 1e-9);
    for (const i of rv.v.ingredients as Ingredient[]) {
      const lib = i.foodId ? FOOD_LIBRARY.find((f) => f.id === i.foodId) : undefined;
      const key = lib ? lib.id : `${i.name.trim().toLowerCase()}|${i.unit.trim().toLowerCase()}`;
      const ln = lines.get(key) ?? { name: lib?.name ?? i.name.trim(), aisle: lib ? aisleOf(lib) : 'Other', grams: 0, units: new Map(), linked: !!lib && i.grams != null, firstUnit: i.unit };
      if (lib && i.grams != null) ln.grams += i.grams * factor;
      if (i.qty != null) { const [u, q] = normUnit(i.unit, i.qty * factor); ln.units.set(u, (ln.units.get(u) ?? 0) + q); }
      lines.set(key, ln);
    }
  }
  return [...lines.entries()].map(([key, l]) => {
    let amt = '';
    if (l.units.size === 1) { const [[u, q]] = [...l.units.entries()]; amt = `${fmtQty(q)}${u ? ' ' + u : ''}`; if (l.linked && !/^(g|oz)$/.test(u)) amt += ` (${prettyGrams(l.grams)})`; }
    else if (l.linked) amt = prettyGrams(l.grams);
    else amt = [...l.units.entries()].map(([u, q]) => `${fmtQty(q)} ${u}`).join(' + ');
    return { key, text: amt ? `${l.name} — ${amt}` : l.name, aisle: l.aisle };
  }).sort((a, b) => a.aisle.localeCompare(b.aisle) || a.text.localeCompare(b.text));
}

/* ---------------- Meal-prep inventory ---------------- */

/** Portions to prep for a window, per recipe. */
/** What to batch-cook for a range, minus what's already prepped. Breakfasts and shakes are made fresh.
 *  Dry-mix recipes (mug cakes) are shelf-stable, so a Sunday prep also covers them through Friday (dryTo). */
export function prepNeeds(d: AppData, from: ISODate, to: ISODate, dryTo?: ISODate): { recipeId: string; name: string; servings: number; lastDate: ISODate; dates: ISODate[] }[] {
  const m = new Map<string, { servings: number; dates: ISODate[] }>();
  for (const p of d.plan) if (p.date >= from && !p.mealId) {
    const rv = versionOf(d, p.recipeId);
    const cat = rv?.r.category;
    if (cat === 'breakfast' || cat === 'shake') continue;
    const end = dryTo && isDryMix(rv?.v) && dryTo > to ? dryTo : to;
    if (p.date > end) continue;
    const x = m.get(p.recipeId) ?? { servings: 0, dates: [] }; x.servings += p.servings; x.dates.push(p.date); m.set(p.recipeId, x);
  }
  const out: { recipeId: string; name: string; servings: number; lastDate: ISODate; dates: ISODate[] }[] = [];
  for (const [recipeId, x] of m) {
    const have = d.inventory.filter((i) => i.recipeId === recipeId).reduce((s, i) => s + Math.max(0, i.portions), 0);
    const dates = x.dates.sort().slice(Math.min(x.dates.length, Math.floor(have + 1e-9)));
    const servings = +(x.servings - have).toFixed(2);
    if (servings <= 0 || !dates.length) continue;
    out.push({ recipeId, name: versionOf(d, recipeId)?.r.name ?? recipeId, servings, dates, lastDate: dates[dates.length - 1] });
  }
  return out;
}

/** Default storage split: portions eaten within 3 days of prep go in the fridge, later ones in the freezer.
 *  Dessert batches: first 3 fridge, the rest frozen. */
export function defaultSplit(dates: ISODate[], prepDay: ISODate, isDessertBatch: boolean): { fridge: number; freezer: number } {
  if (isDessertBatch) { const n = dates.length; return { fridge: Math.min(3, n), freezer: Math.max(0, n - 3) }; }
  const fridge = dates.filter((x) => diffDays(x, prepDay) <= 3).length;
  return { fridge, freezer: dates.length - fridge };
}

/** Take portions out of inventory for a logged meal: fridge first (oldest first), then freezer. */
export function consumeInventory(inv: InventoryItem[], recipeId: string, servings: number, now = Date.now()): InventoryItem[] {
  let left = servings;
  const out: InventoryItem[] = [];
  const pool = inv.filter((i) => i.recipeId === recipeId && i.portions > 0)
    .sort((a, b) => Number(a.storage === 'freezer') - Number(b.storage === 'freezer') || (a.preparedDate < b.preparedDate ? -1 : 1));
  for (const i of pool) {
    if (left <= 0) break;
    const take = Math.min(i.portions, left);
    out.push({ ...i, portions: +(i.portions - take).toFixed(3), updatedAt: now });
    left -= take;
  }
  return out;
}

export interface Reminder { kind: 'thaw' | 'storage' | 'prep'; text: string }
export function reminders(d: AppData, today: ISODate): Reminder[] {
  const out: Reminder[] = [];
  const tomorrow = addDays(today, 1);
  const need = new Map<string, number>();
  for (const p of d.plan) if (p.date === tomorrow && !p.mealId) need.set(p.recipeId, (need.get(p.recipeId) ?? 0) + p.servings);
  for (const [rid, n] of need) {
    const fridge = d.inventory.filter((i) => i.recipeId === rid && i.storage === 'fridge').reduce((s, i) => s + i.portions, 0);
    const frozen = d.inventory.filter((i) => i.recipeId === rid && i.storage === 'freezer').reduce((s, i) => s + i.portions, 0);
    if (fridge < n && frozen > 0) out.push({ kind: 'thaw', text: `Move ${Math.min(frozen, n - fridge)} × ${versionOf(d, rid)?.r.name ?? 'meal'} from the freezer to the fridge tonight for tomorrow.` });
  }
  for (const i of d.inventory) if (i.storage === 'fridge' && i.portions > 0 && diffDays(today, i.preparedDate) >= 4)
    out.push({ kind: 'storage', text: `${i.name} was prepped ${diffDays(today, i.preparedDate)} days ago — eat it today or freeze it (cooked food keeps about 3–4 days in the fridge).` });
  const w = weekday(today);
  if (w === 0 || w === 3) out.push({ kind: 'prep', text: w === 0 ? 'Sunday prep: Mon–Wed meals, 5 dessert containers, snacks and the grocery list.' : 'Wednesday prep: Thu–Sun meals. Freeze Sunday’s portions right away.' });
  return out;
}

export const thisWeek = (today: ISODate) => weekStart(today);

export const CATEGORY_BY_ID: Record<string, Recipe['category']> = {
  'rc-bagel': 'breakfast', 'rc-shake': 'shake', 'rc-chicken-bowl': 'lunch', 'rc-travel-snack': 'snack', 'rc-beef-bowl': 'dinner',
  'rc-egg-potato-taco': 'breakfast', 'rc-turkey-sandwich': 'lunch', 'rc-goldfish': 'snack', 'rc-protein-water': 'shake', 'rc-healthy-cookie': 'dessert', 'rc-twix': 'snack',
  'rc-double-cheeseburger': 'dinner', 'rc-canes-box-combo': 'dinner', 'rc-cfa-nuggets-12': 'dinner', 'rc-chicken-rice': 'lunch', 'rc-solely-fruit-jerky': 'snack', 'rc-milk-2-1cup': 'shake', 'rc-milk-2-2cup': 'shake', 'rc-haagen-dazs-serving': 'dessert', 'rc-haagen-dazs-pint': 'dessert', 'rc-toll-house-cookies-4': 'dessert', 'rc-toll-house-cookie-1': 'dessert',
};

type Op = { store: 'recipes' | 'recipeVersions' | 'profile' | 'plan'; put: unknown };

/** Add the plan recipes that are missing (never overwrite), and label existing seed recipes with a category if they have none. */
export function planPackAdditions(d: AppData, now: number, visible: boolean): Op[] {
  const ops: Op[] = [];
  const pack = planRecipeRecords(now, visible);
  const have = new Set(d.recipes.map((r) => r.id));
  pack.recipes.forEach((r, i) => { if (!have.has(r.id)) ops.push({ store: 'recipes', put: r }, { store: 'recipeVersions', put: pack.recipeVersions[i] }); });
  for (const r of d.recipes) if (!r.category && CATEGORY_BY_ID[r.id]) ops.push({ store: 'recipes', put: { ...r, category: CATEGORY_BY_ID[r.id] } });
  return ops;
}

/** Turn the plan on: show its recipes, set the weekly template (if none) and fill this week and next. */
export function planPackActivate(d: AppData, today: ISODate, now: number): Op[] {
  const ops: Op[] = [];
  const ids = new Set([...planRecipeRecords(now, true).recipes.map((r) => r.id), 'rc-bagel']);
  for (const r of d.recipes) {
    const cat = r.category ?? CATEGORY_BY_ID[r.id];
    if (ids.has(r.id) && r.archived) ops.push({ store: 'recipes', put: { ...r, category: cat, archived: false, favorite: cat !== 'dessert' } });
    else if (!r.category && cat) ops.push({ store: 'recipes', put: { ...r, category: cat } });
  }
  const p = d.profile[0];
  const t = p.mealTemplate ?? planTemplate(today);
  if (!p.mealTemplate) ops.push({ store: 'profile', put: { ...p, mealTemplate: t, updatedAt: now } });
  const ws = weekStart(today);
  const added = fillWeek(t, ws, d.plan, now);
  const added2 = fillWeek(t, addDays(ws, 7), [...d.plan, ...added], now + 100);
  for (const x of [...added, ...added2]) ops.push({ store: 'plan', put: x });
  return ops;
}

/* ---------- Mug cakes ---------- */

/** Add the mug-cake recipes once; never overwrites a recipe that already exists. */
export function mugPackAdditions(d: AppData, now: number): Op[] {
  const pack = mugRecipeRecords(now, true);
  const have = new Set(d.recipes.map((r) => r.id));
  const names = new Set(d.recipes.filter((r) => !r.archived).map((r) => r.name.trim().toLowerCase()));
  const ops: Op[] = [];
  pack.recipes.forEach((r, i) => { if (!have.has(r.id) && !names.has(r.name.toLowerCase())) ops.push({ store: 'recipes', put: r }, { store: 'recipeVersions', put: pack.recipeVersions[i] }); });
  return ops;
}

export type DessertMode = 'dough' | 'mug';
const WEEKNIGHTS = ['1', '2', '3', '4', '5'];
export function dessertMode(t: MealTemplate | null | undefined): DessertMode | null {
  if (!t) return null;
  const ids = WEEKNIGHTS.map((wd) => t.days[wd]?.find((s) => s.slot === 'Dessert')?.recipeId);
  return ids.every((x, i) => x === MUG_ROTATION[i]) ? 'mug' : ids.some((x) => x === 'rotation:dessert') ? 'dough' : null;
}

/** Switch weeknight desserts (Mon–Fri) between the cookie-dough rotation and mug cakes.
 *  Updates the template and *replaces* the not-yet-eaten planned desserts from today on — never adds a second dessert. */
export function setDessertMode(d: AppData, mode: DessertMode, today: ISODate, now = Date.now()): Op[] {
  const p = d.profile[0]; const t = p?.mealTemplate;
  if (!p || !t) return [];
  const days: MealTemplate['days'] = {};
  for (const [wd, slots] of Object.entries(t.days)) {
    const i = WEEKNIGHTS.indexOf(wd);
    days[wd] = i < 0 ? slots : slots.map((s) => (s.slot === 'Dessert' ? { ...s, recipeId: mode === 'mug' ? MUG_ROTATION[i] : 'rotation:dessert', time: mode === 'mug' ? '21:30' : '22:00' } : s));
  }
  const nt: MealTemplate = { ...t, days };
  const ops: Op[] = [{ store: 'profile', put: { ...p, mealTemplate: nt, updatedAt: now } }];
  for (const pm of d.plan) {
    if (pm.date < today || pm.slot !== 'Dessert' || pm.mealId) continue;
    const wd = String(weekday(pm.date)); const i = WEEKNIGHTS.indexOf(wd);
    if (i < 0) continue;
    const cur = versionOf(d, pm.recipeId)?.r;
    const swappable = mode === 'mug' ? (t.dessertRotation.includes(pm.recipeId) || cur?.category === 'dessert') : MUG_ROTATION.includes(pm.recipeId);
    if (!swappable) continue;
    const rid = mode === 'mug' ? MUG_ROTATION[i] : rotationDessert(t, pm.date);
    if (rid !== pm.recipeId) ops.push({ store: 'plan', put: { ...pm, recipeId: rid, time: mode === 'mug' ? '21:30' : '22:00' } });
  }
  return ops;
}

/** Recipes with dry-mix ingredients can be prepped as dry containers (pantry). */
export const isDryMix = (v: { ingredients: { prep?: string }[] } | undefined) => !!v && v.ingredients.some((i) => i.prep === 'dry');
