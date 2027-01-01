/* The small DOM pieces the Scripture Web lays over its canvases. The screen decides when each is open. */

import { connectionTitle, arcLine, plural, connectionsText, WEB_CREDIT, loadErrorWords, myWebLegendWords } from '../../utils/scripture-web/describe.js';
import { endpointLabel } from '../../utils/scripture-web/places.js';
import { LINK_KIND_NAMES } from '../../utils/scripture-web/palette.js';
import { ink } from '../../utils/scripture-web/sw-ink.js';
import { IconFrame, UiIcon } from '../components/UiIcon.jsx';
import { Glyph } from './Glyph.jsx';
import { chapterName } from '../../utils/chapter-name.js';

/**
 * What the chip says of a thing: what it is, its name, the other end of a link or a note, and the line under them.
 * @param {any} s @returns {any[]}
 */
export const tipWords = (s) => (s.kind === 'arc' ? ['Connection', connectionTitle(s), '', arcLine(s)]
  : s.kind === 'link' ? ['Your link', endpointLabel(s.source), endpointLabel(s.target), LINK_KIND_NAMES[s.joins]]
  : s.kind === 'underlay' ? ['Timothy\u2019s note', s.source.label, s.target ? endpointLabel(s.target) : 'A passage in the Volumes',
    (s.sourceName ? s.sourceName + ' \u00b7 ' : '') + s.joins]
  : s.kind === 'chapter' ? ['Chapter', chapterName(s.book.title, s.chapter), '',
    plural(s.verses, 'verse', 'verses') + ' \u00b7 ' + connectionsText(s.connections, s.of)]
  : s.kind === 'verse' ? ['Verse', s.ref.label, '', connectionsText(s.connections, s.of)]
  : ['', s.title, '', s.collectionName]);

/** The hover chip, inside the view (which an open panel narrows). */
export function TipChip({ info, viewport }) {
  const s = info.info;
  const width = viewport && viewport.DPR ? viewport.W / viewport.DPR : 800;
  const height = viewport && viewport.DPR ? viewport.H / viewport.DPR : 600;
  // under the pointer, and over it in the lower half: there is room for all its lines either way
  const style = {
    left: Math.max(8, Math.min(info.x + 16, width - 308)) + 'px',
    ...(info.y > height / 2 ? { bottom: `calc(100% - ${info.y - 16}px)` } : { top: info.y + 16 + 'px' }),
  };
  const [what, name, other, line] = tipWords(s);
  return (
    <div className="sw-tip" style={style} aria-hidden="true"
      data-verse={s.kind === 'underlay' ? s.verse : undefined} data-vot={s.kind === 'underlay' ? s.vot : undefined}>
      {what ? <div className="sw-tip-eyebrow">{what}</div> : null}
      <div className="sw-tip-ref">{name}</div>
      {other ? <><div className="sw-tip-arrow">↕</div><div className="sw-tip-ref sw-tip-ref-alt">{other}</div></> : null}
      {line ? <div className="sw-tip-meta">{line}</div> : null}
    </div>
  );
}

/**
 * One line over the web for a reader new to it, and nothing else in the way: what a thread is, or on a My Web with no
 * links yet (`mine`) how one is made. More opens the how-to-read card.
 * @param {{ onMore: () => void, onClose: () => void, mine?: boolean }} p
 */
export function FirstLine({ onMore, onClose, mine = false }) {
  return (
    <div className={'sw-first-line' + (mine ? ' sw-mine-line' : '')} role="status">
      <span className="sw-first-words">{mine ? 'Select words anywhere in the app and tap Link. The thread shows here in gold.'
        : 'Each thread joins two verses. Tap one to read them.'}</span>
      <button type="button" className="sw-first-more" onClick={onMore} aria-label="More on how to read this web">More</button>
      <button type="button" className="sw-first-close" onClick={onClose} aria-label="Close this hint">
        <Glyph size={16} d="M6 6l12 12M18 6L6 18" />
      </button>
    </div>
  );
}

/** One of the card's points: its icon and its words. @param {{ icon: string, children?: any }} p */
const Point = ({ icon, children }) => (
  <li className="sw-guide-pt"><span className="sw-guide-ic"><UiIcon name={icon} /></span><span>{children}</span></li>
);

/**
 * "How to read this web", or with `about` whose data it is. A modal dialog, so it keeps a focus trap; Escape and Back
 * close it through closeTopOverlay. My Web (`mode` 'personal') has its own points. The how-to points carry no data
 * credit: that is the legend's, by the owner's choice.
 */
export function HowToReadGuide({ onClose, mode, home, about = false }) {
  // on a first visit the card opens itself with focus nowhere (<body>): closing it then hands the keyboard to home(),
  // the web's root, or the web's keys do not reach it
  const openedFrom = React.useRef(typeof document !== 'undefined' ? document.activeElement : null);
  const trapRef = useFocusTrap(true, {
    returnFocus: () => {
      const from = openedFrom.current;
      return (!from || from === document.body) && typeof home === 'function' ? home() : null;
    },
  });
  const words = myWebLegendWords();
  return (
    <React.Fragment>
    {/* dims the web; a tap here closes the card and presses nothing under it */}
    <div className="sw-guide-shade" onClick={onClose} />
    <div className="sw-guide" ref={trapRef} role="dialog" aria-modal="true" aria-labelledby="sw-guide-title">
      {/* the root's role="application" stops a screen reader's virtual cursor; a document turns it back on */}
      <div role="document">
        <div className="sw-guide-title" id="sw-guide-title">{about ? 'About the data' : 'How to read this web'}</div>
        <ul className="sw-guide-list">
          {about ? (
            <Point icon="info">The threads come from <b>OpenBible.info</b>, shared under Creative Commons Attribution (CC-BY). The rest comes from the letters, the studies and the study notes.</Point>
          ) : mode === 'personal' ? <>
            <Point icon="book"><b>The Volumes</b> run along the top, the Bible along the bottom. Drag or pinch either one.</Point>
            <Point icon="link"><b>Gold is {words.yours}</b>: select words anywhere in the app and tap Link. The rest are {words.timothy}.</Point>
            <Point icon="web"><b>Tap a thread</b> to read both ends, or a name for all its threads.</Point>
          </> : <>
            <Point icon="web"><b>Each thread joins two verses.</b> The farther apart, the taller the arch.</Point>
            <Point icon="link"><b>Tap a thread</b> to read its two verses. Go to one, and the web lights what is connected to it.</Point>
            <Point icon="book"><b>Tap a connected verse</b> to read it in place. <b>Your path</b> keeps every verse you go to, and the way back.</Point>
            <Point icon="plus"><b>Zoom with + and &minus;</b>, or pinch; then drag down to look higher. Tap a chapter for all it is connected to.</Point>
          </>}
        </ul>
      </div>
      <div className="sw-guide-foot">
        {about ? <span /> : <span className="sw-guide-again">Find this again under &#x22EF;</span>}
        <button type="button" className="sw-btn sw-guide-close" onClick={onClose}>{about ? 'Done' : 'Got it'}</button>
      </div>
    </div>
    </React.Fragment>
  );
}

/**
 * @param {string} mode @param {string} [credit]
 * @param {any[] | null} [chips]  the canon's key as filter chips (web-filters.legendChips), in place
 *   of the plain key: the same cues, tappable
 */
export function legendFor(mode, credit, chips) {
  // The OpenBible.info credit stays on screen wherever the web is, My Web too, whose Bible rail is that data's own: a
  // licence obligation (CC-BY).
  const end = <span className="sw-credit" key="credit">{credit || WEB_CREDIT}</span>;
  if (mode === 'personal') {
    const words = myWebLegendWords();
    const line = (/** @type {'timothy' | 'yours'} */ whose, /** @type {string} */ color) => (
      <span className="sw-key" key={whose}><i className="sw-key-line" style={{ background: ink(color).hex }} aria-hidden="true" />{words[whose]}</span>
    );
    return [line('timothy', 'myWebFootnote'), line('yours', 'myWebReader'), end];
  }
  // Distance is the only colour law the screen offers, by the owner's choice. The gold tick and the pale arc are the
  // two marks the renderer paints over the threads. app.css shows one of the ramp's two far words.
  if (chips) return [...chips, end];
  return [
    <span className="sw-key sw-key-ramp" key="ramp">
      <span>nearby</span><i className="sw-key-gradient" aria-hidden="true" />
      <span className="sw-key-long">across the whole Bible</span><span className="sw-key-short">far</span>
    </span>,
    <span className="sw-key" key="cited"><i className="sw-key-tick" aria-hidden="true" />cited in the Volumes</span>,
    <span className="sw-key" key="prophecy"><i className="sw-key-arc" aria-hidden="true" />prophecy fulfilled</span>,
    end,
  ];
}

/**
 * The panel a failed load (or a renderer that threw) shows, with Try again. A render helper, not a component: the
 * screen returns its element as its root, so the root stays the same `div` across the error and the web.
 * @param {string} message
 * @param {() => void} onRetry
 */
export function loadErrorPanel(message, onRetry, onBack, compact = false) {
  // It replaces the whole screen, so it carries its own Back. The raw message is a programmer's: it rides on
  // data-detail for a bug report. `compact` keeps Back the topbar's size on a phone.
  return (
    <div className={'sw-fallback' + (compact ? ' sw-compact' : '')} data-detail={message || undefined}>
      <button type="button" className="sw-btn sw-btn-icon sw-fallback-back" onClick={onBack} aria-label="Back">
        <IconFrame w="1.5" size="20"><path d="M15 18l-6-6 6-6" /></IconFrame>
      </button>
      <div className="sw-fallback-title">The Scripture Web couldn’t load.</div>
      <div className="sw-fallback-body">{loadErrorWords(message)}</div>
      <button type="button" className="sw-btn" onClick={onRetry}>Try again</button>
    </div>
  );
}
