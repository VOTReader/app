/* ═══════════════════════════════════════════════════════════════════════
   useWebKeys — Escape, Android Back and the Scripture Web's own keys.
   Cluster F (bundle-d), used by ui/screens/ScriptureWebScreen.jsx.
   ═══════════════════════════════════════════════════════════════════════

   Split out of ScriptureWebScreen unchanged (F0, 2026-10-18): the one
   close-the-top-layer rule Escape and Back share (the guide, then the
   empty-web notice, then the cards and the hover chip), its registration
   with the app's modal registry (useModalRegistry, the bundle-d free
   global), and onKeyDown for the root: the arrows pan and climb, + and -
   zoom, 0 resets, Escape closes a layer or leaves.

   The navigation stream (w3, G2) adds the go-to's keys: / and Ctrl+K (Cmd+K)
   open it from anywhere on the screen but a text field (a document listener
   in the capture phase, so it goes ahead of the app's own "/ opens Search" in
   use-desktop-keyboard.js; My Web has no go-to and leaves / to the app);
   Enter or Space choose the line at the centre and [ ] step through the lines
   at the chosen verse while the web itself has the keyboard, and Backspace
   goes back along the trail (goTo.back, journey.back); Escape and Back close
   the go-to before anything else. WEB_KEYS_HELP is the screen's help text,
   naming every key. */

import { clampCamera, verseToX, zoomAbout } from '../../utils/scripture-web/geometry.js';
import { refOfVerse } from '../../utils/scripture-web/pick.js';
import { votNodeName, ZOOM_MAX_MESSAGE } from '../../utils/scripture-web/describe.js';
import { railPosition, railUnit } from '../../utils/scripture-web/personal-graph.js';

/** The screen's #sw-a11y-help: what each key does, for the screen reader (G2). */
export const WEB_KEYS_HELP = 'Drag to move through scripture; pinch or scroll to zoom. '
  + 'The arrow keys move, the plus and minus keys zoom, and 0 resets the view. '
  + 'Enter or Space selects the thread nearest the center; [ and ] step through the verses connected to the one you are at, reading each in place. '
  + 'Slash or Control+K opens Go to, for a book, chapter or verse; Backspace goes back to the verse you were at before, and Shift+Backspace forward again. '
  + 'Escape closes what is on top, then leaves the web. List shows the threads as a list.';

/** My Web's #sw-a11y-help (w4 quality hunt: it was the canon's, which promised Enter, [ ] and Go
 * to, none of which My Web has; there / is the app's Search, so it says so). */
export const MY_WEB_KEYS_HELP = 'Drag the Volumes or the Bible to move along it; pinch or scroll to zoom. '
  + 'The arrow keys move the one you last touched, the plus and minus keys zoom it, and 0 resets both. '
  + 'Tap a thread to read both ends. Slash opens the app’s Search. '
  + 'Escape closes what is on top, then leaves the web. List shows your links.';

const TEXT_FIELD = { INPUT: 1, TEXTAREA: 1, SELECT: 1 };

/** Where what is chosen on My Web stands on a rail (0 the Bible, 1 the Volumes).
 * @param {any} personal @param {any} f the focus @param {number} rail @returns {number[]} */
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
 *   there is none
 * @returns {{ onKeyDown: (e: any) => void, onFocus: (e: any) => void, goBack: () => void }}  onKeyDown,
 *   onFocus: the root's; goBack: the page's own Back arrow
 */
export function useWebKeys({
  graph, guideOpen, emptyShown, listOpen, detail, tip, closeGuide, dismissEmpty, closeCards,
  camRef, camVRef, lastRailRef, viewRef, focusRef, modeRef, personalRef, zoomCapFor, yFrameFor,
  resetView, onBack, dropHover, setAnnounce, schedule, cancelFly, goTo, filtersOpen, closeFilters,
  trailBack,
}) {
  const goToOpen = !!(goTo && goTo.isOpen);
  // a control that goes with its own press ("Whole web", the filter pill's ×, an edge's name) left the
  // keyboard on nothing, + - and the arrows dead with it: the web has it again
  const heldRef = React.useRef(/** @type {null | { on: any, root: any }} */ (null));
  const onFocus = React.useCallback((e) => { heldRef.current = { on: e.target, root: e.currentTarget }; }, []);
  React.useEffect(() => {
    const h = heldRef.current;
    if (h && !h.on.isConnected && document.activeElement === document.body) h.root.focus({ preventScroll: true });
  });
  /** Close whatever is on top of the web, one layer a call: the guide, then
   * the empty-web notice, then the panels and the hover chip together.
   * Escape and Android Back both come here (v08-03), so they agree; but while
   * the path's bar has a way back (path-view.jsx), the system Back (`how`
   * 'back': Android's, the browser's) takes it, as a browser goes back a page
   * (2026-11-03: "back a couple to a different link"), where Escape closes.
   * @param {string} [how]  'back' | 'escape' (use-modal-registry.js)
   * @returns {boolean} whether there was anything to close */
  const closeTopOverlay = React.useCallback((how = '') => {
    // the go-to box is the newest layer, over the panel it may have opened
    if (goToOpen) { goTo.close(); return true; }
    // the Filters sheet (web-filters.jsx), over the web and its panel
    if (filtersOpen) { closeFilters(); return true; }
    if (guideOpen) { closeGuide(); return true; }
    if (emptyShown) { dismissEmpty(); return true; }
    if (how === 'back' && typeof trailBack === 'function' && trailBack()) return true;
    if (listOpen || detail || tip) { closeCards(); return true; }
    return false;
  }, [goToOpen, goTo, filtersOpen, closeFilters, guideOpen, emptyShown, listOpen, detail, tip, closeGuide, dismissEmpty, closeCards, trailBack]);
  // Android Back and the app's Escape dispatcher close the top overlay first
  // instead of leaving the web (the hover chip alone is not worth a Back).
  const over = !!(goToOpen || filtersOpen || guideOpen || emptyShown || listOpen || detail);
  useModalRegistry({ id: 'scripture-web-overlay', dismiss: closeTopOverlay, active: over });
  // The arrow at the top left is that same Back: it threw a reader out of the web from the middle of
  // a path, while the phone's own Back went one verse back.
  const goBack = React.useCallback(() => { if (!closeTop('back') && onBack) onBack(); }, [onBack]);

  // / and Ctrl+K: the go-to, from anywhere on the screen but a text field. The capture phase puts
  // it ahead of the app's document listener, which reads defaultPrevented and leaves / alone.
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

  // ── keyboard (PWA desktop) ──────────────────────────────────────────────
  const onKeyDown = React.useCallback((e) => {
    // The web's keys are the web's while the web itself has focus. Keydown bubbles here from
    // every control inside .sw-root: ArrowRight on the density <select> panned the camera and
    // preventDefault cancelled the select's own change, and a Nearby row's arrows panned the web
    // behind the list (sweep v72). Escape is the one key taken from anywhere: it closes the top
    // layer, or leaves. The docked panel's own container is the web's too (w4 quality hunt): it
    // takes the keyboard when it opens, so after Enter the [ ] + - and arrows the help names went
    // nowhere. A control inside the panel keeps its own keys.
    const t = /** @type {any} */ (e.target);
    const onPanel = !!(t && t !== e.currentTarget && t.classList && t.classList.contains('sw-panel')
      && typeof e.currentTarget.contains === 'function' && e.currentTarget.contains(t));
    if (e.key !== 'Escape' && e.target !== e.currentTarget && !onPanel) return;
    // G2: Enter or Space take the line at the centre, [ and ] step through the lines at a verse
    if (goTo && !e.ctrlKey && !e.metaKey && !e.altKey) {
      if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); goTo.selectCentre(); return; }
      if (e.key === '[' || e.key === ']') { e.preventDefault(); goTo.step(e.key === ']' ? 1 : -1); return; }
      if (e.key === 'Backspace' && goTo.back) {
        e.preventDefault();
        // Shift+Backspace: on along the trail, the way the reader came back (goTo.forward)
        if (e.shiftKey) { if (goTo.forward) goTo.forward(); } else goTo.back();
        return;
      }
    }
    // a key held with Ctrl, Cmd or Alt is the browser's: Ctrl+= / Ctrl+- / Ctrl+0 zoom the page and
    // Alt+Left goes back (s26.2: the web took them as its own zoom, reset and pan)
    if (e.key !== 'Escape' && (e.ctrlKey || e.metaKey || e.altKey)) return;
    const v = viewRef.current;
    // r2: the keys drive the rail the pointer last touched (the Bible rail
    // until a gesture says otherwise); Reset (0) resets both
    const onTop = modeRef.current === 'personal' && lastRailRef.current === 'top' && camVRef.current;
    const cam = onTop ? camVRef.current : camRef.current;
    if (!cam || !v.W) return;
    const step = (v.W / cam.ppv) * 0.12;
    const ceiling = zoomCapFor(cam);
    const yf = yFrameFor(cam);
    // + and - hold still what is chosen while it is in view, a verse, or a thread's nearer one (`far`,
    // commitFound; on My Web the nearer of its feet on the rail that moves): about the middle of the
    // view, one press took John 3:16 off the screen. Else the middle
    const f = focusRef.current, r = f.range;
    const feet = r ? [(r[0] + r[1]) / 2] : detail && detail.far ? [detail.far === 'to' ? detail.from : detail.to]
      : modeRef.current === 'personal' && personalRef.current ? feetOf(personalRef.current, f, onTop ? 1 : 0) : [];
    const at = feet.map((p) => verseToX(cam, v.W, onTop ? railUnit(personalRef.current.votRail, p + 0.5) : p + 0.5))
      .filter((x) => x > 0 && x < v.W).sort((a, b) => Math.abs(a - v.W / 2) - Math.abs(b - v.W / 2))[0] || v.W / 2;
    let atCeiling = false;
    if (e.key === 'ArrowLeft') { cam.x -= step; }
    else if (e.key === 'ArrowRight') { cam.x += step; }
    else if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
      // 0.12 of the frame a press, like the x keys; a rail has no height.
      // Up looks up: the picture moves down the frame, y grows.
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
      // The notice is an overlay like the five below and goes first for the
      // same reason they do: Escape dismisses what is on top before it leaves
      // the screen. It lives HERE rather than in a handler of its own on the
      // panel \u2014 a second handler closed the notice and let the keystroke
      // through to onBack(), so one press both dismissed the tip and threw the
      // reader out to the Library.
      // v08-03: the app's own Escape dispatcher listens on the document; the
      // keystroke stops here so it cannot close a panel AND leave the web,
      // or leave twice when nothing is open.
      e.preventDefault(); e.stopPropagation();
      if (!closeTop('escape') && !closeTopOverlay() && onBack) onBack();
      return;
    } else return;
    e.preventDefault();
    dropHover();
    // a key that moves the camera takes it: a fly running stops where the key found it (the
    // fly only moves in a frame, so none runs between the key's move and this)
    if (cancelFly) cancelFly();
    clampCamera(cam, v.W, ceiling, yf);
    const centre = Math.round(cam.x);
    if (atCeiling) setAnnounce(ZOOM_MAX_MESSAGE);
    // the Volumes rail's x is a rail unit, not a verse id: name its own node
    // (sweep v55), the letter under the middle (w4: through the slots)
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
