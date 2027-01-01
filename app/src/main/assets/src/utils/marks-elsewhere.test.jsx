// @ts-nocheck
/* A mark seen where it was not made: the other copy of a letter, another Bible. */
import { describe, it, expect, beforeAll, beforeEach, afterAll, afterEach, vi } from 'vitest';
import { render, cleanup, act, fireEvent, screen } from '@testing-library/react';
import * as ReactDOM from 'react-dom';
import { readFileSync } from 'node:fs';
import * as twinLetters from './twin-letters.js';
import { AudioPlayer } from './audio-player.js';
import { _resetToasts } from './toast.js';
import { LetterView } from '../ui/screens/LetterView.jsx';
import { LibraryNav } from '../ui/components/LibraryNav.jsx';
import { LinkCard } from '../ui/components/LinkCard.jsx';
import { Segments } from '../ui/components/Segments.jsx';
import { ChapterBookmarkBtn } from '../ui/components/ChapterBookmarkBtn.jsx';
import { LinkSidebar } from '../ui/sheets/LinkSidebar.jsx';
import { SelectionToolbar } from '../ui/sheets/SelectionToolbar.jsx';
import { applyDOMHighlights, applyNoteIcons } from '../renderer/annotation-engine.jsx';
import { chromeAwareView, viewText } from '../renderer/anchor-view.js';
import { applyDOMLinks } from '../renderer/dom-links.js';
import { AnnotationStore } from '../stores/annotation-store.js';
import { NoteStore } from '../stores/note-store.js';
import { BookmarkStore, bkmId } from '../stores/bookmark-store.js';
import { LinkStore } from '../stores/link-store.js';
import { IDBAdapter } from '../stores/idb-adapter.js';
import { placeOnPage, verseToKeep } from './verse-beside.js';

vi.mock('../ui/components/ReadAlongHighlight.jsx', () => ({ ReadAlongHighlight: () => null }));

describe('a letter that stands twice', () => {
  const g = /** @type {any} */ (globalThis), STORES = { AnnotationStore, NoteStore, BookmarkStore, LinkStore };
  const data = (file, name) => new Function(readFileSync('app/src/main/assets/src/data/' + file, 'utf8') + ';return ' + name)();
  const HOLY_DAYS = data('holy-days.js', 'HOLY_DAYS'), LETTERS = data('volume-two.js', 'LETTERS'), LETTERS_V4 = data('volume-four.js', 'LETTERS_V4');
  const GLOBALS = { twinLetters, HOLY_DAYS, LETTERS, LETTERS_V4, ...STORES, bkmId, ReactDOM, LibraryNav, LinkCard, Segments, SheetHandle: () => null,
    ScreenLayout: ({ children }) => <div className="screen-scroll">{children}</div>, StickyChapterNav: () => null, HomeBtn: () => null, NavButtons: () => null,
    StaticSubtree: ({ children }) => <>{children}</>, useMarkAsRead: () => {}, useModalRegistry: () => {}, useFocusTrap: () => ({ current: null }),
    resolveVerseText: () => '', bookCategory: () => 'New Testament', NotebookStore: undefined, HL_COLORS: ['yellow', 'green', 'pink'], hlId: () => 'new',
    snapSelectionRange: (_c, _t, start, end) => ({ start, end }), ConfirmStrip: ({ onConfirm }) => <button className="yes" onClick={onConfirm} /> };

  /** The three, each as [The Holy Days' id, its volume's letters, its id there]. */
  const PAIRS = [
    ['walking-in-the-footsteps-of-the-messiahs-passion', LETTERS_V4, 'walking-in-the-footsteps-of-the-messiah-s-passion'],
    ['do-this-in-remembrance-of-me', LETTERS, 'do-this-in-remembrance'],
    ['i-am-the-passover-and-the-lamb-the-new-covenant-with-men', LETTERS, 'i-am-the-passover'],
  ];
  const letter = (id) => [...HOLY_DAYS, ...LETTERS, ...LETTERS_V4].find((l) => l.id === id);
  /** The letter's page, with the reader's marks on it. */
  function open(id) {
    cleanup();
    render(<LetterView letter={{ ...letter(id), prevLetter: null, nextLetter: null }} volKey="two" theme="dark" markAsReadEnabled={false} onNavigate={() => {}} onHome={() => {}} />);
    paint();
  }
  const paint = () => { applyDOMHighlights(); applyDOMLinks(); applyNoteIcons(); };
  const blocks = () => [...document.querySelectorAll('[data-hl-key][data-hl-dom]')];
  const keyOf = (el) => el.getAttribute('data-hl-key');
  /** The words' place on the page: each block they stand in, with their offsets there. `words` holds one part for each block. */
  const find = (...words) => words.map((text) => {
    const el = blocks().find((b) => chromeAwareView(b).text.includes(text)), view = chromeAwareView(el), i = view.text.indexOf(text);
    return { key: keyOf(el), start: view.at[i], end: view.at[i + text.length - 1] + 1, text };
  });
  /** A highlight on these words of the open page, as the selection's menu keeps it. */
  const highlight = (gid, places, more = {}) => places.forEach(({ key, ...at }, i) => AnnotationStore.add(key, { id: gid + i, groupId: gid, kind: 'highlight', color: 'pink', created: 1000, ...at, ...more }));
  /** What the page has highlighted, block by block. */
  const painted = () => blocks().map((b) => [...b.querySelectorAll('mark')].filter((m) => !m.parentElement.closest('mark')).map((m) => m.textContent).join('')).filter(Boolean);

  let audio;
  beforeAll(() => { audio = { hasAudio: AudioPlayer.hasAudio, prewarm: AudioPlayer.prewarm }; AudioPlayer.hasAudio = () => false; AudioPlayer.prewarm = () => {}; });
  afterAll(() => { Object.assign(AudioPlayer, audio); });
  beforeEach(() => {
    vi.spyOn(IDBAdapter, 'get').mockResolvedValue(undefined);
    vi.spyOn(IDBAdapter, 'put').mockResolvedValue(undefined);
    localStorage.clear();
    Object.values(STORES).forEach((s) => s._resetForTests({ forceLoaded: true }));
    Object.assign(g, GLOBALS);
    window.navHandoff = { peek: () => null, clear: () => {} };
  });
  afterEach(() => {
    cleanup(); _resetToasts(); vi.restoreAllMocks();
    Object.keys(GLOBALS).forEach((k) => { delete g[k]; });
    ['navHandoff', '__openNote', '__openLinkSidebar', '__openBookmarkPopover'].forEach((k) => { delete g[k]; });
  });

  describe('the letters with two names', () => {
    it.each(PAIRS.flatMap(([a, , b]) => [[a, b], [b, a]]))('every word of %s stands on the same word of %s, in the same order', (one, two) => {
      open(one);
      const words = blocks().flatMap((b) => { const v = chromeAwareView(b); return [...v.text.matchAll(/\S+/g)].map((m) => ({ key: keyOf(b), start: v.at[m.index], end: v.at[m.index + m[0].length - 1] + 1, text: m[0] })); });
      open(two);
      const views = Object.fromEntries(blocks().map((b) => [keyOf(b), chromeAwareView(b)])), order = Object.keys(views), wrong = [];
      let last = [-1, 0];
      for (const w of words) {
        const there = twinLetters.blocks(w.key).flatMap((key) => twinLetters.mark(w, w.key, key).map((m) => ({ ...m, key })));
        const at = there[0] && [order.indexOf(there[0].key), there[0].start];
        if (there.length !== 1 || viewText(views[there[0].key], there[0].start, there[0].end) !== w.text || at[0] < last[0] || (at[0] === last[0] && at[1] < last[1])) wrong.push(w);
        else last = [at[0], there[0].end];
      }
      expect(wrong).toEqual([]);
      expect(words.length).toBe(order.flatMap((k) => views[k].text.match(/\S+/g)).length);
    });
  });

  describe('a highlight', () => {
    it.each([['made in The Holy Days', PAIRS[0][0], PAIRS[0][2]], ['made in its volume', PAIRS[1][2], PAIRS[1][0]]])('%s (%s) is on the same words in %s, and what is kept is as it was', (_where, one, two) => {
      open(one);
      const words = blocks().map((b) => chromeAwareView(b).text.match(/\S+ \S+ \S+/)[0]);
      words.forEach((w, i) => highlight('g' + i, find(w)));
      const kept = JSON.stringify(AnnotationStore.all());
      paint();
      const here = painted().join('');
      open(two);
      expect(painted().join('')).toBe(here);
      expect(JSON.stringify(AnnotationStore.all())).toBe(kept);
    });

    it('whose words an edit changed is followed in both', () => {
      open('do-this-in-remembrance');
      highlight('g', find('Yet I tell you the truth'), { text: 'Yet I told you the truth' });
      paint();
      const here = painted();
      expect(here).toEqual(['Yet I tell you the truth']);
      open('do-this-in-remembrance-of-me');
      expect(painted()).toEqual(here);
    });
  });

  describe('the selection’s menu on the other copy', () => {
    const V1 = 'letter:do-this-in-remembrance:1', V2 = 'letter:do-this-in-remembrance:2', HD = 'letter:do-this-in-remembrance-of-me:1';
    const RITES = 'And concerning the rites', real = window.getSelection;
    const colors = () => [HD, V1, V2].map((k) => AnnotationStore.get(k).map((h) => h.color));
    const click = (el) => act(() => { el.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true })); });
    afterEach(() => { window.getSelection = real; });
    /** The reader's words chosen in the volume's copy, to the end of `last` in a paragraph after it, and the menu up. */
    async function choose(words, last = words) {
      render(<SelectionToolbar onLinkRequest={() => {}} onNoteRequest={() => {}} />);
      const [from, to] = find(words, last), block = ({ key }) => blocks().find((b) => keyOf(b) === key), el = block(from), r = document.createRange();
      const spot = (at, off) => { const w = document.createTreeWalker(block(at), NodeFilter.SHOW_TEXT); let n; while ((n = w.nextNode())) { if (off <= n.length) return [n, off]; off -= n.length; } };
      r.setStart(...spot(from, from.start)); r.setEnd(...spot(to, to.end));
      r.getBoundingClientRect = () => ({ left: 0, top: 100, right: 80, bottom: 116, width: 80, height: 16 });
      window.getSelection = () => ({ isCollapsed: false, rangeCount: 1, getRangeAt: () => r, removeAllRanges: () => {}, toString: () => r.toString(), focusNode: r.endContainer, focusOffset: r.endOffset });
      const at = (type) => el.dispatchEvent(new MouseEvent(type, { bubbles: true, cancelable: true, clientX: 5, clientY: 5 }));
      vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
      act(() => { at('pointerdown'); });
      await act(async () => { at('pointerup'); await vi.advanceTimersByTimeAsync(250); });
      vi.useRealTimers();
    }

    beforeEach(() => { open('do-this-in-remembrance-of-me'); });

    it('lights its color, takes it off, and Undo puts it back where it was', async () => {
      highlight('g', find(RITES));
      open('do-this-in-remembrance');
      await choose(RITES);
      expect([...document.querySelectorAll('.sel-color-btn[aria-checked="true"]')].map((b) => b.getAttribute('data-color'))).toEqual(['pink']);
      click(document.querySelector('.sel-color-clear')); click(document.querySelector('.yes'));
      expect(colors()).toEqual([[], [], []]);
      click(document.querySelector('#vot-toast-mark-removed .vot-undo-btn'));
      expect(colors()).toEqual([['pink'], [], []]);
    });
  });

  describe('a bookmark', () => {
    const [one, , two] = PAIRS[1];
    const ribbon = (id) => { cleanup(); render(<ChapterBookmarkBtn chapterBookmark={{ hlKey: 'letter:' + id, label: letter(id).title }} />); };
    it.each([['The Holy Days', one, two], ['its volume', two, one]])('made in %s is lit in the other copy, and opens there', (_where, made, other) => {
      window.__openBookmarkPopover = vi.fn();
      ribbon(made);
      fireEvent.click(screen.getByRole('button', { name: 'Bookmark' }));
      const [kept] = BookmarkStore.records();
      expect(kept.hlKey).toBe('letter:' + made);
      ribbon(other);
      fireEvent.click(screen.getByRole('button', { name: 'Open bookmark options' }));
      expect(window.__openBookmarkPopover).toHaveBeenCalledWith(kept.id);
      expect(BookmarkStore.records()).toEqual([kept]);
      act(() => { BookmarkStore.remove(kept.id); });
      expect(screen.getByRole('button', { name: 'Bookmark' })).toBeTruthy();
    });
    it('two an earlier version made, one in each copy, both stay, and each copy opens its own', () => {
      window.__openBookmarkPopover = vi.fn();
      BookmarkStore.replaceAll([{ id: 'hd', hlKey: 'letter:' + one + ':1', label: 'a', created: 1, updated: 1 }, { id: 'v', hlKey: 'letter:' + two, label: 'b', created: 2, updated: 2 }]);
      for (const [id, bkm] of [[one, 'hd'], [two, 'v']]) { ribbon(id); fireEvent.click(screen.getByRole('button', { name: 'Open bookmark options' })); expect(window.__openBookmarkPopover).toHaveBeenLastCalledWith(bkm); }
      expect(BookmarkStore.all()).toHaveLength(2);
    });
  });

  describe('a link', () => {
    const HD = 'letter:do-this-in-remembrance-of-me:1', V2 = 'letter:do-this-in-remembrance:2';
    const john = { type: 'bible', key: 'bible:john:3:16', label: 'John 3:16', bookId: 'john', chapter: 3, verse: 16, text: 'For God so loved the world' };
    const signs = () => [...document.querySelectorAll('.inline-link-icon')].map((i) => { const b = i.closest('[data-hl-key]'), r = document.createRange(); r.setStart(b, 0); r.setEndBefore(i); return [keyOf(b), r.toString().slice(-9)]; });

    it('from words of one copy has its sign after the same words of the other, and stands under "Links here" there', () => {
      open('do-this-in-remembrance-of-me');
      const [{ key, start, end, text }] = find('And concerning the rites');
      LinkStore.add({ id: 'l', created: 1, source: { type: 'holy-days', key, start, end, text, label: 'Do This in Remembrance of Me' }, target: john });
      paint();
      expect(signs()).toEqual([[HD, 'the rites']]);
      open('do-this-in-remembrance');
      expect(signs()).toEqual([[V2, 'the rites']]);
      window.__openLinkSidebar = vi.fn();
      document.querySelector('.inline-link-icon').click();
      expect(window.__openLinkSidebar).toHaveBeenCalledWith(V2);
      render(<LinkSidebar hlKey={V2} onClose={() => {}} onNavigate={() => {}} />);
      expect(document.querySelector('.link-card-direction').textContent + ' ' + document.querySelector('.link-card-ref').textContent).toBe('To John 3:16');
      expect(LinkStore.all()[0].source.key).toBe(HD);
    });
  });
});

describe('in another Bible', () => {
  const BIBLES = {
    nkjv: {
      'john:4:9': 'Then the woman of Samaria said to Him, “How is it that You, being a Jew, ask a drink from me, a Samaritan woman?” For Jews have no dealings with Samaritans.',
      'revelation:6:1': 'Now I saw when the Lamb opened one of the seals; and I heard one of the four living creatures saying with a voice like thunder, “Come and see.”',
      'exodus:13:22': 'He did not take away the pillar of cloud by day or the pillar of fire by night from before the people.',
      'luke:24:48': 'And you are witnesses of these things.',
    },
    web: {
      'john:4:9': 'The Samaritan woman therefore said to him, “How is it that you, being a Jew, ask for a drink from me, a Samaritan woman?” (For Jews have no dealings with Samaritans.)',
      'exodus:13:22': 'the pillar of cloud by day, and the pillar of fire by night, didn’t depart from before the people.',
      'luke:24:48': 'You are witnesses of these things.',
    },
    kjv: { 'revelation:6:1': 'And I saw when the Lamb opened one of the seals, and I heard, as it were the noise of thunder, one of the four beasts saying, Come and see.' },
  };
  const verse = (code, key) => BIBLES[code][key];
  const HAD = window.BOOKS;
  const nkjvHolds = (...keys) => {
    window.BOOKS = {};
    for (const key of keys) {
      const [id, chapter, n] = key.split(':');
      window.BOOKS[id] = { id, title: id, chapters: [{ num: +chapter, sections: [{ verses: [{ n: +n, text: verse('nkjv', key) }] }] }] };
    }
  };
  /** The words around the mark's place, the mark in brackets. */
  const shown = (code, key, ann) => {
    const text = verse(code, key), at = placeOnPage(text, ann, 'bible:' + key, code);
    return at && text.slice(Math.max(0, at.start - 12), at.start) + '[' + text.slice(at.start, at.end) + ']' + text.slice(at.end, at.end + 12);
  };
  /** A mark on the n-th of the same words. */
  const marked = (code, key, words, n, more = {}) => {
    let start = -1;
    for (let i = 0; i <= n; i++) start = verse(code, key).indexOf(words, start + 1);
    expect(start, key + ' has “' + words + '”').toBeGreaterThan(-1);
    return { start, end: start + words.length, text: words, ...more };
  };

  beforeAll(() => nkjvHolds('john:4:9', 'revelation:6:1', 'exodus:13:22'));
  afterAll(() => { window.BOOKS = HAD; });

  describe('words that repeat in their verse, in another Bible', () => {
    it('the mark is on the ones he marked, not on the nearest', () => {
      expect(shown('web', 'john:4:9', marked('nkjv', 'john:4:9', 'Samaritan', 0))).toBe(' from me, a [Samaritan] woman?” (Fo');
      const beasts = marked('nkjv', 'revelation:6:1', 'one of the', 1), pillar = marked('nkjv', 'exodus:13:22', 'the pillar of', 0);
      expect(shown('kjv', 'revelation:6:1', beasts)).toContain('[one of the] four beasts');
      expect(shown('kjv', 'revelation:6:1', marked('nkjv', 'revelation:6:1', 'one of the', 0))).toContain('[one of the] seals');
      expect(shown('web', 'exodus:13:22', pillar)).toContain('[the pillar of] cloud');
      expect(shown('web', 'exodus:13:22', marked('nkjv', 'exodus:13:22', 'the pillar of', 1))).toContain('[the pillar of] fire');
    });

    it('a mark made in another Bible goes by the verse it kept; one that did not, by the nearest words', () => {
      const his = marked('web', 'john:4:9', 'Samaritan', 1, { bible: 'web' });
      expect(verseToKeep('web', verse('web', 'john:4:9'), 'Samaritan')).toBe(verse('web', 'john:4:9'));
      expect(shown('nkjv', 'john:4:9', { ...his, verse: verse('web', 'john:4:9') })).toBe(' from me, a [Samaritan] woman?” For');
      expect(shown('nkjv', 'john:4:9', his)).not.toBe(null);
    });

    it('a verse marked whole is whole where the Bible on the page has a word more', () => {
      const his = verse('web', 'luke:24:48'), mark = { start: 0, end: his.length, text: his }, here = verse('nkjv', 'luke:24:48');
      expect(here).toBe('And you are witnesses of these things.');
      const place = (text, more, page) => placeOnPage(text, { ...mark, ...more }, 'bible:luke:24:48', page);
      expect(place(here, { whole: 'web' }, 'nkjv'), 'nowhere in particular: the engine draws the whole of it').toBe(null);
      expect(place(his, { whole: 'web' }, 'web')).toMatchObject({ start: 0, end: his.length });
      expect(place(here, { bible: 'web' }, 'nkjv'), 'words of a verse stay those words').toMatchObject({ start: 4, end: here.length });
      // a psalm's title is before the verse, in the Bible he marked it in too
      expect(placeOnPage('A Psalm of David. The LORD is my shepherd', { start: 18, end: 41, text: 'The LORD is my shepherd', whole: 'nkjv' }, 'bible:psalms:23:1', 'nkjv')).toMatchObject({ start: 18 });
    });
  });
});
