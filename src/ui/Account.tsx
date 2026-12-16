import { useState } from 'react';
import { useApp } from '../store';
import { Btn, Field, Seg, Icon } from './kit';
import { signIn, signUp, signOut, sendPasswordReset, AuthError } from '../lib/sync';

export function AuthSheet({ start = 'signin' }: { start?: 'signin' | 'signup' }) {
  const c = useApp();
  const [mode, setMode] = useState<'signin' | 'signup'>(start);
  const [email, setEmail] = useState('');
  const [pw, setPw] = useState('');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ text: string; err: boolean } | null>(null);
  const valid = /^\S+@\S+\.\S+$/.test(email.trim()) && pw.length >= 8;
  const submit = async () => {
    if (!valid || busy) return;
    setBusy(true); setMsg(null);
    try {
      if (mode === 'signup') {
        const r = await signUp(email.trim(), pw);
        if (!r.session) { setMsg({ text: 'Account created. Check your email to confirm it, then sign in here.', err: false }); setMode('signin'); return; }
        c.setSession(r.session);
      } else c.setSession(await signIn(email.trim(), pw));
      c.closeModal();
      c.toast({ text: mode === 'signup' ? 'Account created — syncing your data' : 'Signed in — syncing' });
    } catch (e) {
      setMsg({ text: e instanceof AuthError ? e.message : 'Something went wrong. Try again.', err: true });
    } finally { setBusy(false); }
  };
  return (
    <form className="sheet-form" onSubmit={(e: { preventDefault(): void }) => { e.preventDefault(); submit(); }} data-testid="auth-sheet">
      <Seg label="Account" value={mode} onChange={(m) => { setMode(m); setMsg(null); }} options={[{ v: 'signin', l: 'Sign in' }, { v: 'signup', l: 'Create account' }]} />
      <Field label="Email"><input className="inp" type="email" autoComplete="email" inputMode="email" aria-label="Email" value={email} onChange={(e: { target: HTMLInputElement }) => setEmail(e.target.value)} data-testid="auth-email" /></Field>
      <Field label="Password" hint={mode === 'signup' ? 'At least 8 characters.' : undefined}>
        <input className="inp" type="password" autoComplete={mode === 'signup' ? 'new-password' : 'current-password'} aria-label="Password" value={pw} onChange={(e: { target: HTMLInputElement }) => setPw(e.target.value)} data-testid="auth-password" /></Field>
      {msg && <p className={msg.err ? 'err' : 'accent'} data-testid="auth-msg">{msg.text}</p>}
      <Btn kind="primary" block type="submit" disabled={!valid || busy} testid="auth-submit">{busy ? 'One sec…' : mode === 'signup' ? 'Create account' : 'Sign in'}</Btn>
      {mode === 'signin' && <Btn small kind="ghost" disabled={!/^\S+@\S+\.\S+$/.test(email.trim()) || busy} onClick={async () => {
        try { await sendPasswordReset(email.trim()); setMsg({ text: 'If that email has an account, a reset link is on its way.', err: false }); }
        catch (e) { setMsg({ text: e instanceof AuthError ? e.message : 'Could not send the reset email.', err: true }); }
      }}>Forgot password?</Btn>}
      <p className="muted small">Your data is saved to your private account and syncs between your devices. Only you can read it. Progress photos stay on this phone.</p>
    </form>
  );
}

export function AccountSection() {
  const c = useApp();
  const s = c.sync;
  if (!s.session) {
    return (
      <>
        <p>Make an account to back up your data online and use the app on more than one device. Optional — the app works fully without one.</p>
        <div className="row2">
          <Btn kind="primary" block onClick={() => c.openModal({ title: 'Create account', body: () => <AuthSheet start="signup" /> })} testid="open-signup">Create account</Btn>
          <Btn block onClick={() => c.openModal({ title: 'Sign in', body: () => <AuthSheet /> })} testid="open-signin">Sign in</Btn>
        </div>
      </>
    );
  }
  const label = s.status === 'syncing' ? 'Syncing…' : s.status === 'offline' ? 'Offline — will sync when you reconnect' : s.status === 'error' ? `Sync problem: ${s.error}` : s.lastSync ? `Synced ${new Date(s.lastSync).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}` : 'Ready to sync';
  return (
    <>
      <p><b data-testid="account-email">{s.session.user.email}</b></p>
      <p className={s.status === 'error' ? 'err' : 'muted small'} data-testid="sync-status"><Icon name={s.status === 'error' ? 'info' : 'check'} size={16} /> {label}</p>
      <div className="row2">
        <Btn block onClick={c.runSync} disabled={s.status === 'syncing'} testid="sync-now">Sync now</Btn>
        <Btn block kind="ghost" onClick={async () => { if (!confirm('Sign out? Your data stays on this phone; it just stops syncing.')) return; await signOut(); c.setSession(null); c.toast({ text: 'Signed out. Data kept on this device.' }); }} testid="sign-out">Sign out</Btn>
      </div>
      <p className="muted small">Changes sync automatically when you're online. Progress photos stay on this device only.</p>
    </>
  );
}
