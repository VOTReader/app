/* tabs — pure tab-metadata helpers (TEST1).
   ─────────────────────────────────────────────────────────────────────
   These were load-bearing but 0% covered: tabContentKey drives tab dedup
   (deduplicateTabs) and scrollKeyForTab drives per-tab scroll-memory
   save/restore — a silent break mis-restores scroll or cross-contaminates
   tab content. The bare-name globals the helpers read (COL_BY_LETTER_SC,
   colLetterArr, …) are stubbed on globalThis. */

import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { describeTab, tabContentKey, tabLabel, scrollKeyForTab, navOriginLabel } from './tabs.js';
import { encodeSongsRoute } from './songs-route.js';

beforeEach(() => {
  /** @type {any} */ (globalThis).COL_BY_LETTER_SC = new Map([
    ['vot-letter', { kind: 'letter', label: 'Volume Two' }],
    ['blessed-entry', { kind: 'blessed', label: 'The Blessed' }],
    ['holyday-entry', { kind: 'holy-days', label: 'Holy Days' }],
  ]);
  /** @type {any} */ (globalThis).COL_BY_INDEX_SC = new Map();
});
afterEach(() => {
  delete (/** @type {any} */ (globalThis)).COL_BY_LETTER_SC;
  delete (/** @type {any} */ (globalThis)).COL_BY_INDEX_SC;
  delete (/** @type {any} */ (globalThis)).colLetterArr;
  delete (/** @type {any} */ (globalThis)).colPreface;
});

describe('tabContentKey', () => {
  it('same content collides; a different chapter does not (drives dedup)', () => {
    const a = tabContentKey({ screen: 'bible-ch', bookId: 'john', chapterNum: 1 });
    const b = tabContentKey({ screen: 'bible-ch', bookId: 'john', chapterNum: 1 });
    const c = tabContentKey({ screen: 'bible-ch', bookId: 'john', chapterNum: 2 });
    expect(a).toBe(b);
    expect(a).not.toBe(c);
  });

  // sweep v38: the key left out what a few screens keep outside the fixed fields
  // (the search words, the Songs/collection place, the journal entry), so the
  // Dedupe button folded a "mercy" search tab into a "grace" one and the overview
  // counted them as duplicates. Only the screen that shows a field keys on it.
  describe('screens whose content lives outside the fixed fields (sweep v38)', () => {
    it('search tabs for different words or a different scope stay apart', () => {
      const grace = tabContentKey({ screen: 'search', searchQuery: 'grace' });
      expect(grace).not.toBe(tabContentKey({ screen: 'search', searchQuery: 'mercy' }));
      expect(grace).not.toBe(tabContentKey({ screen: 'search' }));
      const inMatthew = { kind: 'book', bookId: 'matthew', label: 'Matthew' };
      expect(tabContentKey({ screen: 'search', searchQuery: 'grace', searchScope: inMatthew })).not.toBe(grace);
    });
    it('a field left over from another screen does not split a real duplicate', () => {
      const plain = tabContentKey({ screen: 'bible-ch', bookId: 'john', chapterNum: 1 });
      expect(tabContentKey({ screen: 'bible-ch', bookId: 'john', chapterNum: 1, searchQuery: 'grace', audioColKey: 'v2', journalEntryId: 'j1' })).toBe(plain);
      expect(plain).toBe('bible-ch|john|1|||||');
    });
    it('collection tabs on different collections stay apart', () => {
      expect(tabContentKey({ screen: 'audio-library-collection', audioColKey: 'v2' }))
        .not.toBe(tabContentKey({ screen: 'audio-library-collection', audioColKey: 'study:matthew' }));
    });
    it('journal tabs on different entries stay apart', () => {
      expect(tabContentKey({ screen: 'journal-viewer', journalEntryId: 'j1' }))
        .not.toBe(tabContentKey({ screen: 'journal-viewer', journalEntryId: 'j2' }));
    });
    it('Reading plans: two plans stay apart, and its first page keys as before', () => {
      const at = (/** @type {any[]} */ ...stack) => tabContentKey({ screen: 'reading-plans', plansAt: { stack: [{ v: 'home' }, ...stack] } });
      expect(at({ v: 'plan', id: 'r1' })).not.toBe(at({ v: 'plan', id: 'r2' }));
      expect(at({ v: 'plan', id: 'r1' })).toBe(at({ v: 'list' }, { v: 'plan', id: 'r1' }));
      expect(at()).toBe('reading-plans|||||||');
    });
    it('never holds a newline (use-thumbnails joins the live keys with one)', () => {
      expect(tabContentKey({ screen: 'search', searchQuery: 'grace\nmercy' })).not.toMatch(/[\r\n]/);
    });
  });
});

describe('scrollKeyForTab', () => {
  it('bible/matthew chapters key by book + chapter', () => {
    expect(scrollKeyForTab({ screen: 'bible-ch', bookId: 'genesis', chapterNum: 3 })).toBe('genesis-3');
    expect(scrollKeyForTab({ screen: 'matthew-ch', bookId: 'matthew', chapterNum: 5 })).toBe('matthew-5');
  });
  it('study chapters key by study + study chapter', () => {
    expect(scrollKeyForTab({ screen: 'bible-study-chapter', studyId: 'purity', studyChapterId: 'ch1' })).toBe('study-purity-ch1');
  });
  it('letter screens use the collection-kind prefix + letterId', () => {
    expect(scrollKeyForTab({ screen: 'vot-letter', letterId: 'the-wide-path' })).toBe('letter-the-wide-path');
    expect(scrollKeyForTab({ screen: 'holyday-entry', letterId: 'passover' })).toBe('holyday-passover');
    expect(scrollKeyForTab({ screen: 'blessed-entry', letterId: 'intro' })).toBe('blessed-intro');
  });
  it('index screens key per book / study / genre, as useScrollMemory saves them (sweep v119)', () => {
    expect(scrollKeyForTab({ screen: 'bible-idx', bookId: 'psalms' })).toBe('bible-idx-psalms');
    expect(scrollKeyForTab({ screen: 'bible-study-index', studyId: 'purity' })).toBe('bible-study-index-purity');
    expect(scrollKeyForTab({ screen: 'scripture-genre', genreId: 'law' })).toBe('scripture-genre-law');
  });
  it('a list of recordings keys by whose they are: Volume Two opened where Volume One was left', () => {
    expect(scrollKeyForTab({ screen: 'audio-library-collection', audioColKey: 'one' })).toBe('audio-library-collection|one');
    expect(scrollKeyForTab({ screen: 'audio-library-collection', audioColKey: 'study:purity' })).toBe('audio-library-collection|study:purity');
    expect(scrollKeyForTab({ screen: 'audio-library-volumes', audioColKey: 'one' })).toBe('audio-library-volumes');
  });
  it('unknown screens fall back to the screen name (or home)', () => {
    expect(scrollKeyForTab({ screen: 'settings' })).toBe('settings');
    expect(scrollKeyForTab({})).toBe('home');
  });
});

describe('describeTab', () => {
  it('search shows the query in quotes, or a generic label when empty', () => {
    expect(describeTab({ screen: 'search', searchQuery: 'grace' })).toEqual({ title: '“grace”', subtitle: 'Search', resolved: true });
    expect(describeTab({ screen: 'search' })).toEqual({ title: 'Search', subtitle: '', resolved: true });
  });
  it('a letter screen resolves the letter title via the collection registry', () => {
    /** @type {any} */ (globalThis).colLetterArr = () => [{ id: 'the-wide-path', title: 'The Wide Path' }];
    expect(describeTab({ screen: 'vot-letter', letterId: 'the-wide-path' })).toEqual({ title: 'The Wide Path', subtitle: 'Volume Two', resolved: true });
  });
  it('marks a letter tab UNRESOLVED when the VOT corpus has not loaded (so the overview keeps the remembered title)', () => {
    // Corpus absent → colLetterArr returns [] → the letter isn't found → the
    // label falls back to a generic "Entry"/"Letter" AND resolved is false, the
    // signal the overview uses to prefer the tab's stored title instead.
    /** @type {any} */ (globalThis).colLetterArr = () => [];
    const d = describeTab({ screen: 'vot-letter', letterId: 'the-wide-path' });
    expect(d.resolved).toBe(false);
    expect(d.title).toBe('Letter'); // generic fallback (mock kind is 'letter')
  });
  it('does NOT throw for a Matthew tab before the lazy corpus loads (regression: ReferenceError MATTHEW)', () => {
    // MATTHEW / MATTHEW_PLAIN live in the lazy bundle-a-matthew. Describing a
    // Matthew tab from a Bible screen (its corpus not yet loaded) must fall
    // back gracefully, NOT throw a bare-identifier ReferenceError — the throw
    // crashed AppShellOverlays' ErrorBoundary to null, which hid the whole Tabs
    // overview AND stranded tabsOverviewOpen=true (silently killing scroll-
    // memory recording, since it skips while the overview is "open").
    delete (/** @type {any} */ (globalThis)).MATTHEW;
    delete (/** @type {any} */ (globalThis)).MATTHEW_PLAIN;
    expect(() => describeTab({ screen: 'matthew-ch', bookId: 'matthew', chapterNum: 5 })).not.toThrow();
    expect(describeTab({ screen: 'matthew-ch', bookId: 'matthew', chapterNum: 5 })).toEqual({ title: 'Reading', subtitle: 'Scripture', resolved: false });
    expect(() => describeTab({ screen: 'bible-ch', bookId: 'matthew-plain', chapterNum: 1 })).not.toThrow();
  });

  it('an entry open in a tab goes by its own title in the switcher, and by none in what a message to us says', () => {
    const g = /** @type {any} */ (globalThis);
    const tab = { screen: 'journal-viewer', journalEntryId: 'j1' };
    g.JournalStore = { get: (/** @type {string} */ id) => (id === 'j1' ? { id, title: 'By the lake' } : null) };
    g.JournalHelpers = { entryDisplayTitle: (/** @type {any} */ e) => e.title };
    try {
      expect(tabLabel(tab)).toEqual({ title: 'By the lake', subtitle: 'Journal' });
      expect(tabLabel({ ...tab, screen: 'journal-editor' })).toEqual({ title: 'By the lake', subtitle: 'Editing · Journal' });
      expect(tabLabel({ ...tab, customTitle: 'Mine' }).title).toBe('Mine');
      expect(tabLabel({ ...tab, journalEntryId: 'gone' }).title).toBe('Journal entry');
      expect(describeTab(tab).title).toBe('Journal entry');
    } finally { delete g.JournalStore; delete g.JournalHelpers; }
  });

  // P1-8: every personal-content screen used to fall THROUGH to the Home
  // default — and because that default is resolved:true, useTabTitleMemo
  // trusted it and burned "Home" into the tab's stored title, so the Tabs
  // overview labeled every journal/notes/library tab "Home" forever.
  describe('personal-content screens (P1-8: no more mislabeled "Home")', () => {
    it('enumerates EVERY corpus-independent route — none but home itself may label "Home"', () => {
      // Every screen that needs no corpus lookup must describe itself with
      // resolved:true and a non-Home title; the Home default is reserved for
      // actual home tabs and unknown screens only. If a new route is added
      // without a describeTab case, this enumeration forces the oversight.
      const corpusIndependent = [
        'scriptures-home', 'volumes-home', 'audio-library', 'studies-home', 'garden-view',
        'search', 'history', 'settings', 'about', 'library', 'my-progress',
        'journal-home', 'journal-viewer', 'journal-editor', 'notes-index',
        'links-index', 'bookmarks-index', 'highlights-index', 'home', 'reading-plans', 'plan-end',
        'answers-home', 'answers-az', 'answers-subject', 'answers-group', 'answers-media', 'answers-saved',
      ];
      for (const screen of corpusIndependent) {
        const d = describeTab({ screen });
        expect(d.resolved).toBe(true);
        if (screen !== 'home') expect(d.title).not.toBe('Read');
      }
    });
  });
});

describe('tabContentKey / scrollKeyForTab fallbacks (tests-7 item 8)', () => {
  it('a scope without words still keys the search tab; volume and kind-only scopes spell out', () => {
    const plain = tabContentKey({ screen: 'search' });
    const byVolume = tabContentKey({ screen: 'search', searchScope: { volumeId: 'v2' } });
    expect(byVolume).not.toBe(plain);
    expect(byVolume.endsWith('|:v2|')).toBe(true);
    const byKind = tabContentKey({ screen: 'search', searchScope: { kind: 'book' } });
    expect(byKind.endsWith('|book:|')).toBe(true);
    // A scope that is not an object, and words that are not a string, add nothing.
    expect(tabContentKey({ screen: 'search', searchScope: 'book' })).toBe(plain);
    expect(tabContentKey(/** @type {any} */ ({ screen: 'search', searchQuery: 42 }))).toBe(plain);
  });

  it('journal-editor keys on its entry like the viewer; a collection without a key keeps the plain key', () => {
    expect(tabContentKey({ screen: 'journal-editor', journalEntryId: 'j9' }))
      .not.toBe(tabContentKey({ screen: 'journal-editor', journalEntryId: 'j8' }));
    expect(tabContentKey({ screen: 'journal-editor' })).toBe('journal-editor|||||||');
    expect(tabContentKey({ screen: 'audio-library-collection' })).toBe('audio-library-collection|||||||');
  });

  // lw-check-fix-11 (review 12-06 LOW 4): the card reads the place under the key useScrollMemory saved it under. A
  // journal entry keys per entry and a Songs frame per frame there; the card read the bare screen name and showed 0 %.
  it('journal and Songs tabs key their place as useScrollMemory saves it (per entry, per Songs frame)', () => {
    expect(scrollKeyForTab({ screen: 'journal-viewer', journalEntryId: 'j1' })).toBe('journal-viewer-j1');
    expect(scrollKeyForTab({ screen: 'journal-editor', journalEntryId: 'j2' })).toBe('journal-editor-j2');
    expect(scrollKeyForTab({ screen: 'audio-library-songs', audioColKey: encodeSongsRoute([]) })).toBe('audio-library-songs|hub');
    const song = encodeSongsRoute([{ k: 'hub' }, { k: 'song', v: 'abc' }]);
    expect(scrollKeyForTab({ screen: 'audio-library-songs', audioColKey: song })).toBe('audio-library-songs|hub>song:abc');
    expect(scrollKeyForTab({ screen: 'scripture-genre', genreId: 'law' })).toBe('scripture-genre-law');
    expect(scrollKeyForTab({})).toBe('home');
  });

  it('scroll keys fall back to empty ids, and an Answers shelf keys on its group', () => {
    expect(scrollKeyForTab({ screen: 'bible-study-chapter' })).toBe('study--');
    expect(scrollKeyForTab({ screen: 'bible-idx' })).toBe('bible-idx-');
    expect(scrollKeyForTab({ screen: 'bible-study-index' })).toBe('bible-study-index-');
    expect(scrollKeyForTab({ screen: 'scripture-genre' })).toBe('scripture-genre-');
    expect(scrollKeyForTab({ screen: 'answers-group', letterId: '5' })).toBe('answers-group-5');
    expect(scrollKeyForTab({ screen: 'answers-group' })).toBe('answers-group-');
  });

  it('navOriginLabel is Read for an empty screen, a nameless title, and a describe that throws', () => {
    const g = /** @type {any} */ (globalThis);
    expect(navOriginLabel({ screen: '' })).toBe('Read');
    g.COL_BY_INDEX_SC = new Map([['x-index', { kind: 'letter', label: '' }]]);
    expect(navOriginLabel({ screen: 'x-index' })).toBe('Read');
    // A registry that fails: describing a letter tab throws, and Back must
    // still speak a name.
    g.colLetterArr = () => { throw new Error('no letters'); };
    expect(navOriginLabel({ screen: 'vot-letter', letterId: 'x' })).toBe('Read');
  });

  it('navOriginLabel names the page he came from before its text has loaded', () => {
    const g = /** @type {any} */ (globalThis), was = g._studies, short = g.studyShortTitle;
    g._studies = () => [];
    g.studyShortTitle = (/** @type {any} */ t) => t || '';
    try {
      expect(navOriginLabel({ screen: 'bible-study-chapter', studyId: 'purity', studyChapterId: 'purity-ch1' })).toBe('Purity is Important to God');
      expect(navOriginLabel({ screen: 'bible-ch', bookId: 'john', chapterNum: 3 })).toBe('John 3');
      expect(navOriginLabel({ screen: 'matthew-ch', bookId: 'matthew', chapterNum: 5 })).toBe('Matthew 5');
      expect(navOriginLabel({ screen: 'bible-study-chapter', studyId: 'purity', studyChapterId: 'gone' })).toBe('Study chapter');
    } finally { g._studies = was; g.studyShortTitle = short; }
  });
});

