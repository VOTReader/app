/* His tabs: each with its page and its place, kept over a start, and its picture. */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { describeTab, tabContentKey, tabLabel, scrollKeyForTab, navOriginLabel } from './tabs.js';
import { encodeSongsRoute } from './songs-route.js';
import { loadPictures, pictureOf } from './tab-pictures.js';
import { takePicture } from './page-picture.js';
import { navHandoff } from './nav-handoff.js';
import { defaultList, registerReadingList, readingListOf, readingOf, listIsOver, stepFrom, turnPatch, openPatch, returnPatch, pageKey, setReadingHost, openReadingList, returnToReadingList } from './reading-list.js';
import { turnPage, setPageEngine } from './page-turn.js';
import { placeKey, placeOfKey } from './reading-order.js';

const kept = vi.hoisted(() => ({ rows: /** @type {Record<string, any>} */ ({}) }));
vi.mock('../stores/thumb-store.js', () => ({ idbReadAll: async () => kept.rows, idbAllKeys: async () => [], idbDelete: () => {}, idbPut: () => {} }));

describe('the list', () => {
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
});

describe('pictures kept until 12-27, under a key that held what the pages before had left in the tab', () => {
  it('stay with the page they show; a tab that has gone on since has none', async () => {
    const left = { bookId: 'john', chapterNum: 3, letterId: 'the-wide-path', gardenPage: 1 };
    const tabs = [
      { id: 'notes', screen: 'notes-index', ...left },
      { id: 'plan', screen: 'reading-plans', plansAt: { stack: [{ v: 'home' }, { v: 'plan', id: 'r1' }] }, ...left },
      { id: 'found', screen: 'search', searchQuery: 'grace', ...left },
      { id: 'moved', screen: 'search', searchQuery: 'mercy', ...left },
      { id: 'home', screen: 'home', gardenPage: 1 },
    ];
    const row = (/** @type {string} */ key) => ({ v: 2, html: '<p>', w: 390, h: 844, key });
    kept.rows = { notes: row('notes-index|john|3|the-wide-path||||1'), plan: row('reading-plans|john|3|the-wide-path||||1'), found: row('search|john|3|the-wide-path||||1||grace'),
      moved: row('search|john|3|the-wide-path||||1||grace'), home: row('home|||||||1') };
    await loadPictures(tabs);
    expect(tabs.filter((t) => pictureOf(t)).map((t) => t.id)).toEqual(['notes', 'plan', 'found', 'home']);
  });
});

describe("a page's picture", () => {
  /** @param {Element} el @param {number} x @param {number} y @param {number} w @param {number} h */
  const at = (el, x, y, w, h) => { el.getBoundingClientRect = () => /** @type {any} */ ({ left: x, top: y, right: x + w, bottom: y + h, width: w, height: h, x, y }); };
  afterEach(() => { document.body.innerHTML = ''; vi.restoreAllMocks(); });

  /** A reader whose strip stands `turned` pages to the left, as it does after that many turns. @param {number} turned */
  function reader(turned) {
    document.body.innerHTML = '<div id="root"><div class="layout"><div class="view" style="position:relative;overflow:clip"><div class="strip" style="position:absolute">'
      + ['before', 'here', 'after'].map((n) => `<div class="page ${n}" style="position:absolute">${'<p>x</p>'.repeat(50)}${n}</div>`).join('') + '</div></div></div></div>';
    const q = (/** @type {string} */ s) => /** @type {Element} */ (document.querySelector(s));
    for (const s of ['#root', '.layout', '.view']) at(q(s), 0, 0, 400, 800);
    at(q('.strip'), -400 * turned, 0, 400, 800);
    ['before', 'here', 'after'].forEach((n, i) => { at(q('.' + n), (i - 1) * 400, 0, 400, 800); for (const p of q('.' + n).children) at(p, (i - 1) * 400, 0, 400, 10); });
    return { root: q('#root'), box: { x: 0, y: 0, w: 400, h: 800 } };
  }

  describe('takePicture of the reader', () => {
    it.each([0, 1, 7])('shows the page being read after %i turns, and not the pages beside it', (turned) => {
      const p = takePicture(reader(turned));
      expect(p && p.tree.querySelector('.here')?.textContent).toContain('here');
      expect(p && p.tree.querySelector('.before, .after')).toBeNull();
    });

    it('carries no address that runs something, however it is spelled, and keeps a picture (ebe7b6a21, from tab-snap)', () => {
      const r = reader(1);
      const here = /** @type {Element} */ (document.querySelector('.here'));
      here.insertAdjacentHTML('beforeend', '<div class="x"><a href="java&#x0a;script:alert(1)" onclick="bad()">a</a><a class="ok" href="#v3">b</a><form action="  &#x01;javascript:bad()"><input formaction="data:text/html,1"></form><img src="data:image/png;base64,iVBOR"></div>');
      for (const el of here.querySelectorAll('.x, .x *')) at(el, 0, 10, 100, 10);
      const t = /** @type {Element} */ (takePicture(r)?.tree);
      expect(t.querySelector('.x a').attributes).toHaveLength(0);
      expect(t.querySelector('.x .ok').getAttribute('href')).toBe('#v3');
      expect(t.querySelector('.x form').hasAttribute('action')).toBe(false);
      expect(t.querySelector('.x input').hasAttribute('formaction')).toBe(false);
      expect(t.querySelector('.x img').getAttribute('src')).toBe('data:image/png;base64,iVBOR');
    });
  });
});

describe('handed from page to page', () => {
  beforeEach(() => {
    navHandoff._resetForTests();
  });

  describe('navHandoff', () => {
    it('take reads AND clears (one-shot consume)', () => {
      navHandoff.set('pendingSearchQuery', 'hello');
      expect(navHandoff.take('pendingSearchQuery')).toBe('hello');
      // gone after take
      expect(navHandoff.peek('pendingSearchQuery')).toBeNull();
      expect(navHandoff.has('pendingSearchQuery')).toBe(false);
      expect(navHandoff.take('pendingSearchQuery')).toBeNull();
    });

    it('state is backed by window so separate module copies share it (cross-bundle)', () => {
      // Simulate a second bundle's module copy by operating directly on the
      // window-held backing Map the module reads/writes.
      navHandoff.set('pendingOpenNote', 'g9');
      expect(window.__navHandoffSlots.get('pendingOpenNote')).toBe('g9');
      // A write made "from the other bundle" (directly on the shared Map) is
      // visible through the navHandoff API.
      window.__navHandoffSlots.set('pendingOpenNote', 'g-other');
      expect(navHandoff.peek('pendingOpenNote')).toBe('g-other');
    });
  });
});

describe('the reading list', () => {
  const P = (/** @type {string} */ k) => /** @type {any} */ (placeOfKey(k));
  const DAYS = { 6: ['genesis:16', 'genesis:17', 'volume-one:chosen-by-god'], 7: ['genesis:18', 'psalms:1'] };
  const ends = vi.fn();
  const day = (/** @type {number} */ n) => {
    const at = (/** @type {any} */ p) => DAYS[n].indexOf(placeKey(p));
    return {
      id: 'plan:r1:' + n, Bar: () => null, onEnd: ends,
      next: (/** @type {any} */ p) => { const i = at(p); if (p.kind === 'plan-end') return DAYS[n + 1] ? { place: P(DAYS[n + 1][0]), list: 'plan:r1:' + (n + 1) } : null; return i < 0 ? null : DAYS[n][i + 1] ? P(DAYS[n][i + 1]) : { kind: 'plan-end', runId: 'r1', day: n }; },
      prev: (/** @type {any} */ p) => { const i = at(p); return i > 0 ? P(DAYS[n][i - 1]) : null; },
      position: (/** @type {any} */ p) => ({ at: at(p) + 1, of: DAYS[n].length }),
    };
  };
  const tab = (/** @type {any} */ o) => ({ screen: 'home', bookId: null, chapterNum: null, letterId: null, studyId: null, studyChapterId: null, fromLetterStack: [], navOrigin: null, searchOrigin: null, ...o });
  const inPlan = () => ({ ...tab({ screen: 'reading-plans' }), ...openPatch(tab({ screen: 'reading-plans' }), 'plan:r1:6', P('genesis:16')) });

  beforeEach(() => { registerReadingList('plan', (id) => { const [, run, d] = id.split(':'); return run === 'r1' && DAYS[Number(d)] ? day(Number(d)) : null; }); setPageEngine(null); setReadingHost(null); });

  describe('no list: the reading order', () => {
    it('an old tab without the fields reads on in order', () => {
      const r = readingOf(tab({ screen: 'bible-ch', bookId: 'genesis', chapterNum: 50 }));
      expect(r.list).toBe(defaultList); expect(r.bar).toBe(null); expect(r.page).toEqual({ place: P('genesis:50'), list: null });
      expect(placeKey(stepFrom(r.page, 'next').place)).toBe('exodus:1');
      expect(stepFrom({ place: P('genesis:1'), list: null }, 'prev')).toBe(null);
    });
    it('after a link and two turned pages, the way back is still the letter he came from', () => {
      let t = tab({ screen: 'bible-ch', bookId: 'john', chapterNum: 3, fromLetterStack: [{ sourceScreen: 'home' }, { sourceScreen: 'vot-letter', sourceLetterId: 'x', sourceFootnote: '4', destSnapshot: { screen: 'bible-ch', bookId: 'john', chapterNum: 3 } }] });
      const turn = (/** @type {any} */ way) => { t = { ...t, ...turnPatch(t, stepFrom(readingOf(t).page, way)) }; return t.fromLetterStack[1]; };
      expect(turn('next')).toMatchObject({ sourceLetterId: 'x', sourceFootnote: '4', turned: 1, destSnapshot: { screen: 'bible-ch', bookId: 'john', chapterNum: 4 } });
      expect(turn('next')).toMatchObject({ sourceLetterId: 'x', turned: 2, destSnapshot: { chapterNum: 5 } });
      turn('prev'); expect(turn('prev'), 'on the page the link opened again').toMatchObject({ turned: 0, destSnapshot: { chapterNum: 3 } });
      expect(t.fromLetterStack[0]).toEqual({ sourceScreen: 'home' });
    });
    it('an id whose list is gone, or of a kind nobody gives, is no list', () => {
      expect(readingListOf('plan:gone:1')).toBe(null); expect(readingListOf('songs:1')).toBe(null);
      const t = { ...inPlan(), listId: 'plan:gone:1' };
      expect(readingOf(t).list).toBe(defaultList); expect(listIsOver(t)).toBe(true);
    });
  });

  describe('a plan day', () => {
    it('turns through the day, onto its end page, and into the next day, the way back carried along', () => {
      let t = inPlan(); const seen = [];
      for (let i = 0; i < 4; i++) { const to = stepFrom(readingOf(t).page, 'next'); seen.push(pageKey(to)); t = { ...t, ...turnPatch(t, to) }; expect(readingOf(t).inList).toBe(true); expect(t.fromLetterStack).toHaveLength(1); }
      expect(seen).toEqual(['plan:r1:6/genesis:17', 'plan:r1:6/volume-one:chosen-by-god', 'plan:r1:6/plan-end:r1:6', 'plan:r1:7/genesis:18']);
      expect(t.fromLetterStack[0]).toMatchObject({ sourceScreen: 'reading-plans', destSnapshot: { screen: 'bible-ch', bookId: 'genesis', chapterNum: 18 } });
    });
    it('a link opened from it is a side trip: the bar stays, its pages read on in order, and one call goes back', () => {
      const t = inPlan();
      const side = { ...t, screen: 'vot-one-letter', bookId: null, chapterNum: null, letterId: 'chosen-by-god', fromLetterStack: [...t.fromLetterStack, { sourceScreen: 'bible-ch', sourceBookId: 'genesis', sourceChapterNum: 16, destSnapshot: { screen: 'vot-one-letter', letterId: 'chosen-by-god' } }] };
      const r = readingOf(side);
      expect(r).toMatchObject({ inList: false, sideTrip: true }); expect(r.bar && r.bar.id).toBe('plan:r1:6'); expect(r.list).toBe(defaultList); expect(listIsOver(side)).toBe(false);
      const on = { ...side, ...turnPatch(side, stepFrom(r.page, 'next')) };
      expect(readingOf(on)).toMatchObject({ sideTrip: true, far: false });
      const deeper = { ...on, screen: 'bible-ch', letterId: null, bookId: 'john', chapterNum: 3, fromLetterStack: [...on.fromLetterStack, { sourceScreen: 'vot-one-letter', sourceLetterId: on.letterId, destSnapshot: { screen: 'bible-ch', bookId: 'john', chapterNum: 3 } }] };
      expect(readingOf(deeper), 'two Backs from the plan').toMatchObject({ sideTrip: true, far: true });
      const back = { ...on, ...returnPatch(on) };
      expect(readingOf(back).inList).toBe(true); expect(back.fromLetterStack).toHaveLength(1);
    });
    it('the same chapter in a plan and out of one are two pages', () => { expect(pageKey({ place: P('genesis:16'), list: 'plan:r1:6' })).not.toBe(pageKey({ place: P('genesis:16'), list: null })); });
  });

  describe('the calls, on the tab on screen', () => {
    it('open, turn and side trip change the tab, one patch each', () => {
      let t = tab({ screen: 'reading-plans' }); let n = 0;
      const reopen = vi.fn();
      setReadingHost({ tab: () => t, patch: (p) => { n++; t = { ...t, ...(typeof p === 'function' ? p(t) : p) }; }, reopen });
      const id = () => readingOf(t).list.id; expect(id()).toBe(''); expect(turnPage('next')).toBe(false);
      openReadingList('plan:r1:6', P('genesis:16')); expect(id()).toBe('plan:r1:6');
      expect(turnPage('next')).toBe(true); expect(t.chapterNum).toBe(17); expect(turnPage('prev')).toBe(true); expect(turnPage('prev')).toBe(false);
      t = { ...t, screen: 'bible-ch', bookId: 'john', chapterNum: 3, fromLetterStack: [...t.fromLetterStack, { sourceScreen: 'bible-ch', sourceBookId: 'genesis', sourceChapterNum: 16, sourceSheet: { tab: 'related' }, destSnapshot: { screen: 'bible-ch', bookId: 'john', chapterNum: 3 } }] };
      returnToReadingList(); expect(t).toMatchObject({ bookId: 'genesis', chapterNum: 16 }); expect(n).toBe(4);
      expect(reopen.mock.calls.map(([e]) => e.sourceSheet)).toEqual([{ tab: 'related' }]);   // the verse's sheet it was opened from
    });
  });
});
