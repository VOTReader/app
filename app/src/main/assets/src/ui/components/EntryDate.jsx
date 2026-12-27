/* EntryDate: the day an entry is about, under its title in the editor, open to a tap: what happened on Sabbath may be
   written on Monday. The day moves and the time of day stays; `onPick` gets the new time stamp. Never a day to come. */

/** @param {number} ts */
const dayOf = (ts) => {
  const d = new Date(ts);
  return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
};
const FIRST = '1900-01-01';

/** `children`: the small arrow, drawn by the caller (the icons live in bundle-d). @param {{ at: number, onPick: (ts: number) => void, children?: any }} props */
export function EntryDate({ at, onPick, children }) {
  const [now, setNow] = React.useState(at);
  // A date typed on a keyboard passes through the year 2 on its way to 2026, and through none at all: "0", then "01".
  const [typed, setTyped] = React.useState(/** @type {string | null} */ (null));
  const today = dayOf(Date.now()), long = JournalHelpers.longDate(now);
  const change = (/** @type {string} */ day) => {
    if (!day || day < FIRST || day > today) { setTyped(day); return; }
    const p = day.split('-').map(Number), d = new Date(now);
    d.setFullYear(p[0], p[1] - 1, p[2]);
    const ts = Math.min(d.getTime(), Date.now());
    setTyped(null);
    setNow(ts);
    onPick(ts);
  };
  return (
    <div className="jrn-editor-date">
      <label className="date-pick">
        {long}{children}
        <input type="date" value={typed ?? dayOf(now)} min={FIRST} max={today} aria-label={'Date of this entry, ' + long}
          onClick={(e) => { const el = /** @type {any} */ (e.currentTarget); if (typeof el.showPicker === 'function') { try { el.showPicker(); } catch (_e) { /* the browser opened it itself */ } } }}
          onChange={(e) => change(e.target.value)} onBlur={() => setTyped(null)} />
      </label>
      <span className="jrn-card-time">{' \xB7 ' + JournalHelpers.shortTime(now)}</span>
    </div>
  );
}
