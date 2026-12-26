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
    // Published smaller or larger than the words around it ("A still small voice."), or underlined: its words alone, drawn so. The
    // space the guard below puts before them stays outside, as the published line leaves it; between two underlined runs (a bold word
    // in an underlined passage) the line goes on under it.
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
      // Two tap-through mechanisms:
      //   (a) seg.link { collection, letterTitle } — cross-volume via
      //       openInAppLetter, with back-stack routing + back-hint pill.
      //   (b) seg.letterId + seg.screen — legacy matthew.js path.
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
    // Collision guard: inject a leading space when the previous segment ended with
    // a non-whitespace character and this segment starts with a word char, opening
    // paren/bracket, or opening quote. Avoids false positives before trailing
    // punctuation (commas, periods, etc.) that the fetch script split into segments.
    // Lives in utils/segment-dom-text.js because the read-along extractor has to
    // measure the SAME text domain \u2014 see that file's header for the drift this
    // sharing exists to prevent.
    const v = segmentRenderText(segments, i);
    if (seg.t === "bold-italic") return <React.Fragment key={i}>{renderTextWithScripRefs(v, "bold-italic", onScripClick, highlightText)}</React.Fragment>;
    if (seg.t === "bold") return <React.Fragment key={i}>{renderTextWithScripRefs(v, "bold-text", onScripClick, highlightText)}</React.Fragment>;
    if (seg.t === "italic") return <React.Fragment key={i}>{renderTextWithScripRefs(v, "italic-text", onScripClick, highlightText)}</React.Fragment>;
    if (seg.t === "caps") return <span key={i} style={{ fontWeight: 600, letterSpacing: '0.03em' }}>{v}</span>;
    return <React.Fragment key={i}>{renderTextWithScripRefs(v, null, onScripClick, highlightText)}</React.Fragment>;
  });
}
