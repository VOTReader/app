/* PlanDays — every day of a plan, a page of its own (12-27): the days read behind one line, then today and what comes. Each
   opens in place, and a reading in it can be opened or checked off. */

import { UiIcon } from '../components/UiIcon.jsx';
import { whole } from '../components/UiParts.jsx';
import { DayReadings, asRead } from '../components/PlanParts.jsx';
import { planNow, planDaysView, dayOf } from '../../utils/plan-now.js';
import { toggleCheck, openReading } from '../../utils/plan-mode.js';
import { useKept } from '../../utils/plan-nav.js';

/** @typedef {import('../../data/plan-engine.js').PlanRun} PlanRun */

/** A line to tap: when, what is read, a check once it is, and which way it opens. Without `when` it shows more of the list, and is then gone.
 * @param {{ when?: any, what: any, done?: boolean, open?: boolean, onClick: () => void }} props */
const Line = ({ when, what, done, open, onClick }) => (
  <button type="button" className={'pl-day-row' + (when ? '' : ' pl-all')} aria-expanded={open} onClick={onClick}>
    {when ? <span className="pl-day-when">{when}</span> : null}<span className="pl-day-what">{what}</span>
    {done ? <><span className="ws1-sr-only">, read</span><UiIcon name="check" size="sm" className="pl-day-ok" /></> : null}
    <UiIcon name={open ? 'up' : 'down'} size="sm" className="pl-chev" />
  </button>
);

/** One day of the list: tap it and its readings open in place. @param {{ run: PlanRun, day: number, when: string, label: string, done: boolean, now: Date }} props */
function DayRow({ run, day, when, label, done, now }) {
  const [open, setOpen] = useKept('day-' + day, false);
  const d = open ? dayOf(run, day) : null;
  return (
    <li className={'pl-day' + (open ? ' is-open' : '')}>
      <Line when={when} what={asRead(label)} done={done} open={open} onClick={() => setOpen(!open)} />
      {d ? <DayReadings readings={d.readings} now={now} onOpen={(r) => openReading(run.id, day, r.k)} onToggle={(r) => toggleCheck(run.id, r.k)} /> : null}
    </li>
  );
}

/** A week and a day of rows is a list; more of them stood between the reader and today, the oldest first. A month ahead is
 *  what a page draws at once. */
const LONG_PAST = 8, RECENT = 6, MONTH = 31;
const daysText = (/** @type {number} */ n) => (n === 1 ? 'Day 1' : 'Days 1-' + n.toLocaleString('en-US'));

/** @param {{ run: PlanRun, now: Date }} props */
export function PlanDays({ run, now }) {
  const days = React.useMemo(() => planDaysView(run, now), [run, now]);
  const [pastOpen, setPastOpen] = useKept('past', false), [pastAll, setPastAll] = useKept('past-all', false), [all, setAll] = useKept('all', false);
  const ahead = all ? days.ahead : days.ahead.slice(0, MONTH);
  const past = days.past ? days.past.rows : [], recent = pastAll || past.length <= LONG_PAST ? past : past.slice(-RECENT);
  const before = past.slice(0, past.length - recent.length).reduce((n, r) => ('gap' in r ? n : r.day + 1), 0);
  return (
    <div className="root-screen pl-page">
      {days.past ? (
        <div className="ui-group pl-days">
          <Line when={whole(daysText(days.past.days))} what={asRead(days.past.label)} done open={pastOpen} onClick={() => setPastOpen(!pastOpen)} />
          {pastOpen && before ? <Line what={whole(daysText(before))} onClick={() => setPastAll(true)} /> : null}
          {pastOpen ? <ul className="pl-day-list">{recent.map((r) => ('gap' in r
            ? <li key={'gap' + r.gap} className="pl-day pl-gap"><span className="pl-day-when">{r.gap}</span><span className="pl-day-what">No reading</span></li>
            : <DayRow key={r.day} run={run} now={now} {...r} />))}</ul> : null}
        </div>
      ) : null}
      {ahead.length ? (
        <div className="ui-group pl-days">
          <ul className="pl-day-list">{ahead.map((r) => <DayRow key={r.day} run={run} now={now} {...r} />)}</ul>
          {days.ahead.length > ahead.length ? <Line what={'All ' + planNow(run, now).total.toLocaleString('en-US') + ' days'} onClick={() => setAll(true)} /> : null}
        </div>
      ) : null}
    </div>
  );
}
