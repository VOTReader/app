/* ═══════════════════════════════════════════════════════════════════════
   MiniTitleBand — Cluster D (esbuild bundle-d.js)
   ═══════════════════════════════════════════════════════════════════════
   THE PAGE NAMES ITSELF ONCE ITS HERO HAS GONE (search200 UX B10, mockup
   ux/mockups/1-sticky-title/PICK.png). A search hit lands mid-letter, and the
   screen named no letter: the hero with its title sat above, out of sight. Once
   the hero has scrolled up under the top bar (or under the "Back to" row hung
   below it), a band pinned there names the page in the hero's own words: its
   eyebrow ("Volume Three · Letter 17") over its title.

   - The band hangs from its host (`.mini-title-anchor`, a zero-height sticky
     row, or the sticky `.back-hint-row`) at the host's bottom edge, so it takes
     no room in the page and moves nothing when it shows.
   - It is aria-hidden: the h1 is the page's heading, and this is the same words
     again, for the eye. A chapter's opens what its h1 opens (`onOpen`, the sheet
     of chapters); a letter's is no tap target. Shown, it takes the finger itself
     (app.css `.mini-title.shown`, pointer-events
     auto): letting touches through opened a "Go to Scripture" card or a footnote
     it hid, and a long-press selected hidden text. Hidden, it lets them through.
   - It reads where the hero is with an IntersectionObserver on the reading
     column (the `.screen-scroll` it sits in), its top edge moved down to the
     band's own bottom (past the "Back to" row, which covers the hero first): it
     shows once what is left of the hero would sit behind it. It writes no scrollTop.
   - It steps aside while the page is read down (12-22: with the bar it kept 132 px of a phone covered for as long as
     one read; before the band there was only the bar). A landing shows it, and so does a move back up of a third of the screen. What
     moves the page when its content above grows (a letter's song pill comes in late) is not reading, and nor is the
     app's own way to a landing (`vot:landing`: a shared link, a search hit), smooth or at once, until it stands still or
     the reader takes over. It took that for reading, so every such landing named no page.
   ═══════════════════════════════════════════════════════════════════════ */

import { UiIcon } from './UiIcon.jsx';

/** How far the page moves down before the band steps aside: past a resting finger's drift. */
export const READ_DOWN = 12;
/** And back up before it returns, as a part of the column's height: a line or two read again is still reading (at 24 px
 *  the band came and went 39 times in twenty such looks). */
export const LOOK_BACK = 1 / 3;
/** A landing's scroll is over when the column has stood still this long. */
export const LANDED = 200;
/** The reader's own hand on the page. */
export const HAND = /** @type {const} */ (['touchstart', 'pointerdown', 'wheel', 'keydown']);

/**
 * @param {{ heroRef: { current: Element | null }, eyebrow?: string, title?: string, pageKey?: string, onOpen?: (() => void) | null }} props
 *   heroRef: the page's `.hero`; pageKey: the page shown (a view kept mounted from one page to the next); onOpen: what a tap does.
 */
export function MiniTitleBand({ heroRef, eyebrow = '', title = '', pageKey = '', onOpen = null }) {
  const bandRef = React.useRef(/** @type {HTMLDivElement | null} */ (null));
  const [gone, setGone] = React.useState(false);      // the hero has scrolled up out of sight
  const [reading, setReading] = React.useState(false);  // the page is being read down
  const shown = gone && !reading;
  /* TABS2: a page drawn at its place (a page turn, a restore, a swipe peek) has its band in that very frame. The
     observer reports a frame or more late, and the band then faded in over the page that had just slid in. So the
     band is worked out from the hero's box now, with no fade, when the page changes and whenever a restorer puts the
     column at a place (the `vot:placed` event, sent at once after the scrollTop write). The observer below still
     carries the reader's own scrolling, with its fade. */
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
    HAND.forEach((t) => root.addEventListener(t, landed, { passive: true }));
    return () => {
      landed();
      root.removeEventListener('vot:placed', place);
      root.removeEventListener('vot:landing', land);
      root.removeEventListener('scroll', moved);
      HAND.forEach((t) => root.removeEventListener(t, landed));
    };
  }, [heroRef, pageKey]);
  React.useEffect(() => {
    const band = bandRef.current;
    const hero = heroRef && heroRef.current;
    const IO = /** @type {any} */ (globalThis).IntersectionObserver;
    if (!band || !hero || typeof IO !== 'function') return undefined;
    const root = band.closest('.screen-scroll');
    const host = band.parentElement;
    // The line the hero must pass: the band's own bottom edge, under the chrome it hangs from
    // in the column (the "Back to" row; a zero-height anchor adds none). Once what is left of
    // the hero would sit behind the band, the band shows: a landing that left the hero's
    // last 10px under the "Back to" row named no page on screen. (The band lays out while
    // hidden, so its height is there to read.)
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
    </div>
  );
}

/**
 * How much sits over the reading column's top edge once the hero has gone: the sticky
 * "Back to" row and this band under it. A jump that brings a paragraph to the top
 * (Answers' Contents) sets its scroll margin past both, or the band covers its first line.
 * @param {Element} el an element in the reading column
 */
export function stickyCover(el) {
  const col = (el && el.closest('.screen-scroll')) || document;
  const h = (/** @type {string} */ sel) => { const n = col.querySelector(sel); return n ? n.getBoundingClientRect().height : 0; };
  return h('.back-hint-row:not(.at-head)') + h('.mini-title');
}
