/* EntryDate: the day an entry is about, under its title in the editor, open to a tap: what happened on Sabbath may be
   written on Monday. The day moves and the time of day stays; `onPick` gets the new time stamp. Never a day to come. */

import { useDateField } from '../../hooks/use-date-field.js';
import { dayKey } from '../../utils/day-words.js';

/** @param {number} ts */
const dayOf = (ts) => dayKey(new Date(ts));
const FIRST = '1900-01-01';

/** `children`: the small arrow, drawn by the caller. @param {{ at: number, onPick: (ts: number) => void, children?: any }} props */
export function EntryDate({ at, onPick, children }) {
  const [now, setNow] = React.useState(at), was = React.useRef(at), had = React.useRef(at);
  const today = dayOf(Date.now()), long = JournalHelpers.longDate(now);
  const put = (/** @type {number} */ ts) => { if (ts !== now) { setNow(ts); onPick(ts); } };
  const field = useDateField(dayOf(now), (day, byKey) => {
    if (!day || day < FIRST) return false;
    // the day it was, not one on the way to this: an iPhone's wheels tell each month and year they stop at, and its calendar offers days to come
    if (day > today) { put(byKey ? was.current : had.current); return false; }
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
        <input type="date" min={FIRST} max={today} aria-label={'Date of this entry, ' + long} {...field} onFocus={() => { was.current = had.current = now; }} />
      </label>
      <span className="jrn-card-time">{' \xB7 ' + JournalHelpers.shortTime(now)}</span>
    </div>
  );
}
