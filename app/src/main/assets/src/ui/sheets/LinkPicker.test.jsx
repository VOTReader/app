// @ts-nocheck -- the real stores on the classic globals
/* A link: the verses or words he chose are what it keeps, in the place the reader's own page counts by. */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { render, cleanup, act, fireEvent } from '@testing-library/react';
import { LinkPicker } from './LinkPicker.jsx';
import { VersePickerScreen } from './VersePickerScreen.jsx';
import { LetterExcerptPickerScreen } from './LetterExcerptPickerScreen.jsx';
import { snapSelectionRange } from '../../renderer/annotation-engine.jsx';
import { LinkStore, persistLink } from '../../stores/link-store.js';
import { buildSourceEndpoint } from '../../utils/nav-index.js';
import { segmentsDomText } from '../../utils/segment-dom-text.js';
import { control, controls, tap, write, settle, memoryDisk } from '../test-utils.js';

const THESE = /these words|^link to/i, CHOSEN = /these words/i, WHOLE = /whole letter/i, UNDO = /^undo/i, DONE = /^done$/i;
const LAMP = ['Thy word is a lamp unto my feet.', 'In the beginning.', 'A lamp shines here.', 'Also a lamp in four.', 'five', 'six', 'seven', 'eight', 'nine', 'The last lamp of all.'];
const entry = { title: 'The Wide Path', blocks: [] };
const G = {
  LinkStore, persistLink, buildSourceEndpoint, snapSelectionRange, _matthew: () => null, findEntryContext: () => ({ entry }),
  _allBooks: () => ({ genesis: { title: 'Genesis', chapters: [{ num: 1, verses: LAMP.map((text, i) => ({ n: i + 1, text })) }] } }),
  StateStore: { get: () => ({ settings: {} }) }, buildNavTree: () => ({ bibleBooks: [], matthewChapters: [], collections: [], studies: [] }), contentDocToNavItem: () => null,
  RecentNavStore: { list: () => [], add() {} }, navItemToEndpoint: () => null,
};
const FROM = { sourceKey: 'bible:john:3:16', sourceLabel: 'John 3:16', sourceStart: undefined, sourceEnd: undefined, sourceText: '' };
const real = window.getSelection;
let closed;

beforeEach(() => {
  vi.restoreAllMocks(); memoryDisk();
  Object.assign(globalThis, G);
  localStorage.clear(); modalRegistry._reset(); LinkStore._resetForTests({ forceLoaded: true });
  closed = vi.fn();
});
afterEach(() => { cleanup(); vi.useRealTimers(); window.getSelection = real; for (const k of Object.keys(G)) delete globalThis[k]; });

const made = () => LinkStore.all().map((l) => l.target);
const changed = () => { act(() => { document.dispatchEvent(new Event('selectionchange')); }); act(() => { vi.advanceTimersByTime(200); }); };
/** He drags from one place to another. @param {[Node, number]} start @param {[Node, number]} end */
function drag(start, end) {
  const r = document.createRange(); r.setStart(...start); r.setEnd(...end);
  window.getSelection = () => ({ isCollapsed: false, rangeCount: 1, getRangeAt: () => r, removeAllRanges() {}, toString: () => r.toString(), anchorNode: r.startContainer });
  changed();
}
/** The words are let go: by a tap in the text, or by the browser as a button takes the focus. */
function letGo(on) {
  window.getSelection = () => ({ isCollapsed: true, rangeCount: on ? 1 : 0, getRangeAt: () => ({ startContainer: on, startOffset: 0, toString: () => '' }), removeAllRanges() {}, toString: () => '', anchorNode: on || null });
  changed();
}

describe('the verses of a link', () => {
  const verse = (n) => document.querySelector(`[data-verse="${n}"]`), words = (n) => verse(n).lastElementChild, text = (n) => words(n).firstChild;
  const open = (asked = {}) => { vi.useFakeTimers(); render(<VersePickerScreen {...FROM} onClose={closed} refineRequest={{ target: { type: 'bible', bookId: 'genesis', chapter: 1, label: 'Genesis 1', key: 'bible:genesis:1', ...asked }, item: { title: 'Genesis' } }} />); };
  const number = (n) => fireEvent.click(verse(n).firstElementChild);

  it.each([
    ['a tap on its number', () => number(2), 'bible:genesis:1:2', LAMP[1]],
    ['a tap on its words', () => fireEvent.click(words(2)), 'bible:genesis:1:2', LAMP[1]],
    ['taps on 2 and 4', () => { number(2); number(4); }, 'bible:genesis:1:2-4', LAMP.slice(1, 4).join(' ')],
    ['taps on 4 and 2', () => { number(4); number(2); }, 'bible:genesis:1:2-4', LAMP.slice(1, 4).join(' ')],
    ['a drag over all of one', () => drag([text(1), 0], [text(1), LAMP[0].length]), 'bible:genesis:1:1', LAMP[0]],
    ['a drag from its middle past its end', () => drag([text(1), 14], [verse(2), 0]), 'bible:genesis:1:1:14-32', 'lamp unto my feet.'],
    ['with some verses filtered out, a drag over the gap: what he saw before it', () => { write('lamp'); drag([text(4), 0], [text(10), 8]); }, 'bible:genesis:1:4', LAMP[3]],
  ])('%s', (_how, pick, key, said) => {
    open();
    pick();
    tap(THESE);
    expect(made()).toEqual([expect.objectContaining({ key, text: said })]);
    expect(closed).toHaveBeenCalled();
  });

  it('a verse that was asked for is chosen as it opens', () => {
    open({ verse: 4, label: 'Genesis 1:4', key: 'bible:genesis:1:4' });
    tap(THESE);
    expect(made()).toEqual([expect.objectContaining({ key: 'bible:genesis:1:4', text: LAMP[3] })]);
  });

  it('words chosen and then half filtered away are not linked unseen', () => {
    open();
    drag([text(3), 2], [text(10), 8]);
    write('lamp');
    fireEvent.click(document.querySelector('.picker-footer button'));
    expect(made()).toEqual([]);
  });
});

describe('the words of a letter', () => {
  const t = (v) => ({ t: 'text', v });
  const PARA = [
    { t: 'bold-italic', v: 'Thus says The Lord:' }, t('Behold, by their fruits you shall know them.'), { t: 'fn', v: '2' }, t('And was I speaking only of the false? ('),
    { t: 'letter-link', label: '"Grafted In"' }, t(')'), { t: 'italic', v: '({{ref:1 John 1:9}})' }, t('Turn from it. Walk with Me.'),
  ];
  const block = (key) => document.querySelector(`[data-block-key="${key}"]`);
  const place = (key, words, after = 0) => { const n = [...block(key).childNodes].find((x) => x.nodeType === 3 && x.nodeValue.includes(words)); return [n, n.nodeValue.indexOf(words) + after]; };
  const open = (blocks, asked = {}) => {
    vi.useFakeTimers(); entry.blocks = blocks;
    render(<LetterExcerptPickerScreen {...FROM} onClose={closed} refineRequest={{ target: { type: 'letter', letterId: 'the-wide-path', key: 'letter:the-wide-path', collection: 'Volume Two' }, item: { label: 'The Wide Path' }, ...asked }} />);
  };
  /** The words on the page a stored key counts to. */
  const onThePage = (key, segments) => { const [, a, z] = /:(\d+)-(\d+)$/.exec(key); return segmentsDomText(segments).slice(a, z); };

  it('dragged over a footnote, behind a link and a verse: kept where the page counts them, without the number', () => {
    open([{ type: 'heading', text: 'A heading' }, { type: 'para', segments: PARA }]);
    for (const [from, to, said, drawn] of [['know', 'And was I', 'know them. And was I', 'know them.2 And was I'], ['Turn', 'from it', 'Turn from it.', 'Turn from it.']]) {
      drag(place(1, from), place(1, to, to.length));
      tap(THESE);
      const target = made().at(-1);
      expect(target).toMatchObject({ key: expect.stringMatching(/^letter:the-wide-path:1:\d+-\d+$/), text: said });
      expect(onThePage(target.key, PARA)).toBe(drawn);
    }
  });

  it.each([['a tap in the text', true], ['the phone’s own bar over them', false]])('words let go by %s are not offered any more: it is the whole letter', (_how, tapped) => {
    open([{ type: 'para', segments: PARA }]);
    act(() => { document.querySelector('button').focus(); });   // as the screen opens, a button of its own has the focus
    drag(place(0, 'know'), place(0, 'And was', 7));
    expect(controls(CHOSEN)).toHaveLength(1);
    letGo(tapped ? block(0).firstChild : null);
    expect(controls(CHOSEN)).toHaveLength(0);
    tap(WHOLE);
    expect(made()).toEqual([expect.objectContaining({ key: 'letter:the-wide-path' })]);
  });

  it('words the browser lets go of as the button is pressed are still what it links', () => {
    open([{ type: 'para', segments: PARA }]);
    drag(place(0, 'Turn'), place(0, 'from it', 7));
    fireEvent.pointerDown(control(THESE)); act(() => { control(THESE).focus(); });
    letGo(null);
    tap(THESE);
    expect(made()).toEqual([expect.objectContaining({ text: 'Turn from it.' })]);
  });

  it('opened from a search, the sentence found is chosen: one tap links it', () => {
    const found = [t('Behold, they are scattered.'), { t: 'fn', v: '2' }, t('Carried away by every wind, they fall. For a day.')];
    open([{ type: 'para', segments: [t('Hear My words.')] }, { type: 'para', segments: found }], { place: { text: 'Carried away by every wind, they fall. For', terms: ['carried', 'wind'], query: 'carried away by evry wind' } });
    tap(THESE);
    expect(made()).toEqual([expect.objectContaining({ text: 'Carried away by every wind, they fall.' })]);
    expect(onThePage(made()[0].key, found)).toBe('Carried away by every wind, they fall.');
  });

  it('a paragraph of a study’s prophecy has the key its page gives it', () => {
    const one = (v) => ({ type: 'para', segments: [t(v)] });
    open([{ type: 'prophecy-group', label: 'The Lamb', intro: [one('In this verse.')], ot: { label: 'Would be', blocks: [one('God will provide.')] }, nt: { label: 'Is', blocks: [one('Behold!')] } }], { target: { type: 'study-letter', key: 'letter:more-ch8:0:intro:0' } });
    fireEvent.click(block('0:ot:0'));
    tap(THESE);
    expect(made()).toEqual([expect.objectContaining({ key: 'letter:more-ch8:0:ot:0:0-17' })]);
  });
});

describe('the sheet a link is made in', () => {
  const open = (props) => render(<LinkPicker {...FROM} onClose={closed} onRequestRefine={() => {}} onLinkCreated={() => {}} lastCreatedLink={null} mode={null} onPickTarget={null} {...props} />);
  const link = (created) => { const l = { id: 'l', source: { key: 'bible:john:3:16' }, target: { key: 'bible:genesis:1:1', label: 'Genesis 1:1' }, created }; LinkStore.add(l); return l; };

  it('Undo takes back the link just made, not one he had before; closing keeps it', () => {
    for (const [age, way, left] of [[1000, UNDO, 0], [-86400000, UNDO, 1], [1000, DONE, 1]]) {
      LinkStore.replaceAll([]);
      open({ lastCreatedLink: link(Date.now() + age) });
      tap(way);
      expect(LinkStore.all()).toHaveLength(left);
      cleanup();
    }
  });

  it('a letter that is not on the phone yet is linked at its first paragraph once it is, not at a guess', async () => {
    let land, here = false;
    const letter = { kind: 'letter', letterId: 'l1', label: 'First Letter', title: 'First Letter', collection: 'Volume One' }, picked = vi.fn();
    Object.assign(globalThis, {
      RecentNavStore: { list: () => [letter], add() {} }, navItemToEndpoint: () => (here ? { type: 'letter', key: 'letter:l1:7' } : null),
      __loadVotCorpus: () => new Promise((done) => { land = () => { here = true; done(); }; }),
    });
    open({ mode: 'card', onPickTarget: picked });
    tap(/first letter/i);
    expect(picked).not.toHaveBeenCalled();
    land();
    await settle();
    expect(picked).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ key: 'letter:l1:7' }), letter);
    delete globalThis.__loadVotCorpus;
  });
});
