/* ═══════════════════════════════════════════════════════════════════════
   PlanParts — what the reading-plan pages are made of (12-22)
   ═══════════════════════════════════════════════════════════════════════
   Built on the app's shared parts (UiParts.jsx) and the tokens; the CSS is
   the READING PLANS section of app.css. The words and the days come from
   utils/plan-now.js, never from here.
   ═══════════════════════════════════════════════════════════════════════ */

import { UiIcon } from './UiIcon.jsx';
import { whole } from './UiParts.jsx';
import { paceStops, nearestStop, paceFacts, finishOf } from '../../utils/plan-pace.js';
import { longDate, perDay, count, dayWord } from '../../utils/plan-now.js';
import { dayNum } from '../../data/plan-engine.js';
import { useSlider } from '../../hooks/use-slider.js';

/** @typedef {import('../../utils/plan-now.js').Reading} Reading */
/** @typedef {import('../../data/plan-engine.js').PlanPace} PlanPace */

/** The thin line with the gold diamond under a title. */
export const Ornament = () => <div className="pl-orn" aria-hidden="true"><span /><i /><span /></div>;

/** A plan page's title: the name, one italic sentence, the ornament. @param {{ name: string, line?: any }} props */
export function PlanHead({ name, line }) {
  return <header className="pl-head"><h1 className="pl-name">{whole(name)}</h1>{line ? <p className="pl-line">{line}</p> : null}<Ornament /></header>;
}

/** When a reading was read outside the plan, as its row says it. @param {string} own @param {Date} now */
export function ownText(own, now) {
  const w = dayWord(own, now);
  return 'You read this on your own ' + (w === 'Today' ? 'today' : 'on ' + longDate(own, now));
}

/**
 * A reading of a plan day. Two things to press, 44 px each: the circle checks it off or takes the check back; the rest
 * of the row opens it. `here` marks the page the reader is on.
 * @param {{ r: Reading, now: Date, onOpen: () => void, onToggle: () => void, here?: boolean }} props
 */
export function ReadingRow({ r, now, onOpen, onToggle, here = false }) {
  const own = !r.done && r.own;
  return (
    <li className={'pl-read' + (r.done ? ' is-done' : '')}>
      <button type="button" role="checkbox" aria-checked={r.done} aria-label={r.name + ', read'} className="pl-check" onClick={onToggle}>
        <span aria-hidden="true">{r.done ? <UiIcon name="check" /> : null}</span>
      </button>
      <button type="button" className="pl-read-open" onClick={onOpen} aria-current={here ? 'page' : undefined}>
        <span className="pl-read-text">
          <span className="pl-read-name">{r.name}</span>
          {r.from ? <span className="pl-read-from">{r.from}</span> : null}
          {own ? <span className="pl-read-own">{ownText(own, now)}</span> : null}
        </span>
        {here ? <span className="pl-here">you are here</span> : own ? null : <UiIcon name="chev" size="sm" className="pl-chev" />}
      </button>
      {own ? <button type="button" className="ui-link pl-count" onClick={onToggle}>Count it</button> : null}
    </li>
  );
}

/** A day this long is folded to the readings from the next one on; short entries make days of twenty. */
const LONG_DAY = 8, FOLDED = 6;

/**
 * A plan day's readings. A long day shows a few, from the one the reader is on or the first not read, and opens to all.
 * @param {{ readings: Reading[], now: Date, onOpen: (r: Reading) => void, onToggle: (r: Reading) => void, here?: string }} props here: the reading on the page
 */
export function DayReadings({ readings, now, onOpen, onToggle, here = '' }) {
  const n = readings.length, [all, setAll] = React.useState(n <= LONG_DAY);
  // Where it starts is settled when it opens: a reading checked off here stays under the finger.
  const [at] = React.useState(() => Math.max(0, readings.findIndex((r) => (here ? r.k === here : !r.done))));
  const from = Math.max(0, Math.min(at, n - FOLDED)), shown = all ? readings : readings.slice(from, from + FOLDED);
  return (<>
    <ul className="pl-reads">{shown.map((r) => <ReadingRow key={r.k} r={r} now={now} here={r.k === here} onOpen={() => onOpen(r)} onToggle={() => onToggle(r)} />)}</ul>
    {shown.length < n ? <button type="button" className="pl-more" onClick={() => setAll(true)}>{'All ' + n.toLocaleString('en-US') + ' readings'}<UiIcon name="down" size="sm" className="pl-chev" /></button> : null}
  </>);
}

/** One choice of several: a name, a quiet line, and at the right its circle, or a chevron while choosing it opens a page.
 * @param {{ on: boolean, name: string, line?: any, opens?: boolean, onClick: () => void }} props */
export function PickRow({ on, name, line, opens = false, onClick }) {
  return (
    <button type="button" role="radio" aria-checked={on} className="pl-pick" onClick={onClick}>
      <span className="pl-pick-text"><span className="pl-pick-name">{name}</span>{line ? <span className="pl-pick-line">{line}</span> : null}</span>
      {opens && !on ? <UiIcon name="chev" size="sm" className="pl-chev" /> : <span className="pl-radio" aria-hidden="true" />}
    </button>
  );
}

/** What counts for a plan (Corbin 12-22: "an obvious, front-and-center setting"). @param {{ anywhere: boolean, onChange: (anywhere: boolean) => void }} props */
export function WhatCounts({ anywhere, onChange }) {
  return (
    <div className="ui-group pl-picks" role="radiogroup" aria-label="What counts">
      <PickRow on={!anywhere} name="Only what I read in this plan" onClick={() => onChange(false)} />
      <PickRow on={anywhere} name="Everything I read in the app" onClick={() => onChange(true)} />
    </div>
  );
}

const LETTERS = ['S', 'M', 'T', 'W', 'T', 'F', 'S'], NAMES = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
/** The days of the week a plan reads on; the last one on stays on. @param {{ value: boolean[], onChange: (days: boolean[]) => void }} props */
export function WeekDays({ value, onChange }) {
  return (
    <div className="ui-card pl-week" role="group" aria-label="Days">
      {LETTERS.map((l, i) => (
        <button key={i} type="button" role="switch" className="pl-weekday" aria-checked={!!value[i]} aria-label={NAMES[i]}
          onClick={() => { const next = value.map((v, j) => (j === i ? !v : v)); if (next.some(Boolean)) onChange(next); }}>{l}</button>
      ))}
    </div>
  );
}

/**
 * How much a day: one slider, and the date it finishes. Moving the slider sets the amount; picking the date sets the
 * date. The line under them says what a missed day does, which follows from which of the two is set.
 * @param {{ items: import('../../data/plan-engine.js').PlanItem[], run: { weekdays: boolean[] }, start: number, pace: PlanPace,
 *   own?: { pace: PlanPace, days: number } | null, now: Date, onChange: (pace: PlanPace) => void }} props
 *   items what there is to read; start the first day it can be read (a day number); own a pace that is a stop as it is
 */
export function PaceCard({ items, run, start, pace, own = null, now, onChange }) {
  const ownKey = own ? JSON.stringify(own) : '';
  // eslint-disable-next-line react-hooks/exhaustive-deps -- `own` by its content: a caller builds it at each render
  const stops = React.useMemo(() => paceStops(items, own), [items, ownKey]);
  const { days, minutes, finish } = paceFacts(items, pace, run, start);
  const at = nearestStop(stops, days), byDate = pace.mode === 'by';
  const each = perDay(items, days);
  const amount = count(minutes, 'minute');
  const slider = useSlider(at, (n) => onChange(stops[n].pace));
  // A date typed on a keyboard passes through the year 2 on its way to 2027 (EntryDate.jsx), and through none at all: "0", then "01".
  const [typed, setTyped] = React.useState(/** @type {string | null} */ (null));
  // The latest date is one reading a day; a keyboard can type a later one, and it becomes that when the field is left.
  const last = finishOf(run, start, Math.max(1, items.length)), over = (/** @type {number | null} */ n) => n != null && n > /** @type {number} */ (dayNum(last));
  const pick = (/** @type {string} */ day) => { const n = dayNum(day); if (n == null || n < start || over(n)) setTyped(day); else { setTyped(null); onChange({ mode: 'by', date: day }); } };
  const leave = () => { setTyped(null); if (typed && over(dayNum(typed))) onChange({ mode: 'by', date: last }); };
  return (
    <div className="ui-card pl-pace">
      <p className="pl-pace-head"><span className="pl-pace-amount"><b>{amount}</b> a day</span>{each ? <span className="pl-pace-each">{each}</span> : null}</p>
      {stops.length > 1 ? (
        <input type="range" className="pl-range" min={0} max={stops.length - 1} step={1} value={at} aria-label="How much a day"
          aria-valuetext={amount + ' a day' + (each ? ', ' + each : '') + ', finishes ' + longDate(finish, now)}
          style={/** @type {any} */ ({ '--at': stops.length > 1 ? at / (stops.length - 1) : 0 })}
          {...slider.bind} />
      ) : null}
      <label className="pl-finish">
        <UiIcon name="cal" size="sm" />
        <span className="pl-finish-text">{(byDate ? 'Finish by ' : 'Finishes ') + longDate(finish, now)}</span>
        <UiIcon name="chev" size="sm" className="pl-chev" />
        <input type="date" value={typed ?? finish} min={finishOf(run, start, 1)} max={last} aria-label={'Finish date, ' + longDate(finish, now)}
          onClick={(e) => { const el = /** @type {any} */ (e.currentTarget); if (typeof el.showPicker === 'function') { try { el.showPicker(); } catch (_e) { /* the browser opened it itself */ } } }}
          onChange={(e) => pick(e.target.value)} onBlur={leave} />
      </label>
      <p className="pl-pace-note">{byDate ? 'Miss a day and the days left get a little longer.' : 'Miss a day and it finishes a day later.'}</p>
    </div>
  );
}
