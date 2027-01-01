/* ═══════════════════════════════════════════════════════════════════════
   PlansScreen — Reading plans: one app screen, a few pages
   ═══════════════════════════════════════════════════════════════════════
   Corbin's layout of 12-28 ("Active, inactive, change, delete, start,
   pause, new"). The first page is the list below; a plan is PlanPage, its
   calendar PlanDays, its settings and a new plan's PlanChange, and what
   there is to read PlanPick. utils/plan-nav.js holds where the reader is
   among them, and the settings he has not saved yet. Reading itself is not
   here: a reading opens in the reader, inside the plan's frame
   (ui/components/PlanMode.jsx).
   ═══════════════════════════════════════════════════════════════════════ */

import { EmptyState, UiButton, SectionLabel } from '../components/UiParts.jsx';
import { ActionSheet } from '../components/SelectField.jsx';
import { BarMenu } from '../components/RootNav.jsx';
import { UiIcon } from '../components/UiIcon.jsx';
import { Meter, asRead } from '../components/PlanParts.jsx';
import { PlanPick, PlanPickFoot } from './PlanPick.jsx';
import { PlanPage, PlanMenu, PlanSwitch, lateSaid } from './PlanPage.jsx';
import { PlanChange, PlanWhat, PlanPlace, PlanPace, PlanWeek, PlanBreaks, EndsFoot, DoneButton } from './PlanChange.jsx';
import { PlanDays } from './PlanDays.jsx';
import { planNow, fullDate, lateOf } from '../../utils/plan-now.js';
import { usePlans, useNow, addPlan, saveSet } from '../../utils/plan-runs.js';
import { newSet, settingsOf, withSet, planOfSet, partItems, paceSaid } from '../../utils/plan-set.js';
import { planStore } from '../../utils/plan-mode.js';
import { useRouteSubpage } from '../../hooks/use-route-focus.js';
import { useInnerBack } from '../../hooks/use-inner-back.js';
import { usePlanNav, planNavMounted, planPageOf, pushPlanView, popPlanView, goPlanViews, resetPlanViews, planNavGone, keptHere, keepTop, keptDraft, keepDraft, takeLeft } from '../../utils/plan-nav.js';
import { announcePlaced, captureAnchor, placeTarget } from '../../utils/scroll-place.js';
import { partsOf, nameOf, shelves, workOf, workKey } from '../../data/plan-shelves.js';
import { picksOfRun } from '../../data/plan-builder.js';
import { runName } from '../../data/plan-catalog.js';
import { runStatus, dateOf, dayNum } from '../../data/plan-engine.js';
import { showToast } from '../../utils/toast.js';

/** How far down a page opens: at its top, or with the reading chosen on it in the middle (Where you are, forty letters in). @param {Element} el */
function opensAt(el) {
  const chosen = el.querySelector('[aria-current="true"]'), box = chosen && chosen.getBoundingClientRect(), y = box ? box.top - el.getBoundingClientRect().top + el.scrollTop : 0;
  return box && y > el.clientHeight * 0.6 ? Math.round(y - (el.clientHeight - box.height) / 2) : 0;
}

/** @typedef {import('../../data/plan-engine.js').PlanRun} PlanRun */
/** @typedef {import('../../utils/plan-set.js').PlanSet} PlanSet */
/** Settings not saved yet. @typedef {{ id: string, set: PlanSet, was: string, of: string, picks: import('../../data/plan-builder.js').Pick[] }} Draft
 *   id: the plan's, or 'new'; was: the set as it began; of: the parts it began with, by which another window's change is seen */

/** A plan in the list: how far it is and what it has for today, or what it is behind. @param {{ run: PlanRun, now: Date, onMore: () => void }} props */
function PlanCard({ run, now, onMore }) {
  const v = planNow(run, now), percent = runStatus(run, now).percent, late = lateOf(run, now), off = v.state === 'paused' || v.state === 'stopped';
  const said = late ? lateSaid(late) : v.state === 'today' ? v.rest : v.state === 'done' ? 'Done today' : v.state === 'rest' ? 'Nothing today' : v.state === 'soon' ? 'Starts ' + fullDate(run.start)
    : v.state === 'finished' ? 'Finished ' + fullDate(run.finished || '') : percent ? percent + '% read' : paceSaid(settingsOf(run, now), run);
  return (
    <article className={'ui-card pl-card' + (off ? ' is-off' : '')} data-place={run.id}>
      <button type="button" className="pl-card-open" onClick={() => pushPlanView({ v: 'plan', id: run.id })}>
        <span className="pl-card-name">{v.name}</span><span className="pl-card-sub">{asRead(said)}</span>{!off || percent ? <Meter percent={percent} /> : null}
      </button>
      <PlanSwitch run={run} small />
      <button type="button" className="ui-row-menu" aria-label={'More for ' + v.name} aria-haspopup="dialog" onClick={onMore}><UiIcon name="more" /></button>
    </article>
  );
}

/** The plans: the ones being read, the ones that wait, and the ones read to their end. With none, New is in the middle, as on every empty page.
 * @param {{ running: PlanRun[], earlier: PlanRun[], now: Date, onMore: (run: PlanRun) => void, onNew: () => void }} props */
function PlansList({ running, earlier, now, onMore, onNew }) {
  if (!running.length && !earlier.length) return <EmptyState icon="plan-day" title="No plans yet" action={{ label: 'New plan', icon: 'plus', onClick: onNew }} />;
  const state = (/** @type {PlanRun} */ r) => planNow(r, now).state, waits = (/** @type {PlanRun} */ r) => (state(r) === 'today' ? 0 : 1);
  const group = (/** @type {string} */ label, /** @type {PlanRun[]} */ runs) => (<>
    <SectionLabel aside={runs.length}>{label}</SectionLabel>
    {runs.length ? <div className="pl-cards">{runs.map((r) => <PlanCard key={r.id} run={r} now={now} onMore={() => onMore(r)} />)}</div> : <p className="pl-none">None</p>}
  </>);
  const over = earlier.filter((r) => r.status === 'finished');
  return (
    <div className="root-screen pl-page">
      {group('Active', running.filter((r) => state(r) !== 'paused').sort((a, b) => waits(a) - waits(b)))}
      {group('Inactive', [...running.filter((r) => state(r) === 'paused'), ...earlier.filter((r) => r.status !== 'finished')])}
      {over.length ? group('Finished', over) : null}
    </div>
  );
}

const TITLES = { change: 'Change plan', what: 'What to read', place: 'Where you are', pace: 'Pace', week: 'Week', breaks: 'Breaks', add: 'Add' }, SETTINGS = new Set(Object.keys(TITLES));
/** The parts of a plan, by which a draft of its settings knows them again. @param {PlanRun | null} run */
const partsKey = (run) => (run ? run.tracks.map((t) => (t.gone ? '-' : '') + (t.items[0] || { k: '' }).k + ':' + (t.name || '')).join('|') : '');
/** Settings to change: a plan's as they are, or a new one's. @param {PlanRun | null} run @param {Date} now @returns {Draft} */
const draftOf = (run, now) => { const set = run ? settingsOf(run, now) : newSet(); return { id: run ? run.id : 'new', set, was: JSON.stringify(set), of: partsKey(run), picks: [] }; };
/** One a tab kept, which may be another build's, or null. @param {any} d @returns {Draft | null} */
const sound = (d) => (d && d.set && Array.isArray(d.set.parts) && Array.isArray(d.picks) ? { was: '', of: '', ...d } : null);

/**
 * @param {{ onBack: () => void, backLabel?: string, isRead: (bid: string, cid: any) => boolean, over?: boolean }} props
 */
export function PlansScreen({ onBack, backLabel = 'Yours', isRead, over = false }) {
  React.useState(() => { planNavMounted(); return 0; });   // before the first paint: at the pages this tab kept, or the bottom one
  React.useLayoutEffect(() => planNavGone, []);   // a layout effect: before use-page-turns.js looks whether the pages are still wanted
  const stack = usePlanNav(), now = useNow(), { running, earlier } = usePlans(), store = planStore();
  const [kept, setKept] = React.useState(/** @type {() => Draft | null} */ (() => sound(keptDraft())));
  const [menu, setMenu] = React.useState(/** @type {PlanRun | null} */ (null)), [asks, setAsks] = React.useState(false);
  // What a page is by now: a plan removed meanwhile (another tab, a restore) is the list; one finished meanwhile (its last reading heard to the
  // end, another tab) has nothing left to change, and is its own page.
  const seen = (/** @type {any} */ x) => {
    const s = planPageOf(x), r = s.id && s.id !== 'new' && store ? store.get(s.id) : null;
    return s.id && s.id !== 'new' && !r ? { v: 'list' } : r && SETTINGS.has(s.v) && r.status === 'finished' ? { v: 'plan', id: r.id } : s;
  };
  const view = /** @type {any} */ (seen(stack[stack.length - 1])), run = /** @type {PlanRun | null} */ (view.id && view.id !== 'new' && store ? store.get(view.id) : null);

  // The settings on these pages: the ones he is at, or as they are. A change made elsewhere since to what the plan reads begins them again.
  const setting = SETTINGS.has(view.v), fresh = React.useMemo(() => (setting ? draftOf(run, now) : null), [setting, view.id, partsKey(run)]);   // eslint-disable-line react-hooks/exhaustive-deps -- as the pages were opened
  const draft = setting ? (kept && kept.id === view.id && kept.of === partsKey(run) ? kept : /** @type {Draft} */ (fresh)) : null;
  const put = (/** @type {(d: Draft) => Draft} */ change) => setKept((k) => change(k && draft && k.id === draft.id && k.of === draft.of ? k : /** @type {Draft} */ (draft)));
  const edit = (/** @type {(set: PlanSet) => PlanSet} */ change) => put((d) => ({ ...d, set: change(d.set) }));
  const [first] = React.useState({ kept });
  React.useEffect(() => { if (kept !== first.kept) keepDraft(kept); }, [kept, first]);
  const set = draft && draft.set, as = React.useMemo(() => (!set || !set.parts.length ? null : run ? withSet(run, set, now) : planOfSet(set, now)), [set, run, now]);
  const changed = !!draft && JSON.stringify(set) !== (draft.was || JSON.stringify(run ? settingsOf(run, now) : set));   // of a new plan: anything chosen or set

  // The pages right under it that are this same page (one that ended here) are one with it: Back passes them all.
  let same = 1;
  while (same < stack.length) { const u = seen(stack[stack.length - 1 - same]); if (JSON.stringify(u) !== JSON.stringify(view)) break; same++; }
  const inner = same < stack.length;
  const drop = () => { setKept(null); keepDraft(null); };   // at once: the screen may go with it, and the tab would have it again
  const leave = () => { if (view.v === 'change') drop(); if (!inner || !popPlanView(same)) onBack(); };
  const back = () => { if (view.v === 'change' && changed) setAsks(true); else leave(); };
  // The phone's Back goes back one page here, as the bar's does (hooks/use-android-back.js).
  // A link's plan over the pages he was on (`over`): Back is those pages, and the screen stays.
  useInnerBack(inner || over || (view.v === 'change' && changed) ? back : null, stack.length - same);
  const at = view.v + ':' + (view.id || '') + (view.shelf || view.work ? ':' + (view.shelf || view.work) : ''), place = keptHere(at);
  useRouteSubpage(at);   // each page is a page to the reader's focus: its heading as it opens, its row again on Back
  // Each page's own place (utils/plan-nav.js), set before the first paint: the app's one place for the screen is not for these.
  // Set again a frame later, when the foot has its room for the bar. From then on a scroll is his.
  React.useLayoutEffect(() => {
    const el = /** @type {any} */ (typeof __scrollEl === 'undefined' ? null : __scrollEl);
    if (!el) return undefined;
    const put2 = () => { el.scrollTop = place.by || place.top ? placeTarget(el, { ...place.by, y: place.top }).y : opensAt(el); announcePlaced(el); }, keep = () => keepTop(place, el.scrollTop, captureAnchor(el));
    el.votPlaced = true; put2();
    let raf = requestAnimationFrame(() => {
      put2();
      raf = requestAnimationFrame(() => el.addEventListener('scroll', keep, { passive: true }));
    });
    return () => { cancelAnimationFrame(raf); el.removeEventListener('scroll', keep); };
  }, [at, stack.length]);   // eslint-disable-line react-hooks/exhaustive-deps -- a page's own mount; place is that page's

  // Change: with what he had changed when he left by a bottom tab, if the plan is still as it was then.
  const change = (/** @type {PlanRun} */ r, /** @type {string} */ from = '') => {
    const his = sound(takeLeft(r.id)), is = draftOf(r, now);
    setKept(his && his.was === is.was && his.of === is.of ? his : is);
    pushPlanView({ v: 'change', id: r.id });
    if (from) { pushPlanView({ v: 'breaks', id: r.id }); keptHere('breaks:' + r.id).open.new = [from, dateOf(/** @type {number} */ (dayNum(from)) + 6)]; }
  };
  const save = () => { if (run && set) saveSet(run, set); leave(); };
  const start = (/** @type {boolean} */ later) => {
    if (!set || !addPlan(set, later)) return;
    drop();
    resetPlanViews([{ v: 'home' }]);
    showToast({ id: 'vot-toast-plan', className: 'vot-toast', text: later ? 'Kept' : 'Started' });
    if (typeof StorageHealth !== 'undefined') StorageHealth.checkFirstDataCreation();
  };
  // New: the plan he was putting together when he left by a bottom tab (utils/plan-nav.js), or another.
  const goOn = () => { const his = sound(takeLeft('new')); setKept(his); pushPlanView({ v: his && his.set.parts.length ? 'change' : 'add', id: 'new' }); };
  // The parts chosen go under the ones there are; a part taken out just now and chosen again is the one it was. The settings follow, or the parts and their order.
  const add = () => {
    if (!draft) return;
    const had = draft.set.parts, base = run ? settingsOf(run, now).parts : [];
    const more = partsOf(draft.picks).map((p) => { const keys = JSON.stringify(partItems(p, null).map((it) => it.k)), was = base.find((b) => !had.some((h) => h.of === b.of) && JSON.stringify(partItems(b, run).map((it) => it.k)) === keys); return was || p; });
    const parts = [...had, ...more], named = !had.length || draft.set.name === nameOf(had);
    put((d) => {
      let next = { ...d.set, parts, name: !run && named ? nameOf(parts) : d.set.name };
      if (!run && !had.length) next = { ...next, order: parts.length > 3 ? 'serial' : 'side', pace: { mode: 'items', n: parts.length > 3 ? 3 : parts.reduce((n, p) => n + p.n, 0), date: '' } };
      else if (next.pace.mode === 'items' && next.order === 'side') next = { ...next, pace: { ...next.pace, n: parts.reduce((n, p) => n + p.n, 0) } };
      return { ...d, set: next, picks: [] };
    });
    const under = stack.slice(0, stack.findIndex((x) => x.v === 'add'));
    goPlanViews(run || had.length ? under : [...under, { v: 'change', id: 'new' }, ...(parts.length > 1 ? [{ v: /** @type {'what'} */ ('what'), id: 'new' }] : [])]);
  };

  /** @type {any} */ let body = null, foot = null, title = '', actions = /** @type {any[]} */ ([]), bar = null;
  const page = draft && set ? { id: view.id, run, set, as, now, edit, isRead } : null;
  if (page && draft && view.v === 'add') {
    const has = new Set([...(run ? picksOfRun(/** @type {any} */ ({ tracks: run.tracks.filter((_t, i) => page.set.parts.some((p) => p.of === i)) })) : []), ...page.set.parts.flatMap((p) => p.picks || [])].map(workKey));
    title = view.work ? (workOf(view.work) || { name: '' }).name : view.shelf ? (shelves().find((s) => s.id === view.shelf) || { name: '' }).name : page.set.parts.length ? 'Add' : 'New plan';
    body = <PlanPick id={view.id} shelf={view.shelf} work={view.work} picks={draft.picks} onPicks={(f) => put((d) => ({ ...d, picks: f(d.picks) }))} has={has} />;
    foot = <PlanPickFoot picks={draft.picks} onAdd={add} />;
  } else if (page && view.v === 'change') {
    title = run ? 'Change plan' : 'New plan';
    body = <PlanChange key={view.id + page.set.parts.length} {...page}>{run ? null : <UiButton wide disabled={!as} onClick={() => start(true)}>Keep for later</UiButton>}</PlanChange>;
    foot = <EndsFoot run={run} as={as} now={now}>{run ? <UiButton kind="primary" disabled={!changed || !as} onClick={save}>Save</UiButton> : <UiButton kind="primary" icon="play" disabled={!as} onClick={() => start(false)}>Start</UiButton>}</EndsFoot>;
  } else if (page) {
    const Page = { what: PlanWhat, place: PlanPlace, pace: PlanPace, week: PlanWeek, breaks: PlanBreaks }[/** @type {'what'} */ (view.v)];
    title = TITLES[/** @type {'what'} */ (view.v)];
    body = <Page {...page} />;
    foot = <EndsFoot run={run} as={as} now={now}><DoneButton edit={edit} /></EndsFoot>;
  } else if (view.v === 'days' && run) {
    title = runName(run);
    body = <PlanDays run={run} now={now} onBreak={(from) => change(run, from)} />;
  } else if (view.v === 'plan' && run) {
    title = runName(run);
    bar = <BarMenu label="More" onClick={() => setMenu(run)} />;
    body = <PlanPage run={run} now={now} onChange={() => change(run)} onBreak={(from) => change(run, from)} onOver={(id) => goPlanViews([...stack.slice(0, -1), { v: 'plan', id }])} />;
  } else {
    title = 'Reading plans';
    if (running.length + earlier.length) actions = [<UiButton key="new" kind="primary" small icon="plus" className="pl-new" onClick={goOn}>New</UiButton>];
    body = <PlansList running={running} earlier={earlier} now={now} onMore={setMenu} onNew={goOn} />;
  }
  const listed = view.v === 'list';
  return (
    <ScreenLayout key={at + ':' + stack.length} className="plans-screen" utility={{ title, onBack: back, backLabel: inner ? 'Back' : backLabel, actions, menu: bar }}>
      {body}{foot}
      <PlanMenu run={menu} onClose={() => setMenu(null)} onChange={listed ? change : undefined} onAll={!listed && !inner ? () => pushPlanView({ v: 'list' }) : null}
        onOver={listed ? undefined : (id) => goPlanViews([...stack.slice(0, -1), { v: 'plan', id }])} onGone={listed ? undefined : () => { if (!popPlanView()) resetPlanViews([{ v: 'home' }]); }} />
      <ActionSheet id="plan-save" open={asks} onClose={() => setAsks(false)} title={run ? 'Save the changes?' : 'Keep this plan?'}
        confirm={{ label: run ? 'Save' : 'Keep', disabled: !as, onConfirm: run ? save : () => start(true), alt: { label: run ? 'Don’t save' : 'Don’t keep', onClick: leave } }} />
    </ScreenLayout>
  );
}
