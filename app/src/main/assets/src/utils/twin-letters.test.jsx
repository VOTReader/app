// @ts-nocheck: the bundles' free globals stand in, with the real stores, letters, screen and paint behind them
/* A letter that The Holy Days gather from a volume is one letter. Three of them have another id there: "Do This in Remembrance of
   Me", "I Am The Passover and The Lamb, The New Covenant with Men" and "Walking in the Footsteps of The Messiah’s Passion".
   What a reader made in one copy was not to be seen in the other (12-27). */
import { describe, it, expect, beforeAll, beforeEach, afterAll, afterEach, vi } from 'vitest';
import { render, cleanup, act, fireEvent, screen } from '@testing-library/react';
import * as ReactDOM from 'react-dom';
import { readFileSync } from 'node:fs';
import * as twinLetters from './twin-letters.js';
import { twinKeys } from './reading-order.js';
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

vi.mock('../ui/components/ReadAlongHighlight.jsx', () => ({ ReadAlongHighlight: () => null }));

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
  it('are these three, and no other', () => {
    const id = (k) => k.slice(k.indexOf(':') + 1), two = [...twinKeys()].map((p) => p.map(id)).filter(([a, b]) => a !== b);
    expect(two.sort()).toEqual(PAIRS.flatMap(([a, , b]) => [[a, b], [b, a]]).sort());
    for (const [a, , b] of PAIRS) expect([twinLetters.page('letter:' + a), twinLetters.page('letter:' + b)]).toEqual(['letter:' + b, 'letter:' + a]);
    for (const k of ['letter:unleavened', 'wtlb:do-this-in-remembrance', 'bible:john:3']) expect(twinLetters.page(k), k).toBe('');
  });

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

  it('a letter with one name, a verse and a study note have no other copy, and a mark on them is the mark itself', () => {
    const m = { id: 'a', start: 0, end: 4, text: 'Thus' };
    for (const k of ['letter:unleavened:0', 'bible:john:3:16', 'study:matthew-16:18-s0', null]) {
      expect(twinLetters.blocks(k)).toEqual([]);
      expect(twinLetters.links(k)).toBe(null);
      expect(twinLetters.mark(m, k, 'study:matthew-16:panel-s0')).toEqual([m]);
    }
  });

  it('while the volume is on its way nothing is looked for, and then it is', () => {
    delete g.LETTERS;
    expect(twinLetters.blocks('letter:do-this-in-remembrance-of-me:1')).toEqual([]);
    g.LETTERS = LETTERS;
    expect(twinLetters.blocks('letter:do-this-in-remembrance-of-me:1')).toEqual([1, 2, 3].map((n) => 'letter:do-this-in-remembrance:' + n));
  });
});

describe('a highlight', () => {
  it.each([
    ...PAIRS.map(([a, , b]) => ['made in The Holy Days', a, b]), ...PAIRS.map(([a, , b]) => ['made in its volume', b, a]),
  ])('%s (%s) is on the same words in %s, and what is kept is as it was', (_where, one, two) => {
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

  it('over what is two paragraphs in the volume is on both, and one kept on both is on the one', () => {
    open('do-this-in-remembrance-of-me');
    highlight('g', find('when in doubt, ask.\nAnd concerning the rites'));
    open('do-this-in-remembrance');
    expect(painted()).toEqual(['when in doubt, ask.', 'And concerning the rites']);
    AnnotationStore.removeGroup('g');
    highlight('h', find('when in doubt, ask.', 'And concerning the rites'));
    open('do-this-in-remembrance-of-me');
    expect(painted()).toEqual(['when in doubt, ask.And concerning the rites']);
  });

  it('over two verses of a poem that The Holy Days have as two poems', () => {
    open('i-am-the-passover');
    highlight('g', find('Death has passed over you!...\nTherefore eat, drink'));
    open('i-am-the-passover-and-the-lamb-the-new-covenant-with-men');
    expect(painted()).toEqual(['Death has passed over you!...', 'Therefore eat, drink']);
  });

  it('on words that stand in the letter more than once is on the same ones', () => {
    open('i-am-the-passover');
    const el = blocks()[1], v = chromeAwareView(el), nth = [...v.text.matchAll(/drink/g)].map((m) => m.index);
    expect(nth.length).toBeGreaterThan(2);
    highlight('g', [{ key: keyOf(el), start: v.at[nth[2]], end: v.at[nth[2]] + 5, text: 'drink' }]);
    const before = (b) => { const r = document.createRange(); r.setStart(b, 0); r.setEndBefore(b.querySelector('mark')); return r.toString().match(/drink/g).length; };
    paint();
    expect(before(el)).toBe(2);
    open('i-am-the-passover-and-the-lamb-the-new-covenant-with-men');
    expect(before(blocks()[0])).toBe(2);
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

  it('after an edit put words before it is on its own words in both', () => {
    open('do-this-in-remembrance');
    const [at] = find('Yet I tell you the truth');
    highlight('g', [{ ...at, start: at.start + 9, end: at.end + 9 }]);
    open('do-this-in-remembrance-of-me');
    expect(painted()).toEqual(['Yet I tell you the truth']);
  });

  it('whose words an edit took out is a dotted line in both', () => {
    open('do-this-in-remembrance');
    highlight('g', find('Yet I tell you the truth'), { text: 'Words no longer here at all' });
    paint();
    expect(document.querySelectorAll('mark.hl-approx').length).toBe(1);
    open('do-this-in-remembrance-of-me');
    expect(document.querySelectorAll('mark.hl-approx').length).toBe(1);
  });

  it('with a note has the note’s sign once, and it opens that note', () => {
    open('do-this-in-remembrance-of-me');
    highlight('g', find('when in doubt, ask.\nAnd concerning the rites'));
    NoteStore.set('g', { color: 'pink', body: 'mine', fullText: 'x', keys: ['letter:do-this-in-remembrance-of-me:1'] });
    open('do-this-in-remembrance');
    const signs = document.querySelectorAll('.hl-note-icon');
    expect(signs.length).toBe(1);
    expect(keyOf(signs[0].parentElement.closest('[data-hl-key]'))).toBe('letter:do-this-in-remembrance:2');
    window.__openNote = vi.fn();
    signs[0].click();
    expect(window.__openNote).toHaveBeenCalledWith('g');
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
    act(() => { at('pointerdown'); });
    await act(async () => { at('pointerup'); await new Promise((done) => setTimeout(done, 250)); });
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

  it('gives it another color, and Undo gives the first one back where it was', async () => {
    highlight('g', find(RITES));
    open('do-this-in-remembrance');
    await choose(RITES);
    click(document.querySelector('.sel-color-btn[data-color="green"]'));
    expect(colors()).toEqual([[], [], ['green']]);
    click(document.querySelector('#vot-toast-mark-added .vot-undo-btn'));
    expect(colors()).toEqual([['pink'], [], []]);
  });

  it('puts a note on that highlight, where it is kept', async () => {
    highlight('g', find(RITES));
    open('do-this-in-remembrance');
    await choose(RITES);
    click([...document.querySelectorAll('.sel-action-btn')].find((b) => b.textContent === 'Note'));
    expect(colors()).toEqual([['pink'], [], []]);
    expect(NoteStore.get('g')).toMatchObject({ color: 'pink', fullText: RITES, keys: [HD] });
  });

  it('chosen with words of the paragraph before, it is given back once', async () => {
    highlight('g', find(RITES));
    open('do-this-in-remembrance');
    await choose('when in doubt, ask.', RITES);
    click(document.querySelector('.sel-color-btn[data-color="green"]'));
    expect(colors()).toEqual([[], ['green'], ['green']]);
    click(document.querySelector('#vot-toast-mark-added .vot-undo-btn'));
    expect(colors()).toEqual([['pink'], [], []]);
  });

  it('a color on the part of it that is in one paragraph takes nothing from the rest', async () => {
    highlight('g', find('when in doubt, ask.\n' + RITES));
    open('do-this-in-remembrance');
    await choose(RITES);
    click(document.querySelector('.sel-color-btn[data-color="green"]'));
    expect(colors()).toEqual([['pink'], [], ['green']]);
    paint();
    expect(painted()).toEqual(['when in doubt, ask.', RITES]);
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
  const HD = 'letter:do-this-in-remembrance-of-me:1', V1 = 'letter:do-this-in-remembrance:1', V2 = 'letter:do-this-in-remembrance:2';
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

  it('to words of the volume, kept in the key, and one to a whole paragraph', () => {
    open('do-this-in-remembrance');
    const [{ start, end }] = find('consider their meaning');
    LinkStore.add({ id: 'l', created: 1, source: john, target: { type: 'letter', key: V2 + ':' + start + '-' + end, label: 'Do This in Remembrance of Me' } });
    LinkStore.add({ id: 'm', created: 2, source: john, target: { type: 'letter', key: 'letter:do-this-in-remembrance:4', label: 'Do This in Remembrance of Me' } });
    open('do-this-in-remembrance-of-me');
    expect(signs()).toEqual([[HD, 'r meaning'], ['letter:do-this-in-remembrance-of-me:3', 'enant7...']]);
  });

  it('from words that stand in two paragraphs of the volume has its sign after the last of them, and only there', () => {
    open('do-this-in-remembrance-of-me');
    LinkStore.add({ id: 'l', created: 1, source: { type: 'holy-days', label: 'x', ...find('when in doubt, ask.\nAnd concerning the rites')[0] }, target: john });
    open('do-this-in-remembrance');
    expect(signs()).toEqual([[V2, 'the rites']]);
  });

  it('from several paragraphs, which keeps the first one’s key and all the words, has a sign in the other copy', () => {
    LinkStore.add({ id: 'l', created: 1, source: { type: 'letter', key: V1, start: 0, end: 0, text: 'ask.\nAnd concerning the rites', label: 'x' }, target: john });
    open('do-this-in-remembrance-of-me');
    expect(signs()).toEqual([[HD, 'the rites']]);
  });

  it('between the two copies of one paragraph is one link there', () => {
    const at = (key) => ({ type: 'letter', key, start: 0, end: 3, text: 'And', label: 'x' });
    LinkStore.add({ id: 'l', created: 1, source: at(V2), target: { ...at(HD), start: undefined, end: undefined, text: '' } });
    expect(twinLetters.links(V2).map((l) => l.id)).toEqual(['l']);
    expect(twinLetters.links(HD).map((l) => l.id)).toEqual(['l']);
  });
});
