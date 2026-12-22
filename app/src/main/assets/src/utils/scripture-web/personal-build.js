/* ═══════════════════════════════════════════════════════════════════════
   scripture-web/personal-build — Cluster F (bundle-d)

   My Web's inputs, read from the live app: the reader's links (LinkStore),
   the Volumes in READING_CHAIN order (COLLECTIONS, colPreface then
   colLetterArr: a preface opens its segment, w3) and the
   Bible studies (BIBLE_STUDIES), turned into the dual-rail web by the pure
   builders in personal-graph.js. Moved out of ScriptureWebScreen unchanged
   (F0, 2026-10-18). The globals are free (the bundle-d pattern), resolved at
   call time, and a store that is not there yet gives a null web.
   ═══════════════════════════════════════════════════════════════════════ */

import { buildVotRail, buildPersonalGraph, buildCuratedUnderlay } from './personal-graph.js';

/**
 * Short names for the VOT rail. Full collection titles ("Words To Live By:
 * Part One") do not fit above a rail segment sized by letter count.
 */
const SHORT_VOL = {
  one: 'Vol I', two: 'Vol II', three: 'Vol III', four: 'Vol IV', five: 'Vol V',
  six: 'Vol VI', seven: 'Vol VII', rebuke: 'Rebuke', wtlb1: 'Words to Live By I',
  wtlb2: 'Words to Live By II', blessed: 'Blessed', flock: 'Flock', timothy: 'Timothy',
  holydays: 'Holy Days', hm: 'Manna',
};

/** Short rail names for the Bible studies (full titles are sentence-long). */
const SHORT_STUDY = {
  'more-than-a-man': 'More Than a Man', 'odds-chart': 'Odds Chart', 'lamb-of-god': 'Lamb of God',
  'state-of-the-dead': 'State of the Dead', 'grace-and-the-law': 'Grace and the Law',
  'trinity-exposed': 'Trinity Exposed', 'purity': 'Purity',
};

/**
 * The shorter forms, for a rail with no room for the short names (a phone gives
 * each of the 21 collections about 40 px). They stay words a new reader can read
 * (12-22: the phone's rail said V1, W2, LT, HD, MTAM, SOTD): a numbered family
 * steps down together to its numerals, its first name keeping the word ("VOL I,
 * II, III", "WORDS I, II"), and the studies to one name over them all. A
 * collection on its own has only its nav badge below its name (_NAV_ICONS: LR,
 * TB, HD, and W1, W2 for the Words), and the rail takes that last (rail-renderer.js placeRailNames).
 */
const LESS = {
  one: ['I'], two: ['II'], three: ['III'], four: ['IV'], five: ['V'], six: ['VI'], seven: ['VII'],
  wtlb1: ['Words I', 'I'], wtlb2: ['Words II', 'II'],
};
const STUDIES_NAME = 'Bible Studies';
const FAMILY = {
  one: 'vol', two: 'vol', three: 'vol', four: 'vol', five: 'vol', six: 'vol', seven: 'vol',
  wtlb1: 'wtlb', wtlb2: 'wtlb',
};

/** Build the dual-rail personal web from live stores + the loaded corpora. */
export function buildPersonal(graph) {
  if (typeof LinkStore === 'undefined') return null;
  const chapterStart = new Map();
  for (let i = 0; i < graph.chapters.length; i++) {
    const c = graph.chapters[i];
    chapterStart.set(graph.books[c[0]].id + ':' + c[1], { start: c[2], verses: c[3] });
  }
  const verseIdOf = (bookId, chapter, verse) => {
    const ch = chapterStart.get(bookId + ':' + chapter);
    if (!ch) return -1;
    return ch.start + (Math.min(Math.max(verse, 1), ch.verses) - 1);
  };
  const collections = [];
  if (typeof COLLECTIONS !== 'undefined' && typeof READING_CHAIN !== 'undefined') {
    for (const volKey of READING_CHAIN) {
      const col = COLLECTIONS.find((c) => c.volKey === volKey);
      if (!col) continue;
      const arr = (typeof colLetterArr === 'function') ? colLetterArr(col) : [];
      // The preface is a page the reader can link to (nav-index lists it as
      // letter 0) and the Volumes cite scripture from: it opens its
      // collection's segment, where the reading chain puts it.
      const pref = (typeof colPreface === 'function') ? colPreface(col) : null;
      const items = pref && pref.id ? [{ id: pref.id, title: pref.title || pref.id }].concat(arr) : arr;
      const badge = (FAMILY[volKey] !== 'vol' && typeof _NAV_ICONS !== 'undefined' && _NAV_ICONS && _NAV_ICONS[volKey]) || undefined;
      collections.push({ volKey, label: col.label, short: SHORT_VOL[volKey] || col.label, less: LESS[volKey], badge, group: FAMILY[volKey] || volKey, items });
    }
  }
  // The Bible studies are corpora too — their 781 curated threads need rail
  // segments to land on, keyed 'study-<id>' with chapters as the nodes.
  // (Hidden Manna stays OFF the rail on purpose: not publicly indexed.)
  if (typeof BIBLE_STUDIES !== 'undefined' && Array.isArray(BIBLE_STUDIES)) {
    for (const st of BIBLE_STUDIES) {
      if (!st || !st.chapters) continue;
      const key = st.slug || st.id;
      collections.push({
        volKey: 'study-' + key, label: st.title,
        short: SHORT_STUDY[st.id] || SHORT_STUDY[key] || 'Study',
        group: 'studies', join: STUDIES_NAME,
        items: st.chapters.map((c) => ({ id: c.id, title: c.title || st.title })),
      });
    }
  }
  const votRail = buildVotRail(collections);
  const ctx = { verseIdOf, votRail };
  return {
    votRail,
    graph: buildPersonalGraph(LinkStore.all(), ctx),
    // The corpus's OWN curated Bible->Volumes edges, drawn dim beneath the
    // reader's links: on day one the personal web is nearly empty, and this
    // shows what the app already knows so the screen is never a blank page.
    underlay: buildCuratedUnderlay(graph.votEdges, ctx),
  };
}
