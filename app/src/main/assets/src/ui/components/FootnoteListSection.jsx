/* ═══════════════════════════════════════════════════════════════════════
   FootnoteListSection — Cluster D (esbuild bundle-d.js)
   ═══════════════════════════════════════════════════════════════════════ */

import { scrollBehavior } from '../../utils/reduced-motion.js';
import { sheetReference } from '../../utils/passage-copy.js';
import { _fnTextRedundantWithLink } from './VerseWithNumbers.jsx';
import { WebDoorButton } from './footnote-web-door.jsx';
import { FootnoteNoteText } from './FootnoteNoteText.jsx';
import { inAppLinkForTitle, openInAppPage, footnoteInAppLink } from './FootnoteSheet.jsx';
import { inAppTitleForUrl } from '../../utils/footnote-note.js';

export function FootnoteListSection({ footnotes, nkjv, onInAppLink, onGoToRef, onRef = null }) {
  const entries = Object.entries(footnotes);
  if (entries.length === 0) return null;
  const scrollToBubble = (num, from) => {
    // Find the first in-body bubble matching this footnote number and scroll it into view: on this page, as the
    // pages before and after it are in the document too, with numbers of their own.
    try {
      const el = (from.closest('.screen-scroll') || document).querySelector(`.fn-ref[data-fn-num="${num}"]`);
      if (el) el.scrollIntoView({ behavior: scrollBehavior(), block: 'center' });
    } catch (_e) { /* DOM access — element may not exist or API unsupported */ }
  };
  return (
    <div className="footnote-list">
      <div className="footnote-list-header" role="heading" aria-level={2}>Footnotes</div>
      {/* W2d r-end: the notes sit in one card under the label. */}
      <div className="footnote-list-card">
      {entries.map(([num, fn]) => (
        // The card takes a pointer tap anywhere; the keyboard and screen-reader
        // control is the number. The card is not role=button itself: its Go to
        // Scripture / Read more / link buttons would be presentational children
        // of a button, which TalkBack and VoiceOver flatten away (axe
        // nested-interactive). The card's focus ring follows the number (app.css).
        <div
          key={num}
          id={`fn-item-${num}`}
          className="footnote-list-item"
          onClick={(e) => scrollToBubble(num, e.currentTarget)}
          title={`Jump back to footnote ${num} in the body`}
        >
          <div
            className="footnote-list-num"
            role="button"
            tabIndex={0}
            aria-label={`Jump back to footnote ${num} in the body`}
            onKeyDown={(e) => {
              if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); scrollToBubble(num, e.currentTarget); }
            }}
          >{num}{"."}</div>
          {/* A scripture footnote's verse, copied, names itself (utils/passage-copy.js). */}
          <div data-copy-ref={fn.type === "scripture" ? sheetReference(fn.ref) : undefined}>
            {fn.type === "scripture" ? (
              <>
                <span className="footnote-list-ref">{fn.ref}</span>
                {(() => {
                  // SC5: fall back to the global BOOKS corpus when the letter's
                  // own nkjv dict doesn't carry the ref (data gate is a backstop).
                  const v = nkjv[fn.ref] || lookupVersesFromBooks(fn.ref);
                  return v ? <ExpandableVerse text={v} refStr={fn.ref} /> :
                    <span className="footnote-list-missing">{" — verse text not available"}</span>;
                })()}
                {/* intuit-fix #61: one line of two small links, not two full-width cards that repeat the ref above */}
                <div className="footnote-list-acts">
                {typeof GoToRefButton !== 'undefined' && onGoToRef && (
                  // The in-body footnote LIST was the one scripture surface with
                  // no go-to-scripture affordance — the same GoToRefButton the
                  // footnote SHEET mounts, so a compound cite splits here too.
                  // The list item is itself role=button (scroll back to the
                  // bubble); swallow the click so the two don't fight.
                  <span onClick={(e) => e.stopPropagation()}>
                    <GoToRefButton refStr={fn.ref} onGo={onGoToRef} compact />
                  </span>
                )}
                {/* and the sheet's other door: the web opens on this verse (ideas audit s14.5) */}
                <WebDoorButton fn={fn} compact />
                </div>
                {fn.seeAlso && (
                  <div className="footnote-list-also">
                    <span className="footnote-list-also-label">Also see:</span>
                    {/* the door below already names the letter: the label only when it says something else */}
                    {fn.seeAlso.label && fn.seeAlso.label !== fn.seeAlso.letterTitle
                      ? <span className="footnote-list-also-title">{fn.seeAlso.label}</span> : null}
                    <InAppLinkButton compact={true} link={{ collection: fn.seeAlso.collection, letterTitle: fn.seeAlso.letterTitle, excerpt: fn.seeAlso.excerpt }} onActivate={onInAppLink} />
                  </div>
                )}
              </>
            ) : (
              <>
                {fn.text && !(fn.link && _fnTextRedundantWithLink(fn.text, fn.link)) && (
                  <span className="footnote-list-note-text">
                    {/* share-fn: its markers, references and source letter are followable, as in the sheet */}
                    <FootnoteNoteText
                      text={fn.text}
                      onRef={onRef}
                      onLetter={onInAppLink ? (title, excerpt) => { const l = inAppLinkForTitle(title); if (l) onInAppLink(excerpt ? { ...l, excerpt } : l); } : null}
                      canOpenLetter={(title) => !!inAppLinkForTitle(title)}
                    />
                    {fn.link && " "}
                  </span>
                )}
                {fn.link && <InAppLinkButton compact={true} link={footnoteInAppLink(fn)} onActivate={onInAppLink} />}
                {(() => {
                  // share-fn: a web link to a page the app has (an Answers topic, a letter) opens it here.
                  const page = !fn.link && fn.url && onInAppLink ? inAppTitleForUrl(fn.url) : null;
                  const link = page ? (inAppLinkForTitle(page.title, page.answers, page.part) || (page.answers ? { letterTitle: page.title, answers: true } : null)) : null;
                  return page && link ? <InAppLinkButton compact={true} link={link} onActivate={() => openInAppPage(page, fn.url, onInAppLink)} /> : null;
                })()}
                {fn.url && !(fn.link && inAppTitleForUrl(fn.url)) && <span className={(fn.link || fn.text) ? "footnote-list-url-extra" : "footnote-list-note-text"}><a href={fn.url} target="_blank" rel="noopener noreferrer" className="fn-link" onClick={(e) => e.stopPropagation()}>{(fn.link || fn.text) ? "Open external link" : fn.url}</a></span>}
                {!fn.text && !fn.link && !fn.url && <span className="footnote-list-missing">(no content attached)</span>}
              </>
            )}
          </div>
        </div>
      ))}
      </div>
    </div>
  );

};
/* ═══════════════════════════════════════════════════════════════
   MATTHEW / BIBLE READER COMPONENTS
   (ThemeBtn, ModeToggle, InlineNotes, StudyPanels,
    BookSelector, ChapterIndex, ChapterView)
═══════════════════════════════════════════════════════════════ */
/* ═══════════════════════════════════════════════════════════════
   MODE TOGGLE
═══════════════════════════════════════════════════════════════ */
/* ThemeBtn → extracted to src/ui/components/ThemeBtn.js */

/* ── Global Home button. Calls window.__goHome which App sets on mount. ── */
/* HomeBtn → extracted to src/ui/components/HomeBtn.js */

/* Insets: MainActivity's injectInsets() writes --inset-top / --inset-bottom on the root itself
   (the old window.__setInsets bridge had no caller left; removed, id-datasafe 268). */
