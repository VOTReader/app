/* ═══════════════════════════════════════════════════════════════════════
   PlanPage — a reading plan's own page: today, and all there is to do
   ═══════════════════════════════════════════════════════════════════════
   Today's readings with the one button, every day behind one row
   (PlanDays.jsx), Pause, then what can be changed, each row saying what is
   set; at the foot Start again, Stop and Delete, for a plan being read too
   (Corbin 12-27: "it's hard for me to tell [...] how to pause one, how to
   start one, how to change one [...] it doesn't offer me a delete button").
   Everything it says comes from utils/plan-now.js; every state of a plan
   (today, done today, a day off, paused, stopped, finished, not started) is
   this same page with another card. No percent, no ring, no streak.
   ═══════════════════════════════════════════════════════════════════════ */

import { UiIcon } from '../components/UiIcon.jsx';
import { UiButton, ListGroup, ListRow, whole } from '../components/UiParts.jsx';
import { ActionSheet } from '../components/SelectField.jsx';
import { DayReadings, PlanHead, WhatCounts, asRead } from '../components/PlanParts.jsx';
import { planNow, planDaysView, finishedFacts, beginsAt } from '../../utils/plan-now.js';
import { saveRun, deleteRun, goOn, pausePlan, stopPlan, startOver } from '../../utils/plan-runs.js';
import { toggleCheck, openReading } from '../../utils/plan-mode.js';
import { countsAnywhere, startToday } from '../../data/plan-engine.js';
import { countChoice, runName } from '../../data/plan-catalog.js';
import { picksName, picksOfRun } from '../../data/plan-builder.js';
import { pushPlanView } from '../../utils/plan-nav.js';
import { planLink } from '../../utils/plan-link.js';
import { shareAndSay } from '../../utils/copy-share.js';
import { supported as canRemind } from '../../utils/plan-reminder.js';
import { canTell } from '../../utils/download-gate.js';

/** @typedef {import('../../data/plan-engine.js').PlanRun} PlanRun */

/** A button's words for a reading: its name while that keeps to one line. @param {string} verb @param {{ name: string } | null} r @param {boolean} [begun] the day is read in part */
const goText = (verb, r, begun = false) => (r && (verb + r.name).length <= 23 ? verb + ' ' + r.name : verb === 'Continue' ? 'Continue' : begun ? 'Keep reading' : 'Start reading');

/** Change what counts, from now on. @param {PlanRun} run @param {boolean} anywhere */
function setCounts(run, anywhere) {
  if (anywhere === countsAnywhere(run)) return;
  const now = new Date(), { countFrom: _was, ...rest } = run;
  saveRun({ ...rest, ...countChoice(anywhere, now), updated: now.getTime() });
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

/** @param {{ run: PlanRun, now: Date, onAll: (() => void) | null, onStarted: (id: string) => void, onDeleted: () => void }} props
 *   onAll: to the list, from a page whose Back leads elsewhere (Home's row) */
export function PlanPage({ run, now, onAll, onStarted, onDeleted }) {
  const v = planNow(run, now), days = React.useMemo(() => planDaysView(run, now), [run, now]);
  const [sheet, setSheet] = React.useState('');
  const open = (/** @type {string} */ k) => openReading(run.id, readDay, k);
  // The day the card's button reads: the one shown, or after a day done the next one.
  const readDay = v.state === 'done' ? (days.nextDay ?? v.day) : v.day;
  const waits = v.state === 'paused' || v.state === 'stopped';
  const list = v.state === 'today' || waits;
  const facts = v.state === 'finished' ? finishedFacts(run, now) : null, over = v.state === 'stopped' || !!facts;
  const link = planLink(run), from = beginsAt(run), to = (/** @type {any} */ view) => pushPlanView({ v: view, id: run.id });
  // A day done, a plan begun or gone on with: the card says something new and the control that did it is gone. The card has
  // the focus then, so "Day 1 is done" is the next thing a voice says.
  const card = React.useRef(/** @type {HTMLElement | null} */ (null)), pressed = React.useRef({ label: '', at: 0 });
  React.useLayoutEffect(() => {
    const was = pressed.current, at = document.activeElement;
    if (!was.label || was.label === v.label || Date.now() - was.at > 2000) return;
    if (card.current && (!at || at === document.body || card.current.contains(at))) card.current.focus({ preventScroll: true });
  }, [v.label]);
  const then = v.state === 'today' ? days.ahead[1] : null;
  return (
    <div className="root-screen pl-page">
      <PlanHead name={v.name} line={v.line} />
      <section className="ui-card pl-today" aria-label={v.label} ref={card} tabIndex={-1} onClickCapture={() => { pressed.current = { label: v.label, at: Date.now() }; }}>
        <p className="pl-today-head"><span className="ui-eyebrow">{v.label}</span>{v.right && list ? <span className="pl-today-right">{v.right}</span> : null}</p>
        {v.missed ? <p className="pl-missed">{v.missed.text}</p> : null}
        {facts ? <><p className="pl-big">{facts.amount}</p><p className="pl-today-facts"><span>{facts.dates}</span></p></> : null}
        {list ? <DayReadings key={v.day} readings={v.readings} now={now} onOpen={(r) => open(r.k)} onToggle={(r) => toggleCheck(run.id, r.k)} />
          : !facts && v.title ? <><p className="pl-today-facts is-when"><span>{v.when}</span><span>{v.right}</span></p><p className="pl-big">{whole(v.title)}</p></> : null}
        {list ? <button type="button" className="ui-btn is-primary is-go" onClick={() => { if (waits) saveRun(goOn(run, new Date())); if (v.next) open(v.next.k); }}>{goText(waits ? 'Continue' : 'Read', v.next, v.readings.some((r) => r.done))}<UiIcon name="go" /></button> : null}
        {(v.state === 'done' || v.state === 'rest') && v.next ? <UiButton wide onClick={() => open(/** @type {any} */ (v.next).k)}>{v.state === 'done' ? 'Keep reading' : 'Read it now'}</UiButton> : null}
        {v.state === 'soon' ? <UiButton kind="primary" wide onClick={() => saveRun(startToday(run, new Date()))}>Start today</UiButton> : null}
        {v.missed && v.missed.other ? <button type="button" className="ui-link pl-other" onClick={() => saveRun(/** @type {any} */ (v.missed).other.change(run, new Date()))}>{v.missed.other.text}</button> : null}
      </section>
      {facts || v.total < 2 ? null : <ListGroup className="pl-rows"><ListRow noLead title={'All ' + v.total.toLocaleString('en-US') + ' days'} meta={then ? asRead(then.when + ': ' + then.label) : null} onClick={() => to('days')} /></ListGroup>}
      {over ? null : (<>
        {waits ? null : <UiButton wide onClick={() => pausePlan(run)}>Pause this plan</UiButton>}
        <ListGroup label="Change this plan">
          <ListRow noLead title="How much a day" meta={v.pace} onClick={() => to('change')} />
          <ListRow noLead title="What you read" meta={from ? 'The Volumes of Truth, from ' + from : picksName(picksOfRun(run))} onClick={() => to('contents')} />
          <ListRow noLead title="What counts" meta={v.counts} onClick={() => setSheet('counts')} />
          {/* It waits for Wi-Fi (auto-download.js): only where the phone can tell, as the Downloads page has its own. */}
          {canTell() ? <ListRow noLead title="Download the next week’s audio" meta="On Wi-Fi only" switchOn={run.autoAudio !== false} onClick={() => saveRun({ ...run, autoAudio: run.autoAudio === false, updated: Date.now() })} /> : null}
          {run.remind && canRemind() ? <ListRow noLead title={'Daily reminder at ' + run.remind} meta="Once you turn it off, you can’t turn it on again" switchOn onClick={() => { const { remind: _off, ...rest } = run; saveRun({ ...rest, updated: Date.now() }); }} /> : null}
        </ListGroup>
      </>)}
      <div className="pl-ends">
        {Object.keys(run.ticks || {}).length ? <UiButton wide onClick={() => onStarted(startOver(run).id)}>Start again from day 1</UiButton> : null}
        {over ? null : <UiButton wide onClick={() => stopPlan(run)}>Stop this plan</UiButton>}
        <UiButton wide danger onClick={() => setSheet('delete')}>Delete this plan</UiButton>
      </div>
      {link ? <button type="button" className="ui-link pl-foot-link" onClick={() => shareAndSay(v.name + ' · Reading plan\n' + link)}>Share this plan</button> : null}
      {onAll ? <button type="button" className="ui-link pl-foot-link" onClick={onAll}>All reading plans</button> : null}
      <ActionSheet id="plan-counts" open={sheet === 'counts'} onClose={() => setSheet('')} title="What counts" confirm={{ only: true, stacked: true, label: 'Done', onConfirm: () => true }}>
        <WhatCounts anywhere={countsAnywhere(run)} said={v.counts} onChange={(anywhere) => setCounts(run, anywhere)} />
      </ActionSheet>
      <DeletePlan run={sheet === 'delete' ? run : null} onClose={() => setSheet('')} onDeleted={onDeleted} />
    </div>
  );
}
