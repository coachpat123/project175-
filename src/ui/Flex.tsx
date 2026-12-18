// Shareable "flex card" — a PnL-style image of a workout (day, 7D or 30D), drawn on a canvas.
// Backgrounds: built-in presets or your own PNG/JPEG (≤2.9 MB), kept on this device only.
import { useEffect, useRef, useState } from 'react';
import { useApp } from '../store';
import { Btn, Icon, cx } from './kit';
import { flexStats, type FlexStats } from '../lib/summary';

type Ratio = '3:2' | '16:9' | '9:16' | '4:3' | '1:1';
type Align = 'left' | 'center';
type Period = 1 | 7 | 30;
const SIZES: Record<Ratio, [number, number]> = { '3:2': [1800, 1200], '16:9': [1920, 1080], '9:16': [1080, 1920], '4:3': [1600, 1200], '1:1': [1500, 1500] };
const PRESETS: { id: string; name: string; paint: (g: CanvasRenderingContext2D, w: number, h: number) => void }[] = [
  { id: 'violet', name: 'Violet', paint: (g, w, h) => { g.fillStyle = '#7a14f5'; g.fillRect(0, 0, w, h); } },
  { id: 'midnight', name: 'Midnight', paint: (g, w, h) => {
    g.fillStyle = '#0b0c0e'; g.fillRect(0, 0, w, h);
    const r = g.createRadialGradient(w * 0.8, h * 0.15, 0, w * 0.8, h * 0.15, Math.max(w, h) * 0.8);
    r.addColorStop(0, 'rgba(76,141,255,.45)'); r.addColorStop(1, 'rgba(76,141,255,0)'); g.fillStyle = r; g.fillRect(0, 0, w, h);
  } },
  { id: 'ocean', name: 'Ocean', paint: (g, w, h) => { const l = g.createLinearGradient(0, 0, w, h); l.addColorStop(0, '#0f2a6b'); l.addColorStop(1, '#4c8dff'); g.fillStyle = l; g.fillRect(0, 0, w, h); } },
  { id: 'ember', name: 'Ember', paint: (g, w, h) => { const l = g.createLinearGradient(0, h, w, 0); l.addColorStop(0, '#2a0a0a'); l.addColorStop(1, '#ff6a2b'); g.fillStyle = l; g.fillRect(0, 0, w, h); } },
  { id: 'mint', name: 'Mint', paint: (g, w, h) => { const l = g.createLinearGradient(0, 0, w, h); l.addColorStop(0, '#063b2a'); l.addColorStop(1, '#1fbf75'); g.fillStyle = l; g.fillRect(0, 0, w, h); } },
];
const MAX_BYTES = 2.9 * 1024 * 1024;
const MAX_UPLOADS = 10;
const FONT = '-apple-system, BlinkMacSystemFont, "SF Pro Display", Inter, "Segoe UI", Roboto, sans-serif';
const GREEN = '#6fcf8e';

interface Prefs { ratio: Ratio; align: Align; bg: string; period: Period }
const loadPrefs = (): Prefs => { try { return { ratio: '3:2', align: 'left', bg: 'violet', period: 1, ...JSON.parse(localStorage.getItem('p175.flex') || '{}') }; } catch { return { ratio: '3:2', align: 'left', bg: 'violet', period: 1 }; } };
const savePrefs = (p: Prefs) => { try { localStorage.setItem('p175.flex', JSON.stringify(p)); } catch { /* ignore */ } };

export const fmtBig = (n: number) => (n >= 1_000_000 ? `${+(n / 1_000_000).toFixed(2)}M` : n >= 10_000 ? `${+(n / 1000).toFixed(2)}K` : Math.round(n).toLocaleString('en-US'));

/** Draw the card. Exported for tests. */
export function drawFlex(cv: HTMLCanvasElement, st: FlexStats, o: { ratio: Ratio; align: Align; bg: string; img: HTMLImageElement | null; name: string }) {
  const [W, H] = SIZES[o.ratio];
  cv.width = W; cv.height = H;
  const g = cv.getContext('2d')!;
  const s = Math.min(W, H) / 1200;
  // background
  if (o.img) {
    const k = Math.max(W / o.img.naturalWidth, H / o.img.naturalHeight);
    const iw = o.img.naturalWidth * k, ih = o.img.naturalHeight * k;
    g.drawImage(o.img, (W - iw) / 2, (H - ih) / 2, iw, ih);
    const shade = g.createLinearGradient(0, 0, 0, H);
    shade.addColorStop(0, 'rgba(0,0,0,.35)'); shade.addColorStop(0.45, 'rgba(0,0,0,.1)'); shade.addColorStop(1, 'rgba(0,0,0,.6)');
    g.fillStyle = shade; g.fillRect(0, 0, W, H);
  } else (PRESETS.find((p) => p.id === o.bg) ?? PRESETS[0]).paint(g, W, H);

  const pad = 96 * s;
  const center = o.align === 'center';
  const x0 = center ? W / 2 : pad;
  g.textBaseline = 'alphabetic';
  g.shadowColor = 'rgba(0,0,0,.35)'; g.shadowBlur = 8 * s; g.shadowOffsetY = 2 * s;
  // brand (top-left) and link (top-right)
  g.textAlign = 'left'; g.fillStyle = GREEN; g.font = `800 ${56 * s}px ${FONT}`;
  g.fillText('💪 CRYPTOFIT', pad, pad + 48 * s);
  g.textAlign = 'right'; g.fillStyle = '#fff'; g.font = `500 ${28 * s}px ${FONT}`;
  g.fillText(o.name ? `@${o.name.replace(/^@/, '')}` : 'Track your lifts', W - pad, pad + 20 * s);
  g.fillText('cryptofit.fun', W - pad, pad + 56 * s);

  // bottom block, laid out from the bottom up
  g.textAlign = center ? 'center' : 'left';
  const stats: [string, string][] = [
    ['Sets', String(st.sets)],
    ['Reps', st.reps.toLocaleString('en-US')],
    ['Top lift', st.top ? `${+st.top.weight.toFixed(1)} lb` : 'BW'],
    st.workouts > 1 ? ['Workouts', String(st.workouts)] : ['Time', st.minutes ? `${st.minutes} min` : '—'],
  ];
  const colW = Math.min(300 * s, (W - pad * 2) / 4);
  const rowY = H - pad;
  const startX = center ? W / 2 - (colW * stats.length) / 2 + colW / 2 : pad;
  stats.forEach(([k, v], i) => {
    const x = center ? startX + i * colW : pad + i * colW;
    g.fillStyle = '#fff'; g.font = `500 ${30 * s}px ${FONT}`; g.fillText(k, x, rowY - 56 * s);
    g.font = `700 ${46 * s}px ${FONT}`; g.fillText(v, x, rowY);
  });
  if (st.top) { g.font = `500 ${24 * s}px ${FONT}`; g.fillStyle = 'rgba(255,255,255,.8)'; g.fillText(truncate(g, st.top.name, colW - 12 * s), center ? startX + 2 * colW : pad + 2 * colW, rowY + 34 * s); }

  // big number box
  const big = st.volume > 0 ? `${fmtBig(st.volume)} LB` : `${st.reps} REPS`;
  g.font = `800 ${150 * s}px ${FONT}`;
  const tw = g.measureText(big).width;
  const boxH = 190 * s, boxW = tw + 64 * s;
  const boxY = rowY - 56 * s - 70 * s - boxH;
  const boxX = center ? W / 2 - boxW / 2 : pad;
  g.shadowColor = 'transparent';
  g.fillStyle = GREEN; g.fillRect(boxX, boxY, boxW, boxH);
  g.fillStyle = '#0b0c0e'; g.textAlign = 'left'; g.fillText(big, boxX + 32 * s, boxY + boxH - 46 * s);
  g.shadowColor = 'rgba(0,0,0,.35)';

  // title + date (+ PR badge)
  g.textAlign = center ? 'center' : 'left';
  g.fillStyle = '#fff'; g.font = `700 ${64 * s}px ${FONT}`;
  const titleY = boxY - 40 * s;
  g.fillText(truncate(g, st.title, W - pad * 2), x0, titleY);
  g.font = `500 ${34 * s}px ${FONT}`; g.fillStyle = 'rgba(255,255,255,.85)';
  const sub = st.label + (st.prs ? `  ·  🔥 ${st.prs} PR${st.prs === 1 ? '' : 's'}` : '');
  g.fillText(sub, x0, titleY - 80 * s);
}

function truncate(g: CanvasRenderingContext2D, t: string, max: number) {
  if (g.measureText(t).width <= max) return t;
  let x = t; while (x.length > 1 && g.measureText(x + '…').width > max) x = x.slice(0, -1);
  return x + '…';
}

function readImage(src: string): Promise<HTMLImageElement> {
  return new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = rej; i.src = src; });
}

/** Shrink big photos so they don't bloat storage (long side ≤ 2400 px, JPEG). */
async function compress(file: File): Promise<string> {
  const url = URL.createObjectURL(file);
  try {
    const img = await readImage(url);
    const k = Math.min(1, 2400 / Math.max(img.naturalWidth, img.naturalHeight));
    const cv = document.createElement('canvas'); cv.width = Math.round(img.naturalWidth * k); cv.height = Math.round(img.naturalHeight * k);
    cv.getContext('2d')!.drawImage(img, 0, 0, cv.width, cv.height);
    return cv.toDataURL(file.type === 'image/png' && k === 1 && file.size < 1.5e6 ? 'image/png' : 'image/jpeg', 0.9);
  } finally { URL.revokeObjectURL(url); }
}

export function FlexCard({ date }: { date: string }) {
  const c = useApp();
  const [p, setP] = useState<Prefs>(loadPrefs);
  const set = (x: Partial<Prefs>) => { const n = { ...p, ...x }; setP(n); savePrefs(n); };
  const cv = useRef<HTMLCanvasElement | null>(null);
  const file = useRef<HTMLInputElement | null>(null);
  const uploads = ((c.data.meta.find((m) => m.key === 'flexBgs')?.value as { id: string; data: string }[] | undefined) ?? []);
  const st = flexStats(c.data, date, p.period);
  const name = c.profile.name && c.profile.name !== 'Athlete' ? c.profile.name : '';
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let live = true;
    (async () => {
      if (!cv.current || !st) return;
      const up = uploads.find((u) => u.id === p.bg);
      const img = up ? await readImage(up.data).catch(() => null) : null;
      try { await (document as unknown as { fonts?: { ready: Promise<unknown> } }).fonts?.ready; } catch { /* ignore */ }
      if (live && cv.current) drawFlex(cv.current, st, { ratio: p.ratio, align: p.align, bg: p.bg, img, name });
    })();
    return () => { live = false; };
  });

  const onFile = async (f: File | undefined) => {
    if (!f) return;
    if (!/^image\/(png|jpeg)$/.test(f.type)) return c.toast({ text: 'Use a PNG or JPEG image', error: true });
    if (f.size > MAX_BYTES) return c.toast({ text: `That image is ${(f.size / 1048576).toFixed(1)} MB — max is 2.9 MB`, error: true });
    if (uploads.length >= MAX_UPLOADS) return c.toast({ text: `Up to ${MAX_UPLOADS} backgrounds — remove one first`, error: true });
    setBusy(true);
    try {
      const data = await compress(f);
      const id = `up-${Date.now().toString(36)}`;
      await c.commit([{ store: 'meta', put: { key: 'flexBgs', value: [...uploads, { id, data }] } }]);
      set({ bg: id });
    } catch { c.toast({ text: "Couldn't read that image", error: true }); }
    setBusy(false);
  };
  const removeUpload = (id: string) => { c.commit([{ store: 'meta', put: { key: 'flexBgs', value: uploads.filter((u) => u.id !== id) } }], { toast: 'Background removed', undo: true }); if (p.bg === id) set({ bg: 'violet' }); };

  const blob = () => new Promise<Blob | null>((res) => cv.current ? cv.current.toBlob(res, 'image/png') : res(null));
  const fname = `cryptofit-${date}${p.period > 1 ? `-${p.period}d` : ''}.png`;
  const download = async () => {
    const b = await blob(); if (!b) return;
    const a = document.createElement('a'); a.href = URL.createObjectURL(b); a.download = fname; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 4000);
  };
  const share = async () => {
    const b = await blob(); if (!b) return;
    const f = new File([b], fname, { type: 'image/png' });
    const nav = navigator as Navigator & { canShare?: (d: unknown) => boolean };
    if (nav.share && nav.canShare?.({ files: [f] })) { try { await nav.share({ files: [f] }); } catch { /* cancelled */ } } else download();
  };
  const copy = async () => {
    const b = await blob(); if (!b) return;
    try { await navigator.clipboard.write([new ClipboardItem({ 'image/png': b })]); c.toast({ text: 'Image copied' }); } catch { c.toast({ text: "Copy isn't supported here — use Share or Save", error: true }); }
  };

  if (!st) return <p className="muted">Log some sets {p.period === 1 ? 'today' : `in the last ${p.period} days`} to make a flex card.{' '}
    {p.period === 1 && <button type="button" className="linkbtn inline" onClick={() => set({ period: 7 })}>Try 7D</button>}</p>;
  return (
    <div className="flex-sheet" data-testid="flex-sheet">
      <canvas ref={cv} className="flex-canvas" style={{ aspectRatio: p.ratio.replace(':', ' / ') }} data-testid="flex-canvas" aria-label="Workout flex card" />
      <div className="flex-bar">
        <div className="seg-mini">{(['3:2', '16:9', '9:16', '4:3', '1:1'] as Ratio[]).map((r) => <button key={r} type="button" className={cx(p.ratio === r && 'on')} onClick={() => set({ ratio: r })} data-testid={`flex-ratio-${r.replace(":", "x")}`}>{r}</button>)}</div>
        <div className="seg-mini">{(['left', 'center'] as Align[]).map((a) => <button key={a} type="button" className={cx(p.align === a && 'on')} onClick={() => set({ align: a })} aria-label={`Align ${a}`} data-testid={`flex-align-${a}`}>{a === 'left' ? '⟸' : '≡'}</button>)}</div>
      </div>
      <div className="flex-bgs" data-testid="flex-bgs">
        <button type="button" className="flex-up" onClick={() => file.current?.click()} disabled={busy} data-testid="flex-upload"><Icon name="plus" size={18} /><small>{busy ? 'Adding…' : `Upload ${uploads.length}/${MAX_UPLOADS}`}</small></button>
        <input ref={file} type="file" accept="image/png,image/jpeg" hidden onChange={(e: { target: HTMLInputElement }) => { onFile(e.target.files?.[0]); e.target.value = ''; }} data-testid="flex-file" />
        {uploads.map((u) => (
          <div key={u.id} className={cx('flex-bg', p.bg === u.id && 'on')}>
            <button type="button" style={{ backgroundImage: `url(${u.data})` }} onClick={() => set({ bg: u.id })} aria-label="Your background" data-testid="flex-bg-upload" />
            {p.bg === u.id && <button type="button" className="flex-x" onClick={() => removeUpload(u.id)} aria-label="Remove background">×</button>}
          </div>
        ))}
        {PRESETS.map((b) => <div key={b.id} className={cx('flex-bg', p.bg === b.id && 'on')}><button type="button" className={`pre-${b.id}`} onClick={() => set({ bg: b.id })} aria-label={b.name} data-testid={`flex-bg-${b.id}`} /></div>)}
      </div>
      <div className="flex-bar">
        <div className="seg-mini">{([1, 7, 30] as Period[]).map((n) => <button key={n} type="button" className={cx(p.period === n && 'on')} onClick={() => set({ period: n })} data-testid={`flex-period-${n}`}>{n === 1 ? 'Day' : `${n}D`}</button>)}</div>
        <div className="flex-acts">
          <button type="button" onClick={copy} aria-label="Copy image" data-testid="flex-copy"><Icon name="copy" size={20} /></button>
          <button type="button" onClick={download} aria-label="Save image" data-testid="flex-download"><Icon name="down" size={20} /></button>
        </div>
      </div>
      <Btn kind="primary" block onClick={share} testid="flex-share">Share image</Btn>
      <p className="muted small">Your backgrounds stay on this phone. Nothing is posted unless you share it.</p>
    </div>
  );
}
