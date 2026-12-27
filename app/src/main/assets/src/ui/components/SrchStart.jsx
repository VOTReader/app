/* ═══════════════════════════════════════════════════════════════════════
   SrchStart — the search page before anything is typed (2026-12-23)
   ═══════════════════════════════════════════════════════════════════════
   What may be typed, the last few searches, what people look for most, and the doors Search holds besides its words.
   SrchPicks alone is what a search that found nothing offers.
   ═══════════════════════════════════════════════════════════════════════ */

import { UiIcon } from './UiIcon.jsx';
import { SectionLabel } from './UiParts.jsx';

/** Recent searches shown (the store keeps more). */
const RECENTS = 4;

const SIX_HOURS = 6 * 3600000;

/**
 * The ten offered at a moment: seven of the Volumes and three of the Bible, or ten of the side searched. Others take
 * their place at midnight, six, noon and six; each pool goes round in its own order (index.html SRCH_QUICK_PICKS).
 * @param {number} now @param {string} [side] @returns {string[]}
 */
export function picksAt(now, side) {
  const turn = Math.floor((now - new Date(now).getTimezoneOffset() * 60000) / SIX_HOURS);
  const next = (/** @type {string} */ pool, /** @type {number} */ n) => {
    const all = SRCH_QUICK_PICKS[pool].split('|');
    return Array.from({ length: n }, (_, k) => all[(turn * n + k) % all.length]);
  };
  if (side === 'volumes' || side === 'scriptures') return next(side, 10);
  const bible = next('scriptures', 3);
  return next('volumes', 7).flatMap((q, k) => (k % 2 ? [q, bible[(k - 1) / 2]] : [q]));
}

/** "Try one of these". The ten change when the page is opened or come back to, never under a finger. @param {{ side: string, onPick: (q: string) => void }} props */
export function SrchPicks({ side, onPick }) {
  const [now, setNow] = React.useState(Date.now);
  React.useEffect(() => {
    const back = () => { if (!document.hidden) setNow(Date.now()); };
    document.addEventListener('visibilitychange', back);
    return () => document.removeEventListener('visibilitychange', back);
  }, []);
  return (
    <>
      <SectionLabel>Try one of these</SectionLabel>
      <div className="srch-quick-row">
        {picksAt(now, side).map((q) => <button key={q} type="button" className="srch-quick-chip" onClick={() => onPick(q)}>{q}</button>)}
      </div>
    </>
  );
}

/** The recent searches, each with its ✕; a remove asks first, in the list's place (ConfirmStrip). @param {{ recents: string[], setRecents: (r: string[]) => void, onPick: (q: string) => void }} props */
function Recents({ recents, setRecents, onPick }) {
  const [asking, setAsking] = React.useState(/** @type {string | true | null} */ (null));   // the search whose ✕ was tapped; true: all of them
  const g = /** @type {any} */ (window);
  const put = (/** @type {string} */ fn, /** @type {any[]} */ ...args) => { if (typeof g[fn] === 'function') setRecents(g[fn](...args) || []); setAsking(null); };
  return (
    <>
      <SectionLabel aside={asking === null ? 'Clear' : undefined} onAside={() => setAsking(true)} asideLabel="Clear all recent searches">Recent</SectionLabel>
      {asking === true ? (
        <ConfirmStrip question="Clear all recent searches?" yesLabel="Yes, clear" onCancel={() => setAsking(null)} onConfirm={() => put('clearRecentSearches')} />
      ) : asking !== null ? (
        <ConfirmStrip question={'Remove “' + asking + '” from recent searches?'} yesLabel="Yes, remove" onCancel={() => setAsking(null)} onConfirm={() => put('removeRecentSearch', asking)} />
      ) : (
        <div className="ui-group srch-recent">
          {recents.slice(0, RECENTS).map((r) => (
            <div key={r} className="srch-recent-row">
              <button type="button" className="srch-recent-go" onClick={() => onPick(r)}><UiIcon name="clock" size="sm" /><span className="srch-recent-q">{r}</span></button>
              <button type="button" className="srch-chip-remove" aria-label={'Remove recent search ' + r} onClick={() => setAsking(r)}><UiIcon name="x" size="sm" /></button>
            </div>
          ))}
        </div>
      )}
    </>
  );
}

/**
 * @param {{ title: string, side: string, recents: string[], setRecents: (r: string[]) => void, onPick: (q: string) => void, doors: Array<[string, string, (() => void) | null]> }} props
 *   doors: an icon, a name and what it opens (null: not offered)
 */
export function SrchStart({ title, side, recents, setRecents, onPick, doors }) {
  return (
    <>
      <h2 className="sr-only">{title}</h2>
      <p className="srch-hint">A word, a question, half a verse, or a place such as John 3:16.</p>
      {recents.length ? <Recents recents={recents} setRecents={setRecents} onPick={onPick} /> : null}
      <SrchPicks side={side} onPick={onPick} />
      <SectionLabel>Go to</SectionLabel>
      <div className="ui-group srch-goto">
        {doors.map(([icon, name, open]) => (open ? (
          <button key={name} type="button" className="srch-row" onClick={open}>
            <span className="srch-row-ic" aria-hidden="true"><UiIcon name={icon} /></span>
            <span className="srch-row-t">{name}</span><UiIcon name="chev" size="sm" />
          </button>
        ) : null))}
      </div>
    </>
  );
}
