/* ════════════════════════════════════════════════════════════════════════
   Segments — Cluster D (esbuild bundle-d.js)
   ═══════════════════════════════════════════════════════════════════════ */

import { renderTextWithScripRefs } from '../../utils/render-text.jsx';
import { segmentRenderText } from '../../utils/segment-dom-text.js';

/** Segments that are not running words, and never take the guard's space (utils/segment-dom-text.js segmentsDomPieces). */
const NOT_WORDS = /^(?:fn|letter-link|stanza-break)$/;

export function Segments({ segments, onFnClick, onScripClick, onLetterClick, onInAppLink, highlightText }) {
  const activateOnKey = (event, activate) => {
    if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); activate(); }
  };
  // role="link" activates on Enter ONLY (Space stays free to scroll the page,
  // matching native links + LinkCard); role="button" fn-refs take both keys.
  const activateLinkOnKey = (event, activate) => {
    if (event.key === 'Enter') { event.preventDefault(); activate(); }
  };
  return segments.map((seg, i) => {
    // Published smaller, larger or underlined. The space put before it below stays outside; between two underlined runs
    // the line goes on under it.
    const { size, u, ...plain } = seg;
    if (size || u) {
      const gap = !NOT_WORDS.test(seg.t) && segmentRenderText(segments, i) !== (seg.v || '') ? ' ' : null, on = u && i > 0 && segments[i - 1].u;
      const words = Segments({ segments: [plain], onFnClick, onScripClick, onLetterClick, onInAppLink, highlightText });
      const sized = size ? <span className={'seg-' + size}>{words}</span> : words;
      return <React.Fragment key={i}>{on ? null : gap}{u ? <u>{on ? gap : null}{sized}</u> : sized}</React.Fragment>;
    }
    if (seg.t === "fn") {
      // A raised gold number, the same in a letter and in a study; its note opens in the card (NoteCard.jsx), which
      // lights it while it is open (data-note-open).
      return (
        <span
          key={i}
          className="fn-ref"
          data-fn-num={seg.v}
          onClick={() => onFnClick(seg.v)}
          onKeyDown={(e) => activateOnKey(e, () => onFnClick(seg.v))}
          role="button"
          tabIndex={0}
          aria-haspopup="dialog"
          aria-label={`Footnote ${seg.v}`}
          title={`Footnote ${seg.v}`}
        >{seg.v}<i className="fn-tap" aria-hidden="true" /></span>
      );
    }
    if (seg.t === "letter-link") {
      // seg.link { collection, letterTitle } goes by openInAppLetter, with the way back; seg.letterId + seg.screen is
      // matthew.js's old way.
      if (seg.link && onInAppLink) {
        return (
          <span key={i} className="letter-link-ref" role="link" tabIndex={0} onClick={() => onInAppLink(seg.link)} onKeyDown={(e) => activateLinkOnKey(e, () => onInAppLink(seg.link))}>{seg.label}</span>
        );
      }
      return (
        <span key={i} className="letter-link-ref" role="link" tabIndex={0} onClick={() => onLetterClick && onLetterClick(seg.letterId, seg.screen)} onKeyDown={(e) => activateLinkOnKey(e, () => onLetterClick && onLetterClick(seg.letterId, seg.screen))}>{seg.label}</span>
      );
    }
    // A poem's stanza-break is a line of its own. In a paragraph it stands behind a line break ("\n") and makes that an empty line.
    if (seg.t === "stanza-break") return i ? <br key={i} /> : <div key={i} className="stanza-break" />;
    // A space where the data's pieces lack one: after a character that is no space, before a word, an opening bracket
    // or quote; not before a comma or a period.
    // In utils/segment-dom-text.js, as the read-along measures the SAME text.
    const v = segmentRenderText(segments, i);
    if (seg.t === "bold-italic") return <React.Fragment key={i}>{renderTextWithScripRefs(v, "bold-italic", onScripClick, highlightText)}</React.Fragment>;
    if (seg.t === "bold") return <React.Fragment key={i}>{renderTextWithScripRefs(v, "bold-text", onScripClick, highlightText)}</React.Fragment>;
    if (seg.t === "italic") return <React.Fragment key={i}>{renderTextWithScripRefs(v, "italic-text", onScripClick, highlightText)}</React.Fragment>;
    if (seg.t === "caps") return <span key={i} style={{ fontWeight: 600, letterSpacing: '0.03em' }}>{v}</span>;
    return <React.Fragment key={i}>{renderTextWithScripRefs(v, null, onScripClick, highlightText)}</React.Fragment>;
  });
}
