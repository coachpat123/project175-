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

/** Where an uploaded photo sits: (cx, cy) = image point at the card's center, 0–1; z = zoom ≥ 1. */
export interface BgPos { cx: number; cy: number; z: number }
type Upload = { id: string; data: string; pos?: BgPos };
const DEFAULT_POS: BgPos = { cx: 0.5, cy: 0.5, z: 1 };

/** Fit a photo to cover the card at a position/zoom; returns draw rect (kept covering the whole card). */
export function placeImage(W: number, H: number, iw0: number, ih0: number, pos: BgPos) {
  const k = Math.max(W / iw0, H / ih0) * Math.max(1, pos.z);
  const iw = iw0 * k, ih = ih0 * k;
  let x = W / 2 - pos.cx * iw, y = H / 2 - pos.cy * ih;
  x = Math.min(0, Math.max(W - iw, x)); y = Math.min(0, Math.max(H - ih, y));
  return { x, y, iw, ih, k };
}

interface Prefs { ratio: Ratio; align: Align; bg: string; period: Period }
const loadPrefs = (): Prefs => { try { return { ratio: '3:2', align: 'left', bg: 'violet', period: 1, ...JSON.parse(localStorage.getItem('p175.flex') || '{}') }; } catch { return { ratio: '3:2', align: 'left', bg: 'violet', period: 1 }; } };
const savePrefs = (p: Prefs) => { try { localStorage.setItem('p175.flex', JSON.stringify(p)); } catch { /* ignore */ } };

export const fmtBig = (n: number) => (n >= 1_000_000 ? `${+(n / 1_000_000).toFixed(2)}M` : n >= 10_000 ? `${+(n / 1000).toFixed(2)}K` : Math.round(n).toLocaleString('en-US'));

/** Draw the card. Exported for tests. */
export function drawFlex(cv: HTMLCanvasElement, st: FlexStats, o: { ratio: Ratio; align: Align; bg: string; img: HTMLImageElement | null; name: string; pos?: BgPos }) {
  const [W, H] = SIZES[o.ratio];
  cv.width = W; cv.height = H;
  const g = cv.getContext('2d')!;
  const s = Math.min(W, H) / 1200;
  // background
  if (o.img) {
    const r = placeImage(W, H, o.img.naturalWidth, o.img.naturalHeight, o.pos ?? DEFAULT_POS);
    g.drawImage(o.img, r.x, r.y, r.iw, r.ih);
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

/** Keep the photo covering the card: clamp the center point so no edge shows. */
export function clampPos(W: number, H: number, iw0: number, ih0: number, pos: BgPos): BgPos {
  const r = placeImage(W, H, iw0, ih0, pos);
  return { z: pos.z, cx: (W / 2 - r.x) / r.iw, cy: (H / 2 - r.y) / r.ih };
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
  const uploads = ((c.data.meta.find((m) => m.key === 'flexBgs')?.value as Upload[] | undefined) ?? []);
  const sel = uploads.find((u) => u.id === p.bg);
  const [livePos, setLivePos] = useState<BgPos | null>(null); // while dragging
  const pos = livePos ?? sel?.pos ?? DEFAULT_POS;
  const imgRef = useRef<{ id: string; img: HTMLImageElement } | null>(null);
  const [copied, setCopied] = useState(false);
  const st = flexStats(c.data, date, p.period);
  const name = c.profile.name && c.profile.name !== 'Athlete' ? c.profile.name : '';
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let live = true;
    (async () => {
      if (!cv.current || !st) return;
      let img: HTMLImageElement | null = null;
      if (sel) {
        if (imgRef.current?.id !== sel.id) { const i = await readImage(sel.data).catch(() => null); imgRef.current = i ? { id: sel.id, img: i } : null; }
        img = imgRef.current?.img ?? null;
      }
      try { await (document as unknown as { fonts?: { ready: Promise<unknown> } }).fonts?.ready; } catch { /* ignore */ }
      if (live && cv.current) drawFlex(cv.current, st, { ratio: p.ratio, align: p.align, bg: p.bg, img, name, pos });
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
    // iPhone needs the clipboard write to start right in the tap, so hand it the image as a promise
    try {
      const item = new ClipboardItem({ 'image/png': blob().then((b) => { if (!b) throw new Error('no image'); return b; }) });
      await navigator.clipboard.write([item]);
      setCopied(true); setTimeout(() => setCopied(false), 1800);
      c.toast({ text: 'Image copied — paste it anywhere' });
    } catch { c.toast({ text: "Couldn't copy the image here — use Share or Save", error: true }); }
  };
  const savePos = (np: BgPos) => {
    if (!sel) return;
    c.commit([{ store: 'meta', put: { key: 'flexBgs', value: uploads.map((u) => (u.id === sel.id ? { ...u, pos: np } : u)) } }]);
  };
  // drag to move, pinch (or the slider) to zoom — only for your own photos
  const drag = useRef<{ pts: Map<number, { x: number; y: number }>; start: BgPos; d0: number; mid0: { x: number; y: number } } | null>(null);
  const onDown = (e: PointerEvent & { currentTarget: HTMLCanvasElement }) => {
    if (!sel || !imgRef.current) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    const d = drag.current ?? { pts: new Map(), start: pos, d0: 0, mid0: { x: 0, y: 0 } };
    d.pts.set(e.pointerId, { x: e.clientX, y: e.clientY });
    d.start = pos;
    const a = [...d.pts.values()];
    d.mid0 = a.length > 1 ? { x: (a[0].x + a[1].x) / 2, y: (a[0].y + a[1].y) / 2 } : a[0];
    d.d0 = a.length > 1 ? Math.hypot(a[0].x - a[1].x, a[0].y - a[1].y) : 0;
    drag.current = d;
  };
  const onMove = (e: PointerEvent & { currentTarget: HTMLCanvasElement }) => {
    const d = drag.current; if (!d || !d.pts.has(e.pointerId) || !imgRef.current) return;
    d.pts.set(e.pointerId, { x: e.clientX, y: e.clientY });
    const el = e.currentTarget; const scale = el.width / el.clientWidth;
    const a = [...d.pts.values()];
    const mid = a.length > 1 ? { x: (a[0].x + a[1].x) / 2, y: (a[0].y + a[1].y) / 2 } : a[0];
    const z = a.length > 1 && d.d0 > 0 ? Math.min(4, Math.max(1, d.start.z * Math.hypot(a[0].x - a[1].x, a[0].y - a[1].y) / d.d0)) : d.start.z;
    const { naturalWidth: iw0, naturalHeight: ih0 } = imgRef.current.img;
    const r = placeImage(el.width, el.height, iw0, ih0, { ...d.start, z });
    // keep the start point under the finger, then clamp via placeImage on draw
    const cx = d.start.cx - ((mid.x - d.mid0.x) * scale) / r.iw;
    const cy = d.start.cy - ((mid.y - d.mid0.y) * scale) / r.ih;
    setLivePos(clampPos(el.width, el.height, iw0, ih0, { cx, cy, z }));
  };
  const onUp = (e: PointerEvent) => {
    const d = drag.current; if (!d) return;
    d.pts.delete(e.pointerId);
    if (d.pts.size === 0) { drag.current = null; if (livePos) { savePos(livePos); setTimeout(() => setLivePos(null), 0); } }
    else { d.start = livePos ?? pos; const a = [...d.pts.values()]; d.mid0 = a[0]; d.d0 = 0; }
  };

  if (!st) return <p className="muted">Log some sets {p.period === 1 ? 'today' : `in the last ${p.period} days`} to make a flex card.{' '}
    {p.period === 1 && <button type="button" className="linkbtn inline" onClick={() => set({ period: 7 })}>Try 7D</button>}</p>;
  return (
    <div className="flex-sheet" data-testid="flex-sheet">
      <canvas ref={cv} className={cx('flex-canvas', sel && 'movable')} style={{ aspectRatio: p.ratio.replace(':', ' / ') }} data-testid="flex-canvas" aria-label="Workout flex card"
        onPointerDown={onDown} onPointerMove={onMove} onPointerUp={onUp} onPointerCancel={onUp} />
      {sel && (
        <div className="flex-pos" data-testid="flex-pos">
          <span className="muted small">Drag the photo to move it · pinch or slide to zoom</span>
          <div className="flex-zoom">
            <input type="range" min={1} max={4} step={0.05} value={pos.z} aria-label="Zoom photo"
              onInput={(e: { target: HTMLInputElement }) => setLivePos({ ...pos, z: Number(e.target.value) })}
              onChange={(e: { target: HTMLInputElement }) => { const np = { ...pos, z: Number(e.target.value) }; savePos(np); setTimeout(() => setLivePos(null), 0); }} data-testid="flex-zoom" />
            <button type="button" className="linkbtn inline" onClick={() => { savePos(DEFAULT_POS); setLivePos(null); }} data-testid="flex-pos-reset">Reset</button>
          </div>
        </div>
      )}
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
          <button type="button" className={cx(copied && 'done')} onClick={copy} aria-label={copied ? 'Copied' : 'Copy image'} data-testid="flex-copy">{copied ? <><Icon name="check" size={18} /><span>Copied</span></> : <Icon name="copy" size={20} />}</button>
          <button type="button" onClick={download} aria-label="Save image" data-testid="flex-download"><Icon name="down" size={20} /></button>
        </div>
      </div>
      <Btn kind="primary" block onClick={share} testid="flex-share">Share image</Btn>
      <p className="muted small">Your backgrounds stay on this phone. Nothing is posted unless you share it.</p>
    </div>
  );
}
