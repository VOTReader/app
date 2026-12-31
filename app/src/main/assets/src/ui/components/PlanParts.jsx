/* ═══════════════════════════════════════════════════════════════════════
   PlanParts — what the reading-plan pages are made of
   ═══════════════════════════════════════════════════════════════════════
   Built on the app's shared parts (UiParts.jsx) and the tokens; the CSS is
   the READING PLANS section of app.css. The words and the days come from
   utils/plan-now.js, never from here.
   ═══════════════════════════════════════════════════════════════════════ */

import { UiIcon } from './UiIcon.jsx';
import { whole, nowrap } from './UiParts.jsx';
import { longDate, dayWord } from '../../utils/plan-now.js';
import { useDateField } from '../../hooks/use-date-field.js';

/** @typedef {import('../../utils/plan-now.js').Reading} Reading */

/** A day's readings in a line that may break, but never inside "1 Corinthians 10-13," or "and 2 letters". @param {string} label */
export const asRead = (label) => nowrap(label, /((?:\d )?\S+ \d+-\d+,?|and \d+ \w+$)/);

/** The thin line with the gold diamond under a title. */
export const Ornament = () => <div className="pl-orn" aria-hidden="true"><span /><i /><span /></div>;

/** How much of something is read. @param {{ percent: number }} props */
export const Meter = ({ percent }) => <span className="pl-meter" aria-hidden="true"><i style={{ width: percent + '%' }} /></span>;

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

/** Less and more, and what it is now between them. @param {{ value: any, what: string, onLess: (() => void) | null, onMore: (() => void) | null, off?: boolean }} props
 *   what: what is set, for a voice ("Sunday"); null: no further; off: nothing is set (a day of rest) */
export function Stepper({ value, what, onLess, onMore, off = false }) {
  return (
    <span className={'ui-stepper pl-stepper' + (off ? ' is-off' : '')} role="group" aria-label={what}>
      <button type="button" aria-label={'Less, ' + what} disabled={!onLess} onClick={onLess || undefined}><UiIcon name="minus" size="sm" /></button>
      <span className="ui-stepper-value" aria-live="polite">{value}</span>
      <button type="button" aria-label={'More, ' + what} disabled={!onMore} onClick={onMore || undefined}><UiIcon name="plus" size="sm" /></button>
    </span>
  );
}

/** A row with a stepper at its end. @param {{ name: any, children: any }} props */
export const StepRow = ({ name, children }) => <div className="pl-step-row"><span className="pl-step-name">{name}</span>{children}</div>;

/** A thing to pick: its circle and name, and at the end what opens it. @param {{ on: boolean | 'some', name: any, sub?: any, amount?: any, openLabel?: string, onToggle: () => void, onOpen?: (() => void) | null }} props */
export function PickRow({ on, name, sub, amount, openLabel, onToggle, onOpen }) {
  return (
    <li className="pl-pick">
      <button type="button" role="checkbox" aria-checked={on === 'some' ? 'mixed' : on} className="pl-pick-main" onClick={onToggle}>
        <span className="pl-dot" data-on={String(on)} aria-hidden="true">{on === true ? <UiIcon name="check" size="sm" /> : null}</span>
        <span className="pl-pick-text"><span className="pl-pick-name">{name}</span>{sub ? <span className="pl-pick-sub">{sub}</span> : null}</span>
        {amount && !onOpen ? <span className="pl-pick-amount">{amount}</span> : null}
      </button>
      {onOpen ? <button type="button" className="pl-pick-open" aria-label={openLabel} onClick={onOpen}>{amount ? <span className="pl-pick-amount">{amount}</span> : null}<UiIcon name="chev" size="sm" /></button> : null}
    </li>
  );
}

/** A date in a field of its own. One typed past the last there can be is that one. said: its name where a heading stands over it instead. @param {{ label: string, said?: string, value: string, min?: string, max?: string, onChange: (day: string) => void }} props */
export function DateBox({ label, said, value, min, max, onChange }) {
  const field = useDateField(value, (day) => { if (!day || (min && day < min)) return false; const over = !!max && day > max; onChange(over ? max : day); return !over; });
  return <label className="pl-date"><span>{label}</span><input type="date" className="pl-field" aria-label={said} min={min} max={max} {...field} /></label>;
}

/** The foot that stays: what stands now, and the one thing to press. @param {{ label?: string, was?: string, value: any, children: any }} props was: what it was before the change */
export function PlanFoot({ label, was, value, children }) {
  return (
    <div className="pl-foot">
      <p className="pl-foot-text" aria-live="polite">{label ? <span className="pl-foot-sub">{label}</span> : null}{was ? <s><span className="sr-only">was </span>{was}</s> : null}<span>{whole(value)}</span></p>
      {children}
    </div>
  );
}
