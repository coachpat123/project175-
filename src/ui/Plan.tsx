import { PublicProfileSection } from './Social';
import { useState, useEffect } from 'react';
import { useApp, uid } from '../store';
import { Btn, Icon, IconBtn, Field, NumInput, TextInput, Toggle, fmt, parseNum, download, cx, Seg } from './kit';
import { fmtDate, addDays } from '../lib/dates';
import { carbsFor, goalOn, latestWeight } from '../lib/calc';
import { newGoal } from '../actions';
import { AccountSection } from './Account';
import { buildBackup, validateBackup, csvExports, type Validation } from '../lib/backup';
import type { Profile, Supplement, AppData } from '../lib/types';

function Section({ id, title, children, open, setOpen, sub }: { id: string; title: string; sub?: string; children?: unknown; open: string | null; setOpen: (s: string | null) => void }) {
  const on = open === id;
  return (
    <section className={cx('card', 'acc', on && 'open')} data-testid={`plan-${id}`}>
      <button type="button" className="acc-h" aria-expanded={on} onClick={() => setOpen(on ? null : id)}>
        <span><b>{title}</b>{sub && <small>{sub}</small>}</span><span className={cx('chev', on && 'up')}>›</span>
      </button>
      {on && <div className="acc-b">{children}</div>}
    </section>
  );
}

/** 65 → 5′5″, 66 → 5′6″ (feet are always rounded down; inches to the nearest half). */
export function ftIn(totalIn: number): { ft: number; inch: number } {
  const t = Math.round(totalIn * 2) / 2;
  const ft = Math.floor(t / 12);
  return { ft, inch: +(t - ft * 12).toFixed(1) };
}

function ProfileSection() {
  const c = useApp();
  const p = c.profile;
  const set = (patch: Partial<Profile>) => c.commit([{ store: 'profile', put: { ...p, ...patch, updatedAt: Date.now() } }], { toast: 'Saved' });
  const lw = latestWeight(c.data.checkins);
  const num = (label: string, k: keyof Profile, dec = true) => (
    <Field label={label}><NumInput label={label} decimal={dec} value={p[k] as number} onSave={(n) => n != null && n > 0 && set({ [k]: n } as Partial<Profile>)} testid={`pf-${String(k)}`} /></Field>
  );
  const time = (label: string, k: keyof Profile) => (
    <Field label={label}><input className="inp" type="time" aria-label={label} value={p[k] as string} onChange={(e: { target: HTMLInputElement }) => set({ [k]: e.target.value } as Partial<Profile>)} /></Field>
  );
  return (
    <>
      <div className="grid2">
        <Field label="Name"><TextInput label="Name" value={p.name} onSave={(s) => set({ name: s })} /></Field>
        {num('Age', 'age', false)}
        <Field label="Height"><div className="row2 ht">
          <NumInput label="Height feet" decimal={false} value={ftIn(p.heightIn).ft} onSave={(n) => n != null && n >= 3 && n <= 8 && set({ heightIn: n * 12 + ftIn(p.heightIn).inch })} testid="pf-height-ft" /><span>ft</span>
          <NumInput label="Height inches" value={ftIn(p.heightIn).inch} onSave={(n) => n != null && n >= 0 && n < 12 && set({ heightIn: ftIn(p.heightIn).ft * 12 + n })} testid="pf-height-in" /><span>in</span>
        </div></Field>
        {num('Starting weight (lb)', 'startWeight')}
        {num('Goal weight (lb)', 'goalWeight')}
        {num('Review cycle (weeks)', 'reviewCycleWeeks', false)}
        <Field label="Cycle started"><input className="inp" type="date" aria-label="Cycle start" value={p.cycleStart} onChange={(e: { target: HTMLInputElement }) => e.target.value && set({ cycleStart: e.target.value })} /></Field>
        <Field label="Timezone" hint="Sets which calendar day 'today' is. Past log dates never move."><TextInput label="Timezone" value={p.timezone} onSave={(s) => { try { new Intl.DateTimeFormat('en-US', { timeZone: s }); set({ timezone: s }); } catch { c.toast({ text: 'Unknown timezone — use e.g. America/Chicago', error: true }); } }} /></Field>
      </div>
      <p className="muted small" data-testid="pf-summary">{ftIn(p.heightIn).ft}′{ftIn(p.heightIn).inch}″ ({fmt(p.heightIn, 1)} in) · {lw ? `latest ${lw.weight} lb on ${fmtDate(lw.date)} → ${fmt(p.goalWeight - lw.weight, 1)} lb to goal` : `${fmt(p.goalWeight - p.startWeight, 1)} lb to gain`} · cycle ends {fmtDate(addDays(p.cycleStart, p.reviewCycleWeeks * 7), { year: true })}</p>
      <p className="sect">Schedule</p>
      <div className="grid2">{time('Wake', 'wakeTime')}{time('Gym', 'gymTime')}{time('Nap', 'napTime')}{time('Work starts', 'workStart')}{time('Work ends', 'workEnd')}</div>
    </>
  );
}

function GoalsSection() {
  const c = useApp();
  const g = goalOn(c.data.goals, c.today)!;
  const [f, setF] = useState({ kcal: String(g.kcal), protein: String(g.protein), carbs: String(g.carbs), fat: String(g.fat), min: String(g.weeklyGainMin), max: String(g.weeklyGainMax), date: c.today });
  useEffect(() => { setF({ kcal: String(g.kcal), protein: String(g.protein), carbs: String(g.carbs), fat: String(g.fat), min: String(g.weeklyGainMin), max: String(g.weeklyGainMax), date: c.today }); }, [g.id]);
  const n = { kcal: parseNum(f.kcal), protein: parseNum(f.protein), carbs: parseNum(f.carbs), fat: parseNum(f.fat), min: parseNum(f.min), max: parseNum(f.max) };
  const valid = Object.values(n).every((x) => x != null && x >= 0) && n.kcal! > 0 && n.max! >= n.min!;
  const macroKcal = valid ? 4 * n.protein! + 4 * n.carbs! + 9 * n.fat! : 0;
  const dirty = valid && (n.kcal !== g.kcal || n.protein !== g.protein || n.carbs !== g.carbs || n.fat !== g.fat || n.min !== g.weeklyGainMin || n.max !== g.weeklyGainMax);
  const save = async () => {
    if (!valid) return;
    await c.commit([{ store: 'goals', put: newGoal(g, { kcal: n.kcal!, protein: n.protein!, carbs: n.carbs!, fat: n.fat!, weeklyGainMin: n.min!, weeklyGainMax: n.max!, note: 'Edited in Plan' }, f.date) }], { toast: `Targets saved from ${fmtDate(f.date)} — history kept`, undo: true });
  };
  const inp = (label: string, k: keyof typeof f, tid?: string) => <Field label={label}><input className="inp" inputMode="decimal" aria-label={label} value={f[k]} onChange={(e: { target: HTMLInputElement }) => setF({ ...f, [k]: e.target.value })} data-testid={tid} /></Field>;
  const hist = [...c.data.goals].sort((a, b) => (a.effectiveDate === b.effectiveDate ? b.createdAt - a.createdAt : a.effectiveDate < b.effectiveDate ? 1 : -1));
  return (
    <>
      <div className="grid2">{inp('Calories', 'kcal', 'goal-kcal')}{inp('Protein (g)', 'protein')}{inp('Carbs (g)', 'carbs', 'goal-carbs')}{inp('Fat (g)', 'fat')}{inp('Weekly gain min (lb)', 'min')}{inp('Weekly gain max (lb)', 'max')}</div>
      {valid && Math.abs(macroKcal - n.kcal!) > 25 && <p className="warn small">Macros add up to {fmt(macroKcal)} kcal, not {fmt(n.kcal)}.
        {carbsFor(n.kcal!, n.protein!, n.fat!) != null && <Btn small kind="ghost" onClick={() => setF({ ...f, carbs: String(carbsFor(n.kcal!, n.protein!, n.fat!)) })} testid="recalc-carbs">Set carbs to {carbsFor(n.kcal!, n.protein!, n.fat!)} g</Btn>}</p>}
      {!valid && <p className="err">Targets must be numbers ≥ 0, calories &gt; 0, and min pace ≤ max pace.</p>}
      <div className="row2">
        <Field label="Effective from"><input className="inp" type="date" aria-label="Effective from" value={f.date} onChange={(e: { target: HTMLInputElement }) => e.target.value && setF({ ...f, date: e.target.value })} /></Field>
        <Btn kind="primary" disabled={!dirty} onClick={save} testid="goal-save">Save targets</Btn>
      </div>
      <p className="sect">History</p>
      <ul className="list compact">{hist.map((h) => <li key={h.id}><span className="grow"><b>{h.effectiveDate <= '2000-01-01' ? 'Start' : fmtDate(h.effectiveDate, { year: true })}</b><small> {h.kcal} kcal · P {h.protein} · C {h.carbs} · F {h.fat} · {h.note}</small></span></li>)}</ul>
      <p className="muted small">These are trial settings. Past days are always judged against the targets in force on that day.</p>
    </>
  );
}

function SettingsSection() {
  const c = useApp();
  const p = c.profile;
  const set = (patch: Partial<Profile>) => c.commit([{ store: 'profile', put: { ...p, ...patch, updatedAt: Date.now() } }], { toast: 'Saved' });
  return (
    <>
      <Field label="Appearance"><Seg label="Theme" value={p.theme} onChange={(t) => set({ theme: t })} options={[{ v: 'dark', l: 'Dark' }, { v: 'light', l: 'Light' }]} /></Field>
      <div className="grid2">
        <Field label="Rest — compound (s)"><NumInput label="Compound rest" decimal={false} value={p.restCompoundSec} onSave={(n) => n && n > 0 && set({ restCompoundSec: n })} /></Field>
        <Field label="Rest — isolation (s)"><NumInput label="Isolation rest" decimal={false} value={p.restIsolationSec} onSave={(n) => n && n > 0 && set({ restIsolationSec: n })} /></Field>
        <Field label="Review: min weigh-ins / week"><NumInput label="Min weigh-ins" decimal={false} value={p.reviewMinWeighIns} onSave={(n) => n != null && n >= 1 && n <= 7 && set({ reviewMinWeighIns: n })} /></Field>
        <Field label="Review: min complete food logs / week"><NumInput label="Min food logs" decimal={false} value={p.reviewMinFoodLogs} onSave={(n) => n != null && n >= 1 && n <= 7 && set({ reviewMinFoodLogs: n })} /></Field>
      </div>
      <p className="muted small">Units: pounds and inches. Weights show to 0.1 lb; stored values keep full precision.</p>
      <Field label="Blank RIR counts as" hint="Used when you log a set without typing reps in reserve. Weight increases are only suggested at 1+ RIR.">
        <Seg label="Blank RIR" value={p.blankRir === undefined ? '0' : p.blankRir === null ? 'blank' : String(p.blankRir)} onChange={(v) => set({ blankRir: v === 'blank' ? null : Number(v) })}
          options={[{ v: '0', l: '0' }, { v: '1', l: '1' }, { v: '2', l: '2' }, { v: 'blank', l: 'Leave blank' }]} /></Field>
      <Toggle checked={p.shareSymptoms} onChange={(b) => set({ shareSymptoms: b })} label="Include symptoms in weekly copy by default" />
    </>
  );
}

function RemindersSection() {
  const c = useApp();
  const p = c.profile;
  const set = (k: keyof Profile['reminders'], b: boolean) => c.commit([{ store: 'profile', put: { ...p, reminders: { ...p.reminders, [k]: b } } }]);
  return (
    <>
      <Toggle checked={p.reminders.backup} onChange={(b) => set('backup', b)} label="Weekly backup reminder" />
      <Toggle checked={p.reminders.prep} onChange={(b) => set('prep', b)} label="Meal prep on Sunday & Wednesday" />
      <Toggle checked={p.reminders.review} onChange={(b) => set('review', b)} label="Sunday weekly review" />
      <Toggle checked={p.reminders.measure} onChange={(b) => set('measure', b)} label="Measurements every 2 weeks" />
      <p className="muted small">Reminders appear as cards on Today. Push notifications need a server and aren't part of this private, offline version.</p>
    </>
  );
}

function SupplementsSection() {
  const c = useApp();
  const list = c.data.supplements.filter((s) => !s.archived).sort((a, b) => a.order - b.order);
  const archived = c.data.supplements.filter((s) => s.archived);
  const put = (s: Supplement, toast?: string) => c.commit([{ store: 'supplements', put: s }], { toast, undo: !!toast });
  const move = (s: Supplement, d: number) => { const i = list.indexOf(s); const o = list[i + d]; if (o) c.commit([{ store: 'supplements', put: { ...s, order: o.order } }, { store: 'supplements', put: { ...o, order: s.order } }]); };
  return (
    <>
      {list.map((s) => (
        <div key={s.id} className="supp-edit">
          <div className="row-actions"><TextInput label="Supplement name" value={s.name} onSave={(v) => v.trim() && put({ ...s, name: v.trim() })} />
            <IconBtn icon="up" label={`Move ${s.name} up`} onClick={() => move(s, -1)} />
            <IconBtn icon="trash" label={`Archive ${s.name}`} onClick={() => put({ ...s, archived: true }, `Archived ${s.name}`)} /></div>
          <div className="grid4">
            <Field label="Dose"><TextInput label={`${s.name} dose`} value={s.dose} placeholder="blank = unknown" onSave={(v) => put({ ...s, dose: v })} /></Field>
            <Field label="Unit"><TextInput label={`${s.name} unit`} value={s.unit} placeholder="g, mg…" onSave={(v) => put({ ...s, unit: v })} /></Field>
            <Field label="Time"><TextInput label={`${s.name} time`} value={s.time} placeholder="e.g. post-gym" onSave={(v) => put({ ...s, time: v })} /></Field>
            <Field label="Caffeine"><TextInput label={`${s.name} caffeine`} value={s.caffeine} placeholder="mg" onSave={(v) => put({ ...s, caffeine: v })} /></Field>
          </div>
          <TextInput label={`${s.name} label notes`} value={s.notes} placeholder="Label notes" onSave={(v) => put({ ...s, notes: v })} />
        </div>
      ))}
      <Btn small onClick={() => put({ id: uid('sp-'), name: 'New supplement', dose: '', unit: '', time: '', caffeine: '', notes: '', archived: false, order: (list[list.length - 1]?.order ?? 0) + 1, createdAt: Date.now() })} testid="add-supp"><Icon name="plus" size={18} /> Add</Btn>
      {archived.length > 0 && <p className="muted small">Archived: {archived.map((s) => <button key={s.id} type="button" className="linkbtn" onClick={() => put({ ...s, archived: false }, `Restored ${s.name}`)}>{s.name}</button>)}</p>}
      <p className="muted small">No default doses or purchase recommendations — fill in only what your labels say.</p>
    </>
  );
}

function DataSection() {
  const c = useApp();
  const [photos, setPhotos] = useState(false);
  const [pending, setPending] = useState<{ v: Validation; name: string } | null>(null);
  const [est, setEst] = useState<string>('');
  const [persisted, setPersisted] = useState<boolean | null>(null);
  useEffect(() => {
    navigator.storage?.estimate?.().then((e) => setEst(`${fmt((e.usage ?? 0) / 1024, 0)} KB used`)).catch(() => {});
    navigator.storage?.persisted?.().then(setPersisted).catch(() => {});
  }, []);
  const stamp = () => new Date().toISOString().slice(0, 16).replace(/[:T]/g, '-');
  const exportJson = async () => {
    download(`project175-backup-${stamp()}.json`, JSON.stringify(buildBackup(c.data, photos)));
    await c.commit([{ store: 'profile', put: { ...c.profile, lastBackupAt: Date.now() } }], { toast: 'Backup downloaded' });
  };
  const onFile = async (files: FileList | null) => {
    const f = files?.[0]; if (!f) return;
    let raw: unknown;
    try { raw = JSON.parse(await f.text()); } catch { setPending({ v: { ok: false, errors: ['File is not valid JSON.'] }, name: f.name }); return; }
    setPending({ v: validateBackup(raw), name: f.name });
  };
  const doRestore = async () => {
    if (!pending?.v.ok) return;
    const incoming: AppData = pending.v.data;
    // Rollback snapshot: keep a copy in the database and download it.
    const rollback = buildBackup(c.data, true);
    download(`project175-rollback-${stamp()}.json`, JSON.stringify(rollback));
    const withRollback: AppData = { ...incoming, meta: [...incoming.meta.filter((m) => m.key !== 'rollback'), { key: 'rollback', value: { at: Date.now(), file: { ...rollback, data: { ...rollback.data, meta: rollback.data.meta.filter((m) => m.key !== 'rollback') } } } }] };
    if (!withRollback.meta.some((m) => m.key === 'seeded')) withRollback.meta.push({ key: 'seeded', value: Date.now() });
    if (await c.restore(withRollback)) { setPending(null); c.toast({ text: 'Backup restored. A rollback copy was saved.' }); }
  };
  const rb = c.data.meta.find((m) => m.key === 'rollback')?.value as { at: number; file: unknown } | undefined;
  const undoRestore = async () => {
    if (!rb || !confirm(`Return to your data from before the restore on ${new Date(rb.at).toLocaleString()}?`)) return;
    const v = validateBackup(rb.file);
    if (v.ok && await c.restore(v.data)) c.toast({ text: 'Rolled back to pre-restore data' });
  };
  const csvs = () => { for (const [n, t] of Object.entries(csvExports(c.data))) download(`project175-${n}`, t, 'text/csv'); };
  return (
    <>
      <div className="notice-text">
        <p><b>Your data lives only in this browser on this device.</b> Clearing website data, or deleting the Home Screen app, erases it. Phone and desktop don't sync in this version. Back up weekly.</p>
        <p className="muted small">{c.profile.lastBackupAt ? `Last backup ${new Date(c.profile.lastBackupAt).toLocaleString()}` : 'No backup yet'}{est ? ` · ${est}` : ''}{persisted != null ? ` · persistent storage ${persisted ? 'granted' : 'not granted'}` : ''}</p>
      </div>
      <Toggle checked={photos} onChange={setPhotos} label={`Include progress photos (${c.data.photos.length})`} />
      <Btn kind="primary" block onClick={exportJson} testid="export-json"><Icon name="down" /> Download backup (JSON)</Btn>
      <Btn block onClick={csvs} testid="export-csv">Download CSV exports</Btn>
      <p className="sect">Restore</p>
      <label className="btn soft block filebtn">Choose backup file…<input type="file" accept="application/json,.json" data-testid="restore-file" onChange={(e: { target: HTMLInputElement }) => { onFile(e.target.files); e.target.value = ''; }} /></label>
      {pending && (pending.v.ok ? (
        <div className="sheet-form inset" data-testid="restore-preview">
          <p><b>{pending.name}</b> is valid. It will <b>replace</b> everything on this device:</p>
          <ul className="list compact">{Object.entries(pending.v.counts).filter(([k]) => k !== 'meta').map(([k, n]) => <li key={k}><span className="grow">{k}</span><b>{n}</b><small> (now {(c.data as unknown as Record<string, unknown[]>)[k].length})</small></li>)}</ul>
          {pending.v.warnings.map((w) => <p key={w} className="warn small">{w}</p>)}
          <p className="muted small">A rollback copy of your current data is downloaded and kept first.</p>
          <div className="row2"><Btn kind="ghost" onClick={() => setPending(null)}>Cancel</Btn><Btn kind="danger" block onClick={doRestore} testid="restore-confirm">Replace and restore</Btn></div>
        </div>
      ) : (
        <div className="errbox" data-testid="restore-error"><b>Can't restore {pending.name}.</b> Nothing was changed.<ul>{pending.v.errors.map((e) => <li key={e}>{e}</li>)}</ul><Btn small onClick={() => setPending(null)}>OK</Btn></div>
      ))}
      {rb && <Btn kind="ghost" block onClick={undoRestore}>Undo last restore ({new Date(rb.at).toLocaleDateString()})</Btn>}
      <p className="muted small">Health data never leaves this device: no analytics, no external AI, no accounts. Opt-in authenticated sync could come later.</p>
    </>
  );
}

export function Plan() {
  const c = useApp();
  const [open, setOpen] = useState<string | null>(null);
  const g = goalOn(c.data.goals, c.today);
  return (
    <div className="page" data-testid="page-plan">
      <Section id="account" title="Account & sync" sub={c.sync.session ? `${c.sync.session.user.email} · ${c.sync.status === 'error' ? 'sync problem' : c.sync.status === 'syncing' ? 'syncing…' : 'synced'}` : 'Optional — back up and use on more devices'} open={open} setOpen={setOpen}><AccountSection /></Section>
      <Section id="public" title="Public profile" sub={c.sync.session ? 'Leaderboard and a shareable workout page' : 'Needs an account'} open={open} setOpen={setOpen}><PublicProfileSection /></Section>
      <Section id="profile" title="Profile & schedule" sub={`${c.profile.name} · ${c.profile.startWeight} → ${c.profile.goalWeight} lb`} open={open} setOpen={setOpen}><ProfileSection /></Section>
      <Section id="goals" title="Goals" sub={g ? `${g.kcal} kcal · ${g.protein} P · ${g.carbs} C · ${g.fat} F` : ''} open={open} setOpen={setOpen}><GoalsSection /></Section>
      <Section id="workouts" title="Workouts" sub="Weekly template, exercises, how-to" open={open} setOpen={setOpen}>
        <Btn block onClick={() => { sessionStorage.setItem('trainTab', 'program'); c.setTab('train'); }} testid="goto-program">Open program editor</Btn>
      </Section>
      <Section id="recipes" title="Recipes & saved meals" sub={`${c.data.recipes.filter((r) => !r.archived).length} saved`} open={open} setOpen={setOpen}>
        <Btn block onClick={() => { sessionStorage.setItem('eatTab', 'recipes'); c.setTab('eat'); }}>Open Eat → Recipes</Btn>
      </Section>
      <Section id="supps" title="Supplements" sub={`${c.data.supplements.filter((s) => !s.archived).length} on checklist`} open={open} setOpen={setOpen}><SupplementsSection /></Section>
      <Section id="settings" title="Units, timers & review rules" open={open} setOpen={setOpen}><SettingsSection /></Section>
      <Section id="reminders" title="Reminders" open={open} setOpen={setOpen}><RemindersSection /></Section>
      <Section id="data" title="Backups & data" sub={c.profile.lastBackupAt ? `Last ${new Date(c.profile.lastBackupAt).toLocaleDateString()}` : 'Not backed up yet'} open={open} setOpen={setOpen}><DataSection /></Section>
      <Btn kind="ghost" block onClick={() => { if (confirm('Run setup again? Your logged history stays. New targets and program start today.')) c.commit([{ store: 'meta', put: { key: 'onboarding', value: 'pending' } }]); }} testid="rerun-setup">Run setup again</Btn>
      <p className="muted small center">CryptoFit · private &amp; offline</p>
    </div>
  );
}
