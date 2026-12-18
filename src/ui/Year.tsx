// Year at a glance: one square per day, lit on the days you trained.
import { useState } from 'react';
import { useApp } from '../store';
import { IconBtn, cx } from './kit';
import type { AppData, ISODate } from '../lib/types';

const MONTHS = ['JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN', 'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC'];
const COLORS: { id: string; c: string }[] = [
  { id: 'blue', c: '#4c8dff' }, { id: 'red', c: '#ff3b3b' }, { id: 'green', c: '#2fd27a' }, { id: 'purple', c: '#9b5cff' }, { id: 'orange', c: '#ff8a1f' },
];
const pad = (n: number) => String(n).padStart(2, '0');
const iso = (y: number, m: number, d: number) => `${y}-${pad(m + 1)}-${pad(d)}`;

/** Days with a real workout: a finished lift/run, or any workout with at least one logged set. */
export function trainedDays(d: AppData): Set<ISODate> {
  const withSets = new Set(d.sets.filter((x) => !x.warmup).map((x) => x.sessionId));
  const out = new Set<ISODate>();
  for (const s of d.sessions) {
    if (s.status === 'skipped' || s.type === 'rest') continue;
    if (withSets.has(s.id) || (s.status === 'finished' && (s.type === 'run' ? !!s.run && s.run.kind !== 'rest' : true))) out.add(s.date);
  }
  return out;
}

export function YearGrid() {
  const c = useApp();
  const thisYear = Number(c.today.slice(0, 4));
  const [year, setYear] = useState(thisYear);
  const [color, setColor] = useState<string>(() => { try { return localStorage.getItem('p175.yearColor') || 'blue'; } catch { return 'blue'; } });
  const [picking, setPicking] = useState(false);
  const col = (COLORS.find((x) => x.id === color) ?? COLORS[0]).c;
  const days = trainedDays(c.data);
  const total = [...days].filter((x) => x.startsWith(`${year}-`)).length;
  const first = c.data.sessions.reduce((m, s) => (s.date < m ? s.date : m), c.today);
  const minYear = Math.min(thisYear, Number(first.slice(0, 4)));
  const open = (d: ISODate) => { c.setActiveDate(d); c.setTab('today'); };
  const pick = (id: string) => { setColor(id); setPicking(false); try { localStorage.setItem('p175.yearColor', id); } catch { /* ignore */ } };
  return (
    <section className="card year" style={{ ['--yc' as string]: col }} data-testid="year-grid">
      <div className="year-h">
        <div className="year-nav">
          <IconBtn icon="left" label="Previous year" onClick={() => setYear(year - 1)} disabled={year <= minYear} />
          <h2 data-testid="year-label">{year}</h2>
          <IconBtn icon="right" label="Next year" onClick={() => setYear(year + 1)} disabled={year >= thisYear} />
        </div>
        <b className="year-total" data-testid="year-total">{total}</b>
      </div>
      <div className="year-sub">
        <span>One square per day, lit on the days you trained.</span>
        <button type="button" className="year-color" onClick={() => setPicking(!picking)} aria-label="Change color" data-testid="year-color"><i /></button>
      </div>
      {picking && <div className="year-colors">{COLORS.map((x) => <button key={x.id} type="button" className={cx(color === x.id && 'on')} style={{ background: x.c }} onClick={() => pick(x.id)} aria-label={x.id} data-testid={`year-color-${x.id}`} />)}</div>}
      <div className="year-months">
        {MONTHS.map((name, m) => {
          const n = new Date(Date.UTC(year, m + 1, 0)).getUTCDate();
          const lead = new Date(Date.UTC(year, m, 1)).getUTCDay(); // Sunday-first weeks
          let count = 0;
          const cells = Array.from({ length: n }, (_, i) => {
            const d = iso(year, m, i + 1);
            const on = days.has(d); if (on) count++;
            return { d, on, future: d > c.today, today: d === c.today };
          });
          return (
            <div key={name} className="ym" data-testid={`ym-${m + 1}`}>
              <div className="ym-h"><span>{name}</span><small data-testid="ym-count">{count}</small></div>
              <div className="ym-g">
                {Array.from({ length: lead }, (_, i) => <span key={`b${i}`} className="yd blank" />)}
                {cells.map((x) => x.on
                  ? <button key={x.d} type="button" className={cx('yd', 'on', x.today && 'today')} onClick={() => open(x.d)} aria-label={`Trained ${x.d}`} title={x.d} />
                  : <span key={x.d} className={cx('yd', x.future && 'future', x.today && 'today')} title={x.d} />)}
              </div>
            </div>
          );
        })}
      </div>
    </section>
  );
}
