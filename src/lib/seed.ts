import type {
  AppData, DayPlan, Exercise, Goal, HowTo, LoadType, PlanItem, Profile, ProgramVersion, Recipe, RecipeVersion, Supplement,
} from './types';
import { PROFILE_SEED } from './profile-seed';
import { planRecipeRecords, mugRecipeRecords } from './recipes2';

// Seed values are trial settings, all editable in Plan. Nothing here is a logged result.
// No workouts, food logs, weigh-ins, PRs or streaks are ever seeded.

const h = (setup: string, cue1: string, cue2: string, mistake: string): HowTo => ({ setup, cue1, cue2, mistake, link: '' });

type ExSeed = [id: string, name: string, kind: 'compound' | 'isolation', load: LoadType, inc: number, uni: boolean, how: HowTo];

const EX: ExSeed[] = [
  ['db-ohp', 'Dumbbell shoulder press', 'compound', 'dumbbell', 5, false, h('Seated, back supported, dumbbells at shoulder height.', 'Press up and slightly in without arching.', 'Lower under control to ear level.', 'Leaning back to turn it into an incline press.')],
  ['bench', 'Barbell bench press', 'compound', 'barbell', 5, false, h('Eyes under the bar, shoulder blades pulled back and down, slight arch.', 'Feet planted, controlled descent to the lower chest.', 'Wrists stacked over forearms, press up and slightly back.', 'Bouncing the bar off the chest or flaring elbows to 90°.')],
  ['incline-db', 'Incline dumbbell press', 'compound', 'dumbbell', 5, false, h('Bench at 30–45°. Kick dumbbells up from the thighs.', 'Lower under control to upper-chest level.', 'Press up and slightly in; keep shoulder blades set.', 'Bench too steep, turning it into a shoulder press.')],
  ['preacher', 'Dumbbell preacher curl', 'isolation', 'dumbbell', 2.5, false, h('Armpit snug on the pad top, upper arm flat on the pad.', 'Curl without lifting the elbow.', 'Lower slowly to nearly straight.', 'Dropping fast into the bottom with a locked elbow.')],
  ['cable-fly', 'Cable chest fly', 'isolation', 'cable', 2.5, false, h('Pulleys about chest height, staggered stance, slight elbow bend.', 'Hug in a wide arc, squeeze at midline.', 'Open until a stretch in the chest, not the shoulder.', 'Bending elbows into a press.')],
  ['bayesian', 'Bayesian cable curl', 'isolation', 'cable', 2.5, true, h('Face away from a low pulley; arm trails behind the torso.', 'Curl keeping the elbow slightly behind the body.', 'Control the stretch at the bottom.', 'Letting the elbow drift forward.')],
  ['lateral', 'Dumbbell lateral raise', 'isolation', 'dumbbell', 2.5, false, h('Stand tall, slight forward lean, soft elbows.', 'Raise out to the sides to shoulder height.', 'Lead with elbows; lower under control.', 'Swinging with the torso or shrugging.')],
  ['ab-wheel', 'Ab-wheel rollout', 'isolation', 'bodyweight', 0, false, h('Kneel on a pad, wheel under shoulders.', 'Brace abs and tuck the pelvis before rolling.', 'Roll out only as far as the lower back stays neutral.', 'Sagging the lower back at full extension.')],
  ['ng-pulldown', 'Neutral-grip lat pulldown', 'compound', 'machine', 5, false, h('Thighs locked under the pad, neutral handle.', 'Pull elbows down toward the ribs.', 'Chest up; control the return to full stretch.', 'Leaning far back and yanking with momentum.')],
  ['cs-row', 'Chest-supported row', 'compound', 'machine', 5, false, h('Chest on the pad, feet set, arms long.', 'Drive elbows back, squeeze shoulder blades.', 'Reach forward fully between reps.', 'Lifting the chest off the pad to cheat.')],
  ['cable-row', 'Seated cable row', 'compound', 'cable', 5, false, h('Knees slightly bent, torso upright.', 'Row the handle to the lower ribs.', 'Let shoulder blades move forward on the return.', 'Rocking the torso back and forth.')],
  ['rope-pd', 'Rope triceps pressdown', 'isolation', 'cable', 2.5, false, h('High pulley, elbows pinned at the sides.', 'Press down and spread the rope at the bottom.', 'Return until forearms are just above parallel.', 'Elbows drifting forward to use the shoulders.')],
  ['oh-cable-ext', 'Overhead cable triceps extension', 'isolation', 'cable', 2.5, false, h('Face away from the pulley, rope behind the head.', 'Keep elbows pointing forward.', 'Extend fully, control the deep stretch.', 'Elbows flaring wide.')],
  ['face-pull', 'Face pull', 'isolation', 'cable', 2.5, false, h('Pulley at upper-chest to face height, rope.', 'Pull toward the forehead, elbows high.', 'Rotate hands back at the end.', 'Pulling low with the lats.')],
  ['squat', 'Barbell squat', 'compound', 'barbell', 5, false, h('Bar on the upper back, feet shoulder width.', 'Brace, sit down between the hips.', 'Knees track over toes; drive up through mid-foot.', 'Heels lifting or chest collapsing.')],
  ['rdl', 'Romanian deadlift', 'compound', 'barbell', 5, false, h('Stand tall, bar at the thighs, soft knees.', 'Push hips back, bar slides down the legs.', 'Stop at a hamstring stretch, flat back; stand up.', 'Rounding the lower back to reach lower.')],
  ['leg-press', 'Leg press', 'compound', 'plates', 10, false, h('Back flat on the pad, feet mid-platform.', 'Lower until hips start to tuck, no further.', 'Press through the whole foot without locking knees hard.', 'Letting the lower back peel off the pad.')],
  ['leg-curl', 'Seated leg curl', 'isolation', 'machine', 5, false, h('Knee joint lined up with the machine pivot.', 'Curl down fully.', 'Control the return to a full stretch.', 'Lifting hips off the seat.')],
  ['calf', 'Calf raise', 'isolation', 'plates', 10, false, h('Balls of feet on the edge, knees soft.', 'Pause in the deep stretch.', 'Rise high onto the big toe.', 'Bouncing through short reps.')],
  ['knee-raise', 'Hanging knee raise', 'isolation', 'bodyweight', 0, false, h('Hang from the bar, shoulders engaged.', 'Curl the pelvis up as knees rise.', 'Lower slowly without swinging.', 'Swinging the legs with momentum.')],
  ['incline-bb', 'Incline barbell bench', 'compound', 'barbell', 5, false, h('Bench at 30°, eyes under the bar.', 'Lower to the upper chest with control.', 'Wrists stacked, press up and back.', 'Bench too steep or bouncing.')],
  ['machine-press', 'Machine chest press', 'compound', 'machine', 5, false, h('Seat so handles align with mid-chest.', 'Press out without shrugging.', 'Return slowly to a full stretch.', 'Shortening the range at the bottom.')],
  ['pulldown', 'Lat pulldown', 'compound', 'machine', 5, false, h('Grip just outside shoulder width, thighs locked.', 'Pull elbows down toward the ribs.', 'Control back to full stretch.', 'Pulling behind the neck or heavy leaning.')],
  ['rev-pec', 'Reverse pec deck', 'isolation', 'machine', 5, false, h('Chest on the pad, handles at shoulder height.', 'Sweep arms back in a wide arc.', 'Keep a slight elbow bend; control the return.', 'Shrugging or bending elbows to row.')],
  ['ez-curl', 'EZ-bar curl', 'isolation', 'ezbar', 5, false, h('Stand tall, grip the angled part of the bar.', 'Curl without swinging the torso.', 'Lower to full extension under control.', 'Leaning back to swing the weight.')],
  ['incline-curl', 'Incline dumbbell curl', 'isolation', 'dumbbell', 2.5, false, h('Bench at 45–60°, arms hanging straight down.', 'Curl keeping the upper arm still.', 'Lower slowly into the stretch.', 'Shoulders rolling forward.')],
  ['sa-cable-ext', 'Single-arm cable triceps extension', 'isolation', 'cable', 2.5, true, h('High pulley, single handle, elbow at the side.', 'Extend fully and squeeze.', 'Control the return.', 'Elbow drifting forward.')],
  ['hammer', 'Dumbbell hammer curl', 'isolation', 'dumbbell', 2.5, false, h('Neutral grip, palms facing each other.', 'Curl keeping wrists neutral.', 'Lower under control.', 'Swinging with the hips.')],
  ['leg-ext', 'Leg extension', 'isolation', 'machine', 5, false, h('Knee lined up with the pivot, pad on the lower shin.', 'Extend fully and pause.', 'Lower slowly.', 'Kicking up fast and dropping.')],
  ['decline-situp', 'Weighted decline sit-up', 'isolation', 'bodyweight', 5, false, h('Feet hooked on a decline bench, plate held on the chest.', 'Sit all the way up with control, ribs toward hips.', 'Lower slowly until the shoulder blades touch.', 'Yanking the neck or bouncing off the bench.')],
  ['russian-twist', 'Russian twist', 'isolation', 'bodyweight', 5, false, h('Sit with knees bent, lean back to about 45°, plate or dumbbell at the chest.', 'Rotate through the ribs, touching the weight beside each hip.', 'Count each side as one rep.', 'Swinging only the arms while the torso stays still.')],
  ['decline-crunch', 'Weighted decline crunch', 'isolation', 'plates', 2.5, false, h('Feet hooked on a decline bench, plate on the chest.', 'Curl the spine up, ribs toward hips.', 'Lower one vertebra at a time.', 'Yanking the neck forward.')],
];

export function seedExercises(now: number): Exercise[] {
  return EX.map(([id, name, kind, loadType, increment, unilateral, howTo]) => ({
    id: `ex-${id}`, name, kind, loadType, increment, unilateral, machineName: '', grip: '', seat: '', howTo,
    approvedNext: null, archived: false, createdAt: now, updatedAt: now,
  }));
}

export const pi = (exerciseId: string, sets: number, repMin: number, repMax: number, refNote: string, refWeight: number | null): PlanItem =>
  ({ exerciseId, sets, repMin, repMax, refNote, refWeight });

/** Monday abs (Dec 21): weighted decline sit-ups + Russian twists instead of the ab wheel. */
export const MONDAY_ABS = [pi('decline-situp', 3, 10, 15, '25 lb plate', 25), pi('russian-twist', 3, 16, 24, 'Total touches · 10–25 lb', 10)];

/** Thursday — Legs + arms + abs (Dec 2026 update). */
export const THURSDAY_V2: DayPlan = { title: 'Legs, arms & abs', type: 'lift', items: [
  pi('squat', 3, 6, 10, '60–100', 60), pi('rdl', 3, 8, 10, '70–110', 70), pi('leg-press', 3, 10, 12, '≈120 added', 120),
  pi('calf', 4, 15, 20, 'On the leg press · 120–230 added', 120), pi('leg-curl', 3, 10, 15, 'Seated or lying · 50–90', 50),
  pi('incline-curl', 2, 10, 15, 'Pick a weight you can control', null), pi('oh-cable-ext', 2, 10, 15, 'Pick a weight you can control', null),
  pi('knee-raise', 3, 10, 15, 'Body weight', null)] };

/** THURSDAY_V2 with stored exercise ids (ex-…), for use on a device's program and sessions. */
export const THURSDAY_V2_STORED: DayPlan = { ...THURSDAY_V2, items: THURSDAY_V2.items.map((i) => ({ ...i, exerciseId: `ex-${i.exerciseId}` })) };

export const SEED_DAYS: Record<string, DayPlan> = {
  '1': { title: 'Chest, biceps & abs', type: 'lift', items: [
    pi('bench', 3, 6, 8, '125–135', 125), pi('incline-db', 3, 8, 12, '35–45 each', 35), pi('preacher', 3, 8, 12, '15–25 each', 15),
    pi('cable-fly', 2, 12, 15, '10–20 per side', 10), pi('bayesian', 2, 10, 15, '10–20', 10), pi('lateral', 3, 12, 20, '10–15 each', 10),
    pi('ab-wheel', 3, 8, 12, 'Body weight', null)] },
  '2': { title: 'Back & triceps', type: 'lift', items: [
    pi('ng-pulldown', 3, 8, 12, '80–110', 80), pi('cs-row', 3, 8, 12, '50–90', 50), pi('cable-row', 2, 10, 12, '65–90', 65),
    pi('rope-pd', 3, 10, 15, '25–45', 25), pi('oh-cable-ext', 2, 10, 15, '20–35', 20), pi('face-pull', 3, 12, 20, '20–35', 20)] },
  '3': { title: 'Recovery run & mobility', type: 'run', items: [] },
  '4': THURSDAY_V2,
  '5': { title: 'Chest, back & shoulders', type: 'lift', items: [
    pi('incline-bb', 3, 6, 10, '85–105', 85), pi('machine-press', 3, 8, 12, '70–105', 70), pi('pulldown', 3, 8, 12, '80–110', 80),
    pi('cs-row', 3, 8, 12, '50–90', 50), pi('lateral', 3, 12, 20, '10–15 each', 10), pi('rev-pec', 2, 12, 15, '30–60', 30)] },
  '6': { title: 'Arms, legs & abs', type: 'lift', items: [
    pi('ez-curl', 3, 8, 12, '30–45 total', 30), pi('rope-pd', 3, 10, 15, '25–45', 25), pi('incline-curl', 2, 10, 15, '15–20 each', 15),
    pi('sa-cable-ext', 2, 10, 15, '10–20 per arm', 10), pi('hammer', 2, 8, 12, '20–25 each', 20), pi('leg-ext', 3, 12, 15, '50–80', 50),
    pi('decline-crunch', 3, 10, 15, '10–25 added', 10)] },
  '0': { title: 'Rest & weekly review', type: 'rest', items: [] },
};

type RecipeSeed = [id: string, name: string, time: string, kcal: number, ings: [string, number | null, string][]];
const RECIPES: RecipeSeed[] = [
  ['bagel', 'Pre-gym bagel', '08:15', 334, [['Plain bagel', 1, ''], ['Honey', 1, 'tbsp']]],
  ['shake', 'Oat shake', '10:30', 745, [['Oat drink', 12, 'fl oz'], ['Plant protein', 1, 'scoop'], ['Peanut butter', 2, 'tbsp'], ['Banana', 1, ''], ['Dry oats', 0.5, 'cup']]],
  ['chicken-bowl', 'Chicken bowl', '13:30', 715, [['Cooked chicken breast', 5, 'oz'], ['Cooked rice', 1.5, 'cup'], ['Olive oil', 1, 'tbsp'], ['Vegetables', null, '']]],
  ['travel-snack', 'Travel snack', '16:30', 375, [['Trail mix', 2, 'oz'], ['Apple', 1, '']]],
  ['beef-bowl', 'Beef bowl', '19:00', 730, [['Cooked lean ground beef', 5, 'oz'], ['Cooked rice', 1.5, 'cup'], ['Avocado', 0.5, '']]],
];

// Everyday foods (added Dec 2026). Values are per serving, from typical labels; all editable.
// [kcal, protein, carbs, fat]; null = unknown (shows as partial until filled in).
type Macros = [number | null, number | null, number | null, number | null];
type FoodSeed = [id: string, name: string, time: string, m: Macros, ings: [string, number | null, string][]];
export const MAIN_FOODS: FoodSeed[] = [
  ['egg-potato-taco', 'Egg & potato taco (3 eggs)', '08:15', [460, 24, 40, 22],
    [['Large eggs', 3, ''], ['Diced potato', 0.5, 'cup'], ['Flour tortilla', 1, ''], ['Butter or oil', 1, 'tsp']]],
  ['turkey-sandwich', "Turkey sandwich (Dave's)", '13:00', [420, 32, 49, 12],
    [["Dave's Killer Bread", 2, 'slices'], ['Deli turkey', 3, 'oz'], ['Cheese', 1, 'slice'], ['Lettuce', null, ''], ['Tomato', null, '']]],
  ['goldfish', 'Goldfish (1 oz)', '13:00', [140, 3, 20, 5], [['Goldfish crackers', 1, 'oz']]],
  ['protein-water', 'Protein water (20 g)', '10:30', [90, 20, 2, 0], [['Protein water', 1, 'bottle']]],
  ['healthy-cookie', 'Healthy cookie', '15:00', [null, null, null, null], [['Healthy cookie', 1, '']]],
  ['twix', 'Twix (2 bars)', '15:00', [250, 2, 33, 12], [['Twix', 1, 'pack']]],
];

// Usual fast-food orders (published restaurant nutrition; drinks and dipping sauces not included).
export const FAST_FOODS: FoodSeed[] = [
  ['double-cheeseburger', 'Double cheeseburger', '19:00', [450, 25, 34, 24], [['McDonald\'s double cheeseburger', 1, '']]],
  ['canes-box-combo', "Cane's Box Combo", '19:00', [1250, 61, 97, 68],
    [['Chicken fingers', 4, ''], ['Crinkle-cut fries', 1, 'order'], ["Cane's sauce", 1, ''], ['Texas toast', 1, 'slice'], ['Coleslaw', 1, 'cup']]],
  ['cfa-nuggets-12', 'Chick-fil-A nuggets (12 ct)', '19:00', [380, 40, 16, 17], [['Chick-fil-A nuggets', 12, 'pieces']]],
];

// Plain meal-prep staple (USDA values: cooked chicken breast ~165 kcal/100 g, cooked white rice ~205 kcal/cup).
export const STAPLES: FoodSeed[] = [
  ['chicken-rice', 'Chicken breast & rice', '13:00', [485, 57, 45, 7],
    [['Cooked chicken breast', 6, 'oz'], ['Cooked white rice', 1, 'cup']]],
];

// Packaged snacks (label values).
export const SNACKS: FoodSeed[] = [
  ['solely-fruit-jerky', 'Solely organic fruit jerky', '16:30', [80, 1, 17, 0], [['Solely organic fruit jerky', 1, 'strip (23 g)']]],
];

// Milk (label: 130 kcal per cup; protein/carbs/fat are typical 2% values).
export const MILK: FoodSeed[] = [
  ['milk-2-1cup', '2% milk (1 cup)', '10:30', [130, 8, 12, 5], [['2% milk', 1, 'cup']]],
  ['milk-2-2cup', '2% milk (2 cups)', '10:30', [260, 16, 24, 10], [['2% milk', 2, 'cups']]],
];

// Nestlé Toll House chocolate chip cookie dough tub (label: 2 Tbsp / 28 g = 1 cookie = 120 kcal, 6 g fat, 17 g carbs; ~1 g protein).
export const COOKIES: FoodSeed[] = [
  ['toll-house-cookies-4', 'Toll House cookies (4)', '21:30', [480, 4, 68, 24], [['Toll House cookie dough (tub)', 8, 'Tbsp (112 g)']]],
  ['toll-house-cookie-1', 'Toll House cookie (1)', '21:30', [120, 1, 17, 6], [['Toll House cookie dough (tub)', 2, 'Tbsp (28 g)']]],
];

// Häagen-Dazs pint (label: 2/3 cup 132 g = 340 kcal; container 910 kcal).
export const HAAGEN: FoodSeed[] = [
  ['haagen-dazs-serving', 'Häagen-Dazs ice cream (⅔ cup)', '22:00', [340, 6, 36, 20], [['Häagen-Dazs ice cream', 1, 'serving (⅔ cup, 132 g)']]],
  ['haagen-dazs-pint', 'Häagen-Dazs ice cream (whole pint)', '22:00', [910, 15, 93, 53], [['Häagen-Dazs ice cream', 1, 'pint (14 fl oz)']]],
];

/** One-time food batches; each key marks a batch as added on a device. */
export const FOOD_BATCHES: [key: string, list: FoodSeed[], orderBase: number][] = [
  ['seedFoods2', MAIN_FOODS, -100],
  ['seedFoods3', FAST_FOODS, -50],
  ['seedFoods4', STAPLES, -110],
  ['seedFoods5', SNACKS, -40],
  ['seedFoods6', MILK, -45],
  ['seedFoods7', HAAGEN, -35],
  ['seedFoods7', COOKIES, -35],
];

export function mainFoodRecords(now: number, list: FoodSeed[] = MAIN_FOODS, orderBase = -100): { recipes: Recipe[]; recipeVersions: RecipeVersion[] } {
  const recipes: Recipe[] = []; const recipeVersions: RecipeVersion[] = [];
  list.forEach(([id, name, time, [kcal, protein, carbs, fat], ings], i) => {
    recipes.push({ id: `rc-${id}`, name, favorite: true, time, currentVersionId: `rv-${id}-1`, archived: false, order: orderBase + i, createdAt: now });
    recipeVersions.push({ id: `rv-${id}-1`, recipeId: `rc-${id}`, version: 1, name,
      ingredients: ings.map(([n, q, u]) => ({ name: n, qty: q, unit: u })), batchYield: 1, portionGrams: null,
      kcal, protein, carbs, fat, createdAt: now });
  });
  return { recipes, recipeVersions };
}

const SUPPS = ['Creatine', 'EAA+', 'Pre-workout', 'Post-workout', 'Fiber'];


export function seedData(today: string, now: number): Partial<AppData> {
  const profile: Profile = {
    id: 'profile', ...PROFILE_SEED, timezone: 'America/Chicago',
    units: 'lb', wakeTime: '08:00', gymTime: '09:00', napTime: '14:30', workStart: '20:00', workEnd: '01:00',
    reviewCycleWeeks: 12, cycleStart: today, theme: 'dark', reviewMinWeighIns: 4, reviewMinFoodLogs: 5,
    restCompoundSec: 150, restIsolationSec: 90, shareSymptoms: false, lastBackupAt: null,
    reminders: { backup: true, measure: true, prep: true, review: true }, updatedAt: now,
  };
  const goal: Goal = { id: 'goal-seed', effectiveDate: '2000-01-01', kcal: 2900, protein: 150, carbs: 395, fat: 80,
    weeklyGainMin: 0.4, weeklyGainMax: 0.75, note: 'Starting trial targets', createdAt: now };
  const exercises: Exercise[] = seedExercises(now);
  const days: Record<string, DayPlan> = {};
  for (const [k, v] of Object.entries(SEED_DAYS)) days[k] = { ...v, items: v.items.map((i) => ({ ...i, exerciseId: `ex-${i.exerciseId}` })) };
  const program: ProgramVersion = { id: 'prog-seed', effectiveFrom: '2000-01-01', days, note: 'Starting program', createdAt: now };
  const recipes: Recipe[] = []; const recipeVersions: RecipeVersion[] = [];
  RECIPES.forEach(([id, name, time, kcal, ings], i) => {
    recipes.push({ id: `rc-${id}`, name, favorite: false, time, currentVersionId: `rv-${id}-1`, archived: true, order: i, createdAt: now });
    recipeVersions.push({ id: `rv-${id}-1`, recipeId: `rc-${id}`, version: 1, name,
      ingredients: ings.map(([n, q, u]) => ({ name: n, qty: q, unit: u })), batchYield: 1, portionGrams: null,
      kcal, protein: null, carbs: null, fat: null, createdAt: now });
  });
  // Example meals ship hidden on new installs (restorable in Eat → Recipes → Archived); setup picks generic foods instead.
  for (const [, list, base] of FOOD_BATCHES) {
    const add = mainFoodRecords(now, list, base);
    recipes.push(...add.recipes.map((r) => ({ ...r, favorite: false, archived: true }))); recipeVersions.push(...add.recipeVersions);
  }
  const pack = planRecipeRecords(now, false);
  recipes.push(...pack.recipes); recipeVersions.push(...pack.recipeVersions);
  const mugs = mugRecipeRecords(now, true); // generic, so visible to everyone
  recipes.push(...mugs.recipes); recipeVersions.push(...mugs.recipeVersions);
  const supplements: Supplement[] = SUPPS.map((name, i) => ({ id: `sp-${i + 1}`, name, dose: '', unit: '', time: '', caffeine: '', notes: '', archived: false, order: i, createdAt: now }));
  return { profile: [profile], goals: [goal], exercises, programs: [program], recipes, recipeVersions, supplements };
}
