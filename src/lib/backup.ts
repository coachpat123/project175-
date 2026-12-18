import { STORES, keyOf, emptyData, type AppData, type StoreName } from './types';
import { SCHEMA_VERSION } from './db';
import { isValidDate } from './dates';

export const APP_ID = 'project175';

export interface BackupFile {
  app: typeof APP_ID;
  schemaVersion: number;
  exportedAt: string;
  includesPhotos: boolean;
  data: AppData;
}

export function buildBackup(d: AppData, includePhotos: boolean, now = Date.now()): BackupFile {
  // flex-card backgrounds/videos are device-only and can be large; they're not part of backups
  const data = { ...d, photos: includePhotos ? d.photos : [], meta: d.meta.filter((m) => m.key !== 'flexBgs' && m.key !== 'flexVids') };
  return { app: APP_ID, schemaVersion: SCHEMA_VERSION, exportedAt: new Date(now).toISOString(), includesPhotos: includePhotos, data };
}

/** Schema migrations for imported files. Index n migrates from version n to n+1. */
const MIGRATIONS: ((d: AppData) => AppData)[] = [];

export type Validation =
  | { ok: true; data: AppData; counts: Record<string, number>; includesPhotos: boolean; warnings: string[] }
  | { ok: false; errors: string[] };

const DATE_FIELDS: Partial<Record<StoreName, string>> = {
  goals: 'effectiveDate', programs: 'effectiveFrom', overrides: 'id', sessions: 'date', sets: 'date', meals: 'date',
  checkins: 'id', measurements: 'date', photos: 'date', symptoms: 'date', plan: 'date', inventory: 'preparedDate',
};

export function validateBackup(raw: unknown): Validation {
  const errors: string[] = [];
  if (!raw || typeof raw !== 'object') return { ok: false, errors: ['File is not a JSON object.'] };
  const f = raw as Partial<BackupFile>;
  if (f.app !== APP_ID) errors.push('Not a CryptoFit backup (missing app id).');
  if (typeof f.schemaVersion !== 'number' || f.schemaVersion < 1) errors.push('Missing schema version.');
  else if (f.schemaVersion > SCHEMA_VERSION) errors.push(`Backup is from a newer app version (${f.schemaVersion}). Update the app first.`);
  if (!f.data || typeof f.data !== 'object') errors.push('Missing data section.');
  if (errors.length) return { ok: false, errors };
  let data = emptyData();
  const counts: Record<string, number> = {};
  for (const s of STORES) {
    const arr = (f.data as unknown as Record<string, unknown>)[s];
    if (arr === undefined) { counts[s] = 0; continue; }
    if (!Array.isArray(arr)) { errors.push(`${s}: expected a list.`); continue; }
    const k = keyOf(s); const seen = new Set<string>();
    arr.forEach((r, i) => {
      if (!r || typeof r !== 'object') { errors.push(`${s}[${i}]: not a record.`); return; }
      const id = (r as Record<string, unknown>)[k];
      if (typeof id !== 'string' || !id) errors.push(`${s}[${i}]: missing ${k}.`);
      else if (seen.has(id)) errors.push(`${s}: duplicate id "${id}".`);
      else seen.add(id);
      const df = DATE_FIELDS[s];
      if (df && !isValidDate((r as Record<string, unknown>)[df])) errors.push(`${s}[${i}]: invalid date in ${df}.`);
    });
    (data as unknown as Record<string, unknown[]>)[s] = arr;
    counts[s] = arr.length;
  }
  if (!data.profile.length) errors.push('Backup has no profile.');
  if (errors.length) return { ok: false, errors: errors.slice(0, 20) };
  for (let v = f.schemaVersion as number; v < SCHEMA_VERSION; v++) data = MIGRATIONS[v - 1](data);
  const warnings = f.includesPhotos ? [] : ['This backup has no photos. Restoring removes photos stored on this device.'];
  return { ok: true, data, counts, includesPhotos: !!f.includesPhotos, warnings };
}

/* ---------------- CSV ---------------- */

const esc = (v: unknown) => {
  if (v == null) return '';
  const s = String(v);
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};
const csv = (header: string[], rows: unknown[][]) => [header.join(','), ...rows.map((r) => r.map(esc).join(','))].join('\n');

export function csvExports(d: AppData): Record<string, string> {
  const exName = new Map(d.exercises.map((e) => [e.id, e.name]));
  return {
    'checkins.csv': csv(['date', 'weight_lb', 'bed_time', 'wake_time', 'sleep_h', 'sleep_quality', 'nap_min', 'water_oz', 'steps', 'energy', 'mood', 'stress', 'soreness', 'appetite', 'discomfort', 'notes', 'food_complete'],
      [...d.checkins].sort((a, b) => (a.id < b.id ? -1 : 1)).map((c) => [c.id, c.weight, c.bedTime, c.wakeTime, c.sleepHours, c.sleepQuality, c.napMin, c.waterOz, c.steps, c.energy, c.mood, c.stress, c.soreness, c.appetite, c.discomfort, c.notes, c.foodComplete])),
    'meals.csv': csv(['date', 'time', 'name', 'amount', 'kcal', 'protein_g', 'carbs_g', 'fat_g'],
      [...d.meals].sort((a, b) => (a.date + a.time < b.date + b.time ? -1 : 1)).map((m) => [m.date, m.time, m.name, m.amount, m.kcal, m.protein, m.carbs, m.fat])),
    'sets.csv': csv(['date', 'exercise', 'set', 'side', 'weight_lb', 'reps', 'rir', 'warmup'],
      [...d.sets].sort((a, b) => a.completedAt - b.completedAt).map((s) => [s.date, exName.get(s.exerciseId) ?? s.exerciseId, s.index + 1, s.side, s.weight, s.reps, s.rir, s.warmup])),
    'measurements.csv': csv(['date', 'chest_in', 'waist_in', 'arm_left_in', 'arm_right_in', 'notes'],
      d.measurements.map((m) => [m.date, m.chest, m.waist, m.armL, m.armR, m.notes])),
  };
}
