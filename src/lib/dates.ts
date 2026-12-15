import type { ISODate } from './types';

export const DEFAULT_TZ = 'America/Chicago';

/** Local calendar parts for an instant in a given IANA timezone. */
export function zonedParts(ms: number, tz: string = DEFAULT_TZ) {
  const f = new Intl.DateTimeFormat('en-US', {
    timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
  });
  const p: Record<string, string> = {};
  for (const part of f.formatToParts(new Date(ms))) p[part.type] = part.value;
  return { date: `${p.year}-${p.month}-${p.day}` as ISODate, hour: Number(p.hour), minute: Number(p.minute) };
}

export const localDate = (ms: number, tz?: string): ISODate => zonedParts(ms, tz).date;
export const localTime = (ms: number, tz?: string): string => {
  const z = zonedParts(ms, tz);
  return `${String(z.hour).padStart(2, '0')}:${String(z.minute).padStart(2, '0')}`;
};

/** Between midnight and 3 AM the app asks whether you mean today or yesterday. */
export function lateNightChoice(ms: number, tz?: string): { today: ISODate; yesterday: ISODate } | null {
  const z = zonedParts(ms, tz);
  if (z.hour >= 0 && z.hour < 3) return { today: z.date, yesterday: addDays(z.date, -1) };
  return null;
}

// Pure calendar arithmetic on YYYY-MM-DD strings (UTC-noon based, DST-safe).
const toUTC = (d: ISODate) => { const [y, m, dd] = d.split('-').map(Number); return Date.UTC(y, m - 1, dd, 12); };
const fromUTC = (ms: number): ISODate => new Date(ms).toISOString().slice(0, 10);

export const addDays = (d: ISODate, n: number): ISODate => fromUTC(toUTC(d) + n * 86400000);
export const weekday = (d: ISODate): number => new Date(toUTC(d)).getUTCDay(); // 0 = Sunday
export const diffDays = (a: ISODate, b: ISODate): number => Math.round((toUTC(a) - toUTC(b)) / 86400000);
/** Monday of the week containing d. */
export const weekStart = (d: ISODate): ISODate => addDays(d, -((weekday(d) + 6) % 7));
export const isValidDate = (d: unknown): d is ISODate =>
  typeof d === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(d) && fromUTC(toUTC(d)) === d;

export function range(start: ISODate, end: ISODate): ISODate[] {
  const out: ISODate[] = [];
  for (let d = start; d <= end; d = addDays(d, 1)) out.push(d);
  return out;
}

const DAY = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const DAY_LONG = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

export const dayName = (wd: number, long = false) => (long ? DAY_LONG : DAY)[wd];
export function fmtDate(d: ISODate, opts: { weekday?: boolean; year?: boolean } = {}): string {
  const [y, m, dd] = d.split('-').map(Number);
  let s = `${MON[m - 1]} ${dd}`;
  if (opts.weekday) s = `${DAY[weekday(d)]}, ${s}`;
  if (opts.year) s += `, ${y}`;
  return s;
}
export function fmtClock(hhmm: string): string {
  if (!hhmm) return '';
  const [h, m] = hhmm.split(':').map(Number);
  const ap = h >= 12 ? 'PM' : 'AM';
  return `${((h + 11) % 12) + 1}:${String(m).padStart(2, '0')} ${ap}`;
}
