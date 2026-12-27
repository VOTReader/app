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
import { PlanStart, PlanChoose, PlanChooseFoot, newDraft, runOfDraft } from './PlanStart.jsx';
import { PlanPage } from './PlanPage.jsx';
import { PlanChange } from './PlanChange.jsx';
import { planNow } from '../../utils/plan-now.js';
import { changeContents } from '../../utils/plan-edit.js';
import { usePlans, useNow, saveRun, changeRun } from '../../utils/plan-runs.js';
import { planStore } from '../../utils/plan-mode.js';
import { useRouteSubpage } from '../../hooks/use-route-focus.js';
import { usePlanNav, planNavMounted, planPageOf, pushPlanView, popPlanView, resetPlanViews, planNavGone, keptHere, keepTop, keptDraft, keepDraft, keepPlanNav } from '../../utils/plan-nav.js';
import { announcePlaced } from '../../utils/scroll-place.js';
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
 * @param {{ onBack: () => void, backLabel?: string, isRead: (bid: string, cid: any) => boolean, over?: boolean }} props
 */
export function PlansScreen({ onBack, backLabel = 'Yours', isRead, over = false }) {
  React.useState(() => { planNavMounted(); return 0; });   // before the first paint: at the pages this tab kept, or the bottom one
  React.useLayoutEffect(() => planNavGone, []);   // a layout effect: before use-page-turns.js looks whether the pages are still wanted
  const stack = usePlanNav(), now = useNow(), { running, earlier } = usePlans();
  const [draft, setDraft] = React.useState(() => ({ ...newDraft(), ...(keptDraft() || {}).draft }));
  const [picks, setPicks] = React.useState(/** @type {() => import('../../data/plan-builder.js').Pick[] | null} */ (() => (keptDraft() || {}).picks || null));
  const [asked] = React.useState({ draft, picks });
  React.useEffect(() => { if (draft !== asked.draft || picks !== asked.picks) keepDraft({ draft, picks }); }, [draft, picks, asked]);
  const store = planStore();
  // The bottom page is the one plan followed, and still is when its last reading was checked off on it: it says that it is finished.
  const [only, setOnly] = React.useState(''), one = running.length === 1 ? running[0].id : running.length ? '' : only;
  if (one !== only) setOnly(one);
  const read = !running.length && only && store ? store.get(only) : null;
  // Named in the tab's pages, so that it is there again after another tab, as its card in the overview shows it.
  React.useEffect(() => { if (read && read.status === 'finished') keepPlanNav(read.id); }, [read]);
  const shown = (/** @type {any} */ x) => planPageOf(x, read && read.status === 'finished' ? [read] : running);
  // What a page is by now: a plan removed meanwhile (another tab, a restore) is the list; one finished or stopped meanwhile (its last
  // reading heard to the end, another tab) has nothing left to change, and is its own page.
  const seen = (/** @type {any} */ x) => {
    const s = shown(x), r = s.id && store ? store.get(s.id) : null;
    return s.id && !r ? { v: 'list' } : r && (s.v === 'change' || s.v === 'contents') && !['running', 'paused'].includes(r.status) ? { v: 'plan', id: r.id } : s;
  };
  const view = /** @type {any} */ (seen(stack[stack.length - 1]));
  const run = /** @type {PlanRun | null} */ (view.id && store ? store.get(view.id) : null);
  // The pages right under it that are this same page (Home's row, a plan just started, one that ended here) are one with it: Back passes them all.
  let same = 1;
  while (same < stack.length) { const u = seen(stack[stack.length - 1 - same]); if (u.v !== view.v || u.id !== view.id) break; same++; }
  const inner = same < stack.length, depth = stack.length - same;
  const back = () => { setPicks(null); if (!inner || !popPlanView(same)) onBack(); };
  // The phone's Back goes back one page here, as the bar's does (hooks/use-android-back.js).
  // A link's plan over the pages he was on (`over`): Back is those pages, and the screen stays.
  React.useEffect(() => {
    if (!inner && !over) return undefined;
    const fn = () => { setPicks(null); if (inner) return popPlanView(same); onBack(); return true; };
    window.__screenBack = fn;
    return () => { if (window.__screenBack === fn) window.__screenBack = null; };
  }, [inner, same, over, onBack]);
  const at = view.v + ':' + (view.id || ''), kept = keptHere(at);
  useRouteSubpage(at);   // each page is a page to the reader's focus: its heading as it opens (a plan just started), its row again on Back
  // Each page's own place (utils/plan-nav.js), set before the first paint: the app's one place for the screen is not for these.
  // Set again a frame later, when the foot has its room for the bar. From then on a scroll is his.
  React.useLayoutEffect(() => {
    const el = /** @type {any} */ (typeof __scrollEl === 'undefined' ? null : __scrollEl);
    if (!el) return undefined;
    const put = () => { el.scrollTop = kept.top; announcePlaced(el); }, keep = () => keepTop(kept, el.scrollTop);
    el.votPlaced = true; put();
    let raf = requestAnimationFrame(() => {
      put();
      raf = requestAnimationFrame(() => el.addEventListener('scroll', keep, { passive: true }));
    });
    return () => { cancelAnimationFrame(raf); el.removeEventListener('scroll', keep); };
  }, [at, depth]);   // eslint-disable-line react-hooks/exhaustive-deps -- a page's own mount; kept is that page's
  const started = (/** @type {string} */ id) => resetPlanViews([{ v: 'home' }, { v: 'plan', id }]);

  /** @type {any} */ let body = null, foot = null, title = '';
  /** @type {any[]} */ const actions = [];
  if (view.v === 'start') {
    body = <PlanStart draft={draft} onDraft={setDraft} now={now} isRead={isRead} onChoose={() => { setPicks(draft.picks); pushPlanView({ v: 'choose' }); }}
      onStart={() => { const next = runOfDraft(draft, new Date(), isRead); if (!next) return; saveRun(next); setDraft(newDraft()); started(next.id); if (typeof StorageHealth !== 'undefined') StorageHealth.checkFirstDataCreation(); }} />;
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
        changeRun(run, (as, at) => changeContents(as, { name, tracks: picksTracks(now2), share: run.share, whole: picksWhole(now2) }, at));
      }
      setPicks(null); popPlanView();
    }} />;
  } else if (view.v === 'change' && run) {
    title = 'Change plan';
    body = <PlanChange run={run} now={now} onContents={() => { setPicks(null); pushPlanView({ v: 'contents', id: run.id }); }} onDone={() => popPlanView()} onStopped={() => started(run.id)} />;
  } else if (view.v === 'plan' && run) {
    if (run.status === 'running' || run.status === 'paused') actions.push(<BarTextAction label="Change plan" onClick={() => pushPlanView({ v: 'change', id: run.id })} />);
    body = <PlanPage run={run} now={now} onAll={() => pushPlanView({ v: 'list' })} onStarted={started} onDeleted={() => { if (running.length + earlier.length > 1) popPlanView(); else resetPlanViews([{ v: 'home' }]); }} />;
  } else {
    title = 'Reading plans';
    body = <PlansList running={running} earlier={earlier} now={now} />;
  }
  return (
    <ScreenLayout key={at + ':' + depth} className="plans-screen"
      utility={{ title, onBack: back, backLabel: inner ? 'Back' : backLabel, actions }}>
      {body}{foot}
    </ScreenLayout>
  );
}
