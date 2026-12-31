// @ts-nocheck — free-var globals stubbed per test
/* SelectionToolbar — the sheets it opens give focus back to the verse (lw-check-6, TalkBack pass 2026-12-03).
   The toolbar goes away with the selection as its Note or Link sheet opens, so closing the sheet put focus on
   <body> and TalkBack said only "Webview". Before it goes, the toolbar offers the verse it was about; the sheet's
   focus trap returns there (hooks/use-focus-trap.js, utils/focus-return.js). */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { render, cleanup, act } from '@testing-library/react';
import { SelectionToolbar } from './SelectionToolbar.jsx';
import { ConfirmStrip } from '../components/ConfirmStrip.jsx';
import { AnnotationStore } from '../../stores/annotation-store.js';
import { NoteStore } from '../../stores/note-store.js';
import { IDBAdapter } from '../../stores/idb-adapter.js';
import { takeFocusReturn } from '../../utils/focus-return.js';

const V16 = 'For God so loved the world, that he gave his only begotten Son.';
const V17 = 'For God sent not his Son into the world to condemn the world.';
const K16 = 'bible:john:3:16', K17 = 'bible:john:3:17';
const g = /** @type {any} */ (globalThis);
let _origGetSelection;
let onNote, onLink;

const block = (key) => document.querySelector('[data-hl-key="' + key + '"]');
const textOf = (el) => document.createTreeWalker(el, NodeFilter.SHOW_TEXT, null).nextNode();

function selectBlocks(fromKey, toKey) {
  const a = textOf(block(fromKey)), b = textOf(block(toKey));
  const r = document.createRange();
  r.setStart(a, 0);
  r.setEnd(b, b.length);
  r.getBoundingClientRect = () => ({ left: 0, top: 100, right: 80, bottom: 116, width: 80, height: 16 });
  window.getSelection = () => ({
    isCollapsed: false, rangeCount: 1, getRangeAt: () => r, removeAllRanges: () => {},
    toString: () => r.toString(), focusNode: r.endContainer, focusOffset: r.endOffset,
  });
}

async function raise() {
  const target = block(K16);
  act(() => { target.dispatchEvent(new MouseEvent('pointerdown', { bubbles: true, cancelable: true, clientX: 5, clientY: 5 })); });
  await act(async () => {
    target.dispatchEvent(new MouseEvent('pointerup', { bubbles: true, cancelable: true, clientX: 80, clientY: 5 }));
    await new Promise((r) => setTimeout(r, 250));
  });
}
const tap = (title) => {
  const b = [...document.querySelectorAll('.sel-action-btn')].find((x) => x.title === title);
  expect(b).toBeTruthy();
  act(() => { b.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true })); });
};

let _n = 0;
beforeEach(() => {
  _origGetSelection = window.getSelection;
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
  g.hlId = () => 'hl_fr_' + (++_n);
  const wrap = document.createElement('div');
  wrap.className = 'verses-block';
  wrap.innerHTML = [[16, V16], [17, V17]].map(([n, t]) =>
    `<span id="v-${n}" class="verse"><span class="verse-num">${n}</span><span data-hl-key="bible:john:3:${n}">${t}</span> </span>`).join('');
  document.body.appendChild(wrap);
  onNote = vi.fn(); onLink = vi.fn();
  render(<SelectionToolbar onLinkRequest={onLink} onNoteRequest={onNote} />);
  takeFocusReturn();   // no offer left over from another test
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  window.getSelection = _origGetSelection;
  document.body.innerHTML = '';
  ['HL_COLORS', 'AnnotationStore', 'HighlightStore', 'NoteStore', 'snapRangeToWords', 'snapSelectionRange', 'hlId', 'ConfirmStrip']
    .forEach((k) => { delete g[k]; });
});

describe('SelectionToolbar — its sheets return focus to the verse (lw-check-6)', () => {
  it('Note offers the selected verse', async () => {
    selectBlocks(K16, K16);
    await raise();
    tap('Note');
    expect(onNote).toHaveBeenCalled();
    expect(takeFocusReturn()).toBe(document.getElementById('v-16'));
  });

  it('Link offers the first verse of a selection over two', async () => {
    selectBlocks(K16, K17);
    await raise();
    tap('Link');
    expect(onLink).toHaveBeenCalled();
    expect(takeFocusReturn()).toBe(document.getElementById('v-16'));
  });
});

/* lw-check-7 #8: a colour (or a style's colour) closes the toolbar with the selection, and focus fell to <body>
   ("Webview"). A pick made with focus in the toolbar lands on the verse it marked. */
describe('SelectionToolbar — a colour pick returns focus to the verse (lw-check-7)', () => {
  it('focus on a colour: the pick lands focus on the marked verse', async () => {
    selectBlocks(K16, K16);
    await raise();
    const yellow = document.querySelector('.sel-color-btn[data-color="yellow"]');
    expect(yellow).toBeTruthy();
    act(() => { yellow.focus(); });
    await act(async () => { yellow.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true })); });
    await act(async () => { await new Promise((r) => setTimeout(r, 20)); });   // the close's effect runs as the first act ends
    expect(document.activeElement).toBe(document.getElementById('v-16'));
  });

  it('Safari\'s card over the first mark gives the focus back to the verse, not to the bar', async () => {
    g.StorageHealth = { checkFirstDataCreation: () => ({ shouldBlock: true }) };
    selectBlocks(K16, K16);
    await raise();
    await act(async () => { document.querySelector('.sel-color-btn[data-color="yellow"]').dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true })); });
    delete g.StorageHealth;
    expect(takeFocusReturn()).toBe(document.getElementById('v-16'));
  });

  // 2026-12-27: the question gave the focus to what stood in its place on the page, the Back arrow: Space, to read on, left.
  it('Remove and its question: the focus lands on the verse', async () => {
    document.body.insertAdjacentHTML('afterbegin', '<div class="screen-layout"><button id="back">Back</button><h1>John 3</h1></div>');
    AnnotationStore.add(K16, { id: 'a1', groupId: 'a1', kind: 'highlight', color: 'yellow', start: 0, end: V16.length, text: V16, created: 1000 });
    g.ConfirmStrip = ConfirmStrip;
    selectBlocks(K16, K16);
    await raise();
    const press = async (/** @type {string} */ name) => {
      const b = [...document.querySelectorAll('.sel-toolbar button')].find((x) => x.textContent.trim() === name);
      act(() => { b.focus(); });
      await act(async () => { b.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true })); });
      await act(async () => { await new Promise((r) => setTimeout(r, 20)); });
    };
    await press('Remove');
    await press('Yes, remove');
    expect(document.querySelector('.sel-toolbar')).toBe(null);
    expect(document.activeElement).toBe(document.getElementById('v-16'));
  });

  it('a pick by a pointer that left focus outside the toolbar moves nothing', async () => {
    selectBlocks(K16, K16);
    await raise();
    const other = document.createElement('button'); document.body.appendChild(other); other.focus();
    const yellow = document.querySelector('.sel-color-btn[data-color="yellow"]');
    await act(async () => { yellow.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true })); });
    await act(async () => { await new Promise((r) => setTimeout(r, 20)); });   // the close's effect runs as the first act ends
    expect(document.activeElement).toBe(other);
  });
});
