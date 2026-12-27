/* PlanChange — "Change plan": how much a day, which days, what it reads, what counts, pause, stop (12-22). Every change
   is made as it is touched; there is nothing to save. What has been read stays as it was in every case. */

import { SectionLabel, ListGroup, ListRow } from '../components/UiParts.jsx';
import { PaceCard, WeekDays, WhatCounts } from '../components/PlanParts.jsx';
import { setCounts } from './PlanPage.jsx';
import { changePace, changeWeekdays, pauseRun, resumeRun, countsAnywhere, runStatus, dayItems, dayNum, firstRecutDate } from '../../data/plan-engine.js';
import { picksName, picksOfRun } from '../../data/plan-builder.js';
import { saveRun, stopped } from '../../utils/plan-runs.js';
import { told } from '../../utils/plan-now.js';
import { supported as canRemind } from '../../utils/plan-reminder.js';
import { swallowFollowUpClicks } from '../../utils/tap-guard.js';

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
  const pace = run.pace && run.pace.mode === 'by' && run.pace.date ? run.pace : { mode: /** @type {'days'} */ ('days'), n: leftOf(run, now).days };
  // Read on into tomorrow's, today is done all the same, as the plan's page has it: what is left begins tomorrow.
  const change = (/** @type {(as: typeof run, at: Date) => typeof run} */ to) => { const at = new Date(); saveRun({ ...to(told(run, at), at), ticks: run.ticks }); };
  const setPace = (/** @type {import('../../data/plan-engine.js').PlanPace} */ p) => change((as, at) => {
    if (p.mode === 'by') return changePace(as, { mode: 'by', date: p.date }, at);
    // A number of days here is days left; the plan keeps the whole's, for Start again and Share.
    const n = p.mode === 'days' ? Number(p.n) : 0;
    return changePace(as, n ? { mode: 'days', n: runStatus(as, at).day + n } : p, at, n || undefined);
  });
  // Pause and Stop lead to the plan's page, whose own button ("Continue", "Start again from day 1") stands where the finger is.
  const leave = (/** @type {any} */ e, /** @type {typeof run} */ next, /** @type {() => void} */ to) => { swallowFollowUpClicks(undefined, undefined, e); saveRun(next); to(); };
  return (
    <div className="root-screen pl-page">
      <SectionLabel>How much a day</SectionLabel>
      <PaceCard items={left.items} run={/** @type {any} */ ({ ...run, weekdays: days, paused: undefined })} start={start} pace={pace} own={begin.current} now={now} onChange={setPace} />
      <SectionLabel>Days</SectionLabel>
      <WeekDays value={days} onChange={(next) => change((as, at) => changeWeekdays(as, next, at))} />
      <SectionLabel>What counts</SectionLabel>
      <WhatCounts anywhere={countsAnywhere(run)} onChange={(v) => setCounts(run, v)} />
      <ListGroup className="pl-rows">
        <ListRow noLead title="What you read" meta={picksName(picksOfRun(run))} onClick={onContents} chevron />
        <ListRow noLead title="Download the next week’s audio" meta="On Wi-Fi only" switchOn={run.autoAudio !== false} onClick={() => saveRun({ ...run, autoAudio: run.autoAudio === false, updated: Date.now() })} />
        {run.remind && canRemind() ? <ListRow noLead title={'Daily reminder at ' + run.remind} meta="Once you turn it off, you can’t turn it on again" switchOn onClick={() => { const { remind: _off, ...rest } = run; saveRun({ ...rest, updated: Date.now() }); }} /> : null}
      </ListGroup>
      <ListGroup className="pl-rows">
        <ListRow noLead title={paused ? 'Continue' : 'Pause'} chevron={false} meta={paused ? 'The days away don’t count as missed' : 'No day counts as missed'}
          onClick={(e) => leave(e, paused ? resumeRun(run, new Date()) : pauseRun(run, new Date()), onDone)} />
        <ListRow noLead chevron={false} title="Stop this plan" meta="It stays under Earlier" onClick={(e) => leave(e, stopped(run, new Date()), onStopped)} />
      </ListGroup>
    </div>
  );
}
