// @ts-nocheck -- the real stores on the classic globals
/* What he has read, and where he goes on: his own marks and their Undo, Continue reading, his History, the Garden's page, Home's order. */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { render, cleanup, act, fireEvent } from '@testing-library/react';
import ReactDOM from 'react-dom';
import { ReadingEndRow } from '../components/ReadingEndRow.jsx';
import { ReadProgressItems } from '../components/ReadProgressItems.jsx';
import { HistoryEntryCard } from '../components/HistoryEntryCard.jsx';
import { ConfirmStrip } from '../components/ConfirmStrip.jsx';
import { HomeScreen, continueEntry } from './HomeScreen.jsx';
import { HistoryScreen } from './HistoryScreen.jsx';
import { GardenView } from './GardenView.jsx';
import { useReadProgress } from '../../hooks/useMarkAsRead.js';
import { HistoryStore } from '../../stores/history-store.js';
import { HomeOrderStore } from '../../stores/home-order-store.js';
import { GardenPosStore } from '../../stores/garden-pos-store.js';
import { ReadingStatsStore } from '../../stores/reading-stats-store.js';
import { removeHistoryRow } from '../../utils/history-undo.js';
import { showToast, hideToast, _resetToasts } from '../../utils/toast.js';
import { tap, memoryDisk } from '../test-utils.js';

const MARK = /^mark (as )?read/i, NOT_READ = /^(undo: )?mark (as )?not read/i, UNDO = /^undo$/i, LATER = 2000;
const Nothing = () => null, noop = () => {};
const G = {
  HistoryStore, HomeOrderStore, GardenPosStore, ReadingStatsStore, showToast, hideToast, ReactDOM, ConfirmStrip, HistoryEntryCard, READ_VERSION_ID: 'v1',
  ScreenLayout: ({ children }) => <div>{children}</div>, LibraryNav: Nothing, NavButtons: Nothing, ThemeBtn: Nothing, translationLabel: () => '', timeAgo: () => '',
  WEEKDAY_NAMES: [], MONTH_ABBR: [], COL_BY_INDEX_SC: new Map(), countItemWords: () => 0, readingMinutes: () => 0, readingChipWpm: () => 200, readingMinChip: Nothing, bookItemsFor: () => [],
  BOOKS: { mark: { chapters: [{ num: 1 }, { num: 2 }] } }, PlatformBridge: { setImmersiveMode: noop, getNetworkInfo: () => ({}) },
  gardenTierLimits: () => ({ ahead: 0, lru: 5 }), gardenIsCached: () => true, gardenPreload: noop, gardenCrawled: new Set(), gardenImageCache: {}, gardenCacheKey: String, gardenUrl: String, GARDEN_TOTAL: 209,
};
const ms = (n) => act(async () => { await vi.advanceTimersByTimeAsync(n); });

beforeEach(() => {
  vi.restoreAllMocks(); memoryDisk(); localStorage.clear(); _resetToasts();
  vi.useFakeTimers({ now: new Date(2026, 9, 15, 12) });
  for (const s of [HistoryStore, HomeOrderStore, GardenPosStore, ReadingStatsStore]) s._resetForTests({ forceLoaded: true });
  Object.assign(globalThis, G);
});
afterEach(() => { cleanup(); vi.useRealTimers(); for (const k of Object.keys(G)) delete globalThis[k]; });

let record;
/** The app around it: the record itself, as app.jsx holds it. */
function App({ children }) { record = useReadProgress({ savedReadItems: {}, markAsReadEnabled: true }); return children(record); }
const read = () => Object.keys(record.readItems);

describe('marking a page read by hand', () => {
  const end = () => render(<App>{(r) => <ReadingEndRow mark={{ read: r.isRead('mark', 1), onMark: () => r.markRead('mark', 1), onUndo: () => r.unmarkRead('mark', 1) }} />}</App>);

  it('a tap marks it and Undo takes that back; the second tap of a double tap does neither', async () => {
    end();
    tap(MARK); await ms(300); tap(NOT_READ);
    expect(read()).toEqual(['v1:mark:1']);
    await ms(LATER); tap(NOT_READ); await ms(300); tap(MARK);
    expect(read()).toEqual([]);
    await ms(LATER); tap(MARK);
    expect(read()).toEqual(['v1:mark:1']);
  });

  it('nor does a tap on its way while the page marks itself read', async () => {
    end();
    act(() => record.markRead('mark', 1)); await ms(200); tap(NOT_READ);
    expect(read()).toEqual(['v1:mark:1']);
  });

  it('in Reading progress too, and there a mark comes off only when he has said so twice', () => {
    render(<App>{(r) => <ReadProgressItems bookId="mark" readItems={r.readItems} progress={null} history={[]} historyOn onMark={r.markRead} onUnmark={r.unmarkRead} />}</App>);
    tap(/chapter 2/i); tap(MARK);
    expect(read()).toEqual(['v1:mark:2']);
    tap(NOT_READ);
    expect(read()).toEqual(['v1:mark:2']);
    tap(NOT_READ);
    expect(read()).toEqual([]);
  });
});

describe('Continue reading', () => {
  const at = (bookId, chapterNum, more) => ({ type: 'chapter', bookId, bookTitle: bookId, chapterNum, ...more });
  const john = at('john', 3), look = at('mark', 1, { aside: true }), stayed = at('mark', 1, { aside: false }), luke = at('luke', 1, { aside: false, done: true });
  const back = at('john', 15), done = at('john', 15, { done: true }), note = at('acts', 1), gone = { type: 'letter', letterId: 'no-such-letter', letterTitle: 'Gone', volumeScreen: 'vot-seven-index' };
  const lookedAt = { ...luke, aside: true };

  it.each([
    ['the page he was in', [john, note], 'john 3'],
    ['not the one a link in it opened', [look, john], 'john 3'],
    ['which it is once he has stayed on it', [stayed, look, john], 'mark 1'],
    ['a page the app has no more is passed over', [gone, john], 'john 3'],
    ['after a page read to its end, the next', [done], 'john 16'],
    ['though the app was opened on it again', [back, done], 'john 16'],
    ['or he came back to it from notes', [back, note, note, back, note, done], 'john 16'],
    ['one read long ago and opened now is where he is', [back, note, note, note, note, note, note, note, note, done], 'john 15'],
    ['the next one read too, the one after it', [back, at('john', 16, { done: true }), done], 'john 17'],
    ['a page from a link, read to its end, gives way to the one he left for it', [{ ...stayed, done: true }, look, john], 'john 3'],
    ['so does a link in that one', [luke, lookedAt, stayed, look, john], 'mark 1'],
    ['both read, the first page of all', [{ ...stayed, done: true }, luke, lookedAt, stayed, look, john], 'john 3'],
    ['turned on from there, he reads there now', [at('mark', 2), { ...stayed, done: true }, look, john], 'mark 2'],
    ['opened by himself and read, its next', [at('mark', 1, { done: true }), john], 'mark 2'],
  ])('%s', (_what, visits, where) => {
    const e = continueEntry(visits);
    expect(e.bookId + ' ' + e.chapterNum).toBe(where);
  });

  it('a page marked as read by mistake is where he goes on again after Undo', () => {
    render(<App>{() => null}</App>);
    const goesOn = () => continueEntry(HistoryStore.list()).chapterNum;
    for (const again of [false, true]) {
      HistoryStore.add(at('jonah', 1));
      act(() => record.markRead('jonah', 1));
      if (again) HistoryStore.add(at('jonah', 1));
      expect(goesOn()).toBe(2);
      act(() => record.unmarkRead('jonah', 1));
      expect(goesOn()).toBe(1);
    }
  });
});

it('a visit taken out of his History takes that page’s day and nothing else, and Undo puts it back', async () => {
  for (const [bookId, chapterNum] of [['mark', 1], ['luke', 2], ['mark', 1]]) { HistoryStore.add({ type: 'chapter', bookId, bookTitle: bookId, chapterNum }); await ms(60000); }
  const before = structuredClone(HistoryStore.list()), books = () => HistoryStore.list().map((v) => v.bookId);
  render(<HistoryScreen history={HistoryStore.list()} onBack={noop} onSelect={noop} onRemoveVisit={removeHistoryRow} />);
  act(() => tap(/^remove.*luke/i));
  expect(books()).not.toContain('luke');
  expect(new Set(books())).toEqual(new Set(['mark']));
  act(() => tap(UNDO));
  expect(HistoryStore.list()).toEqual(before);
});

it('a page opened twice on one day was opened on one day, in Progress as in History', async () => {
  for (let i = 0; i < 2; i++) { HistoryStore.add({ type: 'chapter', bookId: 'mark', bookTitle: 'Mark', chapterNum: 1 }); await ms(60000); }
  render(<ReadProgressItems bookId="mark" readItems={{}} progress={null} history={HistoryStore.list()} historyOn onMark={noop} onUnmark={noop} />);
  act(() => tap(/^Mark 1|^Chapter 1/));
  expect(document.body.textContent).toMatch(/OpenedTwiceLast opened/);
  expect(document.querySelectorAll('.ws3-days li')).toHaveLength(1);
});

describe('the Garden', () => {
  function Garden({ from }) { const [page, turn] = React.useState(from); shown = page; go = turn; return <GardenView page={page} onPageChange={turn} onBack={noop} tier="std" />; }
  let shown, go;

  it('opens at the page he was on, kept at every turn; a page he chose himself stays', () => {
    const first = render(<Garden from={1} />);
    act(() => go(57));
    expect(GardenPosStore.get()).toBe(57);
    first.unmount();
    const again = render(<Garden from={1} />);
    expect(shown).toBe(57);
    again.unmount(); render(<Garden from={120} />);
    expect(shown).toBe(120);
  });

  it('also where the phone is slow to say which', () => {
    let loaded = false, tell;
    vi.spyOn(GardenPosStore, 'getState').mockImplementation(() => (loaded ? 'loaded' : 'pending'));
    vi.spyOn(GardenPosStore, 'get').mockReturnValue(88); vi.spyOn(GardenPosStore, 'subscribe').mockImplementation((cb) => { tell = cb; return noop; });
    render(<Garden from={1} />);
    expect(shown).toBe(1);
    loaded = true; act(() => tell());
    expect(shown).toBe(88);
  });
});

it('a card of Home held and carried past two others stays there, and nothing opens', async () => {
  const open = vi.fn(), home = () => render(<HomeScreen onSelect={open} onSurprise={noop} showSurprise onSettings={noop} onSearch={noop} onScriptureWeb={open} historyEnabled history={[]} />);
  const cards = () => [...document.querySelectorAll('[data-tile]')], order = () => cards().map((c) => c.dataset.tile);
  home();
  const was = order(), [first] = cards();
  cards().forEach((c, i) => { c.getBoundingClientRect = () => ({ top: i * 80, bottom: i * 80 + 70, height: 70, left: 0, right: 300, width: 300 }); });
  const finger = (type, y, on = document) => act(() => { on.dispatchEvent(Object.assign(new MouseEvent(type, { bubbles: true, cancelable: true, clientX: 50, clientY: y, button: 0 }), { pointerId: 1, pointerType: 'touch' })); });
  finger('pointerdown', 30, first); await ms(600);
  finger('pointermove', 120); finger('pointermove', 200); finger('pointerup', 200);
  fireEvent.click(first); await ms(500);
  cleanup(); home();
  expect(order()).toEqual([was[1], was[2], was[0], ...was.slice(3)]);
  expect(HomeOrderStore.get().filter((id) => was.includes(id))).toEqual(order());
  expect(open).not.toHaveBeenCalled();
});
