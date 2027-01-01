import { useState, useEffect, useRef } from 'react';
import { useApp, uid, type Op } from '../store';
import { Btn, Card, Icon, IconBtn, Seg, Empty, Field, fmt, parseNum, str, cx, Toggle, Scale, TextInput, copyText } from './kit';
import { addDays, fmtDate, weekStart, dayName, weekday, diffDays } from '../lib/dates';
import { planFor, previousSets, progression, programOn, fmtW, sessionGoal, perSide, perSideText, approvalValid, plateKind } from '../lib/calc';
import { WorkoutExport } from './Today';
import { workoutMinutes } from '../lib/summary';
import { activeSession, startSession, saveSession, newSet, programChange, templateEffectiveDefault, buildSession, upgradeSession } from '../actions';
import type { Session, SessionExercise, SetLog, Exercise, LoadType, DayPlan, PlanItem, Symptom, Draft } from '../lib/types';

export const LOAD_LABEL: Record<LoadType, string> = {
  barbell: 'lb total, incl. bar', ezbar: 'lb total, incl. bar', dumbbell: 'lb per hand', machine: 'lb on stack (machine-specific)',
  cable: 'lb on stack', plates: 'lb added (excl. sled)', bodyweight: 'added lb (0 = body weight)',
};

const exOf = (c: ReturnType<typeof useApp>, id: string) => c.data.exercises.find((e) => e.id === id);
const mmss = (s: number) => `${Math.floor(s / 60)}:${String(Math.max(0, Math.floor(s % 60))).padStart(2, '0')}`;

/** The next working set to do: first exercise that isn't skipped or marked done and still has a set to log. */
export function nextPendingSet(c: ReturnType<typeof useApp>, s: Session) {
  const logs = c.data.sets.filter((l) => l.sessionId === s.id && !l.warmup);
  for (const se of s.exercises) {
    if (se.skipped || se.done) continue;
    const ex = exOf(c, se.exerciseId);
    const sides: SetLog['side'][] = ex?.unilateral ? ['L', 'R'] : ['both'];
    for (let i = 0; i < se.sets; i++) for (const side of sides)
      if (!logs.some((l) => l.sessionExerciseId === se.id && l.index === i && l.side === side)) return { se, ex, index: i, side };
  }
  return null;
}

/* ---------------- Rest timer (global) ---------------- */
export function RestBar() {
  const c = useApp();
  const s = activeSession(c);
  const [now, setNow] = useState(Date.now());
  const buzzed = useRef<number | null>(null);
  useEffect(() => { const t = setInterval(() => setNow(Date.now()), 250); return () => clearInterval(t); }, []);
  if (!s || !s.restEndsAt) return null;
  const left = (s.restEndsAt - now) / 1000;
  if (left <= 0 && buzzed.current !== s.restEndsAt) { buzzed.current = s.restEndsAt; try { navigator.vibrate?.([200, 100, 200]); } catch { /* */ } }
  if (left < -20) return null;
  const pct = s.restTotal ? Math.max(0, Math.min(100, (left / s.restTotal) * 100)) : 0;
  const nx = nextPendingSet(c, s);
  const nextLabel = nx ? `Set ${nx.index + 1}${nx.side !== 'both' ? ' ' + nx.side : ''} · ${nx.ex?.name ?? ''}` : 'Nothing left — finish when ready';
  return (
    <div className={cx('restbar', left <= 0 && 'done')} role="timer" aria-live="polite" data-testid="rest-bar">
      <i style={{ width: `${pct}%` }} />
      <span className="rest-t">
        <small>{left > 0 ? 'Resting' : 'Rest over — go'}</small>
        {left > 0 ? <b data-testid="rest-left">{mmss(Math.ceil(left))}</b> : <b>Ready</b>}
        <small className="rest-next" data-testid="rest-next">Next: {nextLabel}</small>
      </span>
      {left > 0 && <Btn small onClick={() => saveSession(c, { ...s, restEndsAt: Math.max(Date.now(), s.restEndsAt!) + 30000, restTotal: s.restTotal + 30 })} testid="rest-add30">+30s</Btn>}
      <Btn small kind="ghost" onClick={() => saveSession(c, { ...s, restEndsAt: null })} testid="rest-skip">{left > 0 ? 'End rest' : 'OK'}</Btn>
    </div>
  );
}

/* ---------------- Set row ---------------- */
interface RowProps { s: Session; se: SessionExercise; ex: Exercise; index: number; side: SetLog['side']; warm: boolean; logged?: SetLog; sugg: { weight: number; reps: number } }

function SetRow({ s, se, ex, index, side, warm, logged, sugg }: RowProps) {
  const c = useApp();
  const key = `${se.id}:${warm ? 'w' : 's'}${index}${side}`;
  const draft: Draft | undefined = s.drafts[key];
  const [w, setW] = useState(draft?.weight ?? str(sugg.weight));
  const [r, setR] = useState(draft?.reps ?? str(sugg.reps));
  const [rir, setRir] = useState(draft?.rir ?? '');
  const [editing, setEditing] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const touched = useRef(!!draft);
  // Follow suggestion changes (e.g. previous row logged with a new weight) until the user types.
  useEffect(() => { if (!touched.current && !logged) { setW(str(sugg.weight)); setR(str(sugg.reps)); } }, [sugg.weight, sugg.reps]);
  const persistDraft = (nw: string, nr: string, nrir: string) => {
    touched.current = true;
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => {
      const cur = c.latest().sessions.find((x) => x.id === s.id); if (!cur) return;
      saveSession(c, { ...cur, drafts: { ...cur.drafts, [key]: { weight: nw, reps: nr, rir: nrir } } });
    }, 350);
  };
  const blankRir = c.profile.blankRir === undefined ? 0 : c.profile.blankRir;
  const wn = parseNum(w), rn = parseNum(r), rirn = warm ? null : rir.trim() === '' ? blankRir : parseNum(rir);
  const valid = wn != null && wn >= 0 && rn != null && rn > 0 && Number.isInteger(rn) && (rir === '' || (rirn != null && rirn >= 0 && rirn <= 10));
  const complete = async () => {
    if (!valid) return;
    if (timer.current) clearTimeout(timer.current);
    const cur = c.latest().sessions.find((x) => x.id === s.id)!;
    const drafts = { ...cur.drafts }; delete drafts[key];
    if (logged) {
      await c.commit([{ store: 'sets', put: { ...logged, weight: wn, reps: rn, rir: rirn, updatedAt: Date.now() } }, { store: 'sessions', put: { ...cur, drafts } }], { toast: 'Set updated', undo: true });
      setEditing(false); return;
    }
    const rest = warm ? 0 : ex.kind === 'compound' ? c.profile.restCompoundSec : c.profile.restIsolationSec;
    const set = newSet(cur, se, index, side, wn!, rn!, rirn, warm);
    await c.commit([{ store: 'sets', put: set }, { store: 'sessions', put: { ...cur, drafts, restEndsAt: rest ? Date.now() + rest * 1000 : cur.restEndsAt, restTotal: rest || cur.restTotal, updatedAt: Date.now() } }]);
    touched.current = false;
  };
  useEffect(() => {
    const h = (e: Event) => { if ((e as CustomEvent).detail === key && !logged) complete(); };
    window.addEventListener('p175:complete-row', h);
    return () => window.removeEventListener('p175:complete-row', h);
  });
  const undo = () => c.commit([{ store: 'sets', del: logged!.id }], { toast: `Set ${index + 1} removed`, undo: true });
  const label = `${warm ? 'Warm-up' : 'Set'} ${index + 1}${side !== 'both' ? ' ' + side : ''}`;
  if (logged && !editing) {
    return (
      <div className={cx('setrow', 'logged', warm && 'warm')} data-testid={`row-${warm ? 'w' : 's'}${index}${side}`}>
        <span className="setno">{warm ? 'W' : index + 1}{side !== 'both' ? side : ''}</span>
        <button type="button" className="setvals" onClick={() => { setW(str(logged.weight)); setR(str(logged.reps)); setRir(str(logged.rir)); setEditing(true); }} aria-label={`Edit ${label}`} data-testid="edit-set">
          <b>{fmt(logged.weight, 2)}</b>{(() => { const ps = perSide(plateKind(ex), logged.weight); return ps && <small> ({+ps.side.toFixed(2)}/side)</small>; })()} × <b>{logged.reps}</b>{logged.rir != null && <small> @{logged.rir} RIR</small>}
        </button>
        <button type="button" className="check on" onClick={undo} aria-label={`Undo ${label}`} data-testid="uncheck"><Icon name="check" size={26} /></button>
      </div>
    );
  }
  return (
    <div className={cx('setrow', warm && 'warm', editing && 'editing')} data-testid={`row-${warm ? 'w' : 's'}${index}${side}`}>
      <span className="setno">{warm ? 'W' : index + 1}{side !== 'both' ? side : ''}</span>
      <span className="wcell">
        <input className="inp setin" inputMode="decimal" aria-label={`${label} weight`} value={w} data-testid="in-w" onFocus={(e: { target: HTMLInputElement }) => e.target.select()}
          onChange={(e: { target: HTMLInputElement }) => { setW(e.target.value); persistDraft(e.target.value, r, rir); }} />
        {(() => { const ps = perSide(plateKind(ex), wn); return ps && <small className="perside" data-testid="per-side">{+ps.side.toFixed(2)}/side</small>; })()}
      </span>
      <span className="x">×</span>
      <input className="inp setin" inputMode="numeric" aria-label={`${label} reps`} value={r} data-testid="in-r" onFocus={(e: { target: HTMLInputElement }) => e.target.select()}
        onChange={(e: { target: HTMLInputElement }) => { setR(e.target.value); persistDraft(w, e.target.value, rir); }} />
      {!warm && <input className="inp ririn" inputMode="numeric" aria-label={`${label} reps in reserve`} placeholder={blankRir == null ? 'RIR' : String(blankRir)} value={rir} data-testid="in-rir"
        onChange={(e: { target: HTMLInputElement }) => { setRir(e.target.value); persistDraft(w, r, e.target.value); }} />}
      <button type="button" className="check" disabled={!valid} onClick={complete} aria-label={editing ? `Save ${label}` : `Complete ${label}`} data-testid="check"><Icon name="check" size={26} /></button>
    </div>
  );
}

/* ---------------- Exercise block ---------------- */
/** Pre-filled values for a set: today's goal (weight × target reps), not a copy of last time. */
function suggestFor(c: ReturnType<typeof useApp>, s: Session, se: SessionExercise, ex: Exercise, prev: SetLog[], logs: SetLog[], index: number, side: SetLog['side'], warm: boolean, goal?: { weight: number | null; reps: number } | null) {
  const prevRowToday = logs.filter((l) => !l.warmup && l.side === side && l.index < index).sort((a, b) => b.index - a.index)[0];
  const pm = prev.find((p) => p.index === index && p.side === side) ?? prev.filter((p) => p.side === side)[index] ?? prev[prev.length - 1];
  let weight = goal?.weight ?? ex.approvedNext?.weight ?? pm?.weight ?? se.refWeight ?? 0;
  let reps = goal?.reps ?? (ex.approvedNext ? ex.approvedNext.reps ?? se.repMin : pm?.reps ?? se.repMin);
  if (prevRowToday) weight = prevRowToday.weight;
  if (warm) { weight = Math.round((weight * 0.5) / 5) * 5; reps = 8; }
  return { weight, reps };
}

function ExerciseBlock({ s, se, idx, open, setOpen, onDone }: { s: Session; se: SessionExercise; idx: number; open: boolean; setOpen: (b: boolean) => void; onDone: () => void }) {
  const c = useApp();
  const ex = exOf(c, se.exerciseId);
  const [how, setHow] = useState(false);
  if (!ex) return <Card><p className="err">Missing exercise definition.</p></Card>;
  const logs = c.data.sets.filter((x) => x.sessionExerciseId === se.id);
  const prev = previousSets(c.data.sessions, c.data.sets, se.exerciseId, s.id, s.date);
  const sides: SetLog['side'][] = ex.unilateral ? ['L', 'R'] : ['both'];
  const working = logs.filter((l) => !l.warmup);
  const doneCount = Math.min(se.sets * sides.length, working.length);
  const complete = working.filter((l) => l.index < se.sets).length >= se.sets * sides.length;
  const flagged = isFlagged(c, se.exerciseId, s.date);
  const mutate = (patch: Partial<SessionExercise>, toast?: string) => {
    const cur = c.latest().sessions.find((x) => x.id === s.id)!;
    return saveSession(c, { ...cur, exercises: cur.exercises.map((x) => (x.id === se.id ? { ...x, ...patch } : x)) }, [], toast);
  };
  const moveEx = (d: number) => {
    const cur = c.latest().sessions.find((x) => x.id === s.id)!;
    const arr = [...cur.exercises]; const j = idx + d; if (j < 0 || j >= arr.length) return;
    [arr[idx], arr[j]] = [arr[j], arr[idx]];
    saveSession(c, { ...cur, exercises: arr });
  };
  const prevText = prev.length ? prev.map((p) => `${fmt(p.weight, 2)}×${p.reps}${p.side !== 'both' ? p.side : ''}`).join(', ') : 'No previous sets';
  const rows: { index: number; side: SetLog['side']; warm: boolean }[] = [];
  for (let i = 0; i < se.warmups; i++) rows.push({ index: i, side: sides[0] === 'both' ? 'both' : 'both', warm: true });
  for (let i = 0; i < se.sets + se.extraSets; i++) for (const sd of sides) rows.push({ index: i, side: sd, warm: false });
  const equipChanged = prev.length > 0 && (() => {
    const ps = c.data.sessions.find((x) => x.id === prev[0].sessionId);
    const pse = ps?.exercises.find((x) => x.id === prev[0].sessionExerciseId);
    const curEq = [ex.machineName, ex.grip, ex.seat].filter(Boolean).join(' · ');
    return pse && pse.equipment !== curEq ? pse.equipment || 'none noted' : null;
  })();
  const approvedOk = approvalValid(ex.approvedNext, prev, ex.increment || 5, s.startedAt);
  const goal = sessionGoal({ prev, repMin: se.repMin, repMax: se.repMax, refWeight: se.refWeight ?? null, increment: ex.increment || 5,
    bodyweight: ex.loadType === 'bodyweight', flagged,
    approved: approvedOk ? ex.approvedNext : null });
  const goalText = goal ? `${goal.weight != null ? `${fmt(goal.weight, 2)} × ` : ''}${goal.reps}${goal.weight == null ? ' reps' : ''}` : null;
  const goalPlates = goal?.weight != null ? perSide(plateKind(ex), goal.weight) : null;
  return (
    <section className={cx('exblock', open && 'open', se.skipped && 'skipped', (complete || se.done) && 'complete')} data-testid={`ex-${ex.id}`}>
      <div className="exhead-row">
        <button type="button" className="exhead" onClick={() => setOpen(!open)} aria-expanded={open}>
          <span className="exname"><b>{ex.name}</b><small>{se.sets}×{se.repMin}–{se.repMax}{goalText ? ` · goal ${goalText}` : se.refNote && !prev.length ? ` · start ${se.refNote}` : ''}{se.skipped ? ' · skipped' : se.done && !complete ? ' · done early' : ''}</small></span>
          <span className={cx('excount', (complete || se.done) && 'ok')}>{doneCount}/{se.sets * sides.length}</span>
        </button>
        {!se.skipped && <button type="button" className={cx('exdone', (complete || se.done) && 'on')} aria-pressed={complete || se.done} aria-label={se.done ? `Reopen ${ex.name}` : `Done with ${ex.name}, go to next`}
          data-testid="ex-done" onClick={() => { const nd = !se.done; mutate({ done: nd }); if (nd) onDone(); }}><Icon name="check" size={22} /></button>}
      </div>
      {open && !se.skipped && (
        <div className="exbody">
          <p className="prev" data-testid="prev-sets"><span className="k">Previous</span> {prevText}</p>
          {goal && goalText && <p className="prev goal" data-testid="goal-sets"><span className="k">Goal</span> <b>{goalText}</b> each set{goalPlates && <> <span className="muted">({perSideText(goalPlates)})</span></>} <small className="muted">· {goal.why}{!prev.length && se.refNote ? ` (${se.refNote})` : ''}</small></p>}
          <p className="muted small">{ex.loadType === 'machine' && ex.plateLoaded ? 'lb total on both sides (plate-loaded)' : LOAD_LABEL[ex.loadType]}{ex.unilateral ? ' · log each side' : ''}{[ex.machineName, ex.grip, ex.seat].filter(Boolean).length ? ` · ${[ex.machineName, ex.grip, ex.seat && `seat ${ex.seat}`].filter(Boolean).join(' · ')}` : ''}</p>
          {ex.loadType === 'machine' && <button type="button" className="chip" data-testid="plate-loaded" aria-pressed={!!ex.plateLoaded}
            onClick={() => c.commit([{ store: 'exercises', put: { ...ex, plateLoaded: !ex.plateLoaded, updatedAt: Date.now() } }], { toast: ex.plateLoaded ? `${ex.name}: weight stack` : `${ex.name}: plate-loaded — showing plates per side` })}>
            {ex.plateLoaded ? 'Plate-loaded ✓' : 'Uses plates?'}</button>}
          {equipChanged && <p className="warn small">Equipment changed since last time (was: {equipChanged}). Compare loads with care.</p>}
          {ex.approvedNext && (approvedOk || ex.approvedNext.approvedAt >= s.startedAt) && <p className="accent small">Approved target: {fmtW(ex.approvedNext.weight)}{ex.approvedNext.reps ? ` × ${ex.approvedNext.reps}` : ''}</p>}
          {flagged && <p className="warn small" data-testid="flag-note">Symptom flagged recently — progression paused for this movement. Stop if it provokes symptoms; get assessed if they recur.</p>}
          <div className="sethdr"><span>Set</span><span>lb</span><span /><span>Reps</span>{<span>RIR</span>}<span /></div>
          {rows.map((rw) => {
            const lg = logs.find((l) => l.warmup === rw.warm && l.index === rw.index && l.side === rw.side);
            return <SetRow key={`${rw.warm ? 'w' : 's'}${rw.index}${rw.side}`} s={s} se={se} ex={ex} index={rw.index} side={rw.side} warm={rw.warm} logged={lg}
              sugg={suggestFor(c, s, se, ex, prev, logs, rw.index, rw.side, rw.warm, goal)} />;
          })}
          {complete && <ProgressionPanel s={s} se={se} ex={ex} logs={working} flagged={flagged} mutate={mutate} />}
          <div className="exactions">
            <Btn small onClick={() => mutate({ warmups: se.warmups + 1 })} testid="add-warmup">+ Warm-up</Btn>
            <Btn small onClick={() => mutate({ extraSets: se.extraSets + 1 })} testid="add-set">+ Set</Btn>
            {se.extraSets > 0 && <Btn small kind="ghost" onClick={() => mutate({ extraSets: se.extraSets - 1 })}>− Set</Btn>}
            <Btn small onClick={() => setHow(!how)} testid="howto-toggle"><Icon name="info" size={18} /> How to</Btn>
            <Btn small onClick={() => c.openModal({ title: `Flag ${ex.name}`, body: () => <SymptomSheet s={s} exerciseId={ex.id} /> })} testid="flag-btn"><Icon name="flag" size={18} /> Pain/tingling</Btn>
            <Btn small onClick={() => c.openModal({ title: `Swap ${ex.name}`, body: () => <SwapSheet s={s} se={se} /> })} testid="swap-btn"><Icon name="swap" size={18} /> Swap</Btn>
            <Btn small kind="ghost" onClick={() => mutate({ skipped: true }, `Skipped ${ex.name}`)} testid="skip-ex">Skip</Btn>
            <span className="reorder"><IconBtn icon="up" label="Move exercise up" onClick={() => moveEx(-1)} /><IconBtn icon="down" label="Move exercise down" onClick={() => moveEx(1)} /></span>
          </div>
          {how && <HowTo ex={ex} />}
        </div>
      )}
      {open && se.skipped && <div className="exbody"><Btn small onClick={() => mutate({ skipped: false })}>Unskip</Btn></div>}
    </section>
  );
}

export function progressionFor(c: ReturnType<typeof useApp>, se: SessionExercise, ex: Exercise, logs: SetLog[], flagged: boolean) {
  const ordered = logs.filter((l) => !l.warmup && l.index < se.sets).sort((a, b) => a.index - b.index || (a.side < b.side ? -1 : 1));
  const res = progression({
    repMin: se.repMin, repMax: se.repMax, prescribedSets: ordered.length, increment: ex.increment || 5, bodyweight: ex.loadType === 'bodyweight',
    symptomFlagged: flagged, formClean: se.formClean,
    workingSets: ordered.map((l) => ({ weight: l.weight, reps: l.reps, rir: l.rir ?? (se.formClean === true ? 1 : se.formClean === false ? 0 : null) })),
  });
  void c;
  return { res, ordered };
}

const isFlagged = (c: ReturnType<typeof useApp>, exerciseId: string, date: string) =>
  c.data.symptoms.some((y) => y.exerciseId === exerciseId && diffDays(date, y.date) <= 14 && diffDays(date, y.date) >= 0);

function ProgressionPanel({ se, ex, logs, flagged, mutate }: { s: Session; se: SessionExercise; ex: Exercise; logs: SetLog[]; flagged: boolean; mutate: (p: Partial<SessionExercise>, t?: string) => void }) {
  const c = useApp();
  const { res, ordered } = progressionFor(c, se, ex, logs, flagged);
  const approve = (weight: number, reps: number | null) => {
    c.commit([{ store: 'exercises', put: { ...ex, approvedNext: { weight, reps, approvedAt: Date.now() }, updatedAt: Date.now() } }]);
    mutate({ progressionDecision: 'approved' }, 'Next-session target approved');
  };
  return (
    <div className="progress-panel" data-testid="progression">
      {res.kind === 'suppressed' && <p className="warn">{res.reason} Stop the movement that provokes it. If symptoms recur, get assessed by a qualified clinician.</p>}
      {res.kind === 'ask' && (
        <div data-testid="prog-ask"><p>Top of the range on every set. Clean form and at least 1 rep left in reserve on each?</p>
          <div className="row2"><Btn onClick={() => mutate({ formClean: true })} testid="form-yes">Yes, clean</Btn><Btn kind="ghost" onClick={() => mutate({ formClean: false })} testid="form-no">No / grinding</Btn></div></div>
      )}
      {res.kind === 'repeat' && <p data-testid="prog-repeat"><b>Next time: repeat.</b> {res.reason}</p>}
      {res.kind === 'increase' && (se.progressionDecision ? <p className="accent" data-testid="prog-decided">{se.progressionDecision === 'approved' ? `Approved: ${fmtW(res.weight)} next session.` : 'Kept current load.'}</p> : (
        <div data-testid="prog-increase"><p><b>Suggest {fmtW(res.weight)} next time</b> (+{ex.increment} lb). {res.reason}</p>
          <div className="row2"><Btn kind="primary" onClick={() => approve(res.weight, null)} testid="prog-approve">Approve</Btn><Btn kind="ghost" onClick={() => mutate({ progressionDecision: 'declined' })}>Not yet</Btn></div></div>))}
      {res.kind === 'reps' && (se.progressionDecision ? <p className="accent">Target noted.</p> : (
        <div><p><b>Aim for {res.reps} reps per set next time.</b> {res.reason}</p>
          <div className="row2"><Btn kind="primary" onClick={() => approve(ordered[0].weight, res.reps)}>Approve</Btn><Btn kind="ghost" onClick={() => mutate({ progressionDecision: 'declined' })}>Not yet</Btn></div></div>))}
    </div>
  );
}

function HowTo({ ex }: { ex: Exercise }) {
  const c = useApp();
  const h = ex.howTo;
  return (
    <div className="howto" data-testid="howto">
      <p><span className="k">Setup</span> {h.setup || '—'}</p>
      <ul><li>{h.cue1 || '—'}</li><li>{h.cue2 || '—'}</li></ul>
      <p><span className="k">Common mistake</span> {h.mistake || '—'}</p>
      {h.link ? <p><a href={h.link} target="_blank" rel="noopener noreferrer">Demonstration (your saved link)</a></p> : <p className="muted small">No demo link saved. Add one you've verified.</p>}
      <Btn small kind="ghost" onClick={() => c.openModal({ title: 'Edit exercise', body: () => <ExerciseEditor ex={ex} /> })}><Icon name="edit" size={18} /> Edit</Btn>
    </div>
  );
}

function SymptomSheet({ s, exerciseId }: { s: Session | null; exerciseId: string | null }) {
  const c = useApp();
  const [kind, setKind] = useState<Symptom['kind']>('pain');
  const [loc, setLoc] = useState('Wrist');
  const [other, setOther] = useState('');
  const [notes, setNotes] = useState('');
  const save = async () => {
    const y: Symptom = { id: uid('sy-'), date: s?.date ?? c.activeDate, sessionId: s?.id ?? null, exerciseId, kind, location: loc === 'Other' ? other || 'Other' : loc, notes, createdAt: Date.now() };
    const ops: Op[] = [{ store: 'symptoms', put: y }];
    const ex = exerciseId ? exOf(c, exerciseId) : null;
    if (ex?.approvedNext) ops.push({ store: 'exercises', put: { ...ex, approvedNext: null } });
    if (await c.commit(ops, { toast: 'Flag saved — progression paused for this movement', undo: true })) c.closeModal();
  };
  return (
    <div className="sheet-form" data-testid="symptom-sheet">
      <Seg label="Symptom" value={kind} onChange={setKind} options={[{ v: 'pain', l: 'Pain' }, { v: 'tingling', l: 'Tingling' }, { v: 'numbness', l: 'Numbness' }]} />
      <div className="chips">{['Wrist', 'Fingers', 'Back', 'Elbow', 'Shoulder', 'Knee', 'Other'].map((l) => (
        <button key={l} type="button" className={cx('chip', loc === l && 'on')} aria-pressed={loc === l} onClick={() => setLoc(l)}>{l}</button>))}</div>
      {loc === 'Other' && <input className="inp" aria-label="Location" placeholder="Where?" value={other} onChange={(e: { target: HTMLInputElement }) => setOther(e.target.value)} />}
      <textarea className="inp" rows={2} aria-label="Notes" placeholder="Notes (left/right, which set, what it felt like)" value={notes} onChange={(e: { target: HTMLTextAreaElement }) => setNotes(e.target.value)} />
      <p className="notice-text">Stop the movement that provokes it. If symptoms recur, get assessed by a doctor or physio. This app doesn't diagnose, and it won't raise the load on a flagged movement.</p>
      <Btn kind="primary" block onClick={save} testid="symptom-save">Save flag</Btn>
    </div>
  );
}

function ExercisePicker({ onPick, exclude }: { onPick: (id: string) => void; exclude?: string }) {
  const c = useApp();
  const [q, setQ] = useState('');
  const list = c.data.exercises.filter((e) => !e.archived && e.id !== exclude && e.name.toLowerCase().includes(q.toLowerCase())).sort((a, b) => a.name.localeCompare(b.name));
  return (
    <>
      <input className="inp" placeholder="Search exercises" aria-label="Search exercises" value={q} onChange={(e: { target: HTMLInputElement }) => setQ(e.target.value)} />
      <ul className="list scroll">{list.map((e) => <li key={e.id}><button type="button" className="rowbtn" onClick={() => onPick(e.id)} data-testid={`pick-${e.id}`}><span><b>{e.name}</b><small>{e.loadType}</small></span></button></li>)}</ul>
      <Btn small kind="ghost" onClick={() => c.openModal({ title: 'New exercise', body: () => <ExerciseEditor /> })}><Icon name="plus" size={18} /> New exercise</Btn>
    </>
  );
}

function SwapSheet({ s, se }: { s: Session; se: SessionExercise }) {
  const c = useApp();
  const [pick, setPick] = useState<string | null>(null);
  const hasLogs = c.data.sets.some((x) => x.sessionExerciseId === se.id);
  const apply = async (future: boolean) => {
    if (!pick) return;
    const cur = c.latest().sessions.find((x) => x.id === s.id)!;
    const ex = exOf(c, pick)!;
    const ops: Op[] = [];
    const eq = [ex.machineName, ex.grip, ex.seat].filter(Boolean).join(' · ');
    const exercises = hasLogs
      ? [...cur.exercises.map((x) => (x.id === se.id ? { ...x, skipped: false } : x)), { ...se, id: uid('se-'), exerciseId: pick, done: false, formClean: null, progressionDecision: null, warmups: 0, extraSets: 0, equipment: eq }]
      : cur.exercises.map((x) => (x.id === se.id ? { ...x, exerciseId: pick, equipment: eq, formClean: null, progressionDecision: null } : x));
    ops.push({ store: 'sessions', put: { ...cur, exercises, updatedAt: Date.now() } });
    if (future) {
      const from = addDays(s.date, 1);
      ops.push(programChange(c, from, (p) => {
        const day = p.days[String(s.weekday)];
        day.items = day.items.map((it) => (it.exerciseId === se.exerciseId ? { ...it, exerciseId: pick } : it));
      }, `Swapped ${exOf(c, se.exerciseId)?.name} → ${ex.name}`));
    }
    if (await c.commit(ops, { toast: future ? `Swapped today and in the template from ${fmtDate(addDays(s.date, 1))}` : 'Swapped for today only', undo: true })) c.closeModal();
  };
  if (!pick) return <div className="sheet-form"><ExercisePicker onPick={setPick} exclude={se.exerciseId} /></div>;
  return (
    <div className="sheet-form" data-testid="swap-scope">
      <p>Swap to <b>{exOf(c, pick)?.name}</b>{hasLogs ? ' (logged sets stay with the original exercise)' : ''}.</p>
      <Btn block onClick={() => apply(false)} testid="swap-today">Today only</Btn>
      <Btn block onClick={() => apply(true)} testid="swap-future">Today and from next session onward</Btn>
      <p className="muted small">Past sessions are never changed.</p>
    </div>
  );
}

/* ---------------- Active session ---------------- */
function RunLog({ s }: { s: Session }) {
  const c = useApp();
  const run = s.run ?? { minutes: null, distance: null, effort: null, kind: 'run' as const };
  const set = (p: Partial<NonNullable<Session['run']>>) => { const cur = c.latest().sessions.find((x) => x.id === s.id)!; saveSession(c, { ...cur, run: { ...run, ...p } }); };
  return (
    <Card title="Recovery">
      <p className="muted small">Easy run 15–25 min + mobility 5–10 min. A walk or rest is fine too.</p>
      <Seg label="Activity" value={run.kind} onChange={(k) => set({ kind: k })} options={[{ v: 'run', l: 'Run' }, { v: 'walk', l: 'Walk' }, { v: 'rest', l: 'Rest' }]} />
      {run.kind !== 'rest' && <div className="grid2">
        <Field label="Minutes"><input className="inp" inputMode="numeric" aria-label="Minutes" defaultValue={str(run.minutes)} onBlur={(e: { target: HTMLInputElement }) => set({ minutes: parseNum(e.target.value) })} data-testid="run-min" /></Field>
        <Field label="Distance (mi, optional)"><input className="inp" inputMode="decimal" aria-label="Distance" defaultValue={str(run.distance)} onBlur={(e: { target: HTMLInputElement }) => set({ distance: parseNum(e.target.value) })} /></Field>
        <div className="field span2"><span className="field-l">Effort</span><Scale label="Effort" value={run.effort} onSave={(n) => set({ effort: n })} /></div>
      </div>}
      <Field label="Notes (mobility etc.)"><TextInput label="Session notes" value={s.notes} onSave={(t) => { const cur = c.latest().sessions.find((x) => x.id === s.id)!; saveSession(c, { ...cur, notes: t }); }} /></Field>
    </Card>
  );
}

function ActiveSession({ s }: { s: Session }) {
  const c = useApp();
  const [openId, setOpenId] = useState<string | null>(null);
  const [tick, setTick] = useState(Date.now());
  useEffect(() => { const t = setInterval(() => setTick(Date.now()), 1000); return () => clearInterval(t); }, []);
  const logs = c.data.sets.filter((x) => x.sessionId === s.id);
  const working = logs.filter((x) => !x.warmup).length;
  const currentId = nextPendingSet(c, s)?.se.id ?? null;
  const finished = new Set(s.exercises.filter(x => x.done || (!x.skipped && logs.filter(l =>
    l.sessionExerciseId === x.id && !l.warmup && l.index < x.sets
  ).length >= x.sets * (exOf(c,x.exerciseId)?.unilateral ? 2 : 1))).map(x=>x.id));
  // Keep the exercise you just finished open while resting or while it needs a decision; otherwise advance.
  const lastLog = [...logs].sort((a, b) => b.completedAt - a.completedAt)[0];
  const lastSe = lastLog ? s.exercises.find((x) => x.id === lastLog.sessionExerciseId) : undefined;
  let hold: string | null = null;
  if (lastSe && lastSe.id !== currentId && !lastSe.done) {
    const ex = exOf(c, lastSe.exerciseId);
    if (ex) {
      const { res } = progressionFor(c, lastSe, ex, logs.filter((l) => l.sessionExerciseId === lastSe.id), isFlagged(c, ex.id, s.date));
      const needs = res.kind === 'ask' || ((res.kind === 'increase' || res.kind === 'reps') && !lastSe.progressionDecision);
      if (needs || (s.restEndsAt != null && s.restEndsAt > tick)) hold = lastSe.id;
    }
  }
  const shown = openId ?? hold ?? currentId;
  // Floating thumb-reach action: log the next set of the open exercise, then move on to the next exercise.
  const fab = (() => {
    if (s.type !== 'lift') return null;
    const se = s.exercises.find((x) => x.id === shown && !x.skipped && !x.done);
    const exs = s.exercises.filter((x) => !x.skipped && !x.done);
    const nextEx = (from: string | null) => {
      const i = exs.findIndex((x) => x.id === from);
      return exs.slice(i + 1).find((x) => x.id === currentId) ?? exs.slice(i + 1)[0] ?? exs.find((x) => x.id === currentId) ?? null;
    };
    if (se) {
      const ex = exOf(c, se.exerciseId); const sides: string[] = ex?.unilateral ? ['L', 'R'] : ['both'];
      const done = logs.filter((l) => l.sessionExerciseId === se.id && !l.warmup);
      for (let i = 0; i < se.sets + se.extraSets; i++) for (const sd of sides)
        if (!done.some((l) => l.index === i && l.side === sd))
          return { label: `Log set ${i + 1}${sd !== 'both' ? ' ' + sd : ''}`, sub: ex?.name ?? '', icon: 'check', act: () => window.dispatchEvent(new CustomEvent('p175:complete-row', { detail: `${se.id}:s${i}${sd}` })) };
      const n = nextEx(se.id);
      if (n && n.id !== se.id) return { label: 'Next exercise', sub: exOf(c, n.exerciseId)?.name ?? '', icon: 'right', act: () => { setOpenId(n.id); window.scrollTo({ top: 0, behavior: 'smooth' }); } };
    } else if (currentId) {
      const n = s.exercises.find((x) => x.id === currentId)!;
      return { label: 'Open next', sub: exOf(c, n.exerciseId)?.name ?? '', icon: 'right', act: () => setOpenId(n.id) };
    }
    return { label: 'Finish workout', sub: `${working} working sets`, icon: 'check', act: () => finish() };
  })();
  const finish = async () => {
    const msg = s.type === 'lift' ? `Finish with ${working} working set${working === 1 ? '' : 's'} logged?${s.exercises.some((x) => x.id === currentId) ? ' Unfinished exercises are saved as partial.' : ''}` : 'Finish this session?';
    if (!confirm(msg)) return;
    const ops: Op[] = [{ store: 'sessions', put: { ...s, status: 'finished', finishedAt: Date.now(), restEndsAt: null, drafts: {}, updatedAt: Date.now() } }];
    for (const se of s.exercises) {
      const ex = exOf(c, se.exerciseId);
      if (ex?.approvedNext && logs.some((l) => l.sessionExerciseId === se.id && !l.warmup && l.weight >= ex.approvedNext!.weight && (ex.approvedNext!.reps == null || l.reps >= ex.approvedNext!.reps)) && se.progressionDecision == null)
        ops.push({ store: 'exercises', put: { ...ex, approvedNext: null } });
    }
    if (await c.commit(ops, { toast: 'Session saved', undo: true })) c.setTab('train');
  };
  const discard = async () => {
    if (!confirm(`Discard this session and its ${logs.length} logged set(s)? This can be undone for a few seconds.`)) return;
    c.commit([{ store: 'sessions', del: s.id }, ...logs.map((l) => ({ store: 'sets' as const, del: l.id }))], { toast: 'Session discarded', undo: true });
  };
  const addEx = () => c.openModal({ title: 'Add exercise', body: () => <div className="sheet-form"><ExercisePicker onPick={async (id) => {
    const cur = c.latest().sessions.find((x) => x.id === s.id)!; const ex = exOf(c, id)!;
    const se: SessionExercise = { id: uid('se-'), exerciseId: id, sets: 3, repMin: 8, repMax: 12, refNote: '', refWeight: null, skipped: false, done: false, formClean: null, progressionDecision: null, warmups: 0, extraSets: 0, equipment: [ex.machineName, ex.grip, ex.seat].filter(Boolean).join(' · ') };
    if (await saveSession(c, { ...cur, exercises: [...cur.exercises, se] }, [], `Added ${ex.name} (today only)`)) { c.closeModal(); setOpenId(se.id); }
  }} /></div> });
  return (
    <div data-testid="active-session">
      <div className="sess-head">
        {s.type==='lift' && <div className="session-strip"><strong>In session</strong><span>{finished.size} / {s.exercises.length} exercises done</span></div>}
        <div><button type="button" className="datechip" onClick={() => c.openModal({ title: 'Session date', body: () => <SessionDateSheet id={s.id} /> })} data-testid="session-date">
          {fmtDate(s.date, { weekday: true })}{s.date !== c.today ? ' · change' : ''} <Icon name="cal" size={14} /></button>
<h2>{s.title}</h2>
          {(() => { const pl = planFor(c.data.programs, c.data.overrides, s.date).plan; return s.type === 'lift' && pl.type === 'lift' && pl.title !== s.title && pl.items.some((i) => !s.exercises.some((x) => x.exerciseId === i.exerciseId)) && (
            <p className="notice small" data-testid="plan-changed">Your plan for this day is now <b>{pl.title}</b>. <button type="button" className="linkbtn" onClick={() => saveSession(c, upgradeSession(c.latest(), s, pl), [], `Updated to ${pl.title} — logged sets kept`)} data-testid="upgrade-session">Update this workout</button></p>); })()}
          {s.date !== c.today && <p className="warn small" data-testid="date-warn">Logging to {fmtDate(s.date, { weekday: true })}, not today. <button type="button" className="linkbtn" onClick={() => moveSessionDate(c, s.id, c.today)} data-testid="move-to-today">Move to today</button></p>}
          <span className="k" data-testid="working-count">{s.type === 'lift' ? `${working} working sets · ` : ''}workout time {mmss((tick - s.startedAt) / 1000)}</span></div>
        <Btn kind="primary" onClick={finish} testid="finish">Finish</Btn>
      </div>
      {s.type==='lift' && <div className="lift-track" aria-hidden="true">{s.exercises.map(x=><i key={x.id} className={x.skipped?'skip':finished.has(x.id)?'done':shown===x.id?'now':''}/>)}</div>}
      {s.type === 'run' ? <RunLog s={s} /> : s.exercises.map((se, i) => (
        <ExerciseBlock key={se.id} s={s} se={se} idx={i} open={shown === se.id} setOpen={(b) => setOpenId(b ? se.id : '__none')} onDone={() => { setOpenId(null); window.scrollTo({ top: 0, behavior: 'smooth' }); }} />
      ))}
      {s.type === 'lift' && <Btn block onClick={addEx} testid="add-exercise"><Icon name="plus" /> Add exercise</Btn>}
      <WorkoutExport date={s.date} />
      <Btn block kind="ghost" onClick={discard}>Discard session</Btn>
      {fab && <button type="button" className={cx('fab', s.restEndsAt != null && s.restEndsAt > tick && 'raised')} onClick={fab.act} data-testid="fab" aria-label={`${fab.label}: ${fab.sub}`}>
        <span><b>{fab.label}</b><small>{fab.sub}</small></span><Icon name={fab.icon} size={26} /></button>}
    </div>
  );
}

/* ---------------- Week ---------------- */
function MoveSheet({ date }: { date: string }) {
  const c = useApp();
  const [to, setTo] = useState(addDays(date, 1));
  const { weekday: wd, plan } = planFor(c.data.programs, c.data.overrides, date);
  const go = async () => {
    if (to === date) return;
    const ops: Op[] = [
      { store: 'overrides', put: { id: date, weekday: null, note: `Moved to ${to}`, createdAt: Date.now() } },
      { store: 'overrides', put: { id: to, weekday: wd, note: `Moved from ${date}`, createdAt: Date.now() } },
    ];
    if (await c.commit(ops, { toast: `${plan.title} moved to ${fmtDate(to, { weekday: true })}`, undo: true })) c.closeModal();
  };
  return (
    <div className="sheet-form">
      <p>Move <b>{plan.title}</b> from {fmtDate(date, { weekday: true })} to:</p>
      <input className="inp" type="date" aria-label="Move to date" value={to} onChange={(e: { target: HTMLInputElement }) => e.target.value && setTo(e.target.value)} data-testid="move-to" />
      <p className="muted small">Only these two dates change. Every other week stays on its normal schedule. Whatever was planned on the new date is replaced for that day.</p>
      <Btn kind="primary" block onClick={go} testid="move-go">Move</Btn>
    </div>
  );
}

function WeekView() {
  const c = useApp();
  const [ws, setWs] = useState(weekStart(c.today));
  const act = activeSession(c);
  return (
    <>
      <div className="datebar">
        <IconBtn icon="left" label="Previous week" onClick={() => setWs(addDays(ws, -7))} />
        <div className="datebar-mid"><strong>{ws === weekStart(c.today) ? 'This week' : `Week of ${fmtDate(ws)}`}</strong><span>{fmtDate(ws)} – {fmtDate(addDays(ws, 6), { year: true })}</span></div>
        <IconBtn icon="right" label="Next week" onClick={() => setWs(addDays(ws, 7))} />
      </div>
      <Card>
        <ul className="list week">{[0, 1, 2, 3, 4, 5, 6].map((i) => {
          const d = addDays(ws, i);
          const { plan, moved } = planFor(c.data.programs, c.data.overrides, d);
          const ss = c.data.sessions.filter((x) => x.date === d);
          const st = ss.find((x) => x.status === 'active') ? 'active' : ss.find((x) => x.status === 'finished') ? 'done' : ss.find((x) => x.status === 'skipped') ? 'skipped' : '';
          return (
            <li key={d} className={cx('weekday', d === c.today && 'today')} data-testid={`week-${d}`}>
              <div className="wd"><b>{dayName(weekday(d))}</b><small>{fmtDate(d)}</small></div>
              <div className="grow"><b>{plan.title}</b>{moved && <small className="pill">moved</small>}{st && <small className={cx('pill', st === 'done' && 'ok')}>{st}</small>}</div>
              <div className="wkact">
                {plan.type !== 'rest' && !ss.length && !act && <Btn small kind="primary" onClick={() => startSession(c, d)} testid={`start-${d}`}>Start</Btn>}
                {!ss.length && <IconBtn icon="swap" label={`Change workout for ${fmtDate(d)}`} onClick={() => c.openModal({ title: 'Pick a workout', body: () => <WorkoutPicker date={d} /> })} testid={`change-${d}`} />}
                {plan.type !== 'rest' && !ss.length && <IconBtn icon="cal" label={`Move ${plan.title}`} onClick={() => c.openModal({ title: 'Move session', body: () => <MoveSheet date={d} /> })} testid={`move-${d}`} />}
                {plan.type !== 'rest' && !ss.length && d <= c.today && <Btn small kind="ghost" onClick={() => { const sk = buildSession(c, d); c.commit([{ store: 'sessions', put: { ...sk, status: 'skipped', finishedAt: Date.now() } }], { toast: 'Marked skipped', undo: true }); }}>Skip</Btn>}
                {moved && !ss.length && <Btn small kind="ghost" onClick={() => c.commit([{ store: 'overrides', del: d }], { toast: 'Reset to default', undo: true })}>Reset</Btn>}
              </div>
            </li>
          );
        })}</ul>
      </Card>
      <p className="muted small">Rest days never count as missed lifts.</p>
    </>
  );
}

/* ---------------- History ---------------- */
/** Change the date a session (and every set in it) is logged under. */
export async function moveSessionDate(c: ReturnType<typeof useApp>, id: string, date: string) {
  const d = c.latest();
  const s = d.sessions.find((x) => x.id === id); if (!s || s.date === date) return;
  const ops: Op[] = [{ store: 'sessions', put: { ...s, date, updatedAt: Date.now() } }];
  for (const x of d.sets) if (x.sessionId === id) ops.push({ store: 'sets', put: { ...x, date, updatedAt: Date.now() } });
  await c.commit(ops, { toast: `Session moved to ${fmtDate(date, { weekday: true })}`, undo: true });
}

function SessionDateSheet({ id }: { id: string }) {
  const c = useApp();
  const s = c.data.sessions.find((x) => x.id === id);
  const [date, setDate] = useState(s?.date ?? c.today);
  if (!s) return <Empty>Session not found.</Empty>;
  return (
    <div className="sheet-form">
      <p className="muted small">Which day did you do this workout? All of its sets move with it.</p>
      <input className="inp" type="date" aria-label="Session date" value={date} max={c.today} onChange={(e: { target: HTMLInputElement }) => e.target.value && setDate(e.target.value)} />
      <div className="row2">
        <Btn onClick={() => setDate(c.today)}>Today</Btn>
        <Btn kind="primary" block disabled={date === s.date || date > c.today} onClick={async () => { await moveSessionDate(c, id, date); c.closeModal(); }} testid="save-session-date">Save</Btn>
      </div>
    </div>
  );
}

export function SessionDetail({ id }: { id: string }) {
  const c = useApp();
  const s = c.data.sessions.find((x) => x.id === id);
  if (!s) return <Empty>Session deleted.</Empty>;
  const sets = c.data.sets.filter((x) => x.sessionId === id);
  return (
    <div className="sheet-form">
      <p className="muted">{fmtDate(s.date, { weekday: true, year: true })} · {s.status}{(() => { const m = workoutMinutes(s, c.data.sets); return m ? ` · ${m} min` : ''; })()}
        {' '}<button type="button" className="linkbtn" onClick={() => c.openModal({ title: 'Session date', body: () => <SessionDateSheet id={s.id} /> })}>Change date</button></p>
      {s.run && <p>{s.run.kind}: {s.run.minutes ?? '—'} min · {s.run.distance ?? '—'} mi · effort {s.run.effort ?? '—'}</p>}
      {s.exercises.map((se) => {
        const ss = sets.filter((x) => x.sessionExerciseId === se.id).sort((a, b) => Number(b.warmup) - Number(a.warmup) || a.index - b.index);
        return (
          <div key={se.id} className="hist-ex"><b>{exOf(c, se.exerciseId)?.name}</b>{se.skipped && <small> · skipped</small>}
            {ss.map((x) => <HistSet key={x.id} set={x} />)}
          </div>
        );
      })}
      {s.status !== 'active' && <Btn kind="ghost" onClick={async () => { if (await c.commit([{ store: 'sessions', put: { ...s, status: 'active', finishedAt: null } }], { toast: 'Session reopened' })) { c.closeModal(); c.setTab('train'); } }} testid="reopen">Reopen session</Btn>}
      <Btn kind="danger" onClick={async () => { if (confirm('Delete this session and all its sets?') && await c.commit([{ store: 'sessions', del: s.id }, ...sets.map((x) => ({ store: 'sets' as const, del: x.id }))], { toast: 'Session deleted', undo: true })) c.closeModal(); }}>Delete session</Btn>
    </div>
  );
}

function HistSet({ set }: { set: SetLog }) {
  const c = useApp();
  return (
    <div className="hist-set">
      <span>{set.warmup ? 'W' : set.index + 1}{set.side !== 'both' ? set.side : ''}</span>
      <input className="inp setin" inputMode="decimal" aria-label="Weight" defaultValue={str(set.weight)} onBlur={(e: { target: HTMLInputElement }) => { const n = parseNum(e.target.value); if (n != null && n !== set.weight) c.commit([{ store: 'sets', put: { ...set, weight: n, updatedAt: Date.now() } }], { toast: 'Corrected', undo: true }); }} />
      <span>×</span>
      <input className="inp setin" inputMode="numeric" aria-label="Reps" defaultValue={str(set.reps)} onBlur={(e: { target: HTMLInputElement }) => { const n = parseNum(e.target.value); if (n != null && n > 0 && n !== set.reps) c.commit([{ store: 'sets', put: { ...set, reps: n, updatedAt: Date.now() } }], { toast: 'Corrected', undo: true }); }} />
      <IconBtn icon="trash" label="Delete set" onClick={() => c.commit([{ store: 'sets', del: set.id }], { toast: 'Set deleted', undo: true })} />
    </div>
  );
}

function HistoryView() {
  const c = useApp();
  const [exId, setExId] = useState('');
  const sessions = c.data.sessions.filter((s) => s.status !== 'active').sort((a, b) => (a.date === b.date ? b.startedAt - a.startedAt : a.date < b.date ? 1 : -1));
  const exSets = exId ? c.data.sets.filter((x) => x.exerciseId === exId && !x.warmup) : [];
  const byDate = new Map<string, SetLog[]>();
  for (const x of exSets.sort((a, b) => a.index - b.index)) byDate.set(x.date, [...(byDate.get(x.date) ?? []), x]);
  const used = [...new Set(c.data.sets.map((x) => x.exerciseId))];
  return (
    <>
      <Card title="Exercise history">
        <select className="inp" aria-label="Exercise" value={exId} onChange={(e: { target: HTMLSelectElement }) => setExId(e.target.value)}>
          <option value="">Choose an exercise…</option>
          {used.map((id) => <option key={id} value={id}>{exOf(c, id)?.name ?? id}</option>)}
        </select>
        {exId && <ul className="list">{[...byDate.entries()].sort((a, b) => (a[0] < b[0] ? 1 : -1)).map(([d, ss]) => (
          <li key={d}><span className="grow"><b>{fmtDate(d, { weekday: true })}</b><small> {ss.map((x) => `${fmt(x.weight, 2)}×${x.reps}${x.side !== 'both' ? x.side : ''}`).join(', ')}</small></span></li>))}</ul>}
      </Card>
      <Card title="Sessions">
        {!sessions.length ? <Empty>No sessions yet. Your first one shows up here when you finish it.</Empty> : (
          <ul className="list">{sessions.map((s) => {
            const n = c.data.sets.filter((x) => x.sessionId === s.id && !x.warmup).length;
            return <li key={s.id}><button type="button" className="rowbtn" onClick={() => c.openModal({ title: s.title, body: () => <SessionDetail id={s.id} /> })}>
              <span><b>{s.title}</b><small>{fmtDate(s.date, { weekday: true })} · {s.status}</small></span><span>{s.type === 'lift' ? `${n} sets` : s.run?.kind ?? ''}</span></button></li>;
          })}</ul>
        )}
      </Card>
    </>
  );
}

/* ---------------- Program editor ---------------- */
export function ExerciseEditor({ ex }: { ex?: Exercise }) {
  const c = useApp();
  const [e, setE] = useState<Exercise>(ex ?? { id: uid('ex-'), name: '', kind: 'isolation', loadType: 'machine', increment: 5, unilateral: false, machineName: '', grip: '', seat: '',
    howTo: { setup: '', cue1: '', cue2: '', mistake: '', link: '' }, approvedNext: null, archived: false, createdAt: Date.now(), updatedAt: Date.now() });
  const u = (p: Partial<Exercise>) => setE({ ...e, ...p });
  const hu = (p: Partial<Exercise['howTo']>) => setE({ ...e, howTo: { ...e.howTo, ...p } });
  const linkOk = !e.howTo.link || /^https:\/\/\S+$/.test(e.howTo.link);
  const save = async () => { if (!e.name.trim() || !linkOk) return; if (await c.commit([{ store: 'exercises', put: { ...e, name: e.name.trim(), updatedAt: Date.now() } }], { toast: 'Exercise saved' })) c.closeModal(); };
  const inp = (label: string, v: string, f: (s: string) => void, ph = '') => <Field label={label}><input className="inp" aria-label={label} placeholder={ph} value={v} onChange={(x: { target: HTMLInputElement }) => f(x.target.value)} /></Field>;
  return (
    <div className="sheet-form">
      {inp('Name', e.name, (s) => u({ name: s }))}
      <div className="grid2">
        <Field label="Load type"><select className="inp" aria-label="Load type" value={e.loadType} onChange={(x: { target: HTMLSelectElement }) => u({ loadType: x.target.value as LoadType })}>
          {Object.entries(LOAD_LABEL).map(([k, l]) => <option key={k} value={k}>{k} — {l}</option>)}</select></Field>
        <Field label="Smallest increment (lb)"><input className="inp" inputMode="decimal" aria-label="Increment" value={str(e.increment)} onChange={(x: { target: HTMLInputElement }) => u({ increment: parseNum(x.target.value) ?? 0 })} /></Field>
        <Field label="Type / rest"><select className="inp" aria-label="Kind" value={e.kind} onChange={(x: { target: HTMLSelectElement }) => u({ kind: x.target.value as Exercise['kind'] })}>
          <option value="compound">Compound ({c.profile.restCompoundSec}s rest)</option><option value="isolation">Isolation ({c.profile.restIsolationSec}s rest)</option></select></Field>
        <div className="field"><span className="field-l">Sides</span><Toggle checked={e.unilateral} onChange={(b) => u({ unilateral: b })} label="Log left/right separately" /></div>
        {inp('Machine', e.machineName, (s) => u({ machineName: s }), "e.g. Hammer Strength")}
        {inp('Grip', e.grip, (s) => u({ grip: s }))}
        {inp('Seat setting', e.seat, (s) => u({ seat: s }))}
      </div>
      <p className="sect">How to</p>
      {inp('Setup', e.howTo.setup, (s) => hu({ setup: s }))}
      {inp('Cue 1', e.howTo.cue1, (s) => hu({ cue1: s }))}
      {inp('Cue 2', e.howTo.cue2, (s) => hu({ cue2: s }))}
      {inp('Common mistake', e.howTo.mistake, (s) => hu({ mistake: s }))}
      {inp('Demo link (verified, https)', e.howTo.link, (s) => hu({ link: s.trim() }), 'https://…')}
      {!linkOk && <p className="err">Link must start with https://</p>}
      <div className="row2">
        {ex && <Btn kind="danger" onClick={async () => { if (await c.commit([{ store: 'exercises', put: { ...e, archived: !e.archived } }], { toast: e.archived ? 'Restored' : 'Archived (history kept)', undo: true })) c.closeModal(); }}>{e.archived ? 'Restore' : 'Archive'}</Btn>}
        <Btn kind="primary" block onClick={save} disabled={!e.name.trim() || !linkOk}>Save</Btn>
      </div>
    </div>
  );
}

function ProgramEditor() {
  const c = useApp();
  const [wd, setWd] = useState(String(weekday(c.today) === 0 ? 1 : weekday(c.today)));
  const prog = programOn(c.data.programs, addDays(c.today, 1)) ?? c.data.programs[0];
  const [day, setDay] = useState<DayPlan>(() => JSON.parse(JSON.stringify(prog.days[wd])));
  const [from, setFrom] = useState(templateEffectiveDefault(c));
  const [dirty, setDirty] = useState(false);
  const pickDay = (k: string) => { if (dirty && !confirm('Discard unsaved changes to this day?')) return; setWd(k); setDay(JSON.parse(JSON.stringify(prog.days[k]))); setDirty(false); };
  const upd = (d: DayPlan) => { setDay(d); setDirty(true); };
  const item = (i: number, p: Partial<PlanItem>) => upd({ ...day, items: day.items.map((x, j) => (j === i ? { ...x, ...p } : x)) });
  const move = (i: number, d: number) => { const a = [...day.items]; const j = i + d; if (j < 0 || j >= a.length) return; [a[i], a[j]] = [a[j], a[i]]; upd({ ...day, items: a }); };
  const valid = day.items.every((x) => x.sets > 0 && x.repMin > 0 && x.repMax >= x.repMin) && day.title.trim();
  const save = async () => {
    if (!valid) return;
    const op = programChange(c, from, (p) => { p.days[wd] = day; }, `Edited ${dayName(Number(wd), true)}`);
    if (await c.commit([op], { toast: `Template saved from ${fmtDate(from, { weekday: true })} — earlier sessions unchanged`, undo: true })) setDirty(false);
  };
  const versions = [...c.data.programs].sort((a, b) => b.createdAt - a.createdAt).slice(0, 6);
  return (
    <>
      <div className="chips daypick">{['1', '2', '3', '4', '5', '6', '0'].map((k) => <button key={k} type="button" className={cx('chip', wd === k && 'on')} onClick={() => pickDay(k)} aria-pressed={wd === k}>{dayName(Number(k))}</button>)}</div>
      <Card>
        <div className="grid2">
          <Field label="Day title"><input className="inp" aria-label="Day title" value={day.title} onChange={(e: { target: HTMLInputElement }) => upd({ ...day, title: e.target.value })} /></Field>
          <Field label="Type"><select className="inp" aria-label="Day type" value={day.type} onChange={(e: { target: HTMLSelectElement }) => upd({ ...day, type: e.target.value as DayPlan['type'] })}>
            <option value="lift">Lift</option><option value="run">Run / recovery</option><option value="rest">Rest</option></select></Field>
        </div>
        {day.type === 'lift' && <ul className="list">{day.items.map((it, i) => (
          <li key={i} className="plan-item">
            <div className="row-actions"><b className="grow">{exOf(c, it.exerciseId)?.name ?? '?'}</b>
              <IconBtn icon="up" label="Move up" onClick={() => move(i, -1)} /><IconBtn icon="down" label="Move down" onClick={() => move(i, 1)} />
              <IconBtn icon="swap" label="Change exercise" onClick={() => c.openModal({ title: 'Choose exercise', body: () => <div className="sheet-form"><ExercisePicker onPick={(id) => { item(i, { exerciseId: id }); c.closeModal(); }} /></div> })} />
              <IconBtn icon="trash" label="Remove" onClick={() => upd({ ...day, items: day.items.filter((_, j) => j !== i) })} /></div>
            <div className="grid4">
              <Field label="Sets"><input className="inp" inputMode="numeric" aria-label="Sets" value={str(it.sets)} onChange={(e: { target: HTMLInputElement }) => item(i, { sets: parseNum(e.target.value) ?? 0 })} /></Field>
              <Field label="Min reps"><input className="inp" inputMode="numeric" aria-label="Min reps" value={str(it.repMin)} onChange={(e: { target: HTMLInputElement }) => item(i, { repMin: parseNum(e.target.value) ?? 0 })} /></Field>
              <Field label="Max reps"><input className="inp" inputMode="numeric" aria-label="Max reps" value={str(it.repMax)} onChange={(e: { target: HTMLInputElement }) => item(i, { repMax: parseNum(e.target.value) ?? 0 })} /></Field>
              <Field label="Start lb"><input className="inp" inputMode="decimal" aria-label="Starting reference weight" value={str(it.refWeight)} onChange={(e: { target: HTMLInputElement }) => item(i, { refWeight: parseNum(e.target.value) })} /></Field>
            </div>
          </li>))}</ul>}
        {day.type === 'lift' && <Btn small onClick={() => c.openModal({ title: 'Add exercise', body: () => <div className="sheet-form"><ExercisePicker onPick={(id) => { upd({ ...day, items: [...day.items, { exerciseId: id, sets: 3, repMin: 8, repMax: 12, refNote: '', refWeight: null }] }); c.closeModal(); }} /></div> })}><Icon name="plus" size={18} /> Add exercise</Btn>}
        {!valid && <p className="err">Each exercise needs sets &gt; 0 and min ≤ max reps.</p>}
        <div className="row2">
          <Field label="Effective from"><input className="inp" type="date" aria-label="Effective from" value={from} onChange={(e: { target: HTMLInputElement }) => e.target.value && setFrom(e.target.value)} /></Field>
          <Btn kind="primary" onClick={save} disabled={!dirty || !valid} testid="save-program">Save template</Btn>
        </div>
        <p className="muted small">Sessions already started or logged keep their own copy and never change.</p>
      </Card>
      <Card title="Exercise library" action={<Btn small onClick={() => c.openModal({ title: 'New exercise', body: () => <ExerciseEditor /> })}><Icon name="plus" size={18} /> New</Btn>}>
        <ul className="list">{[...c.data.exercises].sort((a, b) => Number(a.archived) - Number(b.archived) || a.name.localeCompare(b.name)).map((e) => (
          <li key={e.id}><button type="button" className="rowbtn" onClick={() => c.openModal({ title: 'Edit exercise', body: () => <ExerciseEditor ex={e} /> })}>
            <span><b>{e.name}</b><small>{LOAD_LABEL[e.loadType]} · +{e.increment} lb{e.archived ? ' · archived' : ''}</small></span><Icon name="right" /></button></li>))}</ul>
      </Card>
      <Card title="Template versions">
        <ul className="list">{versions.map((v) => <li key={v.id}><span className="grow"><b>From {fmtDate(v.effectiveFrom, { year: true })}</b><small> {v.note}</small></span></li>)}</ul>
      </Card>
    </>
  );
}

/* ---------------- Pick a different workout for a day ---------------- */
/** Read-only look at a day's planned workout: each exercise with today's goal. Starting is a separate tap. */
export function WorkoutPreview({ date }: { date: string }) {
  const c = useApp();
  const { plan } = planFor(c.data.programs, c.data.overrides, date);
  const canStart = !activeSession(c) && plan.type !== 'rest' && !c.data.sessions.some((s) => s.date === date && s.status !== 'active');
  if (!plan.items.length) return <Empty>{plan.type === 'rest' ? 'Rest day — nothing planned.' : 'No exercises planned for this day.'}</Empty>;
  const rows = plan.items.map((it) => {
    const ex = c.data.exercises.find((e) => e.id === it.exerciseId);
    const prev = previousSets(c.data.sessions, c.data.sets, it.exerciseId, null, addDays(date, -1));
    const ok = approvalValid(ex?.approvedNext, prev, ex?.increment || 5, Date.now());
    const goal = ex ? sessionGoal({ prev, repMin: it.repMin, repMax: it.repMax, refWeight: it.refWeight ?? null, increment: ex.increment || 5,
      bodyweight: ex.loadType === 'bodyweight', flagged: false, approved: ok ? ex.approvedNext : null }) : null;
    const plates = goal?.weight != null && ex ? perSide(plateKind(ex), goal.weight) : null;
    const goalText = goal ? `${goal.weight != null ? `${fmt(goal.weight, 2)} × ` : ''}${goal.reps}${goal.weight == null ? ' reps' : ''}` : '';
    return { it, ex, prev, goal, plates, goalText };
  });
  const text = [`${plan.title} — ${fmtDate(date, { weekday: true })}`, ...rows.map(({ it, ex, goalText, plates }, n) =>
    `${n + 1}. ${ex?.name ?? 'Exercise'} — ${it.sets}×${it.repMin}–${it.repMax}${goalText ? ` · goal ${goalText}${plates ? ` (${+plates.side.toFixed(2)}/side)` : ''}` : ''}`)].join('\n');
  return (
    <div data-testid="workout-preview">
      <Btn small onClick={async () => { const ok = await copyText(text); c.toast({ text: ok ? 'Workout copied — paste it anywhere' : 'Copy failed', error: !ok }); }} testid="preview-copy"><Icon name="copy" size={18} /> Copy workout</Btn>
      <ol className="list preview-list">
        {plan.items.map((it, n) => {
          const ex = c.data.exercises.find((e) => e.id === it.exerciseId);
          const prev = previousSets(c.data.sessions, c.data.sets, it.exerciseId, null, addDays(date, -1));
          const ok = approvalValid(ex?.approvedNext, prev, ex?.increment || 5, Date.now());
          const goal = ex ? sessionGoal({ prev, repMin: it.repMin, repMax: it.repMax, refWeight: it.refWeight ?? null, increment: ex.increment || 5,
            bodyweight: ex.loadType === 'bodyweight', flagged: false, approved: ok ? ex.approvedNext : null }) : null;
          const plates = goal?.weight != null && ex ? perSide(plateKind(ex), goal.weight) : null;
          const last = prev.filter((p) => !p.warmup).map((p) => `${fmt(p.weight, 2)}×${p.reps}`).join(', ');
          return (
            <li key={`${it.exerciseId}-${n}`} data-testid="preview-ex">
              <div className="preview-row">
                <b>{ex?.name ?? 'Missing exercise'}</b>
                <span className="muted">{it.sets}×{it.repMin}–{it.repMax}</span>
              </div>
              {goal && <small>Goal <b>{goal.weight != null ? `${fmt(goal.weight, 2)} × ` : ''}{goal.reps}{goal.weight == null ? ' reps' : ''}</b>{plates ? ` (${perSideText(plates)})` : ''}</small>}
              {last && <small className="muted">Last: {last}</small>}
            </li>
          );
        })}
      </ol>
      {canStart && date === c.today && <Btn kind="primary" onClick={() => { c.closeModal(); startSession(c, date); }} testid="preview-start"><Icon name="play" /> Start workout</Btn>}
    </div>
  );
}

export function WorkoutPicker({ date }: { date: string }) {
  const c = useApp();
  const prog = programOn(c.data.programs, date) ?? c.data.programs[0];
  const cur = planFor(c.data.programs, c.data.overrides, date);
  const natural = weekday(date);
  const act = activeSession(c);
  const canStart = date <= c.today && !act;
  const pick = async (wd: number | null) => {
    const op: Op = wd === natural ? { store: 'overrides', del: date }
      : { store: 'overrides', put: { id: date, weekday: wd, note: wd == null ? 'Rest instead' : `Picked ${prog.days[String(wd)].title}`, createdAt: Date.now() } };
    const title = wd == null ? 'Rest' : prog.days[String(wd)].title;
    if (!(await c.commit([op], { toast: `${fmtDate(date, { weekday: true })}: ${title}`, undo: true }))) return;
    c.closeModal();
    if (wd != null && canStart && prog.days[String(wd)].type !== 'rest') await startSession(c, date);
  };
  const order = [1, 2, 3, 4, 5, 6, 0];
  return (
    <div className="sheet-form" data-testid="workout-picker">
      <p className="muted small">What are you doing {date === c.today ? 'today' : `on ${fmtDate(date, { weekday: true })}`}? {canStart ? 'Picking a workout starts it.' : act ? 'Finish your current session first to start this one.' : 'It will be ready to start that day.'} Only this date changes — the rest of your schedule stays the same.</p>
      <ul className="list">{order.map((wd) => {
        const p = prog.days[String(wd)];
        const on = cur.weekday === wd && cur.plan.type !== 'rest' || (p.type === 'rest' && cur.plan.type === 'rest' && cur.weekday === wd);
        return (
          <li key={wd}><button type="button" className="rowbtn" onClick={() => pick(wd)} data-testid={`pick-day-${wd}`} aria-current={on ? 'true' : undefined}>
            <span><b>{p.title}{on ? ' · planned' : ''}</b><small>{dayName(wd, true)}'s workout · {p.type === 'lift' ? `${p.items.length} exercises` : p.type === 'run' ? 'run / mobility' : 'rest'}</small></span>
            <span>{canStart && p.type !== 'rest' ? 'Start' : 'Pick'}</span></button></li>
        );
      })}
        <li><button type="button" className="rowbtn" onClick={() => pick(null)} data-testid="pick-rest"><span><b>Rest / travel day</b><small>Nothing planned</small></span><span>Pick</span></button></li>
      </ul>
    </div>
  );
}

/* ---------------- Train page ---------------- */
export function Train() {
  const c = useApp();
  const act = activeSession(c);
  const [seg, setSeg] = useState<'session' | 'week' | 'history' | 'program'>(() => (sessionStorage.getItem('trainTab') as 'program' | null) ?? (act ? 'session' : 'week'));
  useEffect(() => { sessionStorage.removeItem('trainTab'); }, []);
  useEffect(() => { if (act && seg === 'week' && act.startedAt > Date.now() - 3000) setSeg('session'); }, [act?.id]);
  return (
    <div className="page" data-testid="page-train">
      <Seg label="Train sections" value={seg} onChange={setSeg} testid="train-seg"
        options={[{ v: 'session', l: act ? 'Session •' : 'Session' }, { v: 'week', l: 'Week' }, { v: 'history', l: 'History' }, { v: 'program', l: 'Program' }]} />
      {seg === 'session' && (act ? <ActiveSession s={act} /> : (
        <Card><Empty>No active session.</Empty>
          {planFor(c.data.programs, c.data.overrides, c.today).plan.type !== 'rest'
            ? <Btn kind="primary" block onClick={() => startSession(c, c.today)} testid="start-today"><Icon name="play" /> Start {planFor(c.data.programs, c.data.overrides, c.today).plan.title}</Btn>
            : <p className="muted">Today is a rest day.</p>}
          <Btn block onClick={() => c.openModal({ title: 'Pick a workout', body: () => <WorkoutPicker date={c.today} /> })} testid="pick-workout"><Icon name="swap" size={18} /> Do a different workout</Btn>
          <Btn block kind="ghost" onClick={() => c.openModal({ title: 'Flag a symptom', body: () => <SymptomSheet s={null} exerciseId={null} /> })}><Icon name="flag" size={18} /> Flag pain / tingling / numbness</Btn>
        </Card>))}
      {seg === 'week' && <WeekView />}
      {seg === 'history' && <HistoryView />}
      {seg === 'program' && <ProgramEditor />}
    </div>
  );
}
