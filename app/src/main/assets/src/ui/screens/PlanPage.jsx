/* ═══════════════════════════════════════════════════════════════════════
   PlanPage — a reading plan's page: its table of contents, today open
   ═══════════════════════════════════════════════════════════════════════
   The days read (one line, opens), today's readings with the one button,
   what counts, the days ahead. Everything it says comes from
   utils/plan-now.js; every state of a plan (today, done today, a day off,
   paused, stopped, finished, not started) is this same page with another
   card. No percent, no ring, no streak: the list is the progress.
   ═══════════════════════════════════════════════════════════════════════ */

import { UiIcon } from '../components/UiIcon.jsx';
import { UiButton, whole } from '../components/UiParts.jsx';
import { ActionSheet } from '../components/SelectField.jsx';
import { DayReadings, PlanHead, WhatCounts } from '../components/PlanParts.jsx';
import { planNow, planDaysView, dayOf, finishedFacts } from '../../utils/plan-now.js';
import { saveRun, deleteRun, goOn, startAgain } from '../../utils/plan-runs.js';
import { toggleCheck, openReading } from '../../utils/plan-mode.js';
import { countsAnywhere, startToday } from '../../data/plan-engine.js';
import { countChoice, runName } from '../../data/plan-catalog.js';
import { useKept } from '../../utils/plan-nav.js';
import { planLink } from '../../utils/plan-link.js';
import { shareAndSay } from '../../utils/copy-share.js';

/** @typedef {import('../../data/plan-engine.js').PlanRun} PlanRun */

/** A button's words for a reading: its name while that keeps to one line. @param {string} verb @param {{ name: string } | null} r @param {boolean} [begun] the day is read in part */
const goText = (verb, r, begun = false) => (r && (verb + r.name).length <= 23 ? verb + ' ' + r.name : verb === 'Continue' ? 'Continue' : begun ? 'Keep reading' : 'Start reading');

/** Change what counts, from now on. @param {PlanRun} run @param {boolean} anywhere */
export function setCounts(run, anywhere) {
  if (anywhere === countsAnywhere(run)) return;
  const now = new Date(), { countFrom: _was, ...rest } = run;
  saveRun({ ...rest, ...countChoice(anywhere, now), updated: now.getTime() });
}

/** What counts, as a sheet: the same two choices as on the start page. @param {{ run: PlanRun, open: boolean, onClose: () => void }} props */
export function CountsSheet({ run, open, onClose }) {
  return (
    <ActionSheet id="plan-counts" open={open} onClose={onClose} title="What counts" confirm={{ only: true, stacked: true, label: 'Done', onConfirm: () => true }}>
      <WhatCounts anywhere={countsAnywhere(run)} onChange={(v) => setCounts(run, v)} />
    </ActionSheet>
  );
}

/** Delete a plan: asked first, as for everything a reader made. @param {{ run: PlanRun | null, onClose: () => void, onDeleted?: () => void }} props */
export function DeletePlan({ run, onClose, onDeleted }) {
  return (
    <ActionSheet id="plan-delete" open={!!run} onClose={onClose} title="Delete this plan?"
      confirm={{ label: 'Delete', danger: true, onConfirm: () => { deleteRun(/** @type {PlanRun} */ (run)); if (onDeleted) onDeleted(); } }}>
      {run ? runName(run) + ' is removed from your plans. What you read in it stays read.' : null}
    </ActionSheet>
  );
}

/** One day of the list: tap it and its readings open in place. @param {{ run: PlanRun, day: number, when: string, label: string, done: boolean, now: Date }} props */
function DayRow({ run, day, when, label, done, now }) {
  const [open, setOpen] = useKept('day-' + day, false);
  const d = open ? dayOf(run, day) : null;
  return (
    <li className={'pl-day' + (open ? ' is-open' : '')}>
      <button type="button" className="pl-day-row" aria-expanded={open} onClick={() => setOpen(!open)}>
        <span className="pl-day-when">{when}</span><span className="pl-day-what">{whole(label)}</span>{done ? <><span className="ws1-sr-only">, read</span><UiIcon name="check" size="sm" className="pl-day-ok" /></> : null}
        <UiIcon name={open ? 'up' : 'down'} size="sm" className="pl-chev" />
      </button>
      {d ? <DayReadings readings={d.readings} now={now} onOpen={(r) => openReading(run.id, day, r.k)} onToggle={(r) => toggleCheck(run.id, r.k)} /> : null}
    </li>
  );
}

/** A week and a day of rows is a list; more of them stood between the reader and today, the oldest first. */
const LONG_PAST = 8, RECENT = 6;
const daysText = (/** @type {number} */ n) => (n === 1 ? 'Day 1' : 'Days 1-' + n.toLocaleString('en-US'));

/** @param {{ run: PlanRun, now: Date, onAll: () => void, onStarted: (id: string) => void, onDeleted: () => void }} props */
export function PlanPage({ run, now, onAll, onStarted, onDeleted }) {
  const v = planNow(run, now), days = React.useMemo(() => planDaysView(run, now), [run, now]);
  const [pastOpen, setPastOpen] = useKept('past', false), [pastAll, setPastAll] = useKept('past-all', false), [allOpen, setAllOpen] = useKept('all', false), [counts, setCountsOpen] = React.useState(false);
  const open = (/** @type {string} */ k) => openReading(run.id, readDay, k);
  // The day the card's button reads: the one shown, or after a day done the next one.
  const readDay = v.state === 'done' ? (days.nextDay ?? v.day) : v.day;
  const go = (/** @type {PlanRun} */ next) => { saveRun(next); if (v.next) openReading(run.id, v.day, v.next.k); };
  const waits = v.state === 'paused' || v.state === 'stopped';
  const list = v.state === 'today' || waits;
  const ahead = allOpen ? days.ahead : days.ahead.slice(0, 6);
  const past = days.past ? days.past.rows : [], recent = pastAll || past.length <= LONG_PAST ? past : past.slice(-RECENT);
  const before = past.slice(0, past.length - recent.length).reduce((n, r) => ('gap' in r ? n : r.day + 1), 0);
  const link = planLink(run);
  const facts = v.state === 'finished' ? finishedFacts(run, now) : null;
  // A day done, a plan begun or gone on with: the card says something new and the control that did it is gone. The card has
  // the focus then, so "Day 1 is done" is the next thing a voice says.
  const card = React.useRef(/** @type {HTMLElement | null} */ (null)), pressed = React.useRef({ label: '', at: 0 });
  React.useLayoutEffect(() => {
    const was = pressed.current, at = document.activeElement;
    if (!was.label || was.label === v.label || Date.now() - was.at > 2000) return;
    if (card.current && (!at || at === document.body || card.current.contains(at))) card.current.focus({ preventScroll: true });
  }, [v.label]);
  const again = () => { const next = startAgain(run, new Date()); saveRun(next); onStarted(next.id); };
  return (
    <div className="root-screen pl-page">
      <PlanHead name={v.name} line={v.line} />
      {days.past && !facts ? (
        <div className="ui-group pl-days">
          <button type="button" className="pl-day-row" aria-expanded={pastOpen} onClick={() => setPastOpen(!pastOpen)}>
            <span className="pl-day-when">{whole(daysText(days.past.days))}</span><span className="pl-day-what">{whole(days.past.label)}</span><span className="ws1-sr-only">, read</span>
            <UiIcon name="check" size="sm" className="pl-day-ok" /><UiIcon name={pastOpen ? 'up' : 'down'} size="sm" className="pl-chev" />
          </button>
          {pastOpen && before ? <button type="button" className="pl-day-row pl-all" onClick={() => setPastAll(true)}><span className="pl-day-what">{whole(daysText(before))}</span><UiIcon name="down" size="sm" className="pl-chev" /></button> : null}
          {pastOpen ? <ul className="pl-day-list">{recent.map((r) => ('gap' in r
            ? <li key={'gap' + r.gap} className="pl-day pl-gap"><span className="pl-day-when">{r.gap}</span><span className="pl-day-what">No reading</span></li>
            : <DayRow key={r.day} run={run} now={now} {...r} />))}</ul> : null}
        </div>
      ) : null}
      <section className="ui-card pl-today" aria-label={v.label} ref={card} tabIndex={-1} onClickCapture={() => { pressed.current = { label: v.label, at: Date.now() }; }}>
        <p className="pl-today-head"><span className="ui-eyebrow">{v.label}</span>{v.right && list ? <span className="pl-today-right">{v.right}</span> : null}</p>
        {v.missed ? <p className="pl-missed">{v.missed.text}</p> : null}
        {facts ? <><p className="pl-big">{facts.amount}</p><p className="pl-today-facts"><span>{facts.dates}</span></p></> : null}
        {list ? <DayReadings key={v.day} readings={v.readings} now={now} onOpen={(r) => open(r.k)} onToggle={(r) => toggleCheck(run.id, r.k)} />
          : !facts && v.title ? <><p className="pl-today-facts is-when"><span>{v.when}</span><span>{v.right}</span></p><p className="pl-big">{whole(v.title)}</p></> : null}
        {v.state === 'today' && v.next ? <button type="button" className="ui-btn is-primary is-go" onClick={() => open(/** @type {any} */ (v.next).k)}>{goText('Read', v.next, v.readings.some((r) => r.done))}<UiIcon name="go" /></button> : null}
        {waits ? <button type="button" className="ui-btn is-primary is-go" onClick={() => go(goOn(run, new Date()))}>{goText('Continue', v.next)}<UiIcon name="go" /></button> : null}
        {(v.state === 'done' || v.state === 'rest') && v.next ? <UiButton wide onClick={() => open(/** @type {any} */ (v.next).k)}>{v.state === 'done' ? 'Keep reading' : 'Read it now'}</UiButton> : null}
        {v.state === 'soon' ? <UiButton kind="primary" wide onClick={() => saveRun(startToday(run, new Date()))}>Start today</UiButton> : null}
        {v.missed && v.missed.other ? <button type="button" className="ui-link pl-other" onClick={() => saveRun(/** @type {any} */ (v.missed).other.change(run, new Date()))}>{v.missed.other.text}</button> : null}
        {v.state === 'stopped' || facts ? <button type="button" className="ui-link pl-other" onClick={again}>Start again from day 1</button> : null}
        {!facts && v.state !== 'stopped' ? <p className="pl-counts"><span>{v.counts}</span><button type="button" className="ui-link" aria-label="Change what counts" onClick={() => setCountsOpen(true)}>Change</button></p> : null}
      </section>
      {ahead.length ? (
        <div className="ui-group pl-days">
          <ul className="pl-day-list">{ahead.map((r) => <DayRow key={r.day} run={run} now={now} {...r} />)}</ul>
          {days.ahead.length > ahead.length ? <button type="button" className="pl-day-row pl-all" onClick={() => setAllOpen(true)}><span className="pl-day-what">{'All ' + v.total.toLocaleString('en-US') + ' days'}</span><UiIcon name="down" size="sm" className="pl-chev" /></button> : null}
        </div>
      ) : null}
      {link ? <button type="button" className="ui-link pl-foot-link" onClick={() => shareAndSay(v.name + ' · Reading plan\n' + link)}>Share this plan</button> : null}
      <button type="button" className="ui-link pl-foot-link" onClick={onAll}>All reading plans</button>
      {v.state === 'stopped' || facts ? <button type="button" className="ui-link pl-foot-link" onClick={() => { deleteRun(run); onDeleted(); }}>Delete this plan</button> : null}
      <CountsSheet run={run} open={counts} onClose={() => setCountsOpen(false)} />
    </div>
  );
}
