/* ═══════════════════════════════════════════════════════════════════════
   PlanMode — reading inside a plan: its bar, today's list, the day's page
   ═══════════════════════════════════════════════════════════════════════
   Corbin 12-22: "a self-contained container while they are reading. It's
   kind of obvious that you're in a special mode ... and it doesn't get mixed
   up with other stuff." While the page on screen belongs to a plan day:

   - the plan's bar stands in the reader bar's place, at its height: X
     leaves, the plan and the day in the middle, today's list, the reading
     tools (the reader's own … menu). No tabs, no search: those are the rest
     of the app. Under it the day's readings by name (DayStrip.jsx).
   - the frame (app.css, .screen-layout[data-list="plan"]) is the plan's
     warm tint, and the page is a panel inside it; the pages turn in there.
   - a link tapped in the text is a side trip: the frame stays and the bar
     says "Back to Genesis 17".
   - after the last reading comes the day's own page (PlanDayPage), an
     ordinary page of the pager: what was read, what tomorrow holds, Done.
   - the phone's status bar wears the frame's tint while it stands.

   utils/reading-list.js mounts all this; utils/plan-mode.js is the day as a
   list, and what counts.
   ═══════════════════════════════════════════════════════════════════════ */

import { UiIcon } from './UiIcon.jsx';
import { whole, ListGroup, ListRow } from './UiParts.jsx';
import { ActionSheet } from './SelectField.jsx';
import { DayReadings, Ornament } from './PlanParts.jsx';
import { DayStrip } from './DayStrip.jsx';
import './PlanGarden.jsx';
import { MoreMenuBtn } from './MoreMenu.jsx';
import { useChapterBookmark } from './ChapterBookmarkBtn.jsx';
import { planNow, dayOf, finishedFacts, planDaysView } from '../../utils/plan-now.js';
import { planHost, planStore, planOnScreen, planOfList, planListId, planDayList, toggleCheck, checkByHand, openReading, canListenInPlan, listenInPlan, readingAt } from '../../utils/plan-mode.js';
import { useNow, usePlanVersion, usePlanLine, saveRun } from '../../utils/plan-runs.js';
import { usePageMenu } from '../../utils/page-menu.js';
import { startListenFrom } from '../../utils/listen-from.js';
import { registerReadingList } from '../../utils/reading-list.js';
import { registerPageKind, turnPage } from '../../utils/page-turn.js';
import { openPlanNav, planNavKept } from '../../utils/plan-nav.js';
import { placeKey, placeName, MATTHEW_STUDY } from '../../utils/reading-order.js';
import { COL_BY_KEY } from '../../data/scripture-resolution.js';
import { entryHlBase, keyIdOf } from '../../utils/hl-keys.js';
import { runName } from '../../data/plan-catalog.js';
import { minutesFor, itemsWords, dayItems, dayDoneOn, totalDays } from '../../data/plan-engine.js';

/** @typedef {import('../../utils/reading-order.js').Place} Place */

/** What the bookmark of a page is kept under, the reader views' own keys. @param {Place} place */
export function bookmarkOf(place) {
  const name = placeName(place), title = name.title || name.collection;
  if (place.kind === 'bible') return { hlKey: 'bible:' + place.bookId + ':' + place.chapter, label: title };
  if (place.kind === 'study') return place.studyId === MATTHEW_STUDY ? { hlKey: 'study:matthew-' + place.chapterId, label: title + ' (Study)' } : { hlKey: 'letter:' + place.chapterId, label: title };
  if (place.kind !== 'letter') return null;
  const kind = (COL_BY_KEY.get(place.col) || {}).kind;
  return { hlKey: kind && kind !== 'letter' ? entryHlBase(kind, place.id, place.col) : 'letter:' + keyIdOf(place.id, place.col), label: title };
}

/** Leave the plan: back where the reader came from, which is this plan's page unless something else opened the reading. */
function leavePlan() {
  const host = planHost(), at = planOnScreen();
  if (!host || !at) return;
  const views = [{ v: /** @type {'home'} */ ('home') }, { v: /** @type {'plan'} */ ('plan'), id: at.runId }];
  if (!planNavKept()) openPlanNav(views);   // opened from Home, or from a tab saved before 12-22: no page of Reading plans is kept
  if (!host.leave()) host.openPlans(views);
}

/**
 * The plan's bar (the reading list's Bar, mounted by the page-turn engine in the reader bar's place).
 * @param {{ list: string, place: Place, home?: Place | null, sideTrip?: boolean, onReturn?: () => void, drawn?: boolean }} props
 *   list: the plan day's list id; place: the page on screen; home: the plan's page a side trip goes back to; drawn: it stands in a
 *   tab's picture (TabStage.jsx) and offers the app nothing
 */
export function PlanBar({ list: id, place, home = null, sideTrip = false, onReturn, drawn = false }) {
  usePlanVersion();
  const now = useNow(), [open, setOpen] = React.useState(false);
  const at = planOfList(id), store = planStore(), run = at && store ? store.get(at.runId) : null;
  const list = at ? planDayList(planListId(at.runId, at.day)) : null, pos = list && !sideTrip ? list.position(place) : null;
  const day = pos ? pos.day : at ? at.day : 0, parts = run ? dayOf(run, day) : null;
  const mark = useChapterBookmark(place ? bookmarkOf(place) : null);
  const host = planHost(), reading = !sideTrip && !!pos && !!place && place.kind !== 'plan-end';
  const audible = !drawn && reading && canListenInPlan();
  const press = React.useRef(/** @type {any} */ (null)); press.current = mark && mark.press;
  // The status bar is part of the frame. Not from a tab's picture.
  const framed = !drawn && !!run && !!parts;
  React.useLayoutEffect(() => {
    if (!framed || typeof PlatformBridge === 'undefined' || !PlatformBridge.setStatusBarTint) return undefined;
    PlatformBridge.setStatusBarTint('--pl-frame');
    return () => PlatformBridge.setStatusBarTint(null);
  }, [framed]);
  usePageMenu(React.useMemo(() => drawn ? null : /** @type {any[]} */ ([
    mark ? { key: 'plan-mark', label: mark.isBookmarked ? 'Bookmark options' : 'Bookmark', icon: 'mark', onSelect: () => press.current() } : null,
    audible ? { key: 'plan-listen', label: 'Listen from here to the end of the day', icon: 'head', onSelect: () => { if (!startListenFrom({ hlKey: null, offset: null }, listenInPlan)) listenInPlan(); } } : null,
    host && host.search ? { key: 'plan-search', label: 'Search', icon: 'search', onSelect: () => { const h = planHost(); if (h && h.search) h.search(); } } : null,
  ].filter(Boolean)), [drawn, place && placeKey(place), mark && mark.isBookmarked, audible, !!(host && host.search)]));   // eslint-disable-line react-hooks/exhaustive-deps -- the page and what it offers, by content
  if (!run || !parts) return null;
  const here = readingAt(place), homeName = sideTrip && home ? placeName(home).title : '';
  const left = parts.readings.filter((r) => !r.done), words = itemsWords(dayItems(run, day).filter((it) => left.some((r) => r.k === it.k)));
  return (
    <>
      <nav className="top-nav pm-bar" aria-label="Reading plan">
        {sideTrip ? (
          <button type="button" className="pm-back" onClick={onReturn}><UiIcon name="back" /><span>{homeName ? 'Back to ' + homeName : 'Back to the plan'}</span></button>
        ) : (<>
          <button type="button" className="bar-action" aria-label="Leave the plan" onClick={leavePlan}><UiIcon name="x" /></button>
          <button type="button" className="pm-day" aria-haspopup="dialog" onClick={() => setOpen(true)} aria-label={runName(run) + ', ' + (pos ? pos.label : '') + '. The day’s readings'}>
            <span className="pm-mid"><span className={'pm-name' + (runName(run).length > 28 ? ' is-long is-longer' : runName(run).length > 20 ? ' is-long' : '')}>{runName(run)}</span><span className="pm-where">{pos && pos.done ? <UiIcon name="check" size="sm" /> : null}{pos ? pos.label : ''}</span></span>
            <UiIcon name="plan" />
          </button>
        </>)}
        <MoreMenuBtn />
      </nav>
      {sideTrip ? null : <DayStrip readings={parts.readings} here={here} day={'Day ' + (day + 1).toLocaleString('en-US')}
        onOpen={(r) => { if (r.k === here) setOpen(true); else openReading(run.id, day, r.k); }} />}
      <ActionSheet id="plan-day" portal open={open} onClose={() => setOpen(false)} title={'Day ' + (day + 1).toLocaleString('en-US') + ' of ' + totalDays(run).toLocaleString('en-US')}
        sub={left.length ? minutesFor(words) + ' min left' : 'All read'} className="pm-sheet"
        confirm={{ alt: { label: 'Open the plan', onClick: () => { const h = planHost(); if (h) h.openPlans([{ v: 'home' }, { v: 'plan', id: run.id }]); } }, label: 'Close', onConfirm: () => true }}>
        <DayReadings key={day + here} readings={parts.readings} now={now} here={here} onToggle={(r) => toggleCheck(run.id, r.k)}
          onOpen={(r) => { setOpen(false); if (r.k !== here) openReading(run.id, day, r.k); }} />
      </ActionSheet>
    </>
  );
}

/**
 * The page after a day's last reading. It tells the truth: a day with a reading left is "The end of day 6", names it and
 * opens it. A day that is done names the other plan still waiting today, if the reader keeps two. `active` is false while the page is only the next one in the pager.
 * @param {{ place: { runId: string, day: number }, active: boolean }} props
 */
export function PlanDayPage({ place, active }) {
  usePlanVersion();
  const now = useNow(), store = planStore(), run = store ? store.get(place.runId) : null;
  const finished = !!run && run.status === 'finished', other = usePlanLine(place.runId);
  // Said here, whichever day was left for the end: the plan is over with it.
  const news = finished && /** @type {any} */ (run).seen === false, [told, setTold] = React.useState(false);
  React.useEffect(() => { if (active && run && news) { setTold(true); saveRun({ ...run, seen: true }); } }, [active, news, run]);
  // The plan was deleted, here or in another tab: its page has nothing to show, so back to where the reading was opened.
  const gone = active && planDayList(planListId(place.runId, place.day)) === null;
  React.useEffect(() => { const h = gone ? planHost() : null; if (h && !h.leave()) h.openPlans([{ v: 'home' }]); }, [gone]);
  if (!run) return null;
  const host = planHost(), d = dayOf(run, place.day), day = 'day ' + (place.day + 1).toLocaleString('en-US');
  const left = d.readings.filter((r) => !r.done), last = finished && (news || told || place.day >= totalDays(run) - 1 || place.day === endedOn(run));
  const v = planNow(run, now), next = last ? null : nextDay(run, place.day, now);
  const list = (
    <DayReadings key={place.day} readings={d.readings} now={now} onOpen={(r) => openReading(run.id, place.day, r.k)} onToggle={(r) => toggleCheck(run.id, r.k)} />
  );
  const facts = last ? finishedFacts(run, now) : null;
  return (
    <ScreenLayout className="pm-page">
      <div className="pm-page-in">
        <h1 className="pm-title">{last ? 'You finished it' : d.done ? 'Day ' + (place.day + 1).toLocaleString('en-US') + ' is done' : 'The end of ' + day}</h1>
        <Ornament />
        {facts ? <p className="pm-facts">{facts.amount}<br />{facts.dates}</p> : list}
        {!facts && !left.length && next ? <p className="pm-next"><span>{next.when}</span><b>{whole(next.label)}</b></p> : null}
        {left.length ? (<>
          <p className="pm-facts">{left.length === 1 ? left[0].name + ' is not read yet.' : left.length + ' of these are not read yet.'}</p>
          <button type="button" className="ui-btn is-primary is-go" onClick={() => openReading(run.id, place.day, left[0].k)}>{left[0].name.length <= 26 ? 'Read ' + left[0].name : 'Read it'}<UiIcon name="go" /></button>
          <button type="button" className="ui-link pm-under" onClick={() => checkByHand(run.id, left.map((r) => r.k))}>{left.length === 1 ? 'I have read it' : 'I have read them'}</button>
        </>) : (<>
          {other && other.read ? <ListGroup label="Also today"><ListRow noLead title={whole(other.title)} meta={other.sub} onClick={other.read} /></ListGroup> : null}
          <button type="button" className="ui-btn is-primary is-wide" onClick={leavePlan}>Done</button>
          {last ? <button type="button" className="ui-link pm-under" onClick={() => { if (host) host.openPlans([{ v: 'home' }, { v: 'add', id: 'new' }]); }}>Start another plan</button>
            : v.state !== 'finished' && next ? <button type="button" className="ui-link pm-under" onClick={() => goOn(run, place.day, next.day)}>Keep reading</button> : null}
        </>)}
      </div>
    </ScreenLayout>
  );
}

/** The day whose reading finished the plan: with the days read the other way round not the last one. @param {import('../../data/plan-engine.js').PlanRun} run */
const endedOn = (run) => { let d = totalDays(run) - 1; while (d >= 0 && dayDoneOn(run, d) !== run.finished) d--; return d; };

/** The next day with something left to read: which, when it is due, and its readings. From a day read again it is the plan's own. @param {any} run @param {number} day @param {Date} now */
function nextDay(run, day, now) {
  const v = planNow(run, now), view = planDaysView(run, now), to = view.nextDay;
  if ((v.state === 'done' || v.state === 'rest') && v.title && to != null) return { day: to, when: v.when, label: v.title };
  if (to != null && v.day > day) return { day: v.day, when: v.state === 'today' ? v.when : 'Day ' + v.of, label: v.title };
  return view.ahead.find((d) => d.day > day && !d.done) || null;
}

/** On to the day the page names: a page turned when it is the next one, else opened at its first reading left. @param {any} run @param {number} day @param {number} to */
function goOn(run, day, to) {
  const { readings } = dayOf(run, to), k = (readings.find((r) => !r.done) || readings[0]).k;
  if (to === day + 1 && k === readings[0].k) turnPage('next'); else openReading(run.id, to, k);
}

registerReadingList('plan', (id) => { const list = planDayList(id); return list && /** @type {any} */ ({ ...list, Bar: PlanBar }); });
registerPageKind('plan-end', (place, { active }) => <PlanDayPage place={place} active={active} />);
