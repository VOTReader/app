/* tabs — pure tab-metadata helpers (TEST1).
   ─────────────────────────────────────────────────────────────────────
   These were load-bearing but 0% covered: tabContentKey drives tab dedup
   (deduplicateTabs) and scrollKeyForTab drives per-tab scroll-memory
   save/restore — a silent break mis-restores scroll or cross-contaminates
   tab content. The bare-name globals the helpers read (COL_BY_LETTER_SC,
   colLetterArr, …) are stubbed on globalThis. */

import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { describeTab, tabContentKey, tabLabel, scrollKeyForTab, navOriginLabel } from './tabs.js';
import { encodeSongsRoute } from './songs-route.js';
import { setReadingHost } from './reading-list.js';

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
  it('serializes the visible-content fields pipe-separated', () => {
    expect(tabContentKey({ screen: 'bible-ch', bookId: 'genesis', chapterNum: 3 })).toBe('bible-ch|genesis|3|||||');
  });
  it('defaults screen to home and unset fields to empty', () => {
    expect(tabContentKey({})).toBe('home|||||||');
  });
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
    it('the same search still folds, surrounding spaces and all', () => {
      expect(tabContentKey({ screen: 'search', searchQuery: '  grace ' })).toBe(tabContentKey({ screen: 'search', searchQuery: 'grace' }));
    });
    it('an empty search keeps the key it always had (its thumbnail stays put)', () => {
      expect(tabContentKey({ screen: 'search', searchQuery: '' })).toBe('search|||||||');
      expect(tabContentKey({ screen: 'search', searchQuery: '   ' })).toBe('search|||||||');
    });
    it('a field left over from another screen does not split a real duplicate', () => {
      const plain = tabContentKey({ screen: 'bible-ch', bookId: 'john', chapterNum: 1 });
      expect(tabContentKey({ screen: 'bible-ch', bookId: 'john', chapterNum: 1, searchQuery: 'grace', audioColKey: 'v2', journalEntryId: 'j1' })).toBe(plain);
      expect(plain).toBe('bible-ch|john|1|||||');
    });
    it('nor does the page the tab was on before: Home from a letter, a study or the Garden is Home', () => {
      const home = tabContentKey({ screen: 'home', gardenPage: 1 });
      expect(home).toBe('home|||||||1');               // as its picture was kept until now
      expect(tabContentKey({ screen: 'home', letterId: 'chosen-by-god', studyId: 'purity', studyChapterId: 'ch1', genreId: 'law', bookId: 'john', chapterNum: 3, gardenPage: 9 })).toBe(home);
      const letter = tabContentKey({ screen: 'vot-letter', letterId: 'the-wide-path' });
      expect(tabContentKey({ screen: 'vot-letter', letterId: 'the-wide-path', bookId: 'john', chapterNum: 3 })).toBe(letter);
      expect(letter).not.toBe(tabContentKey({ screen: 'vot-letter', letterId: 'chosen-by-god' }));
    });
    it('and each page keyed by a field of its own stays apart by it', () => {
      for (const [screen, field, a, b] of /** @type {[string, string, any, any][]} */ ([
        ['bible-idx', 'bookId', 'john', 'mark'], ['matthew-ch', 'chapterNum', 5, 6], ['bible-study-index', 'studyId', 'purity', 'matthew-5'],
        ['bible-study-chapter', 'studyChapterId', 'b1', 'b2'], ['answers-group', 'letterId', '1', '2'], ['garden-view', 'gardenPage', 8, 9],
      ])) expect(tabContentKey({ screen, [field]: a }), screen).not.toBe(tabContentKey({ screen, [field]: b }));
    });
    it('collection tabs on different collections stay apart', () => {
      expect(tabContentKey({ screen: 'audio-library-collection', audioColKey: 'v2' }))
        .not.toBe(tabContentKey({ screen: 'audio-library-collection', audioColKey: 'study:matthew' }));
    });
    it('Songs tabs on different pages stay apart; the same page folds whatever the path to it', () => {
      const hub = { k: 'hub' };
      const songA = tabContentKey({ screen: 'audio-library-songs', audioColKey: encodeSongsRoute([hub, { k: 'song', v: 'fam-a' }]) });
      const songB = tabContentKey({ screen: 'audio-library-songs', audioColKey: encodeSongsRoute([hub, { k: 'song', v: 'fam-b' }]) });
      const songAViaList = tabContentKey({ screen: 'audio-library-songs', audioColKey: encodeSongsRoute([hub, { k: 'list', v: 'col:v2' }, { k: 'song', v: 'fam-a' }]) });
      expect(songA).not.toBe(songB);
      expect(songA).toBe(songAViaList);
      const found = tabContentKey({ screen: 'audio-library-songs', audioColKey: encodeSongsRoute([{ k: 'hub', q: 'sabbath' }]) });
      expect(found).not.toBe(tabContentKey({ screen: 'audio-library-songs', audioColKey: encodeSongsRoute([hub]) }));
    });
    it('the bare Songs hub keys as before, however its route is spelled', () => {
      expect(tabContentKey({ screen: 'audio-library-songs', audioColKey: encodeSongsRoute([{ k: 'hub' }]) })).toBe('audio-library-songs|||||||');
      expect(tabContentKey({ screen: 'audio-library-songs', audioColKey: null })).toBe('audio-library-songs|||||||');
    });
    it('journal tabs on different entries stay apart', () => {
      expect(tabContentKey({ screen: 'journal-viewer', journalEntryId: 'j1' }))
        .not.toBe(tabContentKey({ screen: 'journal-viewer', journalEntryId: 'j2' }));
    });
    it('the Bible\'s first page in a tab from before 12-22, opened at one Testament, is another page than the other\'s', () => {
      const at = (/** @type {any} */ genreId) => tabContentKey({ screen: 'scriptures-home', genreId });
      expect(at('gospels')).not.toBe(at('law'));
      expect(at(null)).toBe('scriptures-home|||||||');
    });
    it('Reading plans: two plans stay apart, and its first page keys as before', () => {
      const at = (/** @type {any[]} */ ...stack) => tabContentKey({ screen: 'reading-plans', plansAt: { stack: [{ v: 'home' }, ...stack] } });
      expect(at({ v: 'plan', id: 'r1' })).not.toBe(at({ v: 'plan', id: 'r2' }));
      expect(at({ v: 'plan', id: 'r1' })).toBe(at({ v: 'list' }, { v: 'plan', id: 'r1' }));
      expect(at()).toBe('reading-plans|||||||');
    });
    it('Reading plans: its first page is the list as soon as there is a plan, ended ones too, as the screen shows it', () => {
      const at = (/** @type {any[]} */ ...stack) => tabContentKey({ screen: 'reading-plans', plansAt: { stack: [{ v: 'home' }, ...stack] } });
      const g = /** @type {any} */ (globalThis), was = g.ReadingPlanStore; const runs = [{ id: 'r1', status: 'stopped' }];
      g.ReadingPlanStore = { get: () => null, all: () => runs };
      try {
        expect(at()).toBe(at({ v: 'list' }));
        expect(at()).not.toBe(at({ v: 'plan', id: 'r1' }));
        expect(tabContentKey({ screen: 'reading-plans' })).toBe(at());
      } finally { g.ReadingPlanStore = was; }
    });
    it('Reading plans: a tab on one plan\'s page is called by that plan, and feedback never says its name', () => {
      const g = /** @type {any} */ (globalThis), was = g.ReadingPlanStore;
      const runs = /** @type {Record<string, any>} */ ({ r1: { id: 'r1', name: 'Psalms' }, r2: { id: 'r2', name: 'For my mother' } });
      g.ReadingPlanStore = { get: (/** @type {string} */ id) => runs[id] || null, all: () => Object.values(runs) };
      const tab = (/** @type {any[]} */ ...stack) => ({ screen: 'reading-plans', plansAt: { stack: [{ v: 'home' }, ...stack] } });
      try {
        expect(tabLabel(tab({ v: 'plan', id: 'r1' }))).toEqual({ title: 'Psalms', subtitle: 'Reading plan' });
        expect(tabLabel(tab({ v: 'plan', id: 'r2' }, { v: 'change', id: 'r2' })).title).toBe('For my mother');
        expect(tabLabel({ ...tab({ v: 'plan', id: 'r1' }), customTitle: 'Mornings' }).title).toBe('Mornings');
        for (const t of [tab(), tab({ v: 'plan', id: 'gone' }), tab({ v: 'add', id: 'new' })]) expect(tabLabel(t).title).toBe('Reading plans');
        expect(describeTab(tab({ v: 'plan', id: 'r2' })).title).toBe('Reading plans');
      } finally { g.ReadingPlanStore = was; }
    });
    it('of two tabs on one screen that were showing different things, neither is the other\'s duplicate; their pictures stay', () => {
      const at = (/** @type {any} */ view, /** @type {any} */ over = {}) => tabContentKey({ screen: 'notes-index', views: { 'notes-index': view, history: { query: 'x' } }, ...over }, true);
      const plain = { drilledNbId: null, searchQuery: '', shelf: '' };
      expect(at({ ...plain, drilledNbId: 'devotional' })).not.toBe(at(plain));
      expect(at({ ...plain, searchQuery: 'grace' })).not.toBe(at({ ...plain, searchQuery: 'mercy' }));
      expect(at({ ...plain, drilledNbId: 'devotional' })).toBe(at({ ...plain, drilledNbId: 'devotional' }, { letterId: 'the-wide-path' }));
      expect(at(plain)).toBe(tabContentKey({ screen: 'notes-index' }, true));   // opened and put back: as if never touched
      expect(at({ open: [], find: '' })).toBe(tabContentKey({ screen: 'notes-index' }, true));
      expect(tabContentKey({ screen: 'notes-index', views: { 'notes-index': { drilledNbId: 'devotional' } } })).toBe(tabContentKey({ screen: 'notes-index' }));
    });
    it('Reading plans: books picked for a plan not begun make a tab nobody\'s duplicate; its picture goes by the page alone', () => {
      const at = (/** @type {any} */ picks, shown = true) => tabContentKey({ screen: 'reading-plans', plansAt: { stack: [{ v: 'home' }, { v: 'add', id: 'new' }], draft: picks && { id: 'new', set: { parts: [] }, picks } } }, shown);
      const ruth = [{ t: 'b', id: 'ruth', some: null }];
      expect(at(ruth)).not.toBe(at([])); expect(at(ruth)).not.toBe(at(null)); expect(at(ruth)).toBe(at(ruth));
      expect(at(ruth, false)).toBe(at(null, false));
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
  it('names the simple meta screens', () => {
    expect(describeTab({ screen: 'scriptures-home' })).toEqual({ title: 'The Bible', subtitle: 'Genesis to Revelation', resolved: true });
    expect(describeTab({ screen: 'settings' })).toEqual({ title: 'Settings', subtitle: '', resolved: true });
    expect(describeTab({ screen: 'history' })).toEqual({ title: 'History', subtitle: '', resolved: true });
  });
  it('search shows the query in quotes, or a generic label when empty', () => {
    expect(describeTab({ screen: 'search', searchQuery: 'grace' })).toEqual({ title: '“grace”', subtitle: 'Search', resolved: true });
    expect(describeTab({ screen: 'search' })).toEqual({ title: 'Search', subtitle: '', resolved: true });
  });
  it('garden shows the page number (default 1)', () => {
    expect(describeTab({ screen: 'garden-view', gardenPage: 4 }).title).toBe('The Garden · Page 4');
    expect(describeTab({ screen: 'garden-view' }).title).toBe('The Garden · Page 1');
  });
  it('a letter screen resolves the letter title via the collection registry', () => {
    /** @type {any} */ (globalThis).colLetterArr = () => [{ id: 'the-wide-path', title: 'The Wide Path' }];
    expect(describeTab({ screen: 'vot-letter', letterId: 'the-wide-path' })).toEqual({ title: 'The Wide Path', subtitle: 'Volume Two', resolved: true });
  });
  it('a volume preface resolves its own title, not the generic fallback (lw1: the tab kept the last letter name)', () => {
    /** @type {any} */ (globalThis).colLetterArr = () => [{ id: 'chosen-by-god', title: 'Chosen by God' }];
    /** @type {any} */ (globalThis).colPreface = () => ({ id: 'a-word-of-warning', title: 'A Word of Warning' });
    expect(describeTab({ screen: 'vot-letter', letterId: 'a-word-of-warning' })).toEqual({ title: 'A Word of Warning', subtitle: 'Volume Two', resolved: true });
    expect(describeTab({ screen: 'vot-letter', letterId: 'chosen-by-god' }).title).toBe('Chosen by God');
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
  it('a page whose text is not there yet goes by the name remembered, and one opened aside, which has none, by the reading order\'s', () => {
    const john = { screen: 'bible-ch', bookId: 'john', chapterNum: 3 };
    expect(tabLabel({ ...john, title: 'John 3', subtitle: 'New Testament' })).toEqual({ title: 'John 3', subtitle: 'New Testament' });
    expect(tabLabel({ ...john, title: null, subtitle: null })).toEqual({ title: 'John 3', subtitle: 'Scripture' });
    expect(tabLabel({ screen: 'bible-idx', bookId: 'john' }).title).toBe('Book');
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
  it('resolves the Matthew title once the lazy corpus is present', () => {
    /** @type {any} */ (globalThis).MATTHEW = { id: 'matthew', title: 'Matthew', chapters: [] };
    /** @type {any} */ (globalThis).OT_BOOK_IDS = new Set();
    expect(describeTab({ screen: 'matthew-ch', bookId: 'matthew', chapterNum: 5 }))
      .toEqual({ title: 'Matthew 5', subtitle: 'Matthew Study Bible', resolved: true });
    delete (/** @type {any} */ (globalThis)).MATTHEW;
    delete (/** @type {any} */ (globalThis)).OT_BOOK_IDS;
  });
  it('falls back to Home for an unknown screen', () => {
    expect(describeTab({ screen: 'totally-unknown' })).toEqual({ title: 'Read', subtitle: 'The Letters and the Bible', resolved: true });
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
    it('labels every personal screen honestly (titles match the screen H1s)', () => {
      expect(describeTab({ screen: 'journal-home' })).toEqual({ title: 'Journal', subtitle: 'Your entries', resolved: true });
      expect(describeTab({ screen: 'journal-viewer' })).toEqual({ title: 'Journal entry', subtitle: 'Journal', resolved: true });
      expect(describeTab({ screen: 'journal-editor' })).toEqual({ title: 'Journal entry', subtitle: 'Editing · Journal', resolved: true });
      expect(describeTab({ screen: 'notes-index' })).toEqual({ title: 'Notes', subtitle: '', resolved: true });
      expect(describeTab({ screen: 'links-index' })).toEqual({ title: 'Links', subtitle: '', resolved: true });
      expect(describeTab({ screen: 'bookmarks-index' })).toEqual({ title: 'Bookmarks', subtitle: '', resolved: true });
      expect(describeTab({ screen: 'highlights-index' })).toEqual({ title: 'Highlights', subtitle: '', resolved: true });
      expect(describeTab({ screen: 'library' })).toEqual({ title: 'Yours', subtitle: '', resolved: true });
      expect(describeTab({ screen: 'my-progress' })).toEqual({ title: 'Progress', subtitle: '', resolved: true });
      expect(describeTab({ screen: 'about' })).toEqual({ title: 'About', subtitle: 'VOTReader', resolved: true });
      expect(describeTab({ screen: 'audio-library' })).toEqual({ title: 'Listen', subtitle: '', resolved: true });
      expect(describeTab({ screen: 'audio-library-offline' })).toEqual({ title: 'Listen', subtitle: 'Downloads', resolved: true });
    });

    it('names a tab kept on one group of books after the page it opens now', () => {
      expect(describeTab({ screen: 'scripture-genre', genreId: 'gospels' })).toEqual({ title: 'The Bible', subtitle: 'Genesis to Revelation', resolved: true });
    });

    it('names the Answers screens, a shelf by our short name under the site\'s label', () => {
      expect(describeTab({ screen: 'answers-home' })).toEqual({ title: 'Answers', subtitle: 'Answers Only God Can Give', resolved: true });
      expect(describeTab({ screen: 'answers-group', letterId: '5' })).toEqual({ title: 'Scripture & doctrine', subtitle: '5. Thus Says The Lord...', resolved: true });
      expect(describeTab({ screen: 'answers-group', letterId: 'other' }).title).toBe('The Lord and His Word');   // 0125 C: the app's name for the site's Other Topics
      expect(describeTab({ screen: 'answers-group', letterId: 'gone' }).title).toBe('Answers');
      expect(describeTab({ screen: 'answers-media' }).title).toBe('Charts and videos');
      expect(describeTab({ screen: 'answers-saved' })).toEqual({ title: 'Saved answers', subtitle: 'Answers Only God Can Give', resolved: true });
      // The retired screens are named for where they reopen (answers-retired.js).
      expect(describeTab({ screen: 'answers-az' }).title).toBe('Answers');
      expect(describeTab({ screen: 'answers-subject', letterId: 'walking-with-god' }).title).toBe('The walk of faith');
      expect(describeTab({ screen: 'answers-subject', letterId: 'the-end-of-this-age' }).title).toBe('Answers');
    });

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

/* n177: Back names where it goes. */
describe('navOriginLabel', () => {
  // The arrow of a letter opened from a link said "Back to About" and led to the welcome; that of the sample letter led to the list of tasks.
  it('About is named by the page of it that Back leads to: the welcome, What you can do, or About itself', () => {
    let seen = false;
    vi.stubGlobal('AboutSeenFlagStore', { is: () => seen });
    expect(navOriginLabel({ screen: 'about' })).toBe('Welcome');
    expect(describeTab({ id: 't1', screen: 'about', navOrigin: { screen: 'settings' } }).title).toBe('About');
    expect(describeTab({ id: 't1', screen: 'about', views: { about: { page: 'features' } } }).title).toBe('What you can do');
    seen = true;
    expect(navOriginLabel({ screen: 'about' })).toBe('About');
    const tab = { id: 't9', screen: 'vot-letter', views: { about: { page: 'features', straight: true } } };
    setReadingHost(/** @type {any} */ ({ tab: () => tab, patch: () => {} }));
    expect(navOriginLabel({ screen: 'about' })).toBe('What you can do');
    setReadingHost(null);
    vi.unstubAllGlobals();
  });
  // Settings, History and Search opened from the page that ends a plan's day said "Back to Read", and its tab was "Read" (12-27).
  it('the page after a plan\u2019s day is a reading plan\u2019s, by its day; never by the name he gave the plan', () => {
    expect(describeTab({ screen: 'plan-end', letterId: 'plan-end:rp_x1:2', listId: 'plan:rp_x1:2' })).toEqual({ title: 'Reading plan', subtitle: 'Day 3', resolved: true });
    expect(navOriginLabel({ screen: 'plan-end', letterId: 'plan-end:rp_x1:1233' })).toBe('Reading plan');
    expect(describeTab({ screen: 'plan-end', letterId: 'plan-end:rp_x1:1233' }).subtitle).toBe('Day 1,234');
  });

  it('no origin is Read; a corpus-free screen is named as its tab would be', () => {
    expect(navOriginLabel(null)).toBe('Read');
    expect(navOriginLabel({ screen: 'reading-plans' })).toBe('Reading plans');
    // A new reader on a shared verse was offered "Back to About", over the welcome.
    vi.stubGlobal('AboutSeenFlagStore', { is: () => false });
    expect(navOriginLabel({ screen: 'about' })).toBe('Welcome'); vi.unstubAllGlobals();
    expect(navOriginLabel({ screen: 'volumes-home' })).toBe('Volumes');
  });
});
/* votreader-tests-7 item 8: the describeTab branches the corpus-backed
   screens take (BOOKS / MATTHEW_PLAIN / studies / index collections) and
   the content-key / scroll-key fallbacks no earlier case reached. */
describe('describeTab — corpus-backed screens (tests-7 item 8)', () => {
  const g = /** @type {any} */ (globalThis);
  afterEach(() => {
    delete g.BOOKS; delete g.OT_BOOK_IDS; delete g.MATTHEW_PLAIN;
    delete g.SCRIPTURE_GENRES; delete g._studies; delete g.studyShortTitle;
  });

  it('a tab with no screen at all is Home', () => {
    expect(describeTab({})).toEqual({ title: 'Read', subtitle: 'The Letters and the Bible', resolved: true });
  });

  it('a BOOKS chapter names the book, its testament, and a missing chapter as ?', () => {
    g.BOOKS = {
      genesis: { id: 'genesis', title: 'Genesis' },
      john: { id: 'john', title: 'John' },
    };
    g.OT_BOOK_IDS = new Set(['genesis']);
    expect(describeTab({ screen: 'bible-ch', bookId: 'genesis', chapterNum: 1 }))
      .toEqual({ title: 'Genesis 1', subtitle: 'Old Testament', resolved: true });
    expect(describeTab({ screen: 'bible-ch', bookId: 'john' }))
      .toEqual({ title: 'John', subtitle: 'New Testament', resolved: true });
  });

  it('the plain Matthew resolves through MATTHEW_PLAIN once its corpus is present', () => {
    g.MATTHEW_PLAIN = { id: 'matthew-plain', title: 'Matthew (plain)' };
    g.OT_BOOK_IDS = new Set();
    expect(describeTab({ screen: 'bible-ch', bookId: 'matthew-plain', chapterNum: 2 }))
      .toEqual({ title: 'Matthew (plain) 2', subtitle: 'New Testament', resolved: true });
  });

  it('book index screens name the book and its testament, or fall back unresolved', () => {
    g.BOOKS = { genesis: { id: 'genesis', title: 'Genesis' }, john: { id: 'john', title: 'John' } };
    g.OT_BOOK_IDS = new Set(['genesis']);
    expect(describeTab({ screen: 'bible-idx', bookId: 'genesis' }))
      .toEqual({ title: 'Genesis', subtitle: 'Old Testament', resolved: true });
    expect(describeTab({ screen: 'matthew-idx', bookId: 'john' }))
      .toEqual({ title: 'John', subtitle: 'New Testament', resolved: true });
    expect(describeTab({ screen: 'bible-idx', bookId: 'gone' }))
      .toEqual({ title: 'Book', subtitle: 'New Testament', resolved: false });
  });

  it('an entry collection falls back to Entry, and index collections name their index', () => {
    g.colLetterArr = () => [];
    expect(describeTab({ screen: 'blessed-entry', letterId: 'intro' }))
      .toEqual({ title: 'Entry', subtitle: 'The Blessed', resolved: false });
    g.COL_BY_INDEX_SC = new Map([
      ['vot-index', { kind: 'letter', label: 'Volume Two' }],
      ['blessed-index', { kind: 'blessed', label: 'The Blessed' }],
    ]);
    expect(describeTab({ screen: 'vot-index' })).toEqual({ title: 'Volume Two', subtitle: 'Contents', resolved: true });
    expect(describeTab({ screen: 'blessed-index' })).toEqual({ title: 'The Blessed', subtitle: 'Contents', resolved: true });
  });

  it('names an answer before its file is loaded: its titles are known apart (a tab opened behind this one)', () => {
    g.colLetterArr = () => [];
    g.COL_BY_LETTER_SC = new Map([['answers-entry', { kind: 'wtlb', label: 'Answers Only God Can Give' }]]);
    window.__answersTitles = { 'regarding-pride': 'Regarding Pride' };
    try {
      expect(describeTab({ screen: 'answers-entry', letterId: 'regarding-pride' })).toMatchObject({ title: 'Regarding Pride', resolved: true });
      expect(describeTab({ screen: 'answers-entry', letterId: 'gone' })).toMatchObject({ title: 'Entry', resolved: false });
    } finally { delete window.__answersTitles; }
  });

  it('names the remaining Listen shelves and the Scripture Web', () => {
    expect(describeTab({ screen: 'audio-library-volumes' }).subtitle).toBe('The Volumes of Truth');
    expect(describeTab({ screen: 'audio-library-collection' }).subtitle).toBe('The recordings');
    expect(describeTab({ screen: 'audio-library-saved' }).subtitle).toBe('Saved recordings');
    expect(describeTab({ screen: 'audio-library-bible' }).subtitle).toBe('The Bible');
    expect(describeTab({ screen: 'audio-library-studies' }).subtitle).toBe('Bible/Letter Studies');
    expect(describeTab({ screen: 'audio-library-songs' })).toEqual({ title: 'Songs of the Letters', subtitle: 'Made by believers', resolved: true });
    expect(describeTab({ screen: 'scripture-web' })).toEqual({ title: 'The Scripture Web', subtitle: '', resolved: true });
    expect(describeTab({ screen: 'studies-home' }).title).toBe('Studies');
  });

  it('study index and chapter screens resolve through the studies table, or fall back unresolved', () => {
    g._studies = () => [
      { slug: 'purity', title: 'Purity', chapters: [{ id: 'ch1', title: 'Chapter One' }] },
      { slug: 'bare', title: 'Bare Study' },
      { slug: 'more', title: 'More Than a Man: The Fulfillment of All Prophecy (Extensive Bible/Letter Study)', chapters: [{ id: 'c2', title: 'Section Two' }] },
    ];
    g.studyShortTitle = (t) => (t || '').split(':')[0];   // index.html's, in short
    // 2026-12-27: its whole title took eight lines under the picture of its tab, and five more under each part's
    expect(describeTab({ screen: 'bible-study-index', studyId: 'more' }).title).toBe('More Than a Man');
    expect(describeTab({ screen: 'bible-study-chapter', studyId: 'more', studyChapterId: 'c2' }).subtitle).toBe('More Than a Man');
    expect(describeTab({ screen: 'bible-study-index', studyId: 'purity' }))
      .toEqual({ title: 'Purity', subtitle: 'Bible/Letter Study', resolved: true });
    expect(describeTab({ screen: 'bible-study-index', studyId: 'gone' }))
      .toEqual({ title: 'Study', subtitle: 'Bible/Letter Study', resolved: false });
    expect(describeTab({ screen: 'bible-study-chapter', studyId: 'purity', studyChapterId: 'ch1' }))
      .toEqual({ title: 'Chapter One', subtitle: 'Purity', resolved: true });
    expect(describeTab({ screen: 'bible-study-chapter', studyId: 'purity', studyChapterId: 'gone' }))
      .toEqual({ title: 'Study chapter', subtitle: 'Purity', resolved: false });
    expect(describeTab({ screen: 'bible-study-chapter', studyId: 'bare', studyChapterId: 'ch1' }))
      .toEqual({ title: 'Study chapter', subtitle: 'Bare Study', resolved: false });
    expect(describeTab({ screen: 'bible-study-chapter', studyId: 'gone' }))
      .toEqual({ title: 'Study chapter', subtitle: 'Bible/Letter Study', resolved: false });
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

