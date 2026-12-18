import { useState, useEffect, useRef } from 'react';

/* ---------- helpers ---------- */
export const parseNum = (s: string | number | null | undefined): number | null => {
  if (s == null) return null;
  const t = String(s).trim().replace(',', '.');
  if (t === '') return null;
  const n = Number(t);
  return isFinite(n) ? n : null;
};
export const str = (n: number | null | undefined) => (n == null ? '' : String(+n.toFixed(4)));
export const fmt = (n: number | null | undefined, d = 0) => (n == null ? '—' : (Math.round(n * 10 ** d) / 10 ** d).toLocaleString('en-US'));
export const cx = (...a: (string | false | null | undefined)[]) => a.filter(Boolean).join(' ');

export async function copyText(text: string): Promise<boolean> {
  try { await navigator.clipboard.writeText(text); return true; } catch {
    const ta = document.createElement('textarea'); ta.value = text; ta.style.position = 'fixed'; ta.style.opacity = '0';
    document.body.appendChild(ta); ta.select();
    let ok = false; try { ok = document.execCommand('copy'); } catch { ok = false; }
    ta.remove(); return ok;
  }
}

export function download(name: string, content: string | Blob, type = 'application/json') {
  const blob = content instanceof Blob ? content : new Blob([content], { type });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a'); a.href = url; a.download = name; document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 5000);
}

/* ---------- icons ---------- */
const P: Record<string, string> = {
  today: 'M3 11l9-7 9 7v9a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z',
  train: 'M6 7v10M18 7v10M3 9v6M21 9v6M6 12h12',
  eat: 'M7 3v8a2 2 0 0 0 2 2v8M5 3v6M9 3v6M17 3c-2 0-3 3-3 6s1 4 3 4v8',
  progress: 'M4 20V10M10 20V4M16 20v-7M22 20H2',
  plan: 'M4 6h10M18 6h2M4 12h4M12 12h8M4 18h12M20 18h0M14 4v4M8 10v4M16 16v4',
  check: 'M5 12.5l4.5 4.5L19 7.5',
  plus: 'M12 5v14M5 12h14',
  minus: 'M5 12h14',
  x: 'M6 6l12 12M18 6L6 18',
  left: 'M15 6l-6 6 6 6',
  right: 'M9 6l6 6-6 6',
  down: 'M6 9l6 6 6-6',
  up: 'M6 15l6-6 6 6',
  copy: 'M9 9h10v12H9zM5 15V3h10',
  flag: 'M5 21V4h11l-2 4 2 4H5',
  info: 'M12 8h.01M11 12h1v5h1M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18z',
  timer: 'M12 8v5l3 2M9 2h6M12 4a8 8 0 1 0 0 16 8 8 0 0 0 0-16z',
  edit: 'M4 20h4L19 9l-4-4L4 16zM14 6l4 4',
  trash: 'M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3',
  swap: 'M7 4l-3 3 3 3M4 7h13M17 20l3-3-3-3M20 17H7',
  dots: 'M5 12h.01M12 12h.01M19 12h.01',
  play: 'M7 5l12 7-12 7z',
  cart: 'M3 4h2l2.4 11h10.2L20 7H6.2M9 20a1 1 0 1 0 0-.01M17 20a1 1 0 1 0 0-.01',
  cal: 'M4 6h16v14H4zM4 10h16M8 3v4M16 3v4',
};
export function Icon({ name, size = 22 }: { name: string; size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d={P[name] ?? ''} />
    </svg>
  );
}

/* ---------- primitives ---------- */
export function Btn(p: { children?: unknown; onClick?: () => void; kind?: 'primary' | 'ghost' | 'danger' | 'soft'; small?: boolean; block?: boolean; disabled?: boolean; label?: string; type?: 'button' | 'submit'; className?: string; testid?: string }) {
  return (
    <button type={p.type ?? 'button'} className={cx('btn', p.kind ?? 'soft', p.small && 'small', p.block && 'block', p.className)}
      onClick={p.onClick} disabled={p.disabled} aria-label={p.label} data-testid={p.testid}>{p.children}</button>
  );
}

export function IconBtn(p: { icon: string; label: string; onClick?: () => void; kind?: string; testid?: string; disabled?: boolean }) {
  return <button type="button" className={cx('iconbtn', p.kind)} onClick={p.onClick} disabled={p.disabled} aria-label={p.label} title={p.label} data-testid={p.testid}><Icon name={p.icon} /></button>;
}

export function Card(p: { children?: unknown; title?: unknown; action?: unknown; className?: string; onClick?: () => void; testid?: string }) {
  return (
    <section className={cx('card', p.className, p.onClick && 'tappable')} onClick={p.onClick} data-testid={p.testid}>
      {(p.title || p.action) && <header className="card-h"><h2>{p.title}</h2>{p.action}</header>}
      {p.children}
    </section>
  );
}

export function Field(p: { label: string; children?: unknown; hint?: string }) {
  return <label className="field"><span className="field-l">{p.label}</span>{p.children}{p.hint && <span className="hint">{p.hint}</span>}</label>;
}

/** Text input that keeps its own draft and saves on blur/enter. */
export function NumInput(p: { value: number | null; onSave?: (n: number | null) => void; onChange?: (s: string) => void; label: string; placeholder?: string; decimal?: boolean; className?: string; autoFocus?: boolean; testid?: string; min?: number; max?: number }) {
  const [v, setV] = useState(str(p.value));
  const focused = useRef(false);
  useEffect(() => { if (!focused.current) setV(str(p.value)); }, [p.value]);
  const commit = () => {
    focused.current = false;
    const n = parseNum(v);
    if (v.trim() !== '' && n == null) return; // keep invalid text visible
    if (n !== p.value) p.onSave?.(n);
  };
  return (
    <input className={cx('inp', p.className)} type="text" inputMode={p.decimal === false ? 'numeric' : 'decimal'} aria-label={p.label}
      placeholder={p.placeholder} value={v} autoFocus={p.autoFocus} data-testid={p.testid} enterKeyHint="done"
      onFocus={(e: { target: HTMLInputElement }) => { focused.current = true; e.target.select(); }}
      onChange={(e: { target: HTMLInputElement }) => { setV(e.target.value); p.onChange?.(e.target.value); }}
      onBlur={commit} onKeyDown={(e: { key: string; target: HTMLInputElement }) => { if (e.key === 'Enter') e.target.blur(); }} />
  );
}

export function TextInput(p: { value: string; onSave: (s: string) => void; label: string; placeholder?: string; multiline?: boolean; testid?: string }) {
  const [v, setV] = useState(p.value);
  const focused = useRef(false);
  useEffect(() => { if (!focused.current) setV(p.value); }, [p.value]);
  const props = {
    className: 'inp', 'aria-label': p.label, placeholder: p.placeholder, value: v, 'data-testid': p.testid,
    onFocus: () => { focused.current = true; },
    onChange: (e: { target: { value: string } }) => setV(e.target.value),
    onBlur: () => { focused.current = false; if (v !== p.value) p.onSave(v); },
  };
  return p.multiline ? <textarea rows={3} {...props} /> : <input type="text" {...props} />;
}

export function Seg<T extends string>(p: { value: T; options: { v: T; l: string }[]; onChange: (v: T) => void; label: string; testid?: string }) {
  return (
    <div className="seg" role="tablist" aria-label={p.label} data-testid={p.testid}>
      {p.options.map((o) => (
        <button key={o.v} type="button" role="tab" aria-selected={p.value === o.v} className={cx(p.value === o.v && 'on')} onClick={() => p.onChange(o.v)}>{o.l}</button>
      ))}
    </div>
  );
}

export function Scale(p: { value: number | null; onSave: (n: number | null) => void; label: string }) {
  return (
    <div className="scale" role="group" aria-label={p.label}>
      {[1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map((n) => (
        <button key={n} type="button" className={cx(p.value === n && 'on')} aria-pressed={p.value === n} aria-label={`${p.label} ${n}`}
          onClick={() => p.onSave(p.value === n ? null : n)}>{n}</button>
      ))}
    </div>
  );
}

export function Bar(p: { value: number; max: number; over?: boolean }) {
  const pct = p.max > 0 ? Math.min(100, (p.value / p.max) * 100) : 0;
  return <div className="bar" role="presentation"><i style={{ width: `${pct}%` }} className={cx(p.over && 'over')} /></div>;
}

export function Empty(p: { children?: unknown }) { return <p className="empty">{p.children}</p>; }

export function Toggle(p: { checked: boolean; onChange: (b: boolean) => void; label: string; testid?: string }) {
  return (
    <label className="toggle">
      <input type="checkbox" checked={p.checked} onChange={(e: { target: HTMLInputElement }) => p.onChange(e.target.checked)} data-testid={p.testid} />
      <span>{p.label}</span>
    </label>
  );
}
