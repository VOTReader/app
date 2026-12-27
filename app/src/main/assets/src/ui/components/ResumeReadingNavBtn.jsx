/* ═══════════════════════════════════════════════════════════════════════
   ResumeReadingNavBtn — Cluster D (esbuild bundle-d.js)
   ═══════════════════════════════════════════════════════════════════════
   Settings > Reading > "Continue button": a button in the top bar of the
   contents pages that goes on with what was read last. Off unless he turns
   it on. Its picture is text lines with a pointer at one: his place, not a
   bookmark (Corbin, 2026-09-11: "You shouldn't have the same icon for two
   different features").

   ReadingDotContext is given by ReadingChromeProvider:
     screen   — the page on show
     enabled  — the switch is on and there is something to go on with
     onGo     — opens it, fresh each render
     name     — its name, and so the button's ("Continue reading: Genesis 1")
   ═══════════════════════════════════════════════════════════════════════ */

import { sectionOf } from '../../utils/app-sections.js';

export const ReadingDotContext = React.createContext(null);

/** On the contents pages of the Read tab: not where he is reading, nor on the pages of the other tabs. */
export function ResumeReadingNavBtn() {
  const ctx = React.useContext(ReadingDotContext);
  if (!ctx || !ctx.enabled || sectionOf(ctx.screen).tab !== 'read') return null;
  return (
    <button
      type="button"
      className="bar-action reading-dot-nav"
      onClick={ctx.onGo}
      title={'Continue reading' + (ctx.name ? ' ' + ctx.name : '')}
      aria-label={'Continue reading' + (ctx.name ? ': ' + ctx.name : '')}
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
