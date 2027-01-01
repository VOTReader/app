/* My Web: the reader's own links on the dual rail. The web is rebuilt when the mode, the links, the letters or the
   Bible studies change.
   A rebuild keeps what the reader has. The chosen line is found again by what it is, never by its index, which a
   deletion or the studies landing moves; `relink` ({ kind, id, at }, at -1 when it is gone) lets the open card follow
   it. The focus is replaced through focusState, never patched in place. */

import { createCamera, verseToX, fitPPV, clampCamera } from '../../utils/scripture-web/geometry.js';
import { buildPersonal } from '../../utils/scripture-web/personal-build.js';
import { linkIndexById, underlayIndexByKey, railSpan, railUnit, railPosition } from '../../utils/scripture-web/personal-graph.js';
import { focusState } from '../../utils/scripture-web/focus-state.js';
import { chromeInset } from './rail-renderer.js';
import { useStoreVersionByName } from '../../hooks/use-store-version.js';

/**
 * The Volumes camera across a rebuild. The same object is kept, as a gesture in flight holds it. When the studies land,
 * every slot on the rail narrows and every letter moves: the letter at the middle of the view stays there, and the
 * letters stay as far apart. A rail at fit goes to the new fit (ppv 0: the frame's clamp fits it).
 * @param {any} cam the camera so far, or null
 * @param {any} rail the rebuilt rail (personal-graph's VotRail), or null
 * @param {number} W the view width, device px (0 before the first resize)
 * @param {any} [prev] the rail the camera was on (the last build's), or null
 * @returns {any} the camera to use, or null when there is no rail
 */
export function keepRailCamera(cam, rail, W, prev) {
  const span = rail && rail.total > 0 ? railSpan(rail) : 0;
  if (!(span > 0)) return null;
  if (!cam) return createCamera(span);
  const moved = !!prev && prev !== rail && slotsMoved(prev, rail);
  if (cam.total === span && !moved) return cam;
  const atFit = !(cam.ppv > 0) || !(W > 0) || cam.ppv <= fitPPV(cam, W) * 1.001;
  if (atFit) { cam.total = span; cam.ppv = 0; cam.x = span / 2; return cam; }
  if (prev && prev.total > 0) {
    // the letter at the middle, and the units one letter takes there, then and now
    const pos = railPosition(prev, cam.x);
    const i = Math.min(Math.max(Math.floor(pos), 0), prev.total - 1);
    const was = railUnit(prev, i + 1) - railUnit(prev, i), now = railUnit(rail, i + 1) - railUnit(rail, i);
    cam.x = railUnit(rail, pos);
    if (was > 0 && now > 0) cam.ppv *= was / now;
  }
  cam.total = span;
  clampCamera(cam, W, undefined);      // the frame re-clamps with the rail's own zoom cap
  return cam;
}

/** Whether a rebuild moved any collection on the rail (its letters or its slot). */
function slotsMoved(a, b) {
  const p = a.segments || [], q = b.segments || [];
  if (p.length !== q.length || a.total !== b.total) return true;
  for (let k = 0; k < p.length; k++) {
    if (p[k].start !== q[k].start || p[k].count !== q[k].count || p[k].u0 !== q[k].u0 || p[k].uw !== q[k].uw) return true;
  }
  return false;
}

/**
 * The chosen line, by what it is: a reader's link by its LinkStore id, one of Timothy's threads by its key. From the
 * last build's focus when there was one, else (a mount's first build) from the resume the reader brought back.
 * @param {any} prev the last build, or null
 * @param {any} focusRef
 * @param {any} resumeRef
 * @returns {{kind:'link'|'underlay', id:string, arc:number}|null}
 */
function chosenLine(prev, focusRef, resumeRef) {
  if (prev) {
    const f = focusRef && focusRef.current;
    const arc = f && f.arc >= 0 ? f.arc : -1;
    if (arc < 0) return null;
    if (f.underlay) {
      const key = prev.underlay && prev.underlay.keys && prev.underlay.keys[arc];
      return key ? { kind: 'underlay', id: key, arc } : null;
    }
    const rec = prev.graph && prev.graph.records[arc];
    return rec && rec.id ? { kind: 'link', id: rec.id, arc } : null;
  }
  const back = resumeRef && resumeRef.current;
  const d = back && back.mode === 'personal' && back.detail;
  if (!d) return null;
  const underlay = d.kind === 'underlay';
  const id = underlay ? d.key : d.kind === 'link' && d.record ? d.record.id : null;
  if (!id) return null;
  const f = back.focus;
  const arc = f && f.arc >= 0 && !!f.underlay === underlay ? f.arc : d.index;
  return { kind: underlay ? 'underlay' : 'link', id, arc };
}

/**
 * @param {any} p  the graph and mode, showUnderlay, the cameras' refs and
 *   frame() (use-web-camera.js), the chrome tokens' ref, the frame loop;
 *   the resume (resumeRef) and the focus (focusRef), so a choice is kept by id
 *   and the top chrome (topbarRef), whose bottom edge the Volumes rail clears
 */
export function usePersonalWeb({ graph, mode, showUnderlay, camRef, camVRef, viewRef, frame, chromeRef, schedule, resumeRef, focusRef, topbarRef }) {
  const personalRef = React.useRef(null);
  const [counts, setCounts] = React.useState({ links: 0, timothy: 0, skipped: 0, pending: 0 });
  const [relink, setRelink] = React.useState(/** @type {{kind:'link'|'underlay', id:string, at:number}|null} */ (null));

  /** Everything the rail renderer needs to place a personal endpoint. */
  const railOpts = React.useCallback(() => {
    const v = viewRef.current, cam = camRef.current;
    const f = frame();
    // the top chrome's bottom edge, device px: the Volumes rail keeps its names clear of it
    const inset = chromeInset(topbarRef && topbarRef.current, v.DPR);
    return {
      width: v.W, height: v.H, DPR: v.DPR, base: f.base, inset,
      chrome: chromeRef.current,
      votRail: personalRef.current && personalRef.current.votRail,
      // The top rail without a camera of its own is spread across the same verse span as the bottom one (votRailX).
      // Without verseTotal every x on it is NaN.
      verseTotal: cam.total,
      verseX: (verse) => verseToX(cam, v.W, verse),
      // the Volumes rail through its own camera when one exists, whose axis is the rail's unit, not a verse
      votX: camVRef.current ? (u) => verseToX(/** @type {any} */ (camVRef.current), v.W, u) : undefined,
      showUnderlay,
    };
  }, [camRef, camVRef, frame, showUnderlay, viewRef, chromeRef, topbarRef]);

  // new links are followed live; the Volumes rail is built from the letters, so the web rebuilds when they land (before
  // that every link is skipped)
  const linkVersion = useStoreVersionByName('LinkStore');
  const corpusVersion = useStoreVersionByName('__votCorpus');
  const [studiesTick, setStudiesTick] = React.useState(0);
  React.useEffect(() => {
    if (!graph || mode !== 'personal') return;
    const prev = personalRef.current;
    const chosen = chosenLine(prev, focusRef, resumeRef);
    const built = buildPersonal(graph);
    personalRef.current = built;
    camVRef.current = keepRailCamera(camVRef.current || (resumeRef.current && resumeRef.current.camV), built && built.votRail, viewRef.current ? viewRef.current.W : 0, prev && prev.votRail);
    if (chosen) {
      const thread = chosen.kind === 'underlay';
      const at = thread ? underlayIndexByKey(built && built.underlay, chosen.id) : linkIndexById(built && built.graph, chosen.id);
      // the choice found again, or (deleted, or no longer placed) let go whole
      const follow = (f) => (at >= 0 ? focusState(Object.assign({}, f, { arc: at, underlay: thread })) : focusState());
      const focus = focusRef && focusRef.current;
      if (!prev) {
        // the mount's first build: the renderer restores focusRef from the resume, before this effect or after it, so
        // both are followed
        const back = resumeRef.current;
        back.focus = follow(back.focus);
        if (back.detail) back.detail = at >= 0 ? Object.assign({}, back.detail, { index: at }) : null;
      }
      // a thread that kept its row keeps its focus object (nothing moved)
      if (focus && !!focus.underlay === thread && focus.arc === chosen.arc && (!thread || at !== chosen.arc)) focusRef.current = follow(focus);
      // the open card follows by what it is (the selection's own state)
      if (!prev || at !== chosen.arc) setRelink({ kind: chosen.kind, id: chosen.id, at });
    }
    const pg = built && built.graph;
    setCounts({
      links: pg ? pg.count : 0,
      timothy: built && built.underlay ? built.underlay.count : 0,
      skipped: pg ? pg.skipped : 0,
      pending: pg ? pg.pending : 0,
    });
    schedule();
    // The studies corpus is lazy: when it lands, the next run adds its rail segments and threads. A load that fails
    // leaves the web up without them.
    let live = true;
    if (typeof BIBLE_STUDIES === 'undefined' && typeof loadBibleStudies === 'function') {
      Promise.resolve()
        .then(() => loadBibleStudies())
        .then((ok) => { if (ok && live) setStudiesTick((n) => n + 1); })
        .catch(() => { /* the web stands without the studies; the next build tries again */ });
    }
    return () => { live = false; };
  }, [graph, mode, linkVersion, corpusVersion, studiesTick, schedule, camVRef, viewRef, focusRef, resumeRef]);

  return {
    personalRef, personalCount: counts.links, contextCount: counts.timothy, skippedCount: counts.skipped, pendingCount: counts.pending, railOpts, relink,
  };
}
