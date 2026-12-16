import { useState } from 'react';
import { useApp, uid, type Op } from '../store';
import { Btn, Card, Icon, IconBtn, Seg, Empty, Field, fmt, parseNum, str, copyText, cx, Toggle } from './kit';
import { DateBar, NutritionCard, QuickFavorites } from './Today';
import { AddFoodButtons } from './FoodFlow';
import { fmtDate, fmtClock, addDays } from '../lib/dates';
import { scaleRecipe, shoppingList, MACROS, type Macro } from '../lib/calc';
import { logRecipe, nowTimeFor } from '../actions';
import type { MealEntry, Recipe, RecipeVersion, Food, Ingredient } from '../lib/types';

type MacroForm = Record<Macro, string>;
const blankForm = (): MacroForm => ({ kcal: '', protein: '', carbs: '', fat: '' });

function MacroInputs({ f, set, required = [] }: { f: MacroForm; set: (f: MacroForm) => void; required?: Macro[] }) {
  const L: Record<Macro, string> = { kcal: 'Calories', protein: 'Protein g', carbs: 'Carbs g', fat: 'Fat g' };
  return (
    <div className="grid4">
      {MACROS.map((m) => (
        <label key={m} className="field"><span className="field-l">{L[m]}{required.includes(m) ? '' : ''}</span>
          <input className="inp" inputMode="decimal" aria-label={L[m]} placeholder="?" value={f[m]} data-testid={`mf-${m}`}
            onChange={(e: { target: HTMLInputElement }) => set({ ...f, [m]: e.target.value })} /></label>
      ))}
    </div>
  );
}
const formNums = (f: MacroForm) => ({ kcal: parseNum(f.kcal), protein: parseNum(f.protein), carbs: parseNum(f.carbs), fat: parseNum(f.fat) });
const badForm = (f: MacroForm) => MACROS.some((m) => f[m].trim() !== '' && (parseNum(f[m]) == null || (parseNum(f[m]) as number) < 0));

/* ---------- Edit a logged entry ---------- */
export function EntrySheet({ id }: { id: string }) {
  const c = useApp();
  const e = c.data.meals.find((m) => m.id === id);
  const v = e?.recipeVersionId ? c.data.recipeVersions.find((x) => x.id === e.recipeVersionId) : null;
  const [amount, setAmount] = useState(str(e?.amount ?? 1));
  const [name, setName] = useState(e?.name ?? '');
  const [time, setTime] = useState(e?.time ?? '12:00');
  const [date, setDate] = useState(e?.date ?? c.activeDate);
  const [f, setF] = useState<MacroForm>(() => ({ kcal: str(e?.kcal), protein: str(e?.protein), carbs: str(e?.carbs), fat: str(e?.fat) }));
  const [ask, setAsk] = useState(false);
  if (!e) return <Empty>Entry not found (it may have been deleted).</Empty>;
  const amt = parseNum(amount);
  const onAmount = (s: string) => {
    setAmount(s); const a = parseNum(s);
    if (v && a != null && a > 0) { const m = scaleRecipe(v, a); setF({ kcal: str(m.kcal), protein: str(m.protein), carbs: str(m.carbs), fat: str(m.fat) }); }
    else if (!v && a != null && a > 0 && e.amount > 0) {
      const k = a / e.amount; setF({ kcal: str(e.kcal == null ? null : e.kcal * k), protein: str(e.protein == null ? null : e.protein * k), carbs: str(e.carbs == null ? null : e.carbs * k), fat: str(e.fat == null ? null : e.fat * k) });
    }
  };
  const macrosChanged = () => {
    if (!v || amt == null) return false;
    const m = scaleRecipe(v, amt); const n = formNums(f);
    return MACROS.some((k) => (m[k] == null ? n[k] != null : n[k] == null || Math.abs((n[k] as number) - (m[k] as number)) > 0.01)) || name !== v.name;
  };
  const save = async (alsoRecipe: boolean) => {
    if (amt == null || amt <= 0 || badForm(f)) return;
    const n = formNums(f);
    const upd: MealEntry = { ...e, name: name.trim() || e.name, time, date, amount: amt, ...n, updatedAt: Date.now() };
    const ops: Op[] = [];
    if (alsoRecipe && v) {
      const r = c.data.recipes.find((x) => x.id === v.recipeId)!;
      const per = (x: number | null) => (x == null ? null : x / amt);
      const nv: RecipeVersion = { ...v, id: uid('rv-'), version: v.version + 1, name: upd.name, kcal: per(n.kcal), protein: per(n.protein), carbs: per(n.carbs), fat: per(n.fat), createdAt: Date.now() };
      ops.push({ store: 'recipeVersions', put: nv }, { store: 'recipes', put: { ...r, name: nv.name, currentVersionId: nv.id } });
      upd.recipeVersionId = nv.id;
    }
    ops.push({ store: 'meals', put: upd });
    if (await c.commit(ops, { toast: alsoRecipe ? 'Entry and saved recipe updated' : 'Entry updated', undo: true })) c.closeModal();
  };
  return (
    <div className="sheet-form">
      <Field label="Name"><input className="inp" value={name} aria-label="Name" onChange={(x: { target: HTMLInputElement }) => setName(x.target.value)} /></Field>
      <div className="grid3">
        <Field label={v ? 'Servings' : 'Amount ×'}><input className="inp" inputMode="decimal" aria-label="Amount" value={amount} data-testid="entry-amount" onChange={(x: { target: HTMLInputElement }) => onAmount(x.target.value)} /></Field>
        <Field label="Time"><input className="inp" type="time" aria-label="Time" value={time} onChange={(x: { target: HTMLInputElement }) => setTime(x.target.value)} /></Field>
        <Field label="Date"><input className="inp" type="date" aria-label="Date" value={date} onChange={(x: { target: HTMLInputElement }) => x.target.value && setDate(x.target.value)} /></Field>
      </div>
      <MacroInputs f={f} set={setF} />
      <p className="muted small">Leave a value blank if unknown — it stays unknown and the day shows as partial.</p>
      {(amt == null || amt <= 0) && <p className="err">Amount must be more than 0.</p>}
      {badForm(f) && <p className="err">Macros must be numbers ≥ 0 (or blank).</p>}
      {ask ? (
        <div className="choice" data-testid="entry-scope">
          <p><b>Apply this change to…</b></p>
          <Btn block onClick={() => save(false)} testid="scope-entry">This entry only</Btn>
          <Btn block onClick={() => save(true)} testid="scope-recipe">Also update saved recipe</Btn>
          <p className="muted small">Past entries keep their original nutrition either way.</p>
        </div>
      ) : (
        <div className="row2">
          <Btn kind="danger" onClick={async () => { if (await c.commit([{ store: 'meals', del: e.id }], { toast: `Deleted ${e.name}`, undo: true })) c.closeModal(); }} testid="entry-delete"><Icon name="trash" /> Delete</Btn>
          <Btn kind="primary" block testid="entry-save" onClick={() => (macrosChanged() ? setAsk(true) : save(false))}>Save</Btn>
        </div>
      )}
    </div>
  );
}

/* ---------- Amount picker for a saved meal ---------- */
function AmountSheet({ recipe }: { recipe: Recipe }) {
  const c = useApp();
  const v = c.data.recipeVersions.find((x) => x.id === recipe.currentVersionId)!;
  const [custom, setCustom] = useState('');
  const go = async (a: number) => { if (await logRecipe(c, recipe.id, a)) c.closeModal(); };
  const cn = parseNum(custom);
  return (
    <div className="sheet-form">
      <p className="muted">{v.kcal != null ? `${fmt(v.kcal)} kcal per serving` : 'Calories unknown'} · logs to {fmtDate(c.activeDate, { weekday: true })}</p>
      <div className="grid3">
        <Btn onClick={() => go(0.5)} testid="amt-half">½</Btn>
        <Btn onClick={() => go(1)} testid="amt-one">1</Btn>
        <Btn onClick={() => go(2)} testid="amt-double">2×</Btn>
      </div>
      <div className="row2">
        <input className="inp" inputMode="decimal" placeholder="Custom servings, e.g. 0.75" aria-label="Custom servings" value={custom} onChange={(e: { target: HTMLInputElement }) => setCustom(e.target.value)} data-testid="amt-custom" />
        <Btn kind="primary" disabled={cn == null || cn <= 0} onClick={() => cn && go(cn)} testid="amt-custom-log">Log</Btn>
      </div>
    </div>
  );
}

/* ---------- Manual / label entry ---------- */
function QuickAdd({ initial }: { initial?: Partial<MealEntry> }) {
  const c = useApp();
  const [name, setName] = useState(initial?.name ?? '');
  const [f, setF] = useState<MacroForm>({ kcal: str(initial?.kcal), protein: str(initial?.protein), carbs: str(initial?.carbs), fat: str(initial?.fat) });
  const [saveFood, setSaveFood] = useState(false);
  const n = formNums(f);
  const valid = name.trim() && n.kcal != null && !badForm(f);
  const add = async () => {
    if (!valid) return;
    const e: MealEntry = { id: uid('m-'), date: c.activeDate, time: nowTimeFor(c, c.activeDate), name: name.trim(), source: 'manual', recipeId: null, recipeVersionId: null, foodId: null, amount: 1, ...n, createdAt: Date.now(), updatedAt: Date.now() };
    const ops: Op[] = [{ store: 'meals', put: e }];
    if (saveFood) ops.push({ store: 'foods', put: { id: uid('f-'), name: e.name, basis: 'serving', servingLabel: '1 serving', state: 'n/a', ...n, archived: false, createdAt: Date.now() } as Food });
    if (await c.commit(ops, { toast: `Logged ${e.name}`, undo: true })) c.closeModal();
  };
  return (
    <div className="sheet-form">
      <Field label="What"><input className="inp" autoFocus aria-label="Food name" placeholder="e.g. Chipotle bowl" value={name} onChange={(e: { target: HTMLInputElement }) => setName(e.target.value)} data-testid="qa-name" /></Field>
      <MacroInputs f={f} set={setF} />
      <p className="muted small">Calories alone is fine. Blank macros stay unknown.</p>
      <Toggle checked={saveFood} onChange={setSaveFood} label="Also save to my foods" />
      <Btn kind="primary" block disabled={!valid} onClick={add} testid="qa-save">Log to {fmtDate(c.activeDate)}</Btn>
    </div>
  );
}

function FoodLabelEntry({ food }: { food: Food }) {
  const c = useApp();
  const [amt, setAmt] = useState(food.basis === '100g' ? '100' : '1');
  const a = parseNum(amt);
  const k = a == null ? null : food.basis === '100g' ? a / 100 : a;
  const m = (x: number | null) => (x == null || k == null ? null : x * k);
  const add = async () => {
    if (k == null || k <= 0) return;
    const e: MealEntry = { id: uid('m-'), date: c.activeDate, time: nowTimeFor(c, c.activeDate), name: food.name, source: 'food', recipeId: null, recipeVersionId: null, foodId: food.id,
      amount: k, kcal: m(food.kcal), protein: m(food.protein), carbs: m(food.carbs), fat: m(food.fat), createdAt: Date.now(), updatedAt: Date.now() };
    if (await c.commit([{ store: 'meals', put: e }], { toast: `Logged ${food.name}`, undo: true })) c.closeModal();
  };
  return (
    <div className="sheet-form">
      <p className="muted">Label: {food.basis === '100g' ? 'per 100 g' : `per ${food.servingLabel || 'serving'}`}{food.state !== 'n/a' ? ` · ${food.state}` : ''}</p>
      <Field label={food.basis === '100g' ? 'Grams' : 'Servings'}><input className="inp" inputMode="decimal" aria-label="Amount" value={amt} onChange={(e: { target: HTMLInputElement }) => setAmt(e.target.value)} /></Field>
      <p>{fmt(m(food.kcal))} kcal · P {fmt(m(food.protein), 1)} · C {fmt(m(food.carbs), 1)} · F {fmt(m(food.fat), 1)}</p>
      <Btn kind="primary" block disabled={k == null || k <= 0} onClick={add}>Log</Btn>
    </div>
  );
}

/* ---------- Copy from another date ---------- */
function CopyFrom() {
  const c = useApp();
  const target = c.activeDate;
  const [src, setSrc] = useState(addDays(target, -1));
  const items = c.data.meals.filter((m) => m.date === src).sort((a, b) => (a.time < b.time ? -1 : 1));
  const existing = new Set(c.data.meals.filter((m) => m.date === target).map((m) => m.name.toLowerCase()));
  const [sel, setSel] = useState<Record<string, boolean>>({});
  const isSel = (m: MealEntry) => sel[m.id] ?? !existing.has(m.name.toLowerCase());
  const chosen = items.filter(isSel);
  const go = async () => {
    const ops: Op[] = chosen.map((m) => ({ store: 'meals' as const, put: { ...m, id: uid('m-'), date: target, createdAt: Date.now(), updatedAt: Date.now() } }));
    if (await c.commit(ops, { toast: `Copied ${ops.length} item${ops.length === 1 ? '' : 's'}`, undo: true })) c.closeModal();
  };
  return (
    <div className="sheet-form">
      <Field label="Copy from"><input className="inp" type="date" aria-label="Source date" value={src} onChange={(e: { target: HTMLInputElement }) => { if (e.target.value) { setSrc(e.target.value); setSel({}); } }} /></Field>
      {!items.length ? <Empty>Nothing logged on {fmtDate(src, { weekday: true })}.</Empty> : (
        <ul className="list">{items.map((m) => (
          <li key={m.id}><label className="checkrow">
            <input type="checkbox" checked={isSel(m)} onChange={(e: { target: HTMLInputElement }) => setSel({ ...sel, [m.id]: e.target.checked })} />
            <span><b>{m.name}</b><small>{fmtClock(m.time)} · {fmt(m.kcal)} kcal{existing.has(m.name.toLowerCase()) ? ' · ' : ''}{existing.has(m.name.toLowerCase()) && <em className="warn">possible duplicate — already logged</em>}</small></span>
          </label></li>))}</ul>
      )}
      <Btn kind="primary" block disabled={!chosen.length} onClick={go} testid="copy-from-go">Copy {chosen.length} to {fmtDate(target)}</Btn>
    </div>
  );
}

/* ---------- Log view ---------- */
function LogView() {
  const c = useApp();
  const meals = c.data.meals.filter((m) => m.date === c.activeDate).sort((a, b) => (a.time < b.time ? -1 : 1));
  const favs = c.data.recipes.filter((r) => !r.archived).sort((a, b) => a.order - b.order);
  const recentFoods = [...new Map(c.data.meals.filter((m) => m.date !== c.activeDate && m.source !== 'recipe').sort((a, b) => b.createdAt - a.createdAt).map((m) => [m.name.toLowerCase(), m])).values()].slice(0, 8);
  return (
    <>
      <NutritionCard />
      <AddFoodButtons />
      <p className="sect">Your meals · tap to log one serving</p>
      <QuickFavorites />
      <div className="row3">
        <Btn onClick={() => c.openModal({ title: 'Quick add', body: () => <QuickAdd /> })} testid="quick-add"><Icon name="plus" /> Quick add</Btn>
        <Btn onClick={() => c.openModal({ title: `Copy into ${fmtDate(c.activeDate)}`, body: () => <CopyFrom /> })} testid="copy-from"><Icon name="copy" /> Copy day</Btn>
        <Btn onClick={() => c.openModal({ title: 'Amounts', body: () => <AmountPick /> })} testid="amount-pick">½ · 2× · custom</Btn>
      </div>
      <Card title={`Log · ${fmtDate(c.activeDate, { weekday: true })}`}>
        {!meals.length ? <Empty>Nothing logged yet. Tap a saved meal above — one tap, with undo.</Empty> : (
          <ul className="list" data-testid="meal-list">{meals.map((m) => (
            <li key={m.id}><button type="button" className="rowbtn" onClick={() => c.openModal({ title: 'Edit entry', body: () => <EntrySheet id={m.id} /> })}>
              <span><b>{m.name}</b><small>{fmtClock(m.time)}{m.amount !== 1 ? ` · ×${+m.amount.toFixed(2)}` : ''} · P {m.protein == null ? '?' : fmt(m.protein)} · C {m.carbs == null ? '?' : fmt(m.carbs)} · F {m.fat == null ? '?' : fmt(m.fat)}</small></span>
              <span>{m.kcal == null ? '?' : fmt(m.kcal)} kcal</span>
            </button></li>))}</ul>
        )}
      </Card>
      {recentFoods.length > 0 && <Card title="Recent">
        <div className="chips">{recentFoods.map((m) => (
          <button key={m.id} type="button" className="chip" onClick={() => c.commit([{ store: 'meals', put: { ...m, id: uid('m-'), date: c.activeDate, time: nowTimeFor(c, c.activeDate), createdAt: Date.now(), updatedAt: Date.now() } }], { toast: `Logged ${m.name}`, undo: true })}>
            {m.name} · {fmt(m.kcal)}</button>))}</div>
      </Card>}
      <FoodsCard />
      {favs.length === 0 && <Empty>No saved meals. Add recipes in the Recipes tab.</Empty>}
    </>
  );
}

function AmountPick() {
  const c = useApp();
  const favs = c.data.recipes.filter((r) => !r.archived).sort((a, b) => a.order - b.order);
  return (
    <ul className="list">{favs.map((r) => (
      <li key={r.id}><button type="button" className="rowbtn" data-testid={`amtpick-${r.id}`} onClick={() => c.openModal({ title: r.name, body: () => <AmountSheet recipe={r} /> })}>
        <span><b>{r.name}</b></span><Icon name="right" /></button></li>))}</ul>
  );
}

function FoodsCard() {
  const c = useApp();
  const foods = c.data.foods.filter((f) => !f.archived);
  return (
    <Card title="My foods & labels" action={<Btn small onClick={() => c.openModal({ title: 'New food label', body: () => <FoodEditor /> })} testid="new-food"><Icon name="plus" /> Label</Btn>}>
      {!foods.length ? <Empty>Save nutrition labels per serving or per 100 g.</Empty> : (
        <ul className="list">{foods.map((f) => (
          <li key={f.id} className="row-actions">
            <button type="button" className="rowbtn" onClick={() => c.openModal({ title: f.name, body: () => <FoodLabelEntry food={f} /> })}>
              <span><b>{f.name}</b><small>{f.basis === '100g' ? 'per 100 g' : `per ${f.servingLabel || 'serving'}`}{f.state !== 'n/a' ? ` · ${f.state}` : ''}</small></span><span>{fmt(f.kcal)} kcal</span>
            </button>
            <IconBtn icon="edit" label={`Edit ${f.name}`} onClick={() => c.openModal({ title: 'Edit food', body: () => <FoodEditor food={f} /> })} />
          </li>))}</ul>
      )}
    </Card>
  );
}

function FoodEditor({ food }: { food?: Food }) {
  const c = useApp();
  const [name, setName] = useState(food?.name ?? '');
  const [basis, setBasis] = useState<Food['basis']>(food?.basis ?? 'serving');
  const [label, setLabel] = useState(food?.servingLabel ?? '');
  const [state, setState] = useState<Food['state']>(food?.state ?? 'n/a');
  const [f, setF] = useState<MacroForm>(food ? { kcal: str(food.kcal), protein: str(food.protein), carbs: str(food.carbs), fat: str(food.fat) } : blankForm());
  const save = async () => {
    if (!name.trim() || badForm(f)) return;
    const rec: Food = { id: food?.id ?? uid('f-'), name: name.trim(), basis, servingLabel: label, state, ...formNums(f), archived: false, createdAt: food?.createdAt ?? Date.now() };
    if (await c.commit([{ store: 'foods', put: rec }], { toast: 'Food saved' })) c.closeModal();
  };
  return (
    <div className="sheet-form">
      <Field label="Name"><input className="inp" aria-label="Food name" value={name} onChange={(e: { target: HTMLInputElement }) => setName(e.target.value)} /></Field>
      <Seg label="Label basis" value={basis} onChange={setBasis} options={[{ v: 'serving', l: 'Per serving' }, { v: '100g', l: 'Per 100 g' }]} />
      {basis === 'serving' && <Field label="Serving"><input className="inp" aria-label="Serving label" placeholder="e.g. 1 bar (60 g)" value={label} onChange={(e: { target: HTMLInputElement }) => setLabel(e.target.value)} /></Field>}
      <Seg label="State" value={state} onChange={setState} options={[{ v: 'n/a', l: 'n/a' }, { v: 'raw', l: 'Raw' }, { v: 'cooked', l: 'Cooked' }]} />
      <MacroInputs f={f} set={setF} />
      <div className="row2">
        {food && <Btn kind="danger" onClick={async () => { if (await c.commit([{ store: 'foods', put: { ...food, archived: true } }], { toast: 'Food archived', undo: true })) c.closeModal(); }}>Archive</Btn>}
        <Btn kind="primary" block onClick={save} disabled={!name.trim() || badForm(f)}>Save</Btn>
      </div>
    </div>
  );
}

/* ---------- Recipes ---------- */
const ingToText = (ings: Ingredient[]) => ings.map((i) => [i.qty == null ? '' : str(i.qty), i.unit, i.name].filter(Boolean).join(' ')).join('\n');
const UNITS = ['tbsp', 'tsp', 'cup', 'cups', 'oz', 'fl oz', 'g', 'kg', 'lb', 'ml', 'scoop', 'scoops', 'slice', 'slices', 'can'];
export function parseIngredients(text: string): Ingredient[] {
  return text.split('\n').map((l) => l.trim()).filter(Boolean).map((l) => {
    const m = l.match(/^(\d+(?:[.,]\d+)?|\d+\/\d+|½|¼|¾)\s+(.*)$/);
    if (!m) return { name: l, qty: null, unit: '' };
    const frac: Record<string, number> = { '½': 0.5, '¼': 0.25, '¾': 0.75 };
    const qty = frac[m[1]] ?? (m[1].includes('/') ? Number(m[1].split('/')[0]) / Number(m[1].split('/')[1]) : Number(m[1].replace(',', '.')));
    let rest = m[2]; let unit = '';
    for (const u of [...UNITS].sort((a, b) => b.length - a.length)) if (rest.toLowerCase().startsWith(u + ' ')) { unit = u; rest = rest.slice(u.length + 1); break; }
    return { name: rest.trim(), qty, unit };
  });
}

function RecipeEditor({ recipe }: { recipe?: Recipe }) {
  const c = useApp();
  const v = recipe ? c.data.recipeVersions.find((x) => x.id === recipe.currentVersionId) : undefined;
  const [name, setName] = useState(v?.name ?? '');
  const [time, setTime] = useState(recipe?.time ?? '12:00');
  const [fav, setFav] = useState(recipe?.favorite ?? true);
  const [ings, setIngs] = useState(v ? ingToText(v.ingredients) : '');
  const [yieldS, setYield] = useState(str(v?.batchYield ?? 1));
  const [portion, setPortion] = useState(str(v?.portionGrams ?? null));
  const [mode, setMode] = useState<'serving' | 'batch'>('serving');
  const [f, setF] = useState<MacroForm>(v ? { kcal: str(v.kcal), protein: str(v.protein), carbs: str(v.carbs), fat: str(v.fat) } : blankForm());
  const y = parseNum(yieldS) ?? 1;
  const save = async () => {
    if (!name.trim() || badForm(f) || y <= 0) return;
    const n = formNums(f);
    const per = (x: number | null) => (x == null ? null : mode === 'batch' ? x / y : x);
    const rid = recipe?.id ?? uid('rc-');
    const nv: RecipeVersion = { id: uid('rv-'), recipeId: rid, version: (v?.version ?? 0) + 1, name: name.trim(), ingredients: parseIngredients(ings),
      batchYield: y, portionGrams: parseNum(portion), kcal: per(n.kcal), protein: per(n.protein), carbs: per(n.carbs), fat: per(n.fat), createdAt: Date.now() };
    const r: Recipe = { id: rid, name: nv.name, favorite: fav, time, currentVersionId: nv.id, archived: false, order: recipe?.order ?? c.data.recipes.length, createdAt: recipe?.createdAt ?? Date.now() };
    if (await c.commit([{ store: 'recipeVersions', put: nv }, { store: 'recipes', put: r }], { toast: recipe ? `Saved ${r.name} (v${nv.version}) — past logs unchanged` : `Created ${r.name}` })) c.closeModal();
  };
  return (
    <div className="sheet-form">
      <Field label="Name"><input className="inp" aria-label="Recipe name" value={name} onChange={(e: { target: HTMLInputElement }) => setName(e.target.value)} data-testid="rc-name" /></Field>
      <div className="grid2">
        <Field label="Usual time"><input className="inp" type="time" aria-label="Usual time" value={time} onChange={(e: { target: HTMLInputElement }) => setTime(e.target.value)} /></Field>
        <Field label="Batch yield (servings)"><input className="inp" inputMode="decimal" aria-label="Batch yield" value={yieldS} onChange={(e: { target: HTMLInputElement }) => setYield(e.target.value)} /></Field>
        <Field label="Portion weight (g)"><input className="inp" inputMode="decimal" aria-label="Portion weight" placeholder="optional" value={portion} onChange={(e: { target: HTMLInputElement }) => setPortion(e.target.value)} /></Field>
        <div className="field"><span className="field-l">Show in one-tap favorites</span><Toggle checked={fav} onChange={setFav} label="Favorite" /></div>
      </div>
      <Field label="Ingredients (one per line: qty unit name)" hint="e.g. 1.5 cup cooked rice — used for shopping lists"><textarea className="inp" rows={5} aria-label="Ingredients" value={ings} onChange={(e: { target: HTMLTextAreaElement }) => setIngs(e.target.value)} /></Field>
      <Seg label="Nutrition entered" value={mode} onChange={setMode} options={[{ v: 'serving', l: 'Per serving' }, { v: 'batch', l: 'Whole batch' }]} />
      <MacroInputs f={f} set={setF} />
      <p className="muted small">Approximate values are fine. Unknown macros stay blank; the app never fills them in for you.</p>
      <div className="row2">
        {recipe && <Btn kind="danger" onClick={async () => { if (await c.commit([{ store: 'recipes', put: { ...recipe, archived: true } }], { toast: `Archived ${recipe.name}`, undo: true })) c.closeModal(); }}>Archive</Btn>}
        <Btn kind="primary" block onClick={save} disabled={!name.trim() || badForm(f)} testid="rc-save">Save</Btn>
      </div>
    </div>
  );
}

function RecipesView() {
  const c = useApp();
  const list = c.data.recipes.filter((r) => !r.archived).sort((a, b) => a.order - b.order);
  const archived = c.data.recipes.filter((r) => r.archived);
  const move = (r: Recipe, d: number) => {
    const i = list.indexOf(r); const o = list[i + d]; if (!o) return;
    c.commit([{ store: 'recipes', put: { ...r, order: o.order } }, { store: 'recipes', put: { ...o, order: r.order } }]);
  };
  return (
    <>
      <Btn kind="primary" block onClick={() => c.openModal({ title: 'New recipe', body: () => <RecipeEditor /> })} testid="new-recipe"><Icon name="plus" /> New recipe</Btn>
      <Card>
        <ul className="list">{list.map((r) => {
          const v = c.data.recipeVersions.find((x) => x.id === r.currentVersionId);
          return (
            <li key={r.id} className="row-actions">
              <button type="button" className="rowbtn" onClick={() => c.openModal({ title: 'Edit recipe', body: () => <RecipeEditor recipe={r} /> })} data-testid={`edit-${r.id}`}>
                <span><b>{r.name}{r.favorite ? ' ★' : ''}</b><small>{fmtClock(r.time)} · {v?.ingredients.length ?? 0} ingredients · v{v?.version}</small></span>
                <span>{fmt(v?.kcal)} kcal{v?.protein == null ? ' · P ?' : ` · ${fmt(v.protein)}P`}</span>
              </button>
              <IconBtn icon="up" label={`Move ${r.name} up`} onClick={() => move(r, -1)} />
            </li>
          );
        })}</ul>
      </Card>
      {archived.length > 0 && <Card title="Archived">
        <ul className="list">{archived.map((r) => <li key={r.id} className="row-actions"><span className="grow">{r.name}</span><Btn small onClick={() => c.commit([{ store: 'recipes', put: { ...r, archived: false } }], { toast: 'Restored' })}>Restore</Btn></li>)}</ul>
      </Card>}
    </>
  );
}

/* ---------- Meal prep ---------- */
function PrepView() {
  const c = useApp();
  const recipes = c.data.recipes.filter((r) => !r.archived).sort((a, b) => a.order - b.order);
  const [portions, setPortions] = useState<Record<string, string>>({});
  const [manual, setManual] = useState('');
  const items = [...c.data.shopping].sort((a, b) => a.createdAt - b.createdAt);
  const build = async () => {
    const sel = recipes.map((r) => ({ r, p: parseNum(portions[r.id] ?? '') ?? 0 })).filter((x) => x.p > 0)
      .map((x) => ({ ingredients: c.data.recipeVersions.find((v) => v.id === x.r.currentVersionId)!.ingredients, portions: x.p }));
    const lines = shoppingList(sel);
    const ops: Op[] = c.data.shopping.filter((s) => !s.manual).map((s) => ({ store: 'shopping' as const, del: s.id }));
    lines.forEach((t, i) => ops.push({ store: 'shopping', put: { id: uid('sh-'), text: t, manual: false, checked: false, createdAt: Date.now() + i } }));
    await c.commit(ops, { toast: `Shopping list: ${lines.length} items`, undo: true });
  };
  const text = items.map((s) => `${s.checked ? '[x]' : '[ ]'} ${s.text}`).join('\n');
  return (
    <>
      <Card title="Portions this prep">
        <p className="muted small">How many servings of each meal until the next prep (Sunday / Wednesday)?</p>
        <ul className="list">{recipes.map((r) => (
          <li key={r.id} className="row-actions"><span className="grow">{r.name}</span>
            <input className="inp w5" inputMode="decimal" placeholder="0" aria-label={`${r.name} portions`} value={portions[r.id] ?? ''} data-testid={`prep-${r.id}`}
              onChange={(e: { target: HTMLInputElement }) => setPortions({ ...portions, [r.id]: e.target.value })} /></li>))}</ul>
        <Btn kind="primary" block onClick={build} testid="build-list">Build shopping list</Btn>
      </Card>
      <Card title="Shopping list" action={items.length ? <Btn small onClick={async () => c.toast({ text: (await copyText(text)) ? 'List copied' : 'Copy failed' })}><Icon name="copy" /> Copy</Btn> : null}>
        {!items.length ? <Empty>No items yet. Choose portions above or add items manually.</Empty> : (
          <ul className="list" data-testid="shopping-list">{items.map((s) => (
            <li key={s.id} className="row-actions"><label className="checkrow grow">
              <input type="checkbox" checked={s.checked} onChange={(e: { target: HTMLInputElement }) => c.commit([{ store: 'shopping', put: { ...s, checked: e.target.checked } }])} />
              <span className={cx(s.checked && 'strike')}>{s.text}{s.manual ? ' ·' : ''}{s.manual && <small> manual</small>}</span></label>
              <IconBtn icon="x" label={`Remove ${s.text}`} onClick={() => c.commit([{ store: 'shopping', del: s.id }], { toast: 'Removed', undo: true })} /></li>))}</ul>
        )}
        <form className="row2" onSubmit={(e: { preventDefault(): void }) => { e.preventDefault(); if (manual.trim()) { c.commit([{ store: 'shopping', put: { id: uid('sh-'), text: manual.trim(), manual: true, checked: false, createdAt: Date.now() } }]); setManual(''); } }}>
          <input className="inp" placeholder="Add item" aria-label="Add shopping item" value={manual} onChange={(e: { target: HTMLInputElement }) => setManual(e.target.value)} />
          <Btn type="submit">Add</Btn>
        </form>
        {items.length > 0 && <Btn kind="ghost" small onClick={() => { if (confirm(`Clear all ${items.length} items?`)) c.commit(items.map((s) => ({ store: 'shopping' as const, del: s.id })), { toast: 'List cleared', undo: true }); }}>Clear list</Btn>}
      </Card>
    </>
  );
}

/* ---------- Travel ---------- */
function TravelView() {
  const c = useApp();
  const recent = [...new Map(c.data.meals.filter((m) => m.source === 'manual').sort((a, b) => b.createdAt - a.createdAt).map((m) => [m.name.toLowerCase(), m])).values()].slice(0, 12);
  return (
    <>
      <Btn kind="primary" block onClick={() => c.openModal({ title: 'Restaurant / quick entry', body: () => <QuickAdd /> })} testid="travel-add"><Icon name="plus" /> Quick entry</Btn>
      <Card title="Recent orders">
        {!recent.length ? <Empty>Manual entries you log show up here for one-tap re-logging.</Empty> : (
          <ul className="list">{recent.map((m) => (
            <li key={m.id}><button type="button" className="rowbtn" onClick={() => c.commit([{ store: 'meals', put: { ...m, id: uid('m-'), date: c.activeDate, time: nowTimeFor(c, c.activeDate), createdAt: Date.now(), updatedAt: Date.now() } }], { toast: `Logged ${m.name}`, undo: true })}>
              <span><b>{m.name}</b><small>last {fmtDate(m.date)}</small></span><span>{fmt(m.kcal)} kcal{m.protein != null ? ` · ${fmt(m.protein)}P` : ''}</span></button></li>))}</ul>
        )}
      </Card>
    </>
  );
}

export function Eat() {
  const [seg, setSeg] = useState<'log' | 'recipes' | 'prep' | 'travel'>(() => {
    const s = sessionStorage.getItem('eatTab') as 'prep' | 'recipes' | null; sessionStorage.removeItem('eatTab'); return s ?? 'log';
  });
  return (
    <div className="page" data-testid="page-eat">
      {(seg === 'log' || seg === 'travel') && <DateBar />}
      <Seg label="Eat sections" value={seg} onChange={setSeg} options={[{ v: 'log', l: 'Log' }, { v: 'recipes', l: 'Recipes' }, { v: 'prep', l: 'Meal prep' }, { v: 'travel', l: 'Travel' }]} testid="eat-seg" />
      {seg === 'log' && <LogView />}
      {seg === 'recipes' && <RecipesView />}
      {seg === 'prep' && <PrepView />}
      {seg === 'travel' && <TravelView />}
    </div>
  );
}
