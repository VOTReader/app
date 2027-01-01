/* The day's readings by name, under the plan's bar: a check before those read, a gold line round the one on the page,
   which is kept in the middle and is the page's title too (app.css hides the MiniTitleBand in a plan). A chapter
   after another of its book goes by its number ("Exodus 37", "38"), all but the one on the page. */

import { UiIcon } from './UiIcon.jsx';

/** @typedef {import('../../utils/plan-now.js').Reading} Reading */

/** This many on each side of the one on the page; the day's list holds them all. */
export const NEAR = 12;

const NUMBER = / \d+$/;
const bookOf = (/** @type {Reading} */ r) => (NUMBER.test(r.name) ? r.name.replace(NUMBER, '') : '');

/** What stands in the strip: the readings near `here`, each with the name it goes by. @param {Reading[]} readings @param {string} here */
export function stripOf(readings, here) {
  const at = readings.findIndex((r) => r.k === here), mid = at < 0 ? readings.length - 1 : at;
  const near = readings.slice(Math.max(0, mid - NEAR), mid + NEAR + 1);
  return near.map((r, i) => {
    const book = bookOf(r), follows = i > 0 && book && r.k !== here && bookOf(near[i - 1]) === book;
    return { r, here: r.k === here, label: follows ? r.name.slice(book.length + 1) : r.name };
  });
}

/** @param {{ readings: Reading[], here: string, day: string, onOpen: (r: Reading) => void }} props here: the reading on the page, '' on the day's own page */
export function DayStrip({ readings, here, day, onOpen }) {
  const box = React.useRef(/** @type {HTMLDivElement | null} */ (null)), stood = React.useRef('');
  React.useLayoutEffect(() => {
    const el = box.current, on = /** @type {HTMLElement | null} */ (el && (el.querySelector('[aria-current]') || el.lastElementChild));
    if (!el || !on) return;
    const still = stood.current !== day || (typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches);
    stood.current = day;
    const left = Math.max(0, on.offsetLeft - (el.clientWidth - on.offsetWidth) / 2);
    if (el.scrollTo) el.scrollTo({ left, behavior: still ? 'auto' : 'smooth' });
  }, [here, day, readings.length]);
  return (
    <div className="pm-strip" role="group" aria-label={day + '’s readings'} ref={box}>
      {stripOf(readings, here).map(({ r, here: on, label }) => (
        <button key={r.k} type="button" aria-current={on ? 'page' : undefined} data-state={r.done ? 'done' : undefined}
          aria-label={r.name + (r.done ? ', read' : '')} onClick={() => onOpen(r)}>
          <span>{r.done ? <UiIcon name="check" size="sm" /> : null}<b>{label}</b></span>
        </button>
      ))}
    </div>
  );
}
