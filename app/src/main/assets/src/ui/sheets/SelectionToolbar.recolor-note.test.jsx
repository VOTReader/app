/* sr14 (sweep batch 2026-10-14 #0): re-colouring a passage that carries a note
   must never delete the note.
   ────────────────────────────────────────────────────────────────────────────
   applyHighlight's recolour flow removed every group whose range exactly
   matched the new selection and called NoteStore.remove(gid) on each, and notes
   are keyed by groupId, so "note on John 3:16, select John 3:16 (or 3:15-17),
   tap a colour" emptied My Notes of it without a word.

   The contract locked here:
     - a noted group whose marks ARE the new selection takes the new colour and
       style in place (the mark's own recolour chip does the same), so its id and
       its note survive and no second mark is stacked on it;
     - a noted group that only partly matches (a wider selection, or a note that
       runs past it) stays as it is, and the new mark, made after it, paints over
       it while the note's icon stays;
     - an unnoted exact match is still replaced, as before.

   Real AnnotationStore + NoteStore over jsdom localStorage (no store mocks), a
   real Range stubbed into window.getSelection as in SelectionToolbar.test.jsx. */

import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { render, cleanup, act } from '@testing-library/react';
import { SelectionToolbar } from './SelectionToolbar.jsx';
import { AnnotationStore } from '../../stores/annotation-store.js';
import { NoteStore } from '../../stores/note-store.js';
import { IDBAdapter } from '../../stores/idb-adapter.js';
import { snapSelectionRange, applyDOMHighlights, HighlightableText } from '../../renderer/annotation-engine.jsx';

const V15 = 'That whosoever believeth in him should not perish, but have eternal life.';
const V16 = 'For God so loved the world, that he gave his only begotten Son, that whosoever believeth in him should not perish, but have everlasting life.';
const V17 = 'For God sent not his Son into the world to condemn the world; but that the world through him might be saved.';
const K15 = 'bible:john:3:15', K16 = 'bible:john:3:16', K17 = 'bible:john:3:17';

let _origGetSelection;
const g = /** @type {any} */ (globalThis);

function chapter() {
  const wrap = document.createElement('div');
  wrap.className = 'verses-block';
  wrap.innerHTML = [[15, V15], [16, V16], [17, V17]].map(([n, t]) =>
    `<span id="v-${n}" class="verse"><span class="verse-num">${n}</span><span data-hl-key="bible:john:3:${n}">${t}</span> </span>`).join('');
  document.body.appendChild(wrap);
  return wrap;
}

/** @param {string} key */
const block = (key) => /** @type {HTMLElement} */ (document.querySelector('[data-hl-key="' + key + '"]'));
/** @param {Element} el */
const textOf = (el) => /** @type {Text} */ (document.createTreeWalker(el, NodeFilter.SHOW_TEXT, null).nextNode());

/** Select from the start of `fromKey`'s text to the end of `toKey`'s. */
function selectBlocks(fromKey, toKey) {
  const a = textOf(block(fromKey)), b = textOf(block(toKey));
  const r = document.createRange();
  r.setStart(a, 0);
  r.setEnd(b, b.length);
  r.getBoundingClientRect = () => /** @type {any} */ ({ left: 0, top: 100, right: 80, bottom: 116, width: 80, height: 16 });
  window.getSelection = () => /** @type {any} */ ({
    isCollapsed: false, rangeCount: 1, getRangeAt: () => r, removeAllRanges: () => {},
    toString: () => r.toString(), focusNode: r.endContainer, focusOffset: r.endOffset,
  });
  return r;
}

/** Raise the toolbar on the current selection, then tap a style (optional) and a colour (null: only raise it). */
async function tapColour(color, style) {
  const target = /** @type {HTMLElement} */ (document.querySelector('[data-hl-key]'));
  act(() => { target.dispatchEvent(new MouseEvent('pointerdown', { bubbles: true, cancelable: true, clientX: 5, clientY: 5 })); });
  await act(async () => {
    target.dispatchEvent(new MouseEvent('pointerup', { bubbles: true, cancelable: true, clientX: 80, clientY: 5 }));
    await new Promise((r) => setTimeout(r, 250));
  });
  if (style) {
    const s = document.querySelector('.sel-style-btn-' + style);
    expect(s).not.toBeNull();
    act(() => { s.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true })); });
  }
  if (!color) return;
  const btn = document.querySelector('.sel-color-btn[data-color="' + color + '"]');
  expect(btn).not.toBeNull();
  act(() => { btn.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true })); });
}

/** A note as handleNote leaves it: a mark group (blank highlight by default) plus its NoteStore record.
    @param {string} gid @param {[string, number, number, string][]} segs @param {string} body
    @param {{ kind?: 'highlight' | 'underline' | 'squiggle', color?: string }} [style] */
function noteOn(gid, segs, body, { kind = 'highlight', color = 'blank' } = {}) {
  segs.forEach(([key, start, end, text], i) => AnnotationStore.add(key, {
    id: gid + '_' + i, groupId: gid, kind, color, start, end, text, created: 1000,
  }));
  NoteStore.set(gid, { color, body, fullText: segs.map((s) => s[3]).join(' … '), keys: segs.map((s) => s[0]) });
}

/** The groupIds marked on a key. */
const groupsOn = (key) => [...new Set(AnnotationStore.get(key).map((h) => h.groupId))];

let _n = 0;
beforeEach(() => {
  _origGetSelection = window.getSelection;
  // jsdom has no IndexedDB: an empty disk per test that takes every write, so the stores' merged saves land
  // instead of logging 'IndexedDB is not available' (console-clean).
  vi.spyOn(IDBAdapter, 'get').mockResolvedValue(undefined);
  vi.spyOn(IDBAdapter, 'put').mockResolvedValue(undefined);
  localStorage.clear();
  AnnotationStore._resetForTests({ forceLoaded: true });
  NoteStore._resetForTests({ forceLoaded: true });
  g.HL_COLORS = ['yellow', 'green', 'blue', 'pink', 'orange'];
  g.AnnotationStore = AnnotationStore;
  g.HighlightStore = AnnotationStore;
  g.NoteStore = NoteStore;
  g.snapRangeToWords = (_t, s, e) => ({ start: s, end: e });
  g.snapSelectionRange = (_c, _t, s, e) => ({ start: s, end: e });
  g.hlId = () => 'hl_new_' + (++_n);
  chapter();
  render(<SelectionToolbar onLinkRequest={() => {}} onNoteRequest={() => {}} />);
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  window.getSelection = _origGetSelection;
  document.body.innerHTML = '';
  ['HL_COLORS', 'AnnotationStore', 'HighlightStore', 'NoteStore', 'snapRangeToWords', 'snapSelectionRange', 'hlId']
    .forEach((k) => { delete g[k]; });
});

describe('SelectionToolbar — a recolour keeps the note (sr14)', () => {
  it('note on John 3:16, select John 3:16, tap yellow: the note stays, its mark turns yellow, no second mark', async () => {
    noteOn('g_note', [[K16, 0, V16.length, V16]], 'God so loved the world');
    selectBlocks(K16, K16);
    await tapColour('yellow');
    const note = NoteStore.get('g_note');
    expect(note).not.toBeNull();
    expect(note.body).toBe('God so loved the world');
    expect(note.color).toBe('yellow');
    expect(groupsOn(K16)).toEqual(['g_note']);
    const seg = AnnotationStore.getByGroup('g_note')[0].ann;
    expect([seg.kind, seg.color, seg.start, seg.end]).toEqual(['highlight', 'yellow', 0, V16.length]);
  });

  it('the style tapped with the colour applies to the noted mark too (underline, green)', async () => {
    noteOn('g_note', [[K16, 0, V16.length, V16]], 'begotten', { kind: 'highlight', color: 'yellow' });
    selectBlocks(K16, K16);
    await tapColour('green', 'underline');
    expect(NoteStore.get('g_note').body).toBe('begotten');
    const seg = AnnotationStore.getByGroup('g_note')[0].ann;
    expect([seg.kind, seg.color]).toEqual(['underline', 'green']);
    expect(groupsOn(K16)).toEqual(['g_note']);
  });

  it('note on John 3:16, select John 3:15-17, tap yellow: the note and its mark stay, the new mark spans all three', async () => {
    noteOn('g_note', [[K16, 0, V16.length, V16]], 'God so loved the world');
    selectBlocks(K15, K17);
    await tapColour('yellow');
    expect(NoteStore.get('g_note').body).toBe('God so loved the world');
    expect(AnnotationStore.getByGroup('g_note').map((s) => [s.key, s.ann.start, s.ann.end]))
      .toEqual([[K16, 0, V16.length]]);
    const fresh = groupsOn(K15);
    expect(fresh).toHaveLength(1);
    const segs = AnnotationStore.getByGroup(fresh[0]);
    expect(segs.map((s) => s.key).sort()).toEqual([K15, K16, K17]);
    expect(segs.every((s) => s.ann.color === 'yellow')).toBe(true);
    // Made after the note's mark, so it is the one that paints in John 3:16.
    const in16 = segs.find((s) => s.key === K16);
    expect(in16.ann.created).toBeGreaterThan(AnnotationStore.getByGroup('g_note')[0].ann.created);
  });

  it('a note on John 3:15-17 recoloured by selecting John 3:15-17 again changes colour in place', async () => {
    noteOn('g_note', [[K15, 0, V15.length, V15], [K16, 0, V16.length, V16], [K17, 0, V17.length, V17]], 'the gospel');
    selectBlocks(K15, K17);
    await tapColour('blue');
    expect(NoteStore.get('g_note').body).toBe('the gospel');
    expect(NoteStore.get('g_note').color).toBe('blue');
    expect(AnnotationStore.getByGroup('g_note').map((s) => s.ann.color)).toEqual(['blue', 'blue', 'blue']);
    [K15, K16, K17].forEach((k) => expect(groupsOn(k)).toEqual(['g_note']));
  });

  it('over two verses Remove shows for a mark the chosen words touch, not for one further on in the same verse', async () => {
    const at = V17.indexOf('might be saved');
    AnnotationStore.add(K17, { id: 'far', groupId: 'far', kind: 'highlight', color: 'green', start: at, end: at + 14, text: 'might be saved', created: 1000 });
    render(<SelectionToolbar onLinkRequest={() => {}} onNoteRequest={() => {}} />);
    const r = selectBlocks(K16, K17), v17 = r.endContainer;
    r.setEnd(v17, V17.indexOf(' into'));
    await tapColour(null);
    expect(document.querySelector('.sel-toolbar-colors')).not.toBeNull();
    expect(document.querySelector('.sel-color-clear')).toBeNull();
    r.setEnd(v17, V17.length);
    await tapColour(null);
    expect(document.querySelector('.sel-color-clear')).not.toBeNull();
  });

  it('a note on John 3:16-17, select John 3:16 alone, tap pink: the note keeps both verses', async () => {
    noteOn('g_note', [[K16, 0, V16.length, V16], [K17, 0, V17.length, V17]], 'two verses', { color: 'yellow' });
    selectBlocks(K16, K16);
    await tapColour('pink');
    expect(NoteStore.get('g_note').body).toBe('two verses');
    expect(AnnotationStore.getByGroup('g_note').map((s) => [s.key, s.ann.color])).toEqual([[K16, 'yellow'], [K17, 'yellow']]);
    const fresh = groupsOn(K16).filter((id) => id !== 'g_note');
    expect(fresh).toHaveLength(1);
    expect(AnnotationStore.getByGroup(fresh[0]).map((s) => [s.key, s.ann.color])).toEqual([[K16, 'pink']]);
  });

  it('an unnoted mark is still replaced by the recolour, as before', async () => {
    AnnotationStore.add(K16, { id: 'g_plain', groupId: 'g_plain', kind: 'highlight', color: 'yellow', start: 0, end: V16.length, text: V16, created: 1000 });
    selectBlocks(K16, K16);
    await tapColour('green');
    expect(AnnotationStore.getByGroup('g_plain')).toEqual([]);
    const marks = AnnotationStore.get(K16);
    expect(marks).toHaveLength(1);
    expect([marks[0].color, marks[0].start, marks[0].end]).toEqual(['green', 0, V16.length]);
  });

  it('a noted and an unnoted mark on the same words: the plain one goes, the note takes the colour', async () => {
    AnnotationStore.add(K16, { id: 'g_plain', groupId: 'g_plain', kind: 'highlight', color: 'orange', start: 0, end: V16.length, text: V16, created: 900 });
    noteOn('g_note', [[K16, 0, V16.length, V16]], 'kept');
    selectBlocks(K16, K16);
    await tapColour('yellow');
    expect(NoteStore.get('g_note').body).toBe('kept');
    expect(groupsOn(K16)).toEqual(['g_note']);
    expect(AnnotationStore.getByGroup('g_note')[0].ann.color).toBe('yellow');
  });
});

describe('SelectionToolbar: Undo after a new color gives the old one back', () => {
  const undo = () => act(() => { /** @type {HTMLElement} */ (document.querySelector('#vot-toast-mark-added .vot-undo-btn')).click(); });
  it('a green mark, pink over the same words, Undo: the green one, as it was', async () => {
    const green = /** @type {any} */ ({ id: 'g_plain', groupId: 'g_plain', kind: 'highlight', color: 'green', start: 0, end: V16.length, text: V16, created: 1000 });
    AnnotationStore.add(K16, green);
    selectBlocks(K16, K16);
    await tapColour('pink');
    expect(AnnotationStore.get(K16).map((h) => h.color)).toEqual(['pink']);
    undo();
    expect(AnnotationStore.get(K16)).toEqual([{ ...green, updated: expect.any(Number) }]);
  });
  it('a green mark over three verses, pink on the middle one, Undo: one green mark over three', async () => {
    [[K15, V15], [K16, V16], [K17, V17]].forEach(([k, v], i) => AnnotationStore.add(k, { id: 'g' + i, groupId: 'g_three', kind: 'highlight', color: 'green', start: 0, end: v.length, text: v, created: 1000 }));
    selectBlocks(K16, K16);
    await tapColour('pink');
    expect(AnnotationStore.getByGroup('g_three').map((s) => s.key)).toEqual([K15, K17]);
    undo();
    expect(AnnotationStore.getByGroup('g_three').map((s) => s.key).sort()).toEqual([K15, K16, K17]);
    expect(AnnotationStore.get(K16).map((h) => h.color)).toEqual(['green']);
  });
  it('a note colored in place, and a plain mark under it: both as they were', async () => {
    AnnotationStore.add(K16, { id: 'g_plain', groupId: 'g_plain', kind: 'highlight', color: 'orange', start: 0, end: V16.length, text: V16, created: 900 });
    noteOn('g_note', [[K16, 0, V16.length, V16]], 'kept');
    selectBlocks(K16, K16);
    await tapColour('yellow', 'underline');
    undo();
    expect([NoteStore.get('g_note').body, NoteStore.get('g_note').color]).toEqual(['kept', 'blank']);
    expect(AnnotationStore.get(K16).map((h) => [h.id, h.kind, h.color]).sort()).toEqual([['g_note_0', 'highlight', 'blank'], ['g_plain', 'highlight', 'orange']]);
  });
});

// 12-27: "John 3:17" of a passage took the colors of 16 and 18 along, and a color over a verse the note on some of its words.
describe('SelectionToolbar: Remove takes what the sheet shows, and says how much', () => {
  const mark = (/** @type {string} */ gid, /** @type {string} */ color, /** @type {[string, number, number][]} */ on, created = 1000) => on.forEach(([key, start, end], i) => AnnotationStore.add(key, {
    id: gid + i, groupId: gid, kind: 'highlight', color, start, end, text: textOf(block(key)).data.slice(start, end), created }));
  const colors = () => [K15, K16, K17].map((k) => AnnotationStore.get(k).map((h) => h.color).join());
  /** Choose, tap Remove, and what it asks; then yes. */
  const remove = async (/** @type {string} */ from, /** @type {string} */ to, /** @type {[number, number]} */ words = [0, 0]) => {
    const r = selectBlocks(from, to);
    if (words[1]) { r.setStart(textOf(block(from)), words[0]); r.setEnd(textOf(block(to)), words[1]); }
    await tapColour(null);
    let asked = '';
    g.ConfirmStrip = (/** @type {any} */ { question, onConfirm }) => { asked = question; return <button className="yes" onClick={onConfirm} />; };
    for (const b of ['.sel-color-clear', '.yes']) act(() => { /** @type {HTMLElement} */ (document.querySelector(b)).click(); });
    delete g.ConfirmStrip;
    return asked;
  };
  const undo = () => act(() => { /** @type {HTMLElement} */ (document.querySelector('#vot-toast-mark-removed .vot-undo-btn')).click(); });

  it('the color over a verse goes, and the marks and the note under it are there again', async () => {
    mark('g_words', 'blue', [[K16, 0, 24]], 900);
    noteOn('g_note', [[K16, 26, V16.length, V16.slice(26)]], 'mine', { color: 'green' });
    mark('g_verse', 'yellow', [[K16, 0, V16.length]], 2000);
    expect(await remove(K16, K16)).toBe('Remove this highlight? The highlights under it show again.');
    expect(colors()).toEqual(['', 'blue,green', '']);
    expect(NoteStore.get('g_note').body).toBe('mine');
    undo();
    expect(colors()).toEqual(['', 'blue,green,yellow', '']);
  });

  it('one verse of a passage: its color goes, not its neighbors’, and Undo makes it one mark again', async () => {
    mark('g_three', 'green', [[K15, 0, V15.length], [K16, 0, V16.length], [K17, 0, V17.length]]);
    mark('g_under', 'pink', [[K15, 0, V15.length]], 900);
    expect(await remove(K16, K16)).toBe('Remove this highlight?');
    expect(colors()).toEqual(['green,pink', '', 'green']);
    undo();
    expect(AnnotationStore.getByGroup('g_three').map((s) => s.key)).toEqual([K15, K16, K17]);
  });

  it('a few words of a passage’s mark, or a verse of a noted one: the whole mark', async () => {
    mark('g_two', 'green', [[K15, 0, V15.length], [K16, 0, V16.length]]);
    expect(await remove(K16, K16, [0, 24])).toBe('Remove this highlight?');
    expect(colors()).toEqual(['', '', '']);
    await act(async () => { await new Promise((r) => setTimeout(r, 320)); });   // the toolbar rests 300 ms
    noteOn('g_note', [[K16, 0, V16.length, V16], [K17, 0, V17.length, V17]], 'mine', { color: 'pink' });
    expect(await remove(K17, K17)).toBe('Remove this highlight and its note? What you wrote is deleted too.');
    expect([colors(), NoteStore.get('g_note')]).toEqual([['', '', ''], null]);
  });

  it.each([[K16, 'green', '2 highlights', ['', '', 'green']], [K17, 'green', '3 highlights and 1 note', ['', '', '']], [K17, 'blank', '2 highlights and 1 note', ['', '', '']]])('several verses, each with its own, to %s (its note %s): %s', async (to, color, what, left) => {
    mark('g15', 'yellow', [[K15, 0, V15.length]]);
    mark('g16', 'pink', [[K16, 0, V16.length]]);
    noteOn('g17', [[K17, 0, 20, V17.slice(0, 20)]], 'mine', { color });
    expect(await remove(K15, to)).toBe('Remove ' + what + '?' + (to === K17 ? ' What you wrote is deleted too.' : ''));
    expect(colors()).toEqual(left);
    expect(document.getElementById('vot-toast-mark-removed').textContent).toBe(what + ' removedUndo');
    undo();
    expect([colors(), NoteStore.get('g17').body]).toEqual([['yellow', 'pink', color], 'mine']);
  });

  it('a second one an older version left on the same words goes with it', async () => {
    mark('g_a', 'yellow', [[K16, 0, V16.length]], 900);
    mark('g_b', 'green', [[K16, 0, V16.length]], 1000);
    expect(await remove(K16, K16)).toBe('Remove this highlight?');
    expect(colors()).toEqual(['', '', '']);
  });
});

describe('SelectionToolbar: "Highlighted · Undo" and the next words', () => {
  const said = () => { const t = document.getElementById('vot-toast-mark-added'); return !!t && t.classList.contains('show'); };
  it('stands after each mark, and goes each time other words are chosen, not only the first time', async () => {
    for (const color of ['yellow', 'green', 'pink']) {
      selectBlocks(K16, K16);
      await tapColour(null);
      expect(said()).toBe(false);
      AnnotationStore._resetForTests({ forceLoaded: true });
      await tapColour(color);
      expect(said()).toBe(true);
      await act(async () => { await new Promise((r) => setTimeout(r, 320)); });   // the toolbar rests 300 ms after a colour
    }
  });
});

// A footnote's number counts as part of the word before it where a mark is kept, and no mark is drawn on it.
describe('SelectionToolbar: in a letter, words that end at a footnote’s number', () => {
  const P1 = 'letter:death-and-awakening:0', P2 = 'letter:death-and-awakening:1';
  const T1 = 'To be absent from the body is to be present with The Lord', T2 = 'And those who sleep shall awaken';
  beforeEach(() => {
    g.snapSelectionRange = snapSelectionRange;
    /** @type {Element} */ (document.querySelector('.verses-block')).innerHTML = [[P1, T1 + '<sup class="fn-ref">1</sup>'], [P2, T2 + '<sup class="fn-ref">2</sup>']]
      .map(([key, html]) => '<p class="letter-para" data-hl-key="' + key + '" data-hl-dom="true">' + html + '</p>').join('');
  });
  /** Choose the paragraphs, or in one of them the words from `word` on, as they are painted now. */
  const choose = async (/** @type {string} */ from, /** @type {string} */ to, word = '') => {
    await act(async () => { await new Promise((r) => setTimeout(r, 320)); });   // the toolbar rests 300 ms after a color
    applyDOMHighlights();
    const words = (/** @type {string} */ key) => { const out = [], w = document.createTreeWalker(block(key), NodeFilter.SHOW_TEXT); while (w.nextNode()) if (!w.currentNode.parentElement?.closest('.fn-ref')) out.push(/** @type {Text} */ (w.currentNode)); return out; };
    const a = /** @type {Text} */ (words(from).find((t) => t.data.includes(word))), z = /** @type {Text} */ (words(to).pop());
    const r = selectBlocks(from, to);
    r.setStart(a, a.data.indexOf(word)); r.setEnd(z, z.length);
  };
  const colors = (/** @type {string} */ key) => AnnotationStore.get(key).map((h) => h.color);
  const lit = () => [...document.querySelectorAll('.sel-color-btn[aria-checked="true"]')].map((b) => b.getAttribute('data-color'));

  it.each([['some words', P1, P1, 'present with'], ['a whole paragraph', P1, P1, ''], ['words of one into the next', P1, P2, 'present with']])('%s: another color takes the mark’s place', async (_what, from, to, word) => {
    await choose(from, to, word);
    await tapColour('yellow');
    await choose(from, to, word);
    await tapColour(null);
    expect(document.querySelector('.sel-color-clear')).not.toBeNull();
    if (from === to) expect(lit()).toEqual(['yellow']);
    for (const color of ['green', 'blue']) {
      await choose(from, to, word);
      await tapColour(color);
      expect([colors(P1), colors(P2)]).toEqual([[color], from === to ? [] : [color]]);
    }
  });

  it('a mark a reader has: its color is lit, and a note goes on it', async () => {
    AnnotationStore.add(P1, { id: 'old', groupId: 'old', kind: 'highlight', color: 'pink', start: T1.indexOf('present'), end: T1.length + 1, text: 'present with The Lord', created: 1000 });
    await choose(P1, P1, 'present with');
    await tapColour(null);
    expect(lit()).toEqual(['pink']);
    expect(document.querySelector('.sel-color-clear')).not.toBeNull();
    const btn = [...document.querySelectorAll('.sel-toolbar button')].find((b) => /^Note$/.test((b.textContent || '').trim()));
    act(() => { btn.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true })); });
    expect(groupsOn(P1)).toEqual(['old']);
  });
});

// A study note stands after the chapter and at its verse, under a key at each place (renderer/mark-keys.js).
describe('SelectionToolbar: a study note marked at its other place', () => {
  const HERE = 'study:matthew-16:panel-s0', THERE = 'study:matthew-16:18-s0', T = 'The word "church" is a translation';
  const old = /** @type {any} */ ({ id: 'old', groupId: 'old', kind: 'highlight', color: 'pink', start: 0, end: T.length, text: T, created: 1000 });
  beforeEach(() => {
    /** @type {Element} */ (document.querySelector('.verses-block')).innerHTML = '<div data-hl-key="' + HERE + '" data-hl-also="' + THERE + '" data-hl-dom="true">' + T + '</div>';
    AnnotationStore.add(THERE, { ...old });
    applyDOMHighlights();
    selectBlocks(HERE, HERE);
  });
  const colors = () => [HERE, THERE].map((k) => AnnotationStore.get(k).map((h) => h.color));

  it('its color is lit, and Remove takes it off', async () => {
    await tapColour(null);
    expect([...document.querySelectorAll('.sel-color-btn[aria-checked="true"]')].map((b) => b.getAttribute('data-color'))).toEqual(['pink']);
    g.ConfirmStrip = (/** @type {any} */ { onConfirm }) => <button className="yes" onClick={onConfirm} />;
    for (const b of ['.sel-color-clear', '.yes']) act(() => { /** @type {HTMLElement} */ (document.querySelector(b)).click(); });
    delete g.ConfirmStrip;
    expect(colors()).toEqual([[], []]);
  });

  it('another color takes its place, and Undo gives it back where it was', async () => {
    await tapColour('green');
    expect(colors()).toEqual([['green'], []]);
    act(() => { /** @type {HTMLElement} */ (document.querySelector('#vot-toast-mark-added .vot-undo-btn')).click(); });
    expect(colors()).toEqual([[], ['pink']]);
  });

  it('with a note on it, it takes the color where it is', async () => {
    NoteStore.set('old', { color: 'pink', body: 'mine', fullText: T, keys: [THERE] });
    await tapColour('green');
    expect(colors()).toEqual([[], ['green']]);
    expect(NoteStore.get('old')).toMatchObject({ body: 'mine', color: 'green' });
  });
});

describe('SelectionToolbar: marks kept before a sentence kept its period', () => {
  const bare = (/** @type {string} */ v) => v.length - 1;
  /** @param {string} gid @param {[string, string][]} verses @param {string} color */
  const oldMark = (gid, verses, color) => verses.forEach(([key, v], i) => AnnotationStore.add(key, {
    id: gid + i, groupId: gid, kind: 'highlight', color, start: 0, end: bare(v), text: v.slice(0, -1), created: 1000,
  }));
  const ends = (/** @type {string} */ key) => AnnotationStore.get(key).map((h) => [h.color, h.end]);
  beforeEach(() => { g.snapSelectionRange = snapSelectionRange; });

  it('a verse marked again: one mark, with the period, in the new color', async () => {
    oldMark('g_old', [[K16, V16]], 'yellow');
    selectBlocks(K16, K16);
    await tapColour('green');
    expect(ends(K16)).toEqual([['green', V16.length]]);
    expect(AnnotationStore.get(K16)[0].text).toBe(V16);
  });

  it('several verses marked again: one mark on them all', async () => {
    oldMark('g_two', [[K15, V15], [K16, V16]], 'yellow');
    oldMark('g_one', [[K17, V17]], 'blue');
    selectBlocks(K15, K17);
    await tapColour('pink');
    [[K15, V15], [K16, V16], [K17, V17]].forEach(([k, v]) => expect(ends(k)).toEqual([['pink', v.length]]));
    expect(new Set([K15, K16, K17].flatMap(groupsOn)).size).toBe(1);
  });

  it('an old mark with a note takes the color where it is, and keeps its note', async () => {
    noteOn('g_note', [[K16, 0, bare(V16), V16.slice(0, -1)]], 'kept', { color: 'yellow' });
    selectBlocks(K16, K16);
    await tapColour('green');
    expect(ends(K16)).toEqual([['green', bare(V16)]]);
    expect(NoteStore.get('g_note').body).toBe('kept');
  });

  it('a note on a verse with an old mark goes on that mark', async () => {
    oldMark('g_old', [[K16, V16]], 'yellow');
    selectBlocks(K16, K16);
    await tapColour(null);
    const btn = [...document.querySelectorAll('.sel-toolbar button')].find((b) => /^Note$/.test((b.textContent || '').trim()));
    act(() => { btn.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true })); });
    expect(groupsOn(K16)).toEqual(['g_old']);
    expect(NoteStore.get('g_old')).not.toBeNull();
  });

  it('one verse of a mark on two in another color: the other verse keeps its own', async () => {
    oldMark('g_two', [[K16, V16], [K17, V17]], 'yellow');
    selectBlocks(K16, K16);
    await tapColour('pink');
    expect(ends(K17)).toEqual([['yellow', bare(V17)]]);
    expect(ends(K16)).toEqual([['pink', V16.length]]);
  });
});

/* A mark is kept to the last word chosen, and one on all of a verse is drawn to the verse's last sign (annotation-engine.jsx). In a
   verse that goes on in the next, one in five, the two ends differ: each new color was one more mark over the last (12-26). */
describe('SelectionToolbar: a verse that ends in a comma', () => {
  const V14 = 'And as Moses lifted up the serpent in the wilderness, even so must the Son of Man be lifted up,', K14 = 'bible:john:3:14';
  const marks = () => AnnotationStore.get(K14).map((h) => [h.groupId, h.kind, h.color, h.end]);
  const mark = async (/** @type {string} */ color, style = '') => {
    await act(async () => { await new Promise((r) => setTimeout(r, 320)); });   // the toolbar rests 300 ms after a color
    const r = selectBlocks(K14, K14);
    r.setEnd(block(K14), block(K14).childNodes.length);   // a note's sign stands in its last word
    await tapColour(color, style);
  };
  beforeEach(() => {
    g.snapSelectionRange = snapSelectionRange;
    render(<HighlightableText text={V14} hlKey={K14} />, { container: /** @type {HTMLElement} */ (document.querySelector('.verses-block')) });
  });

  it('another color takes the mark\u2019s place', async () => {
    for (const color of ['yellow', 'green', 'pink']) {
      await mark(color);
      expect(block(K14).querySelector('mark').textContent, 'drawn with its comma').toBe(V14);
      expect(marks()).toEqual([[expect.any(String), 'highlight', color, V14.length - 1]]);
    }
  });

  it('a note on it takes the color where it is', async () => {
    act(() => noteOn('g_note', [[K14, 0, V14.length - 1, V14.slice(0, -1)]], 'kept', { color: 'yellow' }));
    await mark('green', 'underline');
    expect(marks()).toEqual([['g_note', 'underline', 'green', V14.length - 1]]);
    expect(NoteStore.get('g_note')).toMatchObject({ body: 'kept', color: 'green' });
  });
});
