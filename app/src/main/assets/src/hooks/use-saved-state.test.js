/* Q5.2 first real test — _validateTabState screen-coercion table.
   ─────────────────────────────────────────────────────────────────
   _validateTabState is the perfect test target: pure function, zero
   external deps (no React, no localStorage, no window), 13 rules that
   take a state object and rewrite stale `screen` values to safe defaults.

   The failure mode this catches: one rule is wrong (typo, wrong fallback,
   missing field check) and the app silently opens to a slightly-wrong
   screen on reload. No crash, no error log — just a quiet UX papercut
   nobody notices. Table-driven tests make every rule's intent explicit.

   Pattern: for each rule (13 total), test:
     • the TRIGGER case — input that matches the rule's condition;
       expect the screen rewritten to the documented target
     • the PASS-THROUGH case — input that doesn't match; expect the
       screen unchanged

   Note: _validateTabState MUTATES its input AND returns it. Tests
   call it with a fresh object each time so previous rules don't
   shadow this rule's input.
*/

import { describe, it, expect, beforeEach, vi } from 'vitest';
import { renderHook } from '@testing-library/react';
import { _validateTabState, useSavedState } from './use-saved-state.js';
import { StateStore } from '../stores/state-store.js';
import { JournalStore } from '../stores/journal-store.js';
import { RESUME_STATE_KEY, RESUME_STATE_MAX_AGE_MS } from './use-persisted-state.js';

/** Run _validateTabState on a fresh copy of the input and return the result. */
function validate(/** @type {Record<string, any>} */ input) {
  return _validateTabState({ ...input });
}

describe('_validateTabState — 13 coercion rules', () => {
  // ── Rule 1: matthew-ch / bible-ch require chapterNum ─────────────
  describe('Rule 1: matthew-ch / bible-ch + no chapterNum → home', () => {
    it('coerces matthew-ch without chapterNum to home', () => {
      expect(validate({ screen: 'matthew-ch' }).screen).toBe('home');
      expect(validate({ screen: 'matthew-ch', chapterNum: null }).screen).toBe('home');
    });
    it('coerces bible-ch without chapterNum to home', () => {
      expect(validate({ screen: 'bible-ch' }).screen).toBe('home');
    });
    it('passes matthew-ch + chapterNum through unchanged', () => {
      expect(validate({ screen: 'matthew-ch', chapterNum: 1 }).screen).toBe('matthew-ch');
    });
    it('passes bible-ch + chapterNum through unchanged', () => {
      expect(validate({ screen: 'bible-ch', chapterNum: 5, bookId: 'genesis' }).screen).toBe('bible-ch');
    });
  });

  // ── Rule 2: vot-(legacy-volume)-letter require letterId ──────────
  describe('Rule 2: vot-X-letter (volumes one/three..seven/timothy/flock/rebuke) + no letterId → home', () => {
    const screens = [
      'vot-one-letter', 'vot-three-letter', 'vot-four-letter', 'vot-five-letter',
      'vot-six-letter', 'vot-seven-letter', 'vot-timothy-letter', 'vot-flock-letter',
      'vot-rebuke-letter',
    ];
    for (const screen of screens) {
      it(`coerces ${screen} without letterId to home`, () => {
        expect(validate({ screen }).screen).toBe('home');
      });
      it(`passes ${screen} + letterId through unchanged`, () => {
        expect(validate({ screen, letterId: 'the-wide-path' }).screen).toBe(screen);
      });
    }
  });

  // ── Rule 3: vot-letter (Volume Two) requires letterId ────────────
  describe('Rule 3: vot-letter (Volume Two) + no letterId → home', () => {
    it('coerces vot-letter without letterId to home', () => {
      expect(validate({ screen: 'vot-letter' }).screen).toBe('home');
    });
    it('passes vot-letter + letterId through', () => {
      expect(validate({ screen: 'vot-letter', letterId: 'x' }).screen).toBe('vot-letter');
    });
  });

  // ── Rule 4: hm-letter: the letter it showed left the app (corpus 90) ───────────
  describe('Rule 4: a tab left open on hm-letter → home', () => {
    it('opens home, with or without its letter', () => {
      expect(validate({ screen: 'hm-letter' }).screen).toBe('home');
      expect(validate({ screen: 'hm-letter', letterId: 'woe-to-dallas' }).screen).toBe('home');
    });
  });

  // ── Rule 5: wtlb / blessed / holy-days entries require letterId ──
  describe('Rule 5: wtlb-one/two-entry / blessed-entry / holy-days-entry + no letterId → home', () => {
    const screens = ['wtlb-one-entry', 'wtlb-two-entry', 'blessed-entry', 'holy-days-entry', 'answers-entry'];
    for (const screen of screens) {
      it(`coerces ${screen} without letterId to home`, () => {
        expect(validate({ screen }).screen).toBe('home');
      });
      it(`passes ${screen} + letterId through unchanged`, () => {
        expect(validate({ screen, letterId: 'matters-of-the-heart' }).screen).toBe(screen);
      });
    }
  });

  // ── Answers: the retired subject and A–Z screens (AOGCG Browse stage, answers-retired.js) ──
  describe('a retired Answers screen reopens where its topics live now', () => {
    it('a subject tab that lost its id opens the landing, not Home', () => {
      expect(validate({ screen: 'answers-subject' }).screen).toBe('answers-home');
    });
    it('a subject that is one of the site\'s groups opens that group\'s shelf', () => {
      expect(validate({ screen: 'answers-subject', letterId: 'walking-with-god' })).toMatchObject({ screen: 'answers-group', letterId: '10' });
      expect(validate({ screen: 'answers-subject', letterId: 'churches-and-doctrines-of-men' })).toMatchObject({ screen: 'answers-group', letterId: '4' });
    });
    it('any other subject, and the old A–Z screen, open the landing', () => {
      expect(validate({ screen: 'answers-subject', letterId: 'the-end-of-this-age' })).toMatchObject({ screen: 'answers-home', letterId: null });
      expect(validate({ screen: 'answers-az' }).screen).toBe('answers-home');
    });
    it('a shelf keeps its key; one without a known key opens the landing', () => {
      expect(validate({ screen: 'answers-group', letterId: '5' })).toMatchObject({ screen: 'answers-group', letterId: '5' });
      expect(validate({ screen: 'answers-group', letterId: 'other' }).screen).toBe('answers-group');
      expect(validate({ screen: 'answers-group', letterId: '13' }).screen).toBe('answers-home');
      expect(validate({ screen: 'answers-group' }).screen).toBe('answers-home');
    });
  });

  // ── Rule 6: garden-view requires gardenPage ──────────────────────
  describe('Rule 6: garden-view + no gardenPage → home', () => {
    it('coerces garden-view without gardenPage to home', () => {
      expect(validate({ screen: 'garden-view' }).screen).toBe('home');
      expect(validate({ screen: 'garden-view', gardenPage: null }).screen).toBe('home');
    });
    it('passes garden-view + gardenPage through unchanged (including 0? — implementation uses != null)', () => {
      expect(validate({ screen: 'garden-view', gardenPage: 1 }).screen).toBe('garden-view');
      // gardenPage === 0 is non-null per `gardenPage == null` check, so passes
      expect(validate({ screen: 'garden-view', gardenPage: 0 }).screen).toBe('garden-view');
    });
  });

  // ── Rule 7 retired: a volume's own list of letters needs nothing beside its name, so it reopens as itself
  // (nine of them went to the shelf of volumes, Volume Two and the rest did not; no reason was ever written down).
  describe('a volume\'s list of letters reopens as itself', () => {
    const indexScreens = ['vot-index', 'wtlb-one', 'holy-days',
      'vot-one-index', 'vot-three-index', 'vot-four-index', 'vot-five-index',
      'vot-six-index', 'vot-seven-index', 'vot-timothy-index', 'vot-flock-index',
      'vot-rebuke-index',
    ];
    for (const screen of indexScreens) {
      it(`leaves ${screen} alone`, () => {
        expect(validate({ screen }).screen).toBe(screen);
        expect(validate({ screen, letterId: 'x', bookId: 'y' }).screen).toBe(screen);
      });
    }
  });

  // ── Rule 8: matthew-idx / bible-idx require bookId ───────────────
  describe('Rule 8: matthew-idx / bible-idx + no bookId → home', () => {
    it('coerces matthew-idx without bookId to home', () => {
      expect(validate({ screen: 'matthew-idx' }).screen).toBe('home');
    });
    it('coerces bible-idx without bookId to home', () => {
      expect(validate({ screen: 'bible-idx' }).screen).toBe('home');
    });
    it('passes matthew-idx + bookId through unchanged', () => {
      expect(validate({ screen: 'matthew-idx', bookId: 'matthew' }).screen).toBe('matthew-idx');
    });
    it('passes bible-idx + bookId through unchanged', () => {
      expect(validate({ screen: 'bible-idx', bookId: 'genesis' }).screen).toBe('bible-idx');
    });
  });

  // ── Rule 10: scripture-genre requires genreId ────────────────────
  describe('Rule 10: scripture-genre + no genreId → scriptures-home', () => {
    it('coerces scripture-genre without genreId to scriptures-home', () => {
      expect(validate({ screen: 'scripture-genre' }).screen).toBe('scriptures-home');
    });
    it('coerces a genreId no genre has (s21.2) to scriptures-home, once SCRIPTURE_GENRES exists', () => {
      /** @type {any} */ (globalThis).SCRIPTURE_GENRES = { ot: [{ id: 'law' }], nt: [{ id: 'gospels' }] };
      try {
        expect(validate({ screen: 'scripture-genre', genreId: 'retired-genre' }).screen).toBe('scriptures-home');
        expect(validate({ screen: 'scripture-genre', genreId: 'gospels' }).screen).toBe('scripture-genre');
      } finally { delete /** @type {any} */ (globalThis).SCRIPTURE_GENRES; }
    });
    it('passes scripture-genre + genreId through unchanged', () => {
      expect(validate({ screen: 'scripture-genre', genreId: 'gospels' }).screen).toBe('scripture-genre');
    });
  });

  // ── Rule 11: bible-study-chapter requires studyId AND studyChapterId
  describe('Rule 11: bible-study-chapter + missing studyId or studyChapterId → studies-home', () => {
    it('coerces missing both to studies-home', () => {
      expect(validate({ screen: 'bible-study-chapter' }).screen).toBe('studies-home');
    });
    it('coerces missing studyChapterId to studies-home', () => {
      expect(validate({ screen: 'bible-study-chapter', studyId: 'matthew-study' }).screen).toBe('studies-home');
    });
    it('coerces missing studyId to studies-home', () => {
      expect(validate({ screen: 'bible-study-chapter', studyChapterId: 'ch-1' }).screen).toBe('studies-home');
    });
    it('passes complete bible-study-chapter through unchanged', () => {
      expect(validate({ screen: 'bible-study-chapter', studyId: 'matthew-study', studyChapterId: 'ch-1' }).screen).toBe('bible-study-chapter');
    });
  });

  // ── Rule 12: bible-study-index requires studyId ──────────────────
  describe('Rule 12: bible-study-index + no studyId → studies-home', () => {
    it('coerces bible-study-index without studyId to studies-home', () => {
      expect(validate({ screen: 'bible-study-index' }).screen).toBe('studies-home');
    });
    it('passes bible-study-index + studyId through unchanged', () => {
      expect(validate({ screen: 'bible-study-index', studyId: 'matthew-study' }).screen).toBe('bible-study-index');
    });
  });

  // ── Rule 13: journal-viewer/editor without their entry → journal-home ─────────
  describe('Rule 13: a journal entry reopens as it was; journal-home when it is gone', () => {
    it('an entry being written or read when the page reloads is open again', () => {
      const get = vi.spyOn(JournalStore, 'get').mockImplementation((id) => (id === 'j_1' ? /** @type {any} */ ({ id }) : null));
      expect(validate({ screen: 'journal-editor', journalEntryId: 'j_1' }).screen).toBe('journal-editor');
      expect(validate({ screen: 'journal-viewer', journalEntryId: 'j_1' }).screen).toBe('journal-viewer');
      expect(validate({ screen: 'journal-editor', journalEntryId: 'j_gone' }).screen).toBe('journal-home');
      get.mockRestore();
    });
    it('coerces journal-viewer without its entry to journal-home', () => {
      expect(validate({ screen: 'journal-viewer' }).screen).toBe('journal-home');
      expect(validate({ screen: 'journal-viewer', letterId: 'some-id' }).screen).toBe('journal-home');
    });
    it('coerces journal-editor without its entry to journal-home', () => {
      expect(validate({ screen: 'journal-editor' }).screen).toBe('journal-home');
    });
  });

  // ── Pass-through cases ────────────────────────────────────────────
  describe('Valid screens pass through unchanged', () => {
    const validInputs = [
      { screen: 'home' },
      { screen: 'scriptures-home' },
      { screen: 'volumes-home' },
      { screen: 'studies-home' },
      { screen: 'journal-home' },
      { screen: 'library' },
      { screen: 'search', searchQuery: 'living water' },   // its words, scope and place are the tab's (12-22)
      { screen: 'settings' },
      { screen: 'history' },
      { screen: 'notes-index' },
      { screen: 'bookmarks-index' },
      { screen: 'highlights-index' },
      { screen: 'links-index' },
      { screen: 'matthew-ch', chapterNum: 1 },
      { screen: 'bible-ch', chapterNum: 1, bookId: 'genesis' },
      { screen: 'vot-letter', letterId: 'x' },
      { screen: 'matthew-idx', bookId: 'matthew' },
      { screen: 'bible-idx', bookId: 'genesis' },
      { screen: 'scripture-genre', genreId: 'gospels' },
      { screen: 'bible-study-chapter', studyId: 's', studyChapterId: 'c' },
      { screen: 'bible-study-index', studyId: 's' },
      { screen: 'garden-view', gardenPage: 1 },
    ];
    for (const input of validInputs) {
      it(`passes ${JSON.stringify(input)} through unchanged`, () => {
        const out = validate(input);
        expect(out.screen).toBe(input.screen);
      });
    }
  });

  // ── Mutation contract ─────────────────────────────────────────────
  describe('mutation contract', () => {
    it('mutates the input object AND returns it (same reference)', () => {
      const input = { screen: 'bible-idx' };
      const output = _validateTabState(input);
      expect(output).toBe(input);            // same reference
      expect(input.screen).toBe('home');     // mutated in place
    });

    it('does not throw on minimal input (just screen)', () => {
      expect(() => _validateTabState({ screen: 'home' })).not.toThrow();
    });

    it('handles unknown screen strings — passes through unchanged', () => {
      // No rule matches → screen preserved verbatim. Defensive against
      // future screens added at the producer side before this function
      // is updated. (Tests guard the "default = passthrough" invariant.)
      expect(validate({ screen: 'some-new-screen' }).screen).toBe('some-new-screen');
    });
  });

  // ── Q5.6: FIELD PRESERVATION (silent write-loss guard) ───────────
  // The validator only touches `screen`. Every other field — bookId,
  // letterId, studyId, chapterNum, custom future fields — must survive
  // unchanged. A bug here is a silent data-loss: the user's saved
  // reading position dropped because the validator over-mutated.
  describe('field preservation when screen is coerced (silent write-loss guard)', () => {
    it('preserves bookId/letterId/chapterNum/etc when coercing matthew-ch → home', () => {
      // matthew-ch without chapterNum coerces to home. But the LETTER/
      // STUDY fields should still survive — they may be relevant to
      // future navigation. The validator must NOT drop them.
      const input = {
        screen: 'matthew-ch',
        chapterNum: null,
        bookId: 'matthew',
        letterId: 'the-wide-path',
        studyId: 'matthew-study',
        studyChapterId: 'mt-22',
        genreId: 'gospels',
      };
      const out = _validateTabState({ ...input });

      expect(out.screen).toBe('home');  // coerced
      expect(out.bookId).toBe('matthew');
      expect(out.letterId).toBe('the-wide-path');
      expect(out.studyId).toBe('matthew-study');
      expect(out.studyChapterId).toBe('mt-22');
      expect(out.genreId).toBe('gospels');
    });

    it('preserves unknown / custom fields (forward-compat)', () => {
      // The validator must not strip fields it doesn't recognize.
      // A producer that adds a new persisted field shouldn't lose it
      // just because the validator hasn't been updated yet.
      const input = /** @type {any} */ ({
        screen: 'bible-idx',  // no bookId → home
        customFutureField: 'preserve me',
        nestedObject: { value: 42 },
        anArray: [1, 2, 3],
      });
      const out = _validateTabState(input);

      expect(out.screen).toBe('home');
      expect(out.customFutureField).toBe('preserve me');
      expect(out.nestedObject).toEqual({ value: 42 });
      expect(out.anArray).toEqual([1, 2, 3]);
    });

    it('preserves tabs[] array when coercing top-level screen', () => {
      // useSavedState calls _validateTabState ONCE on the top-level
      // state, then loops s.tabs.forEach(_validateTabState) for each
      // tab. This test checks the top-level call doesn't disturb tabs[].
      const input = {
        screen: 'garden-view',
        tabs: [
          { screen: 'home' },
          { screen: 'matthew-ch', chapterNum: 5, bookId: 'matthew' },
        ],
      };
      const out = _validateTabState({ ...input });

      expect(out.screen).toBe('home');
      expect(out.tabs).toEqual(input.tabs);  // tabs untouched
    });
  });

  // ── Q5.6: tabs[] processing (per-tab validation) ─────────────────
  describe('per-tab validation — every entry in s.tabs[] gets the same rules', () => {
    it('a tab with stale screen + no chapterNum is independently coerced', () => {
      // _validateTabState ITSELF doesn't recurse into tabs[] — that's
      // useSavedState's job (calls forEach). But the validator must
      // work correctly when called per-tab.
      const tab = { screen: 'bible-ch' };  // missing chapterNum
      const out = _validateTabState({ ...tab });
      expect(out.screen).toBe('home');
    });

    it('two tabs in the same array get independently validated', () => {
      const tabs = [
        { screen: 'matthew-ch', chapterNum: 1 },           // valid
        { screen: 'bible-ch' },                            // stale (no chapterNum)
        { screen: 'garden-view' },                         // no page
        { screen: 'journal-viewer', letterId: 'irrelevant' }, // no entry
      ];

      const out = tabs.map(t => _validateTabState({ ...t }));

      expect(out[0].screen).toBe('matthew-ch');   // passed
      expect(out[1].screen).toBe('home');         // coerced
      expect(out[2].screen).toBe('home');         // coerced
      expect(out[3].screen).toBe('journal-home'); // coerced
    });
  });

  // ── Q5.6: useSavedState (the actual hook) ────────────────────────
  describe('useSavedState — load + validate StateStore (vot-state)', () => {
    beforeEach(() => {
      localStorage.clear();
      try { sessionStorage.clear(); } catch (_e) { /* jsdom always has it */ }
      // W2.3b: useSavedState now reads via StateStore. Reset its state
      // machine + force loaded so the hook's sync useMemo read sees the
      // seeded cache without going through async hydration.
      StateStore._resetForTests({ forceLoaded: true });
    });

    it('returns the parsed + validated state from StateStore on mount', () => {
      StateStore._cache = /** @type {any} */ ({
        screen: 'home',
        theme: 'dark',
        tabs: [{ screen: 'home' }],
        settings: { keepScreenOn: true },
      });

      const { result } = renderHook(() => useSavedState());

      expect(result.current.screen).toBe('home');
      expect(result.current.theme).toBe('dark');
      expect(result.current.settings).toEqual({ keepScreenOn: true });
      expect(result.current.tabs).toEqual([{ screen: 'home' }]);
    });

    it('steady-state read: post-hydration, pulls live cache from StateStore (no LS parse)', () => {
      // The production-steady-state path: after first hydration, _cache
      // is populated and useSavedState reads it directly. Seed _cache
      // here (NOT localStorage) so the test exercises the same code
      // path a returning user hits on every boot after their first.
      StateStore._cache = /** @type {any} */ ({
        screen: 'home',
        theme: 'dark',
        settings: { fontStyle: 'modern', historyEnabled: true },
        tabs: [{ screen: 'bible-ch', chapterNum: 1, bookId: 'genesis' }],
      });

      const { result } = renderHook(() => useSavedState());

      expect(result.current.screen).toBe('home');
      expect(result.current.theme).toBe('dark');
      expect(result.current.settings).toEqual({ fontStyle: 'modern', historyEnabled: true });
      expect(result.current.tabs).toEqual([{ screen: 'bible-ch', chapterNum: 1, bookId: 'genesis' }]);
    });

    it('coerces stale screens at BOTH top-level AND inside tabs[]', () => {
      // The critical silent-loss case: a tab persisted on a screen that
      // cannot be drawn again should be coerced to 'home', but
      // its OTHER fields must survive.
      StateStore._cache = /** @type {any} */ ({
        screen: 'garden-view',  // top-level stale
        bookId: 'genesis',
        tabs: [
          { screen: 'matthew-ch', chapterNum: 1 },                       // valid
          { screen: 'garden-view', bookId: 'preserve-me' },              // stale → home
          { screen: 'journal-viewer', letterId: 'preserve-me-too' },     // stale → journal-home
        ],
      });

      const { result } = renderHook(() => useSavedState());

      // Top-level coerced.
      expect(result.current.screen).toBe('home');
      expect(result.current.bookId).toBe('genesis');  // preserved

      // Per-tab coerced.
      expect(result.current.tabs[0].screen).toBe('matthew-ch');
      expect(result.current.tabs[1].screen).toBe('home');
      expect(result.current.tabs[1].bookId).toBe('preserve-me');     // preserved
      expect(result.current.tabs[2].screen).toBe('journal-home');
      expect(result.current.tabs[2].letterId).toBe('preserve-me-too'); // preserved
    });

    it('E4: the crash-recover flag coerces screen + every tab to home, then clears it', () => {
      try {
        sessionStorage.setItem('vot-crash-recover', '1');
        sessionStorage.setItem('vot-crash-count', '2');
        sessionStorage.setItem('vot-crash-first-ms', String(Date.now()));
      } catch (_e) { /* jsdom always has it */ }
      StateStore._cache = /** @type {any} */ ({
        screen: 'bible-ch', chapterNum: 5, bookId: 'genesis',
        tabs: [
          { screen: 'bible-ch', chapterNum: 5, bookId: 'genesis' },
          { screen: 'matthew-ch', chapterNum: 3 },
        ],
      });

      const { result } = renderHook(() => useSavedState());

      // The crashing screen is the persisted one — coerce top-level + every tab.
      expect(result.current.screen).toBe('home');
      expect(result.current.tabs[0].screen).toBe('home');
      expect(result.current.tabs[1].screen).toBe('home');
      // One-shot: the recover flag + counters are consumed.
      expect(sessionStorage.getItem('vot-crash-recover')).toBeNull();
      expect(sessionStorage.getItem('vot-crash-count')).toBeNull();
    });

    it('ov3-mail: Send feedback on the crash panel opens that page on the tab he was on, and says where it crashed', () => {
      sessionStorage.setItem('vot-crash-recover', 'write');
      sessionStorage.setItem('vot-mail-crash', 'TypeError: x');
      StateStore._cache = /** @type {any} */ ({ screen: 'bible-ch', activeTabIdx: 1,
        tabs: [{ screen: 'home' }, { screen: 'bible-ch', chapterNum: 5, bookId: 'genesis' }] });
      const { result } = renderHook(() => useSavedState());
      expect(result.current.tabs.map((/** @type {any} */ t) => t.screen)).toEqual(['home', 'write']);
      expect(sessionStorage.getItem('vot-mail-crash')).toBe('TypeError: x · bible-ch genesis 5');
      sessionStorage.removeItem('vot-mail-crash');
    });

    it('E4: without the recover flag, a valid persisted screen is untouched', () => {
      StateStore._cache = /** @type {any} */ ({
        screen: 'bible-ch', chapterNum: 5, bookId: 'genesis',
        tabs: [{ screen: 'bible-ch', chapterNum: 5, bookId: 'genesis' }],
      });
      const { result } = renderHook(() => useSavedState());
      expect(result.current.screen).toBe('bible-ch');
      expect(result.current.tabs[0].screen).toBe('bible-ch');
    });

    it('returns {} when localStorage is empty', () => {
      const { result } = renderHook(() => useSavedState());
      // _validateTabState gets called on {} — every rule checks
      // s.screen against specific strings, so undefined screen passes
      // all rules through unchanged.
      expect(result.current).toEqual({});
    });

    it('returns {} when localStorage[vot-state] is malformed JSON', () => {
      localStorage.setItem('vot-state', '{not valid json{{');

      const { result } = renderHook(() => useSavedState());

      expect(result.current).toEqual({});
    });

    it('does NOT throw when tabs is not an array (e.g. legacy data)', () => {
      localStorage.setItem('vot-state', JSON.stringify({
        screen: 'home',
        tabs: 'not-an-array',  // legacy data shape
      }));

      // The hook's `if (Array.isArray(s.tabs)) s.tabs.forEach(...)`
      // guard is what makes this safe — verify it works.
      expect(() => renderHook(() => useSavedState())).not.toThrow();
    });

    it('memoizes — calling useSavedState twice in one render returns the same object', () => {
      localStorage.setItem('vot-state', JSON.stringify({ screen: 'home' }));

      const { result, rerender } = renderHook(() => useSavedState());
      const firstResult = result.current;

      rerender();

      // useMemo with [] deps — same object reference across renders.
      expect(result.current).toBe(firstResult);
    });

    // A page a search or a shared link opened keeps its landing in the tab. The app threw the reader back to it on
    // every start, the update's own reload among them, however far they had read since.
    it('a tab read on from its landing opens where it was left; one never opened still lands', () => {
      localStorage.setItem('vot-scrollheal-1', '1');
      const verse = { type: 'verse', verses: [1] }, words = { type: 'excerpt', text: 'the sea', letterId: 'ensign', find: { terms: ['sea'], label: 'sea' } };
      StateStore._cache = /** @type {any} */ ({ screen: 'home', tabs: [
        { screen: 'matthew-ch', bookId: 'matthew', chapterNum: 24, surpriseAnchor: verse, scrollPositions: { 'matthew-24': { y: 6568 } } },
        { screen: 'vot-letter', letterId: 'ensign', surpriseAnchor: words, scrollPositions: { 'letter-ensign': { y: 900 } } },
        { screen: 'bible-ch', bookId: 'john', chapterNum: 3, surpriseAnchor: verse, scrollPositions: {} },
      ] });
      const { result } = renderHook(() => useSavedState());
      expect(result.current.tabs.map((t) => t.surpriseAnchor)).toEqual([{ ...verse, landed: true }, { ...words, landed: true }, verse]);
    });

    it('so does a verse opened from a plan\'s page: its place is kept under the plan, and its own when Search opened it there', () => {
      const verse = { type: 'verse', verses: [16] };
      const day = { sourceScreen: 'reading-plans', destSnapshot: { screen: 'bible-ch', bookId: 'genesis', chapterNum: 16 } };
      const link = { sourceScreen: 'bible-ch', sourceBookId: 'genesis', sourceChapterNum: 16, destSnapshot: { screen: 'bible-ch', bookId: 'john', chapterNum: 3 } };
      const look = { screen: 'bible-ch', bookId: 'john', chapterNum: 3, listId: 'plan:r1:6', listAt: 'genesis:16', surpriseAnchor: verse, fromLetterStack: [day] };
      const side = { ...look, fromLetterStack: [day, link] };
      localStorage.setItem('vot-scrollheal-1', '1');
      StateStore._cache = /** @type {any} */ ({ screen: 'home', tabs: [
        { ...side, scrollPositions: { 'plan:r1:6/side/john-3': { y: 900 } } },
        { ...side, scrollPositions: { 'john-3': { y: 40 } } },
        { ...look, scrollPositions: { 'john-3': { y: 900 } } },
        { ...look, scrollPositions: { 'plan:r1:6/genesis-16': { y: 900 } } },
      ] });
      const { result } = renderHook(() => useSavedState());
      expect(result.current.tabs.map((t) => t.surpriseAnchor)).toEqual([{ ...verse, landed: true }, verse, { ...verse, landed: true }, verse]);
    });

    // ── One-time scroll-memory heal (2026-06-05) ─────────────────────
    // A prior bug let a stale verse surpriseAnchor survive onto WTLB /
    // Blessed / Holy-Days entries, where the scroll-memory effect then
    // early-returned and the content-swap carryover scroll got saved as
    // the entry's "position" — so it restored to the bottom forever. The
    // hook clears every tab's scrollPositions ONCE (flag-gated) so already-
    // corrupted installs start clean; the Effect-3 fix stops new corruption.
    describe('scroll-memory heal (vot-scrollheal-1)', () => {
      it('clears top-level + every tab scrollPositions once, and sets the flag', () => {
        StateStore._cache = /** @type {any} */ ({
          screen: 'home',
          scrollPositions: { 'wtlb-x': { y: 600 } },
          tabs: [
            { screen: 'wtlb-two-entry', letterId: 'a', scrollPositions: { 'wtlb-a': { y: 715 } } },
            { screen: 'home', scrollPositions: { 'letter-b': { y: 40 } } },
          ],
        });

        const { result } = renderHook(() => useSavedState());

        expect(result.current.scrollPositions).toEqual({});
        expect(result.current.tabs[0].scrollPositions).toEqual({});
        expect(result.current.tabs[1].scrollPositions).toEqual({});
        // other fields untouched
        expect(result.current.tabs[0].letterId).toBe('a');
        // flag set so it never re-runs
        expect(localStorage.getItem('vot-scrollheal-1')).toBe('1');
      });

      it('does NOT clear scrollPositions when the heal flag is already set', () => {
        localStorage.setItem('vot-scrollheal-1', '1');
        StateStore._cache = /** @type {any} */ ({
          screen: 'home',
          tabs: [{ screen: 'wtlb-two-entry', letterId: 'a', scrollPositions: { 'wtlb-a': { y: 715 } } }],
        });

        const { result } = renderHook(() => useSavedState());

        // Already healed once — memory persists normally on later boots.
        expect(result.current.tabs[0].scrollPositions).toEqual({ 'wtlb-a': { y: 715 } });
      });
    });
  });
});

/* ── the update reload record (2026-09-11) ──
   usePersistedState writes the union to sessionStorage on the update's reload event
   (see its header: an IDB put issued one call before location.reload() may never land).
   This is the READ side of that record: a fresh one wins over the store, is applied
   through the same validation as any persisted state, and is cleared so a second boot
   never replays it. The mount write in usePersistedState then makes it durable. */
describe('useSavedState — the update reload record is read first, applied, and cleared', () => {
  beforeEach(() => {
    // The same reset as the load suite above, not sessionStorage alone: these tests
    // used to inherit localStorage and the StateStore from whatever ran before, and
    // 'a fresh record wins' passed only when an earlier test had already set the
    // scroll-heal flag (--sequence.shuffle --sequence.seed=1234 ran it first, and the
    // one-time heal wiped the record's scroll positions).
    localStorage.clear();
    sessionStorage.clear();
    StateStore._resetForTests({ forceLoaded: true });
    // Stated, not inherited: an install that can hold an update record ran the
    // June one-time heal long ago. The heal itself has its own tests above.
    localStorage.setItem('vot-scrollheal-1', '1');
  });

  it('a fresh record wins over the store and is consumed', () => {
    StateStore._cache = /** @type {any} */ ({ tabs: [{ screen: 'home' }], activeTabIdx: 0, theme: 'dark' });
    sessionStorage.setItem(RESUME_STATE_KEY, JSON.stringify({ at: Date.now(), state: {
      tabs: [{ screen: 'bible-ch', chapterNum: 5, bookId: 'genesis', scrollPositions: { 'genesis-5': { y: 900, pct: 0.3, anchorKey: 'genesis:5:7', anchorOff: 12 } } }],
      activeTabIdx: 0, theme: 'light',
    } }));
    const { result } = renderHook(() => useSavedState());
    expect(result.current.tabs[0].screen).toBe('bible-ch');
    expect(result.current.tabs[0].scrollPositions['genesis-5']).toEqual({ y: 900, pct: 0.3, anchorKey: 'genesis:5:7', anchorOff: 12 });
    expect(result.current.theme).toBe('light');
    expect(sessionStorage.getItem(RESUME_STATE_KEY), 'consumed on read').toBeNull();
  });

  it('a record older than the max age is ignored and cleared — the store is the truth again', () => {
    StateStore._cache = /** @type {any} */ ({ tabs: [{ screen: 'home' }], activeTabIdx: 0 });
    sessionStorage.setItem(RESUME_STATE_KEY, JSON.stringify({ at: Date.now() - RESUME_STATE_MAX_AGE_MS - 1, state: { tabs: [{ screen: 'bible-ch', chapterNum: 5, bookId: 'genesis' }] } }));
    const { result } = renderHook(() => useSavedState());
    expect(result.current.tabs[0].screen).toBe('home');
    expect(sessionStorage.getItem(RESUME_STATE_KEY)).toBeNull();
  });

  it('the record goes through the same validation as the store (a chapter tab with no chapterNum is coerced home)', () => {
    StateStore._cache = /** @type {any} */ ({ tabs: [{ screen: 'home' }], activeTabIdx: 0 });
    sessionStorage.setItem(RESUME_STATE_KEY, JSON.stringify({ at: Date.now(), state: { tabs: [{ screen: 'bible-ch', bookId: 'genesis' }, { screen: 'matthew-ch', chapterNum: 3 }], activeTabIdx: 1 } }));
    const { result } = renderHook(() => useSavedState());
    expect(result.current.tabs[0].screen, 'Rule 1 applies to the record too').toBe('home');
    expect(result.current.tabs[1].screen).toBe('matthew-ch');
    expect(result.current.activeTabIdx).toBe(1);
  });

  /* Every pagehide now leaves a record (usePersistedState contract 8), so another
     tab's writes can land between this tab's leave and its boot. The record is
     unioned with the store: its session fields win, and no read mark is lost —
     taken whole, the mount write's 3-way merge would read a mark missing from the
     record as a delete. */
  it('the record is unioned with the store: its screen wins, and a read mark only the store holds is kept', () => {
    StateStore._cache = /** @type {any} */ ({
      tabs: [{ screen: 'home' }], activeTabIdx: 0,
      readItems: { 'v1:volume-one:the-wide-path': 1, 'v1:volume-one:christmas': 1 },
      lastReadChapters: { genesis: 3 },
    });
    sessionStorage.setItem(RESUME_STATE_KEY, JSON.stringify({ at: Date.now(), state: {
      tabs: [{ screen: 'answers-home' }], activeTabIdx: 0,
      readItems: { 'v1:volume-one:the-wide-path': 2, 'wtlb:regarding-pride': 1 },
      lastReadChapters: { genesis: 5 },
    } }));
    const { result } = renderHook(() => useSavedState());
    expect(result.current.tabs[0].screen).toBe('answers-home');
    expect(result.current.readItems).toEqual({
      'v1:volume-one:the-wide-path': 2,              // the higher count
      'v1:volume-one:christmas': 1,                  // only the store had it: kept
      'wtlb:regarding-pride': 1,                     // only the record had it: kept
    });
    expect(result.current.lastReadChapters, 'where I was last: the leaving tab').toEqual({ genesis: 5 });
  });

  /* n4-05 (sweep 2): unioned with no ancestor, a read mark cleared in ANOTHER tab
     (gone from the store, still in this tab's record because this tab never learned
     of the clear) came back. The record now carries the union this tab last saw
     land on disk as its base: a key in the base and the record but not the store
     was deleted elsewhere and stays deleted; a key new since the base is kept. */
  it('a read mark another tab cleared stays cleared; one this tab added since its last landed write is kept', () => {
    StateStore._cache = /** @type {any} */ ({
      tabs: [{ screen: 'home' }], activeTabIdx: 0,
      readItems: { 'v1:volume-one:christmas': 1 },                 // the other tab cleared the-wide-path
    });
    sessionStorage.setItem(RESUME_STATE_KEY, JSON.stringify({ at: Date.now(),
      base: { readItems: { 'v1:volume-one:the-wide-path': 1, 'v1:volume-one:christmas': 1 } },
      state: {
        tabs: [{ screen: 'answers-home' }], activeTabIdx: 0,
        readItems: { 'v1:volume-one:the-wide-path': 1, 'v1:volume-one:christmas': 1, 'wtlb:regarding-pride': 1 },
      } }));
    const { result } = renderHook(() => useSavedState());
    expect(result.current.tabs[0].screen, 'session fields: the record still wins').toBe('answers-home');
    expect(result.current.readItems).toEqual({
      'v1:volume-one:christmas': 1,
      'wtlb:regarding-pride': 1,                     // added by this tab since its base: kept though the store lacks it
    });
  });

  it('refuter F1: over a store that did not load (hydration timed out, it serves {}), the base is not used: nothing reads as deleted', () => {
    const gs = vi.spyOn(StateStore, 'getState').mockReturnValue('degraded');
    StateStore._cache = /** @type {any} */ ({});
    sessionStorage.setItem(RESUME_STATE_KEY, JSON.stringify({ at: Date.now(),
      base: { readItems: { a: 1, b: 1, c: 1 } },
      state: { tabs: [{ screen: 'home' }], activeTabIdx: 0, readItems: { a: 1, b: 1, c: 1, d: 1 } } }));
    const { result } = renderHook(() => useSavedState());
    expect(result.current.readItems).toEqual({ a: 1, b: 1, c: 1, d: 1 });
    gs.mockRestore();
  });

  it('a record without a base (an older build left it) unions as before', () => {
    StateStore._cache = /** @type {any} */ ({ tabs: [{ screen: 'home' }], activeTabIdx: 0, readItems: {} });
    sessionStorage.setItem(RESUME_STATE_KEY, JSON.stringify({ at: Date.now(), state: { tabs: [{ screen: 'home' }], activeTabIdx: 0, readItems: { a: 1 } } }));
    const { result } = renderHook(() => useSavedState());
    expect(result.current.readItems).toEqual({ a: 1 });
  });

  it('CONTROL: with no record, the store is what comes back', () => {
    StateStore._cache = /** @type {any} */ ({ tabs: [{ screen: 'matthew-ch', chapterNum: 3 }], activeTabIdx: 0 });
    const { result } = renderHook(() => useSavedState());
    expect(result.current.tabs[0].screen).toBe('matthew-ch');
  });
});

/* W41 (sweep 2026-10-13): when vot-state loads slowly, App mounts once on defaults
   and HydrationGate remounts it when the store lands. That throwaway first mount
   used to spend the one-shot flags: the crash-recover flag (and the crash counters,
   so "Reset to Home" was not offered again) and the scroll-heal flag, neither of
   which had touched the real record. Only a mount over the loaded store consumes them. */
describe('useSavedState — W41: a mount before vot-state loads spends no one-shot flag', () => {
  beforeEach(() => {
    localStorage.clear();
    try { sessionStorage.clear(); } catch (_e) { /* jsdom always has it */ }
    StateStore._resetForTests({ forceLoaded: true });
  });

  it('keeps the crash-recover flag and counters for the loaded mount, which coerces the real record', () => {
    sessionStorage.setItem('vot-crash-recover', '1');
    sessionStorage.setItem('vot-crash-count', '3');
    sessionStorage.setItem('vot-crash-first-ms', String(Date.now()));
    const gs = vi.spyOn(StateStore, 'getState').mockReturnValue('pending');
    StateStore._cache = /** @type {any} */ ({});
    const first = renderHook(() => useSavedState());
    expect(first.result.current.screen).toBe('home');                 // defaults: home anyway
    expect(sessionStorage.getItem('vot-crash-recover')).toBe('1');
    expect(sessionStorage.getItem('vot-crash-count')).toBe('3');
    gs.mockRestore();
    // the store lands; the remount reads the crashing screen
    StateStore._cache = /** @type {any} */ ({ screen: 'bible-ch', bookId: 'genesis', chapterNum: 5,
      tabs: [{ screen: 'bible-ch', bookId: 'genesis', chapterNum: 5 }] });
    const second = renderHook(() => useSavedState());
    expect(second.result.current.screen).toBe('home');
    expect(second.result.current.tabs[0].screen).toBe('home');
    expect(sessionStorage.getItem('vot-crash-recover')).toBeNull();
    expect(sessionStorage.getItem('vot-crash-count')).toBeNull();
  });

  it('leaves the scroll heal to the loaded mount, which heals the real record', () => {
    const gs = vi.spyOn(StateStore, 'getState').mockReturnValue('degraded');
    StateStore._cache = /** @type {any} */ ({});
    renderHook(() => useSavedState());
    expect(localStorage.getItem('vot-scrollheal-1')).toBeNull();
    gs.mockRestore();
    StateStore._cache = /** @type {any} */ ({ screen: 'home',
      tabs: [{ screen: 'wtlb-two-entry', letterId: 'a', scrollPositions: { 'wtlb-a': { y: 715 } } }] });
    const { result } = renderHook(() => useSavedState());
    expect(result.current.tabs[0].scrollPositions).toEqual({});
    expect(localStorage.getItem('vot-scrollheal-1')).toBe('1');
  });
});
