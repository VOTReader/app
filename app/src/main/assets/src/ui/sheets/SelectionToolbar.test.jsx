// @ts-nocheck -- the real stores on the classic globals
/* Chosen words: what a color, Remove, Undo, Note, Link, Copy and Listen make of them. One mark never lies on its like, no color
   loses a note, and Undo gives back exactly what was there. */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { render, cleanup, act, fireEvent } from '@testing-library/react';
import * as ReactDOM from 'react-dom';
import { SelectionToolbar } from './SelectionToolbar.jsx';
import { ConfirmStrip } from '../components/ConfirmStrip.jsx';
import { linesFrom } from '../components/VerseLines.jsx';
import { AnnotationStore } from '../../stores/annotation-store.js';
import { NoteStore } from '../../stores/note-store.js';
import { HighlightableText, snapSelectionRange, applyDOMHighlights } from '../../renderer/annotation-engine.jsx';
import { marksWholeVerse } from '../../utils/whole-verse.js';
import { _resetToasts } from '../../utils/toast.js';
import { control, box, memoryDisk } from '../test-utils.js';

const YELLOW = /yellow/i, GREEN = /green/i, PINK = /pink/i, UNDERLINE = /underline/i, REMOVE = /^(remove|clear)|color-clear/i, YES = /^yes/i, UNDO = /undo/i;
const NOTE = /^note$/i, LINK = /^link$/i, COPY = /^copy$/i, LISTEN = /listen/i;
const V = {
  14: 'And as Moses lifted up the serpent in the wilderness, even so must the Son of man be lifted up,',
  15: 'That whosoever believeth in him should not perish, but have eternal life.',
  16: 'For God so loved the world, that he gave his only begotten Son, that whosoever believeth in him should not perish, but have everlasting life.',
  17: 'For God sent not his Son into the world to condemn the world; but that the world through him might be saved.',
};
const [K14, K15, K16, K17] = [14, 15, 16, 17].map((n) => 'bible:john:3:' + n), long = (key) => V[key.split(':')[3]].length;
const G = {
  ReactDOM, ConfirmStrip, AnnotationStore, HighlightStore: AnnotationStore, NoteStore, HL_COLORS: ['yellow', 'green', 'pink'], snapSelectionRange, marksWholeVerse,
  _bookTitle: () => 'John', StateStore: { get: () => ({ settings: { translation: 'kjv' } }) }, TRANSLATION_OPTIONS: [{ id: 'kjv', label: 'KJV' }],
};
const real = window.getSelection;
let note, link, made;

beforeEach(() => {
  vi.restoreAllMocks(); memoryDisk(); vi.useFakeTimers();
  made = 0; note = vi.fn(); link = vi.fn();
  Object.assign(globalThis, G, { hlId: () => 'new' + ++made });
  localStorage.clear(); modalRegistry._reset(); _resetToasts();
  for (const s of [AnnotationStore, NoteStore]) s._resetForTests({ forceLoaded: true });
  Range.prototype.getBoundingClientRect = () => ({ left: 10, top: 100, right: 60, bottom: 120, width: 50, height: 20 });
});
afterEach(() => {
  cleanup(); vi.useRealTimers(); window.getSelection = real; document.body.innerHTML = '';
  delete window.__votListenFrom; delete Range.prototype.getBoundingClientRect;
  for (const k of [...Object.keys(G), 'hlId']) delete globalThis[k];
});

const bar = () => <SelectionToolbar onLinkRequest={link} onNoteRequest={note} />;
const open = (verses = V, { bible = undefined, chapter = 'john:3', lines = undefined } = {}) => render(<><div className="screen-scroll" data-translation={bible}><div className="verses-block">
  {Object.entries(verses).map(([n, t]) => <span key={n} id={'v-' + n} className="verse"><span className="verse-num">{n}</span><HighlightableText text={t} hlKey={`bible:${chapter}:${n}`} lines={lines} /> </span>)}
</div></div>{bar()}</>);
const openText = (html) => { render(<><div className="screen-scroll" dangerouslySetInnerHTML={{ __html: html }} />{bar()}</>); applyDOMHighlights(); };
const para = (key, html, more = '') => `<p data-hl-key="${key}" data-hl-dom="true" ${more}>${html}</p>`;

const block = (key) => document.querySelector(`[data-hl-key="${key}"]`);
/** Where its n-th sign stands, whatever marks it lies in. */
function at(el, n) {
  const w = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
  for (let t = w.nextNode(); t; n -= t.length, t = w.nextNode()) if (n <= t.length) return [t, n];
  throw new Error('no such place in ' + el.textContent);
}
/** These words are chosen, and held: the toolbar rises. */
function hold(r) {
  window.getSelection = () => ({
    isCollapsed: false, rangeCount: 1, getRangeAt: () => r, removeAllRanges() {}, addRange() {}, toString: () => r.toString(),
    anchorNode: r.startContainer, anchorOffset: r.startOffset, focusNode: r.endContainer, focusOffset: r.endOffset,
  });
  const el = r.startContainer, ev = new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: 5, clientY: 100 });
  act(() => { (el.nodeType === 3 ? el.parentElement : el).dispatchEvent(ev); });
  return ev;
}
function range(start, end) { const r = document.createRange(); r.setStart(...start); r.setEnd(...end); return r; }
const choose = (from, to = from, a = 0, z = block(to).textContent.length) => hold(range(at(block(from), a), at(block(to), z)));
const chooseWords = (key, words) => { const i = block(key).textContent.indexOf(words); choose(key, key, i, i + words.length); };
/** A finger's tap: as it lands, the phone lets go of the chosen words. */
function press(words) {
  const el = control(words);
  fireEvent.pointerDown(el);
  window.getSelection = () => ({ isCollapsed: true, rangeCount: 0, getRangeAt() { throw new Error('IndexSizeError'); }, removeAllRanges() {}, addRange() {}, toString: () => '', focusNode: null, focusOffset: 0 });
  act(() => { document.dispatchEvent(new Event('selectionchange')); });
  fireEvent.pointerUp(el); fireEvent.click(el);
  act(() => { vi.advanceTimersByTime(400); });   // the toolbar rests after each
}

const mark = (groupId, color, on, more = {}) => act(() => on.forEach(([key, start = 0, end = long(key), text = V[key.split(':')[3]].slice(start, end)], i) => AnnotationStore.add(key,
  { id: groupId + i, groupId, kind: 'highlight', color, start, end, text, created: 1000, ...more })));
const noteOn = (groupId, key, color = 'yellow') => act(() => NoteStore.set(groupId, { color, body: 'mine', fullText: 'the words', keys: [key] }));
const colors = (...keys) => keys.map((k) => AnnotationStore.get(k).map((a) => a.color).join());
const spans = (groupId) => AnnotationStore.getByGroup(groupId).map((s) => [s.key, s.ann.start, s.ann.end]).sort();
const every = () => Object.values(AnnotationStore.all()).flat();
/** What is stored, without the time of its last change. */
const now = () => [every().map(({ updated: _u, ...m }) => m).sort((a, b) => (a.id < b.id ? -1 : 1)), Object.values(NoteStore.all()).map(({ updated: _u, ...n }) => n)];

describe('a color', () => {
  it('goes on the words that were chosen, one mark over three verses', () => {
    open();
    choose(K15, K17, 5, 7);
    press(YELLOW);
    expect(spans('new1')).toEqual([[K15, 5, long(K15)], [K16, 0, long(K16)], [K17, 0, 7]]);   // (the stop between two of them too)
    expect(every().map((a) => a.color)).toEqual(['yellow', 'yellow', 'yellow']);
  });

  it.each([
    ['two lines stay two', 'Every word that proceeds<br>From the mouth of The Lord', 11, 38, ['that proceeds\nFrom the mouth']],
    ['a footnote’s number is none of its words', 'as it is written.<span class="fn-ref">2</span> Therefore', 9, 28, ['written. Therefore']],
    ['a dash alone is nothing to mark', 'He said — and the crowd went away.', 7, 10, []],
  ])('%s', (_what, html, a, z, words) => {
    openText(para('letter:x:1', html));
    choose('letter:x:1', 'letter:x:1', a, z);
    press(YELLOW);
    expect(every().map((m) => m.text)).toEqual(words);
  });

  it('a whole verse says so, and in which Bible; words that stand in it twice keep the verse, to be told apart in another', () => {
    const verse = 'Every tree that beareth not fruit, and every branch that beareth fruit.';
    open({ 16: verse }, { bible: 'kjv' });
    for (const words of [verse, 'fruit', 'branch']) { chooseWords(K16, words); press(YELLOW); }
    expect(every().map((a) => [a.text, a.whole, a.bible, a.verse])).toEqual([[verse, 'kjv', undefined, undefined], ['fruit', undefined, 'kjv', verse], ['branch', undefined, 'kjv', undefined]]);
  });

  it('on all of the page, leaves the next page beside it alone', () => {
    open();
    const next = document.createElement('div');
    next.setAttribute('inert', ''); next.className = 'pager-peek';
    next.innerHTML = '<span data-hl-key="bible:john:4:1">When therefore the Lord knew</span>';
    document.body.appendChild(next);
    hold(range([document.body, 0], [document.body, document.body.childNodes.length]));
    press(YELLOW);
    expect(Object.keys(AnnotationStore.all()).sort()).toEqual([K14, K15, K16, K17]);
  });
});

/* A finger on a verse chooses it. */
it('a tap on a psalm’s first verse chooses the verse, not the title over it', () => {
  window.getSelection = real;
  open({ 1: PSALM }, { chapter: 'psalms:23', lines: linesFrom('TA18A25', 1, PSALM, true) });
  const on = block(P1).lastElementChild, touch = { pointerType: 'touch', isPrimary: true, clientX: 50, clientY: 50 };
  fireEvent.pointerDown(on, touch); fireEvent.pointerUp(on, touch); fireEvent.click(on, { detail: 1, clientX: 50, clientY: 50 });
  act(() => { vi.advanceTimersByTime(600); });
  press(GREEN);
  expect(every().map((a) => a.text)).toEqual([PSALM.slice(TITLE.length + 1)]);
});

/* However the mark was kept: by this version or an old one, in this Bible or another, at this place of its words or their other one. */
const TITLE = 'A Psalm of David.', PSALM = TITLE + ' The LORD is my shepherd; I shall not want.', P1 = 'bible:psalms:23:1';
const LETTER = 'To be absent from the body is to be present with The Lord', L1 = 'letter:death-and-awakening:0';
const STUDY = 'The word "church" is a translation', HERE = 'study:matthew-16:panel-s0', THERE = 'study:matthew-16:18-s0';
describe.each([
  ['a whole verse', () => open(), [K16], () => choose(K16)],
  ['a verse kept without its period', () => open(), [K16, 0, long(K16) - 1], () => choose(K16)],
  ['a verse that ends in a comma', () => open(), [K14, 0, long(K14) - 1], () => choose(K14)],
  ['a verse in the words of another Bible', () => open(), [K16, 0, 41, 'For God loved the world so that He gave..'], () => choose(K16), { whole: 1 }],
  ['a psalm’s first verse, its title too', () => open({ 1: PSALM }, { chapter: 'psalms:23', lines: linesFrom('TA18A25', 1, PSALM, true) }), [P1, 0, PSALM.length, PSALM], () => choose(P1, P1, TITLE.length + 1)],
  ['words up to a footnote’s number', () => openText(para(L1, LETTER + '<sup class="fn-ref">1</sup>')), [L1, 36, LETTER.length + 1, 'present with The Lord'], () => choose(L1, L1, 36, LETTER.length)],
  ['a study note, at its other place', () => openText(para(HERE, STUDY, `data-hl-also="${THERE}"`)), [THERE, 0, STUDY.length, STUDY], () => choose(HERE)],
])('%s that has a mark', (_what, show, on, pick, more) => {
  beforeEach(() => { mark('old', 'yellow', [on], more); show(); pick(); });

  it('another color takes its place, a third takes that one’s, and Undo gives the old one back', () => {
    const was = now();
    press(GREEN);
    expect(every().map((a) => a.color)).toEqual(['green']);
    press(UNDO);
    expect(now()).toEqual(was);
    for (const c of [GREEN, PINK]) { pick(); press(c); }
    expect(every().map((a) => a.color)).toEqual(['pink']);
  });

  it('with a note on it, the color changes where it is and the note stays', () => {
    noteOn('old', on[0]);
    const was = now();
    press(GREEN);
    expect(every().map((a) => [a.groupId, a.color])).toEqual([['old', 'green']]);
    expect(NoteStore.get('old')).toMatchObject({ body: 'mine', color: 'green' });
    press(UNDO);
    expect(now()).toEqual(was);
  });

  it('Note goes on that mark', () => {
    press(NOTE);
    expect(note.mock.calls[0][0]).toBe('old');
    expect(every()).toHaveLength(1);
  });

  it('Remove takes it off, with the note on it, and Undo brings both back', () => {
    noteOn('old', on[0]);
    const was = now();
    press(REMOVE);
    expect(every()).toHaveLength(1);
    press(YES);
    expect([every(), NoteStore.get('old')]).toEqual([[], null]);
    press(UNDO);
    expect(now()).toEqual(was);
  });
});

describe('marks that are wider or narrower than the words chosen', () => {
  const three = () => mark('three', 'green', [[K15], [K16], [K17]]);

  it('a color over more than a noted mark goes beside it', () => {
    mark('old', 'pink', [[K16]]); noteOn('old', K16);
    open();
    choose(K15, K17);
    press(YELLOW);
    expect(colors(K15, K16, K17)).toEqual(['yellow', 'pink,yellow', 'yellow']);
    expect([spans('old'), NoteStore.get('old').body]).toEqual([[[K16, 0, long(K16)]], 'mine']);
  });

  it('a color on one verse of a noted mark leaves that mark and its note whole', () => {
    three(); noteOn('three', K15);
    open();
    choose(K16);
    press(PINK);
    expect(colors(K15, K16, K17)).toEqual(['green', 'green,pink', 'green']);
    expect(NoteStore.get('three').body).toBe('mine');
  });

  it('a color, or Remove, on one verse of a mark without a note takes that verse, and Undo makes it one mark again', () => {
    three();
    open();
    const was = now();
    choose(K16); press(PINK);
    expect(colors(K15, K16, K17)).toEqual(['green', 'pink', 'green']);
    press(UNDO);
    expect(now()).toEqual(was);
    choose(K16); press(REMOVE); press(YES);
    expect(colors(K15, K16, K17)).toEqual(['green', '', 'green']);
    press(UNDO);
    expect(now()).toEqual(was);
  });

  it('a noted mark and a plain one on the same words: the note takes the color, the plain one goes, and Undo gives both back', () => {
    mark('plain', 'pink', [[K16]], { created: 900 }); mark('old', 'yellow', [[K16]]); noteOn('old', K16);
    open();
    const was = now();
    choose(K16); press(UNDERLINE); press(GREEN);
    expect(every().map((a) => [a.groupId, a.color])).toEqual([['old', 'green']]);
    press(UNDO);
    expect(now()).toEqual(was);
  });

  it('a color on the verse leaves the words another Bible has marked in it, and their note', () => {
    mark('some', 'green', [[K16, 90, 107, 'should not perish']]);
    open();
    choose(K16); press(NOTE);
    expect(NoteStore.get('some')).toBeNull();
    choose(K16); press(PINK);
    expect(spans('some')).toEqual([[K16, 90, 107]]);
  });
});

describe('Remove', () => {
  it('takes the color over a verse; the marks and the note under it are there again', () => {
    mark('words', 'pink', [[K16, 0, 24]], { created: 900 }); mark('old', 'green', [[K16, 26, 60]]); noteOn('old', K16);
    mark('over', 'yellow', [[K16]], { created: 2000 });
    open();
    choose(K16); press(REMOVE); press(YES);
    expect(colors(K16)).toEqual(['pink,green']);
    expect(NoteStore.get('old').body).toBe('mine');
  });

  it('on several verses takes what each has, the notes too, and nothing beside the words chosen', () => {
    mark('far', 'pink', [[K15, 0, 4]]); noteOn('far', K15);
    mark('a', 'yellow', [[K16]]); mark('b', 'green', [[K17, 0, 20]]); noteOn('b', K17);
    open();
    const was = now();
    choose(K15, K17, 20); press(REMOVE); press(YES);
    expect(colors(K15, K16, K17)).toEqual(['pink', '', '']);
    expect([NoteStore.get('far').body, NoteStore.get('b')]).toEqual(['mine', null]);
    press(UNDO);
    expect(now()).toEqual(was);
  });

  it('takes a second one an old version left on the same words', () => {
    mark('a', 'yellow', [[K16]], { created: 900 }); mark('b', 'green', [[K16]]);
    open();
    choose(K16); press(REMOVE); press(YES);
    expect(every()).toEqual([]);
  });
});

describe('Note over three verses', () => {
  it.each([['one word', [[K16, 11, 16]]], ['two of them', [[K15], [K16]]]])('is not filed on a mark that has %s: it gets its own on all the words', (_what, on) => {
    mark('old', 'yellow', on);
    open();
    choose(K15, K17, 5, 7); press(NOTE);
    const [[gid, , fresh]] = note.mock.calls;
    expect([fresh, spans(gid)]).toEqual([true, [[K15, 5, long(K15)], [K16, 0, long(K16)], [K17, 0, 7]]]);
    expect([...NoteStore.get(gid).keys].sort()).toEqual([K15, K16, K17]);
    expect(NoteStore.get('old')).toBeNull();
  });

  it('goes on a mark that has them all, and the mark keeps its color', () => {
    mark('old', 'pink', [[K15], [K16], [K17]]);
    open();
    choose(K15, K17, 5, 7); press(NOTE);
    expect(note.mock.calls[0]).toEqual(['old', expect.anything(), false]);
    expect(colors(K15, K16, K17)).toEqual(['pink', 'pink', 'pink']);
  });
});

describe('Link', () => {
  const P = 'wtlb:poem:1', line = 'Wait on the Lord<br>and be of good courage', all = (r, p) => r.selectNodeContents(p);
  it.each([
    ['a whole paragraph', '<span>first</span><span> second</span>', all, 0, 12, 'first second'],
    ['a paragraph three clicks choose: its end is the next one’s start', 'In the beginning <em>God</em> created.', (r, p) => { r.setStart(p.firstChild, 0); r.setEnd(p.nextElementSibling, 0); }, 0, 29, 'In the beginning God created.'],
    ['a line to its break', line, (r, p) => { r.setStart(p, 0); r.setEnd(p, 1); }, 0, 16, 'Wait on the Lord'],
    ['a line from its break', line, (r, p) => { r.setStart(p, 1); r.setEnd(p, 3); }, 16, 38, 'and be of good courage'],
    ['two lines', line, all, 0, 38, 'Wait on the Lord and be of good courage'],
    ['words up to a link’s sign', 'I am coming quickly<span class="inline-link-icon"><svg></svg></span>, and My reward', (r, p) => { r.setStart(p.firstChild, 0); r.setEnd(p, 1); }, 0, 19, 'I am coming quickly'],
  ])('%s', (_what, html, pick, start, end, text) => {
    openText(para(P, html) + para('wtlb:poem:2', 'The next one.'));
    const r = document.createRange();
    pick(r, block(P));
    hold(r);
    press(LINK);
    expect(link).toHaveBeenCalledWith(expect.objectContaining({ hlKey: P, start, end, text }));
  });

  it('verses are one passage with all their words; a letter’s paragraphs begin at the first', () => {
    open();
    choose(K15, K17, 5, 7); press(LINK);
    expect(link.mock.calls[0][0]).toMatchObject({ hlKey: 'bible:john:3:15-17', start: 5, text: [V[15].slice(5), V[16], 'For God'].join(' ') });
    cleanup();
    openText(para('letter:a:1', 'this age of men.') + para('letter:a:2', 'Peoples of the earth, hear.'));
    choose('letter:a:1', 'letter:a:2', 5, 7); press(LINK);
    expect(link.mock.calls[1][0]).toMatchObject({ hlKey: 'letter:a:1', start: 5, end: 16, text: 'age of men. Peoples' });
  });
});

describe('Copy, and Listen from here', () => {
  const number = (n, to = 0) => [document.querySelector(`#v-${n} .verse-num`).firstChild, to], words = (n, to) => at(block('bible:john:3:' + n), to);
  let copied, started;
  beforeEach(() => {
    copied = []; started = vi.fn(() => true);
    Object.defineProperty(navigator, 'clipboard', { value: { writeText: async (t) => { copied.push(t); } }, configurable: true });
    window.__votListenFrom = { has: () => true, start: started };
    return () => { delete navigator.clipboard; };
  });

  it('a passage is copied a verse to a line, with its numbers and where it stands', () => {
    open();
    hold(range(number(15), words(17, long(K17)))); press(COPY);
    expect(copied).toEqual([`"15 ${V[15]}\n16 ${V[16]}\n17 ${V[17]}"\n\nJohn 3:15-17`]);
  });

  it.each([
    ['a number alone is its verse', () => [number(16), number(16, 2)], 'John 3:16', 16, 0],
    ['from a number into the next verse', () => [number(16), words(17, 10)], 'John 3:16-17', 16, 0],
    ['to a number stops before its verse', () => [words(15, 5), number(17, 1)], 'John 3:15-16', 15, 5],
    ['from the space behind a verse begins at the next', () => [[document.querySelector('#v-15').lastChild, 0], words(16, 12)], 'John 3:16', 16, 0],
  ])('%s', (_what, ends, ref, verse, from) => {
    open();
    expect(hold(range(...ends())).defaultPrevented, 'not the browser’s own menu').toBe(true);
    press(COPY);
    expect(copied[0].split('\n').pop()).toBe(ref);
    hold(range(...ends())); press(LISTEN);
    expect(started).toHaveBeenCalledWith('bible:john:3:' + verse, from);
  });

  it('on an iPhone a tap over the chosen words gives the page no click: the sheet’s button there is pressed all the same, and once', () => {
    let newer = false;
    vi.stubGlobal('CSS', { supports: (/** @type {string} */ p) => p === '-webkit-touch-callout' || (newer && p === 'anchor-name') });
    open();
    let inLift = 0;
    const tap = (/** @type {number} */ y) => {
      const el = control(COPY), finger = { clientX: 30, clientY: y };
      inLift = 0;
      el.addEventListener('click', () => { inLift++; });
      fireEvent.touchStart(el, { touches: [finger], changedTouches: [finger] });
      const left = fireEvent.touchEnd(el, { touches: [], changedTouches: [finger] });
      const then = inLift;
      act(() => { vi.advanceTimersByTime(400); });
      expect(inLift, 'nothing a moment later: a field opened then gets no keyboard').toBe(then);
      return left;
    };
    choose(K16);
    expect(tap(110), 'not the phone’s own menu, nor a click of its own').toBe(false);
    expect(inLift).toBe(1);
    expect(copied).toEqual([`"${V[16]}"\n\nJohn 3:16`]);
    choose(K16);
    expect(tap(400), 'clear of the words the phone clicks by itself').toBe(true);
    newer = true; choose(K16);
    expect(tap(110), 'and from iOS 26 on over them too').toBe(true);
    expect(copied.length).toBe(1);
    vi.unstubAllGlobals();
  });

  it('refused by the browser, the words stay on the screen to be taken by hand', async () => {
    navigator.clipboard.writeText = () => Promise.reject(Object.assign(new Error('Write permission denied.'), { name: 'NotAllowedError' }));
    open();
    choose(K16); press(COPY);
    await act(async () => { await vi.advanceTimersByTimeAsync(10); });
    expect(box().value).toContain(V[16]);
  });
});
