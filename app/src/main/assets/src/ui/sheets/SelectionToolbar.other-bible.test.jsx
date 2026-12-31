/* A verse marked in one Bible and read in another (2026-12-24). The page keeps the mark on the verse: whole where the whole verse
   was marked, else a dotted line under it (annotation-engine.jsx). The sheet goes by where the mark stands on this page: a tap opens
   the verse with the mark's color lit and Remove. Another color goes to a mark on the whole verse itself, whose words stay those of
   the Bible they were marked in; a dotted line stands for some of the words, so a color or a note for the verse is a mark beside it. */

import 'fake-indexeddb/auto';
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { render, cleanup, act, fireEvent, screen, within } from '@testing-library/react';
import { SelectionToolbar } from './SelectionToolbar.jsx';
import { AnnotationStore } from '../../stores/annotation-store.js';
import { NoteStore } from '../../stores/note-store.js';
import { HighlightableText, snapSelectionRange } from '../../renderer/annotation-engine.jsx';
import { marksWholeVerse } from '../../utils/whole-verse.js';

const KJV = 'For God so loved the world, that he gave his only begotten Son.';
const KEY = 'bible:john:3:16';
const g = /** @type {any} */ (globalThis);
const NAMES = ['HL_COLORS', 'HighlightStore', 'AnnotationStore', 'NoteStore', 'hlId', 'snapSelectionRange', 'marksWholeVerse', 'ConfirmStrip', 'modalRegistry', 'StateStore'];

const V17 = 'For God sent not his Son into the world.', V18 = 'He that believeth on him is not condemned.';
const Page = ({ edition = undefined, first = KJV }) => (
  <>
    <div className="screen-scroll" data-translation={edition}><div className="verses-block">
      {[first, V17, V18].map((text, i) => <span key={i} className="verse"><span className="verse-num">{16 + i} </span><HighlightableText text={text} hlKey={'bible:john:3:' + (16 + i)} /> </span>)}
    </div></div>
    <SelectionToolbar onLinkRequest={() => {}} onNoteRequest={() => {}} />
  </>
);
const block = (key = KEY) => /** @type {HTMLElement} */ (document.querySelector('[data-hl-key="' + key + '"]'));
const sheet = () => /** @type {HTMLElement} */ (screen.getByRole('toolbar'));
const kept = (key = KEY) => AnnotationStore.get(key).map((a) => [a.id, a.kind, a.color, a.start, a.end, a.text]);
const drawn = () => [...new Set([...block().querySelectorAll('mark')].map((m) => m.className.match(/hl-(yellow|green|pink)|hl-approx|hl-whole/g)).map((c) => (c || []).join(' ')))];
const all = (/** @type {{ start: number, end: number, text: string }} */ m) => [m.start, m.end, m.text];
const lit = () => within(sheet()).getAllByRole('radio', { checked: true }).map((e) => e.getAttribute('aria-label'));
const press = (/** @type {string} */ role, /** @type {string} */ n) => act(() => { fireEvent.click(within(sheet()).getByRole(role, { name: n })); vi.advanceTimersByTime(400); });

function tap(/** @type {Element} */ el) {
  act(() => {
    for (const type of ['pointerdown', 'pointerup']) {
      const ev = new MouseEvent(type, { bubbles: true, cancelable: true, clientX: 50, clientY: 50 });
      Object.defineProperty(ev, 'pointerType', { value: 'touch' }); Object.defineProperty(ev, 'isPrimary', { value: true });
      el.dispatchEvent(ev);
    }
    el.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, detail: 1, clientX: 50, clientY: 50 }));
  });
  act(() => { vi.advanceTimersByTime(600); });
}
const hold = (/** @type {string} */ word) => {
  const walk = document.createTreeWalker(block(), NodeFilter.SHOW_TEXT), r = document.createRange();
  let t; while ((t = /** @type {Text} */ (walk.nextNode())) && !t.data.includes(word)) { /* on */ }
  r.setStart(/** @type {Text} */ (t), /** @type {Text} */ (t).data.indexOf(word)); r.setEnd(/** @type {Text} */ (t), /** @type {Text} */ (t).data.indexOf(word) + word.length);
  act(() => { const s = /** @type {Selection} */ (window.getSelection()); s.removeAllRanges(); s.addRange(r); block().dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true })); vi.advanceTimersByTime(600); });
};
const add = (/** @type {any} */ a) => act(() => { AnnotationStore.add(KEY, { groupId: a.id, kind: 'highlight', created: 1, ...a }); });
const SOME = { id: 'some', color: 'green', start: 90, end: 107, text: 'should not perish' };
const WHOLE = { id: 'whole', color: 'green', start: 0, end: 41, text: 'For God loved the world so that He gave..', whole: 1 };

beforeEach(() => {
  localStorage.clear();
  AnnotationStore.replaceAll({}); NoteStore.replaceAll({});
  let n = 0;
  Object.assign(g, { HL_COLORS: ['yellow', 'green', 'pink'], HighlightStore: AnnotationStore, AnnotationStore, NoteStore, hlId: () => 'new' + n++, snapSelectionRange, marksWholeVerse,
    ConfirmStrip: (/** @type {any} */ { question, onConfirm }) => <button type="button" onClick={onConfirm}>{question}</button> });
  Range.prototype.getBoundingClientRect = () => /** @type {any} */ ({ left: 10, top: 100, right: 60, bottom: 120, width: 50, height: 20 });
  vi.spyOn(HTMLElement.prototype, 'focus').mockImplementation(() => {});
  vi.useFakeTimers();
});
afterEach(() => {
  cleanup();
  const s = window.getSelection(); if (s) s.removeAllRanges();
  document.querySelectorAll('.vot-toast').forEach((t) => t.remove());
  for (const k of NAMES) delete g[k];
  vi.restoreAllMocks();
  vi.useRealTimers();
});

describe('a verse with a mark from another Bible', () => {
  it('some of its words marked: a tap opens the verse, says which words, and has the mark’s color and Remove', () => {
    add(SOME);
    render(<Page />);
    tap(/** @type {Element} */ (block().querySelector('mark')));
    expect(/** @type {Element} */ (sheet().querySelector('.sel-head-ref')).textContent).toBe('John 3:16“should not perish”');
    expect(lit()).toEqual(['Highlight', 'green highlight']);
    press('button', 'Remove highlight');
    press('button', 'Remove this highlight?');
    expect(kept()).toEqual([]);
  });

  it('a mark kept at the same places in the other Bible, and drawn elsewhere here, is not said to show again', () => {
    add({ id: 'far', color: 'yellow', start: 8, end: 21, text: 'only begotten', bible: 'nkjv' });   // "so loved the" by the numbers, here at 46
    add({ id: 'near', color: 'green', start: 8, end: 16, text: 'so loved', created: 2 });
    render(<Page />);
    const chosen = (/** @type {string} */ word) => { hold(word); press('button', 'Remove highlight'); };
    chosen('so loved');
    expect(sheet().textContent).toContain('Remove this highlight?');
    expect(sheet().textContent).not.toContain('shows again');
  });

  it('and one that is under it here is, though its places are others', () => {
    add({ id: 'far', color: 'yellow', start: 90, end: 103, text: 'only begotten', bible: 'nkjv' });
    add({ id: 'near', color: 'green', start: KJV.indexOf('begotten'), end: KJV.indexOf('begotten') + 8, text: 'begotten', created: 2 });
    render(<Page />);
    hold('begotten');
    press('button', 'Remove highlight');
    expect(sheet().textContent).toContain('Remove this highlight? The yellow under it shows again.');
  });

  const undo = () => act(() => { fireEvent.click(/** @type {Element} */ (document.querySelector('.vot-undo-btn'))); });

  it('the whole verse marked: another color goes to the mark, whose words stay as they were kept, and Undo gives the old one back', () => {
    add(WHOLE);
    render(<Page />);
    tap(/** @type {Element} */ (block().querySelector('mark')));
    expect(lit()).toEqual(['Highlight', 'green highlight']);
    press('radio', 'pink highlight');
    expect(kept()).toEqual([['whole', 'highlight', 'pink', ...all(WHOLE)]]);
    undo();
    expect(kept()).toEqual([['whole', 'highlight', 'green', ...all(WHOLE)]]);
  });

  it('some of its words marked: a color is the verse’s, painted over the dotted line, whose mark stays as it was', () => {
    add(SOME);
    render(<Page />);
    tap(/** @type {Element} */ (block().querySelector('mark')));
    press('radio', 'pink highlight');
    expect(kept()).toEqual([['some', 'highlight', 'green', ...all(SOME)], ['new1', 'highlight', 'pink', 0, KJV.length, KJV]]);
    expect(drawn()).toContain('hl-pink');
    tap(/** @type {Element} */ (block().querySelector('mark.hl-pink')));
    expect(lit()).toEqual(['Highlight', 'pink highlight']);
    undo();
    expect(kept()).toEqual([['some', 'highlight', 'green', ...all(SOME)]]);
  });

  it('some of its words marked: a note is the verse’s, not those words’', () => {
    add(SOME);
    render(<Page />);
    tap(/** @type {Element} */ (block().querySelector('mark')));
    press('button', 'Note');
    expect(NoteStore.get('some')).toBeNull();
    expect(kept().map((a) => a.slice(3))).toEqual([all(SOME), [0, KJV.length, KJV]]);
    expect(NoteStore.get(AnnotationStore.get(KEY)[1].groupId)).toMatchObject({ fullText: KJV });
  });

  it.each([
    ['here', { ...WHOLE, end: KJV.length, text: KJV }],
    ['in the other Bible', WHOLE],
  ])('the whole verse marked %s, and some of its words: the sheet has the verse’s color, and only that one changes', (_where, whole) => {
    add(SOME);   // the words first, as a reader marks them
    add({ ...whole, color: 'yellow', created: 2 });
    render(<Page />);
    tap(/** @type {Element} */ (block().querySelector('mark')));
    expect(/** @type {Element} */ (sheet().querySelector('.sel-head-ref')).textContent).toBe('John 3:16');
    expect(lit()).toEqual(['Highlight', 'yellow highlight']);
    press('radio', 'pink highlight');
    expect(kept().map((a) => [a[2], a[5]])).toEqual([['green', SOME.text], ['pink', whole.text]]);
    tap(/** @type {Element} */ (block().querySelector('mark')));
    press('button', 'Note');
    expect(NoteStore.get('some')).toBeNull();
    expect(kept()).toHaveLength(2);
  });

  it('three verses marked whole, one of them given another color: Remove takes that one, the other two keep theirs', () => {
    act(() => [16, 17, 18].forEach((v) => AnnotationStore.add('bible:john:3:' + v, { ...WHOLE, id: 'w' + v, groupId: 'three', kind: 'highlight', created: 1 })));
    render(<Page />);
    const at17 = 'bible:john:3:17', others = () => [KEY, 'bible:john:3:18'].map((k) => kept(k).map((a) => a[0] + ' ' + a[2]).join());
    tap(/** @type {Element} */ (block(at17).closest('.verse')?.querySelector('.verse-num')));
    press('radio', 'pink highlight');
    expect(kept(at17)).toEqual([['new1', 'highlight', 'pink', 0, V17.length, V17]]);
    tap(/** @type {Element} */ (block(at17).closest('.verse')?.querySelector('.verse-num')));
    expect(lit()).toEqual(['Highlight', 'pink highlight']);
    press('button', 'Remove highlight');
    press('button', 'Remove this highlight?');
    expect(kept(at17)).toEqual([]);
    expect(others()).toEqual(['w16 green', 'w18 green']);
  });

  /* From the middle of 16 to the middle of 18, marked in the NKJV: here 17 is painted and 16 and 18 have the dotted line. A tap on
     any of the three took them for whole verses, and the color chosen was painted over all of all three (review of 12-24). */
  describe('a passage from the middle of one verse to the middle of another', () => {
    const chip = vi.fn();
    beforeEach(() => { chip.mockClear(); g.__showAnnChip = chip; });
    afterEach(() => { delete g.__showAnnChip; });
    const PASS = [[KEY, { id: 'p16', start: 60, end: 107, text: 'whoever believes in Him should not perish' }], ['bible:john:3:17', { id: 'p17', start: 0, end: 40, text: 'For God did not send His Son into it all.', whole: 1 }], ['bible:john:3:18', { id: 'p18', start: 0, end: 30, text: 'He who believes in Him is not' }]];
    const passage = () => act(() => PASS.forEach(([k, a]) => AnnotationStore.add(/** @type {string} */ (k), { groupId: 'pass', kind: 'highlight', color: 'yellow', created: 1, .../** @type {any} */ (a) })));
    const colors = () => ['16', '17', '18'].map((v) => kept('bible:john:3:' + v).map((a) => a[2]).join('+')).join(' ');

    it.each(['16', '18'])('a tap on a verse with its dotted line (%s) is that verse alone, and so is the color', (v) => {
      passage();
      render(<Page />);
      const key = 'bible:john:3:' + v;
      tap(/** @type {Element} */ (block(key).querySelector('mark.hl-approx')));
      expect(/** @type {Element} */ (sheet().querySelector('.sel-head-ref')).textContent).toMatch('John 3:' + v);
      press('radio', 'green highlight');
      expect(colors()).toBe(v === '16' ? 'yellow+green yellow yellow' : 'yellow yellow yellow+green');
      expect(chip).not.toHaveBeenCalled();
    });

    it('a tap on the verse painted whole is the mark’s own small sheet, as in the Bible it was made in', () => {
      passage();
      render(<Page />);
      tap(/** @type {Element} */ (block('bible:john:3:17').querySelector('mark.hl-whole')));
      expect(chip).toHaveBeenCalledWith(50, 50, 'bible:john:3:17', 'pass');
      expect(screen.queryByRole('toolbar')).toBeNull();
      expect(colors()).toBe('yellow yellow yellow');
    });
  });

  it('a verse of a noted passage given another color: the sheet has the one that shows', () => {
    act(() => {
      [16, 17, 18].forEach((v) => AnnotationStore.add('bible:john:3:' + v, { ...WHOLE, id: 'w' + v, groupId: 'three', color: 'yellow', kind: 'highlight', created: 1 }));
      NoteStore.set('three', { body: 'a note', fullText: '', keys: [] });
    });
    render(<Page />);
    const n17 = () => /** @type {Element} */ (block('bible:john:3:17').closest('.verse')?.querySelector('.verse-num'));
    tap(n17());
    expect(lit()).toEqual(['Highlight', 'yellow highlight']);
    press('radio', 'green highlight');
    tap(n17());
    expect(lit()).toEqual(['Highlight', 'green highlight']);
  });

  /* While a chapter is read aloud a tap on a verse takes the voice there (ReadAlongHighlight, whose click comes first and is prevented). */
  describe('while the voice reads', () => {
    const chip = vi.fn();
    beforeEach(() => { chip.mockClear(); g.__showAnnChip = chip; g.AudioPlayer = { getState: () => ({ status: 'playing' }) }; });
    afterEach(() => { delete g.__showAnnChip; delete g.AudioPlayer; });
    it.each([['on', true], ['off', false]])('a tap on the dotted line is the voice’s, with "Tap a verse to open it" %s', (_s, tapVerse) => {
      g.StateStore = { get: () => ({ settings: { tapVerse } }), subscribe: () => () => {} };
      add(SOME);
      render(<Page />);
      const took = (/** @type {Event} */ e) => e.preventDefault();
      block().addEventListener('click', took);
      tap(/** @type {Element} */ (block().querySelector('mark')));
      expect(chip).not.toHaveBeenCalled();
      expect(screen.queryByRole('toolbar')).toBeNull();
      // It reads another chapter: the tap is the mark's or the verse's.
      block().removeEventListener('click', took);
      tap(/** @type {Element} */ (block().querySelector('mark')));
      if (tapVerse) expect(sheet()).toBeTruthy(); else expect(chip).toHaveBeenCalledWith(50, 50, KEY, 'some');
    });
  });

  it('a word held in it is not that mark’s: no Remove, and a color marks the word beside it', () => {
    add(SOME);
    render(<Page />);
    hold('world');
    expect(within(sheet()).queryByRole('button', { name: 'Remove highlight' })).toBeNull();
    press('radio', 'yellow highlight');
    expect(kept()).toEqual([['some', 'highlight', 'green', 90, 107, 'should not perish'], ['new1', 'highlight', 'yellow', 21, 26, 'world']]);
  });

  it('several under one verse: the last one made shows, and only that one goes', () => {
    add(SOME);
    add({ ...SOME, id: 'later', color: 'yellow', text: 'everlasting life', created: 2 });
    render(<Page />);
    tap(/** @type {Element} */ ([...block().querySelectorAll('mark')].pop()));   // the innermost, as under a finger
    expect(lit()).toEqual(['Highlight', 'yellow highlight']);
    press('button', 'Remove highlight');
    press('button', 'Remove this highlight? The green under it shows again.');
    expect(kept().map((a) => a[0])).toEqual(['some']);
    expect([...block().querySelectorAll('mark')].map((m) => m.getAttribute('data-hl-id'))).toEqual(['some']);
  });

  it('a verse marked whole says so in what is kept; some of its words do not', () => {
    render(<Page />);
    tap(block());
    press('radio', 'yellow highlight');
    hold('world');
    press('radio', 'green highlight');
    expect(AnnotationStore.get(KEY).map((a) => [a.color, a.whole])).toEqual([['yellow', 1], ['green', undefined]]);
  });

  it('and in which Bible, where the page names one', () => {
    render(<Page edition="kjv" />);
    tap(block());
    press('radio', 'yellow highlight');
    hold('world');
    press('radio', 'green highlight');
    expect(AnnotationStore.get(KEY).map((a) => [a.whole, a.bible])).toEqual([['kjv', undefined], [undefined, 'kjv']]);
  });

  it('words that stand more than once in that Bible’s verse keep the verse, to be told apart in another', () => {
    const verse = 'Every tree that beareth not fruit, and every branch that beareth fruit.';
    render(<Page edition="kjv" first={verse} />);
    hold('fruit');
    press('radio', 'green highlight');
    hold('branch');
    press('radio', 'pink highlight');
    expect(AnnotationStore.get(KEY).map((a) => [a.text, a.bible, a.verse])).toEqual([['fruit', 'kjv', verse], ['branch', 'kjv', undefined]]);
  });
});
