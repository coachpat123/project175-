import { useEffect, useState } from 'react';
import { useApp } from '../store';
import { getLogTime, setLogTime } from '../actions';
import { fmtClock, localTime } from '../lib/dates';
import { Icon } from './kit';

/** Pick the time new food entries are logged at (for logging a meal later). Default: now. */
export function LogTimeChip() {
  const c = useApp();
  const date = c.activeDate;
  const [, bump] = useState(0);
  useEffect(() => { const f = () => bump((n) => n + 1); window.addEventListener('p175:logtime', f); return () => window.removeEventListener('p175:logtime', f); }, []);
  const chosen = getLogTime(date);
  const now = localTime(Date.now(), c.profile.timezone);
  if (date !== c.today && !chosen) return null; // other days already use each meal's usual time
  return (
    <div className="logtime" data-testid="log-time">
      <Icon name="timer" size={16} />
      <span>{chosen ? <>Logging at <b>{fmtClock(chosen)}</b></> : 'Logging at now'}</span>
      <label className="chip">
        {chosen ? 'Change' : 'Ate earlier?'}
        <input type="time" aria-label="Time eaten" value={chosen ?? now} onChange={(e: { target: HTMLInputElement }) => setLogTime(date, e.target.value || null)} data-testid="log-time-input" />
      </label>
      {chosen && <button type="button" className="chip" onClick={() => setLogTime(date, null)} data-testid="log-time-now">Now</button>}
    </div>
  );
}
