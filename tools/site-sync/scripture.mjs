/**
 * site-sync: the words of a Scripture reference, from the app's own Bible, as a footnote prints them.
 *
 *   makeVerses(corpus).textOf('Luke 12:48')    "But he who did not know, ..."
 *                     .textOf('John 4:7-8')    "7. Beloved, ... 8. He who ..."      (verse numbers as "7. ", never raised figures)
 *                     .textOf('Exodus 12:6, 18-20')  "Exodus 12:6 — ... | Exodus 12:18-20 — 18. ... 19. ..."
 *                     .textOf('Psalm 113:7 (ASV)')   from the app's ASV
 * null: the app does not carry that translation, or has no such verse. The caller reuses a text a letter already
 * prints for the same reference, or stops.
 *
 *   correctedPassage('John 16:13-15 NKJV (corrected version): 13 However, when It, ...')
 *     -> { ref: 'John 16:13-15 (corrected version)', words: '13. However, when It, ...' }      a note that brings its own words
 */
const VERSIONS = /** @type {Record<string, string>} */ ({ KJV: 'BIBLE_KJV', ASV: 'BIBLE_ASV', HNV: 'BIBLE_HNV', WEB: 'BIBLE_WEB', YLT: 'BIBLE_YLT' });
const norm = (/** @type {any} */ s) => String(s).toLowerCase().replace(/[^a-z0-9]/g, '');
const ALIAS = /** @type {Record<string, string>} */ ({ psalm: 'psalms', song: 'songofsolomon', songofsongs: 'songofsolomon', revelations: 'revelation' });

/** A note that gives a passage in words of the author's own correcting; null for any other. @param {string} text @returns {{ ref: string, words: string } | null} */
export function correctedPassage(text) {
  const m = /^((?:[1-3] )?[A-Z][A-Za-z ]* \d+:[\d-]+)(?: NKJV)? (\(corrected version\)): (.+)$/s.exec(text);
  return m && { ref: m[1] + ' ' + m[2], words: m[3].replace(/(^| )(\d+) (?=["“‘]?[A-Z])/g, '$1$2. ') };
}

/** @param {Record<string, any>} g BOOKS, MATTHEW_PLAIN and any BIBLE_<CODE> */
export function makeVerses(g) {
  const list = (/** @type {any} */ b) => (Array.isArray(b) ? b : Object.values(b || {}));
  const nkjv = [...list(g.BOOKS), ...list(g.MATTHEW_PLAIN && !Array.isArray(g.MATTHEW_PLAIN) && g.MATTHEW_PLAIN.chapters ? [g.MATTHEW_PLAIN] : g.MATTHEW_PLAIN)];
  /** @param {any[]} books @param {string} name @param {number} chap @returns {Map<number, string> | null} */
  const chapter = (books, name, chap) => {
    const want = ALIAS[norm(name)] || norm(name);
    const book = books.find((b) => b && (norm(b.id || '') === want || norm(b.title || '') === want));
    const ch = book && (book.chapters || []).find((/** @type {any} */ c) => +c.num === chap || +c.n === chap);
    if (!ch) return null;
    const verses = Array.isArray(ch.verses) ? ch.verses : (ch.sections || []).flatMap((/** @type {any} */ s) => s.verses || []);
    return new Map(verses.map((/** @type {any} */ v) => [+v.n, String(v.text)]));
  };
  return {
    /** @param {string} ref @returns {string | null} */
    textOf(ref) {
      const v = / \(([A-Za-z0-9 ]+)\)$/.exec(ref), version = v ? v[1] : '';
      const books = !version || /^NKJV$/i.test(version) ? nkjv : list(g[VERSIONS[version.toUpperCase()]]);
      if (!books.length) return null;
      /** @type {Array<{ label: string, text: string }>} */ const parts = [];
      let name = '', chap = 0;
      for (const piece of (v ? ref.slice(0, v.index) : ref).split(/[,;]\s*/)) {
        const p = /^(?:((?:[1-3] )?[A-Za-z]+(?: [A-Za-z]+)*) )?(?:(\d+):)?(\d+)(?:-(\d+))?$/.exec(piece.trim());
        if (!p || (p[1] && !p[2]) || !(p[1] || name) || !(p[2] || chap)) return null;
        name = p[1] || name;
        chap = p[2] ? +p[2] : chap;
        const verses = chapter(books, name, chap), from = +p[3], to = p[4] ? +p[4] : from;
        if (!verses) return null;
        const texts = [];
        for (let n = from; n <= to; n++) { const t = verses.get(n); if (!t) return null; texts.push(from === to ? t : n + '. ' + t); }
        parts.push({ label: name + ' ' + chap + ':' + from + (to > from ? '-' + to : ''), text: texts.join(' ') });
      }
      return parts.length === 1 ? parts[0].text : parts.map((x) => x.label + ' — ' + x.text).join(' | ');
    },
  };
}
