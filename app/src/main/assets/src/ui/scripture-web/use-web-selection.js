/* ═══════════════════════════════════════════════════════════════════════
   useWebSelection — what the pointer is on, and what is open over the web.
   Cluster F (bundle-d), used by ui/screens/ScriptureWebScreen.jsx.
   ═══════════════════════════════════════════════════════════════════════

   Split out of ScriptureWebScreen unchanged (F0, 2026-10-18): the hover chip
   (tip), the chooser for close threads (choices), the Nearby list and the
   detail sheet; the tap test (the elevator's track, the pills, then the
   lines, a chapter or a verse), what a hit is in the panels' terms
   (describe.js), and the handlers the gestures call through handlersRef
   (hover, tap, doubleTap); the cards' one close, Follow, and a bundle's
   group. The focus (focus-state.js: the chosen thread, the hover, the lit
   set) is the per-frame ref the draw reads; the boxes it drew last frame
   come back in elevatorRef, badgeBoxesRef and overlayFrameRef
   (use-web-renderer.js).

   A VERSE THE READER STANDS ON (12-23): however its panel opens, it is a stop
   of the trail (use-journey.js), the whole web steps back behind its own
   threads (focus.scene 'verse'), and one of its connected verses can be open
   under it (row, openRow): that thread is the chosen one, from the panel's row
   or a tap on the line. THE PATH (kind 'path', openPath) is a card like the
   rest: the web shows the stops, the panel lists them, one open at a time
   (pathStop, openStop).

   The panel API every stream opens the panel through (CONTRACTS.md section 6):
     openPanel(spec)   spec is a PanelSpec (below); returns whether it opened
     closePanel()      the one close (closeCards)
     panel             { spec, info } | null: what is open, in the panel's terms
     lightThreads(ids) the lit set (focus.lit): the one writer of it
   The journey (use-journey.js) rides through here to the panel; "Go to this
   verse" (followThread, followRow) pushes onto it and brings the verse into
   view (seekTo, use-web-camera.js).

   THE DOCKED PANEL (web-panel.jsx draws it): a chosen connection is FRAMED,
   both feet inside the canvas area the panel leaves with 10 % margins
   (panel-model connectionFrame), when that brings the reader nearer; a line
   tapped at a closer zoom leaves the zoom alone (Corbin, 10-22: zooming all
   the way out "takes me away from the verse I was zoomed into"). A verse, a
   chapter or a bundle moves the camera only when it would sit under the panel. */

import { zoomAbout, fitPPV, verseToX } from '../../utils/scripture-web/geometry.js';
import {
  pickThreads, pickChapter, pickVerse, chapterRange, nearbyChapter, viewSpan, nearbyThreads, arcsTouching, refOfVerse,
} from '../../utils/scripture-web/pick.js';
import {
  connectionFrame, chapterFrame, frameHolds, landingOf,
} from '../../utils/scripture-web/panel-model.js';
import { maxZoomOf, flightCapOf } from '../../utils/scripture-web/web-frame.js';
import { focusState, withLit, brightOf } from '../../utils/scripture-web/focus-state.js';
import {
  describeFound, summaryOf, spanLabel, chooserAnnouncement, followAnnouncement,
} from '../../utils/scripture-web/describe.js';
import { pickPersonalLinks, pickUnderlayLinks, nearestLinks, nearestUnderlay } from './rail-renderer.js';
import { hitOverlay, fanAt } from './overlay-renderer.js';
import { routeOverlayHit } from './goto.jsx';
import { stopOf } from './use-journey.js';
import { chapterName } from '../../utils/chapter-name.js';

/**
 * What the panel is asked to show (CONTRACTS.md section 6). `arc` is an OpenBible arc id unless
 * `prophecy` (then an index into g.prophecy); `verse` is a graph verse id; `chapter` an index into
 * g.chapters; `letterKey` is vot-citations' key for a letter (its collection and id). A verse
 * spec with `verseEnd` (a later verse id) is a range: the go-to's "John 3:16-18", its first verse's
 * text and the range's threads (w4: verse mode on the first verse lit only that verse's).
 * @typedef {{ mode: 'connection', arc: number, prophecy?: boolean }
 *   | { mode: 'verse', verse: number, verseEnd?: number }
 *   | { mode: 'group', ids: ArrayLike<number>, label: string, chapter?: number }
 *   | { mode: 'letter', letterKey: string }
 *   | { mode: 'path' }
 *   | { mode: 'exits', ids: ArrayLike<number>, label: string, key: string, side?: 'left'|'right'|null,
 *       books?: [number, number]|null, cell?: {lo:number, hi:number}|null, area?: {label:string, lo:number, hi:number}|null }} PanelSpec
 *   exits: a chip of a "+n" pill's fan (exits.js): the lines it counts, from its cell to the books
 *   it names on its side, lit and listed by the book they go to
 */
/**
 * What is open: the spec in the panel's terms and the described payload today's cards render
 * (describe.js describeFound, or for the chooser its described rows). A My Web card is a
 * connection spec with `myWeb` naming the rail list ('link' | 'underlay') `arc` indexes.
 * @typedef {{ spec: PanelSpec & { myWeb?: string }, info: any }} PanelState
 */

/**
 * Which modes openPanel opens (true) and which it has no panel for yet (false), so a door into
 * the web offers only what opens: the reader's "See this letter's scriptures" (screen-routes.jsx
 * __openScriptureWeb) stays hidden while letter is false, because the web would otherwise open at
 * its old place and name nothing of the letter (the navigation stream's review, 2026-10-18). Letter
 * mode came with the panel stream (web-panel.jsx), so every mode opens and the door shows (set at
 * integration: the panel stream branched before the flag existed); contracts.test.jsx holds each
 * flag to what openPanel does.
 * @type {Readonly<Record<PanelSpec['mode'], boolean>>}
 */
export const PANEL_MODES = Object.freeze({ connection: true, verse: true, group: true, letter: true, exits: true, path: true });

/** The cards that list connected verses, each read in place under its row (openRow). */
const LISTS_VERSES = Object.freeze({ verse: true, chapter: true, bundle: true, exits: true });

/** A verse card's last verse: its range's end, or the verse. @param {any} found */
const endOf = (found) => (found.verseEnd > found.verse ? found.verseEnd : found.verse);

/**
 * What a fan's hit asks (focus-state.js ExitAsk): a "+n" pill its column's fan; a fan's chip its
 * column and the books its lines go to, on its side.
 * @param {any} hit  an overlay hit: 'pill' (with a cell) or 'exit'
 * @returns {import('../../utils/scripture-web/focus-state.js').ExitAsk}
 */
export function askOfHit(hit) {
  if (hit.kind === 'pill') {
    return { key: 'cell:' + hit.cell.lo + '-' + hit.cell.hi, cell: { lo: hit.cell.lo, hi: hit.cell.hi }, side: null, books: null };
  }
  return { key: hit.key, cell: hit.cell ? { lo: hit.cell.lo, hi: hit.cell.hi } : null, side: hit.side || null, books: [hit.lo, hit.hi] };
}

/**
 * The open card in the panel's terms. Pure, so the mapping is pinned without a mount.
 * @param {any} detail  the open sheet's described payload, or null
 * @param {any[] | null} choices  the chooser's described rows, or null
 * @param {number} [choiceChapter]  the chapter the chooser was opened at (the tap's, a pill's), -1 or
 *   absent when none is known
 * @returns {PanelState | null}
 */
export function panelOf(detail, choices, choiceChapter = -1) {
  if (detail) {
    const k = detail.kind;
    if (k === 'arc') {
      // a prophecy pair the OpenBible data does not hold has no arc: its spec names the pair
      return detail.index >= 0
        ? { spec: { mode: 'connection', arc: detail.index }, info: detail }
        : { spec: { mode: 'connection', arc: detail.prophecyIndex, prophecy: true }, info: detail };
    }
    if (k === 'letter') return { spec: { mode: 'letter', letterKey: detail.letterKey }, info: detail };
    if (k === 'path') return { spec: { mode: 'path' }, info: detail };
    if (k === 'verse') {
      return { spec: detail.verseEnd > detail.verse ? { mode: 'verse', verse: detail.verse, verseEnd: detail.verseEnd }
        : { mode: 'verse', verse: detail.verse }, info: detail };
    }
    if (k === 'chapter') {
      return { spec: { mode: 'group', ids: [], label: detail.book ? chapterName(detail.book.title, detail.chapter) : '', chapter: detail.chapterIndex }, info: detail };
    }
    if (k === 'bundle') return { spec: { mode: 'group', ids: [], label: detail.label || '' }, info: detail };
    if (k === 'exits') {
      return { spec: { mode: 'exits', ids: detail.ids, label: detail.label, key: detail.key, side: detail.side,
        books: detail.books, cell: detail.cell, area: detail.area }, info: detail };
    }
    if (k === 'link' || k === 'underlay') return { spec: { mode: 'connection', arc: detail.index, myWeb: k }, info: detail };
    return null;
  }
  if (choices && choices.length) {
    // the group's ids are OpenBible arc ids: a row for a prophecy pair that is no arc (index -1)
    // stays in the rows (info), never in the ids
    const ids = choices.map((c) => c.index).filter((i) => i >= 0);
    return choiceChapter >= 0
      ? { spec: { mode: 'group', ids, label: '', chapter: choiceChapter }, info: choices }
      : { spec: { mode: 'group', ids, label: '' }, info: choices };
  }
  return null;
}

/**
 * Whether what is open is a trail stop's own panel (use-journey.js: isAt), so the trail knows where
 * the reader stands: a verse stop's verse card, a chapter's card, a line's, a letter's, a fan chip's;
 * a stop that opens nothing (a book) while nothing is open. A stop recorded with no panel at all
 * (open undefined) is wherever the reader is. Pure, for its tests.
 * @param {any} stop  a trail stop ({ open })
 * @param {any} detail  the open card, or null
 * @param {any[] | null} [choices]  the chooser's rows
 * @param {boolean} [listOpen]  Nearby
 */
export function showsStop(stop, detail, choices, listOpen) {
  if (!stop) return false;
  const o = stop.open;
  if (o === undefined) return true;
  if (listOpen || (choices && choices.length)) return false;
  if (o === null) return !detail;
  if (!detail) return false;
  if (o.mode === 'verse') {
    const end = o.verseEnd > o.verse ? o.verseEnd : o.verse;
    return detail.kind === 'verse' && detail.verse === o.verse && endOf(detail) === end;
  }
  if (o.mode === 'group') return detail.kind === 'chapter' && detail.chapterIndex === o.chapter;
  if (o.mode === 'connection') {
    return detail.kind === 'arc' && (o.prophecy ? detail.index < 0 && detail.prophecyIndex === o.arc : detail.index === o.arc);
  }
  if (o.mode === 'letter') return detail.kind === 'letter' && detail.letterKey === o.letterKey;
  if (o.mode === 'exits') return detail.kind === 'exits' && detail.key === o.key;
  return true;
}

/** The camera's ease when the panel frames what it opened (spec section 3: 450 ms). */
export const FRAME_MS = 450;

/** The most threads a tap's chooser lists, the nearest first from the pick (pick.js pickArcs holds
 * a list of at most 8); the panel says when it listed the nearest of more (w3 review, round 2:
 * at 4, a dense crossing always read "4 threads close together"). */
export const CHOOSER_MOST = 8;

/** The most threads the List shows, the strongest of what is in view. */
export const LIST_MOST = 36;

/** How near a second thread must be for a tap to ask which (CSS px), and how much nearer the first
 * must be to be chosen outright: twice as near, and by TIE_CLEAR at least. */
export const TIE_WITHIN = 8;
export const TIE_CLEAR = 3;

/**
 * Whether a tap's two nearest threads (device px from the tap) are a real tie, so the chooser asks.
 * Every line stays tappable (C5): a tap nearer one line than any other chooses it, and where two
 * stand as near the chooser lists them. w4 device check: on a dense field under a fingertip a second
 * thread is almost always within 8 px, so with that test alone every tap of a dozen at the overview,
 * 30x and 40x opened "The 8 nearest threads" and none chose its line.
 * @param {number} d0 the nearest's distance @param {number} d1 the next's @param {number} dpr
 */
export function isTie(d0, d1, dpr) {
  const s = dpr > 0 ? dpr : 1;
  if (!(d1 <= TIE_WITHIN * s)) return false;
  return !(d1 >= 2 * d0 && d1 - d0 >= TIE_CLEAR * s);
}

/**
 * @param {any} p  the graph, mode, density and showUnderlay; the resume point
 *   (the sheet that was open); the cameras' refs and callbacks, flyTo and seekTo
 *   (use-web-camera.js); My Web's personalRef and railOpts; the boxes the
 *   draw wrote (elevatorRef, badgeBoxesRef, overlayFrameRef); the journey
 *   (use-journey.js); the frame loop; the live region; My Web's relink
 *   (use-personal-web.js, optional): the chosen link found again after a rebuild; settledAt (the navigation stream, A6:
 *   use-web-camera.js's chapter at rest), which Nearby's list re-derives on; roomFor (optional,
 *   use-web-camera.js): the view once the panel a choice opens has its room, so what the
 *   choice will show is known before it has; masks (web-filters.jsx, null with nothing filtered):
 *   the threads the List may show
 */
export function useWebSelection({
  graph, mode, density, showUnderlay, resumeRef, camRef, viewRef, focusRef, viewFor, yFrameFor, holdBook,
  personalRef, railOpts, elevatorRef, badgeBoxesRef, overlayFrameRef, flyTo, seekTo, isFramed, journey, schedule, setAnnounce, relink = null,
  settledAt, roomFor, masks = null,
}) {
  const [detail, setDetail] = React.useState(() => (resumeRef.current && resumeRef.current.detail) || null);      // the open sheet
  // My Web's rebuild found the chosen line again (use-personal-web's relink):
  // its open card moves to the line's new index, or closes with it gone
  // (fix-review #8; a Timothy thread by its key, fix-review 2 #4)
  React.useEffect(() => {
    if (!relink) return;
    const kind = relink.kind || 'link';
    setDetail((d) => {
      const id = !d ? null : d.kind === 'link' ? d.record && d.record.id : d.kind === 'underlay' ? d.key : null;
      if (!d || d.kind !== kind || !id || id !== relink.id) return d;
      return relink.at >= 0 ? Object.assign({}, d, { index: relink.at }) : null;
    });
  }, [relink]);
  // the open card, for a panel opened from it (its parent: the way back in the panel)
  const detailRef = React.useRef(detail);
  detailRef.current = detail;
  // the connected verse open under the verse the reader stands on (its thread), -1 for none; and the
  // stop open in the path's list
  const [row, setRow] = React.useState(() => {
    const f = resumeRef.current && resumeRef.current.focus;
    return f && f.scene === 'verse' && f.arc >= 0 && !f.prophecy ? f.arc : -1;
  });
  const [pathStop, setPathStop] = React.useState(-1);
  const [choices, setChoices] = React.useState(null);    // overlapped line chooser
  // the chapter the chooser was opened at (under the tap, or a pill's): its "Zoom to" row's, -1 none
  const [choiceChapter, setChoiceChapter] = React.useState(-1);
  // whether a tap's chooser listed the nearest CHOOSER_MOST of more threads than that
  const [choiceCut, setChoiceCut] = React.useState(false);
  const [listOpen, setListOpen] = React.useState(false); // accessible nearby list
  const [tip, setTip] = React.useState(null);            // hover chip
  // what is open, for the trail's question (use-journey.js isAt): does the panel show this stop? Away
  // from it (a line tapped on the way, the panel closed), Back goes back to it first
  const openNowRef = React.useRef({ detail, choices, listOpen });
  openNowRef.current = { detail, choices, listOpen };
  const connectTrail = journey && typeof journey.connect === 'function' ? journey.connect : null;
  React.useEffect(() => {
    if (!connectTrail) return;
    connectTrail({
      isAt: (stop) => {
        const o = openNowRef.current;
        return showsStop(stop, o.detail, o.choices, o.listOpen);
      },
    });
  }, [connectTrail]);

  // The pointer handlers are reached through a ref for the reason draw is
  // (use-frame-scheduler.js): the gesture listeners bind once and call the
  // LATEST handlers, not the ones of the render that attached them.
  const handlersRef = React.useRef(/** @type {any} */ ({}));
  const hoverRafRef = React.useRef(0);
  const hoverPointRef = React.useRef(null);
  /** the lines whose rows the open verse's list has in view (seeRows) */
  const seenRef = React.useRef(/** @type {number[] | null} */ (null));

  /* The hover chip names what is under a resting mouse. A drag, pinch, wheel or key pan moves the
     web out from under it, so each one drops it (sw1 B4: it stayed put over different lines). */
  const tipOnRef = React.useRef(false);
  React.useEffect(() => { tipOnRef.current = !!tip; }, [tip]);

  /* The fan's hover (exits.js): a resting pointer on a "+n" pill raises its column's fan and lights
     nothing (a 239-leg gold column is a flood; the fan already says where the lines go); on a fan's
     chip it lights the lines that chip counts. Both are a preview: what was lit and asked before
     comes back when the pointer leaves. Neither dims anything (the lit ink only, no range: C3, a
     hover never isolates). */
  /** Preview a fan's hit; false when it is what is asked already. @param {any} hit */
  const previewAsk = React.useCallback((hit) => {
    const f = focusRef.current;
    const ask = askOfHit(hit);
    if (f.ask && f.ask.key === ask.key) return false;
    const prev = f.ask && f.ask.hover ? f.ask.prev : { lit: f.lit, bright: f.bright, ask: f.ask || null };
    focusRef.current = focusState(Object.assign({}, f, {
      hover: -1, hoverProphecy: -1, hoverUnderlay: false,
      // a pill lights nothing: the lit set stays the one the preview stands over
      lit: hit.kind === 'pill' ? prev.lit : hit.ids,
      bright: hit.kind === 'pill' ? prev.bright : null,
      ask: Object.assign(ask, { hover: true, prev }),
    }));
    return true;
  }, [focusRef]);
  /** End the preview: the lit set and the ask it stood in for come back. False when none was up. */
  const endPreview = React.useCallback(() => {
    const f = focusRef.current;
    if (!f.ask || !f.ask.hover) return false;
    const prev = f.ask.prev || { lit: null, ask: null };
    focusRef.current = focusState(Object.assign({}, f, { lit: prev.lit, bright: prev.bright || null, ask: prev.ask }));
    return true;
  }, [focusRef]);

  /** Let go of what is hovered (a thread, a pair, the fan's preview); true when the fan's preview
   * was up, so the caller redraws for it as it does for a hovered thread. */
  const dropHover = React.useCallback(() => {
    if (hoverRafRef.current) { cancelAnimationFrame(hoverRafRef.current); hoverRafRef.current = 0; }
    hoverPointRef.current = null;
    const previewed = endPreview();
    focusRef.current.hover = -1;
    focusRef.current.hoverProphecy = -1;
    focusRef.current.hoverUnderlay = false;
    if (tipOnRef.current) { tipOnRef.current = false; setTip(null); }
    return previewed;
  }, [focusRef, endPreview]);

  /**
   * The elevator's lift (landing 14): for a pointer going down on the track
   * (device-px box in elevatorRef, kept by drawElevator), the function of a
   * CSS y that sets the camera's height - the track's top is the tallest
   * apex, its foot the baseline. Null off the track, so the web pans. A finger finds it 44 px in
   * (lift.reach); in the reach past the drawn strip a pill or a chip there wins.
   */
  const liftAt = React.useCallback((cx, cy) => {
    const lift = elevatorRef.current, v = viewRef.current;
    if (!lift || !v.W) return null;
    const px = cx * v.DPR, py = cy * v.DPR;
    const x0 = lift.reach != null ? Math.min(lift.reach, lift.x0) : lift.x0;
    if (px < x0 || px > lift.x1 || py < lift.y0 || py > lift.y1) return null;
    if (px < lift.x0 && hitOverlay(overlayFrameRef ? overlayFrameRef.current : null, cx, cy)) return null;
    return (yCss) => {
      const cam = camRef.current;
      if (!cam) return;
      const f = lift.y1 > lift.y0 ? (lift.y1 - yCss * v.DPR) / (lift.y1 - lift.y0) : 0;
      cam.y = Math.max(0, Math.min(1, f)) * lift.maxY;
    };
  }, [camRef, viewRef, elevatorRef, overlayFrameRef]);

  // Verse and chapter candidates carry no distance: they only ever come alone.
  const hitCandidatesAt = React.useCallback(/** @returns {Array<{ kind: string, distance?: number } & Record<string, any>>} */ (cx, cy) => {
    const g = graph, cam = camRef.current, v = viewRef.current;
    if (!g || !cam || !v.W) return [];
    const px = cx * v.DPR, py = cy * v.DPR;
    const view = viewFor();
    if (mode !== 'personal') {
      // a badge is a real target: the bundle it counts
      for (const box of badgeBoxesRef.current) {
        if (px < box.x0 || px > box.x1 || py < box.y0 || py > box.y1) continue;
        if (box.cell) return [{ kind: 'bundle', cell: box.cell, distance: 0 }];
      }
    }
    if (mode === 'personal') {
      const p = personalRef.current;
      const opts = railOpts();
      const userHits = pickPersonalLinks(p && p.graph, opts, px, py, 14 * v.DPR, 4);
      if (userHits.length) return userHits.map((hit) => ({
        kind: 'link', index: hit.index, distance: hit.distance,
      }));
      if (showUnderlay) {
        const contextHits = pickUnderlayLinks(p && p.underlay, opts, px, py, 14 * v.DPR, 4);
        if (contextHits.length) return contextHits.map((hit) => ({
          kind: 'underlay', index: hit.index, distance: hit.distance,
        }));
      }
      const ci = pickChapter(g, cam, view, px, py);
      return ci >= 0 ? [{ kind: 'chapter', chapterIndex: ci }] : [];
    }
    const ci = pickChapter(g, cam, view, px, py);
    if (ci >= 0) {
      const zoomed = cam.ppv > 26 * v.DPR;
      if (zoomed) {
        const verse = pickVerse(g, cam, view, px, py);
        if (verse >= 0) return [{ kind: 'verse', verse }];
      }
      return [{ kind: 'chapter', chapterIndex: ci }];
    }
    // one past the chooser's most, so the tap can tell eight threads from the nearest eight of more (s27.3)
    return pickThreads(g, cam, view, px, py, 14 * v.DPR, CHOOSER_MOST + 1)
      .map((hit) => ({ kind: 'arc', hit, distance: hit.distance }));
  }, [graph, camRef, viewRef, viewFor, mode, railOpts, showUnderlay, badgeBoxesRef, personalRef]);

  const hitAt = React.useCallback((cx, cy) => hitCandidatesAt(cx, cy)[0] || null,
    [hitCandidatesAt]);

  // what a hit is, in the panels' terms (describe.js), read in this frame
  const describe = React.useCallback((found) => describeFound(found, {
    g: graph, personal: personalRef.current, cam: camRef.current, v: viewRef.current, viewFor, density,
  }), [graph, camRef, viewRef, density, viewFor, personalRef]);

  const listItems = React.useMemo(() => {
    if (!graph || !listOpen) return [];
    const found = [];
    if (mode === 'personal') {
      // every link, the one passing nearest the middle of the view first
      // (item 29, w3: it was the first 36 in store order wherever the camera
      // stood); before the first frame has a size, store order
      const p = personalRef.current;
      const cam = camRef.current, v = viewRef.current;
      const opts = cam && v && v.W && p && p.votRail ? railOpts() : null;
      const count = p && p.graph ? p.graph.count : 0;
      const links = opts ? nearestLinks(p.graph, opts) : Array.from({ length: count }, (_, index) => ({ index }));
      for (const hit of links) found.push({ kind: 'link', index: hit.index });
      // then Timothy's notes nearest the view, always (WA6, w-list: the panel keeps the two apart)
      if (showUnderlay && p && p.underlay) {
        const near = opts ? nearestUnderlay(p.underlay, opts, 36)
          : Array.from({ length: Math.min(p.underlay.count, 36) }, (_, index) => ({ index }));
        for (const hit of near) found.push({ kind: 'underlay', index: hit.index });
      }
    } else {
      // the list reads what is in view: past the overview the chapter in the lens (landing 15), its
      // own sheet a row's tap away (where its threads go, by chapter); at the overview the whole
      // view, the whole web at rest (it read the chapter at the exact middle there, Psalms 103).
      // Then its threads, strongest first, the ones the filters keep
      const cam = camRef.current, v = viewRef.current;
      if (!cam || !v.W) return [];
      const span = viewSpan(graph, cam, v.W);
      const chapterIndex = span ? -1 : nearbyChapter(graph, cam, v.W);
      if (!span && chapterIndex < 0) return [];
      const [lo, hi] = span || chapterRange(graph, chapterIndex);
      const all = nearbyThreads(graph, lo, hi, density, 0).filter((i) => !masks || masks.threads[i] === 1);
      const head = span ? { kind: 'span', label: spanLabel(graph, span) } : describe({ kind: 'chapter', chapterIndex });
      if (!head) return [];
      return [Object.assign({}, head, { listed: all.length, filtered: !!masks })].concat(all.slice(0, LIST_MOST).map((index) => describe({ kind: 'arc', hit: {
        index, from: graph.from[index], to: graph.to[index], votes: graph.votes[index],
      } })).filter(Boolean));
    }
    return found.map(describe).filter(Boolean);
    // settledAt is the trigger, not an input: the list reads the live camera, and is re-derived
    // each time the camera comes to rest somewhere new (A6)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [graph, listOpen, mode, describe, showUnderlay, camRef, viewRef, density, personalRef, railOpts, settledAt, masks]);

  /**
   * Bring canon x to the middle of the view, at the reader's zoom, when it stands off it or in its
   * outer tenth (its threads fan out both ways). The room the panel takes needs nothing here: the
   * view keeps the verses it shows (web-frame keepView). The zoom is never changed to get there (the
   * w3 review's second round found the dive that once did a curtain of legs).
   * @param {number} x  canon x
   */
  const bringIn = React.useCallback((x) => {
    const cam = camRef.current, v = viewRef.current;
    if (!cam || !v || !v.W || typeof flyTo !== 'function') return;
    if (cam.ppv <= fitPPV(cam, v.W) * 1.001) return;   // the whole web is in view
    const at = verseToX(cam, v.W, x);
    if (at >= 0.1 * v.W && at <= 0.9 * v.W) return;
    flyTo({ x }, { ms: FRAME_MS });
  }, [camRef, viewRef, flyTo]);

  /**
   * Keep what was opened in the view. A connection is framed when its frame is nearer than where the
   * reader is, or when the web itself chose the zoom, for the line before: both feet inside, 10 % margins
   * (connectionFrame), eased over FRAME_MS. From nearer than
   * that the zoom stays (the panel has both verses, and the web writes the far one's name at the frame's
   * edge): only a near foot off the view is brought in. A verse, a chapter or a bundle moves only when
   * its middle stands in the view's outer tenth (bringIn). My Web's cards stay where the reader put them.
   */
  const frameFound = React.useCallback((found) => {
    const cam = camRef.current, v = viewRef.current;
    if (!found || !cam || !v || !v.W || typeof flyTo !== 'function') return;
    if (found.kind === 'arc') {
      const frame = connectionFrame(found.from, found.to);
      // the view it lands in: the one the panel this opens will leave
      const to = typeof roomFor === 'function' ? roomFor() || v : v;
      const cap = flightCapOf(graph, to, cam);
      if (frameHolds(cam, to.W, frame, found.from, found.to, cap)
        && ((typeof isFramed === 'function' && isFramed())
          || to.W / landingOf(cam, to.W, frame, cap).ppv <= (v.W / cam.ppv) * 1.02)) {
        flyTo(frame, { ms: FRAME_MS, framed: true });
        return;
      }
      bringIn((found.far === 'to' ? found.from : found.to) + 0.5);
      return;
    }
    // a column's card (a "+n" pill's) brings its column in from the edge; a fan chip's
    // lines are the frame's own, and the camera stays where the reader is
    const range = found.kind === 'verse' ? [found.verse, endOf(found)]
      : found.kind === 'chapter' || found.kind === 'bundle' ? [found.lo, found.hi]
      : found.kind === 'exits' && found.cell && !found.books ? [found.cell.lo, found.cell.hi] : null;
    if (!range || mode === 'personal') return;
    bringIn((range[0] + range[1] + 1) / 2);
  }, [camRef, viewRef, flyTo, isFramed, bringIn, roomFor, graph, mode]);

  /**
   * Choose a described hit: it opens in the panel, the focus is its own, and the camera keeps it in
   * the view (frameFound). `opts.frame: false` re-shows a card without moving the camera (the
   * panel's way back); `opts.parent` is the card it was opened from.
   * @param {any} found
   * @param {{ frame?: boolean, parent?: any }} [opts]
   */
  const commitFound = React.useCallback((found, opts = {}) => {
    if (!found) return;
    const o = /** @type {{ frame?: boolean, parent?: any }} */ (opts && typeof opts === 'object' && !('nativeEvent' in opts) ? opts : {});
    // a verse the reader stands on is a stop of their path, however it opened (use-journey.js: the
    // stop they are at already changes nothing)
    if (found.kind === 'verse' && journey && mode !== 'personal') {
      const end = endOf(found);
      journey.push({ verse: found.verse, label: found.label || found.ref.label,
        open: end > found.verse ? { mode: 'verse', verse: found.verse, verseEnd: end } : { mode: 'verse', verse: found.verse } }, null);
    }
    // the far foot is the one further from the middle of what the reader sees: what Follow goes to,
    // read BEFORE the framing moves the camera.
    // The near one is what a thread too wide to frame keeps in view (frameFound)
    if (found.kind === 'arc' && camRef.current && !found.far) {
      const x = camRef.current.x;
      found = Object.assign({}, found, { far: Math.abs(found.to - x) >= Math.abs(found.from - x) ? 'to' : 'from' });
    }
    if (o.parent !== undefined) found = Object.assign({}, found, { parent: o.parent });
    // a new choice: nothing hovered, nothing lit but what the choice lights. A prophecy pair the
    // OpenBible data does not hold is chosen as the pair; verse mode lights the verse's threads
    // (CONTRACTS.md section 6) and keeps the verse lit as a range. On My Web a Timothy thread is
    // chosen in its own list (focus.underlay, fix-review #4)
    const g = graph;
    seenRef.current = null;
    const own = found.kind === 'verse' && g ? arcsTouching(g, found.verse, endOf(found), density, 0) : null;
    focusRef.current = focusState(found.kind === 'arc'
      ? (found.index >= 0 ? { arc: found.index } : { arc: found.prophecyIndex, prophecy: true })
      : found.kind === 'link' || found.kind === 'underlay' ? { arc: found.index, underlay: found.kind === 'underlay' }
      : found.kind === 'verse' ? { scene: 'verse', range: /** @type {[number, number]} */ ([found.verse, endOf(found)]),
        lit: own, bright: brightOf(g, own, null) }
      : found.kind === 'path' ? { scene: 'path' }
      // a fan chip's card lights its lines and keeps its column's fan up; no range, so nothing
      // recedes (C3: the lit ink only, every other line as it was)
      : found.kind === 'exits' ? { lit: found.ids,
        ask: { key: found.key, cell: found.cell || null, side: found.side || null, books: found.books || null } }
      : { range: found.kind === 'chapter' || found.kind === 'bundle' ? [found.lo, found.hi] : null });
    setTip(null);
    setChoices(null);
    setListOpen(false);
    setRow(-1);
    setPathStop(-1);
    setDetail(found);
    setAnnounce(summaryOf(found));
    if (o.frame !== false) frameFound(found);
    schedule();
  }, [camRef, focusRef, schedule, setAnnounce, graph, density, frameFound, journey, mode]);

  /** A row's thread has to be on the web to be read there: with neither of its verses in the view (the
   * reader has panned away) the web comes back to both. One of them in it is enough: the other's name
   * stands at the edge. @param {number} from @param {number} to */
  const showEnds = React.useCallback((from, to) => {
    const cam = camRef.current, v = viewRef.current;
    if (!cam || !v || !v.W || typeof seekTo !== 'function') return;
    const half = v.W / cam.ppv / 2;
    if (![from, to].some((x) => Math.abs(x + 0.5 - cam.x) <= half)) seekTo(to, from);
  }, [camRef, viewRef, seekTo]);

  /** Open one of the connected verses a card lists, by its thread (-1 closes it): that line is the
   * chosen one, the card's others step back behind it. @param {number} index */
  const openRow = React.useCallback((index) => {
    const d = detailRef.current;
    if (!d || !LISTS_VERSES[d.kind]) return;
    const on = index >= 0 ? index : -1;
    setRow(on);
    focusRef.current = focusState(Object.assign({}, focusRef.current, { arc: on, prophecy: false, hover: -1, hoverProphecy: -1 }));
    if (on >= 0) showEnds(graph.from[on], graph.to[on]);
    schedule();
  }, [focusRef, schedule, graph, showEnds]);

  /** The connected verses whose rows the reader has in view: their lines stand in full gold among a
   * verse's many (focus-state.brightOf). @param {number[]} ids */
  const seeRows = React.useCallback((ids) => {
    seenRef.current = ids;
    const f = focusRef.current;
    if (f.scene !== 'verse' || !f.lit || !f.bright) return;
    const next = withLit(f, f.lit, brightOf(graph, f.lit, ids));
    if (next.litKey === f.litKey) return;
    focusRef.current = next;
    schedule();
  }, [focusRef, schedule, graph]);

  /** The row the pointer or the keyboard is on (-1: none): its thread is marked among the lit ones. */
  const hintRow = React.useCallback((/** @type {number} */ index) => {
    const f = focusRef.current;
    if (f.hover === index) return;
    focusRef.current = focusState(Object.assign({}, f, { hover: index, hoverProphecy: -1 }));
    schedule();
  }, [focusRef, schedule]);

  /** Open one of the path's stops in its list (-1 closes it): the thread the reader came to it along
   * is the chosen one, both its ends named. @param {number} id */
  const openStop = React.useCallback((id) => {
    const d = detailRef.current;
    if (!d || d.kind !== 'path' || !journey) return;
    const s = stopOf(journey.trail, id);
    setPathStop(s ? s.id : -1);
    const via = s && s.via;
    focusRef.current = focusState(Object.assign({ scene: /** @type {'path'} */ ('path') }, via ? { arc: via.arc, prophecy: !!via.prophecy } : null));
    schedule();
  }, [focusRef, schedule, journey]);

  const hover = React.useCallback((cx, cy) => {
    // the gesture surface is the root, so a mouse resting on the panel arrives here: past the view's
    // edge there is no web to hover (and leaving the web for the panel lets go of what was hovered)
    const vh = viewRef.current;
    if (vh && vh.W && (cx * vh.DPR >= vh.W || cy * vh.DPR >= vh.H)) {
      const had = focusRef.current.hover !== -1;
      if (dropHover() || had) schedule();
      return;
    }
    hoverPointRef.current = { cx, cy };
    if (hoverRafRef.current) return;
    hoverRafRef.current = requestAnimationFrame(() => {
      hoverRafRef.current = 0;
      const point = hoverPointRef.current;
      if (!point) return;
      // the fan first (a "+n" pill, a fan's chip): they preview what they ask; on the fan's ground
      // the fan stays up, and nothing under it is hovered
      if (mode !== 'personal') {
        const ofs = overlayFrameRef ? overlayFrameRef.current : null;
        const oh = hitOverlay(ofs, point.cx, point.cy);
        if (oh && (oh.kind === 'exit' || (oh.kind === 'pill' && oh.cell))) {
          const was = focusRef.current.hover !== -1 || focusRef.current.hoverProphecy !== -1;
          if (previewAsk(oh) || was) schedule();
          if (tipOnRef.current) setTip(null);
          return;
        }
        const f0 = focusRef.current;
        if (f0.ask && f0.ask.hover && f0.ask.cell && fanAt(ofs, point.cx, point.cy)) return;
        if (endPreview()) schedule();
      }
      const found = describe(hitAt(point.cx, point.cy));
      // a thread under the pointer lights: an OpenBible arc, or on My Web a
      // reader's link or a Timothy thread (fix-review #11), in its own list
      const line = !!found && (found.kind === 'arc' || found.kind === 'link' || found.kind === 'underlay');
      const nextHover = line ? found.index : -1, nextUnderlay = line && found.kind === 'underlay';
      // a prophecy pair that is no OpenBible arc has no arc index: the focus names the pair
      const nextPair = found && found.kind === 'arc' && found.index < 0 && found.prophecyIndex >= 0 ? found.prophecyIndex : -1;
      const f = focusRef.current;
      if (nextHover !== f.hover || nextPair !== f.hoverProphecy || nextUnderlay !== !!f.hoverUnderlay) {
        f.hover = nextHover; f.hoverProphecy = nextPair; f.hoverUnderlay = nextUnderlay; schedule();
      }
      setTip((previous) => {
        if (!found) return previous ? null : previous;
        if (previous && previous.info.kind === found.kind &&
            (!line || (previous.info.index === found.index && previous.info.prophecyIndex === found.prophecyIndex)) &&
            Math.abs(previous.x - point.cx) < 4 && Math.abs(previous.y - point.cy) < 4) {
          return previous;
        }
        return { info: found, x: point.cx, y: point.cy };
      });
    });
  }, [describe, hitAt, schedule, focusRef, viewRef, dropHover, mode, overlayFrameRef, previewAsk, endPreview]);

  React.useEffect(() => () => {
    if (hoverRafRef.current) cancelAnimationFrame(hoverRafRef.current);
  }, []);

  /**
   * Open the panel (CONTRACTS.md section 6) in one of its modes (web-panel.jsx draws them): a
   * connection (an OpenBible arc, or a prophecy pair by its index), a verse, a group (the chooser's
   * rows for ids, or a chapter), a letter (the verses it cites). Each is chosen through commitFound,
   * so the focus, the lit set and the framing are the tap's own. `opts.back` keeps the open card as
   * the new one's parent (a letter opened from a citation, a verse from that letter); `opts.frame:
   * false` opens it where the camera is (an edge chip's Follow, which has flown there at the
   * reader's zoom: w4, the opening framed both feet and zoomed far out after it).
   * @param {PanelSpec} spec
   * @param {{ back?: boolean, frame?: boolean }} [opts]
   * @returns {boolean} whether a panel opened
   */
  const openPanel = React.useCallback((spec, opts = {}) => {
    const g = graph;
    if (!g || !spec) return false;
    /** @type {{ parent?: any, frame?: boolean }} */
    const via = {};
    if (opts && opts.back) via.parent = detailRef.current;
    if (opts && opts.frame === false) via.frame = false;
    const arcHit = (i) => ({ kind: 'arc', hit: { index: i, from: g.from[i], to: g.to[i], votes: g.votes[i] } });
    if (spec.mode === 'connection') {
      if (spec.prophecy) {
        if (!(g.prophecy && spec.arc >= 0 && spec.arc < g.prophecy.length)) return false;
        const info = describe({ kind: 'prophecy', prophecy: spec.arc });
        if (!info) return false;
        commitFound(info, via);
        return true;
      }
      if (!(spec.arc >= 0 && spec.arc < g.count)) return false;
      const info = describe(arcHit(spec.arc));
      if (!info) return false;
      commitFound(info, via);
      return true;
    }
    if (spec.mode === 'path') {
      commitFound({ kind: 'path' }, { frame: false });
      return true;
    }
    if (spec.mode === 'letter') {
      const info = describe({ kind: 'letter', letterKey: spec.letterKey });
      if (!info) return false;
      commitFound(info, via);
      return true;
    }
    if (spec.mode === 'verse') {
      if (!(spec.verse >= 0 && spec.verse < g.total)) return false;
      const end = spec.verseEnd > spec.verse && spec.verseEnd < g.total ? spec.verseEnd : undefined;
      const info = describe(end === undefined ? { kind: 'verse', verse: spec.verse } : { kind: 'verse', verse: spec.verse, verseEnd: end });
      if (!info) return false;
      commitFound(info, via);
      return true;
    }
    if (spec.mode === 'group') {
      const ids = Array.from(spec.ids || []).filter((i) => i >= 0 && i < g.count);
      if (ids.length) {
        const rows = ids.map((i) => describe(arcHit(i))).filter(Boolean);
        if (!rows.length) return false;
        // the chooser's own open: nothing chosen while it asks, its rows replace the hover chip
        focusRef.current = focusState();
        dropHover();
        setDetail(null); setListOpen(false); setChoices(rows);
        setChoiceChapter(spec.chapter >= 0 && spec.chapter < g.chapters.length ? spec.chapter : -1);
        setChoiceCut(false);
        setAnnounce(chooserAnnouncement(rows.length));
        schedule();
        return true;
      }
      if (spec.chapter >= 0 && spec.chapter < g.chapters.length) {
        const info = describe({ kind: 'chapter', chapterIndex: spec.chapter });
        if (!info) return false;
        commitFound(info, via);
        return true;
      }
      return false;
    }
    if (spec.mode === 'exits') {
      // a fan chip's lines: lit, listed by the book they go to (web-panel.jsx), each with Open and
      // Follow. The list is the one it opened with; the camera stays where the reader is
      const ids = Array.from(spec.ids || []).filter((i) => i >= 0 && i < g.count);
      if (!ids.length || !spec.key) return false;
      commitFound({ kind: 'exits', key: spec.key, label: spec.label || '', side: spec.side || null,
        books: spec.books || null, cell: spec.cell || null, area: spec.area || null, ids: Int32Array.from(ids) }, via);
      return true;
    }
    return false;
  }, [graph, describe, commitFound, focusRef, dropHover, schedule, setAnnounce]);

  /** Light a set of threads (focus.lit: the lit ink, the top pass), or none (null). The one writer
   * of the lit set: go-to's verse, verse mode, a chooser row under hover or focus. Nothing draws it
   * until the GL stream does; every new choice (commitFound, closeCards) clears it.
   * @param {ArrayLike<number> | null} ids  OpenBible arc ids */
  const lightThreads = React.useCallback((ids) => {
    const f = focusRef.current;
    focusRef.current = withLit(f, ids, f.scene === 'verse' ? brightOf(graph, ids, seenRef.current) : null);
    schedule();
  }, [focusRef, schedule, graph]);

  /** Close the cards (the chooser, the Nearby list, the connection sheet) and let go of the chosen
   * line. Every close goes through here: the sheet's x once cleared the card but kept focusRef, so
   * the shader held every other thread at 5 % ink until Escape or Back (sw1 B1, 2026-10-05). */
  const closeCards = React.useCallback(() => {
    setListOpen(false); setChoices(null); setDetail(null); setTip(null); setRow(-1); setPathStop(-1);
    focusRef.current = focusState();
    schedule();
  }, [focusRef, schedule]);

  const tap = React.useCallback((cx, cy) => {
    // the elevator (landing 9): a tap on the track sets the camera's height -
    // the top of the track is the tallest apex, the bottom the baseline
    const lift = liftAt(cx, cy);
    if (lift) { lift(cy); schedule(); return; }
    // then what the overlay drew there (a book name, a chapter numeral, a "+n"
    // pill: overlay-renderer.js hitOverlay), before any line under it; the
    // navigation stream routes it (goto.jsx). Nothing records boxes yet: null.
    const overlayHit = hitOverlay(overlayFrameRef ? overlayFrameRef.current : null, cx, cy);
    // the verse zoom's comb: a far end written along its leg is its thread, chosen as a tap on the leg is
    if (overlayHit && overlayHit.kind === 'thread' && graph && overlayHit.index >= 0 && overlayHit.index < graph.count) {
      const i = overlayHit.index;
      const found = describe({ kind: 'arc', distance: 0,
        hit: { index: i, from: graph.from[i], to: graph.to[i], votes: graph.votes ? graph.votes[i] : 0 } });
      if (found) { commitFound(found); return; }
    }
    // a numbered stop of the path: its row in the path's list
    if (overlayHit && overlayHit.kind === 'stop') { openStop(overlayHit.id); return; }
    if (overlayHit && routeOverlayHit(overlayHit, { graph, flyTo, openPanel, closePanel: closeCards })) {
      // a pill's tap opens its group as it always has; with a cell it keeps its column's fan up
      // while that card is open (the phone's way to the fan): closing it, the empty-space clear and
      // any other card let it go (focusState), a fan chip's card asks the same cell
      if (overlayHit.kind === 'pill' && overlayHit.cell) {
        focusRef.current = focusState(Object.assign({}, focusRef.current, { ask: askOfHit(overlayHit) }));
        schedule();
      }
      return;
    }
    const reached = hitCandidatesAt(cx, cy);
    const candidates = reached.slice(0, CHOOSER_MOST);
    const described = candidates.map(describe).filter(Boolean);
    if (!described.length) { closeCards(); return; }
    const first = described[0];
    if (mode !== 'personal' && first.kind === 'arc') {
      // one of the lines of the verse the reader stands on: its row opens, and they stay where they are
      const f = focusRef.current;
      if (f.scene === 'verse' && first.index >= 0 && f.lit && f.lit.includes(first.index)) { openRow(first.index); return; }
      // the nearest line, at once; the others as near are listed under it, so where lines crowd no
      // question stands between a tap and its line
      const near = TIE_WITHIN * (viewRef.current.DPR || 1);
      const also = described.filter((d, k) => k > 0 && d.kind === 'arc' && d.index >= 0 && candidates[k] && candidates[k].distance <= near);
      commitFound(also.length ? Object.assign({}, first, { also }) : first);
      return;
    }
    const closeEnough = candidates.length > 1 && isTie(candidates[0].distance, candidates[1].distance, viewRef.current.DPR);
    if (closeEnough && described.length > 1 && described.every((item) => item.kind === 'arc' ||
        item.kind === 'link' || item.kind === 'underlay')) {
      setChoices(described);
      // the nearest of more only when the pick found more than it lists (s27.3: eight read as cut)
      setChoiceCut(reached.length > candidates.length);
      setChoiceChapter(-1);
      setDetail(null);
      setListOpen(false);
      // nothing is chosen while the chooser asks, and its rows replace the hover chip
      focusRef.current = focusState();
      dropHover();
      setAnnounce(chooserAnnouncement(described.length));
      schedule();
      return;
    }
    commitFound(described[0]);
  }, [liftAt, hitCandidatesAt, describe, viewRef, commitFound, schedule, focusRef, dropHover, setAnnounce,
    overlayFrameRef, graph, flyTo, openPanel, closeCards, mode, openRow, openStop]);

  /** Zoom in 2.5x about the tap (A4, the navigation stream): to where zoomAbout puts the camera,
   * eased through flyTo about the same point (instant under reduced motion). */
  const doubleTap = React.useCallback((cx, cy) => {
    const cam = camRef.current, v = viewRef.current;
    if (!cam || !v.W) return;
    const to = { x: cam.x, y: cam.y, ppv: cam.ppv, total: cam.total };
    zoomAbout(to, v.W, cx * v.DPR, 2.5, maxZoomOf(graph, v), yFrameFor(cam) || undefined,
      typeof cy === 'number' ? cy * v.DPR : undefined);
    flyTo({ x: to.x, zoom: to.ppv / fitPPV(cam, v.W), y: to.y }, { ms: 280, anchor: cx });
  }, [camRef, graph, viewRef, yFrameFor, flyTo]);

  /** What is open now, as a way back to it (A1, the navigation stream): the gestures keep one
   * before a tap, and when that tap turns out to be a double-tap's first, the double takes back
   * the card it opened, so a double-tap only zooms. */
  const snapshot = React.useCallback(() => {
    const was = { detail, choices, listOpen, row, pathStop, focus: focusRef.current };
    return () => {
      setRow(was.row); setPathStop(was.pathStop);
      setDetail(was.detail); setChoices(was.choices); setListOpen(was.listOpen); setTip(null);
      focusRef.current = was.focus;
      // and the first tap's words: the live region said a chooser or a card opened when the
      // double-tap only zoomed (w4 a11y hunt), so it is cleared with what the tap opened
      setAnnounce('');
      schedule();
    };
  }, [detail, choices, listOpen, row, pathStop, focusRef, schedule, setAnnounce]);

  // Publish the latest handlers for the (stable) gesture listeners to call.
  /** The mouse left the web, or is over the chrome: what it hovered goes (gestures.js). */
  const leave = React.useCallback(() => {
    const had = focusRef.current.hover !== -1 || focusRef.current.hoverProphecy !== -1 || !!focusRef.current.hoverUnderlay;
    if (dropHover() || had) schedule();
  }, [focusRef, dropHover, schedule]);
  /** A long press (gestures.js): on a drawn book name it filters the web to that book (holdBook,
   * web-filters.jsx). Returns whether it took the press. */
  const holdRef = React.useRef(holdBook);
  holdRef.current = holdBook;
  const hold = React.useCallback((cx, cy) => {
    if (mode === 'personal' || typeof holdRef.current !== 'function') return false;
    const hit = hitOverlay(overlayFrameRef ? overlayFrameRef.current : null, cx, cy);
    if (!hit || hit.kind !== 'book' || !(hit.book >= 0)) return false;
    holdRef.current(hit.book);
    return true;
  }, [mode, overlayFrameRef]);
  React.useEffect(() => { handlersRef.current = { hover, tap, doubleTap, leave, snapshot, hold }; }, [hover, tap, doubleTap, leave, snapshot, hold]);

  // Timothy's notes turned off: a card or a chooser on one of their threads closes, and a hover on
  // one lets go, as the thread is no longer drawn (w4: the card and the focus stayed on a hidden
  // thread). A reader's own link stays open
  const underlayWasRef = React.useRef(showUnderlay);
  React.useEffect(() => {
    const was = underlayWasRef.current;
    underlayWasRef.current = showUnderlay;
    if (showUnderlay || !was) return;
    const onNote = (detail && detail.kind === 'underlay') || (choices && choices.some((c) => c && c.kind === 'underlay'))
      || focusRef.current.underlay;
    if (onNote) { closeCards(); return; }
    if (focusRef.current.hoverUnderlay) { dropHover(); schedule(); }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- the switch is the trigger: what is open is read as it flips
  }, [showUnderlay]);

  /**
   * Arrive at a verse along a thread (2026-11-03, Corbin: "going from link to link to link"): the
   * verse becomes a stop of the trail, set out from the thread's other end (use-journey.js push:
   * that end is a stop of its own first when the reader stood somewhere else), and its panel opens
   * there in verse mode. The camera shows them both ends of the step (seekTo): the whole web does
   * already; a zoom of the reader's own is let out no more than that takes.
   * @param {number} verse  where the thread goes
   * @param {number} fromVerse  where it sets out (its other end)
   * @param {{ arc: number, prophecy?: boolean }} via  the thread
   */
  const arriveAt = React.useCallback((verse, fromVerse, via) => {
    const g = graph;
    const found = g && camRef.current ? describe({ kind: 'verse', verse }) : null;
    if (!found) return;
    const there = refOfVerse(g, verse), from = refOfVerse(g, fromVerse);
    if (journey) {
      journey.push({ verse, label: there.label, open: { mode: 'verse', verse }, via },
        { verse: fromVerse, label: from.label, open: { mode: 'verse', verse: fromVerse } });
    }
    commitFound(found, { frame: false });
    if (typeof seekTo === 'function') seekTo(verse, fromVerse, { ms: FRAME_MS });
    setAnnounce(followAnnouncement(there.label));
  }, [graph, camRef, describe, journey, commitFound, seekTo, setAnnounce]);

  /** Follow the chosen line to one of its ends (`info.far`: the end away from the reader, or the
   * one the connection card's "Follow to <that end>" names): an arrival there (arriveAt). Corbin's
   * brief, 2026-09-11: "every line followable end to end". */
  const followThread = React.useCallback((info) => {
    if (!camRef.current || !info || info.kind !== 'arc') return;
    const toFar = info.far === 'to';
    // a prophecy pair the OpenBible data does not hold is the thread by its pair
    const via = info.index >= 0 ? { arc: info.index } : { arc: info.prophecyIndex, prophecy: true };
    arriveAt(toFar ? info.to : info.from, toFar ? info.from : info.to, via);
  }, [camRef, arriveAt]);

  /**
   * Follow a listed thread (a way on, a row by book, a group's or a fan's row) to the end the row
   * names: an arrival there (arriveAt), set out from the row's near end.
   * @param {{ index: number, hereVerse: number, otherVerse: number }} row
   */
  const followRow = React.useCallback((row) => {
    const g = graph;
    if (!g || !row || !(row.index >= 0 && row.index < g.count)) return;
    arriveAt(row.otherVerse, row.hereVerse, { arc: row.index });
  }, [graph, arriveAt]);

  /** "Zoom to <chapter>" (the chooser's last row, Q7): the panel closes and the chapter fills about
   * 70 % of the canvas (panel-model chapterFrame). @param {number} chapterIndex */
  const zoomTo = React.useCallback((chapterIndex) => {
    const frame = graph ? chapterFrame(graph, chapterIndex) : null;
    if (!frame) return;
    setListOpen(false); setChoices(null); setDetail(null); setTip(null); setRow(-1);
    focusRef.current = focusState();
    flyTo(frame, { ms: FRAME_MS });
    schedule();
  }, [graph, focusRef, flyTo, schedule]);

  // what is open, in the panel's terms (panelOf); closePanel is the one close
  const panel = React.useMemo(() => panelOf(detail, choices, choiceChapter), [detail, choices, choiceChapter]);

  return {
    tip, choices, choiceChapter, choiceCut, detail, listOpen, setTip, setChoices, setDetail, setListOpen,
    handlersRef, dropHover, liftAt, listItems, commitFound, closeCards, followThread,
    followRow, zoomTo, describe, row, openRow, hintRow, seeRows, pathStop, openStop,
    panel, openPanel, closePanel: closeCards, lightThreads, journey,
  };
}
