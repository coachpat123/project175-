import { useState, useEffect, useRef } from 'react';
import { useApp, uid, type Op } from '../store';
import { Btn, Card, Icon, Seg, Empty, Field, fmt, parseNum, cx } from './kit';
import { addDays, fmtDate } from '../lib/dates';
import { logRecipe } from '../actions';
import { normUnit, fmtQty, versionOf, isDryMix } from '../lib/plan';
import { MUG_SAFETY } from '../lib/recipes2';
import { traits, storageNote, usage, archivedImportMatches, DAY_SLOTS, CATEGORY_ORDER } from '../lib/library';
import { groceryOps, RecipeEditor2 } from './Nutrition';
import type { Recipe, RecipeVersion, RecipeCategory, RecipePrefs, RecipeSort, RecipeFilter, PlannedMeal, InventoryItem, AppData } from '../lib/types';

export const isMug = (r: Recipe) => !!r.tags?.includes('mug-cake');
const CAT_LABEL: Record<string, string> = { breakfast: 'Breakfast', lunch: 'Lunch', dinner: 'Dinner', snack: 'Snacks', shake: 'Shakes', dessert: 'Desserts' };
const catLabel = (r: Recipe) => (isMug(r) ? 'Mug cake' : CAT_LABEL[r.category ?? ''] ?? 'Uncategorized');

/* ---------- Emoji that matches the food ---------- */
const EMOJI: [RegExp, string][] = [
  [/pancake|waffle/, '🥞'], [/burrito/, '🌯'], [/overnight oats|oatmeal/, '🥣'], [/bagel/, '🥯'], [/steak and eggs/, '🍳'],
  [/avocado egg toast|avocado toast/, '🥑'], [/honey garlic/, '🍯'], [/chipotle/, '🌶️'], [/club|sandwich|sub\b/, '🥪'],
  [/teriyaki/, '🍣'], [/cali chicken/, '🥑'], [/salmon|tuna|fish/, '🐟'], [/buffalo|wrap/, '🫔'], [/taco/, '🌮'], [/pasta|pesto|spaghetti/, '🍝'],
  [/burger|cheeseburger/, '🍔'], [/steak|sirloin/, '🥩'], [/lemon/, '🍋'], [/garlic chicken/, '🧄'], [/nugget/, '🐔'],
  [/cane|tenders|wings/, '🍗'], [/protein balls|energy balls/, '🍡'], [/roll-up|hummus/, '🥙'], [/apple/, '🍎'],
  [/trail mix|almond|nut mix/, '🥜'], [/fruit jerky|fruit leather/, '🥭'], [/strawberr/, '🍓'], [/blueberr/, '🫐'], [/mango|tropical|pineapple/, '🥭'],
  [/cookies and cream|cookies & cream|oreo/, '🍪'], [/birthday/, '🎂'], [/banana bread|banana/, '🍌'], [/cinnamon roll|snickerdoodle|cinnamon/, '🍥'],
  [/lava|brownie|chocolate pb|twix/, '🍫'], [/pudding/, '🍮'], [/ice cream/, '🍨'], [/cookie dough|cookie/, '🍪'], [/mug cake|cake/, '🧁'],
  [/mass shake|peanut butter/, '🥜'], [/protein water|water/, '💧'], [/milk\b(?!.*shake)/, '🥛'], [/goldfish|cracker/, '🐠'], [/shake|smoothie/, '🥤'],
  [/rice|bowl/, '🍚'], [/chicken/, '🍗'], [/egg/, '🍳'], [/potato|fries/, '🍟'], [/salad/, '🥗'], [/pizza/, '🍕'],
];
const CAT_EMOJI: Record<string, string> = { breakfast: '🍳', lunch: '🍱', dinner: '🍽️', snack: '🍎', shake: '🥤', dessert: '🍨' };
export function emojiFor(r: Recipe): string {
  const n = r.name.toLowerCase();
  for (const [re, e] of EMOJI) if (re.test(n)) return e;
  return CAT_EMOJI[r.category ?? ''] ?? '🍽️';
}
const hue = (s: string) => { let h = 0; for (const ch of s) h = (h * 31 + ch.charCodeAt(0)) % 360; return h; };
export function RecipeArt({ r, small }: { r: Recipe; small?: boolean }) {
  const h = hue(r.name);
  return <div className={cx('recipe-art', small && 'small')} style={{ background: `radial-gradient(circle at 30% 20%, hsl(${h} 35% 32%), #15171c 78%)` }} aria-hidden="true"><span>{emojiFor(r)}</span></div>;
}

/* ---------- Library ---------- */

const DEFAULT_PREFS: RecipePrefs = { cat: 'all', sort: 'favorites', filters: [] };
const SORTS: { v: RecipeSort; l: string }[] = [
  { v: 'favorites', l: 'Favorites first' }, { v: 'frequent', l: 'Most eaten' }, { v: 'recent-eaten', l: 'Recently eaten' }, { v: 'recent-added', l: 'Recently added' },
  { v: 'protein', l: 'Highest protein' }, { v: 'kcal-high', l: 'Highest calories' }, { v: 'kcal-low', l: 'Lowest calories' }, { v: 'fastest', l: 'Fastest' }, { v: 'az', l: 'A–Z' },
];
const FILTERS: { v: RecipeFilter; l: string }[] = [
  { v: 'quick5', l: 'Under 5 min' }, { v: 'quick15', l: 'Under 15 min' }, { v: 'highProtein', l: 'High protein (35g+)' }, { v: 'highCal', l: 'High calorie (600+)' },
  { v: 'mealPrep', l: 'Meal prep friendly' }, { v: 'noCook', l: 'No cooking' }, { v: 'dairyFree', l: 'Dairy-free' },
];

// Remembered view settings: applied instantly, saved to your profile in the background.
let prefsCache: RecipePrefs | null = null;
const prefListeners = new Set<(p: RecipePrefs) => void>();
function usePrefs(): [RecipePrefs, (p: Partial<RecipePrefs>) => void] {
  const c = useApp();
  const stored = { ...DEFAULT_PREFS, ...(c.profile.recipePrefs ?? {}) };
  const [local, setLocal] = useState<RecipePrefs>(prefsCache ?? stored);
  useEffect(() => { const f = (p: RecipePrefs) => setLocal(p); prefListeners.add(f); return () => { prefListeners.delete(f); }; }, []);
  const set = (p: Partial<RecipePrefs>) => {
    const next = { ...(prefsCache ?? local), ...p };
    prefsCache = next;
    prefListeners.forEach((f) => f(next));
    const latest = c.latest().profile[0];
    c.commit([{ store: 'profile', put: { ...latest, recipePrefs: next, updatedAt: Date.now() } }]);
  };
  return [local, set];
}

export function filterRecipes(d: AppData, prefs: RecipePrefs, q: string): Recipe[] {
  const use = usage(d.meals);
  const val = (r: Recipe) => versionOf(d, r.id)?.v;
  const inRange = (x: number | null | undefined, r?: [number | null, number | null]) => !r || ((r[0] == null || (x != null && x >= r[0])) && (r[1] == null || (x != null && x <= r[1])));
  const list = d.recipes.filter((r) => {
    if (r.archived) return false;
    if (prefs.cat === 'fav' ? !r.favorite : prefs.cat !== 'all' && r.category !== prefs.cat) return false;
    if (prefs.cat === 'dessert' && prefs.mugOnly && !isMug(r)) return false;
    if (q && !r.name.toLowerCase().includes(q.toLowerCase())) return false;
    const v = val(r);
    if (!inRange(v?.kcal, prefs.kcal) || !inRange(v?.protein, prefs.protein)) return false;
    if (prefs.filters.length) { const t = traits(r, v); if (!prefs.filters.every((f) => t[f] === true)) return false; }
    return true;
  });
  const ci = (r: Recipe) => CATEGORY_ORDER.indexOf(r.category as RecipeCategory);
  const by: Record<RecipeSort, (a: Recipe, b: Recipe) => number> = {
    favorites: (a, b) => Number(b.favorite) - Number(a.favorite) || ci(a) - ci(b) || a.name.localeCompare(b.name),
    frequent: (a, b) => (use.get(b.id)?.count ?? 0) - (use.get(a.id)?.count ?? 0),
    'recent-eaten': (a, b) => (use.get(b.id)?.last ?? '').localeCompare(use.get(a.id)?.last ?? ''),
    'recent-added': (a, b) => b.createdAt - a.createdAt,
    protein: (a, b) => (val(b)?.protein ?? -1) - (val(a)?.protein ?? -1),
    'kcal-high': (a, b) => (val(b)?.kcal ?? -1) - (val(a)?.kcal ?? -1),
    'kcal-low': (a, b) => (val(a)?.kcal ?? 1e9) - (val(b)?.kcal ?? 1e9),
    fastest: (a, b) => (val(a)?.prepMin ?? 999) - (val(b)?.prepMin ?? 999),
    az: (a, b) => a.name.localeCompare(b.name),
  };
  return list.sort((a, b) => by[prefs.sort](a, b) || a.name.localeCompare(b.name));
}

export function RecipeLibrary() {
  const c = useApp();
  const [prefs, setPrefs] = usePrefs();
  const [q, setQ] = useState('');
  const active = c.data.recipes.filter((r) => !r.archived);
  const archived = c.data.recipes.filter((r) => r.archived);
  const list = filterRecipes(c.data, prefs, q);
  const count = (cat: string) => (cat === 'all' ? active.length : cat === 'fav' ? active.filter((r) => r.favorite).length : active.filter((r) => r.category === cat).length);
  const nFilters = prefs.filters.length + (prefs.kcal && (prefs.kcal[0] != null || prefs.kcal[1] != null) ? 1 : 0) + (prefs.protein && (prefs.protein[0] != null || prefs.protein[1] != null) ? 1 : 0);
  const offers = archivedImportMatches(c.data);
  const CATS8 = [{ v: 'all', l: 'All' }, { v: 'fav', l: '★ Favorites' }, ...CATEGORY_ORDER.map((x) => ({ v: x, l: CAT_LABEL[x] }))];
  return (
    <div className="lib" data-testid="recipe-library">
      <div className="lib-head">
        <div><h2>Recipes</h2><small className="muted" data-testid="active-count">{active.length} active</small></div>
        <Btn small kind="primary" onClick={() => c.openModal({ title: 'New recipe', body: () => <RecipeEditor2 preset={prefs.cat === 'dessert' && prefs.mugOnly ? 'mug' : (CATEGORY_ORDER as string[]).includes(prefs.cat) ? prefs.cat as RecipeCategory : undefined} /> })} testid="new-recipe"><Icon name="plus" size={18} /> New</Btn>
      </div>
      <div className="lib-search">
        <input className="inp" type="search" placeholder="Search recipes" aria-label="Search recipes" value={q} onChange={(e: { target: HTMLInputElement }) => setQ(e.target.value)} data-testid="recipe-search" />
        <Btn onClick={() => c.openModal({ title: 'Sort & filter', body: () => <FilterSheet /> })} testid="recipe-filter-btn" className={cx(nFilters > 0 && 'has-badge')}>
          <Icon name="dots" size={18} /> Sort{nFilters ? ` · ${nFilters}` : ''}</Btn>
      </div>
      <div className="catgrid" role="tablist" aria-label="Recipe categories">{CATS8.map((x) => (
        <button key={x.v} type="button" role="tab" aria-selected={prefs.cat === x.v} className={cx('catbtn', prefs.cat === x.v && 'on')} onClick={() => setPrefs({ cat: x.v, mugOnly: false })} data-testid={`cat-${x.v}`}>
          <span>{x.l}</span><small>{count(x.v)}</small></button>))}</div>
      {prefs.cat === 'dessert' && (
        <div className="subchips">
          <button type="button" className={cx('chip', 'tiny', !prefs.mugOnly && 'on')} onClick={() => setPrefs({ mugOnly: false })} data-testid="sub-all">All desserts</button>
          <button type="button" className={cx('chip', 'tiny', !!prefs.mugOnly && 'on')} onClick={() => setPrefs({ mugOnly: true })} data-testid="cat-mug">☕ Mug cakes</button>
        </div>
      )}
      {(prefs.sort !== 'favorites' || nFilters > 0) && (
        <p className="muted small lib-active-filters">{SORTS.find((s) => s.v === prefs.sort)?.l}{prefs.filters.map((f) => ` · ${FILTERS.find((x) => x.v === f)?.l}`).join('')}
          {nFilters > 0 && <button type="button" className="linkbtn inline" onClick={() => setPrefs({ filters: [], kcal: undefined, protein: undefined })} data-testid="clear-filters"> Clear filters</button>}</p>
      )}
      {offers.length > 0 && (
        <div className="notice" data-testid="restore-offer"><span>{offers.length} recipe{offers.length === 1 ? ' is' : 's are'} already in your archive ({offers.slice(0, 2).map((r) => r.name).join(', ')}{offers.length > 2 ? '…' : ''}) — restore instead of adding copies?</span>
          <Btn small onClick={() => c.commit(offers.map((r) => ({ store: 'recipes' as const, put: { ...r, archived: false, archivedAt: null } })), { toast: `Restored ${offers.length}`, undo: true })} testid="restore-offer-btn">Restore</Btn></div>
      )}
      {!list.length ? <Card><Empty>{q || nFilters ? 'No recipes match. Try clearing filters.' : 'No recipes here yet.'}</Empty></Card> : (
        <ul className="rcards" data-testid="recipe-list">{list.map((r) => <RecipeCard key={r.id} r={r} />)}</ul>
      )}
      <Btn block kind="ghost" onClick={() => c.openModal({ title: 'Archived recipes', full: true, body: () => <ArchiveSheet /> })} testid="open-archive">Archived recipes ({archived.length})</Btn>
    </div>
  );
}

function RecipeCard({ r }: { r: Recipe }) {
  const c = useApp();
  const v = versionOf(c.data, r.id)?.v;
  const open = () => c.openModal({ title: r.name, body: () => <RecipeDetail id={r.id} /> });
  return (
    <li className="rcard" data-testid={`recipe-${r.id}`}>
      <button type="button" className="rcard-main" onClick={open} data-testid={`open-${r.id}`}>
        <RecipeArt r={r} small />
        <span className="rcard-text">
          <b>{r.name}</b>
          <small>{catLabel(r)}{v?.prepMin ? ` · ${v.prepMin} min` : ''}{v && v.batchYield > 1 ? ` · makes ${v.batchYield}` : ''}{v?.estimated ? ' · est.' : ''}</small>
          {v?.kcal != null ? <span className="rmacros"><em>{fmt(v.kcal)} kcal</em><i>{fmt(v.protein)}P</i><i>{fmt(v.carbs)}C</i><i>{fmt(v.fat)}F</i></span> : <span className="rmacros"><em>Nutrition unknown</em></span>}
        </span>
      </button>
      <div className="rcard-side">
        <div className="rcard-top">
          <button type="button" className={cx('star', r.favorite && 'on')} aria-label={r.favorite ? `Unfavorite ${r.name}` : `Favorite ${r.name}`} aria-pressed={r.favorite}
            onClick={() => c.commit([{ store: 'recipes', put: { ...r, favorite: !r.favorite } }])} data-testid="card-star">{r.favorite ? '★' : '☆'}</button>
          <button type="button" className="dots" aria-label={`More for ${r.name}`} onClick={() => c.openModal({ title: r.name, body: () => <RecipeMenu id={r.id} /> })} data-testid="card-menu"><Icon name="dots" size={18} /></button>
        </div>
        <button type="button" className="qlog" disabled={v?.kcal == null && !v} onClick={() => logRecipe(c, r.id, 1)} aria-label={`Log ${r.name}`} data-testid="card-log"><Icon name="plus" size={16} /> Log</button>
      </div>
    </li>
  );
}

function RecipeMenu({ id }: { id: string }) {
  const c = useApp();
  const rv = versionOf(c.data, id);
  if (!rv) return <Empty>Recipe not found.</Empty>;
  const { r } = rv;
  const go = (title: string, body: () => unknown) => c.openModal({ title, body });
  return (
    <div className="menu-list" data-testid="recipe-menu">
      <button type="button" onClick={async () => { if (await logRecipe(c, r.id, 1)) c.closeModal(); }}><Icon name="check" size={18} /> Log 1 serving</button>
      <button type="button" onClick={() => go(`Plan ${r.name}`, () => <AddToPlan id={r.id} servings={1} />)} data-testid="menu-plan"><Icon name="cal" size={18} /> Add to meal plan</button>
      <button type="button" onClick={() => go(`Meal prep ${r.name}`, () => <PrepRecipe id={r.id} servings={rv.v.batchYield > 1 ? rv.v.batchYield : 3} />)} data-testid="menu-prep"><Icon name="timer" size={18} /> Meal prep this recipe</button>
      <button type="button" onClick={async () => { await addRecipeToGrocery(c, r.id, 1); c.closeModal(); }} data-testid="menu-grocery"><Icon name="cart" size={18} /> Add to grocery list</button>
      <button type="button" onClick={() => go('Edit recipe', () => <RecipeEditor2 recipe={r} />)}><Icon name="edit" size={18} /> Edit</button>
      <button type="button" onClick={async () => { await duplicateRecipe(c, r.id); c.closeModal(); }} data-testid="menu-duplicate"><Icon name="copy" size={18} /> Duplicate</button>
      <label className="menu-row"><span>Category</span>
        <select className="inp" aria-label="Category" value={r.category ?? ''} onChange={(e: { target: HTMLSelectElement }) => c.commit([{ store: 'recipes', put: { ...r, category: e.target.value as RecipeCategory } }], { toast: `Moved to ${CAT_LABEL[e.target.value]}` })} data-testid="menu-category">
          {CATEGORY_ORDER.map((x) => <option key={x} value={x}>{CAT_LABEL[x]}</option>)}</select></label>
      <button type="button" className="danger" onClick={async () => { if (await archiveRecipes(c, [r.id])) c.closeModal(); }} data-testid="menu-archive"><Icon name="trash" size={18} /> Archive</button>
    </div>
  );
}

function FilterSheet() {
  const c = useApp();
  const [prefs, setPrefs] = usePrefs();
  const [k, setK] = useState({ kmin: prefs.kcal?.[0] ?? '', kmax: prefs.kcal?.[1] ?? '', pmin: prefs.protein?.[0] ?? '', pmax: prefs.protein?.[1] ?? '' } as Record<string, string | number>);
  const toggle = (f: RecipeFilter) => setPrefs({ filters: prefs.filters.includes(f) ? prefs.filters.filter((x) => x !== f) : [...prefs.filters, f] });
  const applyRanges = () => setPrefs({ kcal: [parseNum(String(k.kmin)), parseNum(String(k.kmax))], protein: [parseNum(String(k.pmin)), parseNum(String(k.pmax))] });
  return (
    <div className="sheet-form" data-testid="filter-sheet">
      <p className="sect">Sort by</p>
      <div className="chips wrap">{SORTS.map((s) => <button key={s.v} type="button" className={cx('chip', prefs.sort === s.v && 'on')} onClick={() => setPrefs({ sort: s.v })} data-testid={`sort-${s.v}`}>{s.l}</button>)}</div>
      <p className="sect">Filter</p>
      <div className="chips wrap">{FILTERS.map((f) => <button key={f.v} type="button" className={cx('chip', prefs.filters.includes(f.v) && 'on')} aria-pressed={prefs.filters.includes(f.v)} onClick={() => toggle(f.v)} data-testid={`filter-${f.v}`}>{f.l}</button>)}</div>
      <div className="grid2">
        <Field label="Calories from"><input className="inp" inputMode="numeric" aria-label="Minimum calories" value={k.kmin} onChange={(e: { target: HTMLInputElement }) => setK({ ...k, kmin: e.target.value })} onBlur={applyRanges} data-testid="kcal-min" /></Field>
        <Field label="to"><input className="inp" inputMode="numeric" aria-label="Maximum calories" value={k.kmax} onChange={(e: { target: HTMLInputElement }) => setK({ ...k, kmax: e.target.value })} onBlur={applyRanges} data-testid="kcal-max" /></Field>
        <Field label="Protein from (g)"><input className="inp" inputMode="numeric" aria-label="Minimum protein" value={k.pmin} onChange={(e: { target: HTMLInputElement }) => setK({ ...k, pmin: e.target.value })} onBlur={applyRanges} data-testid="protein-min" /></Field>
        <Field label="to"><input className="inp" inputMode="numeric" aria-label="Maximum protein" value={k.pmax} onChange={(e: { target: HTMLInputElement }) => setK({ ...k, pmax: e.target.value })} onBlur={applyRanges} /></Field>
      </div>
      <div className="row2">
        <Btn onClick={() => { setPrefs({ sort: 'favorites', filters: [], kcal: undefined, protein: undefined }); setK({ kmin: '', kmax: '', pmin: '', pmax: '' }); }}>Reset</Btn>
        <Btn kind="primary" onClick={() => { applyRanges(); c.closeModal(); }} testid="filter-done">Show {filterRecipes(c.data, prefs, '').length} recipes</Btn>
      </div>
    </div>
  );
}

/* ---------- Shared recipe actions ---------- */

export async function addRecipeToGrocery(c: ReturnType<typeof useApp>, recipeId: string, servings: number) {
  const p = c.latest().profile[0];
  const extras = [...(p.groceryExtras ?? []), { recipeId, servings }];
  const d = c.latest();
  const ops: Op[] = [{ store: 'profile', put: { ...p, groceryExtras: extras, updatedAt: Date.now() } }, ...groceryOps({ ...d, profile: [{ ...p, groceryExtras: extras }] })];
  return c.commit(ops, { toast: `Added ${versionOf(d, recipeId)?.r.name ?? 'recipe'} to your grocery list`, undo: true });
}

async function duplicateRecipe(c: ReturnType<typeof useApp>, id: string) {
  const d = c.latest(); const rv = versionOf(d, id); if (!rv) return false;
  const names = new Set(d.recipes.map((r) => r.name.toLowerCase()));
  let name = `${rv.r.name} (copy)`; for (let i = 2; names.has(name.toLowerCase()); i++) name = `${rv.r.name} (copy ${i})`;
  const rid = uid('rc-'), vid = uid('rv-');
  return c.commit([
    { store: 'recipeVersions', put: { ...rv.v, id: vid, recipeId: rid, version: 1, name, createdAt: Date.now() } },
    { store: 'recipes', put: { ...rv.r, id: rid, name, favorite: false, archived: false, archivedAt: null, currentVersionId: vid, createdAt: Date.now() } },
  ], { toast: `Created ${name}`, undo: true });
}

export function archiveRecipes(c: ReturnType<typeof useApp>, ids: string[]) {
  const d = c.latest(); const now = Date.now();
  const rs = d.recipes.filter((r) => ids.includes(r.id));
  return c.commit(rs.map((r) => ({ store: 'recipes' as const, put: { ...r, archived: true, archivedAt: now } })), { toast: rs.length === 1 ? `Archived ${rs[0].name}` : `Archived ${rs.length} recipes`, undo: true });
}

/* ---------- Detail ---------- */

const MULTS = [0.5, 1, 2, 3, 5, 7];
const multLabel = (n: number) => (n === 0.5 ? '½' : String(n));

export function RecipeDetail({ id }: { id: string }) {
  const c = useApp();
  const rv = versionOf(c.data, id);
  const [servings, setServings] = useState(1);
  const [custom, setCustom] = useState('');
  const [have, setHave] = useState<Set<number>>(new Set());
  const [cooking, setCooking] = useState(false);
  if (!rv) return <Empty>Recipe not found.</Empty>;
  const { r, v } = rv;
  const yieldN = v.batchYield || 1;
  const k = servings / yieldN;
  if (cooking) return <CookMode r={r} v={v} scale={k} onExit={() => setCooking(false)} />;
  const plannedTonight = c.data.plan.find((p) => p.date === c.today && p.slot === 'Dessert' && !p.mealId);
  const logAmt = servings <= 2 ? servings : 1;
  const tot = (x: number | null) => (x == null ? null : x * servings);
  return (
    <div className="sheet-form" data-testid="recipe-detail">
      <RecipeArt r={r} />
      <p className="muted small">{catLabel(r)}{v.prepMin ? ` · ${v.prepMin} min` : ''}{yieldN > 1 ? ` · recipe makes ${yieldN} servings` : ' · 1 serving'}</p>
      <div className="macro-strip"><span><b>{fmt(v.kcal)}</b><small>kcal</small></span><span><b>{fmt(v.protein, 1)}</b><small>protein</small></span><span><b>{fmt(v.carbs, 1)}</b><small>carbs</small></span><span><b>{fmt(v.fat, 1)}</b><small>fat</small></span></div>
      <p className="muted small">Per serving{v.estimated ? ' · estimated from typical ingredient values — link an ingredient to your own label in Edit to make it exact' : v.kcal != null ? '' : ''}{v.kcal == null ? ' · nutrition unknown — add it in Edit' : ''}.</p>
      <Btn kind="primary" block onClick={async () => { if (await logRecipe(c, r.id, logAmt, c.activeDate)) c.closeModal(); }} testid="detail-log">Log {multLabel(logAmt)} serving{logAmt === 1 ? '' : 's'} · {fmt(v.kcal == null ? null : v.kcal * logAmt)} kcal</Btn>
      {r.category === 'dessert' && plannedTonight && plannedTonight.recipeId !== r.id &&
        <Btn block onClick={async () => { if (await c.commit([{ store: 'plan', put: { ...plannedTonight, recipeId: r.id } }], { toast: `Tonight's dessert is now ${r.name}`, undo: true })) c.closeModal(); }} testid="detail-swap-tonight">
          Swap for tonight's {versionOf(c.data, plannedTonight.recipeId)?.r.name ?? 'dessert'}</Btn>}
      <Field label="Servings">
        <div className="chips mults">{MULTS.map((n) => <button key={n} type="button" className={cx('chip', servings === n && 'on')} onClick={() => { setServings(n); setCustom(''); }} data-testid={`mult-${n}`}>{multLabel(n)}</button>)}
          <input className="inp w5" inputMode="decimal" placeholder="other" aria-label="Custom servings" value={custom} onChange={(e: { target: HTMLInputElement }) => { setCustom(e.target.value); const n = parseNum(e.target.value); if (n && n > 0) setServings(n); }} data-testid="mult-custom" /></div>
      </Field>
      {servings !== 1 && v.kcal != null && <p className="muted small" data-testid="mult-total">{multLabel(servings)} servings: {fmt(tot(v.kcal))} kcal · {fmt(tot(v.protein))} g protein · {fmt(tot(v.carbs))} g carbs · {fmt(tot(v.fat))} g fat</p>}
      {v.ingredients.length > 0 && <><p className="sect">Ingredients</p><ul className="list compact" data-testid="recipe-ings">{v.ingredients.map((i, n) => (
        <li key={n}><label className="checkrow grow">
          <input type="checkbox" checked={have.has(n)} onChange={() => { const s2 = new Set(have); if (s2.has(n)) s2.delete(n); else s2.add(n); setHave(s2); }} aria-label={`Have ${i.name}`} />
          <span className={cx(have.has(n) && 'strike')}>{i.qty != null ? (() => { const [u, q] = normUnit(i.unit, i.qty * k); return <b>{fmtQty(q)} {u} </b>; })() : null}{i.name}{i.foodId ? '' : <small className="muted"> · no nutrition</small>}</span></label></li>))}</ul></>}
      {v.instructions && <Btn block onClick={() => setCooking(true)} testid="detail-cook"><Icon name="play" size={18} /> Cook step by step</Btn>}
      {v.instructions && <><p className="sect">Instructions</p><ol className="steps">{v.instructions.split('\n').map((x) => x.replace(/^\s*\d+[.)]\s*/, '').trim()).filter(Boolean).map((x, i) => <li key={i}>{x}</li>)}</ol></>}
      <p className="sect">Meal prep &amp; storage</p>
      <p className="notice small" data-testid={isMug(r) ? 'mug-safety' : 'storage-note'}>{storageNote(r, v)}</p>
      <div className="grid2 actions-grid">
        <Btn onClick={() => c.openModal({ title: `Meal prep ${r.name}`, body: () => <PrepRecipe id={r.id} servings={servings > 1 ? servings : yieldN > 1 ? yieldN : 3} /> })} testid="detail-prep"><Icon name="timer" size={18} /> Meal prep this</Btn>
        <Btn onClick={() => c.openModal({ title: `Plan ${r.name}`, body: () => <AddToPlan id={r.id} servings={servings} /> })} testid="detail-plan"><Icon name="cal" size={18} /> Add to plan</Btn>
        <Btn onClick={() => addRecipeToGrocery(c, r.id, servings)} disabled={!v.ingredients.length} testid="detail-grocery"><Icon name="cart" size={18} /> Grocery list</Btn>
        <Btn onClick={() => c.commit([{ store: 'recipes', put: { ...r, favorite: !r.favorite } }], { toast: r.favorite ? 'Removed from favorites' : 'Added to favorites' })} testid="detail-fav">{r.favorite ? '★ Favorite' : '☆ Favorite'}</Btn>
        <Btn onClick={() => c.openModal({ title: 'Edit recipe', body: () => <RecipeEditor2 recipe={r} /> })} testid="detail-edit"><Icon name="edit" size={18} /> Edit</Btn>
        <Btn onClick={async () => { if (await duplicateRecipe(c, r.id)) c.closeModal(); }} testid="detail-duplicate"><Icon name="copy" size={18} /> Duplicate</Btn>
      </div>
      <Btn kind="danger" block onClick={async () => { if (await archiveRecipes(c, [r.id])) c.closeModal(); }} testid="detail-archive">Archive recipe</Btn>
      {isMug(r) && <p className="muted small">{MUG_SAFETY}</p>}
    </div>
  );
}

/* ---------- Add to meal plan ---------- */

function AddToPlan({ id, servings }: { id: string; servings: number }) {
  const c = useApp();
  const rv = versionOf(c.data, id);
  const def = DAY_SLOTS.find((s) => s.cat === rv?.r.category) ?? DAY_SLOTS[3];
  const [date, setDate] = useState(c.activeDate >= c.today ? c.activeDate : c.today);
  const [slot, setSlot] = useState(def.slot);
  const [serv, setServ] = useState(String(servings > 2 ? 1 : servings));
  const days = Array.from({ length: 7 }, (_, i) => addDays(c.today, i));
  const add = async () => {
    const s = DAY_SLOTS.find((x) => x.slot === slot) ?? def;
    const p: PlannedMeal = { id: uid('pl-'), date, slot: s.slot, time: s.time, recipeId: id, servings: parseNum(serv) ?? 1, mealId: null, createdAt: Date.now() };
    if (await c.commit([{ store: 'plan', put: p }], { toast: `Planned for ${fmtDate(date, { weekday: true })}`, undo: true })) c.closeModal();
  };
  return (
    <div className="sheet-form" data-testid="add-to-plan">
      <Field label="Day"><div className="chips wrap">{days.map((d) => <button key={d} type="button" className={cx('chip', date === d && 'on')} onClick={() => setDate(d)}>{d === c.today ? 'Today' : fmtDate(d, { weekday: true })}</button>)}</div></Field>
      <div className="grid2">
        <Field label="Meal"><select className="inp" aria-label="Meal slot" value={slot} onChange={(e: { target: HTMLSelectElement }) => setSlot(e.target.value)}>{DAY_SLOTS.map((s) => <option key={s.slot}>{s.slot}</option>)}</select></Field>
        <Field label="Servings"><input className="inp" inputMode="decimal" aria-label="Servings" value={serv} onChange={(e: { target: HTMLInputElement }) => setServ(e.target.value)} /></Field>
      </div>
      <Btn kind="primary" block onClick={add} testid="plan-add-confirm">Add to plan</Btn>
    </div>
  );
}

/* ---------- Meal prep a recipe ---------- */

export function PrepRecipe({ id, servings }: { id: string; servings: number }) {
  const c = useApp();
  const rv = versionOf(c.data, id);
  const dry = isDryMix(rv?.v);
  const [n, setN] = useState(String(servings));
  const [date, setDate] = useState(c.today);
  const total = Math.max(0, parseNum(n) ?? 0);
  const [fridge, setFridge] = useState<string | null>(null);
  const fr = dry ? 0 : fridge == null ? Math.min(3, total) : Math.max(0, Math.min(total, parseNum(fridge) ?? 0));
  const fz = dry ? 0 : total - fr;
  const [grocery, setGrocery] = useState(false);
  if (!rv) return <Empty>Recipe not found.</Empty>;
  const fresh = rv.r.category === 'shake';
  const save = async () => {
    if (total <= 0) return;
    const now = Date.now();
    const mk = (storage: InventoryItem['storage'], portions: number): Op => ({ store: 'inventory', put: { id: uid('inv-'), recipeId: id, name: dry ? `${rv.r.name} — dry mix` : rv.r.name, portions, total: portions, preparedDate: date, storage, createdAt: now, updatedAt: now } as InventoryItem });
    const ops: Op[] = dry ? [mk('pantry', total)] : [...(fr > 0 ? [mk('fridge', fr)] : []), ...(fz > 0 ? [mk('freezer', fz)] : [])];
    if (!(await c.commit(ops, { toast: `Prepped ${total} × ${rv.r.name} — nothing logged as eaten`, undo: true }))) return;
    if (grocery) await addRecipeToGrocery(c, id, total);
    c.closeModal();
  };
  return (
    <div className="sheet-form" data-testid="prep-recipe">
      {fresh && <p className="notice small">Shakes are best blended fresh — prepping here tracks frozen smoothie packs.</p>}
      <div className="grid2">
        <Field label="Portions to prepare"><input className="inp" inputMode="decimal" aria-label="Portions to prepare" value={n} onChange={(e: { target: HTMLInputElement }) => setN(e.target.value)} data-testid="prep-portions" /></Field>
        <Field label="Prep date"><input className="inp" type="date" aria-label="Prep date" value={date} onChange={(e: { target: HTMLInputElement }) => setDate(e.target.value || c.today)} /></Field>
      </div>
      {dry ? <p className="muted small">Dry-mix containers go in the pantry. Add the wet ingredients right before cooking.</p> : (
        <div className="grid2">
          <Field label="Fridge"><input className="inp" inputMode="numeric" aria-label="Fridge portions" value={fridge ?? String(fr)} onChange={(e: { target: HTMLInputElement }) => setFridge(e.target.value)} data-testid="prep-fridge" /></Field>
          <Field label="Freezer"><input className="inp" readOnly aria-label="Freezer portions" value={String(+fz.toFixed(2))} data-testid="prep-freezer" /></Field>
        </div>
      )}
      <p className="notice small">{storageNote(rv.r, rv.v)}</p>
      <label className="checkrow"><input type="checkbox" checked={grocery} onChange={(e: { target: HTMLInputElement }) => setGrocery(e.target.checked)} data-testid="prep-grocery" /> <span>Add ingredients for {total || 0} portions to my grocery list</span></label>
      <Btn kind="primary" block disabled={total <= 0} onClick={save} testid="prep-save">Save prep</Btn>
      <p className="muted small">Preparing never counts as eating. Portions come off automatically when you log the meal.</p>
    </div>
  );
}

/* ---------- Archive ---------- */

function ArchiveSheet() {
  const c = useApp();
  const [q, setQ] = useState('');
  const [sort, setSort] = useState<'date' | 'az'>('date');
  const [sel, setSel] = useState<Set<string>>(new Set());
  const [open, setOpen] = useState<Set<string>>(new Set());
  const all = c.data.recipes.filter((r) => r.archived);
  const list = all.filter((r) => r.name.toLowerCase().includes(q.toLowerCase()))
    .sort((a, b) => (sort === 'az' ? a.name.localeCompare(b.name) : (b.archivedAt ?? 0) - (a.archivedAt ?? 0) || a.name.localeCompare(b.name)));
  const groups = [...CATEGORY_ORDER, ''].map((cat) => ({ cat, items: list.filter((r) => (r.category ?? '') === cat) })).filter((g) => g.items.length);
  const toggle = (id: string) => { const s = new Set(sel); if (s.has(id)) s.delete(id); else s.add(id); setSel(s); };
  const restore = async (ids: string[]) => {
    const d = c.latest();
    const activeNames = new Set(d.recipes.filter((r) => !r.archived).map((r) => r.name.trim().toLowerCase()));
    const ops: Op[] = []; let skipped = 0;
    for (const r of d.recipes.filter((x) => ids.includes(x.id))) {
      if (activeNames.has(r.name.trim().toLowerCase())) { skipped++; continue; } // never two active copies
      activeNames.add(r.name.trim().toLowerCase());
      ops.push({ store: 'recipes', put: { ...r, archived: false, archivedAt: null } });
    }
    if (ops.length) await c.commit(ops, { toast: `Restored ${ops.length} recipe${ops.length === 1 ? '' : 's'}${skipped ? ` · ${skipped} already active` : ''}`, undo: true });
    else if (skipped) c.toast({ text: 'Already in your active recipes' });
    setSel(new Set());
  };
  const del = async (ids: string[]) => {
    const d = c.latest();
    const rs = d.recipes.filter((r) => ids.includes(r.id));
    if (!rs.length || !confirm(`Permanently delete ${rs.length} recipe${rs.length === 1 ? '' : 's'}? This can't be undone from the archive. Your past logs keep their original nutrition.`)) return;
    const ops: Op[] = rs.map((r) => ({ store: 'recipes' as const, del: r.id }));
    // Remove future, not-yet-eaten planned meals that used them; logged meals are untouched.
    for (const p of d.plan) if (ids.includes(p.recipeId) && !p.mealId) ops.push({ store: 'plan', del: p.id });
    await c.commit(ops, { toast: `Deleted ${rs.length} recipe${rs.length === 1 ? '' : 's'}`, undo: true });
    setSel(new Set());
  };
  return (
    <div className="sheet-form archive" data-testid="archive-sheet">
      <Btn small kind="ghost" onClick={c.closeModal} testid="archive-back"><Icon name="left" size={18} /> Back to recipes</Btn>
      <input className="inp" type="search" placeholder={`Search ${all.length} archived`} aria-label="Search archived recipes" value={q} onChange={(e: { target: HTMLInputElement }) => setQ(e.target.value)} data-testid="archive-search" />
      <Seg label="Sort archived" value={sort} onChange={setSort} options={[{ v: 'date', l: 'Date archived' }, { v: 'az', l: 'A–Z' }]} testid="archive-sort" />
      {!all.length ? <Empty>Nothing archived.</Empty> : !list.length ? <Empty>No archived recipes match.</Empty> : groups.map((g) => {
        const isOpen = open.has(g.cat) || !!q;
        return (
          <section key={g.cat} className="arch-group" data-testid={`arch-group-${g.cat || 'none'}`}>
            <button type="button" className="arch-head" aria-expanded={isOpen} onClick={() => { const s = new Set(open); if (s.has(g.cat)) s.delete(g.cat); else s.add(g.cat); setOpen(s); }}>
              <span>{CAT_LABEL[g.cat] ?? 'Uncategorized'} <small>({g.items.length})</small></span><Icon name={isOpen ? 'up' : 'down'} size={18} /></button>
            {isOpen && <ul className="list">{g.items.map((r) => { const v = versionOf(c.data, r.id)?.v; return (
              <li key={r.id} className="row-actions" data-testid={`arch-${r.id}`}>
                <input type="checkbox" checked={sel.has(r.id)} onChange={() => toggle(r.id)} aria-label={`Select ${r.name}`} data-testid="arch-select" />
                <span className="grow"><b>{r.name}</b><small> · {fmt(v?.kcal)} kcal · {fmt(v?.protein)} g P{r.archivedAt ? ` · archived ${fmtDate(new Date(r.archivedAt).toISOString().slice(0, 10))}` : ''}</small></span>
                <Btn small onClick={() => restore([r.id])} testid="arch-restore">Restore</Btn>
              </li>); })}</ul>}
          </section>
        );
      })}
      {sel.size > 0 ? (
        <div className="arch-bar" data-testid="arch-bar">
          <span>{sel.size} selected</span>
          <Btn small onClick={() => restore([...sel])} testid="arch-restore-sel">Restore</Btn>
          <Btn small kind="danger" onClick={() => del([...sel])} testid="arch-delete-sel">Delete</Btn>
        </div>
      ) : all.length > 0 && (
        <Btn block onClick={() => { if (confirm(`Restore all ${all.length} archived recipes?`)) restore(all.map((r) => r.id)); }} testid="arch-restore-all">Restore all ({all.length})</Btn>
      )}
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

