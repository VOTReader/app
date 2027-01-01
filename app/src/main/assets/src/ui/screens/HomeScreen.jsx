/* ═══════════════════════════════════════════════════════════════════════
   HomeScreen — the READ tab's root (esbuild bundle-d.js)
   ═══════════════════════════════════════════════════════════════════════
   The mockup Corbin kept (12-22; D:/VOTReader-designs/2026-12-21-home,
   1b-lamplight-column), top to bottom, one column:
     the bar      the app's mark, Search, Tabs, the gear
     the titles   The Volumes of Truth & The Scriptures of Truth
     the cards    all alike, in the reader's own order (HomeOrderStore; ids it
                  holds that are not here are kept and ignored): hold any card
                  and carry it, or Alt+arrow. As they come: the Volumes, the
                  Bible, Answers, Studies, the reader's own row, Scripture
                  Web, The Garden, Surprise me
     his own row  one quiet card in two halves: Continue reading (his newest
                  place, never a plan; or where to start) and, while one runs,
                  the reading plan (usePlanLine). Either alone fills the row
   Corbin 12-22: "all elements should be draggable"; and on Continue reading
   and the plan, two cards on top until then: "subdue/combine ... they seem to
   detract from the volumes of truth, which we want to be front and center".
   Left out on purpose: a Listen button, a Today section (his words), a
   search field (it is the bar's icon) and an offer to start a plan (plans
   have their row in the Library).
   ═══════════════════════════════════════════════════════════════════════ */

import { resetAnswersLanding } from './AnswersHome.jsx';
import { rootNavStart, RootGear } from '../components/RootNav.jsx';
import { usePlanLine } from '../../utils/plan-runs.js';
import { useHoldToMove } from '../components/use-hold-to-move.js';
import { editionShownLabel, useOfflineEditions } from '../../utils/offline-editions.js';
import { HomeOrder } from '../components/HomeOrder.jsx';
import { altArrowReorder, swapShown } from '../../utils/keyboard-reorder.js';
import { entryReadRef, historyEntryWords, studyBibleOf } from '../components/HistoryEntryCard.jsx';
import { readingChipWpm, readingProgress } from '../components/ReadingMinChip.jsx';
import { isGone, nextVisit, recordOf } from '../../utils/next-visit.js';
import { DoorCard } from '../components/UiParts.jsx';
import { UiIcon } from '../components/UiIcon.jsx';
import { chapterTitleParts } from '../../utils/study-titles.js';
import { chapterName } from '../../utils/chapter-name.js';
import { firstLetterWords } from '../../utils/first-letter.js';
import { noteLoading, noteDone, noteGaveUp } from '../../utils/wait-notice.js';

/** Home's cards, in their default order. */
export const READ_TILES = Object.freeze(['volumes', 'scriptures', 'answers', 'studies', 'resume', 'web', 'garden', 'surprise']);

/** Home's Continue (and the Library's Recently read): what the newest History row names, in History's own
 *  words (historyEntryWords, visual2-8): the title, then its place, "Words To Live By: Part One · Entry 31" or
 *  "Purity · Part 2". A Bible chapter keeps its short "John 3". @param {any} entry */
export function continueLabel(entry) {
  if (!entry) return null;
  if (entry.type === 'letter' || entry.type === 'study-chapter') {
    if (entry.type === 'letter' ? !entry.letterTitle : !entry.studyTitle) return null;
    const w = historyEntryWords(entry);
    const title = w.title && entry.type === 'study-chapter' ? chapterTitleParts(w.title, w.label).name : w.title || w.fallback;   // a study's part, without the study's name
    return { title, place: [w.label, w.title ? w.num : null].filter((p) => p && p !== title).join(' · ') };
  }
  return entry.bookTitle ? { title: entry.chapterNum ? chapterName(entry.bookTitle, entry.chapterNum) : entry.bookTitle, place: studyBibleOf(entry) } : null;
}

/** For how many visits a page read to its end counts as just read. */
const JUST = 8;

/** Has he just read the page a visit names to its end? Its newest visit says so (`done`, HistoryStore finish), or one a few
 *  back that it only returns to: Back from a note under the last line, the app opened again on it. With a part of it read
 *  since (the read tracker's record) he is in it once more. @param {any[]} visits newest first @param {any} visit */
function justRead(visits, visit) {
  const page = recordOf(visit);
  if (!page) return !!visit.done;
  for (let i = 0, far = visits.indexOf(visit) + JUST; i < visits.length && i <= far; i++) {
    if (recordOf(visits[i]) !== page) continue;
    const { done = readingProgress(page)?.done } = visits[i];
    if (done != null) return done;
    far = i + JUST;
  }
  return false;
}

/** Did a link in the middle of another page open the page of a visit, and he has stayed on it (aside: false)? The visit says so, or
 *  the one it goes on from, where Continue opened the page again. @param {any[]} visits newest first @param {any} visit */
function stayed(visits, visit) {
  const page = recordOf(visit);
  const from = visits.slice(visits.indexOf(visit)).find((v) => (v.aside == null ? recordOf(v) !== page : recordOf(v) === page));
  return !!from && from.aside === false;
}

/** The visit Continue goes on with: the newest that is `here` (a place's own Continue), of the pages the app has. A page a link
 *  opened from the middle of another (aside, hooks/use-nav-history-tracking.js) was a look at something in the page he was
 *  reading: that page, also once he has stayed on the other and read it. Any other page he has just read to its end has nothing
 *  left to go on with: the page after it, while that one is `here` too.
 *  @param {any[]} visits @param {(entry: any) => boolean} [here] */
export function continueEntry(visits, here = () => true) {
  const all = visits.filter((v) => v && !isGone(v)), kept = all.filter((v) => here(v));
  let at = kept.find((v) => !v.aside && !(stayed(all, v) && justRead(all, v))) || kept[0] || null;
  while (at && justRead(all, at)) {
    const next = nextVisit(at);
    if (!next || !here(next)) break;
    at = next;
  }
  return at;
}

/** How far he is in the page a visit names. @param {any} entry */
export function progressOf(entry) {
  const ref = entryReadRef(entry);
  return ref ? readingProgress(ref.key, readingChipWpm()) : null;
}

/** Where that place belongs, as Home and the Library say it: "Volume Seven · Letter 62", "The Bible". @param {any} entry @param {any} lab */
export function continueWhere(entry, lab) {
  return lab.place || (entry.type === 'study-chapter' ? 'Studies' : entry.type === 'letter' ? '' : 'The Bible');
}

/** The end of the card's facts line: what is left of the place. @param {{ left: number | null, done: boolean } | null} at */
export const leftWords = (at) => (!at ? null : at.done ? 'Read' : at.left ? at.left + ' min left' : null);

/**
 * The cards in the reader's saved order: the READ ids as HomeOrderStore holds them, any it lacks after.
 * @param {any} stored @returns {string[]}
 */
export function readTileOrder(stored) {
  const seen = (Array.isArray(stored) ? stored : []).filter((id) => READ_TILES.includes(id));
  return [...new Set([...seen, ...READ_TILES])];
}

/**
 * @param {{ onSelect: (id: string) => void, onSurprise: () => void, showSurprise?: boolean, onSettings: () => void,
 *   onSearch: () => void, onScriptureWeb?: () => void, onGarden?: () => void, historyEnabled?: boolean, searchEnabled?: boolean, history?: any[],
 *   onContinue?: (entry: any) => void, onStartHere?: () => void, translation?: string }} props
 */
export function HomeScreen({ onSelect, onSurprise, showSurprise, onSettings, onSearch, onScriptureWeb, onGarden, historyEnabled, searchEnabled, history, onContinue, onStartHere, translation }) {
  // U09.2: the Bible's door names the edition the Bible shows ("WEB · NKJV until it downloads").
  useOfflineEditions(translation);
  const plan = usePlanLine();
  const newest = Array.isArray(history) ? continueEntry(history) : null;
  // With History switched off the app keeps no newest place: no Continue, and no "Start here" that would never go away.
  const place = historyEnabled !== false && onContinue && newest ? continueLabel(newest) : null;
  const nothingRead = historyEnabled !== false && !newest;
  const at = place ? progressOf(newest) : null;
  const first = nothingRead && !plan && onStartHere ? firstLetterWords() : null;

  const [moved, setMoved] = React.useState('');   // said to a screen reader alone: the eye saw the card go

  // Warm only the destination the reader is approaching. Offline precaching
  // remains the service worker's job; opening Home no longer executes corpora.
  /** @param {string} id */
  const warmDestination = (id) => {
    const w = /** @type {any} */ (window);
    const load = id === 'scriptures' ? w.__loadBibleCorpus
      : id === 'answers' ? w.__loadAnswersCorpus
      : ['volumes', 'studies'].includes(id) ? w.__loadVotCorpus : null;
    if (typeof load === 'function') load().catch((/** @type {any} */ e) => console.warn('Destination pre-load failed', e));
  };
  const [surpriseBusy, setSurpriseBusy] = React.useState(false);
  const surprisePending = React.useRef(false);
  const mounted = React.useRef(true);
  React.useEffect(() => { mounted.current = true; return () => { mounted.current = false; }; }, []);
  const openSurprise = async () => {
    if (surprisePending.current) return;
    surprisePending.current = true;
    setSurpriseBusy(true);
    setMoved('');
    const wait = setTimeout(() => noteLoading('Finding something to read…'), 300);   // at once when all is here
    const w = /** @type {any} */ (window);
    try {
      await Promise.all([
        w.__loadVotCorpus, w.__loadBibleCorpus, w.__loadMatthewCorpus,
        typeof loadBibleStudies === 'function' ? loadBibleStudies : null,
      ].filter((load) => typeof load === 'function').map((load) => load()));
      noteDone();
      if (mounted.current) onSurprise();
    } catch (_e) {
      noteDone();
      if (mounted.current) noteGaveUp('Couldn’t open a reading. Check your connection.', { retry: openSurprise });
    } finally {
      clearTimeout(wait);
      surprisePending.current = false;
      if (mounted.current) setSurpriseBusy(false);
    }
  };

  /** The halves of the reader's own row. `more` is what a half leaves unsaid to the eye: a screen reader still hears it. */
  const halves = [
    place ? { id: 'now', label: 'Continue reading', name: place.title + (studyBibleOf(newest) ? ' \u00b7 Study\u00a0Bible' : ''), more: [studyBibleOf(newest) ? '' : continueWhere(newest, place), leftWords(at)].filter(Boolean).join(' · '), open: () => onContinue && onContinue(newest) }
      : first ? { id: 'now', label: 'Start here', name: first.name, more: first.facts, open: onStartHere } : null,
    plan ? { id: 'plan', label: plan.label.replace(/ · Day [\d,]+$/, ''), name: plan.title, more: [(plan.label.match(/Day [\d,]+$/) || [])[0], plan.sub].filter(Boolean).join(' · '), open: plan.open } : null,
  ].filter((half) => half !== null);

  /** Every card, what it says and what a tap on it does; null: it has nothing to say today. @type {Record<string, any>} */
  const CARDS = {
    resume: halves.length ? { name: halves[0].label } : null,
    volumes: { icon: 'letters', label: 'Prophetic Letters', name: 'The Volumes of Truth', line: 'Letters from The Lord, Our God and Savior' },
    scriptures: { icon: 'bible', label: 'Holy Scripture', name: 'The Bible', line: 'Genesis to Revelation · ' + editionShownLabel(translation) },
    answers: { icon: 'answers', label: 'Topics & Doctrines', name: 'Answers Only God Can Give', line: 'The Lord sets the record straight',
      // a fresh visit: the landing forgets a query or an open commandment left from before (Back from a topic keeps them)
      onClick: () => { resetAnswersLanding(); onSelect('answers'); } },
    studies: { icon: 'studies', label: 'Study Editions', name: 'Studies', line: 'Bible/Letter Studies · Matthew Study Bible' },
    web: onScriptureWeb ? { icon: 'arcs', name: 'Scripture Web', onClick: onScriptureWeb } : null,
    garden: onGarden ? { icon: 'flower', name: 'The Garden', onClick: onGarden } : null,
    surprise: showSurprise ? { name: 'Surprise me', onClick: openSurprise } : null,
  };
  const [order, setOrder] = React.useState(() => (typeof HomeOrderStore !== 'undefined' ? HomeOrderStore.get() : []));
  const shown = readTileOrder(order).filter((id) => CARDS[id]);
  /** @param {string[]} next @param {string} id @param {boolean} up */
  const saveOrder = (next, id, up) => {
    if (typeof HomeOrderStore !== 'undefined') HomeOrderStore.set(next);
    setOrder(next);
    setMoved(CARDS[id].name + ' moved ' + (up ? 'up.' : 'down.'));
  };
  // The cards on the page change places among themselves; one that is not there today keeps its own.
  const hold = useHoldToMove(shown, (ids, id) => {
    let k = 0;
    saveOrder([...new Set([...order, ...ids])].map((o) => (ids.includes(o) ? ids[k++] : o)), id, ids.indexOf(id) < shown.indexOf(id));
  });

  /** What every card takes: its place in the column, the hold that carries it, Alt+arrow, and its tap. @param {string} id @param {number} i */
  const cardProps = (id, i) => ({
    ...hold.bind(id, i), 'data-tile': id,
    onClick: () => { if (hold.held()) return; if (CARDS[id].onClick) CARDS[id].onClick(); else onSelect(id); },
    onKeyDown: (/** @type {any} */ e) => { const moved = altArrowReorder(e, order, shown, i); if (moved) saveOrder(moved.order, id, moved.up); },
  });

  return (
    <ScreenLayout root navChildren={rootNavStart({ title: 'VOTReader', mark: true, onSearch: searchEnabled !== false ? onSearch : undefined })}
      navEnd={<RootGear onSettings={onSettings} />}>
      <div className="root-screen home-root">
        <div className="home-head">
          <span className="sr-only">The Volumes of Truth &amp; The Scriptures of Truth</span>
          <p className="home-head-1" aria-hidden="true">The Volumes of Truth</p>
          <p className="home-head-amp" aria-hidden="true">&amp;</p>
          <p className="home-head-2" aria-hidden="true">The Scriptures of Truth</p>
          <div className="ui-rule" aria-hidden="true"><i /></div>
        </div>
        <div className="ui-doors">
          <h2 className="sr-only">Read</h2>
          {shown.map((id, i) => {
            const { btnRef, ...card } = cardProps(id, i);
            const { icon, label, name, line } = CARDS[id];
            if (id === 'resume') {   // the row is what is carried; a tap is a half's own
              const { onClick: _tap, 'aria-describedby': hint, ...row } = card;
              return (
                <div key={id} {...row} ref={btnRef} className="home-tile home-resume">
                  {halves.map((half) => (
                    <button key={half.id} type="button" className={'home-half home-' + half.id} aria-describedby={hint} onClick={() => { if (!hold.held()) half.open(); }}>
                      <span className="home-half-label">{half.label}</span>
                      <span className="home-half-name">{half.name}</span>
                      {half.more ? <span className="home-half-more sr-only">{half.more}</span> : null}
                    </button>
                  ))}
                </div>
              );
            }
            // Surprise me keeps its own look, a mark over two words. Wave 0 / C2-C [C8]: the visible caption opens the
            // accessible name (label-in-name), and the name says what the button does.
            if (id === 'surprise') {
              return (
                <button key={id} type="button" {...card} ref={btnRef} className="home-tile home-surprise surprise-btn" disabled={surpriseBusy} aria-busy={surpriseBusy}
                  title="Surprise me: open any chapter or letter" aria-label="Surprise me: open any chapter or letter">
                  <UiIcon name="surprise" /><span aria-hidden="true">Surprise me</span>
                </button>
              );
            }
            return <DoorCard key={id} icon={icon} label={label} name={name} line={line} {...card} btnRef={btnRef} className={'home-tile home-' + id}
              onPointerEnter={() => warmDestination(id)} onFocus={() => warmDestination(id)} />;
          })}
          <HomeOrder cards={shown.map((id) => ({ id, name: CARDS[id].name }))} onMove={(i, up) => { const next = swapShown(order, shown, i, up); if (next) saveOrder(next, shown[i], up); }} />
        </div>
        <p className="sr-only" role="status">{moved}</p>
      </div>
    </ScreenLayout>
  );
}
