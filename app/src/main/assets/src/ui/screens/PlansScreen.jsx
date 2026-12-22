/* ═══════════════════════════════════════════════════════════════════════
   PlansScreen — Reading plans: one app screen, a few pages
   ═══════════════════════════════════════════════════════════════════════
   The pages are PlanStart (and choosing), PlanPage, PlanChange and the list
   below; utils/plan-nav.js holds where the reader is among them. Reading
   itself is not here: a reading opens in the reader, inside the plan's frame
   (ui/components/PlanMode.jsx).
   ═══════════════════════════════════════════════════════════════════════ */

import { BarTextAction } from '../components/RootNav.jsx';
import { UiButton, SectionLabel, ListGroup, ListRow } from '../components/UiParts.jsx';
import { PlanStart, PlanStartFoot, PlanChoose, PlanChooseFoot, newDraft, runOfDraft } from './PlanStart.jsx';
import { PlanPage } from './PlanPage.jsx';
import { PlanChange } from './PlanChange.jsx';
import { planNow } from '../../utils/plan-now.js';
import { changeContents } from '../../utils/plan-edit.js';
import { usePlans, useNow, saveRun } from '../../utils/plan-runs.js';
import { planStore } from '../../utils/plan-mode.js';
import { usePlanNav, planNavMounted, pushPlanView, popPlanView, resetPlanViews } from '../../utils/plan-nav.js';
import { picksOfRun, picksName, picksTracks, picksWhole } from '../../data/plan-builder.js';
import { runName } from '../../data/plan-catalog.js';

/** @typedef {import('../../data/plan-engine.js').PlanRun} PlanRun */

/** The plans followed, a way to start another, the earlier ones. @param {{ running: PlanRun[], earlier: PlanRun[], now: Date }} props */
function PlansList({ running, earlier, now }) {
  const row = (/** @type {PlanRun} */ r) => {
    const v = planNow(r, now), today = v.state === 'today' ? 'Day ' + v.of + ' of ' + v.total + ' · today ' + v.title : v.state === 'done' ? 'Day ' + v.of + ' of ' + v.total + ' · done today' : v.line;
    return <ListRow key={r.id} noLead chevron title={v.name} meta={today} onClick={() => pushPlanView({ v: 'plan', id: r.id })} />;
  };
  return (
    <div className="root-screen pl-page">
      {running.length ? <ListGroup className="pl-rows">{running.map(row)}</ListGroup> : null}
      <UiButton wide onClick={() => pushPlanView({ v: 'start' })}>{running.length || earlier.length ? 'Start another plan' : 'Start a plan'}</UiButton>
      {earlier.length ? <><SectionLabel>Earlier</SectionLabel><ListGroup className="pl-rows">{earlier.map(row)}</ListGroup></> : null}
    </div>
  );
}

/**
 * @param {{ onBack: () => void, backLabel?: string, isRead: (bid: string, cid: any) => boolean, audio?: boolean }} props
 *   audio: this device can keep recordings for the coming week
 */
export function PlansScreen({ onBack, backLabel = 'Library', isRead, audio = true }) {
  React.useState(() => { planNavMounted(); return 0; });   // before the first paint: an entry from outside starts at the bottom page
  const stack = usePlanNav(), now = useNow(), { running, earlier } = usePlans();
  const [draft, setDraft] = React.useState(newDraft);
  const [picks, setPicks] = React.useState(/** @type {import('../../data/plan-builder.js').Pick[] | null} */ (null));
  const store = planStore();
  let view = /** @type {any} */ (stack[stack.length - 1]);
  if (view.v === 'home') view = running.length === 1 ? { v: 'plan', id: running[0].id } : running.length ? { v: 'list' } : { v: 'start' };
  const run = /** @type {PlanRun | null} */ (view.id && store ? store.get(view.id) : null);
  if (view.id && !run) view = { v: 'list' };   // a plan removed meanwhile (another tab, a restore)
  const back = () => { setPicks(null); if (!popPlanView()) onBack(); };
  const started = (/** @type {string} */ id) => resetPlanViews([{ v: 'home' }, { v: 'plan', id }]);

  /** @type {any} */ let body = null, foot = null, title = '';
  /** @type {any[]} */ const actions = [];
  if (view.v === 'start') {
    const ready = draft.kind !== 'own' || draft.picks.length > 0;
    body = <PlanStart draft={draft} onDraft={setDraft} now={now} isRead={isRead} onChoose={() => { setPicks(draft.picks); pushPlanView({ v: 'choose' }); }} />;
    foot = <PlanStartFoot ready={ready} onStart={() => { const next = runOfDraft(draft, new Date(), isRead); if (!next) return; saveRun(next); setDraft(newDraft()); started(next.id); }} />;
    if (earlier.length || running.length) actions.push(<BarTextAction label="Your plans" onClick={() => pushPlanView({ v: 'list' })} />);
  } else if (view.v === 'choose') {
    title = 'Choose what to read';
    const now2 = picks || draft.picks;
    body = <PlanChoose picks={now2} onPicks={(f) => setPicks((p) => f(p || draft.picks))} />;
    foot = <PlanChooseFoot picks={now2} onUse={() => { setDraft({ ...draft, kind: 'own', picks: now2, pace: null }); setPicks(null); popPlanView(); }} />;
  } else if (view.v === 'contents' && run) {
    title = 'What you read';
    const was = picksOfRun(run), now2 = picks || was;
    body = <PlanChoose picks={now2} onPicks={(f) => setPicks((p) => f(p || was))} />;
    foot = <PlanChooseFoot picks={now2} onUse={() => {
      if (JSON.stringify(picksOfRun(/** @type {any} */ ({ tracks: picksTracks(now2) }))) !== JSON.stringify(was)) {
        // A plan the reader named, or a ready-made one, keeps its name; one named by its contents follows them.
        const name = runName(run) === picksName(was) ? picksName(now2) : runName(run);
        saveRun(changeContents(run, { name, tracks: picksTracks(now2), share: run.share, whole: picksWhole(now2) }, new Date()));
      }
      setPicks(null); popPlanView();
    }} />;
  } else if (view.v === 'change' && run) {
    title = 'Change plan';
    body = <PlanChange run={run} now={now} audio={audio} onContents={() => { setPicks(null); pushPlanView({ v: 'contents', id: run.id }); }} onDone={popPlanView} />;
  } else if (view.v === 'plan' && run) {
    if (run.status === 'running' || run.status === 'paused') actions.push(<BarTextAction label="Change plan" onClick={() => pushPlanView({ v: 'change', id: run.id })} />);
    body = <PlanPage run={run} now={now} onAll={() => pushPlanView({ v: 'list' })} onStarted={started} />;
  } else {
    title = 'Reading plans';
    body = <PlansList running={running} earlier={earlier} now={now} />;
  }
  return (
    <ScreenLayout key={view.v + ':' + (view.id || '') + ':' + stack.length} className="plans-screen"
      utility={{ title, onBack: back, backLabel: stack.length > 1 ? 'Back' : backLabel, actions }}>
      {body}{foot}
    </ScreenLayout>
  );
}
