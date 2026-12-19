import { Summit } from './Studio';
import { useState } from 'react';
import { useApp, uid, type Op } from '../store';
import { Btn, Field, Seg, Icon, cx, parseNum, fmt } from './kit';
import { TEMPLATES, dayOptions, estimateTargets, REST_DAY, type GoalType, type ProgramTemplate } from '../lib/templates';
import { goalOn, carbsFor } from '../lib/calc';
import { dayName } from '../lib/dates';
import { programChange, newGoal } from '../actions';
import { AuthSheet } from './Account';
import { libFavoriteRecords, POPULAR_FOODS } from './FoodFlow';
import { FOOD_LIBRARY, defaultPortion, amountLabel, macrosForGrams } from '../lib/foodlib';
import type { DayPlan, Recipe, RecipeVersion, Supplement } from '../lib/types';

const STEPS = ['Welcome', 'About you', 'Targets', 'Program', 'Your week', 'Foods', 'Supplements'];
const WEEK = [1, 2, 3, 4, 5, 6, 0];

export function Onboarding() {
  const c = useApp();
  const p = c.profile;
  const fresh = !c.data.sessions.length && !c.data.meals.length && !c.data.checkins.length;
  const [step, setStep] = useState(0);
  const [busy, setBusy] = useState(false);

  // About you
  const [name, setName] = useState(fresh ? '' : p.name);
  const [sex, setSex] = useState<'male' | 'female'>(p.sex ?? 'male');
  const [age, setAge] = useState(fresh ? '' : String(p.age));
  const [ft, setFt] = useState(fresh ? '' : String(Math.floor(p.heightIn / 12)));
  const [inch, setInch] = useState(fresh ? '' : String(+(p.heightIn % 12).toFixed(1)));
  const [weight, setWeight] = useState(fresh ? '' : String(p.startWeight));
  const [goalW, setGoalW] = useState(fresh ? '' : String(p.goalWeight));
  const [goalType, setGoalType] = useState<GoalType>(p.goalType ?? 'gain');
  const heightIn = (parseNum(ft) ?? 0) * 12 + (parseNum(inch) ?? 0);
  const aboutOk = name.trim() !== '' && (parseNum(age) ?? 0) > 12 && heightIn > 48 && (parseNum(weight) ?? 0) > 70 && (parseNum(goalW) ?? 0) > 70;

  // Targets
  const [liftDays, setLiftDays] = useState(4);
  const [t, setT] = useState<{ kcal: string; protein: string; fat: string; min: string; max: string } | null>(null);
  const est = estimateTargets({ sex, age: parseNum(age) ?? 0, heightIn, weightLb: parseNum(weight) ?? 0, goal: goalType, liftDays });
  const tv = t ?? (est ? { kcal: String(est.kcal), protein: String(est.protein), fat: String(est.fat), min: String(est.paceMin), max: String(est.paceMax) } : { kcal: '', protein: '', fat: '', min: '', max: '' });
  const carbs = carbsFor(parseNum(tv.kcal) ?? 0, parseNum(tv.protein) ?? 0, parseNum(tv.fat) ?? 0);
  const targetsOk = carbs != null && (parseNum(tv.min) ?? -1) >= 0 && (parseNum(tv.max) ?? -1) >= (parseNum(tv.min) ?? 0);

  // Program + week
  const [tpl, setTpl] = useState<ProgramTemplate | null>(null);
  const [week, setWeek] = useState<Record<string, DayPlan> | null>(null);
  const chooseTpl = (x: ProgramTemplate) => { setTpl(x); setWeek(JSON.parse(JSON.stringify(x.days))); setLiftDays(Object.values(x.days).filter((d) => d.type === 'lift').length); };

  // Foods
  const recipes = [...c.data.recipes].filter((r) => !r.archived && !r.tags?.length).sort((a, b) => a.order - b.order);
  const [libPicks, setLibPicks] = useState<Record<string, boolean>>({});
  const [foods, setFoods] = useState<Record<string, boolean>>(() => Object.fromEntries(recipes.map((r) => [r.id, fresh ? false : r.favorite && !r.archived])));
  const [customFoods, setCustomFoods] = useState<{ name: string; kcal: number; protein: number | null }[]>([]);
  const [cf, setCf] = useState({ name: '', kcal: '', protein: '' });

  // Supplements
  const supps = [...c.data.supplements].sort((a, b) => a.order - b.order);
  const [sup, setSup] = useState<Record<string, boolean>>(() => Object.fromEntries(supps.map((s) => [s.id, fresh ? false : !s.archived])));
  const [customSupp, setCustomSupp] = useState('');

  const skip = () => c.commit([{ store: 'meta', put: { key: 'onboarding', value: 'done' } }]);

  const finish = async () => {
    if (busy) return; setBusy(true);
    const now = Date.now();
    const ops: Op[] = [];
    ops.push({ store: 'profile', put: { ...p, name: name.trim(), sex, age: parseNum(age)!, heightIn, startWeight: parseNum(weight)!, goalWeight: parseNum(goalW)!, goalType, cycleStart: c.today, updatedAt: now } });
    const g = goalOn(c.data.goals, c.today)!;
    const goalPatch = { kcal: parseNum(tv.kcal)!, protein: parseNum(tv.protein)!, fat: parseNum(tv.fat)!, carbs: carbs!, weeklyGainMin: goalType === 'lose' ? -parseNum(tv.max)! : parseNum(tv.min)!, weeklyGainMax: goalType === 'lose' ? -parseNum(tv.min)! : parseNum(tv.max)!, note: 'Set up in onboarding' };
    ops.push(fresh ? { store: 'goals', put: { ...g, ...goalPatch, createdAt: now } } : { store: 'goals', put: newGoal(g, goalPatch, c.today) });
    if (week) {
      if (fresh) {
        const prog = c.data.programs.find((x) => x.id === 'prog-seed') ?? c.data.programs[0];
        ops.push({ store: 'programs', put: { ...prog, days: week, note: `Set up: ${tpl?.name ?? 'custom'}`, createdAt: now } });
        for (const o of c.data.overrides) ops.push({ store: 'overrides', del: o.id });
      } else ops.push(programChange(c, c.today, (pv) => { pv.days = week; }, `Set up: ${tpl?.name ?? 'custom'}`));
    }
    for (const r of recipes) {
      const on = !!foods[r.id];
      if (on !== (r.favorite && !r.archived)) ops.push({ store: 'recipes', put: { ...r, favorite: on, archived: !on, archivedAt: on ? null : now } as Recipe });
    }
    ops.push(...libFavoriteRecords(Object.keys(libPicks).filter((k) => libPicks[k]), now));
    customFoods.forEach((f, i) => {
      const rid = uid('rc-'), vid = uid('rv-');
      ops.push({ store: 'recipeVersions', put: { id: vid, recipeId: rid, version: 1, name: f.name, ingredients: [], batchYield: 1, portionGrams: null, kcal: f.kcal, protein: f.protein, carbs: null, fat: null, createdAt: now } as RecipeVersion });
      ops.push({ store: 'recipes', put: { id: rid, name: f.name, favorite: true, time: '12:00', currentVersionId: vid, archived: false, order: -200 + i, createdAt: now } as Recipe });
    });
    for (const s of supps) { const on = !!sup[s.id]; if (on === s.archived) ops.push({ store: 'supplements', put: { ...s, archived: !on } }); }
    if (customSupp.trim()) for (const [i, n] of customSupp.split(',').map((x) => x.trim()).filter(Boolean).entries())
      ops.push({ store: 'supplements', put: { id: uid('sp-'), name: n, dose: '', unit: '', time: '', caffeine: '', notes: '', archived: false, order: 100 + i, createdAt: now } as Supplement });
    ops.push({ store: 'meta', put: { key: 'onboarding', value: 'done' } });
    const ok = await c.commit(ops);
    setBusy(false);
    if (ok) { c.setTab('today'); c.toast({ text: `You're set, ${name.trim()}. Everything is editable in Plan.` }); }
  };

  const canNext = [true, aboutOk, targetsOk, !!tpl, !!week, true, true][step];
  const next = () => (step === STEPS.length - 1 ? finish() : setStep(step + 1));
  const inp = (label: string, v: string, set: (s: string) => void, opts: { mode?: string; ph?: string; tid?: string } = {}) => (
    <Field label={label}><input className="inp" inputMode={opts.mode ?? 'decimal'} aria-label={label} placeholder={opts.ph} value={v} data-testid={opts.tid}
      onChange={(e: { target: HTMLInputElement }) => set(e.target.value)} /></Field>
  );

  return (
    <div className="onb" data-testid="onboarding">
      <header className="onb-h">
        <div className="onb-dots" aria-label={`Step ${step + 1} of ${STEPS.length}`}>{STEPS.map((s, i) => <i key={s} className={cx(i <= step && 'on')} />)}</div>
        {step > 0 && <span className="k">{STEPS[step]}</span>}
      </header>

      <main className="onb-b">
        {step === 0 && (
          <div className="onb-hero">
            <div className="welcome-art"><Summit /><strong>Crypto<span>Fit</span></strong></div>
            <h1>{fresh ? 'Welcome' : 'Set up again'}</h1>
            <p>Set your goals, pick a training plan and save your favorite meals in about two minutes.</p>
            <ul className="onb-points">
              <li><Icon name="check" size={18} /> Your data stays on this phone. No account, no ads.</li>
              <li><Icon name="check" size={18} /> Log a set or a meal with one tap.</li>
              <li><Icon name="check" size={18} /> Change anything later in Plan.</li>
            </ul>
            <Btn kind="ghost" onClick={() => c.openModal({ title: 'Sign in', body: () => <AuthSheet /> })} testid="ob-signin">Already have an account? Sign in</Btn>
          </div>
        )}

        {step === 1 && (
          <div className="sheet-form">
            <h2>About you</h2>
            <Field label="First name"><input className="inp" aria-label="First name" value={name} autoComplete="given-name" onChange={(e: { target: HTMLInputElement }) => setName(e.target.value)} data-testid="ob-name" /></Field>
            <Field label="Sex (for the calorie estimate)"><Seg label="Sex" value={sex} onChange={setSex} options={[{ v: 'male', l: 'Male' }, { v: 'female', l: 'Female' }]} /></Field>
            <div className="grid3">
              {inp('Age', age, setAge, { mode: 'numeric', tid: 'ob-age' })}
              {inp('Height ft', ft, setFt, { mode: 'numeric', ph: '5', tid: 'ob-ft' })}
              {inp('in', inch, setInch, { ph: '10', tid: 'ob-in' })}
            </div>
            <div className="grid2">
              {inp('Current weight (lb)', weight, (v) => { setWeight(v); setT(null); }, { tid: 'ob-weight' })}
              {inp('Goal weight (lb)', goalW, (v) => { setGoalW(v); const a = parseNum(weight), b = parseNum(v); if (a && b) setGoalType(b > a + 1 ? 'gain' : b < a - 1 ? 'lose' : 'maintain'); setT(null); }, { tid: 'ob-goal' })}
            </div>
            <Field label="Goal"><Seg label="Goal" value={goalType} onChange={(g) => { setGoalType(g); setT(null); }} options={[{ v: 'gain', l: 'Build / gain' }, { v: 'maintain', l: 'Maintain' }, { v: 'lose', l: 'Lose fat' }]} /></Field>
          </div>
        )}

        {step === 2 && (
          <div className="sheet-form">
            <h2>Daily targets</h2>
            <Field label="Lifting days per week"><Seg label="Lifting days" value={String(liftDays)} onChange={(v) => { setLiftDays(Number(v)); setT(null); }} options={['2', '3', '4', '5', '6'].map((v) => ({ v, l: v }))} /></Field>
            {est && <p className="muted small">Estimated maintenance ≈ {fmt(est.maintenance)} kcal/day. {goalType === 'gain' ? 'Starting at about +350 for slow, lean gains.' : goalType === 'lose' ? 'Starting at about −450 for steady fat loss.' : 'Starting at maintenance.'} It's a starting point — the weekly review shows how your weight actually responds.</p>}
            <div className="grid3">
              {inp('Calories', tv.kcal, (v) => setT({ ...tv, kcal: v }), { mode: 'numeric', tid: 'ob-kcal' })}
              {inp('Protein g', tv.protein, (v) => setT({ ...tv, protein: v }), { mode: 'numeric' })}
              {inp('Fat g', tv.fat, (v) => setT({ ...tv, fat: v }), { mode: 'numeric' })}
            </div>
            <p>Carbs: <b data-testid="ob-carbs">{carbs == null ? 'too low — raise calories or lower protein/fat' : `${Math.round(carbs)} g`}</b> <span className="muted small">(whatever calories are left)</span></p>
            <div className="grid2">
              {inp(goalType === 'lose' ? 'Loss pace min (lb/wk)' : 'Pace min (lb/wk)', tv.min, (v) => setT({ ...tv, min: v }))}
              {inp(goalType === 'lose' ? 'Loss pace max (lb/wk)' : 'Pace max (lb/wk)', tv.max, (v) => setT({ ...tv, max: v }))}
            </div>
          </div>
        )}

        {step === 3 && (
          <div className="sheet-form">
            <h2>Pick a starting program</h2>
            <p className="muted small">You'll fine-tune days and exercises next. Every set, rep range and exercise can be changed later.</p>
            {TEMPLATES.map((x) => (
              <button key={x.id} type="button" className={cx('onb-card', tpl?.id === x.id && 'on')} onClick={() => chooseTpl(x)} data-testid={`ob-tpl-${x.id}`} aria-pressed={tpl?.id === x.id}>
                <b>{x.name}</b><span>{x.blurb}</span>
                <small>{WEEK.map((w) => x.days[String(w)].type === 'rest' ? '·' : x.days[String(w)].type === 'run' ? 'Run' : x.days[String(w)].title.split(/[,&]/)[0].trim()).join('  ')}</small>
              </button>
            ))}
          </div>
        )}

        {step === 4 && tpl && week && (
          <div className="sheet-form">
            <h2>Your week</h2>
            <p className="muted small">Choose what you do each day. You can also pick a different workout on the day itself.</p>
            {WEEK.map((w) => {
              const opts = dayOptions(tpl);
              const cur = week[String(w)];
              return (
                <label key={w} className="onb-day">
                  <b>{dayName(w, true)}</b>
                  <select className="inp" aria-label={`${dayName(w, true)} workout`} value={cur.title} data-testid={`ob-day-${w}`}
                    onChange={(e: { target: HTMLSelectElement }) => setWeek({ ...week, [String(w)]: JSON.parse(JSON.stringify(opts.find((o) => o.title === e.target.value) ?? REST_DAY)) })}>
                    {opts.map((o) => <option key={o.title} value={o.title}>{o.title}{o.type === 'lift' ? ` (${o.items.length} exercises)` : ''}</option>)}
                  </select>
                </label>
              );
            })}
            <p className="muted small">{Object.values(week).filter((d) => d.type === 'lift').length} lifting days.</p>
          </div>
        )}

        {step === 5 && (
          <div className="sheet-form">
            <h2>Foods you eat most</h2>
            <p className="muted small">Picked foods become one-tap buttons on Today at the portion shown — change portions anytime. You can also search any food or build a meal from foods in Eat.</p>
            <div className="onb-foods">
              {POPULAR_FOODS.map((id) => {
                const lib = FOOD_LIBRARY.find((x) => x.id === id)!; const p0 = defaultPortion(lib); const on = !!libPicks[id];
                return (
                  <button key={id} type="button" className={cx('chip', 'foodchip', on && 'on')} aria-pressed={on} onClick={() => setLibPicks({ ...libPicks, [id]: !on })} data-testid={`ob-lib-${id}`}>
                    {on && <Icon name="check" size={16} />}<span>{lib.name.replace(/, .*$/, '')}<small> · {amountLabel(p0.count, p0.unit)} · {fmt(macrosForGrams(lib.per100, p0.grams).kcal)} kcal</small></span>
                  </button>
                );
              })}
            </div>
            {recipes.length > 0 && <p className="sect">Your saved meals</p>}
            <div className="onb-foods">
              {recipes.map((r) => {
                const v = c.data.recipeVersions.find((x) => x.id === r.currentVersionId);
                const on = !!foods[r.id];
                return (
                  <button key={r.id} type="button" className={cx('chip', 'foodchip', on && 'on')} aria-pressed={on} onClick={() => setFoods({ ...foods, [r.id]: !on })} data-testid={`ob-food-${r.id}`}>
                    {on && <Icon name="check" size={16} />}<span>{r.name}<small>{v?.kcal != null ? ` · ${fmt(v.kcal)} kcal` : ''}</small></span>
                  </button>
                );
              })}
              {customFoods.map((f, i) => <span key={i} className="chip foodchip on"><Icon name="check" size={16} />{f.name}<small> · {f.kcal} kcal</small></span>)}
            </div>
            <p className="sect">Add your own</p>
            <div className="grid3">
              <Field label="Food"><input className="inp" aria-label="Food name" value={cf.name} placeholder="e.g. Protein bar" onChange={(e: { target: HTMLInputElement }) => setCf({ ...cf, name: e.target.value })} data-testid="ob-cf-name" /></Field>
              {inp('kcal', cf.kcal, (v) => setCf({ ...cf, kcal: v }), { mode: 'numeric', tid: 'ob-cf-kcal' })}
              {inp('Protein g', cf.protein, (v) => setCf({ ...cf, protein: v }), { mode: 'numeric', ph: 'optional' })}
            </div>
            <Btn small disabled={!cf.name.trim() || parseNum(cf.kcal) == null} onClick={() => { setCustomFoods([...customFoods, { name: cf.name.trim(), kcal: parseNum(cf.kcal)!, protein: parseNum(cf.protein) }]); setCf({ name: '', kcal: '', protein: '' }); }} testid="ob-cf-add"><Icon name="plus" size={18} /> Add food</Btn>
          </div>
        )}

        {step === 6 && (
          <div className="sheet-form">
            <h2>Supplements <small className="muted">(optional)</small></h2>
            <p className="muted small">Picked ones show as a daily checklist on Today. Leave doses blank until you check your labels.</p>
            <div className="chips">
              {supps.map((s) => { const on = !!sup[s.id]; return (
                <button key={s.id} type="button" className={cx('chip', on && 'on')} aria-pressed={on} onClick={() => setSup({ ...sup, [s.id]: !on })}>{on && <Icon name="check" size={16} />}{s.name}</button>); })}
            </div>
            <Field label="Others (comma-separated)"><input className="inp" aria-label="Other supplements" placeholder="e.g. Vitamin D, Fish oil" value={customSupp} onChange={(e: { target: HTMLInputElement }) => setCustomSupp(e.target.value)} /></Field>
            <div className="notice-text">
              <p><b>Before you start:</b> your data is saved only in this browser on this phone. Add the app to your Home Screen (Share → Add to Home Screen) and back up weekly in Plan → Backups.</p>
            </div>
          </div>
        )}
      </main>

      <footer className="onb-f">
        {step > 0 ? <Btn kind="ghost" onClick={() => setStep(step - 1)} testid="ob-back">Back</Btn> : <Btn kind="ghost" onClick={skip} testid="ob-skip">Skip setup</Btn>}
        <Btn kind="primary" block disabled={!canNext || busy} onClick={next} testid="ob-next">{step === 0 ? 'Get started' : step === STEPS.length - 1 ? 'Finish' : 'Next'}</Btn>
      </footer>
    </div>
  );
}
