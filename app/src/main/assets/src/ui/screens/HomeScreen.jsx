/* ═══════════════════════════════════════════════════════════════════════
   HomeScreen — the READ tab's root (esbuild bundle-d.js)
   ═══════════════════════════════════════════════════════════════════════
   The mockup Corbin kept (12-22; D:/VOTReader-designs/2026-12-21-home,
   1b-lamplight-column), top to bottom, one column:
     the bar      the app's mark, Search, Tabs, the gear
     the titles   The Volumes of Truth & The Scriptures of Truth
     one card     Continue reading: the reader's own newest place (never a
                  plan), or where to start; the screen's one filled button
     the plan     its own quiet card, with a plan running (usePlanLine); it
                  stands first only while nothing else has been read
     four doors   the Volumes, the Bible, Answers, Studies, in the reader's
                  own order (HomeOrderStore; the other ids it holds are kept
                  and ignored): hold a card and carry it, or Alt+arrow
     then         Scripture Web, The Garden, Surprise me
   Left out on purpose: a Listen button, a Today section (his words), a
   search field (it is the bar's icon) and an offer to start a plan (plans
   have their row in the Library).
   ═══════════════════════════════════════════════════════════════════════ */

import { resetAnswersLanding } from './AnswersHome.jsx';
import { rootNavStart, RootGear } from '../components/RootNav.jsx';
import { usePlanLine } from '../../utils/plan-runs.js';
import { useHoldToMove } from '../components/use-hold-to-move.js';
import { editionShownLabel, useOfflineEditions } from '../../utils/offline-editions.js';
import { altArrowReorder } from '../../utils/keyboard-reorder.js';
import { entryReadRef, historyEntryWords } from '../components/HistoryEntryCard.jsx';
import { readingChipWpm, readingProgress } from '../components/ReadingMinChip.jsx';
import { DoorCard, LeadCard } from '../components/UiParts.jsx';
import { UiIcon } from '../components/UiIcon.jsx';
import { chapterTitleParts, studyTitleParts } from '../../utils/study-titles.js';

/** The four doors, in their default order. */
export const READ_TILES = Object.freeze(['volumes', 'scriptures', 'answers', 'studies']);

/** Home's Continue (and the Library's Recently read): what the newest History row names, in History's own
 *  words (historyEntryWords, visual2-8): the title, then its place, "Words To Live By: Part One, Entry 31" or
 *  "Purity, Part 2". A Bible chapter keeps its short "John 3". @param {any} entry */
export function continueLabel(entry) {
  if (!entry) return null;
  if (entry.type === 'letter' || entry.type === 'study-chapter') {
    if (entry.type === 'letter' ? !entry.letterTitle : !entry.studyTitle) return null;
    const w = historyEntryWords(entry);
    if (entry.type === 'study-chapter') {   // the study by its own name ("Purity", not History's short "PURITY — STUDY"), its part without it
      const study = studyTitleParts(entry.studyTitle).head;
      return { title: w.title ? chapterTitleParts(w.title, study).name : w.fallback, place: [study, w.title ? w.num : null].filter(Boolean).join(', ') };
    }
    const title = w.title || w.fallback;
    return { title, place: [w.label, w.title ? w.num : null].filter((p) => p && p !== title).join(', ') };
  }
  return entry.bookTitle ? { title: entry.bookTitle + (entry.chapterNum ? ' ' + entry.chapterNum : ''), place: '' } : null;
}

/** Where that place belongs, as Home and the Library say it: "Volume Seven · Letter 62", "The Bible". @param {any} entry @param {any} lab */
export function continueWhere(entry, lab) {
  // the place's own comma reads as one more dot
  return (lab.place || (entry.type === 'study-chapter' ? 'Studies' : entry.type === 'letter' ? '' : 'The Bible')).replace(', ', ' · ');
}

/** The end of the card's facts line: what is left of the place. @param {{ left: number | null, done: boolean } | null} at */
export const leftWords = (at) => (!at ? null : at.done ? 'Read' : at.left ? at.left + ' min left' : null);

/**
 * The doors in the reader's saved order: the four READ ids as HomeOrderStore holds them, any it lacks after.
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
  const newest = Array.isArray(history) ? history[0] || null : null;
  // With History switched off the app keeps no newest place: no Continue, and no "Start here" that would never go away.
  const place = historyEnabled !== false && onContinue && newest ? continueLabel(newest) : null;
  const nothingRead = historyEnabled !== false && !newest;
  const ref = place ? entryReadRef(newest) : null;
  const at = ref ? readingProgress(ref.key, readingChipWpm()) : null;

  /** @type {Record<string, { icon: string, label: string, name: string, line: string }>} */
  const DOORS = {
    volumes: { icon: 'letters', label: 'Prophetic Letters', name: 'The Volumes of Truth', line: 'Letters from The Lord, Our God and Savior' },
    scriptures: { icon: 'bible', label: 'Holy Scripture', name: 'The Bible', line: 'Genesis to Revelation · ' + editionShownLabel(translation) },
    answers: { icon: 'answers', label: 'Topics & Doctrines', name: 'Answers Only God Can Give', line: 'The Lord sets the record straight' },
    studies: { icon: 'studies', label: 'Study Editions', name: 'Studies', line: 'Letter Studies · Matthew Study Bible' },
  };
  const [order, setOrder] = React.useState(() => (typeof HomeOrderStore !== 'undefined' ? HomeOrderStore.get() : []));
  const shown = readTileOrder(order);
  const [homeStatus, setHomeStatus] = React.useState('');
  /** @param {string[]} next @param {string} id @param {boolean} up */
  const saveOrder = (next, id, up) => {
    if (typeof HomeOrderStore !== 'undefined') HomeOrderStore.set(next);
    setOrder(next);
    setHomeStatus(DOORS[id].name + ' moved ' + (up ? 'up.' : 'down.'));
  };
  const hold = useHoldToMove(shown, (ids, id) => saveOrder([...ids, ...order.filter((o) => !ids.includes(o))], id, ids.indexOf(id) < shown.indexOf(id)));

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
    setHomeStatus('Finding something to read…');
    const w = /** @type {any} */ (window);
    try {
      await Promise.all([
        w.__loadVotCorpus, w.__loadBibleCorpus, w.__loadMatthewCorpus,
        typeof loadBibleStudies === 'function' ? loadBibleStudies : null,
      ].filter((load) => typeof load === 'function').map((load) => load()));
      if (mounted.current) { setHomeStatus(''); onSurprise(); }
    } catch (_e) {
      if (mounted.current) setHomeStatus('Couldn’t open a reading. Check your connection, then tap Surprise me again.');
    } finally {
      surprisePending.current = false;
      if (mounted.current) setSurpriseBusy(false);
    }
  };

  /** @param {string} id */
  const openDoor = (id) => {
    if (hold.held()) return;
    // The door is a fresh visit: the Answers landing forgets a query or an open commandment left from before
    // (Back from a topic keeps them).
    if (id === 'answers') resetAnswersLanding();
    onSelect(id);
  };

  // The one card. A plan is never "Continue reading"; it leads only while nothing else has been read.
  const planLeads = !!plan && nothingRead;
  let lead = null;
  if (place) {
    const where = continueWhere(newest, place);
    lead = (
      <LeadCard id="home-now" label="Continue reading" name={place.title} facts={where} aside={leftWords(at)} pct={at ? at.pct : null}
        action={{ label: 'Continue', onClick: () => onContinue && onContinue(newest), ariaLabel: 'Continue: ' + place.title + (where ? ', ' + where : '') }} />
    );
  } else if (planLeads && plan) {
    lead = <LeadCard id="home-now" label="Your reading plan" name={plan.title} facts={plan.sub} open={plan.read ? { onClick: plan.open, ariaLabel: 'Open the plan' } : null}
      action={{ label: plan.read ? 'Read' : 'Open', onClick: plan.read || plan.open, ariaLabel: (plan.read ? 'Read: ' : 'Open: ') + plan.title + ', ' + plan.sub }} />;
  } else if (nothingRead && onStartHere) {
    lead = <LeadCard id="home-now" label="Start here" name="Chosen by God" facts="Volume One · Letter 1" action={{ label: 'Begin', onClick: onStartHere, ariaLabel: 'Begin: Chosen by God, Volume One, Letter 1' }} />;
  }

  return (
    <ScreenLayout root navChildren={rootNavStart({ title: 'VOTReader', mark: true, onSearch: searchEnabled !== false ? onSearch : undefined })}
      navEnd={<RootGear onSettings={onSettings} />}>
      <div className="root-screen home-root">
        <div className="home-head">
          <p className="home-head-1">The Volumes of Truth</p>
          <p className="home-head-amp">&amp;</p>
          <p className="home-head-2">The Scriptures of Truth</p>
          <div className="ui-rule" aria-hidden="true"><i /></div>
        </div>
        <div className="ui-doors">
          {lead}
          {plan && !planLeads ? (
            <DoorCard className="home-plan" icon={plan.done ? 'plan-done' : 'plan-day'} label={plan.label} name={plan.title} line={plan.sub} onClick={plan.open} />
          ) : null}
          <h2 className="sr-only">Read</h2>
          {shown.map((id, i) => (
            <DoorCard key={id} {...DOORS[id]} {...hold.bind(id, i)} className="home-tile" data-tile={id} aria-describedby="home-reorder-hint"
              onClick={() => openDoor(id)} onPointerEnter={() => warmDestination(id)} onFocus={() => warmDestination(id)}
              onKeyDown={(/** @type {any} */ e) => {
                const moved = altArrowReorder(e, order, shown, i);
                if (moved) saveOrder(moved.order, id, moved.up);
              }} />
          ))}
          <span id="home-reorder-hint" className="sr-only">To move this card, press and hold it, then drag. Or press Alt with an arrow key.</span>
          {onScriptureWeb || onGarden ? <h2 className="sr-only">Explore</h2> : null}
          {onScriptureWeb ? <DoorCard className="home-web" icon="arcs" name="Scripture Web" onClick={onScriptureWeb} /> : null}
          {onGarden ? <DoorCard className="home-garden" icon="flower" name="The Garden" onClick={onGarden} /> : null}
        </div>
        {/* Wave 0 / C2-C [C8]: the visible caption opens the accessible name (label-in-name), and the name says
            what the button does. */}
        {showSurprise ? (
          <button type="button" className="home-surprise surprise-btn" onClick={openSurprise} disabled={surpriseBusy} aria-busy={surpriseBusy}
            title="Surprise me: open any chapter or letter" aria-label="Surprise me: open any chapter or letter">
            <UiIcon name="surprise" /><span aria-hidden="true">Surprise me</span>
          </button>
        ) : null}
        <p className="home-status" role="status">{homeStatus}</p>
      </div>
    </ScreenLayout>
  );
}
