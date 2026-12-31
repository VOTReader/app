/* ═══════════════════════════════════════════════════════════════════════
   PlanPage — a reading plan's own page (Corbin's layout of 12-28)
   ═══════════════════════════════════════════════════════════════════════
   How far it is and when it ends, what it is behind and Catch up, Pause and
   Change, today's readings with Read ahead and Skip today, the days ahead,
   and how far each part is. Every action stands in one place: here, or under
   the dots (PlanMenu), never both.
   What it says comes from utils/plan-now.js and utils/plan-dates.js; every
   state of a plan is this same page with other rows.
   ═══════════════════════════════════════════════════════════════════════ */

import { UiButton, SectionLabel } from '../components/UiParts.jsx';
import { ActionSheet } from '../components/SelectField.jsx';
import { DayReadings, Meter, asRead } from '../components/PlanParts.jsx';
import { DateSheet } from './PlanDays.jsx';
import { planNow, finishedFacts, fullDate, weekDate, dayDate, count, unitOf, readingsLabel, readingOf, told, lateOf } from '../../utils/plan-now.js';
import { planDates } from '../../utils/plan-dates.js';
import { act, deleteRun, pausePlan, startPlan, startOver } from '../../utils/plan-runs.js';
import { readAhead, skipDate, catchUp, dayToday } from '../../utils/plan-acts.js';
import { partName } from '../../utils/plan-set.js';
import { toggleCheck, openReading } from '../../utils/plan-mode.js';
import { runStatus, dayItems, todayKey } from '../../data/plan-engine.js';
import { runName } from '../../data/plan-catalog.js';
import { pushPlanView } from '../../utils/plan-nav.js';
import { planLink } from '../../utils/plan-link.js';
import { shareAndSay } from '../../utils/copy-share.js';

/** @typedef {import('../../data/plan-engine.js').PlanRun} PlanRun */

const LATE = { more: ['A little more each day', 'spread'], later: ['Finish later', 'cal'], today: ['Read it all today', 'to-top'], skip: ['Skip what I missed', 'next'] };
export const lateSaid = (/** @type {number} */ days) => count(days, 'day') + ' behind';

/** The ways to catch up, each with where it leads. @param {{ run: PlanRun, now: Date, open: boolean, onClose: () => void }} props */
function LateSheet({ run, now, open, onClose }) {
  const c = React.useMemo(() => (open ? catchUp(run, now) : null), [run, now, open]);
  if (!c) return <ActionSheet id="plan-late" open={false} onClose={onClose} title="" />;
  const unit = unitOf(run.tracks.filter((t) => !t.gone).flatMap((t) => t.items));
  return (
    <ActionSheet id="plan-late" open onClose={onClose} title={lateSaid(c.days)} sub={count(c.missed, unit) + ' missed'}
      actions={c.ways.map((w) => ({ id: w.id, label: LATE[w.id][0], icon: LATE[w.id][1], sub: w.id === 'today' ? count(w.today, unit) : 'Ends ' + fullDate(w.ends), onSelect: () => act(run, () => w.run, 'Caught up') }))} />
  );
}

/** What stands under a plan's dots. @param {{ run: PlanRun | null, onClose: () => void, onChange?: (run: PlanRun) => void, onAll?: (() => void) | null, onGone?: () => void, onOver?: (id: string) => void }} props
 *   onChange: from the list, whose cards have no Change; onAll: from a page whose Back leads elsewhere (Home's row); onOver: the page of the plan begun again */
export function PlanMenu({ run, onClose, onChange, onAll, onGone, onOver }) {
  const link = run ? planLink(run) : '', over = !!run && run.status === 'finished';
  return (
    <ActionSheet id="plan-more" open={!!run} onClose={onClose} title={run ? runName(run) : ''} actions={!run ? [] : /** @type {any[]} */ ([
      onChange && !over ? { id: 'change', icon: 'pen', label: 'Change', onSelect: () => onChange(run) } : null,
      over ? null : { id: 'over', icon: 'reset', label: 'Start over', onSelect: () => { const next = startOver(run); if (onOver) onOver(next.id); } },
      link ? { id: 'share', icon: 'share', label: 'Share', onSelect: () => shareAndSay(runName(run) + ' · Reading plan\n' + link) } : null,
      onAll ? { id: 'all', icon: 'list', label: 'All plans', onSelect: onAll } : null,
      { id: 'delete', icon: 'trash', label: 'Delete', danger: true, onSelect: () => { deleteRun(run); if (onGone) onGone(); } },
    ].filter(Boolean))} />
  );
}

/** Pause, or Start: a plan's one switch. A finished one starts over. @param {{ run: PlanRun, onOver?: (id: string) => void, small?: boolean }} props */
export function PlanSwitch({ run, onOver, small = false }) {
  const name = runName(run), over = run.status === 'finished', on = run.status === 'running' && !run.paused, said = over ? 'Start over' : on ? 'Pause' : 'Start';
  // Start is another button than the Pause it takes the place of, for a finger that taps twice (utils/tap-guard.js); a keyboard stays on it.
  const box = React.useRef(/** @type {HTMLSpanElement | null} */ (null)), held = React.useRef(false);
  React.useLayoutEffect(() => { const b = box.current && box.current.querySelector('button'); if (held.current && b && document.activeElement === document.body) b.focus(); held.current = false; }, [said]);
  const press = () => { held.current = !!box.current && box.current.contains(document.activeElement); if (over) { const next = startOver(run); if (onOver) onOver(next.id); } else if (on) pausePlan(run); else startPlan(run); };
  return <span ref={box} className="pl-switch"><UiButton key={said} small={small} icon={over ? 'reset' : on ? 'pause' : 'play'} ariaLabel={small ? said + ' ' + name : undefined} onClick={press}>{said}</UiButton></span>;
}

/** How much of each part is read. @param {PlanRun} run */
const partsOfRun = (run) => run.tracks.filter((t) => !t.gone && t.items.length).map((t) => ({ name: t.name || partName(t.items), percent: Math.floor(100 * t.items.filter((it) => it.k in (run.ticks || {})).length / t.items.length) }));

/** @param {{ run: PlanRun, now: Date, onChange: () => void, onBreak: (from: string) => void, onOver: (id: string) => void }} props onOver: a plan begun again is another one */
export function PlanPage({ run, now, onChange, onBreak, onOver }) {
  const v = planNow(run, now), as = told(run, now), st = runStatus(run, now), today = todayKey(now), late = lateOf(run, now), over = v.state === 'finished', waits = v.state === 'paused' || v.state === 'stopped';
  const [sheet, setSheet] = React.useState(''), dates = React.useMemo(() => planDates(run, now), [run, now]);
  // Today's own readings, those of a day done too; of a plan that waits or starts later, its next ones.
  const day = v.state === 'rest' || over ? null : dayToday(as, now) ?? st.day, rows = day == null ? [] : dayItems(run, day).map((it) => readingOf(run, it)), read = rows.filter((r) => r.done).length;
  const ahead = React.useMemo(() => (waits || over ? [] : dates.next(v.state === 'soon' ? 6 : 5).filter((d) => d.day == null || d.day !== day)), [dates, waits, over, day, v.state]);
  const parts = React.useMemo(() => partsOfRun(run), [run]), facts = over ? finishedFacts(run, now) : null;
  const more = () => act(run, readAhead) || (st.day < st.total && openReading(run.id, st.day, (dayItems(run, st.day).find((it) => !(it.k in run.ticks)) || dayItems(run, st.day)[0]).k));
  return (
    <div className="root-screen pl-page">
      <div className="pl-top">
        <p><b>{st.percent}%</b><span>{over ? 'Finished ' + fullDate(run.finished || '') : waits ? 'Inactive' : 'Ends ' + fullDate(dates.end || st.projected)}</span></p>
        <Meter percent={st.percent} />
      </div>
      {late ? <div className="pl-late"><b>{lateSaid(late)}</b><UiButton kind="primary" onClick={() => setSheet('late')}>Catch up</UiButton></div> : null}
      <div className="pl-two"><PlanSwitch run={run} onOver={onOver} />{over ? null : <UiButton icon="pen" onClick={onChange}>Change</UiButton>}</div>
      {facts ? <><SectionLabel>Read</SectionLabel><div className="ui-group is-whole pl-ahead"><p className="pl-ahead-row">{facts.amount}</p><p className="pl-ahead-row">{facts.dates}</p></div></> : (<>
        <SectionLabel aside={rows.length && !waits ? read + ' of ' + rows.length : null}>{waits ? 'Next' : v.state === 'soon' ? dayDate(run.start) : 'Today'}</SectionLabel>
        {rows.length ? <div className="ui-group is-whole pl-day" data-place="day"><DayReadings key={run.id + day + rows.length} readings={rows} now={now} onOpen={(r) => openReading(run.id, /** @type {number} */ (day), r.k)} onToggle={(r) => toggleCheck(run.id, r.k)} /></div>
          : <p className="pl-none">{(run.dates || {})[today] === 0 ? 'Skipped' : 'Nothing today'}</p>}
        {waits ? null : <div className="pl-two">{dates.end > today || v.state === 'rest' ? <UiButton onClick={more}>{v.state === 'soon' ? 'Start today' : 'Read ahead'}</UiButton> : null}{v.state === 'today' ? <UiButton onClick={() => act(run, (r, at) => skipDate(r, today, at), 'Skipped')}>Skip today</UiButton> : null}</div>}
      </>)}
      {ahead.length ? <SectionLabel aside="All days" onAside={() => pushPlanView({ v: 'days', id: run.id })}>Ahead</SectionLabel> : null}
      {ahead.length ? <ul className="ui-group is-whole pl-ahead">{ahead.slice(0, 5).map((d) => (
        <li key={d.key} data-place={d.key}><button type="button" className="pl-ahead-row" onClick={() => setSheet(d.key)}>
          <span className="pl-ahead-what">{d.items.length ? asRead(readingsLabel(d.items)) : d.why === 'break' ? 'Break' : 'Skipped'}</span><span className="pl-ahead-when">{weekDate(d.key, now)}</span>
        </button></li>
      ))}</ul> : <button type="button" className="ui-link pl-all" onClick={() => pushPlanView({ v: 'days', id: run.id })}>All days</button>}
      {parts.length > 1 ? <><SectionLabel>Parts</SectionLabel><ul className="ui-group is-whole pl-steps">{parts.map((p, i) => <li key={p.name + i} data-place={'part ' + i} className="pl-step-row"><span className="pl-step-name">{p.name}<Meter percent={p.percent} /></span><span className="pl-ahead-when">{p.percent}%</span></li>)}</ul></> : null}
      <LateSheet run={run} now={now} open={sheet === 'late'} onClose={() => setSheet('')} />
      <DateSheet run={run} now={now} date={/^\d/.test(sheet) ? sheet : ''} onClose={() => setSheet('')} onBreak={onBreak} />
    </div>
  );
}
