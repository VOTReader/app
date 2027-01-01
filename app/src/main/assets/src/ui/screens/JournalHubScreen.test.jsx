// @ts-nocheck -- the real stores on the classic globals
/* The journal beside its editor: a voice note no entry holds is offered back, an entry deleted is gone, a mark stays on its words. */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { render, cleanup, act } from '@testing-library/react';
import * as ReactDOM from 'react-dom';
import { JournalHubScreen } from './JournalHubScreen.jsx';
import { JournalViewerScreen, JournalBlockView } from './JournalViewerScreen.jsx';
import { JournalEditorScreen } from './JournalEditorScreen.jsx';
import { ConfirmStrip } from '../components/ConfirmStrip.jsx';
import { NavMenuContext } from '../components/MoreMenu.jsx';
import { JournalHelpers } from '../../data/journal-helpers.js';
import { JournalStore } from '../../stores/journal-store.js';
import { JournalStatsStore } from '../../stores/journal-stats-store.js';
import { IDBAdapter } from '../../stores/idb-adapter.js';
import { blockPlainText, inlineLinkLabel } from '../../stores/journal-mark-rekey.js';
import { createPressDrag } from '../../utils/press-drag.js';
import { holdTake, letTakeGo } from '../../utils/memo-draft.js';
import { _resetToasts } from '../../utils/toast.js';
import { tap, controls, settle, memoryDisk } from '../test-utils.js';

const TAKE = /put it in|add it/i, DELETE = /^delete$/i, YES = /^yes/i, OPTIONS = /^(entry options|more$)/i, DELETE_ENTRY = /^delete entry/i, GO_ON = /^(continue|yes|delete)/i;
const MEMO = { id: 'm7', type: 'audio', duration: 4, created: 1720000000000, unlinked: true, draftFor: 'j1' };
const G = {
  ReactDOM, ConfirmStrip, JournalHelpers, JournalStore, JournalStatsStore, createPressDrag, showToast() {}, hideToast() {},
  ScreenLayout: ({ utility, navChildren, children }) => <div>{navChildren}{utility?.lead}{utility?.actions}{utility?.menu}{children}</div>, LibraryNav: ({ rightExtras }) => rightExtras ?? null,
  JournalImageBlock: () => null, JournalAudioBlock: () => null, JournalBlockView: () => null,
};
const entry = (id, ...blocks) => ({ id, title: 'Title', blocks: [{ id: 'p-' + id, type: 'p', text: 'words' }, ...blocks], tags: [], notebookIds: [], created: 1, updated: 2 });
const holding = { id: 'b2', type: 'audio', mediaId: 'm7', duration: 4 };
const HUB = <JournalHubScreen onBack={() => {}} onOpenEntry={() => {}} onCreateEntry={() => {}} />, VIEWER = <NavMenuContext.Provider value={{ enabled: true }}><JournalViewerScreen entryId="j1" onBack={() => {}} onEdit={() => {}} /></NavMenuContext.Provider>, EDITOR = <JournalEditorScreen entryId="j1" onBack={() => {}} />;
let disk, memos;

beforeEach(() => {
  vi.restoreAllMocks(); disk = memoryDisk(); memos = [MEMO]; letTakeGo('m7');
  Object.assign(globalThis, G, {
    JournalMediaStore: {
      get: async (id) => memos.find((m) => m.id === id) || null, unclaimed: async (held) => memos.filter((m) => !held.includes(m.id)),
      delete: vi.fn(async (id) => { memos = memos.filter((m) => m.id !== id); return true; }), markLinked: async () => {}, put: async () => {},
    },
  });
  localStorage.clear(); modalRegistry._reset(); _resetToasts();
  for (const s of [JournalStore, JournalStatsStore]) s._resetForTests({ forceLoaded: true });
  JournalStore.replaceAll({ list: [entry('j1'), entry('j2')] });
});
afterEach(() => { cleanup(); for (const k of [...Object.keys(G), 'JournalMediaStore']) delete globalThis[k]; });

const inEntries = () => JournalStore.all().filter((e) => e.blocks.some((b) => b.mediaId === 'm7'));

describe.each([['the journal’s list', HUB], ['the entry it was spoken in', EDITOR]])('a voice note no entry holds, in %s', (place, page) => {
  const open = async () => { const at = render(page); await settle(20); return at; };

  it('goes into an entry when he says so, the day it was spoken', async () => {
    const at = await open();
    tap(TAKE); await settle(20); at.unmount(); await settle(20);
    expect(inEntries().map((e) => [e.id === 'j1', e.created])).toEqual(page === HUB ? [[false, MEMO.created]] : [[true, 1]]);
  });

  it('is deleted when he says so twice, and not after another window put it in an entry', async () => {
    await open();
    tap(DELETE);
    expect(memos).toHaveLength(1);
    disk.set('vot-journal/v', { list: [entry('j1'), entry('j2', holding)] });
    tap(YES); await settle(20);
    expect(memos).toHaveLength(1);
    cleanup(); disk.set('vot-journal/v', { list: [entry('j1'), entry('j2')] });
    await open();
    tap(DELETE); tap(YES); await settle(20);
    expect(memos).toEqual([]);
  });

  it('goes nowhere when another window has deleted it meanwhile', async () => {
    const at = await open();
    memos = [];
    tap(TAKE); await settle(20); at.unmount();
    expect(inEntries()).toEqual([]);
  });

  it.each([
    ['an entry holds it', () => JournalStore.replaceAll({ list: [entry('j1'), entry('j2', holding)] })],
    ['it is still being recorded', () => holdTake('m7')],
  ])('is not offered while %s', async (_why, so) => {
    so();
    await open();
    expect(controls(TAKE)).toEqual([]);
    letTakeGo('m7');
  });
});

it('a voice note is not offered in the list on a guess: the phone cannot say whether an entry holds it', async () => {
  IDBAdapter.get.mockRejectedValue(new Error('no answer'));
  render(HUB); await settle(20);
  expect(controls(TAKE)).toEqual([]);
});

it.each([['the journal’s list', HUB], ['its page', VIEWER]])('an entry deleted from %s: asked first, then gone with the copy of its last words, and no other', async (_from, page) => {
  const KEY = 'vot-journal-draft', draft = (ts) => ({ title: 'Title', blocks: [], ts, n: String(ts) });
  localStorage.setItem(KEY, JSON.stringify({ v: 2, drafts: { j1: draft(1), j2: draft(2) } }));
  JournalStore.replaceAll({ list: [{ ...entry('j1'), pinned: true }, entry('j2')] });
  render(page);
  await settle();
  act(() => { controls(OPTIONS)[0].click(); });
  tap(DELETE_ENTRY);
  expect(JournalStore.get('j1')).toBeTruthy();
  for (let i = 0; i < 5 && JournalStore.get('j1'); i++) tap(GO_ON);
  expect(JournalStore.all().map((e) => e.id)).toEqual(['j2']);
  expect(Object.keys(JSON.parse(localStorage.getItem(KEY)).drafts)).toEqual(['j2']);
});

describe('a mark in an entry', () => {
  const draw = (...blocks) => { const at = render(<div>{blocks.map((b, i) => <JournalBlockView key={i} block={b} callbacks={{}} entryId="j1" blockIndex={i} />)}</div>); return at.container; };
  const keys = (...blocks) => Object.fromEntries([...draw(...blocks).querySelectorAll('[data-hl-key]')].map((el) => [el.textContent, el.getAttribute('data-hl-key')]));

  it('goes with its paragraph, wherever that is moved', () => {
    const a = { id: 'a', type: 'p', text: 'Grace to you.' }, b = { id: 'b', type: 'p', text: 'Peace from God.' };
    expect(keys({ id: 'd', type: 'divider' }, b, a)).toEqual(keys(a, b));
    expect(keys(b)).toEqual({ 'Peace from God.': 'journal:j1:b' });
  });

  it('is counted by the words as they are drawn, whatever is bold, linked or an address', () => {
    Object.assign(globalThis, { BookmarkStore: { records: () => [{ id: 'bk', label: 'My place' }] }, findEntryContext: () => ({ title: 'The Wide Path' }) });
    for (const text of [
      'See **this**, _that_, {{ref:John 3:16}}, [[letter:wtlb/the-wide-path]], [[bookmark:bk]], [[bookmark:gone]] and [[journal:j2]].',
      'Write to mary_ann_smith@example.com, **john_the_baptist@example.com** (https://a.example/one_two_three). Name: ________ _Amen._',
      '**Grace _alone_** and _**peace**_, **{{ref:John 3:16}}** and _see https://a.example/one_two or **that**_.',
    ]) { const block = { id: 'x', type: 'p', text }; expect(blockPlainText(block, inlineLinkLabel)).toBe(draw(block).textContent); cleanup(); }
    delete globalThis.BookmarkStore; delete globalThis.findEntryContext;
  });
});
