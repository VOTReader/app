/* ═══════════════════════════════════════════════════════════════════════
   ScriptureWebScreen — Cluster F (bundle-d since lz1; lazy bundle-f before)
   ═══════════════════════════════════════════════════════════════════════
   The Scripture Web: every cross-reference in scripture as one zoomable,
   tappable instrument — and the same instrument turned on the reader's own
   links across the Volumes.

   Two canvases stacked over a DOM chrome layer:
     #gl  WebGL2, every arc in a handful of instanced draws (web-renderer.js)
     #ui  Canvas2D ruler, book names, chapter and verse numerals
     DOM  tooltip, detail sheet, controls — real buttons, real tab order

   Gesture doctrine copied from GardenView: nothing that runs per frame
   touches React state. The camera is a mutable ref, gestures write it
   directly, and a dirty-flag rAF redraws. React state is only for things
   that genuinely change the UI (mode, density, the open sheet).

   Free globals (PlatformBridge, ScreenLayout, LinkStore, …) are resolved at
   call time, the free-global pattern the other bundle-d screens use (from
   when this rode lazy bundle-f), so this file imports only the feature's own code.

   This file composes the screen; the pieces live beside it (F0, 2026-10-18):
     ui/scripture-web/use-frame-scheduler.js   the one rAF loop, the gesture ease, the revive
     ui/scripture-web/use-forced-landscape.js  landscape always, immersive, loc()
     ui/scripture-web/use-web-camera.js        the cameras, the view, the focus, flyTo
     ui/scripture-web/use-web-renderer.js      the graph's load, the colours, the GL renderer
                                               and the frame's draw
     ui/scripture-web/overlay-renderer.js      the Canvas2D overlay's painters
     ui/scripture-web/use-personal-web.js      My Web's build and railOpts()
     ui/scripture-web/use-web-selection.js     the hit test, the hover chip, the open cards,
                                               the panel API (openPanel / closePanel)
     ui/scripture-web/use-web-keys.js          Escape, Back and the keys
     ui/scripture-web/goto.jsx                 the go-to and its header slot; overlay taps
     ui/scripture-web/use-journey.js           the Back trail through the web
     ui/scripture-web/gestures.js              pointer, wheel and pinch wiring
     ui/scripture-web/panels.jsx               the hover chip, the guide, the notices, the key
     ui/scripture-web/web-panel.jsx            the docked panel (every mode) and its rows
     ui/scripture-web/use-panel-layout.js      where the panel stands, and the room the web makes
     utils/scripture-web/describe.js           every word the web says
     utils/scripture-web/focus-state.js        the focus's one shape (chosen, hovered, lit)
     utils/scripture-web/sw-ink.js             every ink the canvas draws
     utils/scripture-web/personal-build.js     My Web's inputs from the live stores
     utils/scripture-web/web-data.js           the graph asset's loader
   The shared contracts the feature streams build on (the CONTRACTS.md the
   spine wrote, $SWARM/lanes/sweb/out/w3) are named where they live.
   ═══════════════════════════════════════════════════════════════════════ */

import { clampCamera, fitPPV, xToVerse, zoomAbout } from '../../utils/scripture-web/geometry.js';
import { lensRange } from '../../utils/scripture-web/pick.js';
import { DENSITY_STEPS } from '../scripture-web/web-renderer.js';
import { useWebCamera } from '../scripture-web/use-web-camera.js';
import { useFrameScheduler } from '../scripture-web/use-frame-scheduler.js';
import { useForcedLandscape } from '../scripture-web/use-forced-landscape.js';
import { useWebGraph, useChromeTokens, useWebRenderer, walkOn } from '../scripture-web/use-web-renderer.js';
import { usePersonalWeb } from '../scripture-web/use-personal-web.js';
import { useWebSelection } from '../scripture-web/use-web-selection.js';
import { usePanelLayout, usePanelCover, coverOf, paintCover } from '../scripture-web/use-panel-layout.js';
import { areaOf, keepView } from '../../utils/scripture-web/web-frame.js';
import { measureLegend } from '../scripture-web/legend-fit.js';
import { chromeMoved } from '../scripture-web/overlay-renderer.js';
import { IconFrame, UiIcon } from '../components/UiIcon.jsx';
import { TabsNavBtn } from '../components/TabsNavBtn.jsx';
import { WebPanel } from '../scripture-web/web-panel.jsx';
import { BibleLang, bibleLang } from '../scripture-web/verse-rows.jsx';
import { useWebKeys, WEB_KEYS_HELP, MY_WEB_KEYS_HELP } from '../scripture-web/use-web-keys.js';
import { useJourney, pathPicture, pathFrame, NO_PATH } from '../scripture-web/use-journey.js';
import { PathPill, parentOf, pathBarOver } from '../scripture-web/path-view.jsx';
import { useGoTo } from '../scripture-web/goto.jsx';
import { focusState } from '../../utils/scripture-web/focus-state.js';
/** @typedef {import('../../utils/scripture-web/decode.js').Density} Density */
import { attachWebGestures, spendPress } from '../scripture-web/gestures.js';
import { WebFallbackList } from '../scripture-web/WebFallbackList.jsx';
import { TipChip, FirstLine, HowToReadGuide, loadErrorPanel, legendFor } from '../scripture-web/panels.jsx';
import { useWebFilters, linesShown, legendChips, FilterPill, FilterSheet } from '../scripture-web/web-filters.jsx';
import { startChapter, webChapter } from '../../utils/scripture-web/chapter-connections.js';
import { describeFound, densityLine, myWebHeadline, myWebSkippedLine, creditLine } from '../../utils/scripture-web/describe.js';
import { letterPassages, letterPicture, passageText } from '../../utils/scripture-web/panel-model.js';
import { linkIndexById } from '../../utils/scripture-web/personal-graph.js';
import { ensureScriptureWebData } from '../../utils/scripture-web/web-data.js';
import { webPlace, webLink } from '../../utils/scripture-web/web-link.js';
import { shareAndSay } from '../../utils/copy-share.js';
import { usePressOutside } from '../../hooks/use-press-outside.js';
import { useNoAudioHere } from '../components/AudioPlayerBar.jsx';
import { tabItOpensIn } from '../../hooks/use-new-tab-click.js';
import { tabOnScreen } from '../../utils/tab-view.js';

/* The zoom ceiling (maxZoomOf), the frame, the render arguments and the y
   frame live in utils/scripture-web/web-frame.js, pure and tested; the
   cameras and view that feed them in ui/scripture-web/use-web-camera.js. */

/* HIDE ALL. One session-scoped flag, not a profile setting: the reader hides
   the chrome to look at the web, and the next visit should open with the
   controls back. Absence is the signal — the key is removed, never set to
   '0' — so a default can never impersonate a choice. sessionStorage is not
   swept by the vot-* localStorage migration and is per-tab, which is the
   scope the flag means. */
const CHROME_HIDDEN_KEY = 'vot-sw-chrome-hidden';

/** The dot between the key's count and its credit, drawn on their space (app.css): where the credit takes a line of its
 * own the space at the line's end is no longer there, nor the dot. */
const KEY_DOT = <span className="sw-legend-dot"> </span>;

/** How long the one "turn your phone" line stays up (walk #16), ms; app.css fades it over the same time. */
const TURN_LINE_MS = 6000;

/* Where the reader was when they opened a verse from the web (sw1 B3, 2026-10-05). The screen
   unmounts while the reader is up, and its camera, focus and card live in refs, so "Back to The
   Scripture Web" used to land at fit with nothing chosen. In memory only, never stored, and
   one-shot: the next mount takes it, the way WebFallbackList keeps its chapter. One for each of the
   app's tabs, by its id: the web opened in a second tab took the first one's place from under its Back. */
let resumeWeb = /** @type {Record<string, any>} */ ({});
/** Tests only: forget the resume point between cases. */
export function _resetWebPlace() {
  resumeWeb = {};
  try { localStorage.removeItem('vot-sw-spot'); } catch (_e) { /* no storage */ }
}
/** Tests only: stand a resume point, as leaving for the reader does. @param {any} place */
export function _setWebPlace(place) { resumeWeb[''] = place; }
/* THE SAVED SPOT (2026-10-23, the deep dive's third add): the filters the reader had on and their
   paths through the web, kept on this device for the next visit. localStorage, this device's alone
   (never in a backup, never counted); a door in (start) and a resume point win over it.
   Where the camera stood is not kept (12-23): a new visit opened on a stretch of a few books at some
   zoom, a picture of nothing in particular. It opens on the whole web, and one line says where the
   reader left off (path-view.jsx PathPill). */
const SPOT_KEY = 'vot-sw-spot';
/** The saved spot, or null: its filters, and its paths as use-journey.js restoreTrail reads them. */
export function readSavedSpot() {
  try {
    const s = JSON.parse(localStorage.getItem(SPOT_KEY) || 'null');
    return s && typeof s === 'object' ? { filters: s.filters || null, trail: s.trail || null } : null;
  } catch (_e) { return null; }
}
/** Keep the filters and the reader's paths (use-journey.js trailForStorage) for the next visit.
 * @param {any} filters @param {any} [trail] */
export function saveSpot(filters, trail) {
  try {
    localStorage.setItem(SPOT_KEY, JSON.stringify({ filters, trail: trail || null }));
  } catch (_e) { /* private mode: nothing kept */ }
}
function readChromeHidden() {
  try { return sessionStorage.getItem(CHROME_HIDDEN_KEY) === '1'; } catch (_e) { return false; }
}

/**
 * @param {object} props
 * @param {(endpoint:object, meta?:object) => void} props.navigateToLink
 * @param {() => void} props.onBack
 * @param {{webDensity?:string, theme?:string, swEmptyDismissed?:boolean, swGuideSeen?:boolean, swTurnSeen?:boolean, translation?:string}} props.settings
 *   (translation is read, never written: the reader's own Bible, for the panel's verse text)
 * @param {(key:string, value:any) => void} props.updateSetting
 * @param {{ verse: { bookId: string, chapter: number, verse: number } }
 *   | { book: string, chapter?: number } | { letterKey: string }} [props.start]
 *   where the web opens (additive; absent opens as it always has): at a verse
 *   (the camera on it, the panel in verse mode), at a book or one of its
 *   chapters, or on a letter's citations (vot-citations' key). A start wins
 *   over the resume point. The go-to (goto.jsx) takes it; the stub ignores it.
 * @param {string} [props.tab]  the app's tab it is in: the resume point is that tab's
 */
export function ScriptureWebScreen({ navigateToLink, onBack, settings, updateSetting, start: door, tab = '' }) {
  // The door this visit came by, taken once: the next tab he looks at may show the web too, and that one's is not opened by it.
  const [start] = React.useState(door);
  React.useEffect(() => { /** @type {any} */ (window).navHandoff?.clear('webStart'); }, []);
  // No audio on the Scripture Web (Corbin 2026-10-22 23:5x): entering pauses the player where it is.
  useNoAudioHere();
  // Taken once per mount (a ref survives StrictMode's second render; the module slot does not).
  // A start wins over it (a door in from the reader): the mode, the camera and the open card all
  // start fresh on the canon, and the resume point is spent either way. Seeding the mode from it
  // opened My Web from a verse's door to the web (w4 interaction hunt).
  const resumeRef = React.useRef(/** @type {any} */ (undefined));
  // back from the reader, the web is as it was left; any other visit opens on the whole of it, with
  // the filters and the paths of the last one
  const keptRef = React.useRef(/** @type {any} */ (undefined));
  if (resumeRef.current === undefined) {
    keptRef.current = readSavedSpot();
    resumeRef.current = (!start && resumeWeb[tab]) || null;
    delete resumeWeb[tab];
  }
  // A door straight into My Web (the Library's Links: "See in My Web", "Open My Web"; W2 2026-11-11): navHandoff
  // 'webMine', taken once. It starts fresh in My Web, as a start does on the canon; a link's id opens its card (below).
  const mineRef = React.useRef(/** @type {string | boolean | undefined} */ (undefined));
  if (mineRef.current === undefined) {
    const h = typeof window !== 'undefined' ? /** @type {any} */ (window).navHandoff : null;
    mineRef.current = (h && h.peek && h.peek('webMine')) || false;
    if (mineRef.current) { h.clear('webMine'); resumeRef.current = null; }
  }
  const glRef = React.useRef(null);
  const uiRef = React.useRef(null);
  const wrapRef = React.useRef(null);
  // the one frame loop (use-frame-scheduler.js) and landscape, always
  // (use-forced-landscape.js): rotation, orientation lock, immersive, loc()
  const { drawRef, schedule, live, capFractionNow, animate, onFrame } = useFrameScheduler();
  const backRef = React.useRef(onBack);   // the page's own Back (goBack, below): the phone's first one only leaves full screen
  const { rotated, loc } = useForcedLandscape(schedule, () => backRef.current && backRef.current());
  /* walk #16: on an upright phone the web is drawn sideways, and nothing said to turn the phone. One upright line
     says so, once per profile (settings.swTurnSeen, beside swGuideSeen). It sits outside the rotated root so it reads
     the way the phone is held, takes no taps, and goes when its time is up or the rotation ends (the phone turned). */
  const [turnLine, setTurnLine] = React.useState(() => rotated && !(settings && settings.swTurnSeen));
  const updateSettingRef = React.useRef(updateSetting);
  updateSettingRef.current = updateSetting;
  React.useEffect(() => {
    if (!turnLine) return undefined;
    if (typeof updateSettingRef.current === 'function') updateSettingRef.current('swTurnSeen', true);
    const t = setTimeout(() => setTurnLine(false), TURN_LINE_MS);
    return () => clearTimeout(t);
  }, [turnLine]);
  React.useEffect(() => { if (!rotated) setTurnLine(false); }, [rotated]);

  // the graph asset, loaded once (use-web-renderer.js); Try again refetches
  const { graph, loadError, setLoadError, retryLoad } = useWebGraph();
  const [mode, setMode] = React.useState(() => (mineRef.current ? 'personal' : (resumeRef.current && resumeRef.current.mode) || 'canonical'));   // 'canonical' | 'personal'
  // The empty-web notice hands focus back here when it closes, so a keyboard
  // reader stays in the control they were using instead of at the document top.
  const myWebBtnRef = React.useRef(null);
  const [emptyDismissed, setEmptyDismissed] = React.useState(false);
  /* The one-screen "how to read this web" card (landing 13), opened from the ⋯ menu or the first
     visit's line. WA4: 'about' opens the same card on the menu's About the data. */
  const [guideOpen, setGuideOpen] = React.useState(/** @type {boolean | string} */ (false));
  /* THE FIRST VISIT'S LINE (12-22): the card opened itself over the web before the reader had seen
     it, four paragraphs on a dimmed picture. Now the picture stands and one line says what a thread
     is and what to do; it goes with its x or the first thing opened, and is not shown again
     (settings.swGuideSeen, the card's own flag, so a reader who had the card never gets the line). */
  const [firstVisit, setFirstVisit] = React.useState(() => !(settings && settings.swGuideSeen));
  const guideShown = !!guideOpen && !!graph;
  const closeGuide = React.useCallback(() => {
    setGuideOpen(false);
    setFirstVisit(false);
    if (typeof updateSetting === 'function') updateSetting('swGuideSeen', true);
  }, [updateSetting]);
  // THE DENSITY IS THE READER'S CHOICE AND NOTHING ELSE MOVES IT. From 09-06
  // to 09-11 (9aa0cfa9) the web switched itself to Essential past 22 CSS px
  // per verse; Corbin, 2026-09-11: "verify that fully zoomed in, the full
  // corpus and all 63000 lines are visible and interactable, UNLESS the user
  // has it set to essential." The stored setting is the whole state.
  /** @returns {Density} */
  const storedDensity = () => {
    // `classic` was the old internal name; accept it once so existing
    // settings migrate naturally while the feature speaks in user terms.
    const saved = settings && settings.webDensity === 'classic' ? 'famous' : settings && settings.webDensity;
    return DENSITY_STEPS.indexOf(saved) >= 0 ? /** @type {Density} */ (saved) : 'famous';
  };
  const [density, setDensity] = React.useState(storedDensity);
  const [chromeHidden, setChromeHidden] = React.useState(readChromeHidden);
  /* THE ONE LIVE REGION (.sw-live, polite): everything the web says to a screen reader goes
     through here, and nothing else on the screen is a status region (the density hint was a
     second one). The same words twice are said twice: a region whose text did not change is
     not read again, so a repeat toggles a trailing no-break space (trim() reads the words). */
  const [announce, setAnnounceText] = React.useState('');
  const setAnnounce = React.useCallback((/** @type {string} */ msg) => {
    setAnnounceText((prev) => (msg && prev === msg ? msg + ' ' : msg));
  }, []);
  // A transient line under the title on a density switch, so the reader is TOLD what Essential
  // and Famous mean (the on-device report); out of the header's flow (item 21) and said once,
  // through the live region.
  const [hint, setHint] = React.useState('');
  const hintTimer = React.useRef(0);
  const flashHint = React.useCallback((/** @type {string} */ text) => {
    setHint(text);
    setAnnounce(text);
    if (hintTimer.current) clearTimeout(hintTimer.current);
    hintTimer.current = setTimeout(() => setHint(''), 3600);
  }, [setAnnounce]);
  // the hint's timer goes with the screen: a reader who leaves inside its 3.6 s never had
  // setHint('') run against a screen that is gone (leak hunt #60, item 1)
  React.useEffect(() => () => {
    if (hintTimer.current) { clearTimeout(hintTimer.current); hintTimer.current = 0; }
  }, []);
  /** The density, chosen in the Filters sheet's Strength row: kept as the setting, its line said. @param {Density} next */
  const chooseDensity = React.useCallback((next) => {
    setDensity(next);
    if (graph) flashHint(densityLine(next, linesShown(graph, next)));
    if (typeof updateSetting === 'function') updateSetting('webDensity', next);
  }, [graph, flashHint, updateSetting]);
  const [showUnderlay, setShowUnderlay] = React.useState(true);

  // ── everything below here is per-frame state; deliberately NOT React ──
  const topbarRef = React.useRef(null);
  // frame() runs per draw and must stay identity-stable, so it reads the mode
  // from a ref rather than closing over the state value.
  const modeRef = React.useRef(mode);
  // The cameras (canon + Volumes rail), the view, the focus and the frame
  // maths that reads them (v15-code-health-06); flyTo moves the camera to a
  // place; coverTo is told what the open panel takes, and the view eases to
  // what it leaves, the page's own chrome (.sw-area) with it. Hover (the
  // focus's hover) is a LIGHT touch: it brightens the thread under the pointer
  // and names it, but never dims the rest of the web. Only a tap focuses.
  const areaRef = React.useRef(/** @type {HTMLDivElement | null} */ (null));
  const onCover = React.useCallback((now, to) => paintCover(wrapRef.current, areaRef.current, now, to), []);
  const {
    camRef, camVRef, lastRailRef, viewRef, focusRef, pathRef,
    frame, viewFor, zoomCapFor, yFrameFor, camFor, flyTo, seekTo, isFramed, cancelFly, hold: holdView, flownRef, settledAt, setCanvas, coverTo, stepCover,
  } = useWebCamera({ graph, density, modeRef, schedule, topbarRef, animate, onFrame, onCover });
  // the walks' camera door (a driven browser only, walkOn): where the camera is, so a walk can tell it has settled
  React.useEffect(() => {
    if (!walkOn() || !graph) return undefined;
    const w = /** @type {any} */ (globalThis);
    w.__swCam = () => { const c = camRef.current, v = viewRef.current; return c && { x: c.x, y: c.y, ppv: c.ppv, total: c.total, W: v.W, DPR: v.DPR }; };
    return () => { delete w.__swCam; };
  }, [graph, camRef, viewRef]);
  const theme = settings && settings.theme;

  // the canvas's colours, re-read when the theme flips (use-web-renderer.js)
  const chromeRef = useChromeTokens(theme, schedule);

  // frame() reads the mode from a ref so it can stay identity-stable across
  // renders; keep that ref in step with the state it mirrors.
  React.useEffect(() => { modeRef.current = mode; schedule(); }, [mode, schedule]);

  // My Web (use-personal-web.js): the reader's links built into the dual
  // rail, rebuilt live; railOpts() is what the rail renderer places them by
  const { personalRef, personalCount, contextCount, skippedCount, pendingCount, railOpts, relink } = usePersonalWeb({
    graph, mode, showUnderlay, camRef, camVRef, viewRef, frame, chromeRef, schedule, resumeRef, focusRef, topbarRef,
  });

  /**
   * Close the empty-web notice for good.
   *
   * The dismissal rides `settings` (vot-state — already exported, counted and
   * shape-checked by the backup) rather than a sixth flag store, so there is no
   * schema bump and no seven-legged registration; and it comes back on a fresh
   * profile because a fresh profile has no key. Local state as well, so the
   * notice goes the moment it is tapped rather than after the settings write
   * round-trips, and so a host with no updateSetting still closes it.
   */
  /* Whether the empty-web notice is on screen. ONE definition: the render
     below and the Escape branch above both read it, because two spellings of
     "is the notice up" is how a keystroke came to dismiss it and leave the
     screen in the same breath. */
  const emptyShown = mode === 'personal' && !!graph && personalCount === 0
    && !emptyDismissed && !(settings && settings.swEmptyDismissed);

  const dismissEmpty = React.useCallback(() => {
    setEmptyDismissed(true);
    if (typeof updateSetting === 'function') updateSetting('swEmptyDismissed', true);
    if (myWebBtnRef.current) myWebBtnRef.current.focus();
  }, [updateSetting]);

  // the WebGL renderer, its lifecycle and the frame's draw (use-web-renderer.js):
  // it writes the elevator's track, the pills' boxes and the overlay's frame
  // (with the targets it drew) that the tap test reads
  // a verse's text for the verse zoom's plates (overlay-renderer drawPlates), in the reader's own Bible
  const textOfRef = React.useRef(/** @type {any} */ (null));
  const translation = settings && settings.translation;
  textOfRef.current = React.useMemo(() => (graph
    ? (/** @type {number} */ v) => passageText(graph, v, undefined, translation)
    : null), [graph, translation]);
  const { noWebGL, glLost, glRetry, retryGL, railZoom, elevatorRef, overlayFrameRef } = useWebRenderer({
    graph, mode, density, setLoadError, resumeRef, glRef, uiRef, wrapRef, topbarRef,
    camRef, camVRef, viewRef, focusRef, viewFor, zoomCapFor, yFrameFor, setCanvas, stepCover, flownRef,
    chromeRef, personalRef, railOpts, drawRef, schedule, capFractionNow, textOfRef,
  });
  // without WebGL2 the canon web is read as a list; My Web draws in Canvas2D
  // and stays up (w3 item 31)
  const listShown = noWebGL && mode !== 'personal';

  // where the reader has been (use-journey.js): each verse they opened is a stop. Back from the reader
  // they stand where they stood; on a new visit on no path yet, with the last one to go back to
  const resumed = !!resumeRef.current;
  const [first] = React.useState(() => ({ initial: (resumeRef.current || keptRef.current || {}).trail, fresh: !resumed || resumeRef.current.off }));
  const journey = useJourney({ flyTo, seekTo, initial: first.initial, fresh: first.fresh, graph });
  // the "Where you left off" the reader put away
  const [putAway, setPutAway] = React.useState(resumed ? resumeRef.current.putAway : -1);

  // where the panel stands (use-panel-layout.js): the root's own size as a layout, and the view an
  // open panel leaves (roomFor), so what a choice will show is known before the panel has its room
  const { layout } = usePanelLayout(wrapRef);
  const roomFor = React.useCallback(() => {
    const v = viewRef.current;
    return v.W > 0 ? areaOf({ W: v.fullW || v.W, H: v.fullH || v.H, DPR: v.DPR }, coverOf(layout, true)) : null;
  }, [viewRef, layout]);

  // what the pointer is on and what is open (use-web-selection.js): the hover
  // chip, Nearby and the open card; the tap test and the handlers the
  // gestures call; the cards' close, Follow, a row's Follow and the zoom row; the
  // panel API (openPanel, closePanel, panel) and the lit set (lightThreads)
  // the filters (web-filters.jsx): the legend's chips, the sheet, the pill and a book name's long
  // press, the canon's only; they open with the resume point's or the saved spot's
  const web = useWebFilters({ graph, mode, density, schedule, setAnnounce,
    initial: (resumeRef.current || (start ? null : keptRef.current) || {}).filters });
  // the web as it is, for a double tap to put back what its first tap changed: Filters too, which the card it opened closed
  const { sheetOpen, setSheetOpen } = web;
  const holdAll = React.useCallback(() => {
    const put = holdView();
    return () => { put(); if (sheetOpen) setSheetOpen(true); };
  }, [holdView, sheetOpen, setSheetOpen]);
  const {
    tip, detail, listOpen, setTip, setDetail, setListOpen,
    handlersRef, dropHover, liftAt, listItems, commitFound, closeCards, followThread, followRow, zoomTo,
    openPanel, lightThreads, row, openRow, hintRow, seeRows, pathStop, openStop,
  } = useWebSelection({
    graph, mode, density, showUnderlay, resumeRef, camRef, viewRef, focusRef, viewFor, yFrameFor,
    personalRef, railOpts, elevatorRef, overlayFrameRef, flyTo, seekTo, isFramed, journey, schedule, setAnnounce, relink, settledAt,
    roomFor, holdView: holdAll, holdBook: web.holdBook, masks: web.on ? web.masks : null,
  });

  // the path on the web while the reader looks at it, and at no other time: its threads, its side
  // paths' in gray, and the numbers the list gives its verses (use-journey.js pathPicture). Likewise
  // the verses a letter cites, while they are listed (letterPicture). It opens with all of them in view
  const inPath = mode !== 'personal' && !!detail && detail.kind === 'path';
  const letterKey = mode !== 'personal' && detail && detail.kind === 'letter' ? detail.letterKey : '';
  const picture = React.useMemo(() => (inPath ? pathPicture(journey.trail) : letterKey ? letterPicture(graph, letterKey) : NO_PATH),
    [inPath, journey.trail, letterKey, graph]);
  React.useEffect(() => {
    if (pathRef.current === picture) return;
    pathRef.current = picture;
    schedule();
  }, [picture, pathRef, schedule]);
  const shows = inPath ? 'path' : letterKey;
  const showedRef = React.useRef(shows);
  React.useEffect(() => {
    const opened = shows && shows !== showedRef.current;
    showedRef.current = shows;
    if (!opened || !graph) return;
    flyTo(pathFrame(picture, graph.total) || { x0: 0, x1: graph.total, y: 0 }, { framed: true });
  }, [shows, picture, graph, flyTo]);

  // the saved spot: the filters and the paths as the reader leaves (the screen goes, or the app
  // is put away, which on a phone may be the last the page hears), from My Web too. Filters nobody touched since
  // the last time are not written over those he had: a door at a verse opens without any. Nor is a path nobody walked
  // on: another window may have, since. A move along the path is kept unless the stored one is another's by now.
  const spotRef = React.useRef(/** @type {any} */ (web.filters));
  const setHereRef = React.useRef(false);
  if (spotRef.current !== web.filters) setHereRef.current = true;
  spotRef.current = web.filters;
  const trailWasRef = React.useRef(journey.trail);
  const walkedRef = React.useRef(false), grewRef = React.useRef(false);
  if (trailWasRef.current !== journey.trail) walkedRef.current = true;
  if (trailWasRef.current.stops.length !== journey.trail.stops.length) grewRef.current = true;
  trailWasRef.current = journey.trail;
  const seenRef = React.useRef(JSON.stringify((keptRef.current || {}).trail || null));
  const snapRef = React.useRef(journey.snapshot);
  snapRef.current = journey.snapshot;
  React.useEffect(() => {
    const keep = () => {
      if (!graph) return;
      const was = readSavedSpot() || { filters: null, trail: null };
      const mine = grewRef.current || (walkedRef.current && JSON.stringify(was.trail) === seenRef.current);
      const trail = mine ? snapRef.current() : was.trail;
      saveSpot(setHereRef.current ? spotRef.current : was.filters, trail);
      if (mine) seenRef.current = JSON.stringify(trail);
      setHereRef.current = walkedRef.current = grewRef.current = false;
    };
    const hidden = () => { if (document.visibilityState === 'hidden') keep(); };
    document.addEventListener('visibilitychange', hidden);
    return () => { document.removeEventListener('visibilitychange', hidden); keep(); };
  }, [graph]);

  // a card or the list is open; beside the web (or at its foot) with Filters, which
  // takes the same place: the one thing that says how much of the root the web has
  const panelOpen = listOpen || !!detail;
  const sideOpen = !!graph && (panelOpen || (web.canon && web.sheetOpen));
  const openPath = React.useCallback(() => { openPanel({ mode: 'path' }); }, [openPanel]);
  /** An earlier path taken up again, or the last visit's: the reader stands at its last verse, and the
   * list opens on it. @param {number} id  its last stop */
  const takePath = React.useCallback((id) => { journey.go(id, { mode: 'path' }); }, [journey]);
  usePanelCover({ layout, open: sideOpen, coverTo, wrapRef });
  // the how-to-read card, and the first visit's line, give way to the first card the reader opens (the
  // dead-control hunt, 2026-10-22: the card lay over a verse card opened from Go to, and the tap meant
  // for "Open in reader" closed the card); the menu still opens it over a card already open
  const panelWas = React.useRef(panelOpen);
  React.useEffect(() => {
    if (panelOpen && !panelWas.current && (guideOpen || firstVisit)) closeGuide();
    panelWas.current = panelOpen;
  }, [panelOpen, guideOpen, firstVisit, closeGuide]);
  // WA4 (w-menu): the ⋯ is always the menu, holding only the rare things; the strip's controls
  // moved to the title (the switch) and the bottom bar (Go to, Filters, List, the zoom)
  const collapse = true;
  const [menuOpen, setMenuOpen] = React.useState(false);
  const controlsRef = React.useRef(/** @type {HTMLDivElement | null} */ (null));
  const moreBtnRef = React.useRef(/** @type {HTMLButtonElement | null} */ (null));
  React.useEffect(() => { if (!collapse) setMenuOpen(false); }, [collapse]);
  React.useEffect(() => {
    // the keyboard goes to the first row (MoreMenu.jsx, the same): the rows stand before the button, so Tab went past them
    const first = /** @type {HTMLElement | null} */ (menuOpen && controlsRef.current && controlsRef.current.querySelector('.sw-mrow'));
    if (first) first.focus();
  }, [menuOpen]);
  // on the web such a press does nothing more
  usePressOutside(menuOpen, [controlsRef], (e) => { setMenuOpen(false); spendPress(e, wrapRef.current); });
  // Android Back (and the app's Escape dispatcher) closes the open menu instead of leaving the web: the menu is the
  // only way to the guide and About the data, so it is a layer like the panels (use-web-keys.js registers those).
  useModalRegistry({ id: 'scripture-web-menu', dismiss: () => { setMenuOpen(false); if (moreBtnRef.current) moreBtnRef.current.focus(); }, active: collapse && menuOpen });
  /** A control in the menu closes the menu as it acts, and goes from sight with it: the web has the keyboard. @param {() => void} act */
  const fromMenu = (act) => () => { wrapRef.current.focus({ preventScroll: true }); act(); setMenuOpen(false); };
  // what Share sends: the verse, the chapter or the thread whose card is open; My Web's are his own links
  const sharedAt = graph && mode === 'canonical' ? webPlace(graph, detail) : null;

  // the go-to (goto.jsx): its header slot (goTo.button, first in the control
  // row) and what it puts over the canvas (goTo.box: the box, and the names at the web's edges)
  const goTo = useGoTo({ graph, flyTo, seekTo, openPanel, journey, lightThreads, setAnnounce, start,
    closePanel: closeCards, openRow, density, translation, mode, camRef, viewRef, focusRef, onFrame, rootRef: wrapRef });

  // ── gestures — imperative, never React state per frame ──────────────────
  // Wiring itself lives in gestures.js (attachWebGestures) — a pure move, so
  // it can be exercised with real dispatched DOM events instead of only a
  // screenshot. This effect just owns the mount guard and hands over refs.
  // W52: listShown and glRetry are deps because the fallback unmounts .sw-root
  // and Try again mounts a NEW one; without them the listeners stayed on the
  // first, detached root and the web came back dead to every drag and pinch.
  // loadError likewise (refactor bug #2): the error panel reused the root's node,
  // and a drag on it reached a camera the failed build never made.
  React.useEffect(() => {
    const el = wrapRef.current;
    if (!el || !graph || listShown || loadError) return;
    return attachWebGestures(el, {
      loc, dpr: () => viewRef.current.DPR, cam: () => camRef.current, camFor,
      view: () => viewRef.current, handlers: () => handlersRef.current,
      // a gesture takes the camera: the chip drops and a running fly stops
      live: () => { live(); dropHover(); cancelFly(); },
      schedule, maxZoom: (c) => zoomCapFor(c || camRef.current), clampCamera, zoomAbout, xToVerse,
      yFrame: yFrameFor, lift: liftAt, animate,
    });
  }, [graph, listShown, loadError, glRetry, schedule, loc, camFor, zoomCapFor, live, dropHover, cancelFly, yFrameFor, liftAt, viewRef, camRef,
    handlersRef, animate]);

  /** Reset one rail's camera to fit (r2: each rail has its own). */
  const resetRail = React.useCallback((which) => {
    const v = viewRef.current;
    const c = which === 'top' ? camVRef.current : camRef.current;
    if (!c) return;
    // a running fly would carry on over the reset (w4); resetView flies after this, not before
    cancelFly();
    c.ppv = fitPPV(c, v.W);
    c.x = c.total / 2;
    clampCamera(c, v.W, zoomCapFor(c));
    schedule();
  }, [camRef, camVRef, schedule, viewRef, zoomCapFor, cancelFly]);

  const resetView = React.useCallback(() => {
    const cam = camRef.current;
    if (!cam) return;
    // A4 (the navigation stream): Reset flies home, eased (instant under reduced motion), to the
    // whole canon at fit across the whole view, on the baseline: y 0 is explicit, Reset MEANS
    // the baseline whatever clamp a later edit puts after it
    if (camVRef.current) resetRail('top');
    flyTo({ x0: 0, x1: cam.total, y: 0 });
    focusRef.current = focusState();
    // the reader's paths stay (2026-11-03): Reset is the view's; the pill is the way back to
    // where they were, and the path's own Clear the way to forget them
    setDetail(null); setListOpen(false); setTip(null); schedule();
  }, [camRef, flyTo, camVRef, resetRail, focusRef, schedule, setDetail, setListOpen, setTip]);

  /** "Whole web": the camera alone. What is open stays open and lit, so a verse's threads or a chosen
   * line are seen whole across the canon (it closed the card, and the threads went out with it). */
  const wholeWeb = React.useCallback(() => {
    const cam = camRef.current;
    if (!cam) return;
    flyTo({ x0: 0, x1: cam.total, y: 0 });
  }, [camRef, flyTo]);

  const toggleChrome = React.useCallback(() => {
    const next = !chromeHidden;
    try {
      if (next) sessionStorage.setItem(CHROME_HIDDEN_KEY, '1');
      else sessionStorage.removeItem(CHROME_HIDDEN_KEY);
    } catch (_e) { /* private mode: the toggle still works for this mount */ }
    setChromeHidden(next);
  }, [chromeHidden]);

  /** Scripture / My Web. The chosen line goes with the cards: a link's index and a canon thread's
   * index number two different graphs, so a focus kept across the switch spotlit an unrelated
   * line in the other web, with nothing open for Escape or Back to close (sweep v5, 2026-10-14). */
  const webCamsRef = React.useRef(/** @type {Record<string, { x: number, ppv: number, y: number, view: any }>} */ (resumed ? resumeRef.current.cams : {}));
  const switchMode = React.useCallback((next) => {
    // w4: a fly under way (a go-to, a Follow, Reset) stops where it is: it drives camRef, which is
    // My Web's Bible rail too, so it carried on into the other web; and the canon's density hint
    // goes with the canon (My Web has no density)
    cancelFly();
    // w4 device check (d19): camRef is My Web's Bible rail too, so My Web opened at the canon's zoom
    // (12x round 2 Samuel), the reader's links flat off the frame until Reset Bible. Each web keeps
    // its own camera: the one left is kept, the other's put back, and My Web's Bible rail opens at
    // fit the first time
    const cam = camRef.current, was = modeRef.current;
    if (cam && next !== was) {
      webCamsRef.current[was] = { x: cam.x, ppv: cam.ppv, y: cam.y > 0 ? cam.y : 0, view: viewRef.current };
      const back = webCamsRef.current[next];
      // left beside an open panel, or not: its verses come back, not its px a verse
      if (back) { Object.assign(cam, { x: back.x, ppv: back.ppv, y: back.y }); keepView(cam, back.view, viewRef.current, next === 'personal'); }
      else if (next === 'personal' && viewRef.current && viewRef.current.W > 0) {
        const v = viewRef.current;
        cam.ppv = fitPPV(cam, v.W);
        cam.x = cam.total / 2;
        cam.y = 0;
        clampCamera(cam, v.W, zoomCapFor(cam));
      }
      schedule();
    }
    if (hintTimer.current) { clearTimeout(hintTimer.current); hintTimer.current = 0; }
    setHint('');
    // the trail is the canon's: it waits, unseen, while My Web is up
    closeCards();
    setMode(next);
  }, [closeCards, cancelFly, camRef, modeRef, viewRef, zoomCapFor, schedule]);

  // The two webs open each other's cards. A verse is read on the Scripture Web, where all it is
  // connected to is, so "Go to this verse" on My Web goes there; and the way back from it, in the panel
  // or the phone's, is the My Web card it was opened from
  const acrossRef = React.useRef(/** @type {null | { spec?: any, parent?: any, found?: any }} */ (null));
  // the cards on the way here, each as it was left (web-panel.jsx cardOnWay): kept over to the other web, gone once closed
  const wayRef = React.useRef(/** @type {any[]} */ (resumed ? resumeRef.current.way : []));
  React.useEffect(() => { if (!panelOpen && !acrossRef.current) wayRef.current.length = 0; }, [panelOpen]);
  React.useEffect(() => {
    const to = acrossRef.current;
    acrossRef.current = null;
    if (to) { if (to.spec) openPanel(to.spec, { parent: to.parent }); else commitFound(to.found, { frame: false }); }
  }, [mode, openPanel, commitFound]);
  // "See in My Web" named a link: its card, once its thread is drawn (an end in the studies waits for them),
  // unless the reader has opened something of his own by then
  React.useEffect(() => {
    if (detail || mode !== 'personal') mineRef.current = false;
    const personal = personalRef.current;
    const index = linkIndexById(personal && personal.graph, /** @type {any} */ (mineRef.current));
    if (index >= 0) commitFound(describeFound({ kind: 'link', index }, { g: graph, personal, density }));
  }, [personalCount, personalRef, detail, mode, commitFound, graph, density]);
  const openFrom = React.useCallback((/** @type {any} */ spec, /** @type {any} */ opts) => {
    if (mode !== 'personal' || spec.mode !== 'verse') return openPanel(spec, opts);
    acrossRef.current = { spec, parent: detail };
    switchMode('canonical');
    return true;
  }, [mode, openPanel, detail, switchMode]);
  const choose = React.useCallback((/** @type {any} */ found, /** @type {any} */ opts) => {
    if (mode === 'personal' || !(found.shelf || found.kind === 'link' || found.kind === 'underlay')) { commitFound(found, opts); return; }
    acrossRef.current = { found };
    switchMode('personal');
  }, [mode, commitFound, switchMode]);

  const closeFilters = React.useCallback(() => setSheetOpen(false), [setSheetOpen]);
  // Filters and the docked panel share the right edge: a card or the list that opens (or
  // changes) while Filters is up takes its place, in the same render: a panel under the sheet is hidden, and
  // could not take the keyboard as it opens; My Web has none, and they do not spring open on the way back from it
  const beside = mode === 'personal' ? mode : listOpen || detail;
  const [stood, setStood] = React.useState(beside);
  // but not the card of a stop he was on the way back to as he pressed Filters: it comes up under them
  const [under, setUnder] = React.useState(-1);
  if (stood !== beside) {
    setStood(beside);
    if (beside && (listOpen || under < 0 || under !== journey.trail.at)) setSheetOpen(false);
    setUnder(-1);
  }
  const pressFilters = (open = !sheetOpen) => { setUnder(open && journey.flying() ? journey.trail.at : -1); setSheetOpen(open); };

  // Escape, Android Back and the web's own keys (use-web-keys.js): one layer
  // closes a press, then the keys pan, climb, zoom and reset
  // the system Back does what the panel shows: "Back to ..." over a card, else the path's bar, back to
  // the verse before
  const trailBack = React.useCallback(() => {
    const parent = parentOf(journey, mode, detail, listOpen);
    if (parent) { choose(parent, { frame: false }); return true; }
    return pathBarOver(journey, mode, detail, listOpen) ? !!journey.back() : false;
  }, [journey, mode, detail, listOpen, choose]);
  // My Web's line as seen: a panel, the turn-your-phone line, the guide and hidden controls all put it
  // away, so Back and Escape then close what is on screen, not a line nobody can see (dismissed for good)
  const emptyUp = emptyShown && !sideOpen && !turnLine && !guideShown && !chromeHidden;
  const { onKeyDown, onFocus, goBack } = useWebKeys({
    filtersOpen: web.canon && web.sheetOpen, closeFilters, trailBack,
    graph, guideOpen: guideShown, emptyShown: emptyUp, listOpen, detail, tip, closeGuide, dismissEmpty, closeCards,
    camRef, camVRef, lastRailRef, viewRef, focusRef, modeRef, personalRef, zoomCapFor, yFrameFor,
    resetView, onBack, dropHover, setAnnounce, schedule, cancelFly, goTo,
  });
  backRef.current = goBack;

  /** The web as it stands, for the one who comes back to it. */
  const placeRef = React.useRef(/** @type {any} */ (null));
  placeRef.current = () => {
    const at = (/** @type {any} */ cam) => cam && Object.assign({}, cam, { view: viewRef.current });
    return camRef.current ? { mode: modeRef.current, cam: at(camRef.current), camV: at(camVRef.current), cams: Object.assign({}, webCamsRef.current),
      focus: Object.assign({}, focusRef.current), detail, row, pathStop, way: wayRef.current.map((card) => Object.assign({}, card)),
      filters: web.filters, trail: journey.snapshot(), off: !journey.here, putAway } : null;
  };
  // another of the app's tabs came on: what a page shows is kept with its tab (utils/tab-view.js), for as long as the app is open
  React.useEffect(() => () => {
    const on = tabOnScreen();
    if (on && on !== tab) resumeWeb[tab] = placeRef.current();
  }, [tab]);

  const openEndpoint = React.useCallback((endpoint) => {
    if (!endpoint || typeof navigateToLink !== 'function') return;
    // a Ctrl-click's place opens in a tab of its own, whose Back comes here too
    for (const id of [tab, tabItOpensIn(tab)]) resumeWeb[id] = placeRef.current();   // each its own: a tab changes what it was given
    // meta.sourceLetterTitle is what the reader's back pill is labelled with,
    // and the hook snapshots the current screen as the return target — so a
    // jump from here comes back HERE.
    navigateToLink(endpoint, { sourceLetterTitle: 'The Scripture Web', lit: true });
  }, [navigateToLink, tab]);

  // lw-ui-18: where the key goes (legend-fit.js). Measured off the bar as laid out, on every change of
  // what the bar holds and on any resize of it or the key (a font arriving): the key stays in the bar where
  // pills + key + zoom fit, takes its own row above it on a tablet, and keeps the cues that fit on a phone on its side.
  const wbotRef = React.useRef(/** @type {HTMLDivElement | null} */ (null));
  const [legendAt, setLegendAt] = React.useState(/** @type {import('../scripture-web/legend-fit.js').LegendPlace} */ ('cues-off'));
  const compactNow = !!(layout && layout.compact);
  const layoutW = layout ? layout.w : 0;
  React.useLayoutEffect(() => {
    const bar = wbotRef.current;
    // until the web is laid out nothing says it is a phone: its key stood on the book names for a moment, as a tablet's does
    if (!bar || !layoutW) return undefined;
    const read = () => setLegendAt(measureLegend(wbotRef.current, compactNow));
    read();
    if (typeof ResizeObserver !== 'function') return undefined;
    // and the web is drawn again: the last frame was made before the key took its new size, so its names stood on it
    const ro = new ResizeObserver(() => { read(); chromeMoved(bar); schedule(); });
    ro.observe(bar);
    const key = bar.querySelector('.sw-legend'), line = bar.querySelector('.sw-legend-line');
    if (key) ro.observe(key);
    if (line) for (const k of line.children) ro.observe(k);
    return () => ro.disconnect();
  }, [compactNow, layoutW, mode, graph, railZoom.whole, sideOpen, web.on, chromeHidden, schedule]);
  React.useEffect(() => { schedule(); }, [legendAt, schedule]);   // moved without another size, too: the book names stand clear of where it now is

  // ── render ──────────────────────────────────────────────────────────────
  if (loadError) return loadErrorPanel(loadError, retryLoad, onBack, !!(layout && layout.compact));
  if (listShown && graph) {
    // A7: the web read as a list instead of a dead end (WebFallbackList.jsx).
    // It opens where the reader was when a live web lost its context for good (w4), and on a
    // cold start with no WebGL2 on what a door was opened for, or else the reader's last Bible
    // chapter (HistoryStore, newest first).
    const was = glLost ? webChapter(graph, detail, camRef.current, viewRef.current ? viewRef.current.W : 0) : -1;
    const hist = was < 0 && typeof HistoryStore !== 'undefined' ? HistoryStore.list() : [];
    const lastCh = (hist || []).find((h) => h && h.type === 'chapter' && h.bookId && h.chapterNum);
    const { verse, book, chapter = 1, letterKey } = /** @type {any} */ (start || {});
    const at = verse || (book ? { bookId: book, chapter } : lastCh || {}), quoted = letterPassages(graph, letterKey)[0];
    const verseOf = (/** @type {any} */ ref) => graph.chapters[ref.chapterIndex][2] + ref.verse - 1;
    return (
      <BibleLang.Provider value={bibleLang(translation)}><WebFallbackList graph={graph} start={start}
        initialChapter={was >= 0 ? was : quoted ? graph.chapterOfVerse[quoted.verse] : startChapter(graph, at.bookId, at.chapter || at.chapterNum)} fromWeb={was >= 0}
        // the reader's back pill names the web, as openEndpoint's does (s22.4: it came back unlabelled)
        onOpen={(ref) => navigateToLink && navigateToLink({ type: 'bible', bookId: ref.bookId, chapter: ref.chapter, verse: ref.verse,
          verseEnd: ref.end && ref.verse + ref.end - verseOf(ref) }, { sourceLetterTitle: 'The Scripture Web' })}
        onRetry={retryGL} onMyWeb={() => switchMode('personal')}
        onBack={onBack} verseText={(ref) => passageText(graph, verseOf(ref), ref.end, translation)} /></BibleLang.Provider>
    );
  }
  // (noWebGL is only ever set by the renderer effect, which needs the graph,
  // and the graph is never cleared once loaded: the list above is the one
  // no-WebGL face.)

  /** WA4: + and − press the web's own zoom keys on its root. @param {string} key */
  const zoomKey = (key) => {
    const el = wrapRef.current;
    if (!el) return;
    onKeyDown(/** @type {any} */ ({ key, target: el, currentTarget: el, ctrlKey: false, metaKey: false, altKey: false,
      shiftKey: false, preventDefault() {}, stopPropagation() {} }));
  };

  return (
    <>
    <div className={'sw-root' + (rotated ? ' sw-rotated' : '') + (chromeHidden ? ' sw-chrome-hidden' : '')
      // the layout classes from the root's own box (use-panel-layout.js); sw-narrow agrees with the
      // renderer's classList toggle, so a re-render cannot drop it
      + (layout && layout.narrow ? ' sw-narrow' : '') + (layout && layout.compact ? ' sw-compact' : '')
      + (sideOpen ? ' sw-panel-open' : '') + (mode !== 'personal' && railZoom.whole ? ' sw-zoomed' : '') + (collapse ? ' sw-collapse' : '') + (collapse && menuOpen ? ' sw-menu-open' : '')
      + (legendAt === 'row' ? ' sw-legend-row' : legendAt === 'bar' ? '' : ' sw-' + legendAt)}
      ref={wrapRef} data-panel={sideOpen ? (layout && layout.sheet ? 'sheet' : layout && layout.tight ? 'tight' : 'dock') : undefined} data-density={density}
      tabIndex={0} onKeyDown={onKeyDown} onFocus={onFocus}
      role="application"
      aria-label="The Scripture Web, a map of how the verses connect"
      aria-describedby="sw-a11y-help">
      {/* its own click listener, for Chrome on Android: without one a tap on GEN went to the Go to button beside it */}
      <canvas className="sw-canvas sw-canvas-gl" ref={glRef} aria-hidden="true" onClick={() => {}} />
      <canvas className="sw-canvas sw-canvas-ui" ref={uiRef} aria-hidden="true" />

      {!graph && <div className="sw-loading">Loading the web…</div>}

      {/* THE PAGE'S OWN CHROME, in the web's own box: all of the root, or what an open panel leaves of
          it (use-panel-layout.js paintCover), so nothing here has to know that a panel is open */}
      <div className="sw-area" ref={areaRef}>
      <div className="sw-topbar" ref={topbarRef}>
        {/* one step back, as the phone's own Back takes it (use-web-keys.js goBack) */}
        <button type="button" className="sw-btn sw-btn-icon" data-sw-goto-back=""
          onClick={goBack} aria-label="Back">
          <IconFrame w="1.5" size="20"><path d="M15 18l-6-6 6-6" /></IconFrame>
        </button>
        <div className="sw-title">
          <h1 className="sw-sr-only">{mode === 'personal' ? 'My Web' : 'The Scripture Web'}</h1>
          <div className="sw-seg sw-wname" role="radiogroup" aria-label="Which web">
            <button type="button" className={'sw-seg-btn' + (mode === 'canonical' ? ' is-on' : '')}
              role="radio" aria-checked={mode === 'canonical'} onClick={() => switchMode('canonical')}>Scripture Web</button>
            <button type="button" ref={myWebBtnRef} className={'sw-seg-btn' + (mode === 'personal' ? ' is-on' : '')}
              role="radio" aria-checked={mode === 'personal'} onClick={() => switchMode('personal')}>My Web</button>
          </div>
          {mode === 'personal' && compactNow && sideOpen ? null /* a card open on a phone: the line fell under the switch and pushed the web down */ : mode === 'personal'
            /* "N links · M from Timothy's notes" (r2-05), the invitation with no
               links (R3), and the links not on the web said, never dropped (item
               27): describe.js, the My Web stream's words */
            ? <div className="sw-said">
              {/* FA (w-mine0, w-list): with no links the empty card says how; the bar adds no second invitation (mock) */}
              {personalCount > 0 ? <p>{myWebHeadline(personalCount, contextCount)}</p> : null}
              {skippedCount > 0 && <p>{myWebSkippedLine(skippedCount, pendingCount)}</p>}
            </div>
            /* The count shown, alone: "15,402 of 63,418" read as a fraction of
               something the reader had not asked about (Corbin, 2026-09-11:
               "just keep x connections"); the density hint that flashes on a
               switch is where the two densities are explained. */
            : null /* WA4: the count is the key's second line, with the credit */}
          {/* the density's line after a switch: seen here, said by .sw-live (one live region) */}
          {hint ? <div className="sw-hint" aria-hidden="true">{hint}</div> : null}
        </div>
      </div>

      <div className="sw-controls" ref={controlsRef}>
        {/* THE MENU (WA4, w-menu): the drop-down the ⋯ opens, the rare things only: the guide, hiding
            the controls, My Web's notes toggle, and where the data comes from */}
        <div className="sw-menu sw-wmenu" id="sw-menu">
          {sharedAt ? (
            <button type="button" className="sw-mrow" onClick={fromMenu(() => { void shareAndSay(sharedAt.name + ' · The Scripture Web\n' + webLink(sharedAt)); })}>
              <UiIcon name="share" /><span>Share<small>{sharedAt.name}</small></span>
            </button>
          ) : null}
          {graph ? (
            <button type="button" className="sw-mrow" onClick={fromMenu(() => setGuideOpen(true))} aria-haspopup="dialog">
              <UiIcon name="help" />How to read this web
            </button>
          ) : null}
          <button type="button" className="sw-mrow" onClick={fromMenu(toggleChrome)}>
            <UiIcon name="full" /><span>Hide the controls</span>
          </button>
          {/* My Web keeps its notes toggle (the canon's density is the Filters sheet's Strength row) */}
          {mode === 'canonical' ? null : (
            <button type="button" className={'sw-mrow sw-toggle' + (showUnderlay ? ' is-on' : '')} role="switch" aria-checked={showUnderlay}
              onClick={fromMenu(() => { setShowUnderlay(!showUnderlay); schedule(); })}
              aria-label={'Timothy’s notes · ' + (contextCount > 0 ? contextCount.toLocaleString() : '…') + ' citations'}>
              <UiIcon name="note" /><span>Timothy&rsquo;s notes<small>{showUnderlay ? 'Shown' : 'Hidden'} · {contextCount > 0 ? contextCount.toLocaleString() : '…'}</small></span>
            </button>
          )}
          {graph ? (
            <button type="button" className="sw-mrow" onClick={fromMenu(() => setGuideOpen('about'))} aria-haspopup="dialog">
              <UiIcon name="info" /><span>About the data<small>OpenBible.info, CC-BY</small></span>
            </button>
          ) : null}
        </div>
        <TabsNavBtn />
        {collapse ? (
          <button type="button" ref={moreBtnRef} className={'sw-btn sw-btn-icon sw-more-btn' + (menuOpen ? ' is-on' : '')}
            aria-label="More controls" aria-expanded={menuOpen} aria-controls="sw-menu" onClick={() => setMenuOpen(!menuOpen)}>
            <IconFrame solid size="20">
              <circle cx="5" cy="12" r="1.8" /><circle cx="12" cy="12" r="1.8" /><circle cx="19" cy="12" r="1.8" />
            </IconFrame>
          </button>
        ) : null}
      </div>

      {/* the how-to-read card's button: the corner above the hide-all
          button, off the controls strip (which it overflowed on a phone). It waits for the web
          as the card does (w4 review: pressed during the load it showed nothing, then opened the
          card late and unasked when the web arrived). Before the hide-all button in the DOM, as it
          is drawn left of it (or above it), so Tab crosses the pair left to right (w4 review) */}

      {/* HIDE THE CONTROLS — outside everything it hides, because it is the way
          back; bottom-right, the one free corner on the smallest frame (app.css
          says why). Hidden means the topbar and the strip (the pills, Reset, the
          counter); the book rail on the UI canvas and the colour key stay, because
          they are how the web is read, not how it is driven (Corbin, 2026-09-11:
          "keep the web legend (the books at the bottom, etc) but just hide the
          interactable UI"). "Show controls" in words, because it is the only way back (the menu's
          "Hide the controls" is what hides them). */}
      {chromeHidden ? <button type="button" className="sw-btn sw-btn-icon sw-hide-all" onClick={toggleChrome}>
        <IconFrame w="1.5" size="20">
          {/* an eye (the fullscreen brackets read as fullscreen; ideas audit A10.8) */}
          <path d="M2.5 12s3.5-6.5 9.5-6.5 9.5 6.5 9.5 6.5-3.5 6.5-9.5 6.5S2.5 12 2.5 12z" />
          <circle cx="12" cy="12" r="2.75" />
        </IconFrame>
        <span className="sw-hide-label">Show controls</span>
      </button> : null}
      {goTo.box}
      {/* the panel closed: the way back to the reader's path, or to where they left off */}
      {mode !== 'personal' && graph && !sideOpen && !chromeHidden && !goTo.isOpen ? (
        <PathPill journey={journey} put={putAway} onPut={setPutAway} onPath={openPath} />
      ) : null}
      {firstVisit && graph && mode !== 'personal' && !turnLine && !sideOpen && !guideShown && !web.on && !chromeHidden && !goTo.isOpen ? (
        <FirstLine onMore={() => setGuideOpen(true)} onClose={closeGuide} />
      ) : null}
      {/* the pill names what is on; with the sheet open the sheet's own count does */}
      {web.canon && graph && !web.sheetOpen ? <FilterPill web={web} chooseDensity={chooseDensity} onOpen={() => pressFilters(true)} /> : null}
      {emptyUp ? <FirstLine mine onMore={() => setGuideOpen(true)} onClose={dismissEmpty} /> : null}
      {tip && <TipChip info={tip} viewport={viewRef.current} />}
      {/* THE BOTTOM BAR (WA4, w-main): Go to, Filters (a count when any is on), List (was Nearby); the key
          with the count and the OpenBible.info credit (Q5) on its second line; Whole web while zoomed in;
          the zoom pair. The go-to's button is goto.jsx's (null in My Web). */}
      <div className="sw-wbot" ref={wbotRef}>
        <div className="sw-wpills">
          {goTo.button}
          {web.canon && graph ? (
            <button type="button" className={'sw-btn sw-wfilters' + (web.on || web.sheetOpen ? ' is-on' : '')}
              aria-expanded={web.sheetOpen} aria-haspopup="dialog" onClick={() => pressFilters()}
              aria-label={web.on ? 'Filters, ' + web.labels.length + ' on' : undefined}>
              <UiIcon name="filter" />Filters{web.on ? <span className="sw-wpill-count" aria-hidden="true">{web.labels.length}</span> : null}
            </button>
          ) : null}
          <button type="button" className={'sw-btn sw-wlist' + (listOpen ? ' is-on' : '')}
            // under Filters the open list is not seen: List brings it back rather than closing it unseen
            onClick={() => { if (listOpen && web.sheetOpen) closeFilters(); else { if (listOpen) lightThreads(null); setListOpen(!listOpen); } }}
            aria-expanded={listOpen} aria-haspopup="dialog"><UiIcon name="list" />List</button>
        </div>
        {/* the key, and the OpenBible.info credit as its tail (Q5): read, not hidden */}
        <div className="sw-legend">
          <div className="sw-legend-line">{legendFor(mode, graph && graph.attribution, web.canon && graph ? legendChips({ web }) : null)
            .filter((/** @type {any} */ el) => !(el && el.key === 'credit'))}</div>
          {/* WA5: the count its own span, so a card open can let it go and keep the credit (app.css WA5 web) */}
          <div className="sw-legend-sub">{mode !== 'personal' && graph ? (
            <span className="sw-legend-count">{web.shown.toLocaleString() + (web.on ? ' shown' : ' connections')}{KEY_DOT}</span>
          ) : null}{mode === 'personal' && graph && !(personalCount + skippedCount) ? (
            <span className="sw-legend-count">No links of yours yet{KEY_DOT}</span>
          ) : null}<span className="sw-credit">{creditLine((graph && graph.attribution) || '', sideOpen)}</span></div>
        </div>
        <div className="sw-wbot-end">
          {mode !== 'personal' && graph && railZoom.whole ? (
            <button type="button" className="sw-btn sw-whole" onClick={wholeWeb}>Whole web</button>
          ) : null}
          <div className="sw-wzoom" role="group" aria-label="Zoom">
            <button type="button" className="sw-btn" aria-label="Zoom out" onClick={() => zoomKey('-')}><UiIcon name="minus" /></button>
            <button type="button" className="sw-btn" aria-label="Zoom in" onClick={() => zoomKey('+')}><UiIcon name="plus" /></button>
          </div>
        </div>
      </div>
      {mode === 'personal' && railZoom.top ? (
        <button type="button" className="sw-btn sw-rail-reset sw-rail-reset-top" aria-label="Reset the Volumes rail"
          data-wheel-through="1" onClick={() => resetRail('top')}>Reset Volumes</button>
      ) : null}
      {mode === 'personal' && railZoom.bottom ? (
        <button type="button" className="sw-btn sw-rail-reset sw-rail-reset-bottom" aria-label="Reset the Bible rail"
          data-wheel-through="1" onClick={() => resetRail('bottom')}>Reset Bible</button>
      ) : null}
      </div>
      {guideShown && <HowToReadGuide onClose={closeGuide} mode={mode} about={guideOpen === 'about'}
        home={() => wrapRef.current} />}
      {/* THE PANEL (web-panel.jsx): one beside the web while anything is open; Nearby
          over the open card, the precedence the state has */}
      {panelOpen && graph ? (
        <WebPanel graph={graph} mode={mode} density={density} translation={translation}
          compact={!!(layout && layout.compact)} way={wayRef.current}
          listOpen={listOpen} listItems={listItems} masks={web.on ? web.masks : null}
          detail={detail} journey={journey}
          row={row} onRow={openRow} onHint={hintRow} onSeen={seeRows} pathStop={pathStop} onStop={openStop} onPath={takePath}
          lensOn={mode !== 'personal' && !!(camRef.current && viewRef.current.W && lensRange(graph, camRef.current, viewRef.current.W))}
          onClose={closeCards} onChoose={choose} openPanel={openFrom} followThread={followThread}
          followRow={followRow} zoomTo={zoomTo} onOpen={openEndpoint} lightThreads={lightThreads} />
      ) : null}
      {/* Filters shares the panel's place: after it here, so opened over a card it is the one seen
          (and the first Back closes it); a card or the list opening puts it away (the effect above) */}
      {web.canon && graph && web.sheetOpen ? (
        <FilterSheet web={web} graph={graph} density={density} chooseDensity={chooseDensity} />
      ) : null}
      <div className="sw-live" role="status" aria-live="polite">{announce}</div>
      <div id="sw-a11y-help" className="sw-sr-only">{mode === 'personal' ? MY_WEB_KEYS_HELP : WEB_KEYS_HELP}</div>
    </div>
    {turnLine && !sideOpen ? <p className="sw-turn-line" role="status">Turn your phone sideways.</p> : null}
    </>
  );
}

/* The graph asset's loader lives in utils/scripture-web/web-data.js; it is
   still exported from here, where _entry-d.js imports it. */
export { ensureScriptureWebData };
