/* Names the page once its hero has scrolled away: the hero's own line over its title, in a band under the bar.
   - It hangs from its host (`.mini-title-anchor`, or the sticky `.back-hint-row`) and takes no room, so nothing moves
   when it shows.
   - aria-hidden: the h1 is the heading. A chapter's opens the sheet of chapters (`onOpen`). Shown, it takes the finger,
   or a tap would reach what it hides; hidden, it lets touches through.
   - An IntersectionObserver on the reading column shows it once what is left of the hero would sit behind it. It writes
   no scrollTop.
   - It steps aside while the page is read down, and comes back with a move up of a third of the screen or a landing.
   Content that grows above, and the app's own way to a landing (`vot:landing`) until it stands still, are not reading.
     */

import { UiIcon } from './UiIcon.jsx';
import { hearAll, HAND_DOWN } from '../../utils/reader-hand.js';

/** How far the page moves down before the band steps aside: past a resting finger's drift. */
export const READ_DOWN = 12;
/** how far back up before it returns, of the column's height: a line or two read again is still reading */
export const LOOK_BACK = 1 / 3;
/** A landing's scroll is over when the column has stood still this long. */
export const LANDED = 200;

/**
 * @param {{ heroRef: { current: Element | null }, eyebrow?: string, title?: string, pageKey?: string, onOpen?: (() => void) | null, ends?: string[] | null }} props
 *   heroRef: the page's `.hero`; pageKey: the page shown (a view kept mounted from one page to the next); onOpen: what a tap does;
 *   ends: the names at its two ends (two Bibles side by side).
 */
export function MiniTitleBand({ heroRef, eyebrow = '', title = '', pageKey = '', onOpen = null, ends = null }) {
  const bandRef = React.useRef(/** @type {HTMLDivElement | null} */ (null));
  const [gone, setGone] = React.useState(false);      // the hero has scrolled up out of sight
  const [reading, setReading] = React.useState(false);  // the page is being read down
  const shown = gone && !reading;
  /* A page drawn at its place has its band in that very frame, worked out from the hero's box, with no fade; also at
     `vot:placed`, right after a restorer's write. The observer comes a frame or more late; it carries the reader's own
     scrolling. */
  React.useLayoutEffect(() => {
    const band = bandRef.current;
    const root = band && band.closest('.screen-scroll');
    if (!band || !root) return undefined;
    let at = root.scrollTop;
    let down = 0, back = 0;   // how far the column has moved each way: a drift of the finger (READ_DOWN) ends no move back
    let tall = root.scrollHeight;
    /** @type {any} */ let landing = null;   // the app is on its way to a landing
    const landed = () => { clearTimeout(landing); landing = null; };
    const stillLanding = () => { clearTimeout(landing); landing = setTimeout(landed, LANDED); };
    const land = () => { down = back = 0; setReading(false); stillLanding(); };
    const moved = () => {
      const by = root.scrollTop - at;
      const grew = root.scrollHeight !== tall;
      at = root.scrollTop;
      tall = root.scrollHeight;
      if (landing != null) { stillLanding(); return; }
      if (!by || grew) return;   // grown: the browser held the text still under the reader
      if (by > 0) { down += by; if (down > READ_DOWN) { back = 0; setReading(true); } }
      else { down = 0; back -= by; if (back > LOOK_BACK * root.clientHeight) setReading(false); }
    };
    const place = () => {
      at = root.scrollTop;
      tall = root.scrollHeight;
      down = back = 0;
      setReading(false);
      const hero = heroRef && heroRef.current;
      const hr = hero ? hero.getBoundingClientRect() : null;
      const host = band.parentElement;
      const over = (host ? host.getBoundingClientRect().height : 0) + band.getBoundingClientRect().height;
      // gone above, not below; a hero with no box yet is not one read past
      const next = !!hr && hr.height > 0 && hr.bottom <= root.getBoundingClientRect().top + Math.round(over) + 1;
      if (band.classList.contains('shown') !== next) {
        band.style.transition = 'none';
        band.classList.toggle('shown', next);
        void band.offsetWidth;
        band.style.transition = '';
      }
      setGone(next);
    };
    place();
    root.addEventListener('vot:placed', place);
    root.addEventListener('vot:landing', land);
    root.addEventListener('scroll', moved, { passive: true });
    const noHand = hearAll(root, HAND_DOWN, landed, false);
    return () => {
      landed();
      root.removeEventListener('vot:placed', place);
      root.removeEventListener('vot:landing', land);
      root.removeEventListener('scroll', moved);
      noHand();
    };
  }, [heroRef, pageKey]);
  React.useEffect(() => {
    const band = bandRef.current;
    const hero = heroRef && heroRef.current;
    const IO = /** @type {any} */ (globalThis).IntersectionObserver;
    if (!band || !hero || typeof IO !== 'function') return undefined;
    const root = band.closest('.screen-scroll');
    const host = band.parentElement;
    // The line the hero must pass: the band's own bottom edge, under the "Back to" row if there is one. (Hidden, the
    // band is laid out, so its height is there.)
    const height = (/** @type {Element | null} */ n) => (n ? Math.max(0, Math.round(n.getBoundingClientRect().height)) : 0);
    const over = height(host) + height(band);
    const io = new IO((/** @type {any[]} */ entries) => {
      const e = entries[entries.length - 1];
      if (!e) return;
      const top = e.rootBounds ? e.rootBounds.top : over;
      // gone above, not below (a page that has not drawn its hero yet is not one read past)
      setGone(!e.isIntersecting && e.boundingClientRect.bottom <= top + 1);
    }, { root, rootMargin: '-' + (over + 1) + 'px 0px 0px 0px', threshold: 0 });
    io.observe(hero);
    return () => io.disconnect();
  }, [heroRef, pageKey]);
  return (
    <div ref={bandRef} className={'mini-title' + (onOpen ? ' opens' : '') + (shown ? ' shown' : '')} aria-hidden="true" onClick={onOpen || undefined}>
      {eyebrow ? <div className="mini-title-eyebrow">{eyebrow}</div> : null}
      <div className="mini-title-name">{title}{onOpen ? <UiIcon name="down" size="sm" /> : null}</div>
      {ends ? <div className="mini-title-ends">{ends.map((name) => <span key={name}>{name}</span>)}</div> : null}
    </div>
  );
}

/**
 * How much covers the column's top once the hero is gone: the "Back to" row and this band. A jump to a paragraph sets
 * its scroll margin past both.
 * @param {Element} el an element in the reading column
 */
export function stickyCover(el) {
  const col = (el && el.closest('.screen-scroll')) || document;
  const h = (/** @type {string} */ sel) => { const n = col.querySelector(sel); return n ? n.getBoundingClientRect().height : 0; };
  return h('.back-hint-row:not(.at-head)') + h('.mini-title');
}
