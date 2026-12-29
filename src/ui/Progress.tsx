import { LeaderboardCard } from './Social';
import { useState } from 'react';
import { useApp, uid } from '../store';
import { Btn, Card, Icon, IconBtn, Seg, Empty, Field, fmt, parseNum, str, cx, Toggle } from './kit';
import { addDays, fmtDate, weekStart, diffDays, range } from '../lib/dates';
import { weighIns, trailingAverage, weeklyReview, previewGoalChange, carbsFor, weekStats, planFor, goalOn, metricAverage, type DailyMetric } from '../lib/calc';
import { newGoal } from '../actions';
import { weeklySummary, weekRangeLabel } from '../lib/summary';
import { CopyPreview } from './Today';
import { NutritionAnalytics } from './Nutrition';
import { YearGrid } from './Year';
import type { Measurement, Photo, SetLog } from '../lib/types';

type Range = '1' | '4' | '12' | 'all';

function LineChart({ series, height = 180, goal, label, yUnit = 'lb' }: { series: { pts: { x: string; y: number }[]; kind: 'dot' | 'line'; cls: string }[]; height?: number; goal?: number; label: string; yUnit?: string }) {
  const all = series.flatMap((s) => s.pts);
  if (!all.length) return <Empty>No data in this range yet.</Empty>;
  const xs = [...new Set(all.map((p) => p.x))].sort();
  const x0 = xs[0], x1 = xs[xs.length - 1];
  const span = Math.max(1, diffDays(x1, x0));
  let ys = all.map((p) => p.y); if (goal != null) ys = [...ys, goal];
  let lo = Math.min(...ys), hi = Math.max(...ys);
  if (hi - lo < 2) { lo -= 1; hi += 1; }
  const pad = (hi - lo) * 0.08; lo -= pad; hi += pad;
  const W = 340, H = height, L = 36, R = 8, T = 8, B = 22;
  const X = (d: string) => L + (diffDays(d, x0) / span) * (W - L - R);
  const Y = (v: number) => T + (1 - (v - lo) / (hi - lo)) * (H - T - B);
  const ticks = [lo + pad, (lo + hi) / 2, hi - pad];
  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="chart" role="img" aria-label={label}>
      {ticks.map((t, i) => <g key={i}><line x1={L} x2={W - R} y1={Y(t)} y2={Y(t)} className="grid" /><text x={L - 4} y={Y(t) + 4} className="tick" textAnchor="end">{fmt(t, hi - lo < 10 ? 1 : 0)}</text></g>)}
      {goal != null && goal >= lo && goal <= hi && <g><line x1={L} x2={W - R} y1={Y(goal)} y2={Y(goal)} className="goal" /><text x={W - R} y={Y(goal) - 4} className="tick" textAnchor="end">goal {goal} {yUnit}</text></g>}
      <text x={L} y={H - 4} className="tick">{fmtDate(x0)}</text><text x={W - R} y={H - 4} className="tick" textAnchor="end">{fmtDate(x1)}</text>
      {series.map((s, i) => s.kind === 'line'
        ? <polyline key={i} className={s.cls} fill="none" points={s.pts.map((p) => `${X(p.x)},${Y(p.y)}`).join(' ')} />
        : <g key={i} className={s.cls}>{s.pts.map((p, j) => <circle key={j} cx={X(p.x)} cy={Y(p.y)} r="3" />)}</g>)}
    </svg>
  );
}

function WeightSection({ start }: { start: string | null }) {
  const c = useApp();
  const pts = weighIns(c.data.checkins).filter((p) => p.date <= c.today);
  const avg = trailingAverage(pts);
  const inR = (d: string) => !start || d >= start;
  const raw = pts.filter((p) => inR(p.date)), av = avg.filter((p) => inR(p.date));
  const days = start ? diffDays(c.today, start) + 1 : raw.length ? diffDays(c.today, raw[0].date) + 1 : 0;
  const first = av[0], last = av[av.length - 1];
  return (
    <Card title="Weight">
      <LineChart label="Weight trend: raw weigh-ins and 7-day average" goal={c.profile.goalWeight} series={[
        { pts: raw.map((p) => ({ x: p.date, y: p.weight })), kind: 'dot', cls: 's-raw' },
        { pts: av.map((p) => ({ x: p.date, y: p.avg })), kind: 'line', cls: 's-avg' },
      ]} />
      <div className="legend"><span className="lg-raw">● weigh-ins</span><span className="lg-avg">— 7-day average (recorded days)</span></div>
      <div className="stats3">
        <div><span className="k">Avg now</span><b>{last ? fmt(last.avg, 1) : '—'}</b></div>
        <div><span className="k">Change</span><b>{first && last && first !== last ? `${last.avg - first.avg >= 0 ? '+' : ''}${fmt(last.avg - first.avg, 1)}` : '—'}</b></div>
        <div><span className="k">Coverage</span><b data-testid="weight-coverage">{raw.length}/{days || 0}</b><small> days</small></div>
      </div>
    </Card>
  );
}

function ReviewCard() {
  const c = useApp();
  const rv = weeklyReview(c.data, c.today);
  const L = rv.latest, P = rv.previous;
  const [edit, setEdit] = useState<null | { kcal: string; protein: string; fat: string; date: string }>(null);
  const decided = c.data.decisions.find((d) => d.weekEnding === L.end);
  const a = rv.action;
  const openEdit = (delta: number) => {
    if (!rv.goal) return;
    const p = previewGoalChange(rv.goal, delta);
    setEdit({ kcal: String(p.kcal), protein: String(p.protein), fat: String(p.fat), date: c.today });
  };
  const ek = edit ? parseNum(edit.kcal) : null, ep = edit ? parseNum(edit.protein) : null, ef = edit ? parseNum(edit.fat) : null;
  const carbs = ek != null && ep != null && ef != null ? carbsFor(ek, ep, ef) : null;
  const accept = async () => {
    if (!rv.goal || !edit || carbs == null) return;
    const g = newGoal(rv.goal, { kcal: ek!, protein: ep!, fat: ef!, carbs, note: `Weekly review (${weekRangeLabel(L.start)})` }, edit.date);
    const changed = a.kind === 'change' && ek === rv.goal.kcal + a.delta && ep === rv.goal.protein && ef === rv.goal.fat;
    if (await c.commit([{ store: 'goals', put: g }, { store: 'decisions', put: { id: uid('dc-'), weekEnding: L.end, action: changed ? 'accepted' : 'edited', detail: `${rv.goal.kcal}→${ek} kcal from ${edit.date}`, createdAt: Date.now() } }], { toast: `New targets from ${fmtDate(edit.date)} — previous targets kept in history`, undo: true })) setEdit(null);
  };
  const dismiss = () => c.commit([{ store: 'decisions', put: { id: uid('dc-'), weekEnding: L.end, action: 'dismissed', detail: a.kind, createdAt: Date.now() } }], { toast: 'Dismissed for this week', undo: true });
  const lifts = ['ex-bench', 'ex-incline-db', 'ex-incline-bb', 'ex-preacher', 'ex-ez-curl', 'ex-incline-curl', 'ex-hammer', 'ex-bayesian'];
  const improved = lifts.map((id) => {
    const best = (s: string, e: string) => { const m = new Map<number, number>(); for (const x of c.data.sets) if (x.exerciseId === id && !x.warmup && x.date >= s && x.date <= e) m.set(x.reps, Math.max(m.get(x.reps) ?? 0, x.weight)); return m; };
    const A = best(P.start, P.end), B = best(L.start, L.end);
    const rows = [...B.entries()].filter(([r]) => A.has(r)).map(([r, w]) => ({ r, d: w - A.get(r)! }));
    return { id, name: c.data.exercises.find((e) => e.id === id)?.name ?? id, rows, any: B.size > 0 };
  }).filter((x) => x.any);
  return (
    <Card title={`Weekly review · ${weekRangeLabel(L.start)}`} testid="review-card">
      <h3 className="q">1. Am I gaining at the intended pace?</h3>
      <div className="stats3">
        <div><span className="k">Avg weight</span><b>{fmt(L.meanWeight, 1)}</b><small> vs {fmt(P.meanWeight, 1)}</small></div>
        <div><span className="k">Change</span><b data-testid="review-change">{rv.change == null ? '—' : `${rv.change >= 0 ? '+' : ''}${fmt(rv.change, 2)}`}</b><small> lb</small></div>
        <div><span className="k">Target pace</span><b>{rv.goal ? `${rv.goal.weeklyGainMin}–${rv.goal.weeklyGainMax}` : '—'}</b></div>
      </div>
      <p className="muted small">Coverage — this week: {L.weighIns} weigh-ins, {L.completeFoodDays} complete food days, {L.sleepNights} nights of sleep · previous: {P.weighIns}, {P.completeFoodDays}, {P.sleepNights}</p>
      <p className="muted small">Avg on complete days: {fmt(L.avgKcal)} kcal · {fmt(L.avgProtein)} g protein · sleep {fmt(L.avgSleep, 1)} h</p>
      <h3 className="q">2. Which lifts improved?</h3>
      <p className="muted small">{L.completedLifts}/{L.scheduledLifts} scheduled lifts · {L.skipped} skipped · {L.workingSets} working sets</p>
      {!improved.length ? <p className="muted small">No bench, incline or curl sets logged this week.</p> : <ul className="list compact">{improved.map((x) => (
        <li key={x.id}><span className="grow"><b>{x.name}</b><small> {x.rows.length ? x.rows.map((r) => `${r.r} reps ${r.d > 0 ? '+' : ''}${r.d} lb`).join(' · ') : 'no matching-rep set last week'}</small></span></li>))}</ul>}
      <h3 className="q">3. What should I change next week?</h3>
      <div className={cx('verdict', a.kind)} data-testid="review-action">
        {a.kind === 'insufficient' ? <><b>Hold targets — not enough data.</b><ul>{a.missing.map((m) => <li key={m}>{m}</li>)}</ul></> : <b>{a.message}</b>}
        <p className="muted small" data-testid="review-calc">{rv.calculation}</p>
      </div>
      {decided && <p className="muted small">Decision this week: {decided.action} {decided.detail && `(${decided.detail})`}</p>}
      {!decided && (a.kind === 'change' || a.kind === 'eat-to-target' || a.kind === 'hold') && !edit && (
        <div className="row3">
          {a.kind === 'change' && <Btn kind="primary" onClick={() => openEdit(a.delta)} testid="review-accept">Accept {a.delta > 0 ? '+' : ''}{a.delta}</Btn>}
          <Btn onClick={() => openEdit(0)} testid="review-edit">Edit targets</Btn>
          <Btn kind="ghost" onClick={dismiss} testid="review-dismiss">Dismiss</Btn>
        </div>
      )}
      {edit && rv.goal && (
        <div className="sheet-form inset" data-testid="goal-preview">
          <p><b>Preview</b> — current {rv.goal.kcal} kcal · P {rv.goal.protein} · C {rv.goal.carbs} · F {rv.goal.fat}</p>
          <div className="grid3">
            <Field label="Calories"><input className="inp" inputMode="numeric" aria-label="New calories" value={edit.kcal} onChange={(e: { target: HTMLInputElement }) => setEdit({ ...edit, kcal: e.target.value })} data-testid="pv-kcal" /></Field>
            <Field label="Protein g (kept)"><input className="inp" inputMode="numeric" aria-label="New protein" value={edit.protein} onChange={(e: { target: HTMLInputElement }) => setEdit({ ...edit, protein: e.target.value })} /></Field>
            <Field label="Fat g (kept)"><input className="inp" inputMode="numeric" aria-label="New fat" value={edit.fat} onChange={(e: { target: HTMLInputElement }) => setEdit({ ...edit, fat: e.target.value })} /></Field>
          </div>
          <p>Carbs = (kcal − 4×protein − 9×fat) ÷ 4 = <b data-testid="pv-carbs">{carbs == null ? 'impossible (negative)' : `${carbs} g`}</b></p>
          <Field label="Effective date"><input className="inp" type="date" aria-label="Effective date" value={edit.date} onChange={(e: { target: HTMLInputElement }) => e.target.value && setEdit({ ...edit, date: e.target.value })} /></Field>
          <div className="row2"><Btn kind="ghost" onClick={() => setEdit(null)}>Cancel</Btn><Btn kind="primary" block disabled={carbs == null} onClick={accept} testid="pv-save">Save new targets</Btn></div>
        </div>
      )}
      <p className="muted small">Suggestions are prompts only. Targets never change automatically.</p>
      <Btn block onClick={() => c.openModal({ title: 'Copy weekly check-in', body: () => <WeeklyCopy /> })} testid="copy-weekly"><Icon name="copy" /> Copy weekly check-in</Btn>
    </Card>
  );
}

function WeeklyCopy() {
  const c = useApp();
  const [sym, setSym] = useState(c.profile.shareSymptoms);
  return <div><Toggle checked={sym} onChange={setSym} label="Include flagged symptoms" /><CopyPreview text={weeklySummary(c.data, c.today, sym)} /></div>;
}

const METRICS: { v: DailyMetric; l: string; unit: string; d: number }[] = [
  { v: 'sleepHours', l: 'Sleep', unit: 'h', d: 1 }, { v: 'sleepQuality', l: 'Sleep quality', unit: '/10', d: 1 },
  { v: 'waterOz', l: 'Water', unit: 'oz', d: 0 }, { v: 'steps', l: 'Steps', unit: '', d: 0 },
  { v: 'energy', l: 'Energy', unit: '/10', d: 1 }, { v: 'mood', l: 'Mood', unit: '/10', d: 1 },
  { v: 'stress', l: 'Stress', unit: '/10', d: 1 }, { v: 'soreness', l: 'Soreness', unit: '/10', d: 1 },
];

function DailySection({ start }: { start: string | null }) {
  const c = useApp();
  const [m, setM] = useState<DailyMetric>('sleepHours');
  const meta = METRICS.find((x) => x.v === m)!;
  const pts = c.data.checkins.filter((x) => (!start || x.id >= start) && x.id <= c.today && x[m] != null).sort((a, b) => (a.id < b.id ? -1 : 1)).map((x) => ({ x: x.id, y: x[m] as number }));
  const days = start ? diffDays(c.today, start) + 1 : pts.length ? diffDays(c.today, pts[0].x) + 1 : 0;
  return (
    <Card title="Daily stats" testid="daily-progress">
      <div className="stats3 stats4">
        {(['sleepHours', 'waterOz', 'steps', 'energy'] as DailyMetric[]).map((k) => {
          const mm = METRICS.find((x) => x.v === k)!; const a = metricAverage(c.data.checkins, k, start, c.today);
          return <button key={k} type="button" className={cx('statbtn', m === k && 'on')} onClick={() => setM(k)} data-testid={`avg-${k}`}>
            <span className="k">{mm.l}</span><b>{a.avg == null ? '—' : fmt(a.avg, mm.d)}</b><small>{mm.unit} avg · {a.n}d</small></button>;
        })}
      </div>
      <select className="inp" aria-label="Metric" value={m} onChange={(e: { target: HTMLSelectElement }) => setM(e.target.value as DailyMetric)}>
        {METRICS.map((x) => <option key={x.v} value={x.v}>{x.l}</option>)}
      </select>
      <LineChart label={`${meta.l} by day`} yUnit={meta.unit} series={[{ pts, kind: 'line', cls: 's-avg' }, { pts, kind: 'dot', cls: 's-raw' }]} />
      <p className="muted small">{meta.l}: logged {pts.length} of {days} days. Averages use logged days only.</p>
    </Card>
  );
}

function LiftSection({ start }: { start: string | null }) {
  const c = useApp();
  const used = [...new Set(c.data.sets.map((s) => s.exerciseId))];
  const [id, setId] = useState(used.includes('ex-bench') ? 'ex-bench' : used[0] ?? '');
  const sets = c.data.sets.filter((s) => s.exerciseId === id && !s.warmup && (!start || s.date >= start));
  const bySession = new Map<string, SetLog[]>();
  for (const s of sets) bySession.set(s.sessionId, [...(bySession.get(s.sessionId) ?? []), s]);
  const rows = [...bySession.values()].map((ss) => {
    const top = ss.reduce((a, b) => (b.weight > a.weight || (b.weight === a.weight && b.reps > a.reps) ? b : a));
    const e1rm = top.weight * (1 + top.reps / 30);
    const sess = c.data.sessions.find((x) => x.id === top.sessionId);
    const se = sess?.exercises.find((x) => x.id === top.sessionExerciseId);
    return { date: top.date, top, e1rm, equipment: se?.equipment ?? '' };
  }).sort((a, b) => (a.date < b.date ? -1 : 1));
  return (
    <Card title="Lift progress">
      {!used.length ? <Empty>Log a workout to see lift progress.</Empty> : <>
        <select className="inp" aria-label="Lift" value={id} onChange={(e: { target: HTMLSelectElement }) => setId(e.target.value)}>
          {used.map((x) => <option key={x} value={x}>{c.data.exercises.find((e) => e.id === x)?.name ?? x}</option>)}
        </select>
        <LineChart label="Top set weight by session" series={[{ pts: rows.map((r) => ({ x: r.date, y: r.top.weight })), kind: 'line', cls: 's-avg' }, { pts: rows.map((r) => ({ x: r.date, y: r.top.weight })), kind: 'dot', cls: 's-raw' }]} />
        <ul className="list compact">{[...rows].reverse().slice(0, 8).map((r, i, arr) => {
          const prev = arr[i + 1];
          return <li key={r.top.id}><span className="grow"><b>{fmtDate(r.date)}</b> {fmt(r.top.weight, 2)}×{r.top.reps}<small> · est. 1RM {fmt(r.e1rm)}</small>
            {prev && prev.equipment !== r.equipment && <small className="warn"> · equipment changed</small>}</span></li>;
        })}</ul>
        <p className="muted small">Compare weights at matching reps. Estimated 1RM is a rough guide only.</p>
      </>}
    </Card>
  );
}

function Consistency() {
  const c = useApp();
  const weeks = [...Array(8)].map((_, i) => addDays(weekStart(c.today), -7 * (7 - i)));
  return (
    <Card title="Consistency · last 8 weeks">
      <table className="tbl"><thead><tr><th>Week</th><th>Lifts</th><th>Weigh-ins</th><th>Food days</th></tr></thead>
        <tbody>{weeks.map((w) => {
          const s = weekStats(c.data, w, 4, 5);
          const days = range(w, addDays(w, 6)).filter((d) => d <= c.today).length;
          const sched = range(w, addDays(w, 6)).filter((d) => d <= c.today && planFor(c.data.programs, c.data.overrides, d).plan.type === 'lift').length;
          return <tr key={w}><td>{fmtDate(w)}</td><td>{s.completedLifts}/{sched}</td><td>{s.weighIns}/{days}</td><td>{s.completeFoodDays}/{days}</td></tr>;
        })}</tbody></table>
      <p className="muted small">Missing records are shown as missing, never as zero.</p>
    </Card>
  );
}

async function shrink(file: File): Promise<string> {
  const url = URL.createObjectURL(file);
  try {
    const img = new Image(); img.src = url; await img.decode();
    const k = Math.min(1, 1280 / Math.max(img.width, img.height));
    const cv = document.createElement('canvas'); cv.width = Math.round(img.width * k); cv.height = Math.round(img.height * k);
    cv.getContext('2d')!.drawImage(img, 0, 0, cv.width, cv.height);
    return cv.toDataURL('image/jpeg', 0.82);
  } finally { URL.revokeObjectURL(url); }
}

function MeasureSheet({ m }: { m?: Measurement }) {
  const c = useApp();
  const [v, setV] = useState({ date: m?.date ?? c.today, chest: str(m?.chest), waist: str(m?.waist), armL: str(m?.armL), armR: str(m?.armR), notes: m?.notes ?? '' });
  const nums = { chest: parseNum(v.chest), waist: parseNum(v.waist), armL: parseNum(v.armL), armR: parseNum(v.armR) };
  const any = Object.values(nums).some((x) => x != null);
  const save = async () => {
    if (!any) return;
    const rec: Measurement = { id: m?.id ?? uid('ms-'), date: v.date, ...nums, notes: v.notes, createdAt: m?.createdAt ?? Date.now() };
    if (await c.commit([{ store: 'measurements', put: rec }], { toast: 'Measurements saved', undo: true })) c.closeModal();
  };
  const f = (k: 'chest' | 'waist' | 'armL' | 'armR', l: string) => <Field label={l}><input className="inp" inputMode="decimal" aria-label={l} value={v[k]} onChange={(e: { target: HTMLInputElement }) => setV({ ...v, [k]: e.target.value })} /></Field>;
  return (
    <div className="sheet-form">
      <Field label="Date"><input className="inp" type="date" aria-label="Date" value={v.date} onChange={(e: { target: HTMLInputElement }) => e.target.value && setV({ ...v, date: e.target.value })} /></Field>
      <div className="grid2">{f('chest', 'Chest, relaxed (in)')}{f('waist', 'Waist, relaxed (in)')}{f('armL', 'Left arm, flexed (in)')}{f('armR', 'Right arm, flexed (in)')}</div>
      <Field label="Notes"><input className="inp" aria-label="Notes" value={v.notes} onChange={(e: { target: HTMLInputElement }) => setV({ ...v, notes: e.target.value })} /></Field>
      <div className="row2">
        {m && <Btn kind="danger" onClick={async () => { if (await c.commit([{ store: 'measurements', del: m.id }], { toast: 'Deleted', undo: true })) c.closeModal(); }}>Delete</Btn>}
        <Btn kind="primary" block disabled={!any} onClick={save}>Save</Btn>
      </div>
    </div>
  );
}

function BodySection() {
  const c = useApp();
  const ms = [...c.data.measurements].sort((a, b) => (a.date < b.date ? 1 : -1));
  const photos = [...c.data.photos].sort((a, b) => (a.date < b.date ? 1 : -1));
  const [pose, setPose] = useState<Photo['pose']>('front');
  const [show, setShow] = useState(false);
  const due = !ms.length || diffDays(c.today, ms[0].date) >= 14;
  const add = async (files: FileList | null) => {
    if (!files?.[0]) return;
    try {
      const dataUrl = await shrink(files[0]);
      await c.commit([{ store: 'photos', put: { id: uid('ph-'), date: c.today, pose, dataUrl, createdAt: Date.now() } }], { toast: 'Photo saved on this device only' });
    } catch { c.toast({ text: 'Could not read that image', error: true }); }
  };
  return (
    <Card title="Body" action={<Btn small onClick={() => c.openModal({ title: 'Measurements', body: () => <MeasureSheet /> })} testid="add-measure"><Icon name="plus" size={18} /> Measure</Btn>}>
      {due && <p className="accent small">{ms.length ? 'Two weeks since your last measurements.' : 'Take starting measurements (every 2 weeks).'}</p>}
      {!ms.length ? <Empty>No measurements yet.</Empty> : (
        <table className="tbl"><thead><tr><th>Date</th><th>Chest</th><th>Waist</th><th>Arm L</th><th>Arm R</th></tr></thead>
          <tbody>{ms.slice(0, 8).map((m) => <tr key={m.id} onClick={() => c.openModal({ title: 'Edit measurements', body: () => <MeasureSheet m={m} /> })} className="tappable">
            <td>{fmtDate(m.date)}</td><td>{fmt(m.chest, 2)}</td><td>{fmt(m.waist, 2)}</td><td>{fmt(m.armL, 2)}</td><td>{fmt(m.armR, 2)}</td></tr>)}</tbody></table>
      )}
      <div className="photo-h">
        <span className="k">Private photos · {photos.length} · stay on this device, never in summaries</span>
        <Btn small kind="ghost" onClick={() => setShow(!show)}>{show ? 'Hide' : 'Show'}</Btn>
      </div>
      <div className="row2">
        <Seg label="Pose" value={pose} onChange={setPose} options={[{ v: 'front', l: 'Front' }, { v: 'side', l: 'Side' }, { v: 'back', l: 'Back' }]} />
        <label className="btn soft small filebtn">Add photo<input type="file" accept="image/*" capture="environment" onChange={(e: { target: HTMLInputElement }) => { add(e.target.files); e.target.value = ''; }} /></label>
      </div>
      {show && <div className="photos">{photos.map((p) => (
        <figure key={p.id}><img src={p.dataUrl} alt={`${p.pose} photo ${p.date}`} /><figcaption>{fmtDate(p.date)} · {p.pose}
          <IconBtn icon="trash" label="Delete photo" onClick={() => { if (confirm('Delete this photo?')) c.commit([{ store: 'photos', del: p.id }], { toast: 'Photo deleted', undo: true }); }} /></figcaption></figure>))}</div>}
    </Card>
  );
}

export function Progress() {
  const c = useApp();
  const [r, setR] = useState<Range>('4');
  const start = r === 'all' ? null : addDays(c.today, -7 * Number(r) + 1);
  const g = goalOn(c.data.goals, c.today);
  return (
    <div className="page" data-testid="page-progress">
      <LeaderboardCard />
      <YearGrid />
      <Seg label="Range" value={r} onChange={setR} options={[{ v: '1', l: '1 wk' }, { v: '4', l: '4 wk' }, { v: '12', l: '12 wk' }, { v: 'all', l: 'All' }]} />
      <WeightSection start={start} />
      <ReviewCard />
      <NutritionAnalytics start={start} />
      <DailySection start={start} />
      <LiftSection start={start} />
      <Consistency />
      <BodySection />
      <Card title="Export">
        <p className="muted small">Current targets: {g?.kcal} kcal · P {g?.protein} · C {g?.carbs} · F {g?.fat}. Backups and CSV exports live in Plan → Data.</p>
        <Btn block onClick={() => c.setTab('plan')}>Open backups &amp; export</Btn>
      </Card>
    </div>
  );
}
