/* PlanChange — "How much a day": the amount or the date it finishes, and the days of the week. Every change is made as it is
   touched; there is nothing to save, and what has been read stays as it was. */

import { SectionLabel } from '../components/UiParts.jsx';
import { PaceCard, WeekDays } from '../components/PlanParts.jsx';
import { changePace, changeWeekdays, runStatus, dayItems, dayNum, firstRecutDate, readingDaysBetween } from '../../data/plan-engine.js';
import { changeRun } from '../../utils/plan-runs.js';
import { told } from '../../utils/plan-now.js';

/** What the plan has left to read, and over how many days. @param {import('../../data/plan-engine.js').PlanRun} run @param {Date} now */
function leftOf(run, now) {
  const st = runStatus(run, now), items = [];
  for (let d = st.day; d < st.total; d++) items.push(...dayItems(run, d));
  return { items, days: Math.max(1, st.total - st.day) };
}

/** @param {{ run: import('../../data/plan-engine.js').PlanRun, now: Date }} props */
export function PlanChange({ run, now }) {
  // The slider runs over what was left when the page opened: moving it must not move its own ends.
  const left = React.useMemo(() => leftOf(run, now), [run.id, JSON.stringify(run.tracks.map((t) => t.items.length)), Object.keys(run.ticks).length]);   // eslint-disable-line react-hooks/exhaustive-deps -- its content, by what changes it
  const begin = React.useRef({ pace: { mode: /** @type {'days'} */ ('days'), n: left.days }, days: left.days });
  const days = Array.isArray(run.weekdays) && run.weekdays.length === 7 && run.weekdays.some(Boolean) ? run.weekdays : [true, true, true, true, true, true, true];
  const start = /** @type {number} */ (dayNum(firstRecutDate(told(run, now), now)));
  // It goes by its finish date until that is past, and while it takes the days until it; at one reading a day it can be done before.
  const own = leftOf(run, now), end = run.pace && run.pace.mode === 'by' ? dayNum(run.pace.date || '') : null;
  const byDate = end != null && end >= start && own.days <= own.items.length && readingDaysBetween(run, start, end) <= own.days;
  const pace = byDate && run.pace ? run.pace : { mode: /** @type {'days'} */ ('days'), n: own.days };
  const setPace = (/** @type {import('../../data/plan-engine.js').PlanPace} */ p) => changeRun(run, (as, at) => {
    if (p.mode === 'by') return changePace(as, { mode: 'by', date: p.date }, at);
    // A number of days here is days left; the plan keeps the whole's, for Start again and Share.
    const n = p.mode === 'days' ? Number(p.n) : 0;
    return changePace(as, n ? { mode: 'days', n: runStatus(as, at).day + n } : p, at, n || undefined);
  });
  return (
    <div className="root-screen pl-page">
      <PaceCard items={left.items} run={/** @type {any} */ ({ ...run, weekdays: days, paused: undefined })} start={start} pace={pace} own={begin.current} now={now} onChange={setPace} />
      <SectionLabel>Days</SectionLabel>
      <WeekDays value={days} onChange={(next) => changeRun(run, (as, at) => changeWeekdays(as, next, at))} />
    </div>
  );
}
