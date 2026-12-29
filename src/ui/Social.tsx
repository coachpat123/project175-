import { useEffect, useState } from 'react';
import { useApp } from '../store';
import { Btn, Card, Empty, Icon, Toggle, Field, copyText, fmt, cx } from './kit';
import { fmtDate } from '../lib/dates';
import {
  fetchBoard, fetchProfile, fetchMine, saveMine, uploadAvatar, usernameFree, unpublish, profileUrl, boardUrl, USERNAME_RE,
  type BoardRow, type PublicProfile, type PublicWorkout,
} from '../lib/social';

function Avatar({ url, name, size = 44 }: { url: string | null; name: string; size?: number }) {
  return url
    ? <img className="avatar" src={url} alt="" width={size} height={size} style={{ width: size, height: size }} />
    : <span className="avatar ph" style={{ width: size, height: size, fontSize: size * 0.42 }} aria-hidden="true">{(name[0] ?? '?').toUpperCase()}</span>;
}

function useLoad<T>(fn: () => Promise<T>, deps: unknown[]): { data: T | null; error: string | null; loading: boolean } {
  const [st, set] = useState<{ data: T | null; error: string | null; loading: boolean }>({ data: null, error: null, loading: true });
  useEffect(() => {
    let live = true;
    set((s) => ({ ...s, loading: true }));
    fn().then((data) => live && set({ data, error: null, loading: false }), (e: Error) => live && set({ data: null, error: e.message, loading: false }));
    return () => { live = false; };
  }, deps); // eslint-disable-line react-hooks/exhaustive-deps
  return st;
}

/* ---------------- Leaderboard ---------------- */
export function Leaderboard({ onOpen, me }: { onOpen: (username: string) => void; me?: string | null }) {
  const { data, error, loading } = useLoad<BoardRow[]>(fetchBoard, []);
  const [by, setBy] = useState<'week' | 'streak'>('week');
  if (loading) return <p className="muted">Loading the leaderboard…</p>;
  if (error) return <p className="warn">{error}</p>;
  const rows = [...(data ?? [])].sort((a, b) => (by === 'week' ? b.week_workouts - a.week_workouts || b.streak - a.streak : b.streak - a.streak || b.week_workouts - a.week_workouts) || a.username.localeCompare(b.username));
  if (!rows.length) return <Empty>No public profiles yet. Turn yours on under Plan → Public profile.</Empty>;
  return (
    <div data-testid="leaderboard">
      <div className="seg" role="group" aria-label="Rank by">
        <button type="button" className={cx(by === 'week' && 'on')} onClick={() => setBy('week')} data-testid="board-week">This week</button>
        <button type="button" className={cx(by === 'streak' && 'on')} onClick={() => setBy('streak')} data-testid="board-streak">Streak</button>
      </div>
      <ol className="list board">
        {rows.map((r, i) => (
          <li key={r.username}>
            <button type="button" className={cx('rowbtn', !!me && r.username.toLowerCase() === me.toLowerCase() && 'me')} onClick={() => onOpen(r.username)} data-testid={`board-${r.username}`}>
              <span className="rank">{i + 1}</span>
              <Avatar url={r.avatar_url} name={r.display_name || r.username} size={38} />
              <span className="who"><b>{r.display_name || r.username}</b><small>@{r.username}</small></span>
              <span className="score">
                <b>{by === 'week' ? r.week_workouts : r.streak}</b>
                <small>{by === 'week' ? (r.week_workouts === 1 ? 'workout' : 'workouts') : `day${r.streak === 1 ? '' : 's'} 🔥`}</small>
              </span>
            </button>
          </li>
        ))}
      </ol>
      <p className="muted small">This week = workouts since Monday. Streak = planned training days in a row; rest days don't break it.</p>
    </div>
  );
}

/* ---------------- Profile ---------------- */
export function ProfileView({ username }: { username: string }) {
  const { data, error, loading } = useLoad(() => fetchProfile(username), [username]);
  const [open, setOpen] = useState<string | null>(null);
  if (loading) return <p className="muted">Loading…</p>;
  if (error) return <p className="warn">{error}</p>;
  if (!data) return <Empty>No public profile called @{username}.</Empty>;
  const { profile: p, workouts } = data;
  const streak = p.streak_as_of && (Date.now() - new Date(p.streak_as_of + 'T12:00:00').getTime()) < 3 * 864e5 ? p.streak : 0;
  return (
    <div className="pubprofile" data-testid="profile-view">
      <div className="pubhead">
        <Avatar url={p.avatar_url} name={p.display_name || p.username} size={72} />
        <div><h2>{p.display_name || p.username}</h2><p className="muted">@{p.username}</p></div>
      </div>
      <div className="pubstats">
        <div><b>{streak}</b><small>day streak 🔥</small></div>
        <div><b>{workouts.length}</b><small>workouts</small></div>
        <div><b>{workouts.reduce((t, w) => t + w.sets, 0)}</b><small>sets</small></div>
      </div>
      {p.prs.length > 0 && (
        <Card title="PRs">
          <ul className="list prs" data-testid="profile-prs">
            {p.prs.slice(0, 12).map((r) => <li key={r.name}><span>{r.name}</span><b>{r.weight != null ? `${fmt(r.weight, 2)} lb × ${r.reps}` : `${r.reps} reps`}</b></li>)}
          </ul>
        </Card>
      )}
      <Card title="Workouts">
        {!workouts.length && <Empty>No workouts yet.</Empty>}
        <ul className="list" data-testid="profile-workouts">
          {workouts.map((w) => <WorkoutRow key={w.id} w={w} open={open === w.id} toggle={() => setOpen(open === w.id ? null : w.id)} />)}
        </ul>
      </Card>
    </div>
  );
}

function WorkoutRow({ w, open, toggle }: { w: PublicWorkout; open: boolean; toggle: () => void }) {
  return (
    <li>
      <button type="button" className="rowbtn" onClick={toggle} aria-expanded={open} data-testid="profile-workout">
        <span><b>{w.title}</b><small>{fmtDate(w.date, { weekday: true })}{w.minutes ? ` · ${w.minutes} min` : ''}</small></span>
        <span className="muted">{w.sets} sets · {w.reps} reps <Icon name={open ? 'up' : 'down'} size={16} /></span>
      </button>
      {open && <ul className="pubex">{w.exercises.map((e, i) => <li key={i}><span>{e.name}</span><span className="muted">{e.sets.join(', ')} reps</span></li>)}</ul>}
    </li>
  );
}

/* ---------------- My public profile (settings) ---------------- */
export function PublicProfileSection() {
  const c = useApp();
  const signedIn = !!c.sync.session;
  const [mine, setMine] = useState<PublicProfile | null | undefined>(undefined);
  const [u, setU] = useState(''); const [name, setName] = useState(c.profile.name || '');
  const [avatar, setAvatar] = useState<string | null>(null);
  const [busy, setBusy] = useState(false); const [err, setErr] = useState<string | null>(null);
  useEffect(() => {
    if (!signedIn) return;
    fetchMine().then((p) => { setMine(p); if (p) { setU(p.username); setName(p.display_name ?? ''); setAvatar(p.avatar_url); } }, (e: Error) => { setMine(null); setErr(e.message); });
  }, [signedIn]);
  if (!signedIn) return <p className="muted">Sign in under Account &amp; sync first — your public profile is tied to your account.</p>;
  if (mine === undefined) return <p className="muted">Loading…</p>;
  const on = !!mine?.enabled;
  const save = async (enabled: boolean) => {
    setErr(null);
    const username = u.trim();
    if (!username) { setErr('Pick a username first — it goes in your link.'); return; }
    if (!USERNAME_RE.test(username)) { setErr('Username: 3–20 letters, numbers or _ (no spaces).'); return; }
    setBusy(true);
    try {
      if (!(await usernameFree(username))) throw new Error('That username is taken.');
      await saveMine({ username, display_name: name.trim() || null, avatar_url: avatar, enabled }, c.latest(), c.today);
      setMine(await fetchMine());
      c.toast({ text: enabled ? `Profile is live — cryptofit.fun/?u=${username}` : 'Profile saved' });
    } catch (e) { setErr((e as Error).message); } finally { setBusy(false); }
  };
  const off = async () => {
    setBusy(true);
    try { await unpublish(); setMine(await fetchMine()); c.toast({ text: 'Profile hidden and public workouts removed' }); } catch (e) { setErr((e as Error).message); } finally { setBusy(false); }
  };
  const pick = async (f: File | undefined) => {
    if (!f) return;
    if (f.size > 2.9e6) { setErr('Photo is too big — max is 2.9 MB.'); return; }
    setBusy(true); setErr(null);
    try { const url = await uploadAvatar(f); setAvatar(url); if (mine) await saveMine({ username: mine.username, display_name: mine.display_name, avatar_url: url, enabled: mine.enabled }, c.latest(), c.today); }
    catch (e) { setErr((e as Error).message); } finally { setBusy(false); }
  };
  return (
    <div className="stack" data-testid="public-profile">
      <p className="muted small">Shows your workouts (exercises, sets and reps — no weights), PRs, streak and photo to anyone with the link and on the leaderboard. Body weight and food stay private.</p>
      <div className="pubhead">
        <Avatar url={avatar} name={name || u || '?'} size={56} />
        <label className="btn small">Photo<input type="file" accept="image/jpeg,image/png,image/webp" hidden onChange={(e: { target: HTMLInputElement }) => pick(e.target.files?.[0])} data-testid="avatar-input" /></label>
      </div>
      <Field label="Username" hint={`3–20 letters, numbers or _ · your link: cryptofit.fun/?u=${u || 'name'}`}>
        <input className="inp" value={u} autoCapitalize="none" autoCorrect="off" maxLength={20} placeholder="e.g. CoachPat" data-testid="pub-username" onChange={(e: { target: HTMLInputElement }) => setU(e.target.value.replace(/[^A-Za-z0-9_]/g, ''))} />
      </Field>
      <Field label="Display name">
        <input className="inp" value={name} maxLength={40} placeholder="Patrick" data-testid="pub-name" onChange={(e: { target: HTMLInputElement }) => setName(e.target.value)} />
      </Field>
      {err && <p className="warn" data-testid="pub-error">{err}</p>}
      {!on ? <Btn kind="primary" disabled={busy} onClick={() => save(true)} testid="pub-enable">{busy ? 'Saving…' : 'Make my profile public'}</Btn> : (
        <>
          <Btn disabled={busy} onClick={() => save(true)} testid="pub-save">{busy ? 'Saving…' : 'Save changes'}</Btn>
          <Btn onClick={async () => { const ok = await copyText(profileUrl(mine!.username)); c.toast({ text: ok ? 'Profile link copied' : 'Copy failed', error: !ok }); }} testid="pub-copy"><Icon name="copy" size={18} /> Copy my profile link</Btn>
          <Btn kind="ghost" onClick={() => c.openModal({ title: `@${mine!.username}`, full: true, body: () => <ProfileView username={mine!.username} /> })}>See my profile</Btn>
          <Toggle label="Public" checked onChange={() => off()} testid="pub-toggle" />
        </>
      )}
    </div>
  );
}

/** Progress tab card: top of the board, tap for everything. */
export function LeaderboardCard() {
  const c = useApp();
  const open = (username: string) => c.openModal({ title: `@${username}`, full: true, body: () => <ProfileView username={username} /> });
  return (
    <Card title="Leaderboard" testid="leaderboard-card">
      <Btn block onClick={() => c.openModal({ title: 'Leaderboard', full: true, body: () => <Leaderboard onOpen={open} /> })} testid="open-board"><Icon name="progress" size={18} /> See the leaderboard</Btn>
      <Btn block kind="ghost" onClick={async () => { const ok = await copyText(boardUrl()); c.toast({ text: ok ? 'Leaderboard link copied' : 'Copy failed', error: !ok }); }}><Icon name="copy" size={18} /> Copy leaderboard link</Btn>
    </Card>
  );
}

/* ---------------- Public pages (cryptofit.fun/?board, /?u=name) — no account, no local data ---------------- */
export function PublicApp({ initial }: { initial: { u?: string } }) {
  const [u, setU] = useState<string | undefined>(initial.u);
  useEffect(() => {
    const f = () => setU(new URLSearchParams(location.search).get('u') ?? undefined);
    window.addEventListener('popstate', f); return () => window.removeEventListener('popstate', f);
  }, []);
  const go = (name?: string) => { history.pushState(null, '', name ? `/?u=${encodeURIComponent(name)}` : '/?board'); setU(name); window.scrollTo(0, 0); };
  return (
    <div className="app public" data-testid="public-app">
      <header className="mast"><a className="word" href="/" aria-label="CryptoFit"><svg aria-hidden="true" width="34" height="28" viewBox="0 0 34 28"><path fill="currentColor" d="M0 24L11 4H18L7 24ZM10 24L21 4H34L31 10H25L23 14H29L26 20H20L18 24Z"/></svg>Crypto<span>Fit</span></a></header>
      <main className="page">
        {u ? <><button type="button" className="link" onClick={() => go()} data-testid="public-back">← Leaderboard</button><ProfileView username={u} /></>
          : <><h1>Leaderboard</h1><Leaderboard onOpen={go} /></>}
        <p className="muted small center"><a href="/">Track your own workouts with CryptoFit →</a></p>
      </main>
    </div>
  );
}
