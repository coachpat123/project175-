import { Masthead } from './ui/Studio';
import { useEffect, useRef } from 'react';
import { publicOn, publishWorkouts } from './lib/social';
import { AppCtx, useAppState, useApp, useToasts } from './store';
import type { AppData } from './lib/types';
import { Icon, Btn, cx } from './ui/kit';
import { Today, LateNightBanner } from './ui/Today';
import { Train, RestBar } from './ui/Train';
import { Eat } from './ui/Eat';
import { Progress } from './ui/Progress';
import { Plan } from './ui/Plan';
import { activeSession } from './actions';
import { Onboarding } from './ui/Onboarding';

const TABS = [
  { id: 'today', label: 'Today', icon: 'today' },
  { id: 'train', label: 'Train', icon: 'train' },
  { id: 'eat', label: 'Eat', icon: 'eat' },
  { id: 'progress', label: 'Progress', icon: 'progress' },
  { id: 'plan', label: 'Plan', icon: 'plan' },
];

function Nav() {
  const c = useApp();
  const act = activeSession(c);
  return (
    <nav className="nav" aria-label="Main">
      <div className="brand" aria-hidden="true"><b>Crypto</b><span>Fit</span></div>
      {TABS.map((t) => (
        <button key={t.id} type="button" className={cx('navbtn', c.tab === t.id && 'on')} aria-current={c.tab === t.id ? 'page' : undefined}
          onClick={() => c.setTab(t.id)} data-testid={`tab-${t.id}`}>
          <Icon name={t.icon} /><span>{t.label}</span>{t.id === 'train' && act && <i className="dot" aria-label="Workout in progress" />}
        </button>
      ))}
    </nav>
  );
}

function ResumePill() {
  const c = useApp();
  const act = activeSession(c);
  if (!act || c.tab === 'train') return null;
  const n = c.data.sets.filter((s) => s.sessionId === act.id && !s.warmup).length;
  return (
    <button type="button" className="resume" onClick={() => c.setTab('train')} data-testid="resume-pill">
      <Icon name="play" size={18} /><span><b>Resume {act.title}</b><small>{n} working sets logged</small></span>
    </button>
  );
}

function Modal() {
  const c = useApp();
  const ref = useRef<HTMLDivElement | null>(null);
  useEffect(() => {
    if (!c.modal) return;
    const k = (e: KeyboardEvent) => { if (e.key === 'Escape') c.closeModal(); };
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
  }, [c.modal]);
  if (!c.modal) return null;
  return (
    <div className="scrim" onClick={(e: { target: unknown; currentTarget: unknown }) => { if (e.target === e.currentTarget) c.closeModal(); }}>
      <div className={c.modal.full ? "sheet full" : "sheet"} role="dialog" aria-modal="true" aria-label={c.modal.title} ref={ref} data-testid="sheet">
        <header className="sheet-h"><h2>{c.modal.title}</h2><button type="button" className="iconbtn" aria-label="Close" onClick={c.closeModal} data-testid="sheet-close"><Icon name="x" /></button></header>
        <div className="sheet-b">{c.modal.body()}{c.modal.full && <div className="sheet-done"><Btn block onClick={c.closeModal} testid="sheet-done">Done</Btn></div>}</div>
      </div>
      <div className="toast-top"><Toasts /></div>
    </div>
  );
}

function Toasts() {
  const { toasts, dismiss } = useToasts();
  return (
    <div className="toasts" aria-live="polite">
      {toasts.map((t) => (
        <div key={t.id} className={cx('toast', t.error && 'error')} data-testid="toast">
          <span>{t.text}</span>
          {t.undo && <button type="button" className="undo" onClick={() => { t.undo!(); dismiss(t.id); }} data-testid="toast-undo">Undo</button>}
        </div>
      ))}
    </div>
  );
}

function SaveError() {
  const c = useApp();
  if (!c.saveError) return null;
  return <div className="saveerr" role="alert" data-testid="save-error"><span>{c.saveError}</span><button type="button" onClick={c.clearSaveError} aria-label="Dismiss">✕</button></div>;
}

function Offline() {
  const c = useApp();
  return navigator.onLine ? null : <div className="offline" key={c.now}>Offline — everything still saves on this device.</div>;
}

export function App({ initial }: { initial: AppData }) {
  const ctx = useAppState(initial);
  if (ctx.data.meta.find((m) => m.key === 'onboarding')?.value === 'pending') {
    return <AppCtx.Provider value={ctx}><SaveError /><Onboarding /><div className="dock">{!ctx.modal && <Toasts />}</div><Modal /></AppCtx.Provider>;
  }
  return (
    <AppCtx.Provider value={ctx}>
      <div className="shell">
        <Nav />
        <main className="main"><Masthead />
          <SaveError />
          <Offline />
          {(ctx.tab === 'today' || ctx.tab === 'eat') && <LateNightBanner />}
          {ctx.tab === 'today' && <Today />}
          {ctx.tab === 'train' && <Train />}
          {ctx.tab === 'eat' && <Eat />}
          {ctx.tab === 'progress' && <Progress />}
          {ctx.tab === 'plan' && <Plan />}
        </main>
        <div className="dock"><RestBar /><ResumePill />{!ctx.modal && <Toasts />}</div>
        <Modal />
        <PublicSync />
      </div>
    </AppCtx.Provider>
  );
}

/** Keeps the public copy of workouts current when the profile is public (a few seconds after workouts change). */
function PublicSync() {
  const c = useApp();
  const key = `${c.data.sessions.map((s) => `${s.id}:${s.status}:${s.updatedAt ?? 0}`).join('|')}#${c.data.sets.length}#${c.today}`;
  useEffect(() => {
    if (!c.sync.session || !publicOn()) return;
    const t = setTimeout(() => { publishWorkouts(c.latest(), c.today).catch(() => { /* retried on the next change */ }); }, 4000);
    return () => clearTimeout(t);
  }, [key, !!c.sync.session]);
  return null;
}
