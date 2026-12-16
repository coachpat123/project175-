// Project 175 recipe library (30 recipes, Dec 2026). One serving each unless noted.
// Nutrition is calculated from the ingredients (typical values; protein powder ≈120 kcal / 24 g per scoop).
// Recipes that already existed in the app are matched instead of duplicated (see LIBRARY_MATCHES).
import { ing, type Def } from './recipes2';

const L = ['library'];

export const LIBRARY_RECIPES: Def[] = [
  /* ---------- Breakfast ---------- */
  { id: 'rc-l-b01', name: 'Protein banana pancakes', category: 'breakfast', time: '08:15', yield: 1, prepMin: 12, tags: [...L, 'meal-prep'],
    ings: [ing('banana', 1, 'medium'), ing('egg', 2, 'large egg'), ing('oats', 1, '½ cup'), ing('plant-protein-vanilla', 1, 'scoop'), ing('oat-milk', 1, '¼ cup'), ing('baking-powder', 0.5, 'tsp'), ing('maple-syrup', 1, 'tbsp')],
    steps: '1. Blend everything except the maple syrup until smooth (about 30 seconds).\n2. Heat a nonstick skillet over medium heat; lightly grease if needed.\n3. Pour small pancakes (about 3 tbsp each). Flip when bubbles form and the edges look set, about 2 minutes.\n4. Cook 1–2 minutes more until cooked through in the center.\n5. Top with the maple syrup.' },
  { id: 'rc-l-b02', name: 'Breakfast burrito', category: 'breakfast', time: '08:15', yield: 1, prepMin: 15, tags: [...L, 'meal-prep'],
    ings: [ing('tortilla', 1, 'large (10 in)'), ing('egg', 3, 'large egg'), ing('turkey-bacon', 2, 'strip'), ing('avocado', 0.5, 'avocado'), ing('potato', 0.5, 'cup'), ing('salsa', 2, 'tbsp', 32)],
    steps: '1. Cook the turkey bacon in a skillet until crisp; chop.\n2. Crisp the cooked potatoes in the same pan, 3–4 minutes.\n3. Scramble the eggs until fully set.\n4. Fill the tortilla with eggs, potatoes, bacon, sliced avocado and salsa; roll it up.\n5. Toast seam-side down in the skillet 1–2 minutes per side.' },
  { id: 'rc-l-b03', name: 'Cinnamon banana overnight oats', category: 'breakfast', time: '08:15', yield: 1, prepMin: 5, tags: [...L, 'no-cook', 'meal-prep'],
    ings: [ing('oats', 1, '½ cup'), ing('plant-protein-vanilla', 1, 'scoop'), ing('oat-milk', 0.75, 'cup', 180), ing('peanut-butter', 1, 'tbsp'), ing('maple-syrup', 1, 'tbsp'), ing('cinnamon', 0.5, 'tsp'), ing('banana', 0.5, 'medium')],
    steps: '1. Stir oats, protein, oat milk, peanut butter, maple syrup and cinnamon together in a jar.\n2. Seal and refrigerate overnight (at least 6 hours).\n3. Slice the banana on top just before eating.' },
  { id: 'rc-l-b04', name: 'Peanut butter banana bagel', category: 'breakfast', time: '08:15', yield: 1, prepMin: 5, tags: L,
    ings: [ing('bagel', 1, 'bagel'), ing('peanut-butter', 2, 'tbsp'), ing('banana', 1, 'medium'), ing('honey', 1, 'tbsp'), ing('cinnamon', 0.25, 'tsp')],
    steps: '1. Toast the bagel.\n2. Spread with peanut butter.\n3. Top with sliced banana, a drizzle of honey and cinnamon.' },
  { id: 'rc-l-b05', name: 'Steak and eggs breakfast bowl', category: 'breakfast', time: '08:15', yield: 1, prepMin: 20, tags: L,
    ings: [ing('steak-sirloin', 4, 'oz'), ing('egg', 2, 'large egg'), ing('potato', 1, 'cup'), ing('olive-oil', 1, 'tsp'), ing('avocado', 0.25, 'avocado'), ing('salt', 0.25, 'tsp')],
    steps: '1. Crisp the cooked potatoes in the olive oil over medium-high heat, 6–8 minutes.\n2. Season the steak with salt and pepper and sear 3–4 minutes per side (145°F, then rest 3 minutes).\n3. Cook the eggs until the whites are set.\n4. Slice the steak and serve with the potatoes, eggs and sliced avocado.' },

  /* ---------- Lunch ---------- */
  { id: 'rc-l-l01', name: 'Honey garlic chicken bowl', category: 'lunch', time: '13:30', yield: 1, prepMin: 20, tags: [...L, 'meal-prep'],
    ings: [ing('chicken-breast', 5, 'oz'), ing('rice-jasmine', 1.5, 'cup'), ing('honey', 1, 'tbsp'), ing('soy-sauce', 1, 'tbsp'), ing('olive-oil', 1, 'tsp'), ing('broccoli', 1, 'cup'), ing('garlic', 1, 'clove')],
    steps: '1. Cut the chicken into bite-size pieces and cook in the olive oil with the minced garlic until 165°F inside.\n2. Stir in the honey and soy sauce; simmer 1 minute until glossy.\n3. Steam the broccoli.\n4. Serve over the rice.' },
  { id: 'rc-l-l02', name: 'Chipotle-style chicken bowl', category: 'lunch', time: '13:30', yield: 1, prepMin: 20, tags: [...L, 'meal-prep'],
    ings: [ing('chicken-breast', 5, 'oz'), ing('rice-white', 1, 'cup'), ing('black-beans', 1, '½ cup'), ing('avocado', 0.25, 'avocado'), ing('corn', 1, '¼ cup'), ing('salsa', 2, 'tbsp', 32), ing('lime-juice', 1, 'tbsp'), ing('taco-seasoning', 1, 'tsp', 2.7)],
    steps: '1. Season the chicken with taco seasoning and cook until 165°F inside; slice.\n2. Warm the rice, beans and corn.\n3. Build the bowl: rice, beans, corn, chicken, avocado.\n4. Finish with salsa and lime juice.' },
  { id: 'rc-l-l03', name: 'Turkey avocado club', category: 'lunch', time: '13:30', yield: 1, prepMin: 10, tags: L,
    ings: [ing('sourdough', 3, 'slice'), ing('deli-turkey', 5, 'oz'), ing('turkey-bacon', 2, 'strip'), ing('avocado', 0.5, 'avocado'), ing('mayo-df', 1, 'tbsp'), ing('salad', 0.5, 'cup'), ing('tomato', 1, '½ cup diced', 45)],
    steps: '1. Toast the bread and cook the turkey bacon until crisp.\n2. Spread mayo on the toast.\n3. Layer turkey, bacon, avocado, lettuce and tomato across two layers.\n4. Stack into a triple-decker, cut in half and pin with toothpicks.' },
  { id: 'rc-l-l04', name: 'Teriyaki salmon bowl', category: 'lunch', time: '13:30', yield: 1, prepMin: 20, tags: [...L, 'meal-prep'],
    ings: [ing('salmon', 5, 'oz'), ing('rice-white', 1.25, 'cup'), ing('teriyaki', 2, 'tbsp'), ing('edamame', 1, '½ cup'), ing('cucumber', 1, '½ cup'), ing('sesame', 1, 'tsp')],
    steps: '1. Brush the salmon with half the teriyaki and bake at 400°F for 12–15 minutes (145°F inside).\n2. Warm the edamame.\n3. Serve the salmon over rice with edamame and sliced cucumber.\n4. Drizzle with the rest of the teriyaki and sprinkle sesame seeds.' },
  { id: 'rc-l-l05', name: 'Buffalo chicken wrap', category: 'lunch', time: '13:30', yield: 1, prepMin: 12, tags: L,
    ings: [ing('tortilla', 1, 'large (10 in)'), ing('chicken-breast', 5, 'oz'), ing('buffalo-df', 2, 'tbsp', 32), ing('ranch-df', 1, 'tbsp'), ing('avocado', 0.25, 'avocado'), ing('salad', 0.5, 'cup'), ing('tomato', 1, '½ cup diced', 45), ing('rice-white', 0.5, 'cup')],
    steps: '1. Toss the cooked, sliced chicken in the buffalo sauce (warm it if it was chilled).\n2. Lay the tortilla flat; add rice, chicken, avocado, lettuce and tomato, then drizzle with ranch.\n3. Fold in the sides and roll tightly.\n4. Toast seam-side down in a dry skillet until golden, 1–2 minutes per side.' },

  /* ---------- Dinner ---------- */
  { id: 'rc-l-d01', name: 'Garlic steak and potatoes', category: 'dinner', time: '19:00', yield: 1, prepMin: 30, tags: [...L, 'meal-prep'],
    ings: [ing('steak-sirloin', 6, 'oz'), ing('potato', 10, 'oz'), ing('olive-oil', 1, 'tbsp'), ing('green-beans', 1, 'cup'), ing('garlic', 2, 'clove'), ing('dried-herbs', 1, 'tsp'), ing('salt', 0.25, 'tsp')],
    steps: '1. Heat the oven to 425°F. Cube the potatoes, toss with half the oil, salt and pepper; roast 20–25 minutes until crisp.\n2. Season the steak. Sear in the remaining oil 3–4 minutes per side with the crushed garlic and rosemary (145°F); rest 3 minutes.\n3. Steam or sauté the green beans.\n4. Slice the steak and serve.' },
  { id: 'rc-l-d02', name: 'High-protein beef taco bowl', category: 'dinner', time: '19:00', yield: 1, prepMin: 20, tags: [...L, 'meal-prep'],
    ings: [ing('ground-beef-90', 5, 'oz'), ing('rice-white', 1.25, 'cup'), ing('black-beans', 1, '½ cup'), ing('avocado', 0.25, 'avocado'), ing('salsa', 2, 'tbsp', 32), ing('taco-seasoning', 1, 'tbsp'), ing('lime-juice', 1, 'tbsp')],
    steps: '1. Brown the ground beef until no pink remains (160°F); drain.\n2. Stir in taco seasoning and a splash of water; simmer 2 minutes.\n3. Serve over rice with the beans, avocado and salsa.\n4. Finish with lime juice.' },
  { id: 'rc-l-d03', name: 'Honey glazed salmon', category: 'dinner', time: '19:00', yield: 1, prepMin: 25, tags: [...L, 'meal-prep'],
    ings: [ing('salmon', 6, 'oz'), ing('rice-jasmine', 1.25, 'cup'), ing('honey', 1, 'tbsp'), ing('soy-sauce', 1, 'tbsp'), ing('olive-oil', 1, 'tsp'), ing('asparagus', 1, 'cup'), ing('garlic', 1, 'clove')],
    steps: '1. Heat the oven to 400°F. Whisk honey, soy sauce and minced garlic.\n2. Put the salmon and asparagus on a lined tray; toss the asparagus in the oil.\n3. Brush the glaze over the salmon.\n4. Bake 12–15 minutes until the salmon flakes (145°F).\n5. Serve with the rice.' },
  { id: 'rc-l-d04', name: 'Chicken pesto pasta', category: 'dinner', time: '19:00', yield: 1, prepMin: 20, tags: [...L, 'meal-prep'],
    ings: [ing('chicken-breast', 5, 'oz'), ing('pasta-dry', 3, 'oz'), ing('pesto-df', 2, 'tbsp', 30), ing('cherry-tomatoes', 1, '½ cup'), ing('spinach', 1, 'cup'), ing('garlic', 1, 'clove')],
    steps: '1. Boil the pasta in salted water until al dente; save a splash of pasta water.\n2. Season and cook the chicken with the garlic until 165°F inside; slice.\n3. Toss the hot pasta with pesto, spinach (it wilts) and halved tomatoes, loosening with pasta water.\n4. Top with the chicken.' },
  { id: 'rc-l-d05', name: 'Homemade burger and fries', category: 'dinner', time: '19:00', yield: 1, prepMin: 25, tags: L,
    ings: [ing('ground-beef-90', 5, 'oz'), ing('burger-bun', 1, 'bun'), ing('potato', 8, 'oz'), ing('olive-oil', 1, 'tsp'), ing('mayo-df', 1, 'tbsp'), ing('salad', 0.25, 'cup'), ing('tomato', 1, '½ cup diced', 30), ing('pickles', 1, '¼ cup', 15), ing('mustard', 1, 'tsp')],
    steps: '1. Cut the potatoes into fries, toss with the oil and salt; air-fry at 400°F for 15–18 minutes, shaking halfway.\n2. Shape the beef into a patty and cook 4–5 minutes per side until 160°F inside.\n3. Toast the bun; spread mayo and mustard.\n4. Build the burger with lettuce, tomato and pickles. Serve with the fries.' },

  /* ---------- Snacks ---------- */
  { id: 'rc-l-s01', name: 'Peanut butter protein balls', category: 'snack', time: '16:30', yield: 1, prepMin: 5, tags: [...L, 'no-cook', 'meal-prep'],
    ings: [ing('oats', 1, '¼ cup'), ing('peanut-butter', 1, 'tbsp'), ing('plant-protein-vanilla', 1, 'scoop'), ing('honey', 1, 'tbsp'), ing('choc-chips-df', 1, 'tbsp'), ing('oat-milk', 1, 'tbsp', 15)],
    steps: '1. Mix everything in a bowl, adding the oat milk a little at a time until it holds together.\n2. Roll into 4 balls (one serving = 4 balls).\n3. Refrigerate 20 minutes until firm.' },
  { id: 'rc-l-s02', name: 'Turkey hummus roll-ups', category: 'snack', time: '16:30', yield: 1, prepMin: 5, tags: [...L, 'no-cook'],
    ings: [ing('deli-turkey', 4, 'oz'), ing('hummus', 3, 'tbsp'), ing('tortilla', 1, 'small (6 in)'), ing('cucumber', 1, '½ cup', 30), ing('spinach', 1, 'cup', 15)],
    steps: '1. Spread the hummus over the tortilla.\n2. Layer the turkey, cucumber strips and spinach.\n3. Roll tightly and slice into rounds.' },
  { id: 'rc-l-s03', name: 'Apple peanut butter protein dip', category: 'snack', time: '16:30', yield: 1, prepMin: 3, tags: [...L, 'no-cook'],
    ings: [ing('apple', 1, 'medium'), ing('peanut-butter', 1, 'tbsp'), ing('plant-protein-vanilla', 1, 'scoop'), ing('oat-milk', 3, 'tbsp', 45), ing('cinnamon', 0.25, 'tsp')],
    steps: '1. Stir the protein, peanut butter and oat milk into a smooth, thick dip (add milk a teaspoon at a time).\n2. Dust with cinnamon.\n3. Serve with the sliced apple.' },
  { id: 'rc-l-s04', name: 'High-protein trail mix', category: 'snack', time: '16:30', yield: 1, prepMin: 2, tags: [...L, 'no-cook', 'meal-prep'],
    ings: [ing('almonds', 1, 'oz'), ing('edamame-roasted', 1, 'oz'), ing('choc-chips-df', 1, 'tbsp'), ing('dried-cranberries', 1, 'tbsp')],
    steps: '1. Combine everything.\n2. Portion into a small container or bag to take with you.' },
  { id: 'rc-l-s05', name: 'Avocado egg toast', category: 'snack', time: '16:30', yield: 1, prepMin: 8, tags: L,
    ings: [ing('sourdough', 2, 'slice'), ing('egg', 2, 'large egg'), ing('avocado', 0.25, 'avocado'), ing('deli-turkey', 2, 'oz'), ing('everything-seasoning', 0.5, 'tsp')],
    steps: '1. Toast the bread.\n2. Fry or scramble the eggs until the whites are fully set.\n3. Mash the avocado onto the toast.\n4. Top with turkey, eggs and everything seasoning.' },

  /* ---------- Shakes ---------- */
  { id: 'rc-l-sh01', name: 'Chocolate peanut butter mass shake', category: 'shake', time: '10:30', yield: 1, prepMin: 3, tags: [...L, 'no-cook'],
    ings: [ing('plant-protein-choc', 1, 'scoop'), ing('oat-milk', 1.5, 'cup', 360), ing('peanut-butter', 2, 'tbsp'), ing('banana', 1, 'medium'), ing('oats', 1, '½ cup'), ing('ice', 0.5, 'cup')],
    steps: '1. Blend the oats first until powdery.\n2. Add everything else and blend until smooth, 30–45 seconds.' },
  { id: 'rc-l-sh02', name: 'Strawberry banana shake', category: 'shake', time: '10:30', yield: 1, prepMin: 3, tags: [...L, 'no-cook'],
    ings: [ing('plant-protein-vanilla', 1, 'scoop'), ing('strawberries', 1, 'cup'), ing('banana', 1, 'medium'), ing('oat-milk', 1, 'cup'), ing('honey', 1, 'tbsp'), ing('ice', 0.5, 'cup')],
    steps: '1. Add the oat milk to the blender first.\n2. Add everything else and blend until smooth.' },
  { id: 'rc-l-sh03', name: 'Blueberry muffin shake', category: 'shake', time: '10:30', yield: 1, prepMin: 3, tags: [...L, 'no-cook'],
    ings: [ing('plant-protein-vanilla', 1, 'scoop'), ing('blueberries-frozen', 1, 'cup'), ing('oats', 1, '½ cup'), ing('oat-milk', 1, 'cup'), ing('almond-butter', 1, 'tbsp'), ing('cinnamon', 0.5, 'tsp'), ing('vanilla-extract', 0.5, 'tsp')],
    steps: '1. Blend the oats first until powdery.\n2. Add everything else and blend until creamy.' },
  { id: 'rc-l-sh04', name: 'Tropical mango protein shake', category: 'shake', time: '10:30', yield: 1, prepMin: 3, tags: [...L, 'no-cook'],
    ings: [ing('plant-protein-vanilla', 1, 'scoop'), ing('mango', 1, 'cup'), ing('pineapple', 1, '½ cup'), ing('banana', 1, 'medium'), ing('coconut-water', 1, 'cup'), ing('honey', 1, 'tbsp')],
    steps: '1. Add the coconut water first.\n2. Add everything else and blend until smooth. Serve cold.' },
  { id: 'rc-l-sh05', name: 'Cookies and cream shake', category: 'shake', time: '10:30', yield: 1, prepMin: 3, tags: [...L, 'no-cook'],
    ings: [ing('plant-protein-vanilla', 1, 'scoop'), ing('oat-milk', 1, 'cup'), ing('sandwich-cookies-df', 3, 'cookie'), ing('peanut-butter', 1, 'tbsp'), ing('banana', 0.5, 'medium'), ing('ice', 0.5, 'cup')],
    steps: '1. Blend everything except one cookie until smooth.\n2. Crush the last cookie over the top.' },

  /* ---------- Desserts ---------- */
  { id: 'rc-l-ds01', name: 'Chocolate chip protein cookie dough (single)', category: 'dessert', time: '22:00', yield: 1, prepMin: 5, tags: [...L, 'no-cook', 'meal-prep'],
    ings: [ing('plant-protein-vanilla', 1, 'scoop'), ing('peanut-butter', 2, 'tbsp'), ing('maple-syrup', 1, 'tbsp'), ing('choc-chips-df', 1, 'tbsp'), ing('oat-milk', 2, 'tbsp', 30), ing('vanilla-extract', 0.5, 'tsp')],
    steps: '1. Stir the peanut butter, maple syrup and vanilla together.\n2. Mix in the protein, then the oat milk a little at a time until it’s a thick cookie-dough texture.\n3. Fold in the chocolate chips.\n4. Refrigerate 15 minutes.' },
  { id: 'rc-l-ds05', name: 'Chocolate protein pudding', category: 'dessert', time: '22:00', yield: 1, prepMin: 5, tags: [...L, 'no-cook', 'meal-prep'],
    ings: [ing('plant-protein-choc', 1, 'scoop'), ing('cocoa', 1, 'tbsp'), ing('peanut-butter', 1, 'tbsp'), ing('oat-milk', 0.5, 'cup', 120), ing('maple-syrup', 1, 'tbsp'), ing('chia', 1, 'tbsp'), ing('choc-chips-df', 1, 'tbsp')],
    steps: '1. Whisk everything except the chocolate chips until smooth.\n2. Cover and refrigerate at least 2 hours until thick.\n3. Top with the chocolate chips.' },
];

/** Patrick's own saved meals (added one at a time). */
export const PERSONAL_RECIPES: Def[] = [
  { id: 'rc-cali-chicken', name: 'Cali chicken', category: 'dinner', time: '19:00', yield: 1, prepMin: 20, tags: ['personal', 'meal-prep'],
    ings: [ing('chicken-breast', 6, 'oz'), ing('avocado', 0.5, 'avocado'), ing('monterey-jack', 1, '¼ cup shredded'), ing('tomato', 1, '½ cup diced'), ing('mushrooms', 1, '½ cup'), ing('rice-white', 1, 'cup'), ing('black-beans', 1, '½ cup')],
    steps: '1. Season and grill or pan-cook the chicken until 165°F inside.\n2. Sauté the sliced mushrooms until golden.\n3. Top the chicken with the mushrooms and Monterey Jack; cover 1 minute to melt.\n4. Add sliced avocado and diced tomato.\n5. Serve with the rice and beans.' },
];

/** Recipes from the list that already exist in the app: matched, not duplicated. */
export const LIBRARY_MATCHES: { code: string; name: string; existingId: string }[] = [
  { code: 'DS02', name: 'Chocolate peanut butter lava mug cake', existingId: 'rc-m-lava' },
  { code: 'DS03', name: 'Frozen banana protein ice cream', existingId: 'rc-d-icecream' },
  { code: 'DS04', name: 'Cinnamon roll protein mug cake', existingId: 'rc-m-cinnamon' },
];
