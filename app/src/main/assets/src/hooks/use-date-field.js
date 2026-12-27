/* A date field that opens at a tap, picked in or typed in.
   A picker gives a whole date. Keys go by dates nobody means: 01/25/2027 typed over another year is no date at all ("0"),
   then January 26, January 2, and the years 2, 20 and 202. So the field shows what is typed as it is typed, and each date
   counts as soon as `take` can use it. Of a "0" and no more the browser itself makes "01" as its part or the field is left:
   that is nobody's date. */

/** The keys that leave a part of the date. */
const LEAVE = /^(Tab|Enter|Escape|ArrowLeft|ArrowRight)$/;

/**
 * @param {string} day the date that counts ('YYYY-MM-DD')
 * @param {(day: string, byKey: boolean) => boolean} take what the field holds now, '' while that is no date; true: this is the date that counts
 * @returns {Record<string, any>} what goes on the input
 */
export function useDateField(day, take) {
  const [typed, setTyped] = React.useState(/** @type {string | null} */ (null));
  const key = React.useRef(false), half = React.useRef(false);   // a key is down; the last key left no date
  return {
    value: typed ?? day,
    onKeyDown: (/** @type {any} */ e) => { key.current = !LEAVE.test(e.key); },
    onKeyUp: () => { if (!key.current) half.current = false; key.current = false; },   // that part is left: what comes now is his, a day picked in the calendar too
    onClick: (/** @type {any} */ e) => {
      half.current = false;
      const el = e.currentTarget;
      if (typeof el.showPicker === 'function') { try { el.showPicker(); } catch (_e) { /* the browser opened it itself */ } }
    },
    onChange: (/** @type {any} */ e) => {
      const to = e.target.value, browsers = half.current && !key.current;
      half.current = !to && key.current;
      setTyped(!browsers && take(to, key.current) ? null : to);
    },
    onBlur: () => { half.current = false; setTyped(null); },
  };
}
