// Core data model. Every record has a stable id and timestamps.
// Local calendar dates are stored as 'YYYY-MM-DD' strings and are never recomputed.

export type ISODate = string; // YYYY-MM-DD local calendar date

export interface Meta { key: string; value: unknown }

export interface Profile {
  id: 'profile';
  name: string;
  age: number;
  heightIn: number;
  startWeight: number;
  goalWeight: number;
  timezone: string;
  units: 'lb';
  wakeTime: string;
  gymTime: string;
  napTime: string;
  workStart: string;
  workEnd: string;
  reviewCycleWeeks: number;
  cycleStart: ISODate;
  theme: 'dark' | 'light';
  // Weekly review thresholds (editable app defaults)
  reviewMinWeighIns: number;
  reviewMinFoodLogs: number;
  restCompoundSec: number;
  restIsolationSec: number;
  shareSymptoms: boolean;
  /** What a blank RIR box counts as when a set is logged. Undefined = 0; null = leave blank. */
  blankRir?: number | null;
  lastBackupAt: number | null;
  reminders: { backup: boolean; measure: boolean; prep: boolean; review: boolean };
  sex?: 'male' | 'female' | null;
  mealTemplate?: MealTemplate | null;
  /** Recipes added to the grocery list by hand (combined with the plan when the list is built). */
  groceryExtras?: { recipeId: string; servings: number }[];
  /** Date range the grocery list was last built for. */
  groceryRange?: { from: string; to: string } | null;
  /** Recipe library view: remembered category, sort and filters. */
  recipePrefs?: RecipePrefs;
  /** Low appetite: "What should I eat?" leans toward shakes and calorie-dense picks. */
  lowAppetite?: boolean;
  goalType?: 'gain' | 'lose' | 'maintain';
  updatedAt: number;
}

export interface Goal {
  id: string;
  effectiveDate: ISODate;
  kcal: number;
  protein: number;
  carbs: number;
  fat: number;
  weeklyGainMin: number;
  weeklyGainMax: number;
  note: string;
  createdAt: number;
}

export type LoadType = 'barbell' | 'dumbbell' | 'machine' | 'cable' | 'plates' | 'bodyweight' | 'ezbar';

export interface HowTo { setup: string; cue1: string; cue2: string; mistake: string; link: string }

export interface Exercise {
  id: string;
  name: string;
  kind: 'compound' | 'isolation';
  loadType: LoadType;
  increment: number;
  unilateral: boolean;
  machineName: string;
  grip: string;
  seat: string;
  howTo: HowTo;
  approvedNext: { weight: number; reps: number | null; approvedAt: number } | null;
  /** Machine loaded with plates (e.g. Hammer Strength): weight is the total on both sides, shown per side. */
  plateLoaded?: boolean;
  archived: boolean;
  createdAt: number;
  updatedAt: number;
}

export interface PlanItem {
  exerciseId: string;
  sets: number;
  repMin: number;
  repMax: number;
  refNote: string; // first-session reference, never logged
  refWeight: number | null;
}

export type DayType = 'lift' | 'run' | 'rest';

export interface DayPlan { title: string; type: DayType; items: PlanItem[] }

export interface ProgramVersion {
  id: string;
  effectiveFrom: ISODate;
  days: Record<string, DayPlan>; // '0'..'6' (0 = Sunday)
  note: string;
  createdAt: number;
}

export interface ScheduleOverride {
  id: ISODate; // the date being overridden
  weekday: number | null; // template weekday to use; null = rest / moved away
  note: string;
  createdAt: number;
}

export interface SessionExercise {
  id: string;
  exerciseId: string;
  sets: number;
  repMin: number;
  repMax: number;
  refNote: string;
  refWeight: number | null;
  skipped: boolean;
  done: boolean;
  formClean: boolean | null;
  progressionDecision: 'approved' | 'declined' | null;
  warmups: number;
  extraSets: number;
  equipment: string; // machine/grip/seat snapshot at session start
}

export interface Draft { weight: string; reps: string; rir: string }

export interface Session {
  id: string;
  date: ISODate;
  weekday: number;
  title: string;
  type: DayType;
  programVersionId: string | null;
  status: 'active' | 'finished' | 'skipped';
  startedAt: number;
  finishedAt: number | null;
  exercises: SessionExercise[];
  drafts: Record<string, Draft>;
  restEndsAt: number | null;
  restTotal: number;
  run: { minutes: number | null; distance: number | null; effort: number | null; kind: 'run' | 'walk' | 'rest' } | null;
  notes: string;
  updatedAt: number;
}

export interface SetLog {
  id: string;
  sessionId: string;
  sessionExerciseId: string;
  exerciseId: string;
  date: ISODate;
  index: number;
  side: 'both' | 'L' | 'R';
  weight: number;
  reps: number;
  rir: number | null;
  warmup: boolean;
  completedAt: number;
  updatedAt: number;
}

export interface Symptom {
  id: string;
  date: ISODate;
  sessionId: string | null;
  exerciseId: string | null;
  kind: 'pain' | 'tingling' | 'numbness';
  location: string;
  notes: string;
  createdAt: number;
}

/** prep 'dry' = goes in a pre-made dry-mix container; 'wet' = added right before cooking. */
export interface Ingredient { name: string; qty: number | null; unit: string; foodId?: string; grams?: number; prep?: 'dry' | 'wet' }

export type RecipeCategory = 'breakfast' | 'lunch' | 'dinner' | 'snack' | 'shake' | 'dessert';

export interface Recipe {
  id: string;
  name: string;
  category?: RecipeCategory;
  /** Sub-type within a category, e.g. 'mug-cake' within desserts. */
  tags?: string[];
  favorite: boolean;
  /** When it was archived (unknown for older archives). */
  archivedAt?: number | null;
  time: string;
  currentVersionId: string;
  archived: boolean;
  order: number;
  createdAt: number;
}

export interface RecipeVersion {
  id: string;
  recipeId: string;
  version: number;
  name: string;
  ingredients: Ingredient[];
  batchYield: number; // servings per batch
  portionGrams: number | null;
  instructions?: string;
  prepMin?: number;
  /** Nutrition calculated from typical ingredient values (shown as an estimate). */
  estimated?: boolean;
  kcal: number | null; // per serving
  protein: number | null;
  carbs: number | null;
  fat: number | null;
  createdAt: number;
}

export interface Food {
  id: string;
  name: string;
  basis: 'serving' | '100g';
  servingLabel: string;
  state: 'cooked' | 'raw' | 'n/a';
  kcal: number | null;
  protein: number | null;
  carbs: number | null;
  fat: number | null;
  /** Household units (label + grams) for foods entered per 100 g. */
  units?: { label: string; grams: number }[];
  archived: boolean;
  createdAt: number;
}

export interface MealEntry {
  id: string;
  date: ISODate;
  time: string;
  name: string;
  source: 'recipe' | 'food' | 'manual';
  recipeId: string | null;
  recipeVersionId: string | null;
  foodId: string | null;
  amount: number; // servings, or grams when food basis is 100g
  kcal: number | null; // snapshot totals for this entry
  protein: number | null;
  carbs: number | null;
  fat: number | null;
  createdAt: number;
  updatedAt: number;
}

export interface CheckIn {
  id: ISODate;
  weight: number | null;
  sleepHours: number | null; // night ending on this (wake) date
  bedTime?: string | null; // 'HH:MM' went to bed (previous evening)
  wakeTime?: string | null; // 'HH:MM' woke up on this date
  sleepQuality?: number | null; // 1-10
  statsDone?: boolean; // daily stats checked off (locked until Edit)
  waterOz?: number | null;
  steps?: number | null;
  mood?: number | null; // 1-10
  stress?: number | null; // 1-10
  soreness?: number | null; // 1-10
  napMin: number | null;
  energy: number | null;
  appetite: number | null;
  discomfort: string;
  notes: string;
  supplements: Record<string, boolean>;
  foodComplete: boolean;
  updatedAt: number;
}

export interface Supplement {
  id: string;
  name: string;
  dose: string;
  unit: string;
  time: string;
  caffeine: string;
  notes: string;
  archived: boolean;
  order: number;
  createdAt: number;
}

export interface Measurement {
  id: string;
  date: ISODate;
  chest: number | null;
  waist: number | null;
  armL: number | null;
  armR: number | null;
  notes: string;
  createdAt: number;
}

export interface Photo { id: string; date: ISODate; pose: 'front' | 'side' | 'back'; dataUrl: string; createdAt: number }

export interface ShoppingItem {
  id: string;
  text: string;
  manual: boolean;
  checked: boolean; // purchased
  owned?: boolean; // already have it
  aisle?: string;
  createdAt: number;
}

export type RecipeSort = 'favorites' | 'frequent' | 'recent-eaten' | 'recent-added' | 'protein' | 'kcal-high' | 'kcal-low' | 'fastest' | 'az';
export type RecipeFilter = 'quick5' | 'quick15' | 'highProtein' | 'highCal' | 'mealPrep' | 'noCook' | 'dairyFree';
export interface RecipePrefs { cat: string; sort: RecipeSort; filters: RecipeFilter[]; kcal?: [number | null, number | null]; protein?: [number | null, number | null]; mugOnly?: boolean }

export interface MealSlot { slot: string; time: string; recipeId: string; servings: number }
/** Weekly meal template. recipeId 'rotation:dessert' means this week's dessert from the six-week rotation. */
export interface MealTemplate { start: ISODate; days: Record<string, MealSlot[]>; dessertRotation: string[] }

export interface PlannedMeal {
  id: string;
  date: ISODate;
  slot: string;
  time: string;
  recipeId: string;
  servings: number;
  mealId: string | null; // the logged entry once completed
  invUsed?: { id: string; n: number }[]; // prepped portions taken when completed (restored if un-completed)
  locked?: boolean; // kept when the day is rebuilt
  createdAt: number;
}

export interface InventoryItem {
  id: string;
  recipeId: string;
  name: string;
  portions: number; // remaining
  total: number;
  preparedDate: ISODate;
  storage: 'fridge' | 'freezer' | 'pantry'; // pantry = dry-mix containers
  createdAt: number;
  updatedAt: number;
}

export interface ReviewDecision {
  id: string;
  weekEnding: ISODate;
  action: 'accepted' | 'edited' | 'dismissed';
  detail: string;
  createdAt: number;
}

export const STORES = [
  'meta', 'profile', 'goals', 'exercises', 'programs', 'overrides', 'sessions', 'sets', 'symptoms',
  'recipes', 'recipeVersions', 'foods', 'meals', 'checkins', 'supplements', 'measurements', 'photos',
  'shopping', 'decisions', 'plan', 'inventory',
] as const;
export type StoreName = typeof STORES[number];

export interface AppData {
  meta: Meta[];
  profile: Profile[];
  goals: Goal[];
  exercises: Exercise[];
  programs: ProgramVersion[];
  overrides: ScheduleOverride[];
  sessions: Session[];
  sets: SetLog[];
  symptoms: Symptom[];
  recipes: Recipe[];
  recipeVersions: RecipeVersion[];
  foods: Food[];
  meals: MealEntry[];
  checkins: CheckIn[];
  supplements: Supplement[];
  measurements: Measurement[];
  photos: Photo[];
  shopping: ShoppingItem[];
  decisions: ReviewDecision[];
  plan: PlannedMeal[];
  inventory: InventoryItem[];
}

export const emptyData = (): AppData => ({
  meta: [], profile: [], goals: [], exercises: [], programs: [], overrides: [], sessions: [], sets: [],
  symptoms: [], recipes: [], recipeVersions: [], foods: [], meals: [], checkins: [], supplements: [],
  measurements: [], photos: [], shopping: [], decisions: [], plan: [], inventory: [],
});

export const keyOf = (store: StoreName): string => (store === 'meta' ? 'key' : 'id');
