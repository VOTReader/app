/* "‹ Back to …" above a reading view: a link's source, or the search results (screen-routes' _readerBackHint). A
   place's TITLE has a span of its own, to be cut; `plain`: a word, whole in the lead. Where a letter's name and its
   volume's don't fit together, the volume goes (`WayBackTitle`).
   Children ride in the row after it: the MiniTitleBand, so that it pins under this row.
   Pinned on the page a link opened; on pages turned to since (`turned`, utils/reading-list.js wayAfterTurn) it scrolls
   away with the page (the owner's choice), and the band hangs from its own anchor. */

import { UiIcon } from './UiIcon.jsx';

/** "‹ Back to" and the page the way back leads to, as its pill shows it. @param {{ title: string, volumeLabel?: string | null }} props */
export function WayBackTitle({ title, volumeLabel }) {
  return (
    <>
      <UiIcon name="back" size="sm" className="back-hint-arrow" />
      <span className="back-hint-words">
        <span className="back-hint-lead">Back to</span>{' '}
        {volumeLabel
          ? <span className="back-hint-title is-pair"><span>{volumeLabel + ' · '}</span><span>{title}</span></span>
          : <span className="back-hint-title">{title}</span>}
      </span>
    </>
  );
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
        ? <><UiIcon name="back" size="sm" className="back-hint-arrow" /><span className="back-hint-lead">Back to {place}</span></>
        : <WayBackTitle title={backHint.title} volumeLabel={backHint.volumeLabel} />}
    </button>
  );
  if (backHint.turned) return <><div className="back-hint-row at-head">{pill}</div>{children ? <div className="mini-title-anchor">{children}</div> : null}</>;
  return <div className="back-hint-row">{pill}{children}</div>;
}
