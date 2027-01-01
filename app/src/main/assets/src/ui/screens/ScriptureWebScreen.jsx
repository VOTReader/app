/* The Scripture Web: every cross-reference as one zoomable web, and the same web for the reader's own links (My Web).
   #gl (WebGL2) draws the arcs, #ui (Canvas2D) the ruler and the names.
   Nothing that runs per frame touches React state: gestures write the camera ref, and a dirty flag draws the next
   frame. */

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
import { WebPanel, subjectKey } from '../scripture-web/web-panel.jsx';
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

/* HIDE ALL, for this session and tab only: the next visit opens with the controls. The key is removed, never '0', so a
   default is never taken for a choice. */
const CHROME_HIDDEN_KEY = 'vot-sw-chrome-hidden';

/**
 * The dot between the key's count and its credit, drawn on their space (app.css): gone with it where the credit takes a
 * line of its own.
 */
const KEY_DOT = <span className="sw-legend-dot"> </span>;

/** How long the one "turn your phone" line stays up, ms; app.css fades it over the same time. */
const TURN_LINE_MS = 6000;

/* Where the reader was when they opened a verse from the web, for the Back to it: the screen unmounts while the reader
   is up. In memory only; the next mount takes it. One for each of the app's tabs, by its id. */
let resumeWeb = /** @type {Record<string, any>} */ ({});
/* THE SAVED SPOT: the filters and the paths, kept on this device (never in a backup) for the next visit. A door in and
   a resume point win over it. The camera's place is not kept: a visit opens on the whole web. */
const SPOT_KEY = 'vot-sw-spot';
/** The saved spot, or null: its filters, and its paths as use-journey.js restoreTrail reads them. */
export function readSavedSpot() {
  try {
    const s = JSON.parse(localStorage.getItem(SPOT_KEY) || 'null');
    return s && typeof s === 'object' ? { filters: s.filters || null, trail: s.trail || null } : null;
  } catch (_e) { return null; }
}
/**
 * Keep the filters and the reader's paths (use-journey.js trailForStorage) for the next visit.
 * @param {any} filters @param {any} [trail]
 */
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
  // The door this visit came by, taken once: another of the app's tabs may show the web too, and is not opened by it.
  const [start] = React.useState(door);
  React.useEffect(() => { /** @type {any} */ (window).navHandoff?.clear('webStart'); }, []);
  // The owner wants no audio on the Scripture Web: entering pauses the player where it is.
  useNoAudioHere();
  // Taken once per mount (a ref survives StrictMode's second render; the module slot does not). A start wins over it,
  // and the resume point is spent either way.
  const resumeRef = React.useRef(/** @type {any} */ (undefined));
  // back from the reader the web is as it was left; any other visit opens on the whole of it
  const keptRef = React.useRef(/** @type {any} */ (undefined));
  if (resumeRef.current === undefined) {
    keptRef.current = readSavedSpot();
    resumeRef.current = (!start && resumeWeb[tab]) || null;
    delete resumeWeb[tab];
  }
  // A door straight into My Web (navHandoff 'webMine'), taken once; a link's id opens its card (below).
  const mineRef = React.useRef(/** @type {string | boolean | undefined} */ (undefined));
  if (mineRef.current === undefined) {
    const h = typeof window !== 'undefined' ? /** @type {any} */ (window).navHandoff : null;
    mineRef.current = (h && h.peek && h.peek('webMine')) || false;
    if (mineRef.current) { h.clear('webMine'); resumeRef.current = null; }
  }
  const glRef = React.useRef(null);
  const uiRef = React.useRef(null);
  const wrapRef = React.useRef(null);
  const { drawRef, schedule, live, capFractionNow, animate, onFrame } = useFrameScheduler();
  const backRef = React.useRef(onBack);   // the page's own Back (goBack, below): the phone's first one only leaves full screen
  const { rotated, loc } = useForcedLandscape(schedule, () => backRef.current && backRef.current());
  /* On an upright phone the web is drawn sideways: one upright line says to turn the phone, once per profile. It stands
     outside the rotated root, takes no taps, and goes when its time is up or the phone is turned. */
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

  const { graph, loadError, setLoadError, retryLoad } = useWebGraph();
  const [mode, setMode] = React.useState(() => (mineRef.current ? 'personal' : (resumeRef.current && resumeRef.current.mode) || 'canonical'));   // 'canonical' | 'personal'
  // The empty-web notice hands the focus back here as it closes, not to the top of the document.
  const myWebBtnRef = React.useRef(null);
  const [emptyDismissed, setEmptyDismissed] = React.useState(false);
  /* The "how to read this web" card; 'about' opens it on the menu's About the data. */
  const [guideOpen, setGuideOpen] = React.useState(/** @type {boolean | string} */ (false));
  /* The first visit's one line on what a thread is, instead of the card over a picture not yet seen. Gone with its x or
     the first thing opened, and not shown again (settings.swGuideSeen, the card's own flag). */
  const [firstVisit, setFirstVisit] = React.useState(() => !(settings && settings.swGuideSeen));
  const guideShown = !!guideOpen && !!graph;
  const closeGuide = React.useCallback(() => {
    setGuideOpen(false);
    setFirstVisit(false);
    if (typeof updateSetting === 'function') updateSetting('swGuideSeen', true);
  }, [updateSetting]);
  // The density is the reader's choice and nothing else moves it: the owner wants every line there when fully zoomed
  // in, unless the reader has chosen Essential.
  /** @returns {Density} */
  const storedDensity = () => {
    // `classic` is the old name, still in some stored settings
    const saved = settings && settings.webDensity === 'classic' ? 'famous' : settings && settings.webDensity;
    return DENSITY_STEPS.indexOf(saved) >= 0 ? /** @type {Density} */ (saved) : 'famous';
  };
  const [density, setDensity] = React.useState(storedDensity);
  const [chromeHidden, setChromeHidden] = React.useState(readChromeHidden);
  /* The live region (.sw-live, polite). A region whose text did not change is not read again, so a repeat toggles a
     trailing no-break space. */
  const [announce, setAnnounceText] = React.useState('');
  const setAnnounce = React.useCallback((/** @type {string} */ msg) => {
    setAnnounceText((prev) => (msg && prev === msg ? msg + ' ' : msg));
  }, []);
  // A short line under the title when the density changes, said once through the live region.
  const [hint, setHint] = React.useState('');
  const hintTimer = React.useRef(0);
  const flashHint = React.useCallback((/** @type {string} */ text) => {
    setHint(text);
    setAnnounce(text);
    if (hintTimer.current) clearTimeout(hintTimer.current);
    hintTimer.current = setTimeout(() => setHint(''), 3600);
  }, [setAnnounce]);
  // the timer goes with the screen, or setHint runs against one that is gone
  React.useEffect(() => () => {
    if (hintTimer.current) { clearTimeout(hintTimer.current); hintTimer.current = 0; }
  }, []);
  /**
   * The density, chosen in the Filters sheet's Strength row: kept as the setting, its line said.
   * @param {Density} next
   */
  const chooseDensity = React.useCallback((next) => {
    setDensity(next);
    if (graph) flashHint(densityLine(next, linesShown(graph, next)));
    if (typeof updateSetting === 'function') updateSetting('webDensity', next);
  }, [graph, flashHint, updateSetting]);
  const [showUnderlay, setShowUnderlay] = React.useState(true);

  // from here on, per-frame state: deliberately not React
  const topbarRef = React.useRef(null);
  // frame() must stay identity-stable, so it reads the mode from a ref.
  const modeRef = React.useRef(mode);
  // flyTo moves the camera to a place; coverTo is told what the open panel takes, and the view eases to what it leaves.
  const areaRef = React.useRef(/** @type {HTMLDivElement | null} */ (null));
  const onCover = React.useCallback((now, to) => paintCover(wrapRef.current, areaRef.current, now, to), []);
  const {
    camRef, camVRef, lastRailRef, viewRef, focusRef, pathRef,
    frame, viewFor, zoomCapFor, yFrameFor, camFor, flyTo, seekTo, isFramed, cancelFly, hold: holdView, flownRef, settledAt, setCanvas, coverTo, stepCover,
  } = useWebCamera({ graph, density, modeRef, schedule, topbarRef, animate, onFrame, onCover });
  // the walks' camera door (a driven browser only): so a walk can tell that the camera has settled
  React.useEffect(() => {
    if (!walkOn() || !graph) return undefined;
    const w = /** @type {any} */ (globalThis);
    w.__swCam = () => { const c = camRef.current, v = viewRef.current; return c && { x: c.x, y: c.y, ppv: c.ppv, total: c.total, W: v.W, DPR: v.DPR }; };
    return () => { delete w.__swCam; };
  }, [graph, camRef, viewRef]);
  const theme = settings && settings.theme;

  const chromeRef = useChromeTokens(theme, schedule);

  React.useEffect(() => { modeRef.current = mode; schedule(); }, [mode, schedule]);

  const { personalRef, personalCount, contextCount, skippedCount, pendingCount, railOpts, relink } = usePersonalWeb({
    graph, mode, showUnderlay, camRef, camVRef, viewRef, frame, chromeRef, schedule, resumeRef, focusRef, topbarRef,
  });

  /** Closing it is kept in `settings`, which the backup holds; the local state makes it go at the tap. */
  /* Whether the empty-web notice is up. One definition for the render and for Escape, or one key closes it and leaves
     the screen as well. */
  const emptyShown = mode === 'personal' && !!graph && personalCount === 0
    && !emptyDismissed && !(settings && settings.swEmptyDismissed);

  const dismissEmpty = React.useCallback(() => {
    setEmptyDismissed(true);
    if (typeof updateSetting === 'function') updateSetting('swEmptyDismissed', true);
    if (myWebBtnRef.current) myWebBtnRef.current.focus();
  }, [updateSetting]);

  // a verse's text for the verse zoom's plates, in the reader's own Bible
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
  // without WebGL2 the canon web is read as a list; My Web draws in Canvas2D and stays up
  const listShown = noWebGL && mode !== 'personal';

  // where the reader has been: each verse they opened is a stop. A new visit stands on no path yet, with the last one
  // to go back to
  const resumed = !!resumeRef.current;
  const [first] = React.useState(() => ({ initial: (resumeRef.current || keptRef.current || {}).trail, fresh: !resumed || resumeRef.current.off }));
  const journey = useJourney({ flyTo, seekTo, initial: first.initial, fresh: first.fresh, graph });
  // the "Where you left off" the reader put away
  const [putAway, setPutAway] = React.useState(resumed ? resumeRef.current.putAway : -1);

  // The view an open panel leaves (roomFor): what a choice will show is known before the panel has its room.
  const { layout } = usePanelLayout(wrapRef);
  const roomFor = React.useCallback(() => {
    const v = viewRef.current;
    return v.W > 0 ? areaOf({ W: v.fullW || v.W, H: v.fullH || v.H, DPR: v.DPR }, coverOf(layout, true)) : null;
  }, [viewRef, layout]);

  // the filters, the canon's only; they open with the resume point's or the saved spot's
  const web = useWebFilters({ graph, mode, density, schedule, setAnnounce,
    initial: (resumeRef.current || (start ? null : keptRef.current) || {}).filters });
  // the web as it is, for a double tap to put back what its first tap changed: Filters too, which the card it opened
  // closed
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

  // The path on the web while its list is open, or the verses a letter cites while they are listed: its threads, and
  // the numbers the list gives its verses. It opens with all of them in view.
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

  // Saved as the screen goes or the app is put away, which on a phone may be the last the page hears. Only what was
  // changed here is written: filters nobody touched, or a path nobody walked on, may have been changed in another
  // window since.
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

  // a card or the list is open; with Filters, which takes the same place, this says how much of the root the web has
  const panelOpen = listOpen || !!detail;
  const sideOpen = !!graph && (panelOpen || (web.canon && web.sheetOpen));
  const openPath = React.useCallback(() => { openPanel({ mode: 'path' }); }, [openPanel]);
  /**
   * An earlier path taken up again, or the last visit's: the reader stands at its last verse, and the list opens on it.
   * @param {number} id its last stop
   */
  const takePath = React.useCallback((id) => { journey.go(id, { mode: 'path' }); }, [journey]);
  usePanelCover({ layout, open: sideOpen, coverTo, wrapRef });
  // The how-to-read card and the first visit's line give way to the first card opened, or a tap meant for that card
  // closes them instead.
  const panelWas = React.useRef(panelOpen);
  React.useEffect(() => {
    if (panelOpen && !panelWas.current && (guideOpen || firstVisit)) closeGuide();
    panelWas.current = panelOpen;
  }, [panelOpen, guideOpen, firstVisit, closeGuide]);
  // the ⋯ is always the menu, with the rare things only
  const [menuOpen, setMenuOpen] = React.useState(false);
  const controlsRef = React.useRef(/** @type {HTMLDivElement | null} */ (null));
  const moreBtnRef = React.useRef(/** @type {HTMLButtonElement | null} */ (null));
  React.useEffect(() => {
    // The keyboard goes to the first row (as MoreMenu.jsx): the rows stand before the button, so Tab would go past
    // them.
    const first = /** @type {HTMLElement | null} */ (menuOpen && controlsRef.current && controlsRef.current.querySelector('.sw-mrow'));
    if (first) first.focus();
  }, [menuOpen]);
  // on the web such a press does nothing more
  usePressOutside(menuOpen, [controlsRef], (e) => { setMenuOpen(false); spendPress(e, wrapRef.current); });
  // Android Back and Escape close the open menu instead of leaving the web: it is a layer like the panels
  // (use-web-keys.js registers those).
  useModalRegistry({ id: 'scripture-web-menu', dismiss: () => { setMenuOpen(false); if (moreBtnRef.current) moreBtnRef.current.focus(); }, active: menuOpen });
  /**
   * A control in the menu closes it as it acts, and goes from sight with it: the web has the keyboard.
   * @param {() => void} act
   */
  const fromMenu = (act) => () => { wrapRef.current.focus({ preventScroll: true }); act(); setMenuOpen(false); };
  // what Share sends: the verse, the chapter or the thread whose card is open; My Web's are his own links
  const sharedAt = graph && mode === 'canonical' ? webPlace(graph, detail) : null;

  const goTo = useGoTo({ graph, flyTo, seekTo, openPanel, journey, lightThreads, setAnnounce, start,
    closePanel: closeCards, openRow, density, translation, mode, camRef, viewRef, focusRef, onFrame, rootRef: wrapRef });

  // The fallback, Try again and the load error each mount a new .sw-root, so listShown, glRetry and loadError are deps:
  // else the listeners stay on the detached one and the web is dead to every drag and pinch.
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

  /** Reset one rail's camera to fit. */
  const resetRail = React.useCallback((which) => {
    const v = viewRef.current;
    const c = which === 'top' ? camVRef.current : camRef.current;
    if (!c) return;
    // a running fly would carry on over the reset; resetView flies after this, not before
    cancelFly();
    c.ppv = fitPPV(c, v.W);
    c.x = c.total / 2;
    clampCamera(c, v.W, zoomCapFor(c));
    schedule();
  }, [camRef, camVRef, schedule, viewRef, zoomCapFor, cancelFly]);

  const resetView = React.useCallback(() => {
    const cam = camRef.current;
    if (!cam) return;
    // the whole canon at fit, on the baseline: y 0 is explicit, whatever clamp comes after it
    if (camVRef.current) resetRail('top');
    flyTo({ x0: 0, x1: cam.total, y: 0 });
    focusRef.current = focusState();
    // the reader's paths stay: the pill is the way back to them, the path's own Clear the way to forget them
    setDetail(null); setListOpen(false); setTip(null); schedule();
  }, [camRef, flyTo, camVRef, resetRail, focusRef, schedule, setDetail, setListOpen, setTip]);

  /**
   * "Whole web": the camera alone. What is open stays open and lit, so its threads are seen whole across the canon.
   */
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

  /**
   * Scripture / My Web. The chosen line goes with the cards: an index is a different line in the other web's graph, and
   * would light it with nothing open to close.
   */
  const webCamsRef = React.useRef(/** @type {Record<string, { x: number, ppv: number, y: number, view: any }>} */ (resumed ? resumeRef.current.cams : {}));
  const switchMode = React.useCallback((next) => {
    // a fly under way stops: it drives camRef, My Web's Bible rail too, and would carry on into the other web
    cancelFly();
    // camRef is My Web's Bible rail too, so each web keeps its own camera: the one left is kept and the other's put
    // back. My Web opens at fit the first time.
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

  // The two webs open each other's cards, and the way back is the card it was opened from.
  const acrossRef = React.useRef(/** @type {null | { spec?: any, parent?: any, found?: any }} */ (null));
  // the cards on the way here, each as it was left (web-panel.jsx cardOnWay): kept over to the other web, gone once
  // closed
  const wayRef = React.useRef(/** @type {any[]} */ (resumed ? resumeRef.current.way : []));
  React.useEffect(() => { if (!panelOpen && !acrossRef.current) wayRef.current.length = 0; }, [panelOpen]);
  React.useEffect(() => {
    const to = acrossRef.current;
    acrossRef.current = null;
    if (to) { if (to.spec) openPanel(to.spec, { parent: to.parent }); else commitFound(to.found, { frame: false }); }
  }, [mode, openPanel, commitFound]);
  // "See in My Web" named a link: its card, once its thread is drawn, unless the reader has opened something of his own
  // by then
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
  // Filters and the panel share the right edge: a card or list that opens puts Filters away in the same render, as a
  // panel hidden under the sheet cannot take the keyboard.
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

  // The system Back does what the panel shows: "Back to ..." over a card, else the path's bar, back to the verse
  // before.
  const trailBack = React.useCallback(() => {
    const parent = parentOf(journey, mode, detail, listOpen);
    if (parent) { choose(parent, { frame: false }); return true; }
    return pathBarOver(journey, mode, detail, listOpen) ? !!journey.back() : false;
  }, [journey, mode, detail, listOpen, choose]);
  // The card a door opened is the page he was sent to, until he closes it: Back from it is where he came from, not the
  // whole web under it.
  const [doorCard, setDoorCard] = React.useState('');
  React.useEffect(() => {
    if (start && detail && !doorCard) setDoorCard(subjectKey('', detail));
    else if (doorCard && !detail && !listOpen) setDoorCard('closed');
  }, [start, detail, listOpen, doorCard]);
  const bar = pathBarOver(journey, mode, detail, listOpen);
  const atDoor = !!detail && !listOpen && subjectKey('', detail) === doorCard && !parentOf(journey, mode, detail, listOpen)
    && !(bar && (!bar.atHere || journey.here.parent >= 0));
  // My Web's line as seen: whatever hides it also keeps Back and Escape from it, or they would dismiss for good a line
  // nobody can see
  const emptyUp = emptyShown && !sideOpen && !turnLine && !guideShown && !chromeHidden;
  const { onKeyDown, onFocus, goBack } = useWebKeys({
    filtersOpen: web.canon && web.sheetOpen, closeFilters, trailBack, atDoor,
    graph, guideOpen: guideShown, emptyShown: emptyUp, listOpen, detail, tip, closeGuide, dismissEmpty, closeCards,
    camRef, camVRef, lastRailRef, viewRef, focusRef, modeRef, personalRef, zoomCapFor, yFrameFor,
    resetView, onBack, dropHover, setAnnounce, schedule, cancelFly, goTo,
  });
  backRef.current = goBack;

  const placeRef = React.useRef(/** @type {any} */ (null));
  placeRef.current = () => {
    const at = (/** @type {any} */ cam) => cam && Object.assign({}, cam, { view: viewRef.current });
    return camRef.current ? { mode: modeRef.current, cam: at(camRef.current), camV: at(camVRef.current), cams: Object.assign({}, webCamsRef.current),
      focus: Object.assign({}, focusRef.current), detail, row, pathStop, way: wayRef.current.map((card) => Object.assign({}, card)),
      filters: web.filters, trail: journey.snapshot(), off: !journey.here, putAway } : null;
  };
  // another of the app's tabs came on: what a page shows is kept with its tab (utils/tab-view.js) while the app is open
  React.useEffect(() => () => {
    const on = tabOnScreen();
    if (on && on !== tab) resumeWeb[tab] = placeRef.current();
  }, [tab]);

  const openEndpoint = React.useCallback((endpoint) => {
    if (!endpoint || typeof navigateToLink !== 'function') return;
    // a Ctrl-click's place opens in a tab of its own, whose Back comes here too
    for (const id of [tab, tabItOpensIn(tab)]) resumeWeb[id] = placeRef.current();   // each its own: a tab changes what it was given
    // sourceLetterTitle names the reader's back pill, and the hook takes the current screen as the way back: a jump
    // from here comes back here
    navigateToLink(endpoint, { sourceLetterTitle: 'The Scripture Web', lit: true });
  }, [navigateToLink, tab]);

  // Where the key goes (legend-fit.js), measured off the bar as laid out on every change of it or the key, a font
  // arriving too.
  const wbotRef = React.useRef(/** @type {HTMLDivElement | null} */ (null));
  const [legendAt, setLegendAt] = React.useState(/** @type {import('../scripture-web/legend-fit.js').LegendPlace} */ ('cues-off'));
  const compactNow = !!(layout && layout.compact);
  const layoutW = layout ? layout.w : 0;
  React.useLayoutEffect(() => {
    const bar = wbotRef.current;
    // until the web is laid out nothing says it is a phone: the key would stand on the book names for a moment
    if (!bar || !layoutW) return undefined;
    const read = () => setLegendAt(measureLegend(wbotRef.current, compactNow));
    read();
    if (typeof ResizeObserver !== 'function') return undefined;
    // drawn again too: the last frame was made before the key took its new size
    const ro = new ResizeObserver(() => { read(); chromeMoved(bar); schedule(); });
    ro.observe(bar);
    const key = bar.querySelector('.sw-legend'), line = bar.querySelector('.sw-legend-line');
    if (key) ro.observe(key);
    if (line) for (const k of line.children) ro.observe(k);
    return () => ro.disconnect();
  }, [compactNow, layoutW, mode, graph, railZoom.whole, sideOpen, web.on, chromeHidden, schedule]);
  React.useEffect(() => { schedule(); }, [legendAt, schedule]);   // moved without another size, too: the book names stand clear of where it now is

  if (loadError) return loadErrorPanel(loadError, retryLoad, onBack, !!(layout && layout.compact));
  if (listShown && graph) {
    // The web read as a list instead of a dead end (WebFallbackList.jsx). It opens where the reader was when a live web
    // lost its context for good; on a start without WebGL2, on what the door named, else the last Bible chapter read.
    const was = glLost ? webChapter(graph, detail, camRef.current, viewRef.current ? viewRef.current.W : 0) : -1;
    const hist = was < 0 && typeof HistoryStore !== 'undefined' ? HistoryStore.list() : [];
    const lastCh = (hist || []).find((h) => h && h.type === 'chapter' && h.bookId && h.chapterNum);
    const { verse, book, chapter = 1, letterKey } = /** @type {any} */ (start || {});
    const at = verse || (book ? { bookId: book, chapter } : lastCh || {}), quoted = letterPassages(graph, letterKey)[0];
    const verseOf = (/** @type {any} */ ref) => graph.chapters[ref.chapterIndex][2] + ref.verse - 1;
    return (
      <BibleLang.Provider value={bibleLang(translation)}><WebFallbackList graph={graph} start={start}
        initialChapter={was >= 0 ? was : quoted ? graph.chapterOfVerse[quoted.verse] : startChapter(graph, at.bookId, at.chapter || at.chapterNum)} fromWeb={was >= 0}
        // the reader's back pill names the web, as openEndpoint's does
        onOpen={(ref) => navigateToLink && navigateToLink({ type: 'bible', bookId: ref.bookId, chapter: ref.chapter, verse: ref.verse,
          verseEnd: ref.end && ref.verse + ref.end - verseOf(ref) }, { sourceLetterTitle: 'The Scripture Web' })}
        onRetry={retryGL} onMyWeb={() => switchMode('personal')}
        onBack={onBack} verseText={(ref) => passageText(graph, verseOf(ref), ref.end, translation)} /></BibleLang.Provider>
    );
  }

  /** + and − press the web's own zoom keys on its root. @param {string} key */
  const zoomKey = (key) => {
    const el = wrapRef.current;
    if (!el) return;
    onKeyDown(/** @type {any} */ ({ key, target: el, currentTarget: el, ctrlKey: false, metaKey: false, altKey: false,
      shiftKey: false, preventDefault() {}, stopPropagation() {} }));
  };

  return (
    <>
    <div className={'sw-root' + (rotated ? ' sw-rotated' : '') + (chromeHidden ? ' sw-chrome-hidden' : '')
      // sw-narrow agrees with the renderer's classList toggle, so a re-render cannot drop it
      + (layout && layout.narrow ? ' sw-narrow' : '') + (layout && layout.compact ? ' sw-compact' : '')
      + (sideOpen ? ' sw-panel-open' : '') + (mode !== 'personal' && railZoom.whole ? ' sw-zoomed' : '') + ' sw-collapse' + (menuOpen ? ' sw-menu-open' : '')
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

      {/* the page's own chrome, in the web's own box (use-panel-layout.js paintCover), panel or none */}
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
          {mode === 'personal' && compactNow && sideOpen ? null /* not with a card open on a phone: the line would push the web down */ : mode === 'personal'
            /* links that are not on the web are said, never dropped */
            ? <div className="sw-said">
              {/* with no links the empty card says how; the bar adds no second invitation */}
              {personalCount > 0 ? <p>{myWebHeadline(personalCount, contextCount)}</p> : null}
              {skippedCount > 0 && <p>{myWebSkippedLine(skippedCount, pendingCount)}</p>}
            </div>
            : null /* the count is on the key's second line, with the credit */}
          {/* the density's line after a switch: seen here, said by .sw-live */}
          {hint ? <div className="sw-hint" aria-hidden="true">{hint}</div> : null}
        </div>
      </div>

      <div className="sw-controls" ref={controlsRef}>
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
          {/* My Web's notes toggle (the canon's density is the Filters sheet's Strength row) */}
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
        <button type="button" ref={moreBtnRef} className={'sw-btn sw-btn-icon sw-more-btn' + (menuOpen ? ' is-on' : '')}
          aria-label="More controls" aria-expanded={menuOpen} aria-controls="sw-menu" onClick={() => setMenuOpen(!menuOpen)}>
          <IconFrame solid size="20">
            <circle cx="5" cy="12" r="1.8" /><circle cx="12" cy="12" r="1.8" /><circle cx="19" cy="12" r="1.8" />
          </IconFrame>
        </button>
      </div>

      {/* Outside everything it hides, and in words: it is the only way back. The book rail and the key stay, as the
          owner asked: they are how the web is read, not how it is driven. */}
      {chromeHidden ? <button type="button" className="sw-btn sw-btn-icon sw-hide-all" onClick={toggleChrome}>
        <IconFrame w="1.5" size="20">
          {/* an eye: brackets read as fullscreen */}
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
      {/* the bottom bar; Go to is goto.jsx's (null in My Web) */}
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
        {/* the OpenBible.info credit: read, not hidden */}
        <div className="sw-legend">
          <div className="sw-legend-line">{legendFor(mode, graph && graph.attribution, web.canon && graph ? legendChips({ web }) : null)
            .filter((/** @type {any} */ el) => !(el && el.key === 'credit'))}</div>
          {/* The count is its own span, so an open card can let it go and keep the credit (app.css). Never "15,402 of
              63,418": the owner read that as a fraction of something he had not asked about. */}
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
      {/* one panel beside the web while anything is open; the list over the open card */}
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
      {/* Filters shares the panel's place: after it here, so over a card it is the one seen, and Back closes it first */}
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

/* _entry-d.js imports it from here */
export { ensureScriptureWebData };
