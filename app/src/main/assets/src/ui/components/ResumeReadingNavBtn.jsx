/* ═══════════════════════════════════════════════════════════════════════
   ResumeReadingNavBtn — Cluster D (esbuild bundle-d.js)
   ═══════════════════════════════════════════════════════════════════════
   Settings > Reading > "Continue button": a button in the top bar of the
   contents pages that goes on with what was read last. Off unless he turns
   it on. Its picture is text lines with a pointer at one: his place, not a
   bookmark (Corbin, 2026-09-11: "You shouldn't have the same icon for two
   different features").

   ReadingDotContext is given by App() (ReadingChromeProvider):
     screen   — the page on show
     enabled  — the switch is on and something has been read
     onGo     — goToLastRead (use-reading-position-nav), fresh each render
     place    — where onGo goes, tab-shaped (lastReadPlace): it names the
                button ("Continue reading: Genesis 1")
   ═══════════════════════════════════════════════════════════════════════ */

import { describeTab } from '../../utils/tabs.js';
import { sectionOf } from '../../utils/app-sections.js';

export const ReadingDotContext = React.createContext(null);

/** "Genesis 1", a letter's title, a study chapter's title; '' when the place is unknown or its corpus not loaded. */
function placeName(place) {
  if (!place) return '';
  try {
    const d = describeTab(place);
    return d && d.resolved ? String(d.title) : '';
  } catch (_e) { return ''; }   // a nav button never breaks on a place it cannot name
}

/** On the contents pages of the Read tab: not where he is reading, nor on the pages of the other tabs. */
export function ResumeReadingNavBtn() {
  const ctx = React.useContext(ReadingDotContext);
  if (!ctx || !ctx.enabled || sectionOf(ctx.screen).tab !== 'read') return null;
  const where = placeName(ctx.place);
  return (
    <button
      type="button"
      className="bar-action reading-dot-nav"
      onClick={ctx.onGo}
      title={'Continue reading' + (where ? ' ' + where : '')}
      aria-label={'Continue reading' + (where ? ': ' + where : '')}
    >
      <svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round">
        <path d="M11 5h10" opacity="0.5" />
        <path d="M11 12h10" />
        <path d="M11 19h7" opacity="0.5" />
        <path d="M2.5 7.5l6 4.5-6 4.5z" fill="currentColor" stroke="none" />
      </svg>
    </button>
  );
}
