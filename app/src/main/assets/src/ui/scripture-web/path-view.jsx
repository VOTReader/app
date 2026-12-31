/* ═══════════════════════════════════════════════════════════════════════
   scripture-web/path-view — the reader's path: the bar over a stop, and the
   list of every stop. Cluster F (bundle-d), drawn by web-panel.jsx.
   ═══════════════════════════════════════════════════════════════════════

   Corbin, 2026-12-23: "I want to be able to more easily discern what my
   thread was. If I follow 5, 10, 20 verses to the left or to the right, or
   back and forth, or all across and up and down, I want to be able to trace
   my path back and all the forks. I want it to be clear without just having
   all of it lit up."

   THE BAR (PathBar), from the second stop on: "‹ the verse before" and "Your
   path · 8". THE LIST (PathView): one numbered line from the start down to
   where the reader is, each stop its verse and first words, read in place as
   every row is (verse-rows.jsx); the stops they came back from below it, quiet;
   a way they took and left hangs, closed, at the stop it left; the paths of
   other times at the foot. While the list is open the web shows the same
   numbers where those verses stand (use-journey.js pathPicture), and no path
   at any other time. */

import { refOfVerse } from '../../utils/scripture-web/pick.js';
import { passageText } from '../../utils/scripture-web/panel-model.js';
import { backToLabel, plural, stopName } from '../../utils/scripture-web/describe.js';
import { verseEndpoint } from '../../utils/scripture-web/places.js';
import { webLink } from '../../utils/scripture-web/web-link.js';
import { passageSourceFor } from '../../utils/passage-copy.js';
import { bibleFor, isTranslationLoaded } from '../../data/translations.js';
import { endingChoice, liveSettings, namedPassage } from '../../utils/share-ending.js';
import { canShareText, copyNow, shareText } from '../../utils/copy-share.js';
import { isVerseStop, stopOf, endOf } from './use-journey.js';
import { showsStop } from './use-web-selection.js';
import { VerseRow, VerseActs, RowChevron } from './verse-rows.jsx';
import { UiIcon } from '../components/UiIcon.jsx';
import { Glyph } from './Glyph.jsx';

/** A side path names this many of its stops before "and n more". */
const SIDE_NAMED = 3;
/** Earlier paths listed before "Show n more". */
const EARLIER_SHOWN = 4;

/**
 * Whether the path's bar stands over what is open, and what is under it: over the path, over a verse
 * on it from the second on, and over any card opened from the verse the reader stands on, as the way
 * back to it. The List is what is in view, not a place, and My Web has no path.
 * @param {any} journey @param {string} webMode  'canonical' | 'personal'
 * @param {any} detail @param {boolean} listOpen  what is open (use-web-selection.js)
 * @returns {{ atHere: boolean, inPath: boolean } | null}
 */
export function pathBarOver(journey, webMode, detail, listOpen) {
  const here = journey && journey.here;
  if (webMode === 'personal' || !here || listOpen || !detail) return null;
  const inPath = !!detail && detail.kind === 'path';
  const atHere = showsStop(here, detail, listOpen);
  return inPath || !atHere || journey.tree.rows.length > 1 ? { atHere, inPath } : null;
}

/**
 * The card the open one was opened from, as "Back to ..." over it and the phone's Back go to it (a
 * letter from a citation, a verse from a letter); null for none, and for the verse the reader stands
 * on, which is the bar's own way back.
 * @param {any} journey @param {string} webMode @param {any} detail @param {boolean} listOpen
 */
export function parentOf(journey, webMode, detail, listOpen) {
  const from = !listOpen && detail && detail.parent;
  if (!from) return null;
  const bar = pathBarOver(journey, webMode, detail, listOpen);
  return bar && !bar.atHere && from.kind === 'verse' && from.verse === journey.here.verse ? null : from;
}

/**
 * The way back, in the bar and over a card opened from another: named for where it goes, on one line (a letter's title is
 * often longer than the panel is wide on a phone, and its second line went under the close X).
 * @param {{ name: string, onBack: () => void, className?: string }} p
 */
export function BackLink({ name, onBack, className = '' }) {
  return (
    <button type="button" className={'sw-pbar-back' + className} onClick={onBack} aria-label={backToLabel(name)}>
      <Glyph d="M15 18l-6-6 6-6" />
      <span>{name}</span>
    </button>
  );
}

/**
 * The bar over a stop's card and over the list.
 * @param {{ journey: any, atHere: boolean, inPath: boolean, onPath: () => void }} p
 *   atHere: the panel shows the stop the reader is at (else the way back is to that stop)
 */
export function PathBar({ journey, atHere, inPath, onPath }) {
  const { here, trail, tree } = journey;
  if (!here) return null;
  const back = inPath || !atHere ? here : stopOf(trail, here.parent);
  const count = tree.rows.length;
  return (
    <nav className="sw-pbar" aria-label="Your path">
      {back ? (
        <BackLink name={stopName(back)} onBack={() => journey.back()} />
      ) : null}
      {inPath ? <h2 className="sw-pbar-title">Your path</h2> : (
        <button type="button" className="sw-act sw-pbar-path" onClick={onPath} aria-label={'Your path, ' + plural(count, 'verse', 'verses')}>
          Your path · {count.toLocaleString()}
        </button>
      )}
    </nav>
  );
}

/**
 * The way back to the path with the panel closed: to the path itself, or to its one verse; and on a
 * later visit, to where the reader left off, until they put it away or open a verse.
 * @param {{ journey: any, put: number, onPut: (id: number) => void, onPath: () => void }} p
 *   put: the stop whose "Where you left off" the reader has put away, -1 for none
 */
export function PathPill({ journey, put, onPut, onPath }) {
  const { here, left, tree } = journey;
  if (here) {
    const n = tree.rows.length;
    return (
      <button type="button" className="sw-btn sw-path-pill" onClick={() => (n > 1 ? onPath() : journey.go(here.id))}>
        {n > 1 ? 'Your path · ' + n.toLocaleString() : backToLabel(stopName(here))}
      </button>
    );
  }
  if (!left || left.id === put) return null;
  return (
    <div className="sw-path-pill sw-left-off">
      <button type="button" className="sw-btn" onClick={() => journey.go(left.id, left.parent >= 0 ? { mode: 'path' } : null)}>
        <span className="sw-left-words">Where you left off: </span>{stopName(left)}
      </button>
      <button type="button" className="sw-btn sw-btn-icon" aria-label="Put this away" onClick={() => onPut(left.id)}>
        <UiIcon name="x" size="sm" />
      </button>
    </div>
  );
}

/**
 * The path as a friend reads it: every verse on it in order, its name (as Settings > Sharing says) over its words. Where
 * links go with verses, one at the end opens the web where the path begins: one under each was a row of cards in a chat.
 * The side paths stay out, and so does what an earlier version kept that is no place in the Bible.
 * @param {any} g @param {any} tree  use-journey.js pathTree @param {string | undefined} translation
 * @param {'copy' | 'share'} action
 */
export function pathText(g, tree, translation, action) {
  const isVerse = (/** @type {any} */ s) => isVerseStop(s) && s.verse >= 0 && s.verse < g.total;
  const stops = tree.rows.map((/** @type {any} */ r) => r.stop).filter((/** @type {any} */ s) => s.open || s.via), first = stops.find(isVerse);
  const link = first && endingChoice(liveSettings(), action, 'scripture') === 'link' ? [webLink({ ref: refOfVerse(g, first.verse), verses: endOf(first) - first.verse + 1 })] : [];
  return stops.map((/** @type {any} */ s) => {
    if (!isVerse(s)) return stopName(s);
    const words = passageText(g, s.verse, endOf(s), translation, true);
    const src = passageSourceFor([s.verse, endOf(s)].map((v) => verseEndpoint(refOfVerse(g, v)).key));
    if (src && (translation === 'orig' || !isTranslationLoaded(bibleFor(translation || 'nkjv', refOfVerse(g, s.verse).bookId)))) src.translation = 'NKJV';   // whose words these are (panel-model.js verseText)
    return src ? namedPassage({ ...src, siteLink: '', appLink: '' }, action, [words]) : stopName(s) + '\n' + words;
  }).concat(link).join('\n\n');
}

/** Send the path to a friend; where there is no share sheet, copy it. The button says what became of it. */
function SharePath({ g, tree, translation }) {
  const [said, setSaid] = React.useState('');
  React.useEffect(() => {
    if (!said) return undefined;
    const t = setTimeout(() => setSaid(''), 3000);
    return () => clearTimeout(t);
  }, [said]);
  const share = canShareText();
  const send = () => (share ? shareText(pathText(g, tree, translation, 'share')) : copyNow(pathText(g, tree, translation, 'copy')))
    .then((r) => setSaid(r === 'copied' || r === 'copied-instead' ? 'Copied' : r === 'failed' ? (share ? 'Couldn’t share it' : 'Couldn’t copy it') : ''));
  return <button type="button" className="sw-act" aria-live="polite" onClick={send}>{said || (share ? 'Share this path' : 'Copy this path')}</button>;
}

/**
 * The list of the reader's stops.
 * @param {{ g: any, journey: any, translation?: string, openId: number, onStop: (id: number) => void,
 *   onOpen: (endpoint: any) => void, onPath: (id: number) => void, onClose: () => void }} p
 *   openId: the stop open in place, -1 for none; onPath: take up an earlier path, by its last stop
 */
export function PathView({ g, journey, translation, openId, onStop, onOpen, onPath, onClose }) {
  const { tree, trail } = journey;
  const hereId = journey.here ? journey.here.id : -1;
  const [all, setAll] = React.useState(false);
  const [arming, setArming] = React.useState(false);
  React.useEffect(() => {
    if (!arming) return undefined;
    const t = setTimeout(() => setArming(false), 4000);
    return () => clearTimeout(t);
  }, [arming]);
  // the side paths that are open; the one that holds the stop the web opened is open with it
  const [sides, setSides] = React.useState(() => /** @type {Set<number>} */ (new Set()));
  const flip = (/** @type {number} */ id) => setSides((was) => {
    const next = new Set(was);
    if (!next.delete(id)) next.add(id);
    return next;
  });

  /** @param {any} s a stop @param {any} mark @param {any} after @param {string} className @param {string} note */
  const row = (s, mark, after, className, note) => {
    const verse = s.verse >= 0 && s.verse < g.total && isVerseStop(s) ? s.verse : -1;
    const ref = verse >= 0 ? refOfVerse(g, verse) : null;
    return (
      <VerseRow key={s.id} title={stopName(s)} note={note} text={ref ? passageText(g, verse, endOf(s), translation) : ''} open={s.id === openId}
        onToggle={() => onStop(s.id === openId ? -1 : s.id)} mark={mark} after={after} className={className}>
        <VerseActs label={stopName(s)} words={s.id === hereId ? 'Go on from here' : 'Go back here'} onGo={() => { if (s.id === hereId) journey.back(); else journey.go(s.id); }}
          onOpen={ref ? () => onOpen(verseEndpoint(ref, endOf(s) - verse)) : null} />
      </VerseRow>
    );
  };
  const holds = (/** @type {any} */ side) => side.steps.some((/** @type {any} */ p) => p.stop.id === openId || p.sides.some(holds));
  /** The ways left at a stop, each closed under its first verses. @param {any[]} list */
  const sidePaths = (list) => (list.length ? (
    <ul className="sw-sides">
      {list.map((side) => {
        const id = side.steps[0].stop.id;
        const open = sides.has(id) || holds(side);
        const names = side.steps.slice(0, SIDE_NAMED).map((/** @type {any} */ p) => stopName(p.stop)).join(' › ');
        const more = side.steps.length - SIDE_NAMED;
        return (
          <li key={id} className={'sw-side' + (open ? ' is-open' : '')}>
            <button type="button" className="sw-side-head" aria-expanded={open} onClick={() => { if (open && holds(side)) onStop(-1); if (open === sides.has(id)) flip(id); }}>
              <span>Side path: {names}{more > 0 ? ' and ' + more + ' more' : ''}</span><RowChevron open={open} />
            </button>
            {open ? (
              <ul className="sw-side-stops">
                {side.steps.map((/** @type {any} */ p) => row(p.stop, <i className="sw-stop-dot" aria-hidden="true" />, sidePaths(p.sides), ' is-side', ''))}
              </ul>
            ) : null}
          </li>
        );
      })}
    </ul>
  ) : null);

  const earlier = all ? tree.earlier : tree.earlier.slice(0, EARLIER_SHOWN);
  return (
    <React.Fragment>
      {tree.rows.length ? (
        <ol className="sw-stops">
          {tree.rows.map((/** @type {any} */ r) => row(r.stop,
            <span className="sw-stop-n" aria-hidden="true">{r.n}</span>, sidePaths(r.sides),
            ' is-' + r.kind + (r.jump ? ' is-jump' : ''), r.kind === 'here' ? 'You are here' : ''))}
        </ol>
      ) : null}
      <div className="sw-path-acts">
        {tree.rows.length > 1 ? <SharePath g={g} tree={tree} translation={translation} /> : null}
        <button type="button" className="sw-act" onClick={() => { onClose(); journey.leave(); }}>Start a new path</button>
      </div>
      {earlier.length ? (
        <section className="sw-sec sw-earlier">
          <h3 className="sw-vlist-title">Earlier paths</h3>
          <ul className="sw-vrs">
            {earlier.map((/** @type {any} */ p) => (
              <li key={p.id} className="sw-vr">
                <button type="button" className="sw-vr-head" onClick={() => onPath(p.id)}>
                  <span className="sw-vr-words">
                    <span className="sw-vr-top"><span className="sw-vr-ref">{p.count > 1 ? stopName(p.first) + ' to ' + stopName(p.end) : stopName(p.first)}</span></span>
                    <span className="sw-vr-text">{plural(p.count, 'verse', 'verses')}</span>
                  </span>
                </button>
              </li>
            ))}
          </ul>
          {tree.earlier.length > earlier.length ? (
            <button type="button" className="sw-more" onClick={() => setAll(true)}>Show {tree.earlier.length - earlier.length} more</button>
          ) : null}
        </section>
      ) : null}
      <div className="sw-path-foot">
        <button type="button" className={'sw-act' + (arming ? ' is-arming' : '')}
          onClick={() => { if (arming) { onClose(); journey.clear(); } else setArming(true); }}>
          {arming ? 'Tap again to clear' : trail.stops.length > tree.rows.length ? 'Clear every path' : 'Clear this path'}
        </button>
      </div>
    </React.Fragment>
  );
}
