import { createContext, useContext, useEffect, useMemo, useRef, useState, useCallback } from 'react';
import { loadAll, write, replaceAll, requestPersistence, SCHEMA_VERSION } from './lib/db';
import { getSession, syncNow, queueRestore, resumeTracking, type Session } from './lib/sync';
import { seedData, mainFoodRecords, FOOD_BATCHES, seedExercises, THURSDAY_V2_STORED, HAAGEN, MONDAY_ABS } from './lib/seed';
import { planPackAdditions, planPackActivate, mugPackAdditions, CATEGORY_BY_ID } from './lib/plan';
import { LAVA_V2, nutritionFromIngredients } from './lib/recipes2';
import { libraryPackAdditions, refreshSeedEstimates, categorizeOps, guessCategory, personalAdditions } from './lib/library';
import type { Recipe } from './lib/types';
import { keyOf, type AppData, type StoreName, type Profile, type Goal, type ISODate } from './lib/types';
import { localDate, lateNightChoice } from './lib/dates';
import { goalOn, programOn, upgradeSession } from './lib/calc';

export type Op = { store: StoreName; put?: unknown; del?: string };

export interface Toast { id: number; text: string; undo?: () => void; error?: boolean }

export interface Ctx {
  data: AppData;
  /** Always-current data (for use in timers/async callbacks). */
  latest: () => AppData;
  profile: Profile;
  today: ISODate;
  now: number;
  activeDate: ISODate;
  setActiveDate: (d: ISODate) => void;
  lateNight: { today: ISODate; yesterday: ISODate } | null;
  goal: Goal | null;
  commit: (ops: Op[], opts?: { toast?: string; undo?: boolean }) => Promise<boolean>;
  restore: (d: AppData) => Promise<boolean>;
  toast: (t: Omit<Toast, 'id'>) => void;
  saveError: string | null;
  clearSaveError: () => void;
  tab: string;
  setTab: (t: string) => void;
  modal: ModalState | null;
  openModal: (m: ModalState) => void;
  closeModal: () => void;
  sync: SyncState;
  runSync: () => Promise<void>;
  setSession: (s: Session | null) => void;
}

export interface SyncState { session: Session | null; status: 'off' | 'idle' | 'syncing' | 'error' | 'offline'; lastSync: number | null; error: string | null }

export interface ModalState { title: string; body: () => unknown; wide?: boolean; full?: boolean }

export const AppCtx = createContext<Ctx>(null as unknown as Ctx);
export const useApp = () => useContext(AppCtx);

export const uid = (p = '') => `${p}${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;

function apply(data: AppData, ops: Op[]): AppData {
  const next = { ...data } as unknown as Record<string, Record<string, unknown>[]>;
  for (const o of ops) {
    const k = keyOf(o.store);
    let arr = next[o.store];
    if (o.del !== undefined) arr = arr.filter((r) => r[k] !== o.del);
    if (o.put !== undefined) {
      const rec = o.put as Record<string, unknown>;
      const i = arr.findIndex((r) => r[k] === rec[k]);
      arr = i >= 0 ? arr.map((r, j) => (j === i ? rec : r)) : [...arr, rec];
    }
    next[o.store] = arr;
  }
  return next as unknown as AppData;
}

function inverse(data: AppData, ops: Op[]): Op[] {
  const inv: Op[] = [];
  for (const o of [...ops].reverse()) {
    const k = keyOf(o.store);
    const key = o.del ?? ((o.put as Record<string, unknown>)?.[k] as string);
    const prev = (data as unknown as Record<string, Record<string, unknown>[]>)[o.store].find((r) => r[k] === key);
    inv.push(prev ? { store: o.store, put: prev } : { store: o.store, del: key });
  }
  return inv;
}

export async function bootData(): Promise<AppData> {
  resumeTracking();
  let data = await loadAll();
  const seeded = data.meta.find((m) => m.key === 'seeded');
  if (!seeded) {
    const now = Date.now();
    const s = seedData(localDate(now), now);
    const ops: Op[] = [];
    for (const [store, recs] of Object.entries(s)) for (const r of recs as unknown[]) ops.push({ store: store as StoreName, put: store === 'recipes' && !(r as Recipe).category && CATEGORY_BY_ID[(r as Recipe).id] ? { ...(r as Recipe), category: CATEGORY_BY_ID[(r as Recipe).id] } : r });
    ops.push({ store: 'meta', put: { key: 'seeded', value: now } });
    ops.push({ store: 'meta', put: { key: 'schemaVersion', value: SCHEMA_VERSION } });
    for (const [key] of FOOD_BATCHES) ops.push({ store: 'meta', put: { key, value: now } });
    ops.push({ store: 'meta', put: { key: 'onboarding', value: 'pending' } });
    ops.push({ store: 'meta', put: { key: 'planPack1', value: now } });
    ops.push({ store: 'meta', put: { key: 'mugPack1', value: now } });
    await write(ops);
    data = await loadAll();
  } else if (!data.meta.some((m) => m.key === 'onboarding')) {
    // Devices set up before onboarding existed are already configured.
    await write([{ store: 'meta', put: { key: 'onboarding', value: 'done' } }]);
    data = await loadAll();
  }
  // Nutrition plan pack: add its recipes once (never overwriting). On Patrick's own device, switch the plan on.
  if (!data.meta.some((m) => m.key === 'planPack1')) {
    const now = Date.now();
    const mine = isPatrick(data);
    let ops: Op[] = planPackAdditions(data, now, mine) as Op[];
    await write(ops);
    data = await loadAll();
    ops = mine ? planPackActivate(data, localDate(now, data.profile[0]?.timezone), now) as Op[] : [];
    ops.push({ store: 'meta', put: { key: 'planPack1', value: now } });
    await write(ops);
    data = await loadAll();
  }
  // Mug cakes: add the recipes once (never overwriting, never changing the plan).
  if (!data.meta.some((m) => m.key === 'mugPack1')) {
    const now = Date.now();
    await write([...mugPackAdditions(data, now), { store: 'meta', put: { key: 'mugPack1', value: now } }] as Op[]);
    data = await loadAll();
  }
  // Recipe library (30 recipes): refresh built-in estimates, add new recipes (no duplicates), categorize everything.
  if (!data.meta.some((m) => m.key === 'libraryPack1')) {
    const now = Date.now();
    await write(refreshSeedEstimates(data)); data = await loadAll();
    await write(libraryPackAdditions(data, now)); data = await loadAll();
    await write([...categorizeOps(data), { store: 'meta', put: { key: 'libraryPack1', value: now } }] as Op[]);
    data = await loadAll();
  }
  // Personal saved meals added later (Cali chicken, …)
  if (!data.meta.some((m) => m.key === 'personal1')) {
    const now = Date.now();
    // Only on Patrick's own profile — new users don't get his personal meals (kept archived so they can't clutter).
    const mine = isPatrick(data);
    const add = personalAdditions(data, now).map((o) => (mine || !('put' in o) || o.store !== 'recipes' ? o : { ...o, put: { ...(o.put as Recipe), archived: true, favorite: false } }));
    await write([...add, { store: 'meta', put: { key: 'personal1', value: now } }] as Op[]);
    data = await loadAll();
  }
  // Fix: Cali chicken was hidden on devices where the profile name isn't exactly "Patrick".
  if (!data.meta.some((m) => m.key === 'personal2')) {
    const ops: Op[] = [];
    if (isPatrick(data)) for (const r of data.recipes) if (r.id === 'rc-cali-chicken' && r.archived && !r.archivedAt) ops.push({ store: 'recipes', put: { ...r, archived: false, favorite: true } });
    await write([...ops, { store: 'meta', put: { key: 'personal2', value: Date.now() } }] as Op[]);
    data = await loadAll();
  }
  // Fix: a double cheeseburger saved at ~240 kcal (about a single hamburger). Set it to the published ~450 kcal.
  // Only touches entries named "double cheeseburger" with under 350 kcal; past logged meals are left as they were.
  if (!data.meta.some((m) => m.key === 'fixDoubleCheeseburger1')) {
    const now = Date.now();
    const isDcb = (n: string) => /double\s*cheese\s*burger/i.test(n);
    const ops: Op[] = [];
    for (const r of data.recipes) {
      if (!isDcb(r.name)) continue;
      const v = data.recipeVersions.find((x) => x.id === r.currentVersionId);
      if (!v || v.kcal == null || v.kcal >= 350) continue;
      const id = `${r.id.replace(/^rc-/, 'rv-')}-fix${now}`;
      ops.push({ store: 'recipeVersions', put: { ...v, id, version: v.version + 1, kcal: 450, protein: 25, carbs: 34, fat: 24, estimated: false, createdAt: now } },
        { store: 'recipes', put: { ...r, currentVersionId: id } });
    }
    for (const f of data.foods) if (isDcb(f.name) && f.basis === 'serving' && f.kcal != null && f.kcal < 350)
      ops.push({ store: 'foods', put: { ...f, kcal: 450, protein: 25, carbs: 34, fat: 24 } });
    await write([...ops, { store: 'meta', put: { key: 'fixDoubleCheeseburger1', value: now } }] as Op[]);
    data = await loadAll();
  }
  // Add any library exercises this device doesn't have yet (never touches existing ones).
  const haveEx = new Set(data.exercises.map((e) => e.id));
  const missingEx = seedExercises(Date.now()).filter((e) => !haveEx.has(e.id));
  if (missingEx.length) { await write(missingEx.map((e) => ({ store: 'exercises' as const, put: e }))); data = await loadAll(); }
  // Thursday update (Legs, arms & abs): new program version from today on, only for the default program.
  // Past dates keep their old plan; workouts already started or logged keep exactly what was in them.
  if (!data.meta.some((m) => m.key === 'thursday2')) {
    const now = Date.now();
    const today = localDate(now, data.profile[0]?.timezone);
    const cur = programOn(data.programs, today);
    const ops: Op[] = [{ store: 'meta', put: { key: 'thursday2', value: now } }];
    if (cur && cur.days['4']?.title === 'Legs & abs')
      ops.push({ store: 'programs', put: { ...cur, id: `prog-thu2-${now.toString(36)}`, effectiveFrom: today, days: { ...cur.days, '4': THURSDAY_V2_STORED }, note: 'Thursday → legs, arms & abs', createdAt: now } });
    await write(ops); data = await loadAll();
  }
  // The in-progress "Legs & abs" workout gets the new exercises too (logged sets kept).
  if (!data.meta.some((m) => m.key === 'thursday2-session')) {
    const ops: Op[] = [{ store: 'meta', put: { key: 'thursday2-session', value: Date.now() } }];
    for (const s of data.sessions) if (s.status === 'active' && s.title === 'Legs & abs') ops.push({ store: 'sessions', put: upgradeSession(data, s, THURSDAY_V2_STORED) });
    await write(ops); data = await loadAll();
  }
  // Repair (Dec 18): the Thursday update used exercise ids without the stored "ex-" prefix, which showed
  // "Missing exercise definition" cards. Fix the program, and rebuild affected workouts keeping every logged set.
  if (!data.meta.some((m) => m.key === 'thursday3-repair')) {
    const known = new Set(data.exercises.map((e) => e.id));
    const fixId = (id: string) => (!known.has(id) && known.has(`ex-${id}`) ? `ex-${id}` : id);
    const ops: Op[] = [{ store: 'meta', put: { key: 'thursday3-repair', value: Date.now() } }];
    for (const p of data.programs) {
      const days = Object.fromEntries(Object.entries(p.days).map(([k, v]) => [k, { ...v, items: v.items.map((i) => ({ ...i, exerciseId: fixId(i.exerciseId) })) }]));
      if (JSON.stringify(days) !== JSON.stringify(p.days)) ops.push({ store: 'programs', put: { ...p, days } });
    }
    for (const s of data.sessions) {
      const broken = s.exercises.filter((x) => !known.has(x.exerciseId));
      if (!broken.length) continue;
      const logged = new Set(data.sets.filter((x) => x.sessionId === s.id).map((x) => x.sessionExerciseId));
      // drop the broken copies (nothing can be logged on them), then merge the plan back in by stored id
      const kept = s.exercises.filter((x) => known.has(x.exerciseId) || logged.has(x.id));
      const fixed = { ...s, exercises: kept };
      ops.push({ store: 'sessions', put: s.title === THURSDAY_V2_STORED.title ? upgradeSession(data, fixed, THURSDAY_V2_STORED) : fixed });
    }
    await write(ops); data = await loadAll();
  }
  // Dec 18: new chocolate mug cake recipe → a new version (past logs keep their numbers).
  if (!data.meta.some((m) => m.key === 'lavaV2')) {
    const now = Date.now();
    const ops: Op[] = [{ store: 'meta', put: { key: 'lavaV2', value: now } }];
    const r = data.recipes.find((x) => x.id === 'rc-m-lava');
    const cur = r && data.recipeVersions.find((v) => v.id === r.currentVersionId);
    if (r && cur && JSON.stringify(cur.ingredients) !== JSON.stringify(LAVA_V2.ings)) {
      const n = nutritionFromIngredients(LAVA_V2.ings, 1);
      const vid = `rc-m-lava-v${cur.version + 1}-${now.toString(36)}`;
      ops.push({ store: 'recipeVersions', put: { ...cur, id: vid, version: cur.version + 1, ingredients: LAVA_V2.ings, batchYield: 1, kcal: n.kcal, protein: n.protein, carbs: n.carbs, fat: n.fat, instructions: LAVA_V2.steps, estimated: true, createdAt: now } });
      ops.push({ store: 'recipes', put: { ...r, currentVersionId: vid } });
    }
    await write(ops); data = await loadAll();
  }
  // One-time food batches for devices seeded before they existed. Never duplicates or overwrites.
  const pending = FOOD_BATCHES.filter(([key]) => !data.meta.some((m) => m.key === key));
  if (pending.length) {
    const now = Date.now();
    const have = new Set(data.recipes.map((r) => r.id));
    const ops: Op[] = [];
    for (const [key, list, base] of pending) {
      const add = mainFoodRecords(now, list, base);
      add.recipes.forEach((r, i) => { if (!have.has(r.id)) ops.push({ store: 'recipes', put: { ...r, category: CATEGORY_BY_ID[r.id] ?? guessCategory(r.name) } }, { store: 'recipeVersions', put: add.recipeVersions[i] }); });
      ops.push({ store: 'meta', put: { key, value: now } });
    }
    await write(ops);
    data = await loadAll();
  }
  // Dec 18: on Patrick's phone, make sure Häagen-Dazs is in saved meals (a fresh setup files personal foods
  // into the archive). Only un-archives copies that were never archived by hand.
  if (!data.meta.some((m) => m.key === 'haagen2')) {
    const ops: Op[] = [{ store: 'meta', put: { key: 'haagen2', value: Date.now() } }];
    if (isPatrick(data)) {
      const add = mainFoodRecords(Date.now(), HAAGEN, -35);
      add.recipes.forEach((r, i) => {
        const cur = data.recipes.find((x) => x.id === r.id);
        if (!cur) ops.push({ store: 'recipes', put: { ...r, category: 'dessert' } }, { store: 'recipeVersions', put: add.recipeVersions[i] });
        else if (cur.archived && !cur.archivedAt) ops.push({ store: 'recipes', put: { ...cur, archived: false, favorite: true, category: cur.category ?? 'dessert' } });
      });
    }
    await write(ops); data = await loadAll();
  }
  // Dec 20: Patrick's chicken bowl is 32 g protein. New version (kcal/carbs/fat kept as they are, unknowns stay unknown);
  // his chicken bowls logged from Dec 20 on pick it up.
  if (!data.meta.some((m) => m.key === 'chickenBowl32')) {
    const ops: Op[] = [{ store: 'meta', put: { key: 'chickenBowl32', value: Date.now() } }];
    const r = data.recipes.find((x) => x.id === 'rc-chicken-bowl');
    const v = r && data.recipeVersions.find((x) => x.id === r.currentVersionId);
    if (isPatrick(data) && r && v && v.protein !== 32) {
      const nv = { ...v, id: `rv-chicken-bowl-p32`, version: v.version + 1, protein: 32, createdAt: Date.now() };
      ops.push({ store: 'recipeVersions', put: nv }, { store: 'recipes', put: { ...r, currentVersionId: nv.id } });
      for (const m of data.meals) if (m.recipeId === r.id && m.date >= '2026-12-20')
        ops.push({ store: 'meals', put: { ...m, protein: 32 * m.amount, recipeVersionId: nv.id, updatedAt: Date.now() } });
    }
    await write(ops); data = await loadAll();
  }
  // Dec 21: the Dec 17 push carried Saturday's workout onto Sunday Dec 20, Patrick's rest day. Put the rest day back
  // and remove the empty Sunday session it started (only if no working sets were logged).
  if (!data.meta.some((m) => m.key === 'restSun1220')) {
    const ops: Op[] = [{ store: 'meta', put: { key: 'restSun1220', value: Date.now() } }];
    const o = data.overrides.find((x) => x.id === '2026-12-20');
    if (isPatrick(data) && o && o.weekday === 6 && /^Pushed from/.test(o.note ?? '')) {
      ops.push({ store: 'overrides', del: o.id });
      for (const s of data.sessions) if (s.date === '2026-12-20' && s.status === 'active' && !data.sets.some((x) => x.sessionId === s.id && !x.warmup)) {
        ops.push({ store: 'sessions', del: s.id });
        for (const x of data.sets) if (x.sessionId === s.id) ops.push({ store: 'sets', del: x.id });
      }
    }
    await write(ops); data = await loadAll();
  }
  // Dec 21: Patrick's real profile (setup was skipped, so it still had placeholders) and one double-tapped
  // taco on Dec 15 that he confirmed was a duplicate. Targets (kcal/macros) are left as they are.
  if (!data.meta.some((m) => m.key === 'patProfile1221')) {
    const ops: Op[] = [{ store: 'meta', put: { key: 'patProfile1221', value: Date.now() } }];
    const p = data.profile[0];
    if (isPatrick(data) && p && p.name === 'Athlete') {
      ops.push({ store: 'profile', put: { ...p, name: 'Patrick', age: 28, heightIn: 72, startWeight: 150, goalWeight: 175, updatedAt: Date.now() } });
      if (data.meals.some((m) => m.id === 'm-mxpbpmge-w91c5f')) ops.push({ store: 'meals', del: 'm-mxpbpo8s-ae9lnu' });
    }
    await write(ops); data = await loadAll();
  }
  // Dec 21: Patrick swaps the ab wheel for weighted decline sit-ups (25 lb) + Russian twists on Mondays,
  // from today on (earlier weeks keep what was planned). Today's workout gets them too, unless he already logged ab-wheel sets.
  if (!data.meta.some((m) => m.key === 'mondayAbs1221')) {
    const now = Date.now();
    const today = localDate(now, data.profile[0]?.timezone);
    const ops: Op[] = [{ store: 'meta', put: { key: 'mondayAbs1221', value: now } }];
    const cur = programOn(data.programs, today);
    const mon = cur?.days['1'];
    if (isPatrick(data) && cur && mon && mon.items.some((i) => i.exerciseId === 'ex-ab-wheel')) {
      for (const e of seedExercises(now)) if (!data.exercises.some((x) => x.id === e.id)) ops.push({ store: 'exercises', put: e });
      const abs = MONDAY_ABS.map((i) => ({ ...i, exerciseId: `ex-${i.exerciseId}` }));
      const at = mon.items.findIndex((i) => i.exerciseId === 'ex-ab-wheel');
      const items = [...mon.items.slice(0, at), ...abs, ...mon.items.slice(at + 1)];
      const day = { ...mon, items };
      ops.push({ store: 'programs', put: { ...cur, id: `prog-monabs-${now.toString(36)}`, effectiveFrom: today, days: { ...cur.days, '1': day }, note: 'Monday abs → decline sit-ups + Russian twists', createdAt: now } });
      await write(ops); data = await loadAll(); ops.length = 0;
      for (const s of data.sessions) if (s.status === 'active' && s.title === mon.title) {
        const wheel = s.exercises.find((x) => x.exerciseId === 'ex-ab-wheel');
        if (wheel && data.sets.some((x) => x.sessionExerciseId === wheel.id)) continue;
        ops.push({ store: 'sessions', put: upgradeSession(data, { ...s, exercises: s.exercises.filter((x) => x !== wheel) }, day) });
      }
    }
    await write(ops); data = await loadAll();
  }
  // Dec 22: his four starter meals had calories only. Fill protein/carbs/fat from typical values for the listed
  // ingredients (marked as estimates; calories kept). Today's logs of them pick it up; older days stay as logged.
  if (!data.meta.some((m) => m.key === 'starterMacros1222')) {
    const now = Date.now();
    const today = localDate(now, data.profile[0]?.timezone);
    const ops: Op[] = [{ store: 'meta', put: { key: 'starterMacros1222', value: now } }];
    const est: Record<string, [number, number, number]> = {
      'rc-beef-bowl': [45, 73, 28], 'rc-shake': [39, 89, 28], 'rc-bagel': [11, 72, 1], 'rc-travel-snack': [8, 50, 17],
    };
    if (isPatrick(data)) for (const [rid, [protein, carbs, fat]] of Object.entries(est)) {
      const r = data.recipes.find((x) => x.id === rid);
      const v = r && data.recipeVersions.find((x) => x.id === r.currentVersionId);
      if (!r || !v || v.protein != null) continue;
      const nv = { ...v, id: `${v.id.replace(/-macros$/, '')}-macros`, version: v.version + 1, protein, carbs, fat, estimated: true, createdAt: now };
      ops.push({ store: 'recipeVersions', put: nv }, { store: 'recipes', put: { ...r, currentVersionId: nv.id } });
      for (const m of data.meals) if (m.recipeId === rid && m.date >= today)
        ops.push({ store: 'meals', put: { ...m, protein: protein * m.amount, carbs: carbs * m.amount, fat: fat * m.amount, recipeVersionId: nv.id, updatedAt: now } });
    }
    await write(ops); data = await loadAll();
  }
  // Dec 22: chicken bowl gets full estimated macros (he asked); its logs that were missing carbs/fat get them too.
  if (!data.meta.some((m) => m.key === 'chickenBowlFull1222')) {
    const now = Date.now();
    const ops: Op[] = [{ store: 'meta', put: { key: 'chickenBowlFull1222', value: now } }];
    const r = data.recipes.find((x) => x.id === 'rc-chicken-bowl');
    const v = r && data.recipeVersions.find((x) => x.id === r.currentVersionId);
    if (isPatrick(data) && r && v && (v.carbs == null || v.fat == null)) {
      const nv = { ...v, id: 'rv-chicken-bowl-full', version: v.version + 1, protein: 50, carbs: 67, fat: 19, estimated: true, createdAt: now };
      ops.push({ store: 'recipeVersions', put: nv }, { store: 'recipes', put: { ...r, currentVersionId: nv.id } });
      for (const m of data.meals) if (m.recipeId === r.id && (m.carbs == null || m.fat == null))
        ops.push({ store: 'meals', put: { ...m, protein: 50 * m.amount, carbs: 67 * m.amount, fat: 19 * m.amount, recipeVersionId: nv.id, updatedAt: now } });
    }
    await write(ops); data = await loadAll();
  }
  // Dec 29: rope pressdowns move to chest day in place of Bayesian curls (preacher stays); Bayesian curls (3×10–15)
  // go to back day after the rows and pulldowns. From today on; titles follow the new split.
  if (!data.meta.some((m) => m.key === 'armSwap1229')) {
    const now = Date.now();
    const today = localDate(now, data.profile[0]?.timezone);
    const ops: Op[] = [{ store: 'meta', put: { key: 'armSwap1229', value: now } }];
    const cur = programOn(data.programs, today);
    const mon = cur?.days['1'], tue = cur?.days['2'];
    const bay = mon?.items.find((i) => i.exerciseId === 'ex-bayesian');
    const rope = tue?.items.find((i) => i.exerciseId === 'ex-rope-pd');
    if (isPatrick(data) && cur && mon && tue && bay && rope) {
      const monItems = mon.items.map((i) => (i === bay ? { ...rope, sets: 3, repMin: 10, repMax: 15 } : i));
      const tueRest = tue.items.filter((i) => i !== rope);
      const lastPull = Math.max(...tueRest.map((i, n) => (/pulldown|row/.test(i.exerciseId) ? n : -1)));
      const tueItems = [...tueRest.slice(0, lastPull + 1), { ...bay, sets: 3, repMin: 10, repMax: 15 }, ...tueRest.slice(lastPull + 1)];
      const days = { ...cur.days, '1': { ...mon, title: 'Chest, arms & abs', items: monItems }, '2': { ...tue, title: 'Back & arms', items: tueItems } };
      ops.push({ store: 'programs', put: { ...cur, id: `prog-armswap-${now.toString(36)}`, effectiveFrom: today, days, note: 'Rope pressdowns → chest day; Bayesian curls → back day', createdAt: now } });
      await write(ops); data = await loadAll(); ops.length = 0;
      // a back-day workout already open today picks up the change if nothing was logged on the rope yet
      for (const s of data.sessions) if (s.status === 'active' && s.date === today && s.title === tue.title) {
        const ropeSe = s.exercises.find((x) => x.exerciseId === 'ex-rope-pd');
        if (ropeSe && data.sets.some((x) => x.sessionExerciseId === ropeSe.id)) continue;
        ops.push({ store: 'sessions', put: { ...upgradeSession(data, { ...s, exercises: s.exercises.filter((x) => x !== ropeSe) }, days['2']), title: days['2'].title } });
      }
    }
    await write(ops); data = await loadAll();
  }
  // Jan 1: his machine chest press is plate-loaded — show plates per side.
  if (!data.meta.some((m) => m.key === 'platePress0101')) {
    const ops: Op[] = [{ store: 'meta', put: { key: 'platePress0101', value: Date.now() } }];
    const ex = data.exercises.find((e) => e.id === 'ex-machine-press');
    if (isPatrick(data) && ex && ex.plateLoaded == null) ops.push({ store: 'exercises', put: { ...ex, plateLoaded: true, updatedAt: Date.now() } });
    await write(ops); data = await loadAll();
  }
  return data;
}

/** Patrick's own device: his name, or his personal meals/plan are in use. */
function isPatrick(d: AppData): boolean {
  if (/^pat(rick)?\b/i.test(d.profile[0]?.name ?? '')) return true;
  const on = (id: string) => d.recipes.some((r) => r.id === id && !r.archived);
  return on('rc-chicken-rice') || on('rc-p-lemon-chicken') || on('rc-bagel') || !!d.profile[0]?.mealTemplate;
}

const recentLogs = new Map<string, number>();

export function useAppState(initial: AppData): Ctx {
  const [data, setData] = useState<AppData>(initial);
  const dataRef = useRef(data);
  dataRef.current = data;
  const [now, setNow] = useState(Date.now());
  const [tab, setTabState] = useState<string>(() => location.hash.replace('#', '') || 'today');
  const [toasts, setToasts] = useState<Toast[]>([]);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [modal, setModal] = useState<ModalState | null>(null);
  const profile = data.profile[0];
  const tz = profile?.timezone;
  const today = localDate(now, tz);
  const lateNight = lateNightChoice(now, tz);
  const [activeDate, setActiveDate] = useState<ISODate>(today);
  const lastToday = useRef(today);

  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 15000);
    const vis = () => setNow(Date.now());
    document.addEventListener('visibilitychange', vis);
    requestPersistence();
    return () => { clearInterval(t); document.removeEventListener('visibilitychange', vis); };
  }, []);
  useEffect(() => { // follow the calendar when the day rolls over, if the user was on "today"
    if (lastToday.current !== today) { if (activeDate === lastToday.current) setActiveDate(today); lastToday.current = today; }
  }, [today]);
  useEffect(() => { document.documentElement.dataset.theme = profile?.theme ?? 'dark'; }, [profile?.theme]);

  const toast = useCallback((t: Omit<Toast, 'id'>) => {
    const id = Date.now() + Math.random();
    setToasts((x) => [...x.slice(-2), { ...t, id }]);
    setTimeout(() => setToasts((x) => x.filter((y) => y.id !== id)), t.undo ? 6000 : 3000);
  }, []);

  const commit = useCallback(async (ops: Op[], opts: { toast?: string; undo?: boolean } = {}) => {
    const before = dataRef.current;
    // A double tap on a Log button logs the same food twice within a second; ignore the second tap.
    const fresh = ops.filter((o) => o.store === 'meals' && o.put && !before.meals.some((m) => m.id === (o.put as { id: string }).id)).map((o) => { const m = o.put as { name: string; date: string }; return `${m.date}|${m.name}`; });
    if (fresh.length) {
      const now = Date.now();
      if (fresh.every((k) => now - (recentLogs.get(k) ?? 0) < 1200)) return true;
      for (const k of fresh) recentLogs.set(k, now);
    }
    const inv = opts.undo ? inverse(before, ops) : null;
    try {
      await write(ops);
    } catch (e) {
      setSaveError(`Couldn't save: ${(e as Error)?.message ?? e}. Your input is still on screen — try again.`);
      return false;
    }
    dataRef.current = apply(dataRef.current, ops);
    setData(dataRef.current);
    if (opts.toast) toast({ text: opts.toast, undo: inv ? () => { write(inv).then(() => { dataRef.current = apply(dataRef.current, inv); setData(dataRef.current); }).catch((e) => setSaveError(String(e))); } : undefined });
    return true;
  }, [toast]);

  const restore = useCallback(async (d: AppData) => {
    try { const before = dataRef.current; await replaceAll(d); await queueRestore(before, d); const fresh = await loadAll(); dataRef.current = fresh; setData(fresh); window.dispatchEvent(new Event('p175:dirty')); return true; }
    catch (e) { setSaveError(`Restore failed: ${(e as Error).message}. Existing data was not changed.`); return false; }
  }, []);

  const [sync, setSync] = useState<SyncState>(() => { const ss = getSession(); return { session: ss, status: ss ? 'idle' : 'off', lastSync: null, error: null }; });
  const syncRef = useRef(sync); syncRef.current = sync;
  const applyExternal = useCallback(async (ops: Op[]) => {
    await write(ops, { track: false });
    dataRef.current = apply(dataRef.current, ops);
    setData(dataRef.current);
  }, []);
  const runSync = useCallback(async () => {
    if (!getSession()) { setSync((x) => ({ ...x, session: null, status: 'off' })); return; }
    if (!navigator.onLine) { setSync((x) => ({ ...x, status: 'offline' })); return; }
    setSync((x) => ({ ...x, status: 'syncing', error: null }));
    try {
      const r = await syncNow(applyExternal, () => dataRef.current);
      setSync((x) => ({ ...x, session: getSession(), status: 'idle', lastSync: r.at, error: null }));
      const ob = dataRef.current.meta.find((m) => m.key === 'onboarding');
      if (ob?.value === 'pending' && r.stores.includes('profile')) await applyExternal([{ store: 'meta', put: { key: 'onboarding', value: 'done' } }]);
    } catch (e) {
      const msg = (e as Error).message;
      setSync((x) => ({ ...x, session: getSession(), status: msg === 'offline' ? 'offline' : getSession() ? 'error' : 'off', error: msg === 'offline' ? null : msg }));
    }
  }, [applyExternal]);
  const setSession = useCallback((ss: Session | null) => { setSync({ session: ss, status: ss ? 'idle' : 'off', lastSync: null, error: null }); }, []);
  useEffect(() => {
    if (!sync.session) return;
    runSync();
    let t: ReturnType<typeof setTimeout> | null = null;
    const soon = () => { if (t) clearTimeout(t); t = setTimeout(runSync, 2500); };
    const vis = () => { if (document.visibilityState === 'visible') runSync(); };
    window.addEventListener('p175:dirty', soon);
    window.addEventListener('online', runSync);
    document.addEventListener('visibilitychange', vis);
    const iv = setInterval(runSync, 60000);
    return () => { if (t) clearTimeout(t); window.removeEventListener('p175:dirty', soon); window.removeEventListener('online', runSync); document.removeEventListener('visibilitychange', vis); clearInterval(iv); };
  }, [sync.session?.user.id]);

  const setTab = useCallback((t: string) => { setTabState(t); history.replaceState(null, '', '#' + t); window.scrollTo(0, 0); }, []);

  const goal = useMemo(() => goalOn(data.goals, activeDate), [data.goals, activeDate]);
  return {
    data, latest: () => dataRef.current, profile, today, now, activeDate, setActiveDate, lateNight, goal, commit, restore, toast, saveError,
    clearSaveError: () => setSaveError(null), tab, setTab, modal, openModal: setModal, closeModal: () => setModal(null),
    sync, runSync, setSession,
    // toasts exposed via a separate hook below
    ...( { toasts, dismissToast: (id: number) => setToasts((x) => x.filter((y) => y.id !== id)) } as object),
  } as Ctx;
}

export const useToasts = () => {
  const c = useApp() as unknown as { toasts: Toast[]; dismissToast: (id: number) => void };
  return { toasts: c.toasts, dismiss: c.dismissToast };
};
