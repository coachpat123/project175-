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
export interface Media { el: CanvasImageSource; w: number; h: number }
export const sizeFor = (r: Ratio, video: boolean): [number, number] => { const [w, h] = SIZES[r]; if (!video) return [w, h]; const k = 1080 / Math.min(w, h); return [Math.round(w * k / 2) * 2, Math.round(h * k / 2) * 2]; };

export function drawFlex(cv: HTMLCanvasElement, st: FlexStats, o: { ratio: Ratio; align: Align; bg: string; img: Media | null; name: string; pos?: BgPos; video?: boolean }) {
  const [W, H] = sizeFor(o.ratio, !!o.video);
  if (cv.width !== W) cv.width = W; if (cv.height !== H) cv.height = H;
  const g = cv.getContext('2d')!;
  const s = Math.min(W, H) / 1200;
  // background
  if (o.img) {
    const r = placeImage(W, H, o.img.w, o.img.h, o.pos ?? DEFAULT_POS);
    g.drawImage(o.img.el, r.x, r.y, r.iw, r.ih);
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

const MAX_VIDEO_BYTES = 50 * 1024 * 1024;
const MAX_VIDEOS = 3;
const MAX_CLIP_S = 10;
type VidUpload = { id: string; blob: Blob; pos?: BgPos };

function pickMime(): string | undefined {
  const MR = (window as unknown as { MediaRecorder?: { isTypeSupported?: (m: string) => boolean } }).MediaRecorder;
  if (!MR?.isTypeSupported) return undefined;
  return ['video/mp4;codecs=avc1', 'video/mp4', 'video/webm;codecs=vp9', 'video/webm;codecs=vp8', 'video/webm'].find((m) => MR.isTypeSupported!(m));
}
export const canRecordVideo = () => typeof window !== 'undefined' && 'MediaRecorder' in window && typeof HTMLCanvasElement !== 'undefined' && 'captureStream' in HTMLCanvasElement.prototype;

export function FlexCard({ date }: { date: string }) {
  const c = useApp();
  const [p, setP] = useState<Prefs & { mode?: 'static' | 'video'; vid?: string }>(loadPrefs);
  const set = (x: Partial<Prefs & { mode: 'static' | 'video'; vid: string }>) => { const n = { ...p, ...x }; setP(n); savePrefs(n as Prefs); setClip(null); };
  const mode = p.mode ?? 'static';
  const cv = useRef<HTMLCanvasElement | null>(null);
  const file = useRef<HTMLInputElement | null>(null);
  const vfile = useRef<HTMLInputElement | null>(null);
  const uploads = ((c.data.meta.find((m) => m.key === 'flexBgs')?.value as Upload[] | undefined) ?? []);
  const videos = ((c.data.meta.find((m) => m.key === 'flexVids')?.value as VidUpload[] | undefined) ?? []);
  const selImg = mode === 'static' ? uploads.find((u) => u.id === p.bg) : undefined;
  const selVid = mode === 'video' ? videos.find((v) => v.id === p.vid) ?? videos[0] : undefined;
  const sel = selImg ?? selVid;
  const [livePos, setLivePos] = useState<BgPos | null>(null);
  const pos = livePos ?? sel?.pos ?? DEFAULT_POS;
  const imgRef = useRef<{ id: string; img: HTMLImageElement } | null>(null);
  const vidRef = useRef<{ id: string; el: HTMLVideoElement; url: string } | null>(null);
  const [vidReady, setVidReady] = useState(0);
  const [copied, setCopied] = useState(false);
  const [busy, setBusy] = useState(false);
  const [rec, setRec] = useState<number | null>(null); // recording progress 0–1
  const [clip, setClip] = useState<File | null>(null);
  const st = flexStats(c.data, date, p.period);
  const name = c.profile.name && c.profile.name !== 'Athlete' ? c.profile.name : '';
  const stateRef = useRef({ st, p, pos, name, mode });
  stateRef.current = { st, p, pos, name, mode };

  const media = (): Media | null => {
    if (mode === 'video') { const v = vidRef.current?.el; return v && v.videoWidth ? { el: v, w: v.videoWidth, h: v.videoHeight } : null; }
    const i = imgRef.current?.img; return selImg && i ? { el: i, w: i.naturalWidth, h: i.naturalHeight } : null;
  };
  const paint = () => {
    const s0 = stateRef.current;
    if (!cv.current || !s0.st) return;
    drawFlex(cv.current, s0.st, { ratio: s0.p.ratio, align: s0.p.align, bg: s0.p.bg, img: media(), name: s0.name, pos: s0.pos, video: s0.mode === 'video' });
  };

  // load the selected video (muted, looping, inline)
  useEffect(() => {
    if (!selVid) { if (vidRef.current) { vidRef.current.el.pause(); URL.revokeObjectURL(vidRef.current.url); vidRef.current = null; } return; }
    if (vidRef.current?.id === selVid.id) return;
    if (vidRef.current) { vidRef.current.el.pause(); URL.revokeObjectURL(vidRef.current.url); }
    const el = document.createElement('video');
    el.muted = true; el.loop = true; el.playsInline = true; el.setAttribute('playsinline', ''); el.preload = 'auto';
    const url = URL.createObjectURL(selVid.blob);
    el.src = url;
    vidRef.current = { id: selVid.id, el, url };
    el.onloadeddata = () => { setVidReady((n) => n + 1); el.play().catch(() => {}); };
    el.load();
  }, [selVid?.id]);
  useEffect(() => () => { if (vidRef.current) { vidRef.current.el.pause(); URL.revokeObjectURL(vidRef.current.url); } }, []);

  // static: draw on every change; video: draw ~30 times a second
  useEffect(() => {
    let live = true;
    if (mode === 'video') {
      let raf = 0, last = 0;
      const loop = (t: number) => { if (!live) return; if (t - last > 32) { last = t; paint(); } raf = requestAnimationFrame(loop); };
      raf = requestAnimationFrame(loop);
      return () => { live = false; cancelAnimationFrame(raf); };
    }
    (async () => {
      if (selImg && imgRef.current?.id !== selImg.id) { const i = await readImage(selImg.data).catch(() => null); imgRef.current = i ? { id: selImg.id, img: i } : null; }
      try { await (document as unknown as { fonts?: { ready: Promise<unknown> } }).fonts?.ready; } catch { /* ignore */ }
      if (live) paint();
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
  const onVideo = async (f: File | undefined) => {
    if (!f) return;
    if (!/^video\/(mp4|quicktime|webm)$/.test(f.type) && !/\.(mp4|mov|m4v|webm)$/i.test(f.name)) return c.toast({ text: 'Use an MP4, MOV or WebM video', error: true });
    if (f.size > MAX_VIDEO_BYTES) return c.toast({ text: `That video is ${(f.size / 1048576).toFixed(0)} MB — max is 50 MB`, error: true });
    if (videos.length >= MAX_VIDEOS) return c.toast({ text: `Up to ${MAX_VIDEOS} videos — remove one first`, error: true });
    setBusy(true);
    // make sure this phone can actually play it before saving
    const ok = await new Promise<boolean>((res) => { const v = document.createElement('video'); const u = URL.createObjectURL(f); v.muted = true; v.preload = 'metadata'; v.onloadedmetadata = () => { URL.revokeObjectURL(u); res(v.videoWidth > 0); }; v.onerror = () => { URL.revokeObjectURL(u); res(false); }; v.src = u; setTimeout(() => res(false), 8000); });
    if (!ok) { setBusy(false); return c.toast({ text: "This phone can't play that video — try another", error: true }); }
    const id = `vid-${Date.now().toString(36)}`;
    await c.commit([{ store: 'meta', put: { key: 'flexVids', value: [...videos, { id, blob: f.slice(0, f.size, f.type || 'video/mp4') }] } }]);
    set({ vid: id, mode: 'video' });
    setBusy(false);
  };
  const removeUpload = (id: string) => { c.commit([{ store: 'meta', put: { key: 'flexBgs', value: uploads.filter((u) => u.id !== id) } }], { toast: 'Background removed', undo: true }); if (p.bg === id) set({ bg: 'violet' }); };
  const removeVideo = (id: string) => { c.commit([{ store: 'meta', put: { key: 'flexVids', value: videos.filter((u) => u.id !== id) } }], { toast: 'Video removed', undo: true }); if (p.vid === id) set({ vid: '' }); };

  const blob = () => new Promise<Blob | null>((res) => cv.current ? cv.current.toBlob(res, 'image/png') : res(null));
  const base = `cryptofit-${date}${p.period > 1 ? `-${p.period}d` : ''}`;
  const fname = `${base}.png`;
  const dl = (b: Blob, n: string) => { const a = document.createElement('a'); a.href = URL.createObjectURL(b); a.download = n; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 4000); };
  const download = async () => { const b = await blob(); if (b) dl(b, fname); };
  const shareFile = async (f: File) => {
    const nav = navigator as Navigator & { canShare?: (d: unknown) => boolean };
    if (nav.share && nav.canShare?.({ files: [f] })) { try { await nav.share({ files: [f] }); } catch { /* cancelled */ } } else dl(f, f.name);
  };
  const share = async () => { const b = await blob(); if (b) shareFile(new File([b], fname, { type: 'image/png' })); };
  const copy = async () => {
    try {
      const item = new ClipboardItem({ 'image/png': blob().then((b) => { if (!b) throw new Error('no image'); return b; }) });
      await navigator.clipboard.write([item]);
      setCopied(true); setTimeout(() => setCopied(false), 1800);
      c.toast({ text: 'Image copied — paste it anywhere' });
    } catch { c.toast({ text: "Couldn't copy the image here — use Share or Save", error: true }); }
  };
  const makeVideo = async () => {
    const v = vidRef.current?.el; const canvas = cv.current;
    if (!v || !canvas || rec != null) return;
    try {
      const mime = pickMime();
      const stream = (canvas as HTMLCanvasElement & { captureStream: (fps: number) => MediaStream }).captureStream(30);
      const R = (window as unknown as { MediaRecorder: new (s: MediaStream, o?: { mimeType?: string; videoBitsPerSecond?: number }) => { start: (t?: number) => void; stop: () => void; mimeType: string; ondataavailable: ((e: { data: Blob }) => void) | null; onstop: (() => void) | null } }).MediaRecorder;
      const r = new R(stream, mime ? { mimeType: mime, videoBitsPerSecond: 8_000_000 } : { videoBitsPerSecond: 8_000_000 });
      const chunks: Blob[] = [];
      r.ondataavailable = (e) => { if (e.data.size) chunks.push(e.data); };
      const dur = Math.min(MAX_CLIP_S, isFinite(v.duration) && v.duration > 0.5 ? v.duration : 6);
      v.currentTime = 0; await v.play().catch(() => {});
      const done = new Promise<void>((res) => { r.onstop = () => res(); });
      r.start(250);
      const t0 = performance.now();
      await new Promise<void>((res) => { const tick = () => { const k = (performance.now() - t0) / (dur * 1000); setRec(Math.min(1, k)); if (k >= 1) res(); else setTimeout(tick, 100); }; tick(); });
      r.stop(); await done;
      stream.getTracks().forEach((t) => t.stop());
      const type = (r.mimeType || mime || 'video/webm').split(';')[0];
      setClip(new File(chunks, `${base}.${type.includes('mp4') ? 'mp4' : 'webm'}`, { type }));
      c.toast({ text: 'Video ready — tap Share video' });
    } catch { c.toast({ text: "Couldn't make the video on this phone", error: true }); }
    setRec(null);
  };

  const savePos = (np: BgPos) => {
    if (selImg) c.commit([{ store: 'meta', put: { key: 'flexBgs', value: uploads.map((u) => (u.id === selImg.id ? { ...u, pos: np } : u)) } }]);
    else if (selVid) c.commit([{ store: 'meta', put: { key: 'flexVids', value: videos.map((u) => (u.id === selVid.id ? { ...u, pos: np } : u)) } }]);
    setClip(null);
  };
  const drag = useRef<{ pts: Map<number, { x: number; y: number }>; start: BgPos; d0: number; mid0: { x: number; y: number } } | null>(null);
  const onDown = (e: PointerEvent & { currentTarget: HTMLCanvasElement }) => {
    if (!sel || !media() || rec != null) return;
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
    const d = drag.current; const m = media(); if (!d || !d.pts.has(e.pointerId) || !m) return;
    d.pts.set(e.pointerId, { x: e.clientX, y: e.clientY });
    const el = e.currentTarget; const scale = el.width / el.clientWidth;
    const a = [...d.pts.values()];
    const mid = a.length > 1 ? { x: (a[0].x + a[1].x) / 2, y: (a[0].y + a[1].y) / 2 } : a[0];
    const z = a.length > 1 && d.d0 > 0 ? Math.min(4, Math.max(1, d.start.z * Math.hypot(a[0].x - a[1].x, a[0].y - a[1].y) / d.d0)) : d.start.z;
    const r = placeImage(el.width, el.height, m.w, m.h, { ...d.start, z });
    const cx = d.start.cx - ((mid.x - d.mid0.x) * scale) / r.iw;
    const cy = d.start.cy - ((mid.y - d.mid0.y) * scale) / r.ih;
    setLivePos(clampPos(el.width, el.height, m.w, m.h, { cx, cy, z }));
  };
  const onUp = (e: PointerEvent) => {
    const d = drag.current; if (!d) return;
    d.pts.delete(e.pointerId);
    if (d.pts.size === 0) { drag.current = null; if (livePos) { savePos(livePos); setTimeout(() => setLivePos(null), 0); } }
    else { d.start = livePos ?? pos; const a = [...d.pts.values()]; d.mid0 = a[0]; d.d0 = 0; }
  };
  void vidReady;

  if (!st) return <p className="muted">Log some sets {p.period === 1 ? 'today' : `in the last ${p.period} days`} to make a flex card.{' '}
    {p.period === 1 && <button type="button" className="linkbtn inline" onClick={() => set({ period: 7 })}>Try 7D</button>}</p>;
  const videoOk = canRecordVideo();
  return (
    <div className="flex-sheet" data-testid="flex-sheet">
      <div className="flex-bar">
        <div className="seg-mini" role="tablist" aria-label="Card type">
          <button type="button" className={cx(mode === 'static' && 'on')} onClick={() => set({ mode: 'static' })} data-testid="flex-mode-static">🖼 Static</button>
          <button type="button" className={cx(mode === 'video' && 'on')} onClick={() => set({ mode: 'video' })} data-testid="flex-mode-video">▶ Video</button>
        </div>
      </div>
      <div className="flex-stage">
        <canvas ref={cv} className={cx('flex-canvas', sel && 'movable')} style={{ aspectRatio: p.ratio.replace(':', ' / ') }} data-testid="flex-canvas" aria-label="Workout flex card"
          onPointerDown={onDown} onPointerMove={onMove} onPointerUp={onUp} onPointerCancel={onUp} />
        {mode === 'video' && !selVid && (
          <button type="button" className="flex-empty" onClick={() => vfile.current?.click()} data-testid="flex-video-empty"><Icon name="plus" size={22} /><span>Add a video background</span><small>MP4 or MOV · up to 50 MB · first {MAX_CLIP_S} s used</small></button>
        )}
        {rec != null && <div className="flex-rec" data-testid="flex-rec"><span>● Recording {Math.round(rec * 100)}%</span><i style={{ width: `${rec * 100}%` }} /></div>}
      </div>
      {sel && (
        <div className="flex-pos" data-testid="flex-pos">
          <span className="muted small">Drag to move · pinch or slide to zoom</span>
          <div className="flex-zoom">
            <input type="range" min={1} max={4} step={0.05} value={pos.z} aria-label="Zoom background"
              onInput={(e: { target: HTMLInputElement }) => setLivePos({ ...pos, z: Number(e.target.value) })}
              onChange={(e: { target: HTMLInputElement }) => { const np = { ...pos, z: Number(e.target.value) }; savePos(np); setTimeout(() => setLivePos(null), 0); }} data-testid="flex-zoom" />
            <button type="button" className="linkbtn inline" onClick={() => { savePos(DEFAULT_POS); setLivePos(null); }} data-testid="flex-pos-reset">Reset</button>
          </div>
        </div>
      )}
      <div className="flex-bar">
        <div className="seg-mini">{(['3:2', '16:9', '9:16', '4:3', '1:1'] as Ratio[]).map((r) => <button key={r} type="button" className={cx(p.ratio === r && 'on')} onClick={() => set({ ratio: r })} data-testid={`flex-ratio-${r.replace(':', 'x')}`}>{r}</button>)}</div>
        <div className="seg-mini">{(['left', 'center'] as Align[]).map((a) => <button key={a} type="button" className={cx(p.align === a && 'on')} onClick={() => set({ align: a })} aria-label={`Align ${a}`} data-testid={`flex-align-${a}`}>{a === 'left' ? '⟸' : '≡'}</button>)}</div>
      </div>
      {mode === 'static' ? (
        <div className="flex-bgs" data-testid="flex-bgs">
          <button type="button" className="flex-up" onClick={() => file.current?.click()} disabled={busy} data-testid="flex-upload"><Icon name="plus" size={18} /><small>{busy ? 'Adding…' : `Upload ${uploads.length}/${MAX_UPLOADS}`}</small></button>
          {uploads.map((u) => (
            <div key={u.id} className={cx('flex-bg', p.bg === u.id && 'on')}>
              <button type="button" style={{ backgroundImage: `url(${u.data})` }} onClick={() => set({ bg: u.id })} aria-label="Your background" data-testid="flex-bg-upload" />
              {p.bg === u.id && <button type="button" className="flex-x" onClick={() => removeUpload(u.id)} aria-label="Remove background">×</button>}
            </div>
          ))}
          {PRESETS.map((b) => <div key={b.id} className={cx('flex-bg', p.bg === b.id && 'on')}><button type="button" className={`pre-${b.id}`} onClick={() => set({ bg: b.id })} aria-label={b.name} data-testid={`flex-bg-${b.id}`} /></div>)}
        </div>
      ) : (
        <div className="flex-bgs" data-testid="flex-vids">
          <button type="button" className="flex-up" onClick={() => vfile.current?.click()} disabled={busy || videos.length >= MAX_VIDEOS} data-testid="flex-video-upload"><Icon name="plus" size={18} /><small>{busy ? 'Adding…' : `Video ${videos.length}/${MAX_VIDEOS}`}</small></button>
          {videos.map((v, i) => (
            <div key={v.id} className={cx('flex-bg', selVid?.id === v.id && 'on')}>
              <button type="button" className="flex-vthumb" onClick={() => set({ vid: v.id })} aria-label={`Video ${i + 1}`} data-testid="flex-video-pick">▶<small>{i + 1}</small></button>
              {selVid?.id === v.id && <button type="button" className="flex-x" onClick={() => removeVideo(v.id)} aria-label="Remove video">×</button>}
            </div>
          ))}
        </div>
      )}
      <input ref={file} type="file" accept="image/png,image/jpeg" hidden onChange={(e: { target: HTMLInputElement }) => { onFile(e.target.files?.[0]); e.target.value = ''; }} data-testid="flex-file" />
      <input ref={vfile} type="file" accept="video/mp4,video/quicktime,video/webm,.mov,.mp4" hidden onChange={(e: { target: HTMLInputElement }) => { onVideo(e.target.files?.[0]); e.target.value = ''; }} data-testid="flex-video-file" />
      <div className="flex-bar">
        <div className="seg-mini">{([1, 7, 30] as Period[]).map((n) => <button key={n} type="button" className={cx(p.period === n && 'on')} onClick={() => set({ period: n })} data-testid={`flex-period-${n}`}>{n === 1 ? 'Day' : `${n}D`}</button>)}</div>
        {mode === 'static' ? (
          <div className="flex-acts">
            <button type="button" className={cx(copied && 'done')} onClick={copy} aria-label={copied ? 'Copied' : 'Copy image'} data-testid="flex-copy">{copied ? <><Icon name="check" size={18} /><span>Copied</span></> : <Icon name="copy" size={20} />}</button>
            <button type="button" onClick={download} aria-label="Save image" data-testid="flex-download"><Icon name="down" size={20} /></button>
          </div>
        ) : clip ? (
          <div className="flex-acts"><button type="button" onClick={() => dl(clip, clip.name)} aria-label="Save video" data-testid="flex-video-download"><Icon name="down" size={20} /></button></div>
        ) : null}
      </div>
      {mode === 'static'
        ? <Btn kind="primary" block onClick={share} testid="flex-share">Share image</Btn>
        : !videoOk ? <p className="notice small">This browser can't record video. Open cryptofit.fun in Safari on iPhone (iOS 15+) or Chrome.</p>
          : clip ? <Btn kind="primary" block onClick={() => shareFile(clip)} testid="flex-video-share">Share video ({(clip.size / 1048576).toFixed(1)} MB)</Btn>
            : <Btn kind="primary" block disabled={!selVid || rec != null} onClick={makeVideo} testid="flex-video-make">{rec != null ? 'Recording…' : selVid ? 'Make video' : 'Add a video first'}</Btn>}
      <p className="muted small">{mode === 'video' ? `Makes a ${MAX_CLIP_S}-second-max silent clip with your stats on top. ` : ''}Your backgrounds stay on this phone. Nothing is posted unless you share it.</p>
    </div>
  );
}
