// @ts-nocheck
/* Leak gate for the app shell's sheets and the reader-tabs overview (leak hunt, 2026-11-01).
   ─────────────────────────────────────────────────────────────────────
   The note, link, bookmark and annotation sheets, the tabs overview and its
   action sheet, the shell overlays and the tour, each opened and closed 20 times
   over the page in jsdom. Every listener, timer, frame, observer, store
   subscription, channel, database connection and object URL an open starts must
   be gone after the close (ui/leak/leak-harness.js). Free globals are stubbed the
   way shell-sheets.axe.test.jsx stubs them; the stores' subscribe really adds
   and removes, so what stays subscribed is counted. */
import { describe, it, beforeEach, afterEach, vi } from 'vitest';
import { act, render, cleanup, fireEvent, screen } from '@testing-library/react';
import * as ReactDOM from 'react-dom';
import { installLeakHarness, expectNoLeaks } from '../leak/leak-harness.js';
import { ConfirmStrip } from '../components/ConfirmStrip.jsx';
import { NoteSheet } from './NoteSheet.jsx';
import { BookmarkCreateSheet } from './BookmarkCreateSheet.jsx';
import { LinkPicker } from './LinkPicker.jsx';
import { MultiNotePopover } from './MultiNotePopover.jsx';
import { AnnotationActionChip } from './AnnotationActionChip.jsx';
import { TabSwitcher } from '../components/TabSwitcher.jsx';
import { setTabsOpen } from '../../utils/tab-switcher-state.js';
import { AppShellOverlays } from '../components/AppShellOverlays.jsx';
import { TourOverlay } from '../components/TourOverlay.jsx';
import { createPressDrag } from '../../utils/press-drag.js';
import { copyNoteDrafts } from '../../utils/note-draft.js';
import { TourController } from '../../utils/tour-controller.js';
import { TourDoneFlagStore } from '../../stores/app-flag-stores.js';
import { _resetToasts } from '../../utils/toast.js';
// The switcher reads its tabs' names from utils/tabs.js, whose real one needs the app's collections.
vi.mock('../../utils/tabs.js', async (real) => ({ .../** @type {any} */ (await real()), tabContentKey: (/** @type {any} */ t) => 'k' + t.title, tabLabel: (/** @type {any} */ t) => ({ title: t.customTitle || t.title, subtitle: 'Place' }), scrollKeyForTab: () => 'k' }));

const g = globalThis;
const noop = () => {};
let set = [];
let h = null;
function stub(obj) { for (const k of Object.keys(obj)) { g[k] = obj[k]; set.push(k); } }
const subs = () => { const l = new Set(); return { subscribe: (cb) => { l.add(cb); return () => { l.delete(cb); }; }, getVersion: () => 1 }; };
/** Open → (interact) → close, 20 times. The harness goes in after the test's globals. */
const leakFree = (label, mount, interact) => { h = h || installLeakHarness(); return expectNoLeaks(h, mount, { label, interact, cycles: 20 }); };

beforeEach(() => {
  localStorage.clear();   // NoteSheet's typed words go to a localStorage draft (utils/note-draft.js) that reopens the next sheet in edit mode
  g.ReactDOM = ReactDOM;
  g.ConfirmStrip = ConfirmStrip;
  document.documentElement.lang = 'en';
  modalRegistry._reset();
});
afterEach(() => {
  if (h) { h.restore(); h = null; }
  cleanup();
  for (const k of set) delete g[k];
  set = [];
  modalRegistry._reset();
  _resetToasts();
  document.body.innerHTML = '';
  localStorage.clear();
});

function noteStores(body) {
  stub({
    HL_COLORS: ['yellow', 'green', 'blue'],
    NoteStore: {
      ...subs(), update: vi.fn(), remove: vi.fn(),
      get: (gid) => ({ groupId: gid, color: 'yellow', body: body + ' ' + gid, fullText: 'In the beginning', keys: ['k'], notebookIds: ['nb1'], created: 1, updated: 2 }),
    },
    AnnotationStore: {
      ...subs(), removeGroup: vi.fn(), recolorGroup: vi.fn(), convertGroup: vi.fn(),
      getByGroup: () => [{ key: 'bible:genesis:1:1', ann: { id: 'g1', groupId: 'g1', kind: 'highlight', color: 'yellow', text: 'In the beginning' } }],
      get: () => [{ id: 'g1', groupId: 'g1', kind: 'highlight', color: 'yellow', text: 'In the beginning' }],
    },
    NotebookStore: { get: (id) => ({ id, name: 'Psalms' }) },
    NoteDefaultStore: { set: vi.fn(), get: () => ({ style: 'highlight', color: 'yellow' }) },
  });
}

describe('leaks — note and annotation sheets', () => {
  it('NoteSheet, its options menu open', async () => {
    noteStores('A thought');
    await leakFree('NoteSheet', () => render(<NoteSheet groupId="g1" startInEditMode={false} onClose={noop} />),
      () => { fireEvent.click(screen.getByRole('button', { name: 'Delete' })); });
  });
  it('NoteSheet in edit mode, typed into', async () => {
    noteStores('');
    // The wait until the words' copy in IndexedDB follows them is note-draft.js's, one for the whole app, not the sheet's.
    const open = () => { const r = render(<NoteSheet groupId="g1" startInEditMode onClose={noop} onOpenNotebookPicker={noop} />); return { unmount: () => { r.unmount(); void copyNoteDrafts(); } }; };
    await leakFree('NoteSheet edit', open,
      () => { fireEvent.change(screen.getByRole('textbox', { name: 'Note text' }), { target: { value: 'More' } }); });
  });
  it('MultiNotePopover', async () => {
    noteStores('Reflection');
    await leakFree('MultiNotePopover', () => render(<MultiNotePopover payload={{ groupIds: ['g1', 'g2'], x: 180, y: 300 }} onClose={noop} onPick={noop} />));
  });
  it('AnnotationActionChip, its remove confirm open', async () => {
    noteStores('');
    g.NoteStore.get = () => null;
    await leakFree('AnnotationActionChip', () => render(<AnnotationActionChip chip={{ x: 100, y: 100, hlKey: 'bible:genesis:1:1', groupId: 'g1' }} onClose={noop} onNoteRequest={noop} />),
      () => { fireEvent.click(screen.getByText('Remove')); });
  });
  it('BookmarkCreateSheet', async () => {
    await leakFree('BookmarkCreateSheet', () => render(<BookmarkCreateSheet pending={{ editId: 'b1', hlKey: 'bible:john:3:16', currentLabel: 'John 3:16', sourceLabel: 'John 3' }}
      onConfirm={noop} onCancel={noop} />));
  });
});

describe('leaks — LinkPicker', () => {
  const linkProps = {
    sourceKey: 'bible:john:3:16', sourceLabel: 'John 3:16', sourceText: 'For God so loved the world',
    onClose: noop, onRequestRefine: noop, lastCreatedLink: null, onLinkCreated: noop, mode: null, onPickTarget: null,
  };
  it('searched, then browsed', async () => {
    stub({
      RecentNavStore: { list: () => [], add: vi.fn() },
      searchNavIndex: () => [{ item: { kind: 'bible-chapter', category: 'New Testament', label: 'John 3' } }],
      navItemToEndpoint: (item) => ({ type: 'bible', key: 'k', label: item.label, verse: 1 }),
      LinkStore: { ...subs(), remove: vi.fn(), all: () => [] },
      buildSourceEndpoint: () => ({ key: 's', label: 'src' }),
      persistLink: vi.fn(() => ({ id: 'lnk1', target: { label: 'Genesis 1:1' } })),
      buildNavTree: () => ({ bibleBooks: [{ bookId: 'genesis', title: 'Genesis', category: 'Old Testament', chapters: [{ chapter: 1 }] }], matthewChapters: [], collections: [], studies: [] }),
      contentDocToNavItem: () => null,
    });
    await leakFree('LinkPicker', () => render(<LinkPicker {...linkProps} />), () => {
      fireEvent.change(screen.getByRole('searchbox', { name: 'Search titles and references' }), { target: { value: 'John' } });
      fireEvent.click(screen.getByRole('tab', { name: 'Browse' }));
    });
  });
});

describe('leaks — reader tabs', () => {
  const TABS = [
    { screen: 'letter', title: 'The Wide Path', scrollPositions: { k: { pct: 0.4 } }, pinned: true },
    { screen: 'bible', title: 'Genesis 1', scrollPositions: {} },
    { screen: 'home', title: 'Home', scrollPositions: {} },
  ];
  const tabGlobals = () => stub({
    createPressDrag,
    describeTab: (t) => ({ title: t.title, subtitle: 'Volume Two', resolved: true }),
    tabContentKey: (t) => 'k' + t.title,
    tabHasProgressBar: () => true,
    scrollKeyForTab: () => 'k',
  });
  /** The switcher as App mounts it, open. */
  const switcher = () => {
    stub({ TabsContext: React.createContext({ enabled: true, count: 3, onOpen: noop }) });
    act(() => setTabsOpen(true));
    return <TabSwitcher tabs={TABS.map((t, i) => ({ ...t, id: 't' + i }))} activeTabIdx={1} look="" actions={{ MAX_TABS: 50 }} />;
  };
  afterEach(() => act(() => setTabsOpen(false)));
  it('the tab switcher, a card pressed (hold and swipe armed) when it closes', async () => {
    tabGlobals();
    await leakFree('TabSwitcher press', () => render(switcher()), () => {
      const card = screen.getByRole('button', { name: /^Genesis 1/ });
      fireEvent.pointerDown(card, { pointerId: 1, clientX: 10, clientY: 10, button: 0, isPrimary: true });
    });
  });
  it('the tab switcher, a tab being named', async () => {
    tabGlobals();
    await leakFree('TabSwitcher name', () => render(switcher()), async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Move, pin or name Genesis 1' }));
      fireEvent.click(screen.getByText('Give it a name'));
    });
  });
});

describe('leaks — shell overlays and the tour', () => {
  const overlayProps = {
    screen: 'home', setScreen: noop,
  };
  const overlayGlobals = () => stub({
    ErrorBoundary: ({ children }) => children, StorageHealthBanner: () => null, Safari7DayModal: () => null,
    IosPwaWelcomeCard: () => null, TourOverlay: () => null,
  });
  it('the app\'s own notices', async () => {
    overlayGlobals();
    await leakFree('AppShellOverlays', () => render(<AppShellOverlays {...overlayProps} />));
  });
  it('the tour\'s welcome card', async () => {
    localStorage.clear();
    TourDoneFlagStore._resetForTests({ forceLoaded: true });
    TourController._resetForTests();
    stub({ TourController });
    TourController.attachNav({ goHome: vi.fn(), openLetter: vi.fn(), openBible: vi.fn(), goJournalHub: vi.fn(), openSettingsData: vi.fn() });
    try {
      await leakFree('TourOverlay', () => { TourController.start('prompt'); return render(<TourOverlay />); });
    } finally { TourController._resetForTests(); }
  });
});
