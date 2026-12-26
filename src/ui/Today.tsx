import { Summit } from './Studio';
import { useState } from 'react';
import { useApp, type Ctx } from '../store';
import { Btn, Card, Icon, IconBtn, NumInput, TextInput, Scale, Bar, Empty, fmt, parseNum, copyText, Toggle, cx } from './kit';
import { addDays, fmtDate, fmtClock, weekday, diffDays } from '../lib/dates';
import { dayTotals, remaining, latestWeight, trailingAverage, weighIns, planFor, pushWorkout, sleepFromTimes, type Macro } from '../lib/calc';
import type { CheckIn } from '../lib/types';
import { saveCheckin, startSession, activeSession, logRecipe } from '../actions';
import { todaySummary, workoutSummary } from '../lib/summary';
import { EntrySheet } from './Eat';
import { WorkoutPicker, SessionDetail, WorkoutPreview } from './Train';
import { LogTimeChip } from './LogTime';
import { AddFoodButtons } from './FoodFlow';
import { TodayMealsCard } from './Nutrition';
import { FlexCard } from './Flex';
import { reminders as planReminders } from '../lib/plan';

export function DateBar() {
  const c = useApp();
  const d = c.activeDate;
  const label = d === c.today ? 'Today' : d === addDays(c.today, -1) ? 'Yesterday' : d === addDays(c.today, 1) ? 'Tomorrow' : fmtDate(d, { weekday: true });
  return (
    <div className="datebar">
      <IconBtn icon="left" label="Previous day" onClick={() => c.setActiveDate(addDays(d, -1))} />
      <label className="datebar-mid">
        <strong data-testid="active-date-label">{label}</strong>
        <span>{fmtDate(d, { weekday: true, year: true })}</span>
        <input type="date" aria-label="Pick date" value={d} onChange={(e: { target: HTMLInputElement }) => e.target.value && c.setActiveDate(e.target.value)} />
      </label>
      <IconBtn icon="right" label="Next day" onClick={() => c.setActiveDate(addDays(d, 1))} />
    </div>
  );
}

export function LateNightBanner() {
  const c = useApp();
  if (!c.lateNight) return null;
  const { today, yesterday } = c.lateNight;
  return (
    <div className="latenight" role="region" aria-label="Choose log date" data-testid="late-night">
      <p>After midnight — log to which day?</p>
      <div className="row2">
        <button type="button" className={cx('daychoice', c.activeDate === yesterday && 'on')} onClick={() => c.setActiveDate(yesterday)} data-testid="pick-yesterday">
          <b>Yesterday</b><span>{fmtDate(yesterday, { weekday: true })}</span>
        </button>
        <button type="button" className={cx('daychoice', c.activeDate === today && 'on')} onClick={() => c.setActiveDate(today)} data-testid="pick-today">
          <b>Today</b><span>{fmtDate(today, { weekday: true })}</span>
        </button>
      </div>
    </div>
  );
}

function WeightSheet({ date }: { date: string }) {
  const c = useApp();
  const cur = c.data.checkins.find((x) => x.id === date)?.weight ?? null;
  const last = latestWeight(c.data.checkins);
  const [v, setV] = useState(cur != null ? String(cur) : '');
  const n = parseNum(v);
  const valid = n != null && n > 50 && n < 700;
  const save = async () => {
    if (!valid) return;
    const ok = await saveCheckin(c, date, { weight: Math.round(n! * 10) / 10 }, cur == null ? `Weight ${n} lb saved` : `Weight corrected to ${n} lb`);
    if (ok) c.closeModal();
  };
  const bump = (d: number) => setV(String(Math.round(((n ?? last?.weight ?? c.profile.startWeight) + d) * 10) / 10));
  return (
    <form className="sheet-form" onSubmit={(e: { preventDefault(): void }) => { e.preventDefault(); save(); }}>
      <p className="muted">{fmtDate(date, { weekday: true, year: true })} · one primary weigh-in per day{cur != null ? ' · editing replaces it' : ''}</p>
      <div className="weight-entry">
        <IconBtn icon="minus" label="Minus 0.1 lb" onClick={() => bump(-0.1)} />
        <input className="inp huge" type="text" inputMode="decimal" autoFocus aria-label="Weight in pounds" placeholder={String(last?.weight ?? c.profile.startWeight)}
          value={v} onChange={(e: { target: HTMLInputElement }) => setV(e.target.value)} data-testid="weight-input" enterKeyHint="done" />
        <IconBtn icon="plus" label="Plus 0.1 lb" onClick={() => bump(0.1)} />
      </div>
      <p className="muted center">lb</p>
      {v && !valid && <p className="err">Enter a weight between 50 and 700 lb.</p>}
      <div className="row2">
        {cur != null && <Btn kind="ghost" onClick={async () => { if (await saveCheckin(c, date, { weight: null }, 'Weigh-in removed')) c.closeModal(); }}>Remove</Btn>}
        <Btn kind="primary" type="submit" block disabled={!valid} testid="weight-save">Save</Btn>
      </div>
    </form>
  );
}

export const openWeight = (c: ReturnType<typeof useApp>, date: string) => c.openModal({ title: 'Morning weight', body: () => <WeightSheet date={date} /> });

function WeightCard() {
  const c = useApp();
  const date = c.activeDate;
  const ck = c.data.checkins.find((x) => x.id === date);
  const pts = weighIns(c.data.checkins).filter((p) => p.date <= date);
  const avg = trailingAverage(pts);
  const lastAvg = avg.length ? avg[avg.length - 1] : null;
  const latest = pts.length ? pts[pts.length - 1] : null;
  const prevAvg = avg.filter((a) => diffDays(lastAvg?.date ?? date, a.date) >= 7).pop();
  const current = latest?.weight ?? c.profile.startWeight;
  const toGo = c.profile.goalWeight - current;
  return (
    <Card testid="weight-card" className="weightcard">
      <button type="button" className="bignum-btn" onClick={() => openWeight(c, date)} data-testid="open-weight" aria-label="Log or edit weight">
        <span className="k">Weight · {date === c.today ? 'today' : fmtDate(date)}</span>
        <span className="bignum">{ck?.weight != null ? fmt(ck.weight, 1) : <em className="log-weight-cta"><Icon name="plus" size={16} /> Log weight</em>}<small>{ck?.weight != null ? ' lb' : ''}</small></span>
      </button>
      <div className="weight-meta">
        <div><span className="k">7-day avg</span><b>{lastAvg ? fmt(lastAvg.avg, 1) : '—'}</b>
          {lastAvg && prevAvg && <span className={cx('delta', lastAvg.avg - prevAvg.avg >= 0 ? 'pos' : 'neg')}>{lastAvg.avg - prevAvg.avg >= 0 ? '+' : ''}{fmt(lastAvg.avg - prevAvg.avg, 1)}/wk</span>}
          {lastAvg && <span className="k">{lastAvg.n} of 7 days</span>}</div>
        <div><span className="k">Goal</span><b data-testid="goal-line">{fmt(c.profile.startWeight, 0)} → {fmt(c.profile.goalWeight, 0)}</b>
          <span className="k" data-testid="to-gain">{c.profile.goalType === 'lose' ? (toGo < 0 ? `${fmt(-toGo, 1)} lb to lose` : 'Goal reached') : c.profile.goalType === 'maintain' ? `${fmt(Math.abs(toGo), 1)} lb from goal` : toGo > 0 ? `${fmt(toGo, 1)} lb to gain` : 'Goal reached'}</span></div>
      </div>
    </Card>
  );
}

async function pushDay(c: Ctx, date: string) {
  const r = pushWorkout(c.data.programs, c.data.overrides, date);
  if (!r.ops.length) return;
  const short = (d: string) => fmtDate(d, { weekday: true }).split(',')[0];
  const text = `Pushed: ${r.moves.map((m) => `${m.title} → ${short(m.date)}`).join(' · ')}${r.dropped ? ` · ${r.dropped} skipped this week` : ''}`;
  await c.commit(r.ops, { toast: text, undo: true });
}

function WorkoutCard() {
  const c = useApp();
  const date = c.activeDate;
  const act = activeSession(c);
  const { plan, moved } = planFor(c.data.programs, c.data.overrides, date);
  const done = c.data.sessions.filter((s) => s.date === date && s.status !== 'active');
  return (
    <Card testid="workout-card" className="peak"><Summit plan={plan} />
      <div className="workout-row">
        <div>
          <button type="button" className="peek" data-testid="workout-peek" disabled={!plan.items.length} aria-label={`See ${plan.title} exercises`}
            onClick={() => c.openModal({ title: plan.title, body: () => <WorkoutPreview date={date} /> })}>
            <span className="k">{plan.type === 'lift' ? `${dayLabel(date)} · ${plan.items.length} exercises` : plan.type === 'run' ? 'Recovery' : 'Rest day'}{moved ? ' · moved' : ''}</span>
            <h3>{plan.title}{plan.items.length > 0 && <Icon name="right" size={20} />}</h3>
          </button>
          {done.map((s) => <button type="button" key={s.id} className="pill ok pill-btn" data-testid="done-pill" aria-label={`View ${s.title} workout`} onClick={() => c.openModal({ title: s.title, body: () => <SessionDetail id={s.id} /> })}>{s.status === 'finished' ? '✓ Done' : 'Skipped'} · {s.title} <Icon name="right" size={14} /></button>)}
        </div>
        {act ? <Btn kind="primary" onClick={() => c.setTab('train')} testid="resume-workout"><Icon name="play" /> Resume</Btn>
          : plan.type !== 'rest' && !done.length ? <Btn kind="primary" onClick={() => startSession(c, date)} testid="start-workout"><Icon name="play" /> Start workout</Btn>
            : plan.type === 'rest' ? <Btn small onClick={() => c.setTab('progress')}>Weekly review</Btn> : null}
      </div>
      {plan.type === 'rest' && <p className="muted small">Rest days never count as missed lifts.</p>}
      {!act && !done.length && (
        <div className={plan.type !== 'rest' ? 'row2' : undefined}>
          <Btn small kind="ghost" onClick={() => c.openModal({ title: 'Pick a workout', body: () => <WorkoutPicker date={date} /> })} testid="change-workout"><Icon name="swap" size={18} /> {plan.type !== 'rest' ? 'Swap workout' : 'Doing a different workout?'}</Btn>
          {plan.type !== 'rest' && <Btn small kind="ghost" onClick={() => pushDay(c, date)} testid="push-workout"><Icon name="right" size={18} /> Move to tomorrow</Btn>}
        </div>
      )}
    </Card>
  );
}
const dayLabel = (d: string) => ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'][weekday(d)];

function MacroSheet({ macro }: { macro: Macro }) {
  const c = useApp();
  const meals = c.data.meals.filter((m) => m.date === c.activeDate).sort((a, b) => (a.time < b.time ? -1 : 1));
  const unit = macro === 'kcal' ? 'kcal' : 'g';
  return (
    <div>
      {!meals.length && <Empty>Nothing logged for this date.</Empty>}
      <ul className="list">
        {meals.map((m) => (
          <li key={m.id}><button type="button" className="rowbtn" onClick={() => c.openModal({ title: 'Edit entry', body: () => <EntrySheet id={m.id} /> })}>
            <span><b>{m.name}</b><small>{fmtClock(m.time)} · ×{+m.amount.toFixed(2)}</small></span>
            <span className={cx(m[macro] == null && 'unknown')}>{m[macro] == null ? 'unknown' : `${fmt(m[macro], macro === 'kcal' ? 0 : 1)} ${unit}`}</span>
          </button></li>
        ))}
      </ul>
    </div>
  );
}

export function NutritionCard({ compact }: { compact?: boolean }) {
  const c = useApp();
  const t = dayTotals(c.data.meals, c.activeDate);
  const g = c.goal;
  const ck = c.data.checkins.find((x) => x.id === c.activeDate);
  const open = (m: Macro) => c.openModal({ title: { kcal: 'Calories', protein: 'Protein', carbs: 'Carbs', fat: 'Fat' }[m] + ' entries', body: () => <MacroSheet macro={m} /> });
  const goal=g?.kcal ?? 0;
  const rem=remaining(goal,t.kcal);
  const percent=goal>0 ? Math.min(100,100*t.kcal/goal) : 0;
  return (
    <Card testid="nutrition-card" className="fuel">
      <div className="fuel-title"><h2>Nutrition</h2><span data-testid="remaining-kcal" className={rem.over?'over':''}>{fmt(rem.value)} kcal {rem.over?'over':'left'}{t.unknown.kcal>0?' · partial':''}</span></div>
      <div className="fuel-content">
        <button type="button" className="dial" onClick={()=>open('kcal')} data-testid="total-kcal" aria-label="Calories entries">
          <svg viewBox="0 0 120 120" aria-hidden="true"><circle cx="60" cy="60" r="54"/><circle cx="60" cy="60" r="54" pathLength="100" opacity={percent ? 1 : 0} strokeDasharray={percent+' 100'} style={{stroke:rem.over?'var(--warn)':'var(--ac)'}}/></svg>
          <b data-testid="eaten-kcal">{fmt(t.kcal)}</b><small>of {fmt(goal)}</small><span>KCAL</span>
        </button>
        <div className="nutrients">{(['protein','carbs','fat'] as const).map(m=>{
          const target=g?.[m]??0, r=remaining(target,t[m]);
          return <button key={m} type="button" onClick={()=>open(m)} data-testid={'total-'+m} aria-label={(m==='protein'?'Protein':m)+' entries'}>
            <span><strong>{m}{t.unknown[m]>0?' · partial':''}</strong><span><b data-testid={'eaten-'+m}>{fmt(t[m],1)}</b> / {fmt(target)} g</span></span>
            <Bar value={t[m]} max={target} over={r.over}/>
            <span className="visually" data-testid={'remaining-'+m}>{fmt(r.value,1)} g {r.over?'over':'left'}</span>
          </button>
        })}</div>
      </div>
      {(t.unknown.carbs>0 || t.unknown.fat>0) && <small className="muted">Some entries have incomplete macros.</small>}
      {t.entries > 0 && (t.unknown.protein > 0 || t.unknown.kcal > 0) &&
        <p className="muted small" data-testid="partial-note">Partial totals: {t.unknown.protein > 0 && `${t.unknown.protein} of ${t.entries} entries have no protein value`}{t.unknown.kcal > 0 && ` · ${t.unknown.kcal} have no calories`}. Add them anytime.</p>}
      {!compact && <Toggle checked={!!ck?.foodComplete} label="Food log complete for this day" testid="day-complete"
        onChange={(b) => saveCheckin(c, c.activeDate, { foodComplete: b }, b ? 'Day marked complete' : 'Day reopened')} />}
    </Card>
  );
}

export function QuickFavorites() {
  const c = useApp();
  const [sort, setSort] = useState<'recent' | 'az' | 'protein'>(() => { try { return (localStorage.getItem('p175.favSort') as 'recent' | 'az' | 'protein') || 'recent'; } catch { return 'recent'; } });
  const pick = (v: typeof sort) => { setSort(v); try { localStorage.setItem('p175.favSort', v); } catch { /* ignore */ } };
  const lastEaten = new Map<string, number>();
  for (const m of c.data.meals) if (m.recipeId) lastEaten.set(m.recipeId, Math.max(lastEaten.get(m.recipeId) ?? 0, m.createdAt));
  const prot = (id: string) => c.data.recipeVersions.find((x) => x.id === c.data.recipes.find((r) => r.id === id)?.currentVersionId)?.protein ?? -1;
  const favs = c.data.recipes.filter((r) => r.favorite && !r.archived).sort((a, b) =>
    sort === 'az' ? a.name.localeCompare(b.name)
      : sort === 'protein' ? prot(b.id) - prot(a.id) || a.name.localeCompare(b.name)
        // recent: last eaten first; never-eaten after, newest added first
        : (lastEaten.get(b.id) ?? 0) - (lastEaten.get(a.id) ?? 0) || b.createdAt - a.createdAt || a.order - b.order);
  if (!favs.length) return null;
  return (
    <>
    <div className="fav-sort" role="group" aria-label="Sort saved meals">
      {([['recent', 'Recent'], ['az', 'A–Z'], ['protein', 'Protein']] as const).map(([v, l]) => <button key={v} type="button" className={cx('chip', sort === v && 'on')} aria-pressed={sort === v} onClick={() => pick(v)} data-testid={`favsort-${v}`}>{l}</button>)}
    </div>
    <div className="favs" role="list" aria-label="Saved meals">
      {favs.map((r) => {
        const v = c.data.recipeVersions.find((x) => x.id === r.currentVersionId);
        return (
          <button key={r.id} type="button" role="listitem" className="fav" onClick={() => logRecipe(c, r.id, 1)} data-testid={`fav-${r.id}`} aria-label={`Log one ${r.name}`}>
            <b>{r.name}</b><span>{v?.kcal != null ? `${fmt(v.kcal)} kcal` : 'kcal ?'}{v?.protein != null ? ` · ${fmt(v.protein)}P` : ''}</span>
          </button>
        );
      })}
    </div>
    </>
  );
}

function RecentMeals() {
  const c = useApp();
  const meals = c.data.meals.filter((m) => m.date === c.activeDate).sort((a, b) => (a.time < b.time ? 1 : -1)).slice(0, 4);
  return (
    <Card title="Meals" action={<Btn small onClick={() => c.setTab('eat')}>Food log</Btn>}>
      {!meals.length ? <Empty>No meals logged for this day yet. Tap a saved meal above.</Empty> : (
        <ul className="list">{meals.map((m) => (
          <li key={m.id}><button type="button" className="rowbtn" onClick={() => c.openModal({ title: 'Edit entry', body: () => <EntrySheet id={m.id} /> })}>
            <span><b>{m.name}</b><small>{fmtClock(m.time)}{m.amount !== 1 ? ` · ×${+m.amount.toFixed(2)}` : ''}</small></span><span>{fmt(m.kcal)} kcal</span>
          </button></li>))}</ul>
      )}
    </Card>
  );
}

function Supplements() {
  const c = useApp();
  const list = c.data.supplements.filter((s) => !s.archived).sort((a, b) => a.order - b.order);
  const ck = c.data.checkins.find((x) => x.id === c.activeDate);
  if (!list.length) return null;
  return (
    <Card title="Supplements" action={<Btn small kind="ghost" onClick={() => c.setTab('plan')}>Edit</Btn>}>
      <div className="chips">
        {list.map((s) => {
          const on = !!ck?.supplements?.[s.id];
          return (
            <button key={s.id} type="button" className={cx('chip', on && 'on')} aria-pressed={on} data-testid={`supp-${s.id}`}
              onClick={() => saveCheckin(c, c.activeDate, { supplements: { ...(ck?.supplements ?? {}), [s.id]: !on } })}>
              {on && <Icon name="check" size={16} />}{s.name}{s.dose ? ` · ${s.dose}${s.unit ? ' ' + s.unit : ''}` : ''}
            </button>
          );
        })}
      </div>
    </Card>
  );
}

/** 8.97 → "8h 58m" */
const hm = (h: number) => { const m = Math.round(h * 60); return `${Math.floor(m / 60)}h ${String(m % 60).padStart(2, '0')}m`; };

function DailyStats() {
  const c = useApp();
  const d = c.activeDate;
  const ck = c.data.checkins.find((x) => x.id === d);
  const [more, setMore] = useState(false);
  const save = (patch: Partial<CheckIn>, toast?: string) => saveCheckin(c, d, patch, toast);
  const setTime = (k: 'bedTime' | 'wakeTime', v: string) => {
    const bed = k === 'bedTime' ? v : ck?.bedTime, wake = k === 'wakeTime' ? v : ck?.wakeTime;
    const hrs = sleepFromTimes(bed, wake);
    save({ [k]: v || null, ...(hrs != null ? { sleepHours: hrs } : {}) } as Partial<CheckIn>);
  };
  const water = ck?.waterOz ?? 0;
  const scale = (label: string, k: 'energy' | 'mood' | 'stress' | 'soreness' | 'appetite' | 'sleepQuality', hint?: string) => (
    <div className="field span2"><span className="field-l">{label}{hint && <small className="muted"> · {hint}</small>}</span>
      <Scale label={label} value={ck?.[k] ?? null} onSave={(n) => save({ [k]: n } as Partial<CheckIn>)} /></div>
  );
  const done = !!ck?.statsDone;
  const check = (
    <button type="button" className={cx('check', 'small-check', done && 'on')} aria-pressed={done} aria-label={done ? 'Edit daily stats' : 'Done — lock daily stats'} data-testid="ds-done"
      onClick={() => save({ statsDone: !done }, done ? 'Daily stats unlocked' : 'Daily stats saved')}><Icon name="check" size={22} /></button>
  );
  if (done) return (
    <Card title="Daily stats" action={check} testid="daily-stats">
      <ul className="ds-summary" data-testid="ds-summary">
        <li><span>Sleep</span><b>{ck?.sleepHours != null ? hm(ck.sleepHours) : '—'}{ck?.bedTime && ck?.wakeTime ? <small> {fmtClock(ck.bedTime)} → {fmtClock(ck.wakeTime)}</small> : null}</b></li>
        {ck?.sleepQuality != null && <li><span>Sleep quality</span><b>{ck.sleepQuality}/10</b></li>}
        {ck?.napMin != null && <li><span>Nap</span><b>{ck.napMin} min</b></li>}
        {ck?.steps != null && <li><span>Steps</span><b>{ck.steps.toLocaleString()}</b></li>}
        <li><span>Water</span><b>{fmt(water)} oz</b></li>
        {(['energy', 'mood', 'stress', 'soreness', 'appetite'] as const).map((k) => ck?.[k] != null && <li key={k}><span>{k[0].toUpperCase() + k.slice(1)}</span><b>{ck[k]}/10</b></li>)}
        {ck?.discomfort ? <li><span>Discomfort</span><b>{ck.discomfort}</b></li> : null}
        {ck?.notes ? <li className="ds-notes"><span>Notes</span><b>{ck.notes}</b></li> : null}
      </ul>
      <Btn small kind="ghost" onClick={() => save({ statsDone: false }, 'Daily stats unlocked')} testid="ds-edit"><Icon name="edit" size={16} /> Edit</Btn>
    </Card>
  );
  const timed = !!(ck?.bedTime && ck?.wakeTime && ck?.sleepHours != null);
  return (
    <Card title="Daily stats" action={check} testid="daily-stats">
      <p className="sect">Sleep · last night</p>
      <div className="grid3">
        <label className="field"><span className="field-l">Bed</span><input className="inp" type="time" aria-label="Bed time" value={ck?.bedTime ?? ''} data-testid="ds-bed"
          onChange={(e: { target: HTMLInputElement }) => setTime('bedTime', e.target.value)} /></label>
        <label className="field"><span className="field-l">Woke</span><input className="inp" type="time" aria-label="Wake time" value={ck?.wakeTime ?? ''} data-testid="ds-wake"
          onChange={(e: { target: HTMLInputElement }) => setTime('wakeTime', e.target.value)} /></label>
        {timed
          ? <div className="field"><span className="field-l">Slept</span><div className="inp ds-slept" data-testid="ds-hours" data-hours={ck!.sleepHours}>{hm(ck!.sleepHours!)}</div></div>
          : <label className="field"><span className="field-l">Hours</span><NumInput label="Sleep hours" value={ck?.sleepHours ?? null} onSave={(n) => save({ sleepHours: n })} testid="ds-hours" /></label>}
      </div>
      <div className="grid2">
        {scale('Sleep quality', 'sleepQuality')}
        <label className="field"><span className="field-l">Nap (min)</span><NumInput label="Nap minutes" decimal={false} value={ck?.napMin ?? null} onSave={(n) => save({ napMin: n })} /></label>
        <label className="field"><span className="field-l">Steps</span><NumInput label="Steps" decimal={false} value={ck?.steps ?? null} onSave={(n) => save({ steps: n == null ? null : Math.round(n) })} testid="ds-steps" /></label>
      </div>
      <p className="sect">Water</p>
      <div className="water">
        <b data-testid="ds-water">{fmt(water)}<small> oz</small></b>
        {[8, 16, 24].map((oz) => <Btn key={oz} small onClick={() => save({ waterOz: (c.latest().checkins.find((x) => x.id === d)?.waterOz ?? 0) + oz }, `+${oz} oz water`)} testid={`water-${oz}`}>+{oz}</Btn>)}
        <NumInput label="Water ounces" className="w5" value={ck?.waterOz ?? null} onSave={(n) => save({ waterOz: n })} />
      </div>
      <div className="grid2">
        {scale('Energy', 'energy')}
        {more && <>
          {scale('Mood', 'mood')}
          {scale('Stress', 'stress', '10 = most stressed')}
          {scale('Soreness', 'soreness', '10 = most sore')}
          {scale('Appetite', 'appetite')}
          <label className="field span2"><span className="field-l">Discomfort</span><TextInput label="Discomfort" value={ck?.discomfort ?? ''} placeholder="e.g. left wrist sore" onSave={(t) => save({ discomfort: t })} /></label>
          <label className="field span2"><span className="field-l">Notes</span><TextInput multiline label="Notes" value={ck?.notes ?? ''} onSave={(t) => save({ notes: t })} /></label>
        </>}
      </div>
      <Btn small kind="ghost" onClick={() => setMore(!more)} testid="ds-more">{more ? 'Fewer fields' : 'Mood, stress, soreness, appetite, notes'}</Btn>
      <p className="muted small">Everything is optional and saves as you go. Tap ✓ when you're done to lock it. Sleep counts toward the day you woke up.</p>
    </Card>
  );
}

function Reminders() {
  const c = useApp();
  const p = c.profile;
  const out: unknown[] = [];
  const wd = weekday(c.today);
  // Signed in to sync = backed up; only nag about file backups when sync is off or failing.
  const synced = !!c.sync.session && c.sync.status !== 'error';
  if (p.reminders.backup && !synced && (!p.lastBackupAt || Date.now() - p.lastBackupAt > 7 * 864e5))
    out.push(<div key="b" className="notice"><span>{p.lastBackupAt ? 'Weekly backup due.' : 'No backup yet — data lives only on this device.'}</span><Btn small onClick={() => c.setTab('plan')}>Back up</Btn></div>);
  if (p.reminders.prep && (wd === 0 || wd === 3))
    out.push(<div key="p" className="notice"><span>Meal prep day — build a shopping list.</span><Btn small onClick={() => { sessionStorage.setItem('eatTab', 'prep'); c.setTab('eat'); }}>Prep</Btn></div>);
  if (p.reminders.review && wd === 0)
    out.push(<div key="r" className="notice"><span>Sunday review: pace, lifts, next week.</span><Btn small onClick={() => c.setTab('progress')}>Review</Btn></div>);
  const lastM = [...c.data.measurements].sort((a, b) => (a.date < b.date ? 1 : -1))[0];
  if (p.reminders.measure && (!lastM || diffDays(c.today, lastM.date) >= 14) && c.data.checkins.length >= 3)
    out.push(<div key="m" className="notice"><span>Measurements due (every 2 weeks).</span><Btn small onClick={() => c.setTab('progress')}>Measure</Btn></div>);
  for (const [i, r] of planReminders(c.data, c.today).entries()) if (r.kind !== 'prep')
    out.push(<div key={`pr${i}`} className={`notice ${r.kind === 'thaw' ? 'thaw' : ''}`} data-testid={`reminder-${r.kind}`}><span>{r.text}</span><Btn small onClick={() => { sessionStorage.setItem('eatTab', 'prep'); c.setTab('eat'); }}>Prep</Btn></div>);
  return out.length ? <div className="notices">{out}</div> : null;
}

export function Today() {
  const c = useApp();
  const copy = () => c.openModal({ title: 'Copy today', body: () => <CopyPreview text={todaySummary(c.data, c.activeDate)} /> });
  return (
    <div className="page" data-testid="page-today">
      <DateBar />
      <WorkoutCard />
      <NutritionCard />
      <WeightCard />
      <Reminders />
      <TodayMealsCard />
      <LogTimeChip />
      <AddFoodButtons />
      <QuickFavorites />
      <RecentMeals />
      <Supplements />
      <DailyStats />
      <WorkoutExport date={c.activeDate} />
      <Btn kind="ghost" block onClick={copy} testid="copy-today"><Icon name="copy" /> Copy today</Btn>
    </div>
  );
}

/** One tap: copy the day's workout (sets · weight · reps · totals) or send it through the share sheet. */
export function WorkoutExport({ date }: { date: string }) {
  const c = useApp();
  const text = workoutSummary(c.data, date);
  if (!text) return null;
  const canShare = typeof navigator !== 'undefined' && typeof navigator.share === 'function';
  return (
    <div className="workout-export" data-testid="workout-export">
      <Btn kind="primary" block onClick={() => c.openModal({ title: 'Flex card', full: true, body: () => <FlexCard date={date} /> })} testid="open-flex">💪 Flex card</Btn>
      <div className={canShare ? 'row2' : undefined}>
        <Btn block onClick={async () => { const ok = await copyText(text); c.toast({ text: ok ? 'Workout copied — paste it anywhere' : 'Copy failed', error: !ok }); }} testid="copy-workout"><Icon name="copy" /> Copy workout</Btn>
        {canShare && <Btn block onClick={() => navigator.share({ text }).catch(() => {})} testid="share-workout">Share text…</Btn>}
      </div>
    </div>
  );
}

export function CopyPreview({ text }: { text: string }) {
  const c = useApp();
  return (
    <div>
      <pre className="preview" data-testid="copy-preview">{text}</pre>
      <p className="muted small">Nothing is shared automatically. Paste this into ChatGPT or Claude yourself.</p>
      <Btn kind="primary" block testid="copy-confirm" onClick={async () => { const ok = await copyText(text); c.toast({ text: ok ? 'Copied to clipboard' : 'Copy failed — select the text and copy manually', error: !ok }); if (ok) c.closeModal(); }}>
        <Icon name="copy" /> Copy
      </Btn>
    </div>
  );
}
