/* ═══════════════════════════════════════════════════════════════════════
   PlansScreen — Reading plans: one app screen, a few pages
   ═══════════════════════════════════════════════════════════════════════
   The pages are PlanStart (what to read; choosing; PlanBegin), PlanPage,
   PlanDays, PlanChange and the list below; utils/plan-nav.js holds where the
   reader is among them. Reading itself is not here: a reading opens in the
   reader, inside the plan's frame (ui/components/PlanMode.jsx).
   ═══════════════════════════════════════════════════════════════════════ */

import { UiIcon } from '../components/UiIcon.jsx';
import { UiButton, ListGroup, whole, nowrap } from '../components/UiParts.jsx';
import { asRead } from '../components/PlanParts.jsx';
import { PlanStart, PlanBegin, PlanChoose, PlanChooseFoot, newDraft, runOfDraft } from './PlanStart.jsx';
import { PlanPage, DeletePlan } from './PlanPage.jsx';
import { PlanChange } from './PlanChange.jsx';
import { PlanDays } from './PlanDays.jsx';
import { planNow, beginsAt } from '../../utils/plan-now.js';
import { changeContents } from '../../utils/plan-edit.js';
import { usePlans, useNow, saveRun, changeRun, pausePlan, continuePlan } from '../../utils/plan-runs.js';
import { planStore } from '../../utils/plan-mode.js';
import { useRouteSubpage } from '../../hooks/use-route-focus.js';
import { usePlanNav, planNavMounted, planPageOf, pushPlanView, popPlanView, resetPlanViews, planNavGone, keptHere, keepTop, keptDraft, keepDraft } from '../../utils/plan-nav.js';
import { announcePlaced } from '../../utils/scroll-place.js';
import { picksOfRun, picksName, picksTracks, picksWhole } from '../../data/plan-builder.js';
import { planKind, runName } from '../../data/plan-catalog.js';
import { totalDays } from '../../data/plan-engine.js';

/** @typedef {import('../../data/plan-engine.js').PlanRun} PlanRun */

/** What a running plan has for its reader: today's readings not read yet, else the next ones and their day, so one done for
 *  today does not look finished. @param {ReturnType<typeof planNow>} v */
const nextOf = (v) => (v.state === 'today' ? 'Today: ' + v.rest : ['done', 'rest', 'soon'].includes(v.state) ? v.when + ': ' + v.title : '');

/** A plan in the list: how far it is and what comes next. The card opens its page; its one button does what a reader of this
 *  heading wants to do. @param {{ run: PlanRun, now: Date, act: string, onAct: (run: PlanRun) => void }} props */
function PlanCard({ run, now, act, onAct }) {
  const v = planNow(run, now), cut = v.name.lastIndexOf(' ') + 1, from = beginsAt(run), next = nextOf(v);
  const said = v.state === 'today' ? v.place : v.state === 'done' ? v.place + ' · done for today' : v.state === 'rest' ? v.place + ' · no reading today' : v.line;
  return (
    <div className={'ui-row no-lead pl-card' + (v.state === 'paused' ? ' is-off' : '')} data-place={run.id}>
      <button type="button" className="ui-row-main" onClick={() => pushPlanView({ v: 'plan', id: run.id })}>
        <span className="ui-row-text"><span className="ui-row-title">{v.name.slice(0, cut)}<span className="ui-nowrap">{v.name.slice(cut)}<UiIcon name="chev" size="sm" /></span></span>
          <span className="ui-row-meta">{nowrap(whole(said), /(day [\d,]+ of [\d,]+)$/)}</span>
          {from ? <span className="ui-row-meta">From {from}</span> : null}
          {next ? <span className={v.state === 'today' ? 'pl-card-today' : 'ui-row-meta'}>{asRead(next)}</span> : null}</span>
      </button>
      <UiButton kind="text" small ariaLabel={act + ' ' + v.name} onClick={() => onAct(run)}>{act}</UiButton>
    </div>
  );
}

/** The plans, under the word for how they stand. @param {{ running: PlanRun[], earlier: PlanRun[], now: Date }} props */
function PlansList({ running, earlier, now }) {
  const [gone, setGone] = React.useState(/** @type {PlanRun | null} */ (null));
  const state = (/** @type {PlanRun} */ r) => planNow(r, now).state, waits = (/** @type {PlanRun} */ r) => (state(r) === 'today' ? 0 : 1);
  const group = (/** @type {string} */ label, /** @type {PlanRun[]} */ runs, /** @type {string} */ act, /** @type {(run: PlanRun) => void} */ onAct) => (runs.length
    ? <ListGroup label={label}>{runs.map((r) => <PlanCard key={r.id} run={r} now={now} act={act} onAct={onAct} />)}</ListGroup> : null);
  return (
    <div className="root-screen pl-page">
      {group('Reading now', running.filter((r) => state(r) !== 'paused').sort((a, b) => waits(a) - waits(b)), 'Pause', pausePlan)}
      {group('Paused', running.filter((r) => state(r) === 'paused'), 'Continue', continuePlan)}
      <UiButton wide onClick={() => pushPlanView({ v: 'start' })}>Start a new plan</UiButton>
      {group('Ended', earlier, 'Delete', setGone)}
      <DeletePlan run={gone} onClose={() => setGone(null)} />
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
  const shown = (/** @type {any} */ x) => planPageOf(x, running.concat(earlier));
  // What a page is by now: a plan removed meanwhile (another tab, a restore) is the list; one finished or stopped meanwhile (its last
  // reading heard to the end, another tab) has nothing left to change, and is its own page.
  const seen = (/** @type {any} */ x) => {
    const s = shown(x), r = s.id && store ? store.get(s.id) : null;
    return s.id && !r ? { v: 'list' } : r && (s.v === 'change' || s.v === 'contents') && !['running', 'paused'].includes(r.status) ? { v: 'plan', id: r.id } : s;
  };
  const view = /** @type {any} */ (seen(stack[stack.length - 1]));
  const run = /** @type {PlanRun | null} */ (view.id && store ? store.get(view.id) : null);
  // The pages right under it that are this same page (the start page with no plan yet, one that ended here) are one with it: Back passes them all.
  let same = 1;
  while (same < stack.length) { const u = seen(stack[stack.length - 1 - same]); if (u.v !== view.v || u.id !== view.id) break; same++; }
  const inner = same < stack.length;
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
  }, [at, stack.length]);   // eslint-disable-line react-hooks/exhaustive-deps -- a page's own mount; kept is that page's
  const started = (/** @type {string} */ id) => resetPlanViews([{ v: 'home' }, { v: 'plan', id }]);

  // The bar's name: a page's own, or the one of its heading, once that has scrolled away.
  /** @type {any} */ let body = null, foot = null, title = '', hero = '';
  if (view.v === 'start') {
    hero = 'A reading plan';
    body = <PlanStart draft={draft} now={now} onKind={(kind) => { if (kind !== draft.kind) setDraft({ ...draft, kind, pace: null }); pushPlanView({ v: 'begin' }); }} onChoose={() => { setPicks(draft.picks); pushPlanView({ v: 'choose' }); }} />;
  } else if (view.v === 'begin') {
    hero = (planKind(draft.kind) || {}).name || picksName(draft.picks);
    body = <PlanBegin draft={draft} onDraft={setDraft} now={now} isRead={isRead}
      onStart={() => { const next = runOfDraft(draft, new Date(), isRead); if (!next) return; saveRun(next); setDraft(newDraft()); started(next.id); if (typeof StorageHealth !== 'undefined') StorageHealth.checkFirstDataCreation(); }} />;
  } else if (view.v === 'choose') {
    title = 'What to read';
    const now2 = picks || draft.picks;
    body = <PlanChoose picks={now2} onPicks={(f) => setPicks((p) => f(p || draft.picks))} />;
    foot = <PlanChooseFoot picks={now2} onUse={() => { setDraft({ ...draft, kind: 'own', picks: now2, pace: null }); setPicks(null); pushPlanView({ v: 'begin' }); }} />;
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
    title = 'How much a day';
    body = <PlanChange run={run} now={now} />;
  } else if (view.v === 'days' && run) {
    title = 'All ' + totalDays(run).toLocaleString('en-US') + ' days';
    body = <PlanDays run={run} now={now} />;
  } else if (view.v === 'plan' && run) {
    hero = runName(run);
    body = <PlanPage run={run} now={now} onAll={inner ? null : () => pushPlanView({ v: 'list' })} onStarted={started} onDeleted={() => { if (!popPlanView()) resetPlanViews([{ v: 'home' }]); }} />;
  } else {
    title = 'Reading plans';
    body = <PlansList running={running} earlier={earlier} now={now} />;
  }
  return (
    <ScreenLayout key={at + ':' + stack.length} className="plans-screen"
      utility={{ title, heroTitle: hero, onBack: back, backLabel: inner ? 'Back' : backLabel }}>
      {body}{foot}
    </ScreenLayout>
  );
}
