/* Escape, Android Back and the Scripture Web's own keys. WEB_KEYS_HELP names every key for the screen reader. */

import { clampCamera, verseToX, zoomAbout } from '../../utils/scripture-web/geometry.js';
import { refOfVerse } from '../../utils/scripture-web/pick.js';
import { votNodeName, ZOOM_MAX_MESSAGE } from '../../utils/scripture-web/describe.js';
import { railPosition, railUnit } from '../../utils/scripture-web/personal-graph.js';

/** The screen's #sw-a11y-help. */
export const WEB_KEYS_HELP = 'Drag to move through scripture; pinch or scroll to zoom. '
  + 'The arrow keys move, the plus and minus keys zoom, and 0 resets the view. '
  + 'Enter or Space selects the thread nearest the center; [ and ] step through the verses connected to the one you are at, reading each in place. '
  + 'Slash or Control+K opens Go to, for a book, chapter or verse; Backspace goes back to the verse you were at before, and Shift+Backspace forward again. '
  + 'Escape closes what is on top, then leaves the web. List shows the threads as a list.';

/** My Web's #sw-a11y-help: it has no Enter, [ ] or Go to, and there / is the app's Search. */
export const MY_WEB_KEYS_HELP = 'Drag the Volumes or the Bible to move along it; pinch or scroll to zoom. '
  + 'The arrow keys move the one you last touched, the plus and minus keys zoom it, and 0 resets both. '
  + 'Tap a thread to read both ends. Slash opens the app’s Search. '
  + 'Escape closes what is on top, then leaves the web. List shows your links.';

const TEXT_FIELD = { INPUT: 1, TEXTAREA: 1, SELECT: 1 };

/**
 * Where what is chosen on My Web stands on a rail (0 the Bible, 1 the Volumes).
 * @param {any} personal @param {any} f the focus @param {number} rail @returns {number[]}
 */
function feetOf({ graph, underlay }, f, rail) {
  if (f.arc < 0) return f.shelf && f.shelf.rail === rail ? [(f.shelf.lo + f.shelf.hi) / 2] : [];
  if (f.underlay) return [(rail ? underlay.votPos : underlay.versePos)[f.arc]];
  return [[graph.aRail, graph.aPos], [graph.bRail, graph.bPos]].filter(([on]) => on[f.arc] === rail).map(([, pos]) => pos[f.arc]);
}

/** Close the top layer, the web's own or one over it (the menu, the app's tabs), as the phone's Back and the app's
 * Escape do. @param {string} how 'back' | 'escape' @returns {boolean} whether there was one */
const closeTop = (how) => {
  const top = modalRegistry.peek();
  if (top) top.dismiss(how);
  return !!top;
};

/**
 * @param {any} p  what is open (the guide, the notice, the cards and chip)
 *   and how each closes; the cameras' refs and callbacks, and focusRef (what is chosen); My Web's
 *   personalRef; resetView and onBack; dropHover, the live region and the
 *   frame loop; goTo (additive, the navigation stream): goto.jsx's answer, whose
 *   box Escape closes first and whose open, selectCentre and step the keys call;
 *   filtersOpen, closeFilters: the Filters sheet (web-filters.jsx), the layer under the go-to;
 *   trailBack: the path bar's own way back (path-view.jsx), which the system Back takes; false when
 *   there is none; atDoor: the card open is the one he was sent to, and Back from it leaves the web
 * @returns {{ onKeyDown: (e: any) => void, onFocus: (e: any) => void, goBack: () => void }}  onKeyDown,
 *   onFocus: the root's; goBack: the page's own Back arrow
 */
export function useWebKeys({
  graph, guideOpen, emptyShown, listOpen, detail, tip, closeGuide, dismissEmpty, closeCards,
  camRef, camVRef, lastRailRef, viewRef, focusRef, modeRef, personalRef, zoomCapFor, yFrameFor,
  resetView, onBack, dropHover, setAnnounce, schedule, cancelFly, goTo, filtersOpen, closeFilters,
  trailBack, atDoor = false,
}) {
  const goToOpen = !!(goTo && goTo.isOpen);
  // a control that goes with its own press ("Whole web", the filter pill's ×, an edge's name) leaves the keyboard on
  // nothing: the web takes it back
  const heldRef = React.useRef(/** @type {null | { on: any, root: any }} */ (null));
  const onFocus = React.useCallback((e) => { heldRef.current = { on: e.target, root: e.currentTarget }; }, []);
  React.useEffect(() => {
    const h = heldRef.current;
    if (h && !h.on.isConnected && document.activeElement === document.body) h.root.focus({ preventScroll: true });
  });
  /**
   * Close whatever is on top of the web, one layer a call. Escape and Back both come here, but while the path's bar has
   * a way back, the system Back (`how` 'back') takes that, where Escape closes.
   * @param {string} [how]  'back' | 'escape' (use-modal-registry.js)
   * @returns {boolean} whether there was anything to close
   */
  const closeTopOverlay = React.useCallback((how = '') => {
    // the go-to box is the newest layer, over the panel it may have opened
    if (goToOpen) { goTo.close(); return true; }
    // the Filters sheet, over the web and its panel
    if (filtersOpen) { closeFilters(); return true; }
    if (guideOpen) { closeGuide(); return true; }
    if (emptyShown) { dismissEmpty(); return true; }
    if (how === 'back' && typeof trailBack === 'function' && trailBack()) return true;
    if (listOpen || detail || tip) { closeCards(); return true; }
    return false;
  }, [goToOpen, goTo, filtersOpen, closeFilters, guideOpen, emptyShown, listOpen, detail, tip, closeGuide, dismissEmpty, closeCards, trailBack]);
  // Back and the app's Escape close the top overlay instead of leaving the web (the hover chip alone is not worth a
  // Back).
  const over = !!(goToOpen || filtersOpen || guideOpen || emptyShown || listOpen || (detail && !atDoor));
  useModalRegistry({ id: 'scripture-web-overlay', dismiss: closeTopOverlay, active: over });
  // The arrow at the top left is that same Back.
  const goBack = React.useCallback(() => { if (!closeTop('back') && onBack) onBack(); }, [onBack]);

  // / and Ctrl+K: the go-to, from anywhere on the screen but a text field. The capture phase puts it ahead of the app's
  // own document listener, which reads defaultPrevented and leaves / alone.
  const goToRef = React.useRef(goTo);
  goToRef.current = goTo;
  React.useEffect(() => {
    const onKey = (e) => {
      const g = goToRef.current;
      if (!g || !g.button || g.isOpen || e.altKey) return;
      const slash = e.key === '/' && !e.ctrlKey && !e.metaKey;
      const k = (e.ctrlKey || e.metaKey) && (e.key === 'k' || e.key === 'K');
      if (!slash && !k) return;
      const el = /** @type {any} */ (e.target);
      if (el && (TEXT_FIELD[el.tagName] || el.isContentEditable)) return;
      e.preventDefault();
      g.open();
    };
    document.addEventListener('keydown', onKey, true);
    return () => document.removeEventListener('keydown', onKey, true);
  }, []);

  const onKeyDown = React.useCallback((e) => {
    // Keydown bubbles here from every control inside .sw-root, and a select's or a list row's arrows are its own: the
    // web takes its keys only while it, or the docked panel's own container, has focus. Escape is taken from anywhere.
    const t = /** @type {any} */ (e.target);
    const onPanel = !!(t && t !== e.currentTarget && t.classList && t.classList.contains('sw-panel')
      && typeof e.currentTarget.contains === 'function' && e.currentTarget.contains(t));
    if (e.key !== 'Escape' && e.target !== e.currentTarget && !onPanel) return;
    if (goTo && !e.ctrlKey && !e.metaKey && !e.altKey) {
      if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); goTo.selectCentre(); return; }
      if (e.key === '[' || e.key === ']') { e.preventDefault(); goTo.step(e.key === ']' ? 1 : -1); return; }
      if (e.key === 'Backspace' && goTo.back) {
        e.preventDefault();
        // Shift+Backspace: on along the trail again
        if (e.shiftKey) { if (goTo.forward) goTo.forward(); } else goTo.back();
        return;
      }
    }
    // a key held with Ctrl, Cmd or Alt is the browser's: its zoom, its way back
    if (e.key !== 'Escape' && (e.ctrlKey || e.metaKey || e.altKey)) return;
    const v = viewRef.current;
    // the keys drive the rail the pointer last touched, the Bible rail until then; 0 resets both
    const onTop = modeRef.current === 'personal' && lastRailRef.current === 'top' && camVRef.current;
    const cam = onTop ? camVRef.current : camRef.current;
    if (!cam || !v.W) return;
    const step = (v.W / cam.ppv) * 0.12;
    const ceiling = zoomCapFor(cam);
    const yf = yFrameFor(cam);
    // + and - hold still what is chosen while it is in view: a verse, or a thread's nearer end (`far`, commitFound; on
    // My Web the nearer of its feet on the rail that moves). Else the middle.
    const f = focusRef.current, r = f.range;
    const feet = r ? [(r[0] + r[1]) / 2] : detail && detail.far ? [detail.far === 'to' ? detail.from : detail.to]
      : modeRef.current === 'personal' && personalRef.current ? feetOf(personalRef.current, f, onTop ? 1 : 0) : [];
    const at = feet.map((p) => verseToX(cam, v.W, onTop ? railUnit(personalRef.current.votRail, p + 0.5) : p + 0.5))
      .filter((x) => x > 0 && x < v.W).sort((a, b) => Math.abs(a - v.W / 2) - Math.abs(b - v.W / 2))[0] || v.W / 2;
    let atCeiling = false;
    if (e.key === 'ArrowLeft') { cam.x -= step; }
    else if (e.key === 'ArrowRight') { cam.x += step; }
    else if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
      // 0.12 of the frame a press, like the x keys; a rail has no height. Up looks up: the picture moves down the
      // frame, y grows.
      if (!yf) return;
      cam.y = (cam.y > 0 ? cam.y : 0) + (e.key === 'ArrowUp' ? 1 : -1) * 0.12 * yf.base;
    }
    else if (e.key === '+' || e.key === '=') {
      const before = cam.ppv;
      zoomAbout(cam, v.W, at, 1.6, ceiling, yf || undefined);
      atCeiling = cam.ppv === before;
    }
    else if (e.key === '-' || e.key === '_') { zoomAbout(cam, v.W, at, 1 / 1.6, ceiling, yf || undefined); }
    else if (e.key === '0') { resetView(); return; }
    else if (e.key === 'Escape') {
      // The one place Escape closes a layer: a second handler on a panel would close it and let this one leave the web.
      // It stops here, as the app's own Escape listens on the document and would close or leave once more.
      e.preventDefault(); e.stopPropagation();
      if (!closeTop('escape') && !closeTopOverlay() && onBack) onBack();
      return;
    } else return;
    e.preventDefault();
    dropHover();
    // a key that moves the camera takes it from a running fly
    if (cancelFly) cancelFly();
    clampCamera(cam, v.W, ceiling, yf);
    const centre = Math.round(cam.x);
    if (atCeiling) setAnnounce(ZOOM_MAX_MESSAGE);
    // the Volumes rail's x is a rail unit, not a verse id: name the letter under the middle
    else if (onTop) {
      const rail = personalRef.current && personalRef.current.votRail;
      const name = votNodeName(rail, Math.floor(railPosition(rail, cam.x)));
      if (name) setAnnounce(name);
    }
    else if (graph && centre >= 0 && centre < graph.total) setAnnounce(refOfVerse(graph, centre).label);
    schedule();
  }, [viewRef, focusRef, detail, lastRailRef, camVRef, camRef, zoomCapFor, yFrameFor, graph, schedule, resetView, closeTopOverlay, onBack, dropHover,
    personalRef, modeRef, setAnnounce, cancelFly, goTo]);

  return { onKeyDown, onFocus, goBack };
}
