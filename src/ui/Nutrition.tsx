import { useState, useEffect, useRef } from 'react';
import { useApp, uid, type Op } from '../store';
import { Btn, Card, Icon, IconBtn, Seg, Empty, Field, Toggle, fmt, parseNum, str, copyText, cx } from './kit';
import { Search, Amount, type Item } from './FoodFlow';
import { addDays, fmtDate, fmtClock, weekStart, dayName, weekday, range, localDate } from '../lib/dates';
import { goalOn, remaining, dayTotals } from '../lib/calc';
import { logRecipe, uncompletePlanned } from '../actions';
import { normUnit, fmtQty, isDryMix, dessertMode, setDessertMode, versionOf, plannedTotals, suggestions, fillWeek, copyWeek, prepWindow, groceryFor, prepNeeds, defaultSplit, reminders, planPackActivate } from '../lib/plan';
import { nutritionFromIngredients, MUG_SAFETY } from '../lib/recipes2';
import { AISLE_ORDER, FOOD_LIBRARY } from '../lib/foodlib';
import type { AppData, PlannedMeal, Recipe, RecipeVersion, RecipeCategory, Ingredient, InventoryItem, MealTemplate } from '../lib/types';

export const CATS: { v: RecipeCategory; l: string }[] = [
  { v: 'breakfast', l: 'Breakfast' }, { v: 'lunch', l: 'Lunch' }, { v: 'dinner', l: 'Dinner' }, { v: 'snack', l: 'Snacks' }, { v: 'shake', l: 'Shakes' }, { v: 'dessert', l: 'Desserts' },
];
const SERVINGS = [0.5, 1, 1.5, 2];
const kc = (v: RecipeVersion | undefined, s = 1) => (v?.kcal == null ? null : v.kcal * s);

/* ================= Today's scheduled meals ================= */

export function TodayMealsCard() {
  const c = useApp();
  const date = c.activeDate;
  const items = c.data.plan.filter((p) => p.date === date).sort((a, b) => (a.time < b.time ? -1 : 1));
  if (!items.length) return null;
  const t = plannedTotals(c.data, date);
  const done = items.filter((p) => p.mealId && c.data.meals.some((m) => m.id === p.mealId)).length;
  return (
    <Card title={`Planned meals · ${done}/${items.length} eaten`} action={<Btn small kind="ghost" onClick={() => { sessionStorage.setItem('eatTab', 'plan'); c.setTab('eat'); }}>Week</Btn>} testid="today-meals">
      <ul className="list">{items.map((p) => <PlannedRow key={p.id} p={p} />)}</ul>
      <p className="muted small">Planned {fmt(t.kcal)} kcal · {fmt(t.protein)} g protein{t.unknown ? ` · ${t.unknown} without nutrition` : ''}. Planned meals count only once you tick them.</p>
    </Card>
  );
}

function PlannedRow({ p, compact }: { p: PlannedMeal; compact?: boolean }) {
  const c = useApp();
  const rv = versionOf(c.data, p.recipeId);
  const eaten = !!p.mealId && c.data.meals.some((m) => m.id === p.mealId);
  const stock = c.data.inventory.filter((i) => i.recipeId === p.recipeId && i.portions > 0);
  const fridge = stock.filter((i) => i.storage === 'fridge').reduce((s, i) => s + i.portions, 0);
  const frozen = stock.filter((i) => i.storage === 'freezer').reduce((s, i) => s + i.portions, 0);
  const pantry = stock.filter((i) => i.storage === 'pantry').reduce((s, i) => s + i.portions, 0);
  return (
    <li className={cx('plan-row', eaten && 'eaten')} data-testid={`planned-${p.slot}`}>
      <button type="button" className="rowbtn" onClick={() => c.openModal({ title: `${p.slot} · ${fmtDate(p.date, { weekday: true })}`, body: () => <PlannedSheet id={p.id} /> })}>
        <span><b>{rv?.r.name ?? 'Missing recipe'}{p.servings !== 1 ? ` ×${+p.servings.toFixed(2)}` : ''}</b>
          <small>{fmtClock(p.time)} · {p.slot}{!compact && (fridge || frozen || pantry) ? ` · prepped: ${[fridge && `${+fridge.toFixed(1)} fridge`, frozen && `${+frozen.toFixed(1)} frozen`, pantry && `${+pantry.toFixed(1)} dry mix`].filter(Boolean).join(', ')}` : ''}</small></span>
        <span>{fmt(kc(rv?.v, p.servings))} kcal</span>
      </button>
      <button type="button" className={cx('check', 'small-check', eaten && 'on')} aria-label={eaten ? `Undo ${rv?.r.name}` : `Ate ${rv?.r.name}`} data-testid="plan-check"
        onClick={() => (eaten ? uncompletePlanned(c, p.id) : rv && logRecipe(c, p.recipeId, p.servings, p.date, { plannedId: p.id }))}><Icon name="check" size={22} /></button>
    </li>
  );
}

function PlannedSheet({ id }: { id: string }) {
  const c = useApp();
  const p = c.data.plan.find((x) => x.id === id);
  const [swap, setSwap] = useState(false);
  const [custom, setCustom] = useState('');
  if (!p) return <Empty>This meal was removed.</Empty>;
  const rv = versionOf(c.data, p.recipeId);
  const eaten = !!p.mealId && c.data.meals.some((m) => m.id === p.mealId);
  const setServ = (n: number) => c.commit([{ store: 'plan', put: { ...p, servings: n } }]);
  if (swap) return <SwapList p={p} onDone={() => setSwap(false)} />;
  return (
    <div className="sheet-form" data-testid="planned-sheet">
      <p><b>{rv?.r.name}</b> · {fmt(kc(rv?.v, p.servings))} kcal · {fmt(rv?.v.protein == null ? null : rv.v.protein * p.servings)} g protein{rv?.v.estimated ? ' · estimate' : ''}</p>
      <Field label="Portion">
        <div className="chips">{SERVINGS.map((n) => <button key={n} type="button" className={cx('chip', p.servings === n && 'on')} onClick={() => setServ(n)} data-testid={`serv-${n}`}>{n === 0.5 ? '½' : n === 1.5 ? '1½' : n}×</button>)}
          <input className="inp w5" inputMode="decimal" placeholder="other" aria-label="Custom portion" value={custom} onChange={(e: { target: HTMLInputElement }) => setCustom(e.target.value)}
            onBlur={() => { const n = parseNum(custom); if (n && n > 0) setServ(n); }} /></div>
      </Field>
      {eaten
        ? <Btn block onClick={async () => { await uncompletePlanned(c, p.id); }}>Mark not eaten</Btn>
        : <Btn kind="primary" block onClick={async () => { if (await logRecipe(c, p.recipeId, p.servings, p.date, { plannedId: p.id })) c.closeModal(); }} testid="planned-log">Ate it · log {fmt(kc(rv?.v, p.servings))} kcal</Btn>}
      <div className="row2">
        <Btn block onClick={() => setSwap(true)} testid="planned-swap"><Icon name="swap" size={18} /> Swap meal</Btn>
        <Btn block kind="danger" onClick={async () => { if (await c.commit([{ store: 'plan', del: p.id }], { toast: 'Removed from plan', undo: true })) c.closeModal(); }}>Remove</Btn>
      </div>
      {rv && <Btn small kind="ghost" onClick={() => c.openModal({ title: rv.r.name, body: () => <RecipeDetail id={rv.r.id} /> })}>Recipe &amp; ingredients</Btn>}
    </div>
  );
}

function SwapList({ p, onDone }: { p: PlannedMeal; onDone: () => void }) {
  const c = useApp();
  const goal = goalOn(c.data.goals, p.date);
  const cur = versionOf(c.data, p.recipeId);
  const others = plannedTotals(c.data, p.date).kcal - (kc(cur?.v, p.servings) ?? 0);
  const budget = Math.max(0, (goal?.kcal ?? 0) - others);
  const [q, setQ] = useState('');
  const [rest, setRest] = useState({ name: '', kcal: '', protein: '' });
  const fits = suggestions(c.data, budget, cur?.r.category, p.recipeId).slice(0, 6);
  const all = c.data.recipes.filter((r) => !r.archived && r.id !== p.recipeId && r.name.toLowerCase().includes(q.toLowerCase())).sort((a, b) => a.name.localeCompare(b.name));
  const pick = async (rid: string) => { if (await c.commit([{ store: 'plan', put: { ...p, recipeId: rid } }], { toast: 'Meal swapped', undo: true })) { onDone(); c.closeModal(); } };
  const addRestaurant = async () => {
    const k = parseNum(rest.kcal); if (!rest.name.trim() || k == null) return;
    const rid = uid('rc-'), vid = uid('rv-');
    await c.commit([
      { store: 'recipeVersions', put: { id: vid, recipeId: rid, version: 1, name: rest.name.trim(), ingredients: [], batchYield: 1, portionGrams: null, kcal: k, protein: parseNum(rest.protein), carbs: null, fat: null, createdAt: Date.now() } as RecipeVersion },
      { store: 'recipes', put: { id: rid, name: rest.name.trim(), category: cur?.r.category ?? 'dinner', favorite: false, time: p.time, currentVersionId: vid, archived: false, order: 50, createdAt: Date.now() } as Recipe },
      { store: 'plan', put: { ...p, recipeId: rid } },
    ], { toast: 'Restaurant meal planned', undo: true });
    onDone(); c.closeModal();
  };
  return (
    <div className="sheet-form" data-testid="swap-list">
      <p className="muted small">About {fmt(budget)} kcal fits this slot on {fmtDate(p.date, { weekday: true })} ({fmt(goal?.kcal)} target − {fmt(others)} other planned).</p>
      {fits.length > 0 && <><p className="sect">Fits your remaining calories</p>
        <ul className="list">{fits.map(({ r, v }) => <li key={r.id}><button type="button" className="rowbtn" onClick={() => pick(r.id)} data-testid={`swap-${r.id}`}><span><b>{r.name}</b><small>{CATS.find((x) => x.v === r.category)?.l ?? 'Meal'}</small></span><span>{fmt(v!.kcal)} kcal</span></button></li>)}</ul></>}
      <p className="sect">All meals</p>
      <input className="inp" placeholder="Search your meals" aria-label="Search meals" value={q} onChange={(e: { target: HTMLInputElement }) => setQ(e.target.value)} />
      <ul className="list scroll">{all.map((r) => { const v = versionOf(c.data, r.id)?.v; return <li key={r.id}><button type="button" className="rowbtn" onClick={() => pick(r.id)}><span><b>{r.name}</b></span><span>{fmt(v?.kcal)} kcal</span></button></li>; })}</ul>
      <p className="sect">Eating out / travel</p>
      <div className="grid3">
        <Field label="Restaurant meal"><input className="inp" aria-label="Restaurant meal" placeholder="e.g. Chipotle bowl" value={rest.name} onChange={(e: { target: HTMLInputElement }) => setRest({ ...rest, name: e.target.value })} /></Field>
        <Field label="kcal"><input className="inp" inputMode="numeric" aria-label="Restaurant kcal" value={rest.kcal} onChange={(e: { target: HTMLInputElement }) => setRest({ ...rest, kcal: e.target.value })} /></Field>
        <Field label="Protein g"><input className="inp" inputMode="numeric" aria-label="Restaurant protein" placeholder="optional" value={rest.protein} onChange={(e: { target: HTMLInputElement }) => setRest({ ...rest, protein: e.target.value })} /></Field>
      </div>
      <Btn small disabled={!rest.name.trim() || parseNum(rest.kcal) == null} onClick={addRestaurant}>Plan restaurant meal</Btn>
      <Btn small kind="ghost" onClick={onDone}>Back</Btn>
    </div>
  );
}

/* ================= Weekly planner ================= */

export function PlanView() {
  const c = useApp();
  const [ws, setWs] = useState(weekStart(c.today));
  const days = range(ws, addDays(ws, 6));
  const t = c.profile.mealTemplate ?? null;
  const has = c.data.plan.some((p) => p.date >= ws && p.date <= addDays(ws, 6));
  const prevHas = c.data.plan.some((p) => p.date >= addDays(ws, -7) && p.date < ws);
  const fill = async () => { if (!t) return; const add = fillWeek(t, ws, c.data.plan); await c.commit(add.map((x) => ({ store: 'plan' as const, put: x })), { toast: `Planned ${add.length} meals from your template`, undo: true }); };
  const copyPrev = async () => { const add = copyWeek(c.data.plan, addDays(ws, -7), ws); await c.commit(add.map((x) => ({ store: 'plan' as const, put: x })), { toast: add.length ? `Copied ${add.length} meals from last week` : 'Nothing to copy (days already planned)', undo: true }); };
  const saveTemplate = async () => {
    const tdays: MealTemplate['days'] = {};
    for (const d of days) tdays[String(weekday(d))] = c.data.plan.filter((p) => p.date === d).sort((a, b) => (a.time < b.time ? -1 : 1)).map((p) => ({ slot: p.slot, time: p.time, recipeId: t && p.slot === 'Dessert' && t.dessertRotation.includes(p.recipeId) && weekday(d) >= 1 && weekday(d) <= 5 ? 'rotation:dessert' : p.recipeId, servings: p.servings }));
    await c.commit([{ store: 'profile', put: { ...c.profile, mealTemplate: { start: t?.start ?? ws, days: tdays, dessertRotation: t?.dessertRotation ?? [] }, updatedAt: Date.now() } }], { toast: 'Saved as your weekly template', undo: true });
  };
  const loadPack = async () => { await c.commit(planPackActivate(c.latest(), c.today, Date.now()) as Op[], { toast: 'Project 175 meal plan loaded', undo: true }); };
  const clearWeek = async () => {
    const ids = c.data.plan.filter((p) => p.date >= ws && p.date <= addDays(ws, 6) && !p.mealId).map((p) => p.id);
    if (ids.length && confirm(`Clear ${ids.length} planned meals this week? Eaten meals stay.`)) await c.commit(ids.map((id) => ({ store: 'plan' as const, del: id })), { toast: 'Week cleared', undo: true });
  };
  return (
    <>
      <div className="datebar">
        <IconBtn icon="left" label="Previous week" onClick={() => setWs(addDays(ws, -7))} />
        <div className="datebar-mid"><strong>{ws === weekStart(c.today) ? 'This week' : `Week of ${fmtDate(ws)}`}</strong><span>{fmtDate(ws)} – {fmtDate(addDays(ws, 6), { year: true })}</span></div>
        <IconBtn icon="right" label="Next week" onClick={() => setWs(addDays(ws, 7))} />
      </div>
      <div className="row3">
        {t ? <Btn onClick={fill} testid="plan-fill">Fill from template</Btn> : <Btn kind="primary" onClick={loadPack} testid="plan-load">Load 175 plan</Btn>}
        <Btn onClick={copyPrev} disabled={!prevHas} testid="plan-copy">Copy last week</Btn>
        <Btn onClick={saveTemplate} disabled={!has} testid="plan-save-template">Save as template</Btn>
      </div>
      {t && dessertMode(t) && (
        <div className="dessert-mode" data-testid="dessert-mode">
          <span className="muted small">Weeknight dessert (Mon–Fri)</span>
          <Seg label="Weeknight dessert" value={dessertMode(t)!} onChange={async (m) => {
            await c.commit(setDessertMode(c.latest(), m, c.today) as Op[], { toast: m === 'mug' ? 'Weeknights are mug cakes now — replaced, not added' : 'Back to the cookie-dough rotation', undo: true });
          }} options={[{ v: 'dough', l: 'Cookie dough' }, { v: 'mug', l: '☕ Mug cakes' }]} testid="dessert-seg" />
        </div>
      )}
      {!has && <Empty>No meals planned this week. {t ? 'Fill it from your template or copy last week.' : 'Load the Project 175 plan, or add meals to each day.'}</Empty>}
      {days.map((d) => <PlanDay key={d} date={d} />)}
      {has && <Btn small kind="ghost" onClick={clearWeek}>Clear this week</Btn>}
    </>
  );
}

function PlanDay({ date }: { date: string }) {
  const c = useApp();
  const items = c.data.plan.filter((p) => p.date === date).sort((a, b) => (a.time < b.time ? -1 : 1));
  const t = plannedTotals(c.data, date);
  const g = goalOn(c.data.goals, date);
  const r = remaining(g?.kcal ?? 0, t.kcal);
  return (
    <Card testid={`plan-day-${date}`} className={cx(date === c.today && 'today-card')}
      title={<span>{dayName(weekday(date), true)} <small className="muted">{fmtDate(date)}</small></span>}
      action={<span className="plan-total" data-testid="plan-day-total">{fmt(t.kcal)} kcal · {fmt(t.protein)} P{g ? <small className={cx(r.over ? 'warn' : 'muted')}> {r.over ? `${fmt(r.value)} over` : `${fmt(r.value)} under`}</small> : null}</span>}>
      {items.length ? <ul className="list">{items.map((p) => <PlannedRow key={p.id} p={p} compact />)}</ul> : <p className="muted small">Nothing planned.</p>}
      <Btn small kind="ghost" onClick={() => c.openModal({ title: `Add to ${fmtDate(date, { weekday: true })}`, body: () => <AddPlanned date={date} /> })} testid={`plan-add-${date}`}><Icon name="plus" size={18} /> Add meal</Btn>
    </Card>
  );
}

function AddPlanned({ date }: { date: string }) {
  const c = useApp();
  const [slot, setSlot] = useState('Snack');
  const [time, setTime] = useState('15:00');
  const [q, setQ] = useState('');
  const list = c.data.recipes.filter((r) => !r.archived && r.name.toLowerCase().includes(q.toLowerCase())).sort((a, b) => a.name.localeCompare(b.name));
  const add = async (rid: string) => {
    const p: PlannedMeal = { id: uid('pl-'), date, slot, time, recipeId: rid, servings: 1, mealId: null, createdAt: Date.now() };
    if (await c.commit([{ store: 'plan', put: p }], { toast: 'Added to plan', undo: true })) c.closeModal();
  };
  return (
    <div className="sheet-form">
      <div className="grid2">
        <Field label="Slot"><select className="inp" aria-label="Slot" value={slot} onChange={(e: { target: HTMLSelectElement }) => setSlot(e.target.value)}>
          {['Breakfast', 'Pre-workout', 'Post-workout', 'Lunch', 'Snack', 'Dinner', 'Dessert'].map((s) => <option key={s}>{s}</option>)}</select></Field>
        <Field label="Time"><input className="inp" type="time" aria-label="Time" value={time} onChange={(e: { target: HTMLInputElement }) => setTime(e.target.value)} /></Field>
      </div>
      <input className="inp" placeholder="Search your meals" aria-label="Search meals" value={q} onChange={(e: { target: HTMLInputElement }) => setQ(e.target.value)} />
      <ul className="list scroll">{list.map((r) => { const v = versionOf(c.data, r.id)?.v; return <li key={r.id}><button type="button" className="rowbtn" onClick={() => add(r.id)}><span><b>{r.name}</b><small>{CATS.find((x) => x.v === r.category)?.l ?? ''}</small></span><span>{fmt(v?.kcal)} kcal</span></button></li>; })}</ul>
    </div>
  );
}

/* ================= Recipe library ================= */

const isMug = (r: Recipe) => !!r.tags?.includes('mug-cake');
type LibCat = 'all' | 'fav' | 'mug' | RecipeCategory;
const ART: Record<string, [string, string]> = {
  'rc-m-lava': ['🍫', '#5b3a29'], 'rc-m-cookie': ['🍪', '#7a5230'], 'rc-m-banana': ['🍌', '#8a6d1f'], 'rc-m-birthday': ['🎂', '#7a3f6e'], 'rc-m-cinnamon': ['🌀', '#7a4b2a'],
};
const CAT_ART: Record<string, [string, string]> = { breakfast: ['🥯', '#3d4a6b'], lunch: ['🍗', '#3d5a4a'], dinner: ['🥩', '#5a3d3d'], snack: ['🍎', '#4a5a3d'], shake: ['🥤', '#3d4f6b'], dessert: ['🍨', '#5a3d5a'] };
/** Simple illustrated header for a recipe card (no photos needed, works offline). */
export function RecipeArt({ r, small }: { r: Recipe; small?: boolean }) {
  const [e, col] = ART[r.id] ?? (isMug(r) ? ['☕', '#5b3a29'] : CAT_ART[r.category ?? ''] ?? ['🍽️', '#3a3f4b']);
  return <div className={cx('recipe-art', small && 'small')} style={{ background: `radial-gradient(circle at 30% 20%, ${col}, #15171c 75%)` }} aria-hidden="true"><span>{e}</span></div>;
}

export function RecipeLibrary() {
  const c = useApp();
  const [cat, setCat] = useState<LibCat>(() => (sessionStorage.getItem('recipeCat') as LibCat) || 'all');
  const [sort, setSort] = useState<'name' | 'protein' | 'kcal'>('name');
  const [q, setQ] = useState('');
  const pickCat = (x: LibCat) => { setCat(x); try { sessionStorage.setItem('recipeCat', x); } catch { /* ignore */ } };
  const val = (r: Recipe) => versionOf(c.data, r.id)?.v;
  const list = c.data.recipes.filter((r) => !r.archived && (cat === 'all' || (cat === 'fav' ? r.favorite : cat === 'mug' ? isMug(r) : r.category === cat)) && r.name.toLowerCase().includes(q.toLowerCase()))
    .sort((a, b) => sort === 'protein' ? (val(b)?.protein ?? -1) - (val(a)?.protein ?? -1) : sort === 'kcal' ? (val(a)?.kcal ?? 1e9) - (val(b)?.kcal ?? 1e9)
      : (a.category ?? 'z').localeCompare(b.category ?? 'z') || a.name.localeCompare(b.name));
  const archived = c.data.recipes.filter((r) => r.archived);
  const [showArch, setShowArch] = useState(false);
  const dessertish = cat === 'dessert' || cat === 'mug';
  return (
    <>
      <Btn kind="primary" block onClick={() => c.openModal({ title: cat === 'mug' ? 'New mug cake' : 'New recipe', body: () => <RecipeEditor2 preset={cat === 'mug' ? 'mug' : cat !== 'all' && cat !== 'fav' ? cat : undefined} /> })} testid="new-recipe"><Icon name="plus" /> {cat === 'mug' ? 'New mug cake' : 'New recipe'}</Btn>
      <div className="chips catchips">{([{ v: 'all', l: 'All' }, { v: 'fav', l: '★ Favorites' }, ...CATS.slice(0, 5), { v: 'dessert', l: 'Desserts' }, { v: 'mug', l: '☕ Mug cakes' }] as { v: LibCat; l: string }[]).map((x) => (
        <button key={x.v} type="button" className={cx('chip', cat === x.v && 'on')} onClick={() => pickCat(x.v)} data-testid={`cat-${x.v}`}>{x.l}</button>))}</div>
      <div className="row2">
        <input className="inp" type="search" placeholder="Search recipes" aria-label="Search recipes" value={q} onChange={(e: { target: HTMLInputElement }) => setQ(e.target.value)} />
        <select className="inp w-sort" aria-label="Sort recipes" value={sort} onChange={(e: { target: HTMLSelectElement }) => setSort(e.target.value as typeof sort)} data-testid="recipe-sort">
          <option value="name">A–Z</option><option value="protein">Most protein</option><option value="kcal">Fewest kcal</option></select>
      </div>
      {dessertish && <DessertPicks mugOnly={cat === 'mug'} />}
      <Card>
        {!list.length ? <Empty>No recipes here yet.</Empty> : <ul className="list">{list.map((r) => {
          const v = val(r);
          return (
            <li key={r.id}><button type="button" className="rowbtn" onClick={() => c.openModal({ title: r.name, body: () => <RecipeDetail id={r.id} /> })} data-testid={`recipe-${r.id}`}>
              <RecipeArt r={r} small />
              <span className="grow"><b>{r.name}{r.favorite ? ' ★' : ''}</b><small>{isMug(r) ? 'Mug cake' : CATS.find((x) => x.v === r.category)?.l ?? 'Uncategorized'}{v?.prepMin ? ` · ${v.prepMin} min` : ''}{v && v.batchYield > 1 ? ` · makes ${v.batchYield}` : ''}{v?.estimated ? ' · est.' : ''}</small></span>
              <span className="r-macros">{v?.kcal == null ? '? kcal' : `${fmt(v.kcal)} kcal`}{v?.protein != null ? <small>{fmt(v.protein)} g protein</small> : null}</span>
            </button></li>
          );
        })}</ul>}
      </Card>
      {archived.length > 0 && <Btn small kind="ghost" onClick={() => setShowArch(!showArch)} testid="show-archived">{showArch ? 'Hide' : 'Show'} archived ({archived.length})</Btn>}
      {showArch && <Card title="Archived"><ul className="list">{archived.map((r) => <li key={r.id} className="row-actions"><span className="grow">{r.name}</span>
        <Btn small onClick={() => c.commit([{ store: 'recipes', put: { ...r, archived: false } }], { toast: 'Restored' })}>Restore</Btn></li>)}</ul></Card>}
    </>
  );
}

/** Desserts that fit what's left today, most protein first. */
function DessertPicks({ mugOnly }: { mugOnly: boolean }) {
  const c = useApp();
  const date = c.today;
  const g = goalOn(c.data.goals, date);
  if (!g) return null;
  const t = dayTotals(c.data.meals, date);
  const left = { kcal: g.kcal - t.kcal, protein: g.protein - t.protein };
  // A planned dessert that isn't eaten yet is what you'd be replacing — so its calories are available.
  const plannedDessert = c.data.plan.find((p) => p.date === date && p.slot === 'Dessert' && !p.mealId);
  const picks = c.data.recipes.filter((r) => !r.archived && r.category === 'dessert' && (!mugOnly || isMug(r)))
    .map((r) => ({ r, v: versionOf(c.data, r.id)?.v })).filter((x) => x.v?.kcal != null && x.v.kcal <= Math.max(0, left.kcal) + 1)
    .sort((a, b) => (b.v!.protein ?? 0) - (a.v!.protein ?? 0)).slice(0, 3);
  return (
    <Card title="Fits what's left today" testid="dessert-picks">
      <p className="muted small">{left.kcal > 0 ? `${fmt(left.kcal)} kcal and ${fmt(Math.max(0, left.protein))} g protein left` : `You're ${fmt(-left.kcal)} kcal over today`}{t.unknown.kcal ? ' (some logged items have no calories)' : ''}.</p>
      {picks.length ? <ul className="list">{picks.map(({ r, v }) => (
        <li key={r.id} className="row-actions"><span className="grow"><b>{r.name}</b><small> · {fmt(v!.kcal)} kcal · {fmt(v!.protein)} g P</small></span>
          {plannedDessert && plannedDessert.recipeId !== r.id
            ? <Btn small onClick={() => c.commit([{ store: 'plan', put: { ...plannedDessert, recipeId: r.id } }], { toast: `Tonight's dessert: ${r.name}`, undo: true })} testid={`pick-swap-${r.id}`}>Make tonight's</Btn>
            : <Btn small onClick={() => logRecipe(c, r.id, 1, date, plannedDessert?.recipeId === r.id ? { plannedId: plannedDessert.id } : {})} testid={`pick-log-${r.id}`}>Log</Btn>}
        </li>))}</ul> : <p className="muted small">Nothing in this list fits — a half portion might.</p>}
    </Card>
  );
}

export function RecipeDetail({ id }: { id: string }) {
  const c = useApp();
  const rv = versionOf(c.data, id);
  const [make, setMake] = useState<number | null>(null);
  const [have, setHave] = useState<Set<number>>(new Set());
  const [cooking, setCooking] = useState(false);
  if (!rv) return <Empty>Recipe not found.</Empty>;
  const { r, v } = rv;
  const yieldN = v.batchYield || 1;
  const servings = make ?? yieldN;
  const k = servings / yieldN;
  if (cooking) return <CookMode r={r} v={v} scale={k} onExit={() => setCooking(false)} />;
  const plannedTonight = c.data.plan.find((p) => p.date === c.today && p.slot === 'Dessert' && !p.mealId);
  const addToGrocery = async () => {
    const p = c.profile;
    const extras = [...(p.groceryExtras ?? []), { recipeId: r.id, servings }];
    const ops: Op[] = [{ store: 'profile', put: { ...p, groceryExtras: extras, updatedAt: Date.now() } }];
    ops.push(...groceryOps({ ...c.data, profile: [{ ...p, groceryExtras: extras }] }));
    await c.commit(ops, { toast: `Added ${r.name} ingredients to your grocery list`, undo: true });
  };
  return (
    <div className="sheet-form" data-testid="recipe-detail">
      <RecipeArt r={r} />
      <p className="muted small">{isMug(r) ? 'Mug cake' : CATS.find((x) => x.v === r.category)?.l ?? 'Uncategorized'}{v.prepMin ? ` · ${v.prepMin} min` : ''} · makes {yieldN} serving{yieldN === 1 ? '' : 's'}</p>
      <div className="macro-strip"><span><b>{fmt(v.kcal)}</b><small>kcal</small></span><span><b>{fmt(v.protein, 1)}</b><small>protein</small></span><span><b>{fmt(v.carbs, 1)}</b><small>carbs</small></span><span><b>{fmt(v.fat, 1)}</b><small>fat</small></span></div>
      <p className="muted small">Per serving{v.estimated ? ' · estimated from typical ingredient values — link an ingredient to your own label food in Edit to make it exact' : v.kcal != null ? ' · from your labels' : ''}{v.kcal == null ? ' · nutrition unknown — add it in Edit' : ''}.</p>
      <Btn kind="primary" block onClick={async () => { if (await logRecipe(c, r.id, 1, c.activeDate, plannedTonight?.recipeId === r.id && c.activeDate === c.today ? { plannedId: plannedTonight.id } : {})) c.closeModal(); }} testid="detail-log">Log 1 serving · {fmt(v.kcal)} kcal</Btn>
      {r.category === 'dessert' && plannedTonight && plannedTonight.recipeId !== r.id &&
        <Btn block onClick={async () => { if (await c.commit([{ store: 'plan', put: { ...plannedTonight, recipeId: r.id } }], { toast: `Tonight's dessert is now ${r.name}`, undo: true })) c.closeModal(); }} testid="detail-swap-tonight">
          Swap for tonight's {versionOf(c.data, plannedTonight.recipeId)?.r.name ?? 'dessert'}</Btn>}
      <Field label="Servings">
        <div className="stepper"><IconBtn icon="minus" label="Fewer servings" onClick={() => setMake(Math.max(0.5, servings - (yieldN > 1 ? 1 : 0.5)))} />
          <b data-testid="make-servings">{+servings.toFixed(2)}</b><IconBtn icon="plus" label="More servings" onClick={() => setMake(servings + (yieldN > 1 ? 1 : 0.5))} /></div>
      </Field>
      {v.ingredients.length > 0 && <ul className="list compact" data-testid="recipe-ings">{v.ingredients.map((i, n) => (
        <li key={n}><label className="checkrow grow">
          <input type="checkbox" checked={have.has(n)} onChange={() => { const s2 = new Set(have); if (s2.has(n)) s2.delete(n); else s2.add(n); setHave(s2); }} aria-label={`Have ${i.name}`} />
          <span className={cx(have.has(n) && 'strike')}>{i.qty != null ? (() => { const [u, q] = normUnit(i.unit, i.qty * k); return <b>{fmtQty(q)} {u}</b>; })() : null} {i.name}{i.foodId ? '' : <small className="muted"> · no nutrition</small>}</span></label></li>))}</ul>}
      {isMug(r) && <p className="notice small" data-testid="mug-safety">{MUG_SAFETY}</p>}
      {v.instructions && <Btn block onClick={() => setCooking(true)} testid="detail-cook"><Icon name="play" size={18} /> Cook step by step</Btn>}
      {v.instructions && <><p className="sect">Instructions</p><p className="instructions">{v.instructions}</p></>}
      <div className="row2">
        <Btn onClick={() => c.commit([{ store: 'recipes', put: { ...r, favorite: !r.favorite } }], { toast: r.favorite ? 'Removed from favorites' : 'Added to one-tap favorites' })} testid="detail-fav">{r.favorite ? '★ Favorite' : '☆ Favorite'}</Btn>
        <Btn onClick={addToGrocery} disabled={!v.ingredients.length} testid="detail-grocery"><Icon name="cart" size={18} /> Grocery list</Btn>
      </div>
      <div className="row2">
        <Btn onClick={() => c.openModal({ title: 'Edit recipe', body: () => <RecipeEditor2 recipe={r} /> })} testid="detail-edit"><Icon name="edit" size={18} /> Edit</Btn>
        <Btn kind="danger" onClick={async () => { if (await c.commit([{ store: 'recipes', put: { ...r, archived: true } }], { toast: `Archived ${r.name}`, undo: true })) c.closeModal(); }}>Archive</Btn>
      </div>
    </div>
  );
}

/** Step-by-step cooking with ingredient checklist and a microwave timer for any step that mentions seconds. */
function CookMode({ r, v, scale, onExit }: { r: Recipe; v: RecipeVersion; scale: number; onExit: () => void }) {
  const c = useApp();
  const steps = (v.instructions ?? '').split('\n').map((x) => x.replace(/^\s*\d+[.)]\s*/, '').trim()).filter(Boolean);
  const [i, setI] = useState(-1); // -1 = gather ingredients
  const [have, setHave] = useState<Set<number>>(new Set());
  const step = steps[i] ?? '';
  const m = /(\d+)\s*[–-]\s*(\d+)\s*seconds?|(\d+)\s*seconds?/.exec(step);
  const secs = m ? Number(m[1] ?? m[3]) : null;
  const plannedTonight = c.data.plan.find((p) => p.date === c.today && p.slot === 'Dessert' && !p.mealId && p.recipeId === r.id);
  return (
    <div className="sheet-form cook" data-testid="cook-mode">
      <p className="muted small">{i < 0 ? 'Gather ingredients' : `Step ${i + 1} of ${steps.length}`}</p>
      {i < 0 ? (
        <ul className="list compact">{v.ingredients.map((g, n) => (
          <li key={n}><label className="checkrow grow"><input type="checkbox" checked={have.has(n)} onChange={() => { const s2 = new Set(have); if (s2.has(n)) s2.delete(n); else s2.add(n); setHave(s2); }} aria-label={`Got ${g.name}`} data-testid="cook-ing" />
            <span className={cx(have.has(n) && 'strike')}>{g.qty != null ? (() => { const [u, q] = normUnit(g.unit, g.qty * scale); return <b>{fmtQty(q)} {u}</b>; })() : null} {g.name}</span></label></li>))}</ul>
      ) : <p className="cook-step" data-testid="cook-step">{step}</p>}
      {secs != null && <MicroTimer key={i} seconds={secs} />}
      {isMug(r) && i >= 0 && /stand|165|springy/i.test(step) && <p className="notice small">{MUG_SAFETY}</p>}
      <div className="row2">
        <Btn onClick={() => (i < 0 ? onExit() : setI(i - 1))}>{i < 0 ? 'Back' : 'Previous'}</Btn>
        {i < steps.length - 1
          ? <Btn kind="primary" onClick={() => setI(i + 1)} testid="cook-next">Next</Btn>
          : <Btn kind="primary" onClick={async () => { if (await logRecipe(c, r.id, (v.batchYield || 1) === 1 ? scale : 1, c.today, plannedTonight ? { plannedId: plannedTonight.id } : {})) c.closeModal(); }} testid="cook-log">Done · log it</Btn>}
      </div>
    </div>
  );
}

function MicroTimer({ seconds }: { seconds: number }) {
  const [end, setEnd] = useState<number | null>(null);
  const [now, setNow] = useState(Date.now());
  const buzzed = useRef(0);
  useInterval(() => setNow(Date.now()), end ? 250 : null);
  const left = end ? Math.max(0, Math.ceil((end - now) / 1000)) : seconds;
  const done = !!end && left === 0;
  if (done && end && buzzed.current !== end) { buzzed.current = end; try { navigator.vibrate?.([200, 100, 200]); } catch { /* ignore */ } }
  const start = (ms: number) => { setEnd(ms); setNow(Date.now()); };
  return (
    <div className={cx('micro', done && 'done')} data-testid="micro-timer">
      <b data-testid="micro-left">{Math.floor(left / 60)}:{String(left % 60).padStart(2, '0')}</b>
      <span>{done ? 'Check it — set and springy? If not, add 15s.' : end ? 'Microwaving…' : 'Microwave timer'}</span>
      <div className="row2">
        {!end || done ? <Btn kind="primary" onClick={() => start(Date.now() + seconds * 1000)} testid="micro-start">{done ? 'Restart' : `Start ${seconds}s`}</Btn>
          : <Btn onClick={() => setEnd(null)} testid="micro-stop">Stop</Btn>}
        <Btn onClick={() => start((end && !done ? end : Date.now()) + 15000)} testid="micro-15">+15s</Btn>
      </div>
    </div>
  );
}

function useInterval(fn: () => void, ms: number | null) {
  const ref = useRef(fn); ref.current = fn;
  useEffect(() => { if (ms == null) return; const t = setInterval(() => ref.current(), ms); return () => clearInterval(t); }, [ms]);
}

/** Recipe editor with ingredients linked to foods; nutrition recalculates as ingredients change. */
export function RecipeEditor2({ recipe, preset }: { recipe?: Recipe; preset?: RecipeCategory | 'mug' }) {
  const c = useApp();
  const v = recipe ? versionOf(c.data, recipe.id)?.v : undefined;
  const [name, setName] = useState(v?.name ?? '');
  const [cat, setCat] = useState<RecipeCategory | ''>(recipe?.category ?? (preset === 'mug' ? 'dessert' : preset ?? ''));
  const [mug, setMug] = useState(recipe ? isMug(recipe) : preset === 'mug');
  const [time, setTime] = useState(recipe?.time ?? (preset === 'mug' ? '21:30' : '12:00'));
  const [prep, setPrep] = useState(str(v?.prepMin ?? null));
  const [yieldS, setYield] = useState(str(v?.batchYield ?? 1));
  const [steps, setSteps] = useState(v?.instructions ?? (preset === 'mug' ? 'Mix everything in a large mug.\nMicrowave for 60–90 seconds.\nKeep going in 15-second bursts until set and springy (165°F).\nLet it stand covered for 2 minutes.' : ''));
  const [ings, setIngs] = useState<Ingredient[]>(v?.ingredients ?? []);
  const anyLinked = ings.some((i) => i.foodId);
  const [manual, setManual] = useState(!anyLinked && !!v && v.kcal != null);
  const [mf, setMf] = useState({ kcal: str(v?.kcal), protein: str(v?.protein), carbs: str(v?.carbs), fat: str(v?.fat) });
  const [view, setView] = useState<'form' | 'pick' | 'line'>('form');
  const [replaceAt, setReplaceAt] = useState<number | null>(null);
  const [line, setLine] = useState({ name: '', qty: '', unit: '' });
  const y = parseNum(yieldS) ?? 1;
  const auto = nutritionFromIngredients(ings, y, (fid) => {
    // Your own label foods: per 100 g, or per serving (where 1 serving is stored as 100 "grams").
    const own = c.data.foods.find((f) => f.id === fid);
    if (own) return own.kcal != null && own.protein != null && own.carbs != null && own.fat != null ? { kcal: own.kcal, protein: own.protein, carbs: own.carbs, fat: own.fat } : undefined;
    return FOOD_LOOKUP(fid);
  });
  const nutrition = manual ? { kcal: parseNum(mf.kcal), protein: parseNum(mf.protein), carbs: parseNum(mf.carbs), fat: parseNum(mf.fat) } : { kcal: auto.kcal, protein: auto.protein, carbs: auto.carbs, fat: auto.fat };
  if (view === 'pick') return <PickIngredient onDone={(it) => {
    if (it) {
      const ni: Ingredient = { name: it.food.name, qty: +it.count.toFixed(2), unit: it.unit.label, foodId: it.food.key, grams: +it.grams.toFixed(1) };
      if (replaceAt != null) setIngs(ings.map((x, j) => (j === replaceAt ? { ...ni, ...(x.prep ? { prep: x.prep } : {}) } : x)));
      else setIngs([...ings, mug ? { ...ni, prep: 'dry' } : ni]);
    }
    setReplaceAt(null); setView('form');
  }} />;
  if (view === 'line') return (
    <div className="sheet-form">
      <p className="muted small">For things without nutrition (or that you'll add later). They show as missing until linked.</p>
      <div className="grid3">
        <Field label="Qty"><input className="inp" inputMode="decimal" aria-label="Quantity" value={line.qty} onChange={(e: { target: HTMLInputElement }) => setLine({ ...line, qty: e.target.value })} /></Field>
        <Field label="Unit"><input className="inp" aria-label="Unit" value={line.unit} onChange={(e: { target: HTMLInputElement }) => setLine({ ...line, unit: e.target.value })} /></Field>
        <Field label="Ingredient"><input className="inp" aria-label="Ingredient name" value={line.name} onChange={(e: { target: HTMLInputElement }) => setLine({ ...line, name: e.target.value })} /></Field>
      </div>
      <div className="row2"><Btn kind="ghost" onClick={() => setView('form')}>Back</Btn><Btn kind="primary" block disabled={!line.name.trim()} onClick={() => { setIngs([...ings, { name: line.name.trim(), qty: parseNum(line.qty), unit: line.unit.trim() }]); setLine({ name: '', qty: '', unit: '' }); setView('form'); }}>Add</Btn></div>
    </div>
  );
  const dup = c.data.recipes.some((r) => r.id !== recipe?.id && !r.archived && r.name.trim().toLowerCase() === name.trim().toLowerCase());
  const save = async () => {
    if (!name.trim() || dup || y <= 0) return;
    const rid = recipe?.id ?? uid('rc-');
    const nv: RecipeVersion = { id: uid('rv-'), recipeId: rid, version: (v?.version ?? 0) + 1, name: name.trim(), ingredients: ings, batchYield: y, portionGrams: v?.portionGrams ?? null,
      ...nutrition, instructions: steps.trim() || undefined, prepMin: parseNum(prep) ?? undefined, estimated: !manual && ings.some((i) => i.foodId?.startsWith('lib-')), createdAt: Date.now() };
    const tags = [...(recipe?.tags ?? []).filter((t) => t !== 'mug-cake'), ...(mug ? ['mug-cake'] : [])];
    const r: Recipe = { id: rid, name: nv.name, category: mug ? 'dessert' : cat || undefined, ...(tags.length ? { tags } : {}), favorite: recipe?.favorite ?? true, time, currentVersionId: nv.id, archived: false, order: recipe?.order ?? 0, createdAt: recipe?.createdAt ?? Date.now() };
    if (await c.commit([{ store: 'recipeVersions', put: nv }, { store: 'recipes', put: r }], { toast: recipe ? `Saved ${r.name} (v${nv.version}) — past logs unchanged` : `Created ${r.name}` })) c.closeModal();
  };
  return (
    <div className="sheet-form" data-testid="recipe-editor">
      <Field label="Name"><input className="inp" aria-label="Recipe name" value={name} onChange={(e: { target: HTMLInputElement }) => setName(e.target.value)} data-testid="rc-name" /></Field>
      {dup && <p className="warn small">You already have a recipe with this name.</p>}
      <div className="grid2">
        <Field label="Category"><select className="inp" aria-label="Category" value={cat} onChange={(e: { target: HTMLSelectElement }) => setCat(e.target.value as RecipeCategory)}>
          <option value="">—</option>{CATS.map((x) => <option key={x.v} value={x.v}>{x.l}</option>)}</select></Field>
        <Field label="Usual time"><input className="inp" type="time" aria-label="Usual time" value={time} onChange={(e: { target: HTMLInputElement }) => setTime(e.target.value)} /></Field>
        <Field label="Servings it makes"><input className="inp" inputMode="decimal" aria-label="Servings it makes" value={yieldS} onChange={(e: { target: HTMLInputElement }) => setYield(e.target.value)} data-testid="rc-yield" /></Field>
        <Field label="Prep time (min)"><input className="inp" inputMode="numeric" aria-label="Prep time" value={prep} onChange={(e: { target: HTMLInputElement }) => setPrep(e.target.value)} /></Field>
      </div>
      <Toggle checked={mug} onChange={(b) => { setMug(b); if (b) setCat('dessert'); }} label="Mug cake (can be prepped as dry-mix containers)" testid="rc-mug" />
      <p className="sect">Ingredients (whole recipe)</p>
      <ul className="list compact">{ings.map((i, n) => (
        <li key={n} className="row-actions">
          <button type="button" className="linkbtn grow" onClick={() => { setReplaceAt(n); setView('pick'); }} aria-label={`Change ${i.name}`}>
            {i.qty != null ? <b>{i.qty} {i.unit} </b> : null}{i.name}{!i.foodId ? <small className="warn"> · no nutrition — tap to link</small> : i.foodId.startsWith('lib-') ? <small className="muted"> · typical values</small> : <small className="ok"> · your label</small>}</button>
          {mug && <button type="button" className={cx('chip', 'tiny', i.prep === 'dry' && 'on')} onClick={() => setIngs(ings.map((x, j) => (j === n ? { ...x, prep: x.prep === 'dry' ? 'wet' : 'dry' } : x)))} data-testid="rc-prep">{i.prep === 'dry' ? 'Dry' : 'Add fresh'}</button>}
          <IconBtn icon="x" label={`Remove ${i.name}`} onClick={() => setIngs(ings.filter((_, j) => j !== n))} /></li>))}</ul>
      {ings.length > 0 && <p className="muted small">Tap an ingredient to swap it for one of your own foods (e.g. from a product label) — nutrition updates and stops being an estimate once every ingredient uses your labels.</p>}
      <div className="row2"><Btn small onClick={() => setView('pick')} testid="rc-add-ing"><Icon name="plus" size={18} /> Add food</Btn><Btn small kind="ghost" onClick={() => setView('line')}>Add other line</Btn></div>
      <Toggle checked={manual} onChange={setManual} label="Enter nutrition manually" />
      {manual ? (
        <div className="grid4">{(['kcal', 'protein', 'carbs', 'fat'] as const).map((k) => (
          <Field key={k} label={k === 'kcal' ? 'kcal / serving' : `${k} g`}><input className="inp" inputMode="decimal" aria-label={k} placeholder="?" value={mf[k]} onChange={(e: { target: HTMLInputElement }) => setMf({ ...mf, [k]: e.target.value })} /></Field>))}</div>
      ) : (
        <div className="macro-strip" data-testid="rc-auto"><span><b>{fmt(auto.kcal)}</b><small>kcal</small></span><span><b>{fmt(auto.protein, 1)}</b><small>protein</small></span><span><b>{fmt(auto.carbs, 1)}</b><small>carbs</small></span><span><b>{fmt(auto.fat, 1)}</b><small>fat</small></span></div>
      )}
      {!manual && <p className="muted small">{auto.unlinked.length ? `Missing nutrition for: ${auto.unlinked.join(', ')} — totals stay unknown until those are linked or entered manually.` : ings.length ? `Per serving, recalculated automatically from the ingredients${ings.some((i) => i.foodId?.startsWith('lib-')) ? ' (estimate)' : ''}.` : 'Add ingredients to calculate nutrition.'}</p>}
      <Field label="Instructions"><textarea className="inp" rows={4} aria-label="Instructions" value={steps} onChange={(e: { target: HTMLTextAreaElement }) => setSteps(e.target.value)} /></Field>
      <Btn kind="primary" block onClick={save} disabled={!name.trim() || dup} testid="rc-save">Save</Btn>
    </div>
  );
}

const FOOD_LOOKUP = (id: string) => FOOD_LIBRARY.find((x) => x.id === id)?.per100;

function PickIngredient({ onDone }: { onDone: (it: Item | null) => void }) {
  const [food, setFood] = useState<Parameters<typeof Amount>[0]['food'] | null>(null);
  if (food) return <Amount food={food} cta="Add ingredient" onDone={(it) => onDone(it)} />;
  return <div><Btn small kind="ghost" onClick={() => onDone(null)}><Icon name="left" size={18} /> Back</Btn><Search onPick={setFood} recent={[]} /></div>;
}

/* ================= Meal prep: grocery list + inventory ================= */

export function PrepCenter() {
  const c = useApp();
  const w = prepWindow(c.today);
  const ws = weekStart(c.today);
  const [range_, setRange] = useState<'window' | 'week' | 'next'>('window');
  const [from, to] = range_ === 'window' ? [w.from, w.to] : range_ === 'week' ? [ws, addDays(ws, 6)] : [addDays(ws, 7), addDays(ws, 13)];
  const rem = reminders(c.data, c.today);
  return (
    <>
      {rem.length > 0 && <div className="notices" data-testid="prep-reminders">{rem.map((r, i) => <div key={i} className={cx('notice', r.kind === 'thaw' && 'thaw')}><span>{r.text}</span></div>)}</div>}
      <Seg label="Range" value={range_} onChange={setRange} options={[{ v: 'window', l: w.label.split(' · ')[0] }, { v: 'week', l: 'This week' }, { v: 'next', l: 'Next week' }]} testid="prep-range" />
      <p className="muted small">{w.label} — covers {fmtDate(from, { weekday: true })} to {fmtDate(to, { weekday: true })}.</p>
      <PrepSession from={from} to={to} prepDay={range_ === 'window' ? w.prepDay : c.today} />
      <GroceryList from={from} to={to} />
      <Inventory />
    </>
  );
}

function PrepSession({ from, to, prepDay }: { from: string; to: string; prepDay: string }) {
  const c = useApp();
  const needs = prepNeeds(c.data, from, to, weekday(prepDay) === 0 ? addDays(prepDay, 5) : undefined);
  const [split, setSplit] = useState<Record<string, { fridge: string; freezer: string }>>({});
  if (!needs.length) return <Card title="Prep"><Empty>No planned meals in this range. Plan your week first (Eat → Plan).</Empty></Card>;
  const val = (n: typeof needs[number]) => {
    const rv = versionOf(c.data, n.recipeId);
    const dry = isDryMix(rv?.v);
    const d = dry ? { fridge: 0, freezer: 0 } : defaultSplit(n.dates, prepDay, (rv?.v.batchYield ?? 1) > 1);
    const s = split[n.recipeId];
    return { fridge: s ? parseNum(s.fridge) ?? 0 : d.fridge, freezer: s ? parseNum(s.freezer) ?? 0 : d.freezer, rv, dry, pantry: dry ? n.servings : 0 };
  };
  const markPrepped = async (list: typeof needs) => {
    const ops: Op[] = [];
    for (const n of list) {
      const { fridge, freezer, rv, dry, pantry } = val(n);
      for (const [storage, count] of [['fridge', fridge], ['freezer', freezer], ['pantry', pantry]] as const) if (count > 0)
        ops.push({ store: 'inventory', put: { id: uid('inv-'), recipeId: n.recipeId, name: dry ? `${rv?.r.name ?? n.name} — dry mix` : rv?.r.name ?? n.name, portions: count, total: count, preparedDate: c.today, storage, createdAt: Date.now(), updatedAt: Date.now() } as InventoryItem });
    }
    await c.commit(ops, { toast: `Prepped ${list.length} recipe${list.length === 1 ? '' : 's'} — nothing logged as eaten`, undo: true });
  };
  return (
    <Card title="Prep these" testid="prep-session">
      <ul className="list">{needs.map((n) => {
        const { fridge, freezer, rv, dry } = val(n);
        const batches = rv && rv.v.batchYield > 1 ? ` · ${+(n.servings / rv.v.batchYield).toFixed(2)} batch` : '';
        const per = (pp: 'dry' | 'wet') => (rv?.v.ingredients ?? []).filter((i) => (i.prep ?? 'wet') === pp).map((i) => { const [u, q] = normUnit(i.unit, (i.qty ?? 0) / (rv?.v.batchYield || 1)); return i.qty != null ? `${fmtQty(q)} ${u} ${i.name.toLowerCase()}` : i.name.toLowerCase(); });
        return (
          <li key={n.recipeId} className="prep-item" data-testid={`prep-item-${n.recipeId}`}>
            <div className="row-actions"><span className="grow"><b>{n.name}</b><small> · {n.servings} {dry ? `dry-mix container${n.servings === 1 ? '' : 's'}` : `portion${n.servings === 1 ? '' : 's'}`}{batches}</small></span>
              <Btn small onClick={() => markPrepped([n])} testid={`prep-${n.recipeId}`}>Prepped</Btn></div>
            {dry ? (
              <div className="drymix">
                <p><b>Each container:</b> {per('dry').join(', ')}. Seal, label with the name and date, store in the pantry.</p>
                <p><b>Add before microwaving:</b> {per('wet').join(', ') || 'nothing — just add liquid as directed'}.</p>
              </div>
            ) : (
            <div className="grid2">
              <Field label="Fridge"><input className="inp" inputMode="numeric" aria-label={`${n.name} fridge portions`} value={split[n.recipeId]?.fridge ?? String(fridge)} onChange={(e: { target: HTMLInputElement }) => setSplit({ ...split, [n.recipeId]: { fridge: e.target.value, freezer: split[n.recipeId]?.freezer ?? String(freezer) } })} /></Field>
              <Field label="Freezer"><input className="inp" inputMode="numeric" aria-label={`${n.name} freezer portions`} value={split[n.recipeId]?.freezer ?? String(freezer)} onChange={(e: { target: HTMLInputElement }) => setSplit({ ...split, [n.recipeId]: { fridge: split[n.recipeId]?.fridge ?? String(fridge), freezer: e.target.value } })} /></Field>
            </div>)}
          </li>
        );
      })}</ul>
      <Btn kind="primary" block onClick={() => markPrepped(needs)} testid="prep-all">Mark all prepped</Btn>
      <p className="muted small">Prepping adds portions to your inventory. It never counts as eating — portions come off when you log the meal.</p>
    </Card>
  );
}

/** Rebuild the generated part of the grocery list: planned meals in the range + recipes added by hand.
 *  Hand-typed items stay; "bought"/"have it" ticks carry over by item name. */
export function groceryOps(d: AppData, range?: { from: string; to: string }): Op[] {
  const p = d.profile[0];
  const r = range ?? p?.groceryRange ?? (() => { const w = prepWindow(localDate(Date.now(), p?.timezone)); return { from: w.from, to: w.to }; })();
  const lines = groceryFor(d, r.from, r.to, p?.groceryExtras ?? []);
  const ops: Op[] = d.shopping.filter((s) => !s.manual).map((s) => ({ store: 'shopping' as const, del: s.id }));
  const key = (t: string) => t.split(' — ')[0];
  const owned = new Set(d.shopping.filter((s) => s.owned).map((s) => key(s.text)));
  const bought = new Set(d.shopping.filter((s) => s.checked).map((s) => key(s.text)));
  lines.forEach((l, i) => ops.push({ store: 'shopping', put: { id: uid('sh-'), text: l.text, aisle: l.aisle, manual: false, checked: bought.has(key(l.text)), owned: owned.has(key(l.text)), createdAt: Date.now() + i } }));
  return ops;
}

function GroceryList({ from, to }: { from: string; to: string }) {
  const c = useApp();
  const [manual, setManual] = useState('');
  const items = [...c.data.shopping].sort((a, b) => a.createdAt - b.createdAt);
  const build = async () => {
    const ops = groceryOps(c.data, { from, to });
    ops.push({ store: 'profile', put: { ...c.profile, groceryRange: { from, to }, updatedAt: Date.now() } });
    await c.commit(ops, { toast: `Grocery list: ${ops.filter((o) => 'put' in o && o.store === 'shopping').length} items`, undo: true });
  };
  const extras = (c.profile.groceryExtras ?? []).map((x) => versionOf(c.data, x.recipeId)?.r.name).filter(Boolean);
  const aisles = [...new Set(items.map((s) => s.aisle ?? 'Other'))].sort((a, b) => AISLE_ORDER.indexOf(a) - AISLE_ORDER.indexOf(b));
  const text = aisles.map((a) => `${a}\n${items.filter((s) => (s.aisle ?? 'Other') === a && !s.owned).map((s) => `${s.checked ? '[x]' : '[ ]'} ${s.text}`).join('\n')}`).filter((x) => x.includes('[')).join('\n\n');
  return (
    <Card title="Grocery list" action={items.length ? <Btn small onClick={async () => c.toast({ text: (await copyText(text)) ? 'List copied' : 'Copy failed' })} testid="grocery-copy"><Icon name="copy" size={18} /> Copy</Btn> : null} testid="grocery">
      <Btn kind="primary" block onClick={build} testid="grocery-build">Build from plan ({fmtDate(from)}–{fmtDate(to)})</Btn>
      {extras.length > 0 && <p className="muted small" data-testid="grocery-extras">Also includes: {extras.join(', ')}.</p>}
      {!items.length ? <Empty>No items yet.</Empty> : aisles.map((a) => (
        <div key={a}><p className="sect">{a}</p>
          <ul className="list">{items.filter((s) => (s.aisle ?? 'Other') === a).map((s) => (
            <li key={s.id} className="row-actions"><label className="checkrow grow">
              <input type="checkbox" checked={s.checked} onChange={(e: { target: HTMLInputElement }) => c.commit([{ store: 'shopping', put: { ...s, checked: e.target.checked } }])} aria-label={`Bought ${s.text}`} />
              <span className={cx((s.checked || s.owned) && 'strike')}>{s.text}{s.owned && <small> · have it</small>}</span></label>
              <button type="button" className={cx('chip', 'tiny', s.owned && 'on')} onClick={() => c.commit([{ store: 'shopping', put: { ...s, owned: !s.owned } }])} aria-pressed={!!s.owned} data-testid="have-it">Have</button>
              <IconBtn icon="x" label={`Remove ${s.text}`} onClick={() => c.commit([{ store: 'shopping', del: s.id }], { toast: 'Removed', undo: true })} /></li>))}</ul></div>
      ))}
      <form className="row2" onSubmit={(e: { preventDefault(): void }) => { e.preventDefault(); if (manual.trim()) { c.commit([{ store: 'shopping', put: { id: uid('sh-'), text: manual.trim(), aisle: 'Other', manual: true, checked: false, createdAt: Date.now() } }]); setManual(''); } }}>
        <input className="inp" placeholder="Add item" aria-label="Add grocery item" value={manual} onChange={(e: { target: HTMLInputElement }) => setManual(e.target.value)} />
        <Btn type="submit">Add</Btn>
      </form>
      {items.length > 0 && <Btn small kind="ghost" onClick={() => { if (confirm(`Clear all ${items.length} items?`)) c.commit([...items.map((s) => ({ store: 'shopping' as const, del: s.id })), { store: 'profile', put: { ...c.profile, groceryExtras: [], updatedAt: Date.now() } }], { toast: 'List cleared', undo: true }); }}>Clear list</Btn>}
      <p className="muted small">Quantities are whole-recipe amounts for the planned servings; weights come from typical values.</p>
    </Card>
  );
}

function Inventory() {
  const c = useApp();
  const inv = c.data.inventory.filter((i) => i.portions > 0).sort((a, b) => a.name.localeCompare(b.name) || (a.preparedDate < b.preparedDate ? -1 : 1));
  const set = (i: InventoryItem, patch: Partial<InventoryItem>) => c.commit([{ store: 'inventory', put: { ...i, ...patch, updatedAt: Date.now() } }]);
  return (
    <Card title="Prepped inventory" testid="inventory">
      {!inv.length ? <Empty>Nothing prepped right now.</Empty> : <ul className="list">{inv.map((i) => (
        <li key={i.id} className="row-actions">
          <span className="grow"><b>{i.name}</b><small> · {i.storage === 'fridge' ? 'Fridge' : i.storage === 'freezer' ? 'Freezer' : 'Pantry'} · prepped {fmtDate(i.preparedDate)}</small></span>
          <IconBtn icon="minus" label={`One less ${i.name}`} onClick={() => set(i, { portions: Math.max(0, i.portions - 1) })} />
          <b data-testid={`inv-${i.recipeId}-${i.storage}`}>{+i.portions.toFixed(2)}</b>
          <IconBtn icon="plus" label={`One more ${i.name}`} onClick={() => set(i, { portions: i.portions + 1, total: i.total + 1 })} />
          {i.storage === 'freezer' && <Btn small kind="ghost" onClick={async () => {
            const fr = c.data.inventory.find((x) => x.recipeId === i.recipeId && x.storage === 'fridge' && x.preparedDate === i.preparedDate);
            const ops: Op[] = [{ store: 'inventory', put: { ...i, portions: i.portions - 1, updatedAt: Date.now() } }];
            ops.push(fr ? { store: 'inventory', put: { ...fr, portions: fr.portions + 1, updatedAt: Date.now() } } : { store: 'inventory', put: { ...i, id: uid('inv-'), storage: 'fridge', portions: 1, total: 1, updatedAt: Date.now() } });
            await c.commit(ops, { toast: 'Moved 1 to the fridge to thaw', undo: true });
          }}>Thaw 1</Btn>}
        </li>))}</ul>}
      <p className="muted small">Logging a meal takes a portion from here automatically (fridge first).</p>
    </Card>
  );
}

/* ================= Nutrition analytics (Progress) ================= */

export function NutritionAnalytics({ start }: { start: string | null }) {
  const c = useApp();
  const days = [...new Set(c.data.meals.map((m) => m.date))].filter((d) => (!start || d >= start) && d <= c.today).sort();
  if (!days.length) return <Card title="Nutrition"><Empty>Log meals to see calorie and protein trends.</Empty></Card>;
  const rows = days.map((d) => { const t = dayTotals(c.data.meals, d); const g = goalOn(c.data.goals, d); const ck = c.data.checkins.find((x) => x.id === d); return { d, t, g, complete: !!ck?.foodComplete }; });
  const use = rows.filter((r) => r.complete).length >= 3 ? rows.filter((r) => r.complete) : rows;
  const avg = (f: (r: typeof rows[number]) => number) => use.reduce((s, r) => s + f(r), 0) / use.length;
  const protOk = use.filter((r) => r.g && r.t.unknown.protein === 0 && r.t.protein >= r.g.protein * 0.9).length;
  const kcalOk = use.filter((r) => r.g && Math.abs(r.t.kcal - r.g.kcal) <= r.g.kcal * 0.1).length;
  const ws = weekStart(c.today);
  const weeks = [0, 1, 2, 3].map((i) => addDays(ws, -7 * i)).reverse().map((w) => {
    const r = use.filter((x) => x.d >= w && x.d <= addDays(w, 6));
    return { w, n: r.length, kcal: r.length ? r.reduce((s, x) => s + x.t.kcal, 0) / r.length : null, protein: r.length ? r.reduce((s, x) => s + x.t.protein, 0) / r.length : null };
  });
  const maxK = Math.max(...use.map((r) => Math.max(r.t.kcal, r.g?.kcal ?? 0)), 1);
  return (
    <Card title="Nutrition" testid="nutrition-analytics">
      <div className="stats3">
        <div><span className="k">Avg calories</span><b data-testid="na-kcal">{fmt(avg((r) => r.t.kcal))}</b><small> / {fmt(goalOn(c.data.goals, c.today)?.kcal)}</small></div>
        <div><span className="k">Avg protein</span><b>{fmt(avg((r) => r.t.protein))}</b><small> g</small></div>
        <div><span className="k">Days logged</span><b>{use.length}</b><small>{use.length !== rows.length ? ' complete' : ''}</small></div>
      </div>
      <div className="stats3">
        <div><span className="k">Protein hit</span><b data-testid="na-protein-days">{protOk}/{use.length}</b><small> days ≥90%</small></div>
        <div><span className="k">Calories on target</span><b>{kcalOk}/{use.length}</b><small> within ±10%</small></div>
        <div><span className="k">Partial days</span><b>{use.filter((r) => r.t.unknown.kcal || r.t.unknown.protein).length}</b><small> missing info</small></div>
      </div>
      <div className="kbars" aria-label="Daily calories vs target">{use.slice(-14).map((r) => (
        <div key={r.d} className="kbar" title={`${r.d}: ${Math.round(r.t.kcal)} kcal`}>
          <i style={{ height: `${(r.t.kcal / maxK) * 100}%` }} className={cx(r.g && Math.abs(r.t.kcal - r.g.kcal) <= r.g.kcal * 0.1 && 'ok')} />
          {r.g && <em style={{ bottom: `${(r.g.kcal / maxK) * 100}%` }} />}<small>{dayName(weekday(r.d)).slice(0, 1)}</small></div>))}</div>
      <table className="tbl"><thead><tr><th>Week of</th><th>Days</th><th>Avg kcal</th><th>Avg protein</th></tr></thead>
        <tbody>{weeks.map((x) => <tr key={x.w}><td>{fmtDate(x.w)}</td><td>{x.n}</td><td>{fmt(x.kcal)}</td><td>{fmt(x.protein)}</td></tr>)}</tbody></table>
      <p className="muted small">{use.length !== rows.length ? 'Averages use days marked complete.' : 'Mark days complete for cleaner averages.'} Missing values are never counted as zero; partial days are flagged. Calorie-change suggestions are in the weekly review below and always need your approval.</p>
    </Card>
  );
}
