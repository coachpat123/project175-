// Project 175 nutrition plan: recipes, desserts and the weekly template.
// Nutrition is calculated from typical ingredient values (estimates). Every recipe is editable in the app.
import type { Ingredient, Recipe, RecipeVersion, RecipeCategory, MealTemplate, MealSlot } from './types';
import { FOOD_LIBRARY, macrosForGrams } from './foodlib';
import { weekStart, weekday } from './dates';

type ISODate = string;

/** Ingredient linked to a library food: qty/unit for display, grams for nutrition. */
export function ing(foodId: string, qty: number, unit: string, grams?: number): Ingredient {
  const f = FOOD_LIBRARY.find((x) => x.id === `lib-${foodId}`);
  if (!f) throw new Error(`Unknown food ${foodId}`);
  const u = f.units.find((x) => x.label === unit);
  const g = grams ?? (unit === 'g' ? qty : unit === 'oz' ? qty * 28.35 : u ? u.grams * qty : NaN);
  if (!isFinite(g)) throw new Error(`No grams for ${foodId} ${unit}`);
  return { name: f.name, qty, unit, foodId: f.id, grams: +g.toFixed(1) };
}

export interface NutritionCalc { kcal: number | null; protein: number | null; carbs: number | null; fat: number | null; linked: number; unlinked: string[] }

/** Per-serving nutrition from linked ingredients. Unlinked ingredients make the result partial (never treated as zero). */
export function nutritionFromIngredients(ings: Ingredient[], servings: number, lookup = (id: string) => FOOD_LIBRARY.find((x) => x.id === id)?.per100): NutritionCalc {
  const t = { kcal: 0, protein: 0, carbs: 0, fat: 0 };
  const unlinked: string[] = [];
  let linked = 0;
  for (const i of ings) {
    const per = i.foodId ? lookup(i.foodId) : undefined;
    if (!per || i.grams == null) { unlinked.push(i.name); continue; }
    const m = macrosForGrams(per, i.grams);
    t.kcal += m.kcal; t.protein += m.protein; t.carbs += m.carbs; t.fat += m.fat; linked++;
  }
  const s = Math.max(servings, 1e-9);
  if (!linked || unlinked.length) return { kcal: null, protein: null, carbs: null, fat: null, linked, unlinked };
  return { kcal: t.kcal / s, protein: t.protein / s, carbs: t.carbs / s, fat: t.fat / s, linked, unlinked };
}

export interface Def { id: string; name: string; category: RecipeCategory; time: string; yield: number; prepMin: number; ings: Ingredient[]; steps: string; tags?: string[] }

const cookieBase = (o: { protein?: 'vanilla' | 'choc'; nut?: 'pb' | 'cashew'; extraPb?: boolean; mixIn?: Ingredient[]; milkCup?: number; extra?: Ingredient[] } = {}): Ingredient[] => [
  ing(o.protein === 'choc' ? 'plant-protein-choc' : 'plant-protein-vanilla', 5, 'scoop'),
  o.nut === 'cashew' ? ing('cashew-butter', 1, '½ cup') : ing('peanut-butter', o.extraPb ? 0.625 : 0.5, 'cup', o.extraPb ? 160 : 128),
  ing('almond-flour', 1, '½ cup'),
  ing('maple-syrup', 1, '¼ cup'),
  ...(o.mixIn ?? []),
  ing('oat-milk', o.milkCup ?? 0.625, 'cup', 240 * (o.milkCup ?? 0.625)),
  ing('vanilla-extract', 2, 'tsp'),
  ing('salt', 0.25, 'tsp', 1.5),
  ...(o.extra ?? []),
];
const doughSteps = (mix: string) => `1. In a bowl, stir the peanut butter (or nut butter), maple syrup, vanilla and salt until smooth.
2. Add the protein powder and almond flour${mix.includes('cocoa') ? ' and cocoa' : ''}; mix — it will be crumbly.
3. Add oat milk a splash at a time until it's a thick, scoopable cookie-dough texture.
4. Fold in ${mix}.
5. Divide evenly into 5 containers. Refrigerate 3 and freeze 2. Thaw frozen ones in the fridge the day before.`;

export const PLAN_RECIPES: Def[] = [
  { id: 'rc-p-shake', name: 'Post-workout shake', category: 'shake', time: '10:30', yield: 1, prepMin: 3,
    ings: [ing('oat-milk', 1, 'cup'), ing('banana', 1, 'medium'), ing('plant-protein-vanilla', 1, 'scoop'), ing('peanut-butter', 1, 'tbsp', 16), ing('oats', 0.25, 'cup', 20)],
    steps: '1. Add oat milk to the blender first.\n2. Add banana, protein, peanut butter and oats.\n3. Blend 30–45 seconds until smooth.' },
  { id: 'rc-p-lemon-chicken', name: 'Lemon chicken bowl', category: 'lunch', time: '13:30', yield: 1, prepMin: 25,
    ings: [ing('chicken-breast', 4, 'oz'), ing('rice-jasmine', 1.5, 'cup'), ing('olive-oil', 1, 'tbsp'), ing('mixed-veg', 1, 'cup'), ing('lemon-juice', 1, 'tbsp'), ing('garlic', 1, 'clove'), ing('dried-herbs', 1, 'tsp')],
    steps: '1. Season chicken with lemon juice, garlic and herbs/lemon pepper.\n2. Cook in half the oil over medium-high heat to 165°F inside; rest 5 minutes and slice.\n3. Steam the vegetables.\n4. Portion rice, vegetables and chicken; drizzle the remaining oil.\nMeal prep: cook the batch, cool quickly and refrigerate within 2 hours.' },
  { id: 'rc-p-garlic-chicken', name: 'Garlic chicken bowl', category: 'lunch', time: '13:30', yield: 1, prepMin: 25,
    ings: [ing('chicken-breast', 4, 'oz'), ing('rice-jasmine', 1.5, 'cup'), ing('olive-oil', 1, 'tbsp'), ing('mixed-veg', 1, 'cup'), ing('garlic', 2, 'clove'), ing('garlic-powder', 0.5, 'tsp', 1.6)],
    steps: '1. Season chicken with garlic powder.\n2. Cook in the oil to 165°F inside; add minced garlic for the last minute.\n3. Steam vegetables, portion with rice and sliced chicken.\nMeal prep: cool quickly and refrigerate within 2 hours.' },
  { id: 'rc-p-taco-beef', name: 'Taco beef bowl', category: 'dinner', time: '19:00', yield: 1, prepMin: 20,
    ings: [ing('ground-beef-90', 4, 'oz'), ing('rice-jasmine', 1.5, 'cup'), ing('avocado', 1, '½ avocado'), ing('taco-seasoning', 1, 'tbsp'), ing('salsa', 1, '2 tbsp')],
    steps: '1. Brown the beef, breaking it up, until no pink remains (160°F).\n2. Stir in taco seasoning and a splash of water; simmer 2 minutes.\n3. Portion over rice. Add avocado and salsa when eating (not during prep).' },
  { id: 'rc-p-burger-bowl', name: 'Burger bowl', category: 'dinner', time: '19:00', yield: 1, prepMin: 20,
    ings: [ing('ground-beef-90', 4, 'oz'), ing('rice-jasmine', 1.5, 'cup'), ing('avocado', 1, '½ avocado'), ing('salad', 1, 'cup'), ing('tomato', 1, '½ cup diced'), ing('pickles', 1, '¼ cup'), ing('mustard', 1, 'tsp'), ing('ketchup', 1, 'tbsp')],
    steps: '1. Brown the beef with salt and pepper to 160°F.\n2. Portion over rice.\n3. When eating, top with lettuce, tomato, pickles, avocado, mustard and ketchup.' },
  { id: 'rc-p-snack', name: 'Trail mix & apple', category: 'snack', time: '16:30', yield: 1, prepMin: 2,
    ings: [ing('trail-mix', 1, 'oz'), ing('apple', 1, 'medium')],
    steps: 'Portion 1 oz trail mix into a bag on prep day. Grab an apple.' },
  { id: 'rc-d-1', name: 'Chocolate chip cookie dough', category: 'dessert', time: '22:00', yield: 5, prepMin: 10,
    ings: cookieBase({ mixIn: [ing('choc-chips-df', 1, '⅓ cup')] }), steps: doughSteps('the chocolate chips') },
  { id: 'rc-d-2', name: 'Cookies & cream cookie dough', category: 'dessert', time: '22:00', yield: 5, prepMin: 10,
    ings: cookieBase({ mixIn: [ing('sandwich-cookies-df', 5, 'cookie')] }), steps: doughSteps('5 crushed sandwich cookies') },
  { id: 'rc-d-3', name: 'Chocolate peanut butter cup dough', category: 'dessert', time: '22:00', yield: 5, prepMin: 10,
    ings: cookieBase({ protein: 'choc', extraPb: true, mixIn: [ing('choc-chips-df', 2.5, 'tbsp', 28.5)] }), steps: doughSteps('half the usual chocolate chips (about 2½ tbsp)') },
  { id: 'rc-d-4', name: 'Birthday cake cookie dough', category: 'dessert', time: '22:00', yield: 5, prepMin: 10,
    ings: cookieBase({ nut: 'cashew', mixIn: [ing('sprinkles', 3, 'tbsp')], extra: [ing('almond-extract', 0.25, 'tsp', 1)] }), steps: doughSteps('the sprinkles (with cashew butter and ¼ tsp almond extract in step 1)') },
  { id: 'rc-d-5', name: 'Brownie batter dough', category: 'dessert', time: '22:00', yield: 5, prepMin: 10,
    ings: cookieBase({ protein: 'choc', milkCup: 0.75, extra: [ing('cocoa', 3, 'tbsp')] }), steps: doughSteps('nothing extra — use chocolate protein and 3 tbsp cocoa (one suited to uncooked recipes), adding more oat milk as needed') },
  { id: 'rc-d-6', name: 'Snickerdoodle cookie dough', category: 'dessert', time: '22:00', yield: 5, prepMin: 10,
    ings: cookieBase({ extra: [ing('cinnamon', 2, 'tsp'), ing('brown-sugar', 2, 'tbsp')] }), steps: doughSteps('nothing extra — skip the chips; mix 2 tsp cinnamon and 2 tbsp brown sugar in with the dry ingredients') },
  { id: 'rc-d-icecream', name: 'Frozen banana protein ice cream', category: 'dessert', time: '22:00', yield: 1, prepMin: 5,
    ings: [ing('banana', 1, 'medium'), ing('plant-protein-choc', 1, 'scoop'), ing('peanut-butter', 1, 'tbsp', 16), ing('oat-milk', 1, '¼ cup')],
    steps: '1. Slice and freeze a ripe banana (at least 4 hours).\n2. Blend with protein, peanut butter and oat milk until thick, scraping down as needed.' },
  { id: 'rc-d-oats', name: 'Cinnamon protein overnight oats', category: 'dessert', time: '22:00', yield: 1, prepMin: 5,
    ings: [ing('oats', 1, '½ cup'), ing('plant-protein-vanilla', 1, 'scoop'), ing('oat-milk', 0.75, 'cup', 180), ing('peanut-butter', 1, 'tbsp', 16), ing('cinnamon', 0.5, 'tsp', 1.3)],
    steps: '1. Stir everything together in a jar.\n2. Refrigerate overnight (at least 6 hours).' },
];

/* ---------- High-protein mug cakes (single-serving, dairy-free) ---------- */
const dry = (i: Ingredient): Ingredient => ({ ...i, prep: 'dry' });
const wet = (i: Ingredient): Ingredient => ({ ...i, prep: 'wet' });
const egg = () => wet(ing('egg', 1, 'large egg'));
const oatFlour = () => dry(ing('oat-flour', 1, '¼ cup'));
const bp = () => dry(ing('baking-powder', 0.25, 'tsp'));
const milk = (cup: number) => wet(ing('oat-milk', cup, 'cup', +(240 * cup).toFixed(1)));
const cook = (first: string) => `${first}
Microwave in a large mug (leave room to rise) for 60–90 seconds.
Keep going in 15-second bursts until the center is set and springy — no wet batter (165°F if you have a thermometer).
Let it stand covered for 2 minutes before eating.`;
export const MUG_SAFETY = 'Use a large microwave-safe mug with room to rise. Wattage varies, so go by doneness: cook egg batter all the way through (165°F) and let it stand covered 2 minutes. Never eat the raw batter.';

/** Patrick's chocolate mug cake (Dec 18 version): no cocoa, 2 tbsp oat flour, 3 tbsp milk, maple syrup. */
export const LAVA_V2 = {
  ings: [dry(ing('plant-protein-choc', 1, 'scoop')), egg(), dry(ing('oat-flour', 2, 'tbsp')), bp(), wet(ing('oat-milk', 3, 'tbsp', 45)), wet(ing('peanut-butter', 1, 'tbsp', 16)), wet(ing('maple-syrup', 1, 'tbsp')), dry(ing('choc-chips-df', 1, 'tbsp'))] as Ingredient[],
  steps: cook('Mix the protein, egg, oat flour, baking powder, oat milk (or Lactaid) and maple syrup in a large mug.\nDrop the peanut butter into the center — don’t stir it in.\nSprinkle the chocolate chips on top.'),
};

export const MUG_RECIPES: Def[] = [
  { id: 'rc-m-lava', name: 'Chocolate PB lava mug cake', category: 'dessert', tags: ['mug-cake'], time: '21:30', yield: 1, prepMin: 3,
    ings: LAVA_V2.ings, steps: LAVA_V2.steps },
  { id: 'rc-m-cookie', name: 'Chocolate chip cookie mug cake', category: 'dessert', tags: ['mug-cake'], time: '21:30', yield: 1, prepMin: 3,
    ings: [dry(ing('plant-protein-vanilla', 1, 'scoop')), oatFlour(), dry(ing('brown-sugar', 1, 'tbsp')), bp(), dry(ing('choc-chips-df', 1, 'tbsp')), egg(), milk(0.25), wet(ing('vanilla-extract', 0.5, 'tsp'))],
    steps: cook('Mix everything except the chocolate chips in a large mug.\nSprinkle the chocolate chips on top.') },
  { id: 'rc-m-banana', name: 'Banana bread mug cake', category: 'dessert', tags: ['mug-cake'], time: '21:30', yield: 1, prepMin: 4,
    ings: [dry(ing('plant-protein-vanilla', 1, 'scoop')), oatFlour(), dry(ing('cinnamon', 0.5, 'tsp')), bp(), wet(ing('banana', 1, 'medium')), egg(), wet(ing('maple-syrup', 1, 'tbsp')), milk(2 / 16)],
    steps: `Mash the banana in a large mug.\nMix in everything else (about 2 tbsp oat milk — just a splash).\nMicrowave for 90–120 seconds.\nKeep going in 15-second bursts until the center is set and springy — no wet batter (165°F if you have a thermometer).\nLet it stand covered for 2 minutes before eating.` },
  { id: 'rc-m-birthday', name: 'Birthday cake mug cake', category: 'dessert', tags: ['mug-cake'], time: '21:30', yield: 1, prepMin: 3,
    ings: [dry(ing('plant-protein-vanilla', 1, 'scoop')), oatFlour(), bp(), dry(ing('sprinkles', 1, 'tbsp')), egg(), milk(1 / 3), wet(ing('maple-syrup', 1, 'tbsp')), wet(ing('vanilla-extract', 0.5, 'tsp'))],
    steps: cook('Mix everything in a large mug, saving a pinch of sprinkles.\nScatter the saved sprinkles on top.') },
  { id: 'rc-m-cinnamon', name: 'Cinnamon roll mug cake', category: 'dessert', tags: ['mug-cake'], time: '21:30', yield: 1, prepMin: 4,
    ings: [dry(ing('plant-protein-vanilla', 1, 'scoop')), oatFlour(), bp(), dry(ing('brown-sugar', 1, 'tbsp')), dry(ing('cinnamon', 1, 'tsp')), egg(), milk(1 / 3), wet(ing('butter-df', 1, 'tbsp'))],
    steps: cook('Mix protein, oat flour, baking powder, egg and oat milk in a large mug.\nMelt the butter and stir in the brown sugar and cinnamon.\nSwirl the cinnamon mixture through the batter.') },
];
/** Default weeknight mug cakes, Monday → Friday. */
export const MUG_ROTATION = ['rc-m-lava', 'rc-m-cookie', 'rc-m-banana', 'rc-m-birthday', 'rc-m-cinnamon'];

function records(defs: Def[], now: number, visible: boolean, orderBase: number) {
  const recipes: Recipe[] = []; const recipeVersions: RecipeVersion[] = [];
  defs.forEach((d, i) => {
    const n = nutritionFromIngredients(d.ings, d.yield);
    recipes.push({ id: d.id, name: d.name, category: d.category, ...(d.tags ? { tags: d.tags } : {}), favorite: visible && d.category !== 'dessert', time: d.time, currentVersionId: `${d.id}-v1`, archived: !visible, order: orderBase + i, createdAt: now });
    recipeVersions.push({ id: `${d.id}-v1`, recipeId: d.id, version: 1, name: d.name, ingredients: d.ings, batchYield: d.yield, portionGrams: null,
      kcal: n.kcal, protein: n.protein, carbs: n.carbs, fat: n.fat, instructions: d.steps, prepMin: d.prepMin, estimated: true, createdAt: now });
  });
  return { recipes, recipeVersions };
}
export function libraryRecords(defs: Def[], now: number) { const x = records(defs, now, true, -200); x.recipes = x.recipes.map((r) => ({ ...r, favorite: false })); return x; }
export function mugRecipeRecords(now: number, visible: boolean) { return records(MUG_RECIPES, now, visible, -300); }

export const DESSERT_ROTATION = ['rc-d-1', 'rc-d-2', 'rc-d-3', 'rc-d-4', 'rc-d-5', 'rc-d-6'];

/** Recipe + version records for the plan pack. Existing recipes are never overwritten. */
export function planRecipeRecords(now: number, visible: boolean): { recipes: Recipe[]; recipeVersions: RecipeVersion[] } {
  return records(PLAN_RECIPES, now, visible, -400);
}

/** Patrick's weekly template: Mon–Wed lemon chicken + taco beef, Thu–Sun garlic chicken + burger bowl (matches Sunday/Wednesday prep). */
export function planTemplate(start: ISODate, bagelId = 'rc-bagel'): MealTemplate {
  const days: Record<string, MealSlot[]> = {};
  for (let wd = 0; wd < 7; wd++) {
    const early = wd >= 1 && wd <= 3; // Mon–Wed
    const dessert = wd === 6 ? 'rc-d-icecream' : wd === 0 ? 'rc-d-oats' : 'rotation:dessert';
    days[String(wd)] = [
      { slot: 'Pre-workout', time: '08:15', recipeId: bagelId, servings: 1 },
      { slot: 'Post-workout', time: '10:30', recipeId: 'rc-p-shake', servings: 1 },
      { slot: 'Lunch', time: '13:30', recipeId: early ? 'rc-p-lemon-chicken' : 'rc-p-garlic-chicken', servings: 1 },
      { slot: 'Snack', time: '16:30', recipeId: 'rc-p-snack', servings: 1 },
      { slot: 'Dinner', time: '19:00', recipeId: early ? 'rc-p-taco-beef' : 'rc-p-burger-bowl', servings: 1 },
      { slot: 'Dessert', time: '22:00', recipeId: dessert, servings: 1 },
    ];
  }
  return { start: weekStart(start), days, dessertRotation: DESSERT_ROTATION };
}

/** The dessert for a date's week in the six-week rotation. */
export function rotationDessert(t: MealTemplate, date: ISODate): string {
  const weeks = Math.floor((Date.parse(weekStart(date)) - Date.parse(t.start)) / (7 * 864e5));
  const n = t.dessertRotation.length;
  return t.dessertRotation[((weeks % n) + n) % n];
}

export const slotsFor = (t: MealTemplate, date: ISODate) => t.days[String(weekday(date))] ?? [];
