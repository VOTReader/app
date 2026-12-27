/* PlanChange — "Change plan": how much a day, which days, what it reads, what counts, pause, stop (12-22). Every change
   is made as it is touched; there is nothing to save. What has been read stays as it was in every case. */

import { SectionLabel, ListGroup, ListRow } from '../components/UiParts.jsx';
import { PaceCard, WeekDays, WhatCounts } from '../components/PlanParts.jsx';
import { setCounts } from './PlanPage.jsx';
import { changePace, pauseRun, resumeRun, countsAnywhere, runStatus, dayItems, dayNum, firstRecutDate, readingDaysBetween } from '../../data/plan-engine.js';
import { picksName, picksOfRun } from '../../data/plan-builder.js';
import { saveRun, changeRun, stopped } from '../../utils/plan-runs.js';
import { changeDays } from '../../utils/plan-edit.js';
import { told } from '../../utils/plan-now.js';
import { supported as canRemind } from '../../utils/plan-reminder.js';
import { canTell } from '../../utils/download-gate.js';

/** What the plan has left to read, and over how many days. @param {import('../../data/plan-engine.js').PlanRun} run @param {Date} now */
function leftOf(run, now) {
  const st = runStatus(run, now), items = [];
  for (let d = st.day; d < st.total; d++) items.push(...dayItems(run, d));
  return { items, days: Math.max(1, st.total - st.day) };
}

/** @param {{ run: import('../../data/plan-engine.js').PlanRun, now: Date, onContents: () => void, onDone: () => void, onStopped: () => void }} props
 *   onStopped: to the plan's own page, which says so and goes on from there */
export function PlanChange({ run, now, onContents, onDone, onStopped }) {
  // The slider runs over what was left when the page opened: moving it must not move its own ends.
  const left = React.useMemo(() => leftOf(run, now), [run.id, JSON.stringify(run.tracks.map((t) => t.items.length)), Object.keys(run.ticks).length]);   // eslint-disable-line react-hooks/exhaustive-deps -- its content, by what changes it
  const begin = React.useRef({ pace: { mode: /** @type {'days'} */ ('days'), n: left.days }, days: left.days });
  const days = Array.isArray(run.weekdays) && run.weekdays.length === 7 && run.weekdays.some(Boolean) ? run.weekdays : [true, true, true, true, true, true, true];
  const paused = run.status === 'paused' || !!run.paused;
  const start = /** @type {number} */ (dayNum(firstRecutDate(told(run, now), now)));
  // It goes by its finish date until that is past, and while it takes the days until it; at one reading a day it can be done before (utils/plan-edit.js oneEachDay).
  const own = leftOf(run, now), end = run.pace && run.pace.mode === 'by' ? dayNum(run.pace.date || '') : null;
  const byDate = end != null && end >= start && own.days <= own.items.length && readingDaysBetween(run, start, end) <= own.days;
  const pace = byDate && run.pace ? run.pace : { mode: /** @type {'days'} */ ('days'), n: own.days };
  const setPace = (/** @type {import('../../data/plan-engine.js').PlanPace} */ p) => changeRun(run, (as, at) => {
    if (p.mode === 'by') return changePace(as, { mode: 'by', date: p.date }, at);
    // A number of days here is days left; the plan keeps the whole's, for Start again and Share.
    const n = p.mode === 'days' ? Number(p.n) : 0;
    return changePace(as, n ? { mode: 'days', n: runStatus(as, at).day + n } : p, at, n || undefined);
  });
  // Pause and Stop lead to the plan's page, whose own button ("Continue", "Start again from day 1") stands where the finger is.
  const leave = (/** @type {typeof run} */ next, /** @type {() => void} */ to) => { saveRun(next); to(); };
  return (
    <div className="root-screen pl-page">
      <SectionLabel>How much a day</SectionLabel>
      <PaceCard items={left.items} run={/** @type {any} */ ({ ...run, weekdays: days, paused: undefined })} start={start} pace={pace} own={begin.current} now={now} onChange={setPace} />
      <SectionLabel>Days</SectionLabel>
      <WeekDays value={days} onChange={(next) => changeRun(run, (as, at) => changeDays(as, next, at))} />
      <SectionLabel>What counts</SectionLabel>
      <WhatCounts anywhere={countsAnywhere(run)} onChange={(v) => setCounts(run, v)} />
      <ListGroup className="pl-rows">
        <ListRow noLead title="What you read" meta={picksName(picksOfRun(run))} onClick={onContents} chevron />
        {/* It waits for Wi-Fi (auto-download.js): only where the phone can tell, as the Downloads page has its own. */}
        {canTell() ? <ListRow noLead title="Download the next week’s audio" meta="On Wi-Fi only" switchOn={run.autoAudio !== false} onClick={() => saveRun({ ...run, autoAudio: run.autoAudio === false, updated: Date.now() })} /> : null}
        {run.remind && canRemind() ? <ListRow noLead title={'Daily reminder at ' + run.remind} meta="Once you turn it off, you can’t turn it on again" switchOn onClick={() => { const { remind: _off, ...rest } = run; saveRun({ ...rest, updated: Date.now() }); }} /> : null}
      </ListGroup>
      <ListGroup className="pl-rows">
        <ListRow noLead title={paused ? 'Continue' : 'Pause'} chevron={false} meta={paused ? 'The days away don’t count as missed' : 'No day counts as missed'}
          onClick={() => leave(paused ? resumeRun(run, new Date()) : pauseRun(run, new Date()), onDone)} />
        <ListRow noLead chevron={false} title="Stop this plan" meta="It stays under Earlier" onClick={() => leave(stopped(run, new Date()), onStopped)} />
      </ListGroup>
    </div>
  );
}
