/* ════════════════════════════════════════════════════════════════════════
   Segments — Cluster D (esbuild bundle-d.js)
   ═══════════════════════════════════════════════════════════════════════ */

import { renderTextWithScripRefs } from '../../utils/render-text.jsx';
import { segmentRenderText } from '../../utils/segment-dom-text.js';

export function Segments({ segments, activeFn, onFnClick, onScripClick, onLetterClick, onInAppLink, studyMode: _studyMode, footnotes: _footnotes, highlightText }) {
  const activateOnKey = (event, activate) => {
    if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); activate(); }
  };
  // role="link" activates on Enter ONLY (Space stays free to scroll the page,
  // matching native links + LinkCard); role="button" fn-refs take both keys.
  const activateLinkOnKey = (event, activate) => {
    if (event.key === 'Enter') { event.preventDefault(); activate(); }
  };
  return segments.map((seg, i) => {
    if (seg.t === "fn") {
      // Always render as a gold circled number (Volumes style). Studies
      // and Volumes now use the exact same footnote affordance: tap the
      // number → FootnoteSheet shows scripture text / in-app link /
      // external URL depending on the footnote type.
      return (
        <span
          key={i}
          className={`fn-ref${String(seg.v).length > 1 ? " is-long" : ""}${activeFn === seg.v ? " active" : ""}`}
          data-fn-num={seg.v}
          onClick={() => onFnClick(seg.v)}
          onKeyDown={(e) => activateOnKey(e, () => onFnClick(seg.v))}
          role="button"
          tabIndex={0}
          aria-haspopup="dialog"
          aria-label={`Footnote ${seg.v}`}
          title={`Footnote ${seg.v}`}
        >{seg.v}</span>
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
    if (seg.t === "stanza-break") return <div key={i} className="stanza-break" />;
    // Collision guard: inject a leading space when the previous segment ended with
    // a non-whitespace character and this segment starts with a word char, opening
    // paren/bracket, or opening quote. Avoids false positives before trailing
    // punctuation (commas, periods, etc.) that the fetch script split into segments.
    // Lives in utils/segment-dom-text.js because the read-along extractor has to
    // measure the SAME text domain \u2014 see that file's header for the drift this
    // sharing exists to prevent.
    const v = segmentRenderText(segments, i);
    if (seg.t === "bold-italic") return <React.Fragment key={i}>{renderTextWithScripRefs(v, "bold-italic", onScripClick, highlightText)}</React.Fragment>;
    if (seg.t === "italic") return <React.Fragment key={i}>{renderTextWithScripRefs(v, "italic-text", onScripClick, highlightText)}</React.Fragment>;
    if (seg.t === "caps") return <span key={i} style={{ fontWeight: 600, letterSpacing: '0.03em' }}>{v}</span>;
    return <React.Fragment key={i}>{renderTextWithScripRefs(v, null, onScripClick, highlightText)}</React.Fragment>;
  });
}
