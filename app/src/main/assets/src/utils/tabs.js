/* ===================================================================
   Tab metadata helpers — content key, scroll key, describe
   ===================================================================
   Bundled into bundle-b via _entry-b.js.
   Bundled helpers (P5e):
   - describeTab
   - tabContentKey
   - scrollKeyForTab
   =================================================================== */

import { ANSWERS_GROUP_SHORT, ANSWERS_OTHER_LABEL } from './answers-site.js';
import { answersRetiredPlace } from './answers-retired.js';
import { SONGS_SCREEN, decodeSongsRoute } from './songs-route.js';
import { scrollKeyForTabWith } from './scroll-key.js';
import { placeOfTab, placesUnder } from './reading-list.js';
import { placeName, placeOfNav } from './reading-order.js';
import { viewOf } from './tab-view.js';
import { chapterName } from './chapter-name.js';
import { planPageOf } from './plan-nav.js';
import { runName } from '../data/plan-catalog.js';
import { collectionOf, pageIn } from './collection-pages.js';
import { BIBLE_AUDIO_EDITIONS } from './audio-track.js';

/** Listen's own pages, by what stands at their top. @type {Record<string, string>} */
const LISTEN_PAGES = {
  'audio-library-volumes': 'The Volumes of Truth', 'audio-library-bible': 'The Bible', 'audio-library-studies': 'Studies',
  'audio-library-saved': 'Saved', 'audio-library-offline': 'Downloads',
};

/** Whose recordings a page of Listen holds ("Volume Two", "KJV", "Purity"), or ''. @param {string} key */
function recordingsOf(key) {
  const col = collectionOf(key), bible = Object.values(BIBLE_AUDIO_EDITIONS).find((e) => e.volKey === key);
  const study = key.startsWith('study:') ? _studies().find((st) => 'study:' + st.id === key || 'study:' + st.slug === key) : null;
  return col ? col.label : bible ? bible.short.split(' · ')[0] : study ? studyShortTitle(study.title) : '';
}

/**
 * The tab-state shape these helpers consume. Sourced from useTabs (P6k-A)
 * and the tabField setters; every field is optional (a fresh tab on home
 * has only `screen: 'home'`). Bare-name globals (MATTHEW, BOOKS, etc.)
 * are typed via the auto-generated globals.d.ts and read at runtime.
 *
 * @typedef {{
 *   id?: string,
 *   screen?: string,
 *   bookId?: string,
 *   chapterNum?: number | null,
 *   letterId?: string | null,
 *   listId?: string | null,
 *   studyId?: string | null,
 *   studyChapterId?: string | null,
 *   genreId?: string | null,
 *   gardenPage?: number | null,
 *   searchQuery?: string | null,
 *   searchScope?: unknown,
 *   audioColKey?: string | null,
 *   journalEntryId?: string | null,
 *   plansAt?: { stack?: any[], draft?: any, left?: any } | null,
 *   views?: Record<string, Record<string, any>>,
 *   navOrigin?: any
 * }} TabState
 */

/**
 * Resolve a TabState into the display title/subtitle pair used by the
 * Tabs Overview cards. Falls back gracefully — every branch ends with a
 * defined return, and the final default lands on Home.
 *
 * `resolved` is true when the title came from actual corpus data (book /
 * letter / study found) OR from a corpus-independent screen (search, settings,
 * home, …); it is false ONLY when a content lookup fell back to a generic label
 * because the relevant lazy corpus hasn't loaded yet. Callers use it to decide
 * whether to trust the live label or prefer a previously-stored one
 * (see useTabTitleMemo + the Tabs overview).
 *
 * @param {TabState} tab
 * @returns {{ title: string, subtitle: string, resolved: boolean }}
 */
export function describeTab(tab) {
  // Returns { title, subtitle } for the card. Falls back gracefully.
  const s = tab.screen || 'home';
  // Q8: BOOKS *and* MATTHEW / MATTHEW_PLAIN are ALL lazy-loaded (bundle-a-bible
  // / bundle-a-matthew). Describing a Matthew tab while its corpus hasn't loaded
  // — e.g. the Tabs overview opened from a Bible screen, where only the bible
  // corpus is present — must NOT throw a bare-identifier ReferenceError. It did:
  // MATTHEW/MATTHEW_PLAIN were unguarded, so describeTab() threw "MATTHEW is not
  // defined", which crashed the whole AppShellOverlays render into its
  // ErrorBoundary fallback={null} — the overview (and every other overlay)
  // silently vanished and never came back (the boundary has no reset). typeof-
  // guard all three; a null book falls back to a generic 'Reading' label.
  const resolveBook = (id) => {
    if (!id) return null;
    if (id === 'matthew') return (typeof MATTHEW !== 'undefined') ? MATTHEW : null;
    if (id === 'matthew-plain') return (typeof MATTHEW_PLAIN !== 'undefined') ? MATTHEW_PLAIN : null;
    return (typeof BOOKS !== 'undefined') ? BOOKS[id] : null;
  };
  const book = resolveBook(tab.bookId);

  // Scripture flow
  if (s === 'matthew-ch' || s === 'bible-ch') {
    const title = book ? chapterName(book.title, tab.chapterNum ?? '').trim() : 'Reading';
    const ot = book && OT_BOOK_IDS && OT_BOOK_IDS.has(book.id);
    const subtitle = book ?
    book.id === 'matthew' ? 'Matthew Study Bible' : ot ? 'Old Testament' : 'New Testament' :
    'Scripture';
    return { title, subtitle, resolved: !!book };
  }
  if (s === 'bible-idx' || s === 'matthew-idx') {
    const title = book ? book.title : 'Book';
    return { title, subtitle: book && book.id === 'matthew' ? 'Matthew Study Bible' : book && OT_BOOK_IDS && OT_BOOK_IDS.has(book.id) ? 'Old Testament' : 'New Testament', resolved: !!book };
  }
  // 'scripture-genre': a tab from before 12-22, left on one group's books; it opens the Bible's page.
  if (s === 'scriptures-home' || s === 'scripture-genre') return { title: 'The Bible', subtitle: 'Genesis to Revelation', resolved: true };

  // Answers Only God Can Give — its landing is also the collection's
  // indexScreen, so it is named here before the generic index rule.
  if (s === 'answers-home') return { title: 'Answers', subtitle: 'Answers Only God Can Give', resolved: true };
  // A shelf (its key rides letterId): a numbered group by our short name under the site's label.
  if (s === 'answers-group') {
    const _n = Number(tab.letterId);
    const _short = ANSWERS_GROUP_SHORT[_n];
    if (tab.letterId === 'other') return { title: ANSWERS_OTHER_LABEL, subtitle: 'Answers Only God Can Give', resolved: true };
    return _short ? { title: _short, subtitle: _n + '. Thus Says The Lord...', resolved: true }
      : { title: 'Answers', subtitle: 'Answers Only God Can Give', resolved: true };
  }
  if (s === 'answers-media') return { title: 'Charts and videos', subtitle: 'Answers Only God Can Give', resolved: true };
  if (s === 'answers-saved') return { title: 'Saved answers', subtitle: 'Answers Only God Can Give', resolved: true };
  // The retired subject and A–Z screens are named for where they reopen (answers-retired.js).
  if (s === 'answers-subject' || s === 'answers-az') return describeTab(answersRetiredPlace({ ...tab }));

  // Volumes & letter collections (via COLLECTIONS registry)
  const _ltrCol = COL_BY_LETTER_SC.get(s);
  if (_ltrCol) {
    const l = pageIn(_ltrCol, tab.letterId);
    // A topic's title is known before its file is here (answers-links.js): a tab opened behind this one is named at once.
    const title = l?.title || (s === 'answers-entry' && window.__answersTitles?.[tab.letterId || '']);
    return { title: title || (_ltrCol.kind === 'letter' ? 'Letter' : 'Entry'), subtitle: _ltrCol.label, resolved: !!title };
  }
  const _idxCol = COL_BY_INDEX_SC.get(s);
  if (_idxCol) return { title: _idxCol.label, subtitle: 'Contents', resolved: true };
  if (s === 'volumes-home') return { title: 'Volumes', subtitle: 'The Volumes of Truth', resolved: true };
  if (s === 'audio-library') return { title: 'Listen', subtitle: '', resolved: true };   // the Listen tab's root (listen.html au-listen)
  if (LISTEN_PAGES[s]) return { title: LISTEN_PAGES[s], subtitle: 'Listen', resolved: true };
  if (s === 'audio-library-collection') {
    const of = recordingsOf(String(tab.audioColKey || ''));
    return { title: of || 'Recordings', subtitle: 'Listen', resolved: !!of };
  }
  if (s === 'audio-library-songs') return { title: 'Songs of The Volumes of Truth', subtitle: 'Made by believers', resolved: true };
  if (s === 'reading-plans') return { title: 'Reading plans', subtitle: 'Your plans', resolved: true };
  // The page after a plan day's last reading ('plan-end:<run>:<day>'). Its plan's name stays out: the reader's own words, and
  // "Send feedback" says this one (mailbox.js).
  if (s === 'plan-end') return { title: 'Reading plan', subtitle: 'Day ' + (Number(String(tab.letterId).split(':').pop()) + 1 || 1).toLocaleString('en-US'), resolved: true };
  if (s === 'plan-garden') return { title: 'A Return to The Garden', subtitle: 'Page ' + String(tab.letterId).split(':').pop(), resolved: true };
  if (s === 'scripture-web') return { title: 'The Scripture Web', subtitle: '', resolved: true };

  // Studies
  if (s === 'studies-home') return { title: 'Studies', subtitle: 'Bible/Letter Studies · Matthew Study Bible', resolved: true };
  if (s === 'bible-study-index') {
    const _study = _studies().find(st => st.slug === tab.studyId);
    return { title: studyShortTitle(_study?.title) || 'Study', subtitle: 'Bible/Letter Study', resolved: !!_study };
  }
  if (s === 'bible-study-chapter') {
    const _study = _studies().find(st => st.slug === tab.studyId);
    const _ch = _study && _study.chapters && _study.chapters.find(c => c.id === tab.studyChapterId);
    return { title: _ch?.title || 'Study chapter', subtitle: studyShortTitle(_study?.title) || 'Bible/Letter Study', resolved: !!_ch };
  }

  // Meta
  if (s === 'garden-door') return { title: 'A Return to The Garden', subtitle: 'The Garden', resolved: true };
  if (s === 'garden-view') return { title: `The Garden · Page ${tab.gardenPage ?? 1}`, subtitle: 'A Return to The Garden', resolved: true };
  if (s === 'search') return { title: tab.searchQuery ? `“${tab.searchQuery}”` : 'Search', subtitle: tab.searchQuery ? 'Search' : '', resolved: true };
  if (s === 'history') return { title: 'History', subtitle: '', resolved: true };
  if (s === 'settings') return { title: 'Settings', subtitle: '', resolved: true };

  // Personal content (P1-8). These used to fall through to the Home default —
  // AND because that default is resolved:true, useTabTitleMemo trusted the
  // mislabel and burned "Home" into the tab's stored title, so the Tabs
  // overview called every journal/notes/library tab "Home" permanently.
  // Titles match the screens' own H1s (Journal, Notes, Links, Bookmarks,
  // Highlights & Underlines, Library, Progress: the shared personal-study
  // header's words since 2026-09-25, which dropped the "My"). All are
  // corpus-independent → resolved:true (an entry's own title is tabLabel's).
  if (s === 'journal-home') return { title: 'Journal', subtitle: 'Your entries', resolved: true };
  if (s === 'journal-viewer') return { title: 'Journal entry', subtitle: 'Journal', resolved: true };
  if (s === 'journal-editor') return { title: 'Journal entry', subtitle: 'Editing · Journal', resolved: true };
  if (s === 'notes-index') return { title: 'Notes', subtitle: '', resolved: true };
  if (s === 'links-index') return { title: 'Links', subtitle: '', resolved: true };
  if (s === 'bookmarks-index') return { title: 'Bookmarks', subtitle: '', resolved: true };
  if (s === 'highlights-index') return { title: 'Highlights', subtitle: '', resolved: true };
  if (s === 'library') return { title: 'Yours', subtitle: '', resolved: true };
  if (s === 'my-progress') return { title: 'Progress', subtitle: '', resolved: true };
  if (s === 'about') {   // three pages, and the welcome a newcomer from a link finds behind his letter
    const view = tab.id ? (tab.views || {}).about : viewOf('about'), page = view && view.page;
    const flag = typeof AboutSeenFlagStore === 'undefined' ? null : AboutSeenFlagStore;
    return { title: page === 'features' ? 'What you can do' : page === 'credits' ? 'Credits and privacy' : !page && !tab.navOrigin && flag && !flag.is() ? 'Welcome' : 'About', subtitle: 'VOTReader', resolved: true };
  }
  if (s === 'write') return { title: 'Send feedback', subtitle: 'About this app', resolved: true };

  // Default → Home
  return { title: 'Read', subtitle: 'The Letters and the Bible', resolved: true };
}

/**
 * What a few screens show that the fixed key fields do not hold: the search
 * words and scope, the collection or Songs page in audioColKey, the journal
 * entry, the page of Reading plans. Read only on the screen that shows it, so a value left over from
 * another screen never splits a real duplicate; '' when there is nothing, so
 * those tabs keep the key (and the stored thumbnail) they always had.
 *
 * @param {TabState} tab
 * @param {string} screen
 * @param {boolean} [shown] with what a reader has set or picked there and not saved
 * @returns {string}
 */
function screenContentPart(tab, screen, shown) {
  if (screen === 'search') {
    const q = typeof tab.searchQuery === 'string' ? tab.searchQuery.trim() : '';
    // searchScope is the scope chip's context ({ kind, bookId | volumeId, label }) or null.
    const sc = /** @type {{ kind?: string, bookId?: string, volumeId?: string } | null} */ (
      tab.searchScope && typeof tab.searchScope === 'object' ? tab.searchScope : null);
    const scope = sc ? `${sc.kind || ''}:${sc.bookId || sc.volumeId || ''}` : '';
    return q || scope ? `${scope}|${q}` : '';
  }
  if (screen === 'audio-library-collection') return tab.audioColKey || '';
  if (screen === SONGS_SCREEN) {
    // The page on screen is the top frame; the frames under it are Back's path,
    // which no other screen's key holds either. The bare hub adds nothing.
    const frames = decodeSongsRoute(tab.audioColKey);
    const top = frames[frames.length - 1];
    return top.k === 'hub' && !top.q && !top.st ? '' : JSON.stringify(top);
  }
  if (screen === 'journal-viewer' || screen === 'journal-editor') return tab.journalEntryId || '';
  if (screen === 'reading-plans') {   // one screen with pages of its own (plan-nav.js): two plans are two pages, the list adds nothing
    const { stack: at, draft } = tab.plansAt || {}, top = planPageOf((Array.isArray(at) && at[at.length - 1]) || { v: 'home' });
    return top.v === 'list' ? '' : JSON.stringify(top) + (shown && draft && !['plan', 'days'].includes(top.v) ? JSON.stringify([draft.set, draft.picks]) : '');
  }
  return '';
}

// The fixed fields a screen shows; a letter's screen shows its letterId, every other one none of them.
const CHAPTER = ['bookId', 'chapterNum'];
/** @type {Record<string, string[]>} */
const SHOWS = {
  'bible-ch': CHAPTER, 'matthew-ch': CHAPTER, 'bible-idx': ['bookId'], 'matthew-idx': ['bookId'], 'scripture-genre': ['genreId'], 'scriptures-home': ['genreId'],
  'bible-study-index': ['studyId'], 'bible-study-chapter': ['studyId', 'studyChapterId'], 'answers-group': ['letterId'], 'answers-subject': ['letterId'], 'garden-view': ['gardenPage'],
};

/**
 * Build the dedup key for a tab — used by `deduplicateTabs` to fold tabs
 * whose visible content matches into a single entry, by the tab switcher's
 * duplicate count, and as the page a tab's picture shows (tab-pictures.js).
 * Pipe-separated field concatenation; unset numerics serialize as empty
 * (`?? ''`), so chapter=0 ('0') and an unset chapter ('') stay distinct
 * (chapters are 1-indexed anyway). A screen whose content lives elsewhere appends it as a last
 * segment (screenContentPart), newlines folded to spaces. A field the screen does not show was left by the page
 * before it (Home keeps the letter it was reached from) and stays out: two tabs on Home are the same page. Every tab
 * has a Garden page from its start, the first; elsewhere the key goes on saying that one, so stored pictures match.
 *
 * @param {TabState} tab
 * @param {boolean} [shown] with what the screen was showing there (tab-view.js: the open notebook, a list's words, the Testament), less
 *   what is empty: a duplicate shows the same. A picture goes by the page alone; it is taken anew each time its tab is left.
 * @returns {string}
 */
export function tabContentKey(tab, shown = false) {
  const screen = tab.screen || 'home';
  const shows = SHOWS[screen] || (typeof COL_BY_LETTER_SC !== 'undefined' && COL_BY_LETTER_SC.has(screen) ? ['letterId'] : []);
  const of = (/** @type {string} */ f) => (shows.includes(f) ? /** @type {any} */ (tab)[f] ?? '' : f === 'gardenPage' && tab.gardenPage ? 1 : '');
  const base = [screen, ...['bookId', 'chapterNum', 'letterId', 'studyId', 'studyChapterId', 'genreId', 'gardenPage'].map(of)].join('|');
  const view = shown ? Object.entries((tab.views || {})[screen] || {}).filter(([, v]) => v && v.length !== 0) : [];
  const part = screenContentPart(tab, screen, shown).replace(/[\r\n]+/g, ' ') + (tab.listId ? tab.listId : '') + (view.length ? JSON.stringify(view) : '');
  return part ? `${base}|${part}` : base;
}

/** The scroll-position key for a tab: useScrollMemory's own (utils/scroll-key.js), so a card reads the place where
 *  it was saved, journal entries and Songs frames included (lw-check-fix-11). */
export function scrollKeyForTab(/** @type {TabState} */ tab) { const under = placesUnder(tab); return (under ? under + '/' : '') + scrollKeyForTabWith(tab, COL_BY_LETTER_SC); }


/**
 * The name a Back button speaks for a captured nav origin (n177): "Back to Psalm 23" rather
 * than a bare "Back". No origin means Back goes Home (goNavOrigin's fallback). A page whose text is not here yet, the
 * app just opened again on Settings, has its name from the reading index: a study's text never comes there.
 * @param {TabState | null | undefined} origin
 * @returns {string}
 */
export function navOriginLabel(origin) {
  if (!origin || !origin.screen) return 'Read';
  try { const d = describeTab(origin); return (!d.resolved && placeName(placeOfNav(/** @type {any} */ (origin))).title) || d.title || 'Read'; } catch (_e) { return 'Read'; }
}

/** The plan whose page a tab stands on, or null. @param {any} tab */
function planOf(tab) {
  const at = tab.screen === 'reading-plans' && tab.plansAt && tab.plansAt.stack, top = Array.isArray(at) && at[at.length - 1];
  const S = /** @type {any} */ (globalThis).ReadingPlanStore;
  return (top && top.id && S && S.get(top.id)) || null;
}

/** What the entry open in a tab is called in the Journal. Here alone, never in describeTab: that one names the place a
 *  message to us was written from (mailbox.js). @param {any} tab */
function _entryTitle(tab) {
  const g = /** @type {any} */ (globalThis);
  if (!/^journal-(viewer|editor)$/.test(tab.screen) || !tab.journalEntryId || !g.JournalStore || !g.JournalHelpers) return '';
  const entry = g.JournalStore.get(tab.journalEntryId);
  return (entry && g.JournalHelpers.entryDisplayTitle(entry)) || '';
}

/**
 * A tab's name and collection, as the switcher and its notices say them. The reader's own name for it comes first; then
 * the page's, or, while its text file has not loaded this session, the one remembered from the last visit
 * (useTabTitleMemo), or for a tab opened aside the reading order's, so a tab never falls back to "Reading".
 * A page of one reading plan is that plan's; only here, since its name can be the reader's own words (describeTab, 'plan-end').
 * @param {any} tab
 * @returns {{ title: string, subtitle: string }}
 */
export function tabLabel(tab) {
  const d = describeTab(tab), run = planOf(tab), entry = _entryTitle(tab);
  if (run) return { title: String(tab.customTitle || runName(run)), subtitle: 'Reading plan' };
  return {
    title: String(tab.customTitle || entry || (d.resolved ? d.title : (tab.title || placeName(placeOfTab(tab)).title || d.title)) || 'Read'),
    subtitle: String((d.resolved ? d.subtitle : (tab.subtitle || d.subtitle)) || ''),
  };
}
