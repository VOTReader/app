// @ts-check
/* The scroll-place key of a screen, one source for the two readers of tab.scrollPositions (lw-check-fix-11,
   review 12-06 LOW 4): useScrollMemory saves and restores under it, and the tab cards (scrollKeyForTab in
   utils/tabs.js: the overview's %, the snap drawer) read under it. The cards kept their own copy, without the
   journal's per-entry or Songs' per-frame parts, and showed those tabs at 0 %. Moved here from
   hooks/use-scroll-memory.js; the letter-screen map (COL_BY_LETTER_SC) comes from the caller, as each bundle reaches it
   (bundle b imports it, bundle d reads the window bridge), so this module adds no import edge to either. */
// ── Module-private helper ──────────────────────────────────────────────────
// Derives a stable localStorage / scrollPositions key for the current
// screen. byLetter is COL_BY_LETTER_SC (the caller's).
export function getScrollKey(scr, bid, cnum, lid, sid, scid, jid, gid, byLetter) {
  if (scr === "matthew-ch" || scr === "bible-ch") return bid + '-' + cnum;
  // Index screens are PER-ITEM too (sweep v119): with the bare screen name every
  // book's chapter grid shared one slot, so Psalms' 150-chapter grid left scrolled
  // down restored onto Genesis's grid. Same for each study's index and each
  // genre's book list. (matthew-idx has one book; Songs key per frame below.)
  if (scr === "bible-idx") return scr + '-' + (bid || '');
  if (scr === "bible-study-index") return scr + '-' + (sid || '');
  if (scr === GENRE_SCREEN_NAME) return scr + '-' + (gid || '');
  if (scr === "bible-study-chapter") return 'study-' + (sid || '') + '-' + (scid || '');
  // Journal viewer/editor keys are PER-ENTRY: with the bare screen name,
  // every entry shared ONE slot, so opening entry B force-restored entry A's
  // offset — a nonsense position the 90-frame restore loop then re-applied
  // against the user's finger ("scroll keeps jerking me back", Android).
  if (scr === "journal-viewer" || scr === "journal-editor") return scr + '-' + (jid || '');
  // Same reason, per Answers shelf (its key rides letterId, answers-group-5): one shared slot
  // restored a long group's offset onto a short one.
  if (scr === "answers-group") return scr + '-' + (lid || '');
  var _sc = byLetter && typeof byLetter.get === 'function' ? byLetter.get(scr) : null;
  if (_sc) {
    // Both parts of Words To Live By begin with an "introduction"; one place for the two opened Part Two where Part One was
    // left. Part One keeps the old name. (reading-order.test.js: no two pages share a place.)
    if (_sc.volKey === 'wtlb2' && lid === 'introduction') return 'wtlb2-introduction';
    var pfx = _sc.kind === 'holy-days' ? 'holyday' : _sc.kind === 'letter' ? 'letter' : _sc.kind;
    return pfx + '-' + lid;
  }
  return scr;
}

// ── The Songs screens' frames (W2-01, Songs walk 2026-09-25) ───────────────
// Songs of the Letters is ONE routed screen ('audio-library-songs') whose
// stack of frames (the hub, a list, a song page, the readings) rides the
// tab's audioColKey as `songs:<json>` (utils/songs-route.js). With the bare
// screen name as its key the whole stack shared one scroll place: a song page
// pushed over a list scrolled to 2398 px opened at the list's offset, clamped
// to its own bottom, with the cover, the title and PLAY off screen. Each frame
// is its own place here: the path of kinds and values, never the hub's Find
// words or chip (typing must not re-key the hub, or every keystroke would
// restore). A new frame has nothing saved, so it opens at the top; Back finds
// the frame below where it was left. Unreadable stacks read as the hub.
export const SONGS_SCREEN_NAME = 'audio-library-songs';
// The genre page (a genre's book list): its genreId keys its scroll place.
export const GENRE_SCREEN_NAME = 'scripture-genre';

/** @param {unknown} colKey @returns {string} */
export function songsPlaceOf(colKey) {
  var frames = null;
  if (typeof colKey === 'string' && colKey.lastIndexOf('songs:', 0) === 0) {
    try { frames = JSON.parse(colKey.slice(6)); } catch (_e) { frames = null; }
  }
  if (!Array.isArray(frames) || !frames.length) return 'hub';
  return frames.map(function (f) {
    var k = f && typeof f.k === 'string' ? f.k : '?';
    return f && typeof f.v === 'string' ? k + ':' + f.v : k;
  }).join('>');
}

/** Which of its pages a Listen screen shows, as the tab's audioColKey names it: the Songs frame, or whose recordings are
 *  listed ("two", "bible-nkjv", "study:purity"): with the screen's name alone Volume Two opened where Volume One was left.
 *  '' on every other screen. @param {string} screen @param {unknown} colKey @returns {string} */
export function listenPlaceOf(screen, colKey) {
  return screen === SONGS_SCREEN_NAME ? songsPlaceOf(colKey) : screen === 'audio-library-collection' ? String(colKey || '') : '';
}

/** The scroll key of what is on screen: getScrollKey, with the Listen screen's page (listenPlaceOf) appended. */
export function scrollKeyOf(scr, bid, cnum, lid, sid, scid, jid, listenPlace, genrePlace, byLetter) {
  var key = getScrollKey(scr, bid, cnum, lid, sid, scid, jid, genrePlace, byLetter);
  return listenPlace ? key + '|' + listenPlace : key;
}

/** A landing (a verse, a search's words, an Answers section) is made once. A tab that has kept a place in the page since
 *  is read from that place, not thrown back to where a search or a link once put it: its anchor says so (`landed`), and
 *  keeps the rest (the find's words, the edition it was found in). Where a page was left on its way there (`onWay`) is no
 *  such place. The same tab when nothing changes.
 *  @template {any} T @param {T} tab @param {any} byLetter COL_BY_LETTER_SC
 *  @param {string} [list]  what the page is read in (reading-list.js placesUnder); left out where the lists cannot say yet
 *  @returns {T} */
export function landingMade(tab, byLetter, list) {
  const t = /** @type {any} */ (tab), a = t && t.surpriseAnchor;
  if (!a || a.landed || !t.scrollPositions) return tab;
  // Read from a plan, the page's place is the plan's, or that of a page a link opened from it (reading-list.js placesUnder);
  // one the last link does not lead to is Search's, and keeps its own.
  const key = scrollKeyForTabWith(t, byLetter), way = (t.fromLetterStack || []).slice(-1)[0], to = way && way.destSnapshot;
  const side = !to || scrollKeyForTabWith(to, byLetter) === key ? t.listId + '/side/' : '';
  const under = list != null ? [list && list + '/'] : t.listId ? [t.listId + '/', side] : [''];
  const read = (/** @type {string} */ u) => { const rec = t.scrollPositions[u + key]; return rec != null && !rec.onWay; };
  return under.some(read) ? { ...t, surpriseAnchor: { ...a, landed: true } } : tab;
}

/** Whether the verse's sheet a link stood in is of a verse of the page it was left from: over a link's card or a footnote's
 *  it is of the passage the card reads. @param {any} entry a way-back entry */
export function sheetOfPage(entry) {
  const at = entry.sourceSheet && entry.sourceSheet.parts[0], book = (/** @type {any} */ id) => String(id).replace('-plain', '');
  return !!at && at.chapter === entry.sourceChapterNum && book(at.bookId) === book(entry.sourceBookId);
}

/** The tab's landing once Back leaves the page a link opened: the link's own goes with that page (Acts 2, left at verse 11
 *  for Ruth 2:9, opened at its own verse 9), and one the page gone back to still had was made before, so the page opens
 *  where it was left. The link led further down the page he was on: back to the verse whose sheet it stood in.
 *  @param {any} anchor @param {any} entry the way-back entry that is spent @returns {any} */
export function anchorAfterBack(anchor, entry) {
  const d = entry && entry.destSnapshot;
  if (d && d.chapterNum && d.screen === entry.sourceScreen && d.bookId === entry.sourceBookId && d.chapterNum === entry.sourceChapterNum && sheetOfPage(entry)) {
    return { type: 'verse', verses: [entry.sourceSheet.parts[0].verse] };
  }
  if (!anchor) return anchor;
  const its = !d || d.screen === 'bible-ch' || d.screen === 'matthew-ch' || (!!anchor.letterId && anchor.letterId === d.letterId);
  return its ? null : { ...anchor, landed: true };
}

/** The scroll key a tab's place is saved under (useScrollMemory's, for the tab as it stands); 'home' for a tab with no screen.
 *  @param {{screen?: string, bookId?: any, chapterNum?: any, letterId?: any, studyId?: any, studyChapterId?: any, journalEntryId?: any, audioColKey?: any, genreId?: any}} tab
 *  @param {any} byLetter COL_BY_LETTER_SC
 *  @returns {string} */
export function scrollKeyForTabWith(tab, byLetter) {
  const s = tab && tab.screen;
  if (!s) return 'home';
  return scrollKeyOf(s, tab.bookId, tab.chapterNum, tab.letterId, tab.studyId, tab.studyChapterId, tab.journalEntryId,
    listenPlaceOf(s, tab.audioColKey), s === GENRE_SCREEN_NAME ? (tab.genreId || '') : '', byLetter);
}
