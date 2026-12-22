/* ═══════════════════════════════════════════════════════════════════════
   scripture-web/panels — Cluster F (bundle-d)

   The small DOM pieces the Scripture Web lays over its canvases: the hover
   chip (TipChip), the how-to-read guide, the empty-web notice, the
   load-error panel and the colour key (legendFor). Moved out of
   ScriptureWebScreen (F0, 2026-10-18). The chooser, the Nearby list and
   the detail sheet that lived here became the one docked panel
   (web-panel.jsx, w3). The words come from utils/scripture-web/describe.js;
   the screen decides when each is open.

   useFocusTrap is the app's free-global hook (bundle-d's pattern): the
   guide keeps Tab inside and hands focus back on close.
   ═══════════════════════════════════════════════════════════════════════ */

import { connectionTitle, arcLine, endpointLabel, plural, WEB_CREDIT, loadErrorWords, myWebLegendWords } from '../../utils/scripture-web/describe.js';
import { LINK_KIND_NAMES } from '../../utils/scripture-web/palette.js';
import { ink } from '../../utils/scripture-web/sw-ink.js';
import { UiIcon } from '../components/UiIcon.jsx';

/** The hover chip, inside the view (which an open panel narrows). */
export function TipChip({ info, viewport }) {
  const s = info.info;
  const width = viewport && viewport.DPR ? viewport.W / viewport.DPR : 800;
  const height = viewport && viewport.DPR ? viewport.H / viewport.DPR : 600;
  const style = {
    left: Math.max(8, Math.min(info.x + 16, width - 308)) + 'px',
    top: Math.max(8, Math.min(info.y + 16, height - 138)) + 'px',
  };
  return (
    <div className="sw-tip" style={style} aria-hidden="true"
      data-verse={s.kind === 'underlay' ? s.verse : undefined} data-vot={s.kind === 'underlay' ? s.vot : undefined}>
      {s.kind === 'arc' && (
        <React.Fragment>
          {/* the panel's words (spec 4.6): "A ↔ B", then votes and distance, no "weight" */}
          <div className="sw-tip-eyebrow">Connection</div>
          <div className="sw-tip-ref">{connectionTitle(s)}</div>
          <div className="sw-tip-meta">{arcLine(s)}</div>
        </React.Fragment>
      )}
      {s.kind === 'link' && (
        <React.Fragment>
          <div className="sw-tip-eyebrow">Your link</div>
          <div className="sw-tip-ref">{endpointLabel(s.source)}</div>
          <div className="sw-tip-arrow">↕</div>
          <div className="sw-tip-ref sw-tip-ref-alt">{endpointLabel(s.target)}</div>
          <div className="sw-tip-meta">{LINK_KIND_NAMES[s.joins]}</div>
        </React.Fragment>
      )}
      {s.kind === 'underlay' && (
        <React.Fragment>
          <div className="sw-tip-eyebrow">Timothy&rsquo;s note</div>
          <div className="sw-tip-ref">{s.source.label}</div>
          <div className="sw-tip-arrow">↕</div>
          <div className="sw-tip-ref sw-tip-ref-alt">{s.target ? endpointLabel(s.target) : 'A passage in the Volumes'}</div>
          <div className="sw-tip-meta">{s.sourceName ? s.sourceName + ' \u00b7 ' + s.joins : s.joins}</div>
        </React.Fragment>
      )}
      {s.kind === 'chapter' && (
        <React.Fragment>
          <div className="sw-tip-eyebrow">Chapter</div>
          <div className="sw-tip-ref">{s.book.title} {s.chapter}</div>
          <div className="sw-tip-meta">{plural(s.verses, 'verse', 'verses')} · {plural(s.connections, 'connection', 'connections')}</div>
        </React.Fragment>
      )}
      {s.kind === 'verse' && (
        <React.Fragment>
          <div className="sw-tip-eyebrow">Verse</div>
          <div className="sw-tip-ref">{s.ref.label}</div>
          <div className="sw-tip-meta">{plural(s.connections, 'connection', 'connections')}</div>
        </React.Fragment>
      )}
      {s.kind === 'bundle' && (
        <React.Fragment>
          <div className="sw-tip-eyebrow">Bundle</div>
          <div className="sw-tip-ref">{s.label}</div>
          <div className="sw-tip-meta">{plural(s.connections, 'connection converges', 'connections converge')} here · tap to open</div>
        </React.Fragment>
      )}
    </div>
  );
}

/**
 * The first visit's one line over the web: what a thread is, and what to do. More opens the
 * how-to-read card.
 * @param {{ onMore: () => void, onClose: () => void }} p
 */
export function FirstLine({ onMore, onClose }) {
  return (
    <div className="sw-first-line" role="status">
      <span className="sw-first-words">Each thread joins two verses. Tap one to read them.</span>
      <button type="button" className="sw-first-more" onClick={onMore} aria-label="More on how to read this web">More</button>
      <button type="button" className="sw-first-close" onClick={onClose} aria-label="Close this line">
        <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18" /></svg>
      </button>
    </div>
  );
}

/** The how-to-read card (landing 13). A modal dialog, so it keeps a trap:
 * focus in on open, Tab kept inside, focus handed back to where the reader
 * was (the ? button) on close. Escape and Back close it through
 * closeTopOverlay, the same as the docked panel. */
/** "How to read this web": seven short lines, eight with the go-to, each pointing at something the
 * screen has (digest items 22, 23; the count numbers, the bold names, the zoom to the words, Filters,
 * the held name and My Web added 2026-10-23, ideas audit A10.1). The "+" button, the ruler on the left and the bar that
 * jumped are gone, so the card no longer names them; the legend says what the colours are, and the
 * first line what an arch's height is (C22, w3 review).
 * The credit is the legend's alone (Corbin, 2026-10-29: one small spot). `canSearch`: the go-to's button is there.
 * `mode` 'personal' (w4): My Web's own four lines, its two rails, the reader's links and
 * Timothy's notes as the legend names them, a tap, and the rails' Reset buttons; the canon's
 * card told of votes and gold ticks My Web does not draw. */
export function HowToReadGuide({ onClose, mode, home, about = false }) {
  // where focus was as it opened: on a first visit it opens itself with focus nowhere (<body>), and
  // closing it handed the keyboard back there, where the web's keys do not reach (w4 focus hunt);
  // then home (the web's root) takes it
  const openedFrom = React.useRef(typeof document !== 'undefined' ? document.activeElement : null);
  const trapRef = useFocusTrap(true, {
    returnFocus: () => {
      const from = openedFrom.current;
      return (!from || from === document.body) && typeof home === 'function' ? home() : null;
    },
  });
  const words = myWebLegendWords();
  return (
    <div className="sw-guide" ref={trapRef} role="dialog" aria-modal="true" aria-labelledby="sw-guide-title">
      {/* the words in a document (w4): the root's role="application" stops a screen reader's
          virtual cursor, a document turns it back on; Got it stays a control after it */}
      <div role="document">
        <div className="sw-guide-title" id="sw-guide-title">{about ? 'About the data' : 'How to read this web'}</div>
        {/* WA4 (w-guide): four plain points, each with its icon; the lines sit between the title and Got it
            (guide-sky-direction.test.js reads them there). `about` (the ⋯ menu's About the data): whose data it is. */}
        {about ? (
          <ul className="sw-guide-list">
            <li className="sw-guide-pt"><span className="sw-guide-ic"><UiIcon name="info" /></span>
              <span>The threads are the cross-references of <b>OpenBible.info</b>, shared under Creative Commons Attribution (CC-BY). The gold ticks and the Volumes&rsquo; citations come from the letters themselves.</span></li>
          </ul>
        ) : mode === 'personal' ? (
          <ul className="sw-guide-list">
            <li className="sw-guide-pt"><span className="sw-guide-ic"><UiIcon name="book" /></span><span><b>The Volumes</b> run along the top, the Bible along the bottom. Drag or pinch either one.</span></li>
            <li className="sw-guide-pt"><span className="sw-guide-ic"><UiIcon name="link" /></span><span>The lines are {words.yours} and {words.timothy}; the key tells them apart.</span></li>
            <li className="sw-guide-pt"><span className="sw-guide-ic"><UiIcon name="web" /></span><span><b>Tap a line</b> to read both ends.</span></li>
            <li className="sw-guide-pt"><span className="sw-guide-ic"><UiIcon name="reset" /></span><span><b>Reset Volumes</b> and <b>Reset Bible</b> bring a rail back.</span></li>
          </ul>
        ) : (
          <ul className="sw-guide-list">
            <li className="sw-guide-pt"><span className="sw-guide-ic"><UiIcon name="web" /></span><span><b>Each thread joins two verses.</b> The farther apart they sit in the Bible, the taller the arch.</span></li>
            <li className="sw-guide-pt"><span className="sw-guide-ic"><UiIcon name="link" /></span><span><b>Tap a thread</b> to read both ends. A number marks threads that meet: tap it to fan them out.</span></li>
            <li className="sw-guide-pt"><span className="sw-guide-ic"><UiIcon name="plus" /></span><span><b>Zoom with + and &minus;</b>, or pinch, down to each verse&rsquo;s words. Drag to move, drag down to look higher.</span></li>
            <li className="sw-guide-pt"><span className="sw-guide-ic"><UiIcon name="book" /></span><span><b>Bold names</b> are the major books. A gold tick marks a verse the Volumes cite.</span></li>
          </ul>
        )}
      </div>
      <div className="sw-guide-foot">
        {about ? <span /> : <span className="sw-guide-again">Find this again under &#x22EF;</span>}
        <button type="button" className="sw-btn sw-guide-close" onClick={onClose}>{about ? 'Done' : 'Got it'}</button>
      </div>
    </div>
  );
}

/**
 * @param {string} mode @param {string} [credit]
 * @param {any[] | null} [chips]  the canon's key as filter chips (web-filters.legendChips), in place
 *   of the plain key: the same cues, tappable
 */
export function legendFor(mode, credit, chips) {
  // The key names only what the web draws (digest item 22): the chapter-length bars' key left
  // with the spec's legend, which has none, and My Web never drew bars.
  // My Web (w3, r2-05): two families, named as the picture names them,
  // Timothy's notes then the reader's links; one line of each family's ink.
  // Then the credit, as the canon's legend ends (w4): r2-05 draws it there,
  // My Web's Bible rail is the graph asset's own, and the CC-BY credit stays
  // on screen wherever the web is (a licence obligation; through w3 My Web
  // had none, on the reading that it drew none of that data).
  if (mode === 'personal') {
    const words = myWebLegendWords();
    return [
      <span className="sw-key" key="timothy">
        <i className="sw-key-line" style={{ background: ink('myWebFootnote').hex }} aria-hidden="true" />
        {words.timothy}
      </span>,
      <span className="sw-key" key="yours">
        <i className="sw-key-line" style={{ background: ink('myWebReader').hex }} aria-hidden="true" />
        {words.yours}
      </span>,
      <span className="sw-credit" key="credit">{credit || WEB_CREDIT}</span>,
    ];
  }
  // Distance is the only colour law the screen offers (Corbin, 2026-09-10:
  // "leave distance as only option, it looks best anyway"); the renderer has
  // no other. Then the two marks it paints over the threads (Q1 a: the Volumes
  // are always on): a verse the Volumes cite carries a gold tick under the
  // baseline, a prophecy's fulfilment is the pale thread on top. Last, the
  // credit the OpenBible.info data is owed (Q5), on the same line: it is never
  // a line of its own on the canvas (round 3), so it can never print over the
  // book labels. My Web's legend ends on it too (w4, above). A phone's key is
  // one line (w4): the ramp's far end is "far" there (app.css shows one of the
  // two words). With the filters (web-filters.jsx) the cues are their chips, the credit after them.
  if (chips) return [...chips, <span className="sw-credit" key="credit">{credit || WEB_CREDIT}</span>];
  return [
    <span className="sw-key sw-key-ramp" key="ramp">
      <span>nearby</span><i className="sw-key-gradient" aria-hidden="true" />
      <span className="sw-key-long">across the canon</span><span className="sw-key-short">far</span>
    </span>,
    <span className="sw-key" key="cited"><i className="sw-key-tick" aria-hidden="true" />cited in the Volumes</span>,
    <span className="sw-key" key="prophecy"><i className="sw-key-arc" aria-hidden="true" />prophecy fulfilled</span>,
    <span className="sw-credit" key="credit">{credit || WEB_CREDIT}</span>,
  ];
}

/** The empty-web notice on a My Web with no links yet: what to do, a close the screen's dismissEmpty
 * remembers, and (WA6, w-mine0) Start reading, which leaves the web for the reading it came from. */
export function EmptyWebNotice({ onDismiss, onStart }) {
  return (
    <div className="sw-empty">
      <div className="sw-empty-in">
        <span className="sw-empty-mark" aria-hidden="true"><UiIcon name="link" /></span>
        <div>
          <div className="sw-empty-title">Your web is still being woven</div>
          {/* the faint threads behind the card are Timothy's notes: it stays small and inert but for its buttons */}
          <div className="sw-empty-body">
            Select text anywhere in the app, tap Link, and pick where it goes. It shows here as a gold thread.
            {/* a short landscape screen leaves this second sentence out (app.css, landscape and max-height 480px) */}
            <span className="sw-empty-more"> The faint threads are Timothy&rsquo;s notes, the Volumes&rsquo; own citations.</span>
          </div>
        </div>
      </div>
      {onStart ? (
        <div className="sw-empty-foot">
          <button type="button" className="sw-empty-go" onClick={onStart}>Start reading</button>
        </div>
      ) : null}
      <button type="button" className="sw-empty-close" aria-label="Dismiss" onClick={onDismiss}>
        <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true">
          <path d="M6 6l12 12M18 6L6 18" />
        </svg>
      </button>
    </div>
  );
}

/**
 * The panel a failed load (or a renderer that threw) shows, with Try again.
 * A render helper rather than a component, on purpose: the screen returns
 * its element as its root, so the root stays the same `div` type across
 * the error and the web, exactly as when this markup was inline.
 * @param {string} message
 * @param {() => void} onRetry
 */
export function loadErrorPanel(message, onRetry, onBack, compact = false) {
  // It replaces the whole screen, topbar and all, so it carries its own Back (item 24) where the
  // topbar's sits. It says it once, in plain words (w4): the raw message beneath them only said
  // them again, or said them in a programmer's words, so it rides on data-detail for a bug report.
  // `compact` is the screen's own (use-panel-layout): on a phone its Back is the topbar's 40 px, so
  // Back keeps its size when the loader gives way to the error (w4 review).
  return (
    <div className={'sw-fallback' + (compact ? ' sw-compact' : '')} data-detail={message || undefined}>
      <button type="button" className="sw-btn sw-btn-icon sw-fallback-back" onClick={onBack} aria-label="Back">
        <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="1.5" aria-hidden="true"><path d="M15 18l-6-6 6-6" /></svg>
      </button>
      <div className="sw-fallback-title">The Scripture Web couldn’t load.</div>
      <div className="sw-fallback-body">{loadErrorWords(message)}</div>
      <button type="button" className="sw-btn" onClick={onRetry}>Try again</button>
    </div>
  );
}
