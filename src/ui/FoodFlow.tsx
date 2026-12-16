import { useState } from 'react';
import { useApp, uid, type Op } from '../store';
import { Btn, Icon, IconBtn, Field, Toggle, fmt, parseNum, cx } from './kit';
import { FOOD_LIBRARY, unitsFor, amountLabel, defaultPortion, type FoodUnit } from '../lib/foodlib';
import { nowTimeFor } from '../actions';
import { fmtDate } from '../lib/dates';
import type { Food, MealEntry, Recipe, RecipeVersion, Ingredient } from '../lib/types';

type N = number | null;
export interface AnyFood { key: string; name: string; group: string; per: { kcal: N; protein: N; carbs: N; fat: N }; units: FoodUnit[]; byWeight: boolean }
export interface Item { food: AnyFood; count: number; unit: FoodUnit; grams: number }

/** Library foods plus the user's own saved foods, in one shape. Per-serving user foods use 1 serving = 100 "units". */
export function allFoods(foods: Food[]): AnyFood[] {
  const mine: AnyFood[] = foods.filter((f) => !f.archived).map((f) => f.basis === '100g'
    ? { key: f.id, name: f.name, group: 'My foods', per: { kcal: f.kcal, protein: f.protein, carbs: f.carbs, fat: f.fat }, units: unitsFor(f.units ?? []), byWeight: true }
    : { key: f.id, name: f.name, group: 'My foods', per: { kcal: f.kcal, protein: f.protein, carbs: f.carbs, fat: f.fat }, units: [{ label: f.servingLabel || 'serving', grams: 100 }], byWeight: false });
  const lib: AnyFood[] = FOOD_LIBRARY.map((l) => ({ key: l.id, name: l.name, group: l.group, per: l.per100, units: unitsFor(l.units), byWeight: true }));
  return [...mine, ...lib];
}

const scale = (v: N, grams: number): N => (v == null ? null : (v * grams) / 100);
function totals(items: Item[]) {
  const t = { kcal: 0 as N, protein: 0 as N, carbs: 0 as N, fat: 0 as N };
  for (const it of items) for (const k of ['kcal', 'protein', 'carbs', 'fat'] as const) {
    const v = scale(it.food.per[k], it.grams);
    t[k] = t[k] == null || v == null ? null : (t[k] as number) + v;
  }
  return t;
}
const itemName = (it: Item) => `${it.food.name.replace(/, (cooked|dry|baked).*$/, '')} · ${amountLabel(it.count, it.unit)}`;

export function Search({ onPick, recent }: { onPick: (f: AnyFood) => void; recent: AnyFood[] }) {
  const c = useApp();
  const [q, setQ] = useState('');
  const all = allFoods(c.data.foods);
  const words = q.toLowerCase().split(/\s+/).filter(Boolean);
  const hits = words.length ? all.filter((f) => words.every((w) => f.name.toLowerCase().includes(w))) : all;
  const groups = [...new Set(hits.map((f) => f.group))];
  return (
    <div className="sheet-form">
      <input className="inp" type="search" autoFocus placeholder="Search foods — chicken, rice, eggs…" aria-label="Search foods" value={q} onChange={(e: { target: HTMLInputElement }) => setQ(e.target.value)} data-testid="food-search" />
      {!words.length && recent.length > 0 && <>
        <p className="sect">Recent</p>
        <div className="chips">{recent.map((f) => <button key={f.key} type="button" className="chip" onClick={() => onPick(f)}>{f.name}</button>)}</div>
      </>}
      {!hits.length && <p className="muted">No match. Use Quick add for anything not listed, or save it under My foods.</p>}
      {groups.map((g) => (
        <div key={g}>
          <p className="sect">{g}</p>
          <ul className="list">{hits.filter((f) => f.group === g).map((f) => (
            <li key={f.key}><button type="button" className="rowbtn" onClick={() => onPick(f)} data-testid={`food-${f.key}`}>
              <span><b>{f.name}</b><small>{f.byWeight ? `${fmt(f.per.kcal)} kcal · ${fmt(f.per.protein)} g protein per 100 g` : `${fmt(f.per.kcal)} kcal per ${f.units[0].label}`}</small></span><Icon name="plus" size={18} /></button></li>
          ))}</ul>
        </div>
      ))}
      <p className="muted small">Common-food values are typical (USDA-based) and rounded. Brands vary — save your own labels under My foods.</p>
    </div>
  );
}

export function Amount({ food, onDone, cta }: { food: AnyFood; onDone: (it: Item) => void; cta: string }) {
  const lib = FOOD_LIBRARY.find((l) => l.id === food.key);
  const start = lib ? defaultPortion(lib) : { unit: food.units[0], count: 1, grams: food.units[0].grams };
  const [unitLabel, setUnitLabel] = useState(start.unit.label);
  const [count, setCount] = useState(String(start.count));
  const unit = food.units.find((u) => u.label === unitLabel) ?? food.units[0];
  const n = parseNum(count);
  const grams = n != null && n > 0 ? n * unit.grams : null;
  const m = (k: 'kcal' | 'protein' | 'carbs' | 'fat') => (grams == null ? null : scale(food.per[k], grams));
  return (
    <div className="sheet-form" data-testid="food-amount">
      <h3>{food.name}</h3>
      <div className="amount-row">
        <input className="inp huge-sm" inputMode="decimal" aria-label="Amount" value={count} autoFocus onFocus={(e: { target: HTMLInputElement }) => e.target.select()}
          onChange={(e: { target: HTMLInputElement }) => setCount(e.target.value)} data-testid="food-count" />
        <select className="inp" aria-label="Unit" value={unit.label} onChange={(e: { target: HTMLSelectElement }) => setUnitLabel(e.target.value)} data-testid="food-unit">
          {food.units.map((u) => <option key={u.label} value={u.label}>{u.label}{food.byWeight && u.label !== 'g' ? ` (${fmt(u.grams)} g)` : ''}</option>)}
        </select>
      </div>
      <div className="macro-strip" data-testid="food-macros">
        <span><b>{fmt(m('kcal'))}</b><small>kcal</small></span><span><b>{fmt(m('protein'), 1)}</b><small>protein</small></span>
        <span><b>{fmt(m('carbs'), 1)}</b><small>carbs</small></span><span><b>{fmt(m('fat'), 1)}</b><small>fat</small></span>
      </div>
      <Btn kind="primary" block disabled={grams == null} onClick={() => grams != null && onDone({ food, count: n!, unit, grams })} testid="food-add">{cta}</Btn>
    </div>
  );
}

/** Log one food with an amount. */
export function AddFoodSheet() {
  const c = useApp();
  const [food, setFood] = useState<AnyFood | null>(null);
  const recentKeys = [...new Set(c.data.meals.filter((m) => m.source === 'food' && m.foodId).sort((a, b) => b.createdAt - a.createdAt).map((m) => m.foodId as string))].slice(0, 6);
  const all = allFoods(c.data.foods);
  const recent = recentKeys.map((k) => all.find((f) => f.key === k)).filter(Boolean) as AnyFood[];
  if (!food) return <Search onPick={setFood} recent={recent} />;
  return <Amount food={food} cta={`Log to ${fmtDate(c.activeDate)}`} onDone={async (it) => {
    const t = totals([it]);
    const e: MealEntry = { id: uid('m-'), date: c.activeDate, time: nowTimeFor(c, c.activeDate), name: itemName(it), source: 'food', recipeId: null, recipeVersionId: null, foodId: it.food.key,
      amount: 1, ...t, createdAt: Date.now(), updatedAt: Date.now() };
    if (await c.commit([{ store: 'meals', put: e }], { toast: `Logged ${e.name}`, undo: true })) c.closeModal();
  }} />;
}

/** Build a meal from several foods; totals add up. Log it, and optionally save it as a one-tap meal. */
export function MealBuilderSheet() {
  const c = useApp();
  const [items, setItems] = useState<Item[]>([]);
  const [view, setView] = useState<'list' | 'search'>('search');
  const [picked, setPicked] = useState<AnyFood | null>(null);
  const [name, setName] = useState('');
  const [save, setSave] = useState(true);
  const t = totals(items);
  if (view === 'search') {
    if (picked) return <Amount food={picked} cta="Add to meal" onDone={(it) => { setItems([...items, it]); setPicked(null); setView('list'); }} />;
    return (
      <div>
        {items.length > 0 && <Btn small kind="ghost" onClick={() => setView('list')}><Icon name="left" size={18} /> Back to meal</Btn>}
        <Search onPick={setPicked} recent={[]} />
      </div>
    );
  }
  const mealName = name.trim() || items.map((it) => it.food.name.replace(/, .*$/, '')).join(' + ');
  const dup = save && c.data.recipes.some((r) => !r.archived && r.name.trim().toLowerCase() === mealName.toLowerCase());
  const log = async () => {
    if (!items.length) return;
    const ops: Op[] = [];
    let recipeId: string | null = null, versionId: string | null = null;
    if (save) {
      recipeId = uid('rc-'); versionId = uid('rv-');
      const ingredients: Ingredient[] = items.map((it) => ({ name: it.food.name, qty: +it.count.toFixed(2), unit: it.unit.label, foodId: it.food.key, grams: +it.grams.toFixed(1) }));
      ops.push({ store: 'recipeVersions', put: { id: versionId, recipeId, version: 1, name: mealName, ingredients, batchYield: 1, portionGrams: null, ...t, createdAt: Date.now() } as RecipeVersion });
      ops.push({ store: 'recipes', put: { id: recipeId, name: mealName, favorite: true, time: nowTimeFor(c, c.activeDate), currentVersionId: versionId, archived: false, order: -300, createdAt: Date.now() } as Recipe });
    }
    const e: MealEntry = { id: uid('m-'), date: c.activeDate, time: nowTimeFor(c, c.activeDate), name: mealName, source: save ? 'recipe' : 'manual', recipeId, recipeVersionId: versionId, foodId: null,
      amount: 1, ...t, createdAt: Date.now(), updatedAt: Date.now() };
    ops.push({ store: 'meals', put: e });
    if (await c.commit(ops, { toast: save ? `Logged ${mealName} · saved for one tap` : `Logged ${mealName}`, undo: true })) c.closeModal();
  };
  return (
    <div className="sheet-form" data-testid="meal-builder">
      <ul className="list">{items.map((it, i) => (
        <li key={i} className="row-actions"><span className="grow"><b>{itemName(it)}</b><small> {fmt(scale(it.food.per.kcal, it.grams))} kcal · {fmt(scale(it.food.per.protein, it.grams), 1)} g P</small></span>
          <IconBtn icon="x" label={`Remove ${it.food.name}`} onClick={() => setItems(items.filter((_, j) => j !== i))} /></li>
      ))}</ul>
      <Btn onClick={() => setView('search')} testid="builder-add"><Icon name="plus" size={18} /> Add another food</Btn>
      <div className={cx('macro-strip', 'total')} data-testid="builder-total">
        <span><b>{fmt(t.kcal)}</b><small>kcal</small></span><span><b>{fmt(t.protein, 1)}</b><small>protein</small></span>
        <span><b>{fmt(t.carbs, 1)}</b><small>carbs</small></span><span><b>{fmt(t.fat, 1)}</b><small>fat</small></span>
      </div>
      <Field label="Meal name (optional)"><input className="inp" aria-label="Meal name" placeholder={mealName || 'e.g. Chicken & rice bowl'} value={name} onChange={(e: { target: HTMLInputElement }) => setName(e.target.value)} data-testid="builder-name" /></Field>
      <Toggle checked={save} onChange={setSave} label="Save as a one-tap meal" />
      {dup && <p className="warn small" data-testid="builder-dup">You already have a saved meal called “{mealName}”. Rename it, or turn off saving to just log it.</p>}
      <Btn kind="primary" block disabled={!items.length || dup} onClick={log} testid="builder-log">Log meal · {fmt(t.kcal)} kcal</Btn>
    </div>
  );
}

/** One-tap favorites from library foods at their default portion (used by setup). */
export function libFavoriteRecords(ids: string[], now: number): Op[] {
  const ops: Op[] = [];
  ids.forEach((id, i) => {
    const lib = FOOD_LIBRARY.find((l) => l.id === id); if (!lib) return;
    const p = defaultPortion(lib);
    const food: AnyFood = { key: lib.id, name: lib.name, group: lib.group, per: lib.per100, units: unitsFor(lib.units), byWeight: true };
    const it: Item = { food, count: p.count, unit: p.unit, grams: p.grams };
    const t = totals([it]);
    const rid = uid('rc-'), vid = uid('rv-');
    const nm = itemName(it);
    ops.push({ store: 'recipeVersions', put: { id: vid, recipeId: rid, version: 1, name: nm, ingredients: [{ name: lib.name, qty: p.count, unit: p.unit.label, foodId: lib.id, grams: p.grams }], batchYield: 1, portionGrams: p.grams, ...t, createdAt: now } as RecipeVersion });
    ops.push({ store: 'recipes', put: { id: rid, name: nm, favorite: true, time: '12:00', currentVersionId: vid, archived: false, order: -150 + i, createdAt: now } as Recipe });
  });
  return ops;
}

export function AddFoodButtons() {
  const c = useApp();
  return (
    <div className="row2 addfood">
      <Btn kind="primary" block onClick={() => c.openModal({ title: 'Add food', body: () => <AddFoodSheet /> })} testid="add-food"><Icon name="plus" size={18} /> Add food</Btn>
      <Btn block onClick={() => c.openModal({ title: 'Build a meal', body: () => <MealBuilderSheet /> })} testid="build-meal"><Icon name="eat" size={18} /> Build a meal</Btn>
    </div>
  );
}

export const POPULAR_FOODS = ['lib-chicken-breast', 'lib-rice-white', 'lib-egg', 'lib-oats', 'lib-banana', 'lib-greek-yogurt', 'lib-whey', 'lib-peanut-butter',
  'lib-ground-beef-90', 'lib-salmon', 'lib-bagel', 'lib-apple', 'lib-bread-wheat', 'lib-avocado', 'lib-broccoli', 'lib-milk-2', 'lib-potato', 'lib-pasta', 'lib-protein-bar', 'lib-tortilla'];
