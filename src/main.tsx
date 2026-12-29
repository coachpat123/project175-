import { createRoot } from 'react-dom/client';
import { App } from './App';
import { bootData } from './store';
import { PublicApp } from './ui/Social';
import './styles.css';
import './studio.css';

const el = document.getElementById('root')!;

/** Readable even if the stylesheet failed to load. Never touches saved data. */
function showProblem(title: string, detail: string) {
  const esc = (t: string) => t.replace(/[&<>]/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[ch] as string));
  el.innerHTML = `<div style="min-height:100vh;background:#0b0c0e;color:#f4f5f7;font:16px/1.5 -apple-system,system-ui,sans-serif;padding:64px 24px">
    <h1 style="font-size:24px;margin:0 0 12px">${esc(title)}</h1>
    <p style="color:#a3a8b3;margin:0 0 20px">Your data is safe on this device. Try reloading. If it keeps happening, tap Repair — it refreshes the app files only, not your logs.</p>
    <p style="margin:0 0 24px"><button id="p175-reload" style="font:inherit;font-weight:700;padding:14px 22px;border-radius:14px;border:0;background:#4c8dff;color:#fff;margin-right:8px">Reload</button>
    <button id="p175-repair" style="font:inherit;font-weight:700;padding:14px 22px;border-radius:14px;border:1px solid #333;background:transparent;color:#f4f5f7">Repair</button></p>
    <details style="color:#6f7582;font-size:13px"><summary>Details</summary><pre style="white-space:pre-wrap">${esc(detail)}</pre></details></div>`;
  document.getElementById('p175-reload')!.onclick = () => location.reload();
  document.getElementById('p175-repair')!.onclick = async () => {
    try { for (const r of (await navigator.serviceWorker?.getRegistrations?.()) ?? []) await r.unregister(); } catch { /* */ }
    try { for (const k of await caches.keys()) await caches.delete(k); } catch { /* */ }
    location.reload();
  };
}

const root = createRoot(el, {
  onUncaughtError: (err: unknown) => showProblem('Something went wrong', String((err as Error)?.stack ?? err)),
} as never);

const slow = setTimeout(() => {
  if (!el.childElementCount) showProblem('Still loading…', 'The database is busy. If another copy of the app is open (another tab, or an older version still in memory), close it — swipe it away in the app switcher — then reload.');
}, 8000);

const qs = new URLSearchParams(location.search);
if (qs.has('u') || qs.has('board')) {
  // Public profile / leaderboard pages: readable by anyone, no local data, no onboarding.
  clearTimeout(slow);
  root.render(<PublicApp initial={{ u: qs.get('u') ?? undefined }} />);
} else bootData()
  .then((data) => { clearTimeout(slow); root.render(<App initial={data} />); })
  .catch((e: Error) => { clearTimeout(slow); showProblem('Storage unavailable', `${e?.message ?? e}\n\nPrivate browsing or blocked website data can prevent saving. Open the app normally and try again.`); });

if ('serviceWorker' in navigator && location.protocol !== 'file:' && !location.search.includes('nosw')) {
  window.addEventListener('load', () => { navigator.serviceWorker.register('./sw.js').catch(() => {}); });
}

// ---- Update check: a home-screen app can stay in memory for days, so look for a newer build
// whenever it comes back to the screen, and offer a one-tap update.
const myVersion = (() => { const s = document.querySelector('script[src*="app.js"]') as HTMLScriptElement | null; return s ? new URL(s.src).searchParams.get('v') : null; })();
let updateShown = false;
async function applyUpdate() {
  try { const r = await navigator.serviceWorker?.getRegistration(); await r?.update(); } catch { /* ignore */ }
  try { for (const k of await caches.keys()) if (k.startsWith('p175-')) await caches.delete(k); } catch { /* ignore */ }
  location.reload();
}
function showUpdateBar() {
  if (updateShown) return; updateShown = true;
  const bar = document.createElement('button');
  bar.type = 'button'; bar.className = 'update-bar'; bar.setAttribute('data-testid', 'update-bar');
  bar.innerHTML = '<b>New version available</b><span>Tap to update</span>';
  bar.onclick = () => { bar.disabled = true; bar.innerHTML = '<b>Updating…</b>'; applyUpdate(); };
  document.body.appendChild(bar);
}
export async function checkForUpdate(): Promise<boolean> {
  if (!myVersion || location.protocol === 'file:') return false;
  try {
    const r = await fetch(`version.json?t=${Date.now()}`, { cache: 'no-store' });
    if (!r.ok) return false;
    const { v } = await r.json() as { v?: string };
    if (v && v !== myVersion) { showUpdateBar(); return true; }
  } catch { /* offline */ }
  return false;
}
setTimeout(checkForUpdate, 3000);
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') checkForUpdate(); });
setInterval(checkForUpdate, 30 * 60 * 1000);
