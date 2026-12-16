// Common foods with approximate nutrition per 100 g (rounded from USDA FoodData Central typical values).
// Amounts can be logged in grams, ounces, or each food's household units. Users can edit or add their own foods.

export interface FoodUnit { label: string; grams: number }
export interface LibFood {
  id: string;
  name: string;
  group: 'Protein' | 'Carbs' | 'Fruit & veg' | 'Dairy' | 'Fats & extras';
  per100: { kcal: number; protein: number; carbs: number; fat: number };
  units: FoodUnit[];
  /** Default portion for one-tap favorites: index into units + count. */
  portion: [unitIndex: number, count: number];
  /** Grocery aisle; defaults from the group. */
  aisle?: string;
}

const f = (id: string, name: string, group: LibFood['group'], kcal: number, protein: number, carbs: number, fat: number, units: FoodUnit[], portion: [number, number] = [0, 1], aisle?: string): LibFood =>
  ({ id: `lib-${id}`, name, group, per100: { kcal, protein, carbs, fat }, units, portion, aisle });
const oz = (n: number): FoodUnit => ({ label: n === 1 ? 'oz' : `${n} oz`, grams: n * 28.35 });

export const FOOD_LIBRARY: LibFood[] = [
  f('chicken-breast', 'Chicken breast, cooked', 'Protein', 165, 31, 0, 3.6, [oz(1)], [0, 6]),
  f('chicken-thigh', 'Chicken thigh, cooked, skinless', 'Protein', 209, 26, 0, 10.9, [oz(1)], [0, 5]),
  f('ground-beef-90', 'Ground beef 90/10, cooked', 'Protein', 217, 26.1, 0, 11.7, [oz(1)], [0, 5]),
  f('steak-sirloin', 'Sirloin steak, cooked', 'Protein', 206, 30, 0, 9, [oz(1)], [0, 6]),
  f('salmon', 'Salmon, cooked', 'Protein', 206, 22.1, 0, 12.4, [oz(1)], [0, 6]),
  f('tuna-can', 'Tuna, canned in water', 'Protein', 116, 25.5, 0, 0.8, [{ label: 'can (drained)', grams: 142 }, oz(1)]),
  f('shrimp', 'Shrimp, cooked', 'Protein', 99, 24, 0.2, 0.3, [oz(1)], [0, 4]),
  f('deli-turkey', 'Deli turkey breast', 'Protein', 104, 17, 4, 1.7, [oz(1)], [0, 3]),
  f('egg', 'Egg, whole', 'Protein', 143, 12.6, 0.7, 9.5, [{ label: 'large egg', grams: 50 }], [0, 3]),
  f('egg-white', 'Egg whites', 'Protein', 52, 10.9, 0.7, 0.2, [{ label: 'large white', grams: 33 }, { label: 'cup', grams: 243 }], [0, 4]),
  f('bacon', 'Bacon, cooked', 'Protein', 541, 37, 1.4, 42, [{ label: 'slice', grams: 8 }], [0, 3]),
  f('tofu', 'Tofu, firm', 'Protein', 144, 17.3, 2.8, 8.7, [{ label: '½ cup', grams: 126 }]),
  f('whey', 'Protein powder (whey)', 'Protein', 400, 80, 10, 5, [{ label: 'scoop', grams: 30 }]),
  f('protein-bar', 'Protein bar (typical)', 'Protein', 333, 33, 37, 12, [{ label: 'bar', grams: 60 }]),

  f('rice-white', 'White rice, cooked', 'Carbs', 130, 2.7, 28.2, 0.3, [{ label: 'cup', grams: 158 }]),
  f('rice-brown', 'Brown rice, cooked', 'Carbs', 123, 2.7, 25.6, 1, [{ label: 'cup', grams: 195 }]),
  f('pasta', 'Pasta, cooked', 'Carbs', 158, 5.8, 30.9, 0.9, [{ label: 'cup', grams: 140 }]),
  f('oats', 'Oats, dry', 'Carbs', 389, 16.9, 66.3, 6.9, [{ label: '½ cup', grams: 40 }]),
  f('potato', 'Potato, baked', 'Carbs', 93, 2.5, 21.2, 0.1, [{ label: 'medium', grams: 173 }]),
  f('sweet-potato', 'Sweet potato, baked', 'Carbs', 90, 2, 20.7, 0.2, [{ label: 'medium', grams: 114 }]),
  f('bread-wheat', 'Whole wheat bread', 'Carbs', 247, 13, 41, 3.4, [{ label: 'slice', grams: 32 }], [0, 2]),
  f('tortilla', 'Flour tortilla (8 in)', 'Carbs', 297, 8, 49.6, 7.1, [{ label: 'tortilla', grams: 49 }]),
  f('bagel', 'Bagel, plain', 'Carbs', 257, 10, 50.5, 1.6, [{ label: 'bagel', grams: 105 }]),
  f('black-beans', 'Black beans, cooked', 'Carbs', 132, 8.9, 23.7, 0.5, [{ label: 'cup', grams: 172 }, { label: '½ cup', grams: 86 }], [1, 1]),

  f('banana', 'Banana', 'Fruit & veg', 89, 1.1, 22.8, 0.3, [{ label: 'medium', grams: 118 }]),
  f('apple', 'Apple', 'Fruit & veg', 52, 0.3, 13.8, 0.2, [{ label: 'medium', grams: 182 }]),
  f('blueberries', 'Blueberries', 'Fruit & veg', 57, 0.7, 14.5, 0.3, [{ label: 'cup', grams: 148 }]),
  f('broccoli', 'Broccoli, cooked', 'Fruit & veg', 35, 2.4, 7.2, 0.4, [{ label: 'cup', grams: 156 }]),
  f('salad', 'Salad greens', 'Fruit & veg', 17, 1.2, 3.3, 0.2, [{ label: 'cup', grams: 47 }], [0, 2]),
  f('avocado', 'Avocado', 'Fruit & veg', 160, 2, 8.5, 14.7, [{ label: '½ avocado', grams: 68 }]),
  f('orange-juice', 'Orange juice', 'Fruit & veg', 45, 0.7, 10.4, 0.2, [{ label: 'cup', grams: 248 }]),

  f('greek-yogurt', 'Greek yogurt, nonfat plain', 'Dairy', 59, 10.2, 3.6, 0.4, [{ label: 'container', grams: 170 }, { label: 'cup', grams: 227 }]),
  f('milk-2', 'Milk, 2%', 'Dairy', 50, 3.3, 4.8, 2, [{ label: 'cup', grams: 244 }]),
  f('cottage-cheese', 'Cottage cheese, 2%', 'Dairy', 81, 10.5, 4.8, 2.3, [{ label: '½ cup', grams: 113 }]),
  f('cheddar', 'Cheddar cheese', 'Dairy', 403, 24.9, 1.3, 33.1, [{ label: 'slice', grams: 21 }, oz(1)]),

  f('peanut-butter', 'Peanut butter', 'Fats & extras', 588, 25, 20, 50, [{ label: '2 tbsp', grams: 32 }]),
  f('almonds', 'Almonds', 'Fats & extras', 579, 21.2, 21.6, 49.9, [oz(1)]),
  f('olive-oil', 'Olive oil', 'Fats & extras', 884, 0, 0, 100, [{ label: 'tbsp', grams: 13.5 }, { label: 'tsp', grams: 4.5 }]),
  f('butter', 'Butter', 'Fats & extras', 717, 0.9, 0.1, 81, [{ label: 'tbsp', grams: 14 }]),
  f('honey', 'Honey', 'Fats & extras', 304, 0.3, 82.4, 0, [{ label: 'tbsp', grams: 21 }]),
  f('hummus', 'Hummus', 'Fats & extras', 166, 7.9, 14.3, 9.6, [{ label: '2 tbsp', grams: 30 }]),

  // Recipe ingredients (dairy-free friendly)
  f('oat-milk', 'Oat milk, original', 'Dairy', 49, 1.2, 6.5, 2, [{ label: 'cup', grams: 240 }, { label: '¼ cup', grams: 60 }], [0, 1], 'Dairy-free & refrigerated'),
  f('plant-protein-vanilla', 'Plant protein powder, vanilla', 'Protein', 394, 64, 15, 7.6, [{ label: 'scoop', grams: 33 }], [0, 1], 'Protein & supplements'),
  f('plant-protein-choc', 'Plant protein powder, chocolate', 'Protein', 394, 62, 18, 8, [{ label: 'scoop', grams: 33 }], [0, 1], 'Protein & supplements'),
  f('rice-jasmine', 'Jasmine rice, cooked', 'Carbs', 129, 2.7, 28, 0.3, [{ label: 'cup', grams: 158 }]),
  f('mixed-veg', 'Mixed vegetables, steamed', 'Fruit & veg', 50, 2.6, 9.5, 0.3, [{ label: 'cup', grams: 150 }]),
  f('trail-mix', 'Trail mix', 'Fats & extras', 462, 13.8, 44.9, 29.4, [oz(1)], [0, 1], 'Snacks'),
  f('maple-syrup', 'Maple syrup', 'Fats & extras', 260, 0, 67, 0.1, [{ label: 'tbsp', grams: 20 }, { label: '¼ cup', grams: 80 }], [0, 1], 'Baking'),
  f('almond-flour', 'Almond flour', 'Fats & extras', 571, 21, 21, 50, [{ label: '½ cup', grams: 56 }], [0, 1], 'Baking'),
  f('choc-chips-df', 'Mini chocolate chips, dairy-free', 'Fats & extras', 500, 5, 62, 30, [{ label: 'tbsp', grams: 14 }, { label: '⅓ cup', grams: 57 }], [0, 1], 'Baking'),
  f('cocoa', 'Cocoa powder', 'Fats & extras', 228, 19.6, 57.9, 13.7, [{ label: 'tbsp', grams: 5.4 }], [0, 1], 'Baking'),
  f('cashew-butter', 'Cashew butter', 'Fats & extras', 587, 17.6, 27.6, 49.4, [{ label: 'tbsp', grams: 16 }, { label: '½ cup', grams: 128 }]),
  f('sprinkles', 'Rainbow sprinkles, dairy-free', 'Fats & extras', 470, 0, 90, 12, [{ label: 'tbsp', grams: 13 }], [0, 1], 'Baking'),
  f('cinnamon', 'Cinnamon', 'Fats & extras', 247, 4, 80.6, 1.2, [{ label: 'tsp', grams: 2.6 }], [0, 1], 'Spices'),
  f('brown-sugar', 'Brown sugar', 'Fats & extras', 380, 0.1, 98, 0, [{ label: 'tbsp', grams: 12.5 }], [0, 1], 'Baking'),
  f('sandwich-cookies-df', 'Chocolate sandwich cookies, dairy-free', 'Fats & extras', 480, 4, 70, 20, [{ label: 'cookie', grams: 11 }], [0, 1], 'Snacks'),
  f('vanilla-extract', 'Vanilla extract', 'Fats & extras', 288, 0.1, 12.7, 0.1, [{ label: 'tsp', grams: 4.2 }], [0, 1], 'Baking'),
  f('almond-extract', 'Almond extract', 'Fats & extras', 288, 0, 12.7, 0, [{ label: 'tsp', grams: 4.2 }], [0, 1], 'Baking'),
  f('oat-flour', 'Oat flour', 'Carbs', 404, 14.7, 65.7, 9.1, [{ label: '¼ cup', grams: 30 }, { label: 'cup', grams: 120 }], [0, 1], 'Baking'),
  f('baking-powder', 'Baking powder', 'Fats & extras', 53, 0, 27.7, 0, [{ label: 'tsp', grams: 4.6 }], [0, 1], 'Baking'),
  f('butter-df', 'Plant butter, dairy-free', 'Fats & extras', 714, 0, 0, 80, [{ label: 'tbsp', grams: 14 }], [0, 1], 'Dairy-free & refrigerated'),
  f('salt', 'Salt', 'Fats & extras', 0, 0, 0, 0, [{ label: 'tsp', grams: 6 }], [0, 1], 'Spices'),
  f('lemon-juice', 'Lemon juice', 'Fruit & veg', 22, 0.4, 6.9, 0.2, [{ label: 'tbsp', grams: 15 }]),
  f('garlic', 'Garlic', 'Fruit & veg', 149, 6.4, 33, 0.5, [{ label: 'clove', grams: 3 }]),
  f('garlic-powder', 'Garlic powder', 'Fats & extras', 331, 16.6, 72.7, 0.7, [{ label: 'tsp', grams: 3.1 }], [0, 1], 'Spices'),
  f('dried-herbs', 'Dried herbs / lemon pepper', 'Fats & extras', 280, 10, 60, 5, [{ label: 'tsp', grams: 1 }], [0, 1], 'Spices'),
  f('taco-seasoning', 'Taco seasoning', 'Fats & extras', 325, 7, 60, 7, [{ label: 'tbsp', grams: 8 }], [0, 1], 'Spices'),
  f('salsa', 'Salsa', 'Fats & extras', 36, 1.5, 7, 0.2, [{ label: '2 tbsp', grams: 32 }], [0, 1], 'Condiments'),
  f('tomato', 'Tomato', 'Fruit & veg', 18, 0.9, 3.9, 0.2, [{ label: '½ cup diced', grams: 90 }, { label: 'medium', grams: 123 }]),
  f('onion', 'Onion', 'Fruit & veg', 40, 1.1, 9.3, 0.1, [{ label: '¼ cup chopped', grams: 40 }]),
  f('pickles', 'Pickles', 'Fats & extras', 12, 0.3, 2.3, 0.2, [{ label: '¼ cup', grams: 35 }], [0, 1], 'Condiments'),
  f('mustard', 'Mustard', 'Fats & extras', 60, 3.7, 5.8, 3.3, [{ label: 'tsp', grams: 5 }], [0, 1], 'Condiments'),
  f('ketchup', 'Ketchup', 'Fats & extras', 101, 1, 27, 0.1, [{ label: 'tbsp', grams: 17 }], [0, 1], 'Condiments'),
];

const AISLE_BY_GROUP: Record<LibFood['group'], string> = {
  Protein: 'Meat & seafood', Carbs: 'Grains, bread & pasta', 'Fruit & veg': 'Produce', Dairy: 'Dairy & alternatives', 'Fats & extras': 'Pantry',
};
const AISLE_OVERRIDE: Record<string, string> = {
  'lib-whey': 'Protein & supplements', 'lib-protein-bar': 'Protein & supplements', 'lib-egg': 'Eggs', 'lib-egg-white': 'Eggs', 'lib-tofu': 'Dairy-free & refrigerated',
  'lib-potato': 'Produce', 'lib-sweet-potato': 'Produce', 'lib-orange-juice': 'Dairy-free & refrigerated', 'lib-almonds': 'Snacks', 'lib-hummus': 'Dairy-free & refrigerated',
  'lib-black-beans': 'Pantry', 'lib-oats': 'Grains, bread & pasta', 'lib-deli-turkey': 'Deli', 'lib-tuna-can': 'Pantry',
};
export const AISLE_ORDER = ['Produce', 'Meat & seafood', 'Deli', 'Eggs', 'Dairy & alternatives', 'Dairy-free & refrigerated', 'Grains, bread & pasta', 'Pantry', 'Condiments', 'Baking', 'Spices', 'Snacks', 'Protein & supplements', 'Other'];
export const aisleOf = (f: LibFood) => f.aisle ?? AISLE_OVERRIDE[f.id] ?? AISLE_BY_GROUP[f.group];

export const libFood = (id: string) => FOOD_LIBRARY.find((x) => x.id === id);

/** Units offered for a food: its household units plus grams and ounces. */
export function unitsFor(units: FoodUnit[]): FoodUnit[] {
  const out = [...units];
  if (!out.some((u) => u.label === 'oz')) out.push({ label: 'oz', grams: 28.35 });
  out.push({ label: 'g', grams: 1 });
  return out;
}

export function macrosForGrams(per100: LibFood['per100'], grams: number) {
  const k = grams / 100;
  return { kcal: per100.kcal * k, protein: per100.protein * k, carbs: per100.carbs * k, fat: per100.fat * k };
}

export function amountLabel(count: number, unit: FoodUnit): string {
  const n = +count.toFixed(2);
  if (unit.label === 'g') return `${n} g`;
  if (unit.label === 'oz') return `${n} oz`;
  if (/^\d/.test(unit.label)) return n === 1 ? unit.label : `${n} × ${unit.label}`;
  return `${n} ${unit.label}${n !== 1 && !/s$|\)$/.test(unit.label) ? 's' : ''}`;
}

export function defaultPortion(food: LibFood): { unit: FoodUnit; count: number; grams: number } {
  const unit = food.units[food.portion[0]] ?? food.units[0];
  return { unit, count: food.portion[1], grams: unit.grams * food.portion[1] };
}
