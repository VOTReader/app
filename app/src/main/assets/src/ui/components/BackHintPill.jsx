/* ═══════════════════════════════════════════════════════════════════════
   BackHintPill — the "‹ Back to …" pill above a reading view
   ═══════════════════════════════════════════════════════════════════════
   Drawn by LetterView, WtlbEntryView, BibleChapterView and ChapterView (the
   four had the same markup, copied). The pill names where the back goes: a
   tap-through's source letter, or the search results (screen-routes'
   _readerBackHint, search200 UX B1).

   TWO CASES, ONE LABEL (Track D). Since FINAL1 (2026-11-11) the pill is a
   plain row in sentence case ("‹ Back to Matthew 1"); a place's TITLE keeps
   its own span so it can ellipsize, and a destination named by a word
   (`plain`: the results) reads whole in the lead.

   A LETTER'S NAME BEFORE ITS VOLUME'S: where the two do not fit on the line together (a long title, a large Text
   Size) the volume goes and the name stands alone (`WayBackTitle`). It read "Back to Volume Two · Th…" (12-23).

   CHILDREN ride in the row after the pill: the reading views hang their
   MiniTitleBand there, so the band pins under the "Back to" row (B10 item 1).

   PINNED ON THE PAGE A LINK OPENED, AT THE HEAD OF THE PAGES TURNED TO SINCE
   (`turned`, utils/reading-list.js wayAfterTurn). There the way back stays, but
   the row goes up with the page: pinned over every chapter read on from a link
   it was in the way (Corbin's word on "Back to My Notes", ARCHITECTURE 17.18).
   The band then hangs from its own anchor, as on a page with no way back.
   ═══════════════════════════════════════════════════════════════════════ */

import { UiIcon } from './UiIcon.jsx';

/** The page the way back leads to, as its pill shows it. @param {{ title: string, volumeLabel?: string | null }} props */
export function WayBackTitle({ title, volumeLabel }) {
  if (!volumeLabel) return <span className="back-hint-title">{title}</span>;
  return <span className="back-hint-title is-pair"><span>{volumeLabel + ' · '}</span><span>{title}</span></span>;
}

/**
 * @param {{ backHint: { title: string, volumeLabel?: string | null, plain?: boolean, turned?: boolean } | null | undefined,
 *   onClick: () => void, children?: import('react').ReactNode }} props
 */
export function BackHintPill({ backHint, onClick, children }) {
  if (!backHint) return null;
  const place = backHint.volumeLabel ? backHint.volumeLabel + ' · ' + backHint.title : backHint.title;
  const pill = (
    <button className="back-hint-pill" onClick={onClick} aria-label={'Back to ' + place}>
      {backHint.plain
        ? <span className="back-hint-lead"><UiIcon name="back" size="sm" className="back-hint-arrow" />Back to {place}</span>
        : <><span className="back-hint-lead"><UiIcon name="back" size="sm" className="back-hint-arrow" />Back to</span>{' '}
          <WayBackTitle title={backHint.title} volumeLabel={backHint.volumeLabel} /></>}
    </button>
  );
  if (backHint.turned) return <><div className="back-hint-row at-head">{pill}</div>{children ? <div className="mini-title-anchor">{children}</div> : null}</>;
  return <div className="back-hint-row">{pill}{children}</div>;
}
