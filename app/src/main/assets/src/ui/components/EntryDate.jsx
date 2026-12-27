/* EntryDate: the day an entry is about, under its title in the editor, open to a tap: what happened on Sabbath may be
   written on Monday. The day moves and the time of day stays; `onPick` gets the new time stamp. Never a day to come. */

import { useDateField } from '../../hooks/use-date-field.js';

/** @param {number} ts */
const dayOf = (ts) => {
  const d = new Date(ts);
  return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
};
const FIRST = '1900-01-01';

/** `children`: the small arrow, drawn by the caller (the icons live in bundle-d). @param {{ at: number, onPick: (ts: number) => void, children?: any }} props */
export function EntryDate({ at, onPick, children }) {
  const [now, setNow] = React.useState(at), was = React.useRef(at);
  const today = dayOf(Date.now()), long = JournalHelpers.longDate(now);
  const put = (/** @type {number} */ ts) => { if (ts !== now) { setNow(ts); onPick(ts); } };
  const field = useDateField(dayOf(now), (day, byKey) => {
    if (!day || day < FIRST) return false;
    if (day > today) { put(was.current); return false; }   // the day it was, not one on the way to this
    const p = day.split('-').map(Number), d = new Date(now);
    d.setFullYear(p[0], p[1] - 1, p[2]);
    const ts = Math.min(d.getTime(), Date.now());
    if (!byKey) was.current = ts;   // picked whole
    put(ts);
    return true;
  });
  return (
    <div className="jrn-editor-date">
      <label className="date-pick">
        {long}{children}
        <input type="date" min={FIRST} max={today} aria-label={'Date of this entry, ' + long} {...field} onFocus={() => { was.current = now; }} />
      </label>
      <span className="jrn-card-time">{' \xB7 ' + JournalHelpers.shortTime(now)}</span>
    </div>
  );
}
