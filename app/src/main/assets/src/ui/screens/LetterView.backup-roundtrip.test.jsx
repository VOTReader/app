// @ts-nocheck — free-var globals stubbed per test (bundle-d screen contract), fake files
/* Address stage, step 3: a backup carries a reader's marks across a corpus edit onto the same words.
   ──────────────────────────────────────────────────────────────────────────────────────────────
   A reader marks a fixture letter and a fixture Words To Live By entry the way the app does (the
   key and offsets of the painted block a selection sits in): highlights, a note across two
   blocks, a bookmark, a link whose target is an excerpt. Back up (v3 .votbak, and the older v2
   JSON). Then the corpus gains a block at the top of each (the block-id tool gives it the next
   free id), the device is wiped, the backup restored into the empty profile, and the reader opens
   the edited entries: every mark's key names the block holding its words at the offsets it was
   made at, the paint draws exactly those words, and the stores are byte for byte what was backed
   up. (model: utils/backup-roundtrip-matrix.test.js) */

import { Blob as NodeBlob } from 'node:buffer';
/** @type {any} */ (globalThis).Blob = NodeBlob;

import 'fake-indexeddb/auto';
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { render, cleanup } from '@testing-library/react';
import * as ReactDOM from 'react-dom';

import { LetterView } from './LetterView.jsx';
import { WtlbEntryView } from './WtlbEntryView.jsx';
import { LibraryNav } from '../components/LibraryNav.jsx';
import { Segments } from '../components/Segments.jsx';
import { renderTextWithScripRefs } from '../../utils/render-text.jsx';
import { segmentRenderText } from '../../utils/segment-dom-text.js';
import { AudioPlayer } from '../../utils/audio-player.js';
import { applyDOMHighlights } from '../../renderer/annotation-engine.jsx';

import { applyImportPayload, buildV3Manifest, applyV3 } from '../../utils/backup.js';
import { buildExportPayload } from '../../utils/backup-v2.fixture.js';
import { writeContainer, readContainer } from '../../utils/backup-container.js';
import { validateStorePayload, validateImportEnvelope, validateMediaRecord } from '../../utils/import-validators.js';
import { IDBAdapter } from '../../stores/idb-adapter.js';
import { hydrateAllStores } from '../../stores/cached-store.js';
import { JournalMediaStore } from '../../stores/journal-media-store.js';
import { AnnotationStore } from '../../stores/annotation-store.js';
import { NoteStore } from '../../stores/note-store.js';
import { BookmarkStore } from '../../stores/bookmark-store.js';
import { LinkStore } from '../../stores/link-store.js';

vi.mock('../components/ReadAlongHighlight.jsx', () => ({ ReadAlongHighlight: () => null }));

/* ── the screens' free globals (as LetterView.block-ids.test.jsx stubs them) ── */
const GLOBALS = ['ReactDOM', 'ScreenLayout', 'StickyChapterNav', 'HomeBtn', 'NavButtons', 'LibraryNav',
  'FootnoteSheet', 'FootnoteListSection', 'useMarkAsRead', 'useModalRegistry', 'Segments', 'ProphecyGroup', 'ProphecyExpandToggle',
  'StaticSubtree', 'renderTextWithScripRefs', 'segmentRenderText', 'useFocusTrap', 'SheetHandle', 'AnnotationStore'];
let realAudio;
beforeEach(() => {
  realAudio = { hasAudio: AudioPlayer.hasAudio, playLetter: AudioPlayer.playLetter, prewarm: AudioPlayer.prewarm };
  globalThis.ReactDOM = ReactDOM;
  globalThis.ScreenLayout = ({ children, navChildren }) => <div>{navChildren}{children}</div>;
  globalThis.StickyChapterNav = () => null;
  globalThis.HomeBtn = () => null;
  globalThis.NavButtons = () => null;
  globalThis.LibraryNav = LibraryNav;
  globalThis.FootnoteSheet = () => null;
  globalThis.FootnoteListSection = () => null;
  globalThis.useMarkAsRead = () => {};
  globalThis.useModalRegistry = () => {};
  globalThis.useFocusTrap = () => {};
  globalThis.SheetHandle = () => null;
  globalThis.Segments = Segments;
  globalThis.renderTextWithScripRefs = renderTextWithScripRefs;
  globalThis.segmentRenderText = segmentRenderText;
  globalThis.ProphecyGroup = () => null;
  globalThis.ProphecyExpandToggle = () => null;
  globalThis.StaticSubtree = ({ children }) => <>{children}</>;
  globalThis.AnnotationStore = AnnotationStore;          // the paint reads the real store
  window.navHandoff = { peek: () => null, clear: () => {} };
  AudioPlayer.hasAudio = () => false;
  AudioPlayer.playLetter = () => {};
  AudioPlayer.prewarm = () => {};
});
afterEach(() => {
  cleanup();
  Object.assign(AudioPlayer, realAudio);
  GLOBALS.forEach((k) => { delete globalThis[k]; });
});

/* ── the device: the four stores a mark lives in, through the backup's own paths ── */
const storesMap = () => ({
  'vot-annotations': { store: AnnotationStore, method: 'replaceAll' },
  'vot-notes':       { store: NoteStore,       method: 'replaceAll' },
  'vot-bookmarks':   { store: BookmarkStore,   method: 'replaceAll' },
  'vot-links':       { store: LinkStore,       method: 'replaceAll' },
});
const NAMES = Object.keys(storesMap());
const ALL = Object.values(storesMap()).map((e) => e.store);
const importCtx = () => ({ storesMap: storesMap(), flagMap: {}, mediaStore: JournalMediaStore, validateStorePayload, validateMediaRecord, idbAdapter: IDBAdapter });
const exportCtx = () => ({
  storesMap: storesMap(), flagMap: {}, idbAdapter: IDBAdapter, mediaStore: JournalMediaStore,
  diagnosticLog: [], nowIso: () => '2026-12-15T08:00:00.000Z', storageEstimate: async () => ({ quota: null, usage: null }),
});
const CLEAN = { importFailures: 0, writeFailures: 0, skippedStores: [], countMismatches: [] };
const deleteDb = (name) => new Promise((resolve) => {
  const req = indexedDB.deleteDatabase(name);
  req.onsuccess = req.onerror = req.onblocked = () => resolve(undefined);
});
const flush = () => Promise.all(ALL.map((s) => s.whenSaved()));
async function relaunch() {
  await flush();
  ALL.forEach((s) => s._resetForTests());
  IDBAdapter._resetForTests();
  await hydrateAllStores();
  await flush();
}
async function wipeDevice() {
  await flush();
  IDBAdapter._resetForTests();
  await deleteDb('votreader');
  await JournalMediaStore.pruneOrphans([]);
  localStorage.clear();
  ALL.forEach((s) => s._resetForTests());
  await hydrateAllStores();
  await flush();
}
async function disk() {
  const out = {};
  for (const name of NAMES) out[name] = await IDBAdapter.get(name, 'v');
  return out;
}
beforeEach(async () => { await wipeDevice(); });

/* ── the corpus, before and after an edit put a block at the top (ids as the block-id tool gives them) ── */
const WORDS = [
  'Thus says The Lord: the first paragraph, as published.',
  'Hear, O My people, and be wise in your hearts.',
  'For the day draws near, and none shall stand who will not bend.',
  'Return to Me, and I shall return to you.',
  'Says The Lord.',
];
const NEW_TOP = 'A new opening the site added above the rest.';
const para = (text, bid) => ({ type: 'para', ...(bid == null ? {} : { bid }), segments: [{ t: 'text', v: text }] });
const LETTER_V1 = { id: 'fx-roundtrip', title: 'Fixture', blocks: WORDS.map((w) => para(w)) };   // no ids yet: id = place
const LETTER_V2 = { ...LETTER_V1, blocks: [para(NEW_TOP, 5), ...WORDS.map((w, i) => para(w, i))] };
const ENTRY_V1 = { id: 'fx-roundtrip-wtlb', num: 1, title: 'Fixture entry', paragraphs: WORDS.map((w) => ({ align: 'justify', text: w })) };
const ENTRY_V2 = { ...ENTRY_V1, paragraphs: [{ align: 'justify', text: NEW_TOP, bid: 5 }, ...WORDS.map((w, i) => ({ align: 'justify', text: w, bid: i }))] };

const renderLetter = (letter) => render(<LetterView letter={{ footnotes: {}, nkjv: {}, prevLetter: null, nextLetter: null, ...letter }}
  volKey="one" theme="dark" markAsReadEnabled={false} onNavigate={() => {}} onHome={() => {}} />).container;
const renderEntry = (entry) => render(<WtlbEntryView entry={{ prevEntry: null, nextEntry: null, ...entry }}
  partLabel="Words To Live By: Part One" volKey="wtlb-one" theme="dark" markAsReadEnabled={false} onNavigate={() => {}} onHome={() => {}} />).container;

/** Where a selection of `words` sits: the painted block holding them, its key, the offsets in it. */
function at(container, words) {
  const el = [...container.querySelectorAll('[data-hl-key][data-hl-dom]')].find((e) => e.textContent.includes(words));
  const start = el.textContent.indexOf(words);
  return { key: el.getAttribute('data-hl-key'), start, end: start + words.length, text: words };
}

const MARKED = ['be wise in your hearts', 'none shall stand', 'I shall return to you', 'Says The Lord.'];
let n = 0;
/** What a reader leaves on one screen: a highlight per phrase, a note over two blocks, a bookmark, a link to an excerpt. */
function markUp(container) {
  const sel = MARKED.map((w) => at(container, w));
  sel.slice(0, 2).forEach((s) => {
    const id = 'hl_' + (++n);
    AnnotationStore.add(s.key, { id, groupId: id, kind: 'highlight', color: 'yellow', start: s.start, end: s.end, text: s.text, created: n, updated: n });
  });
  const gid = 'grp_' + (++n);
  sel.slice(2).forEach((s, i) => {
    AnnotationStore.add(s.key, { id: gid + '_' + i, groupId: gid, kind: 'note', color: 'green', start: s.start, end: s.end, text: s.text, created: n, updated: n });
  });
  NoteStore.set(gid, { color: 'green', fullText: sel[2].text + ' ' + sel[3].text, keys: [sel[2].key, sel[3].key], body: 'kept on its words' });
  BookmarkStore.add({ id: 'bkm_' + (++n), hlKey: sel[1].key, label: 'here', text: sel[1].text, created: n, updated: n });
  LinkStore.add({ id: 'lnk_' + (++n), source: { type: 'bible', key: 'bible:john:3:16', label: 'John 3:16' },
    target: { type: 'letter', key: sel[0].key + ':' + sel[0].start + '-' + sel[0].end, text: sel[0].text, label: 'Fixture' }, created: n });
  return sel;
}

/** Every stored place on this screen, read back against what is drawn now. */
function expectOnTheirWords(container, prefix) {
  const words = (key, start, end) => {
    const el = container.querySelector(`[data-hl-key="${key}"]`);
    return el ? el.textContent.slice(start, end) : null;
  };
  const anns = Object.entries(AnnotationStore.all()).filter(([k]) => k.startsWith(prefix));
  expect(anns.length).toBe(4);
  for (const [k, segs] of anns) for (const a of segs) expect({ key: k, words: words(k, a.start, a.end) }).toEqual({ key: k, words: a.text });
  for (const b of BookmarkStore.all().filter((x) => x.hlKey.startsWith(prefix))) {
    const el = container.querySelector(`[data-hl-key="${b.hlKey}"]`);
    expect(el && el.textContent.includes(b.text)).toBe(true);
  }
  for (const l of LinkStore.all().filter((x) => x.target.key.startsWith(prefix))) {
    const m = /^(.*):(\d+)-(\d+)$/.exec(l.target.key);
    expect(words(m[1], Number(m[2]), Number(m[3]))).toBe(l.target.text);
  }
  for (const g of Object.values(NoteStore.all()).filter((x) => x.keys.some((k) => k.startsWith(prefix)))) {
    expect(g.keys.map((k) => container.querySelector(`[data-hl-key="${k}"]`) !== null)).toEqual(g.keys.map(() => true));
  }
  // The paint draws exactly the marked words, nothing on the new block.
  applyDOMHighlights();
  const painted = [...container.querySelectorAll('mark.hl-dom')].map((m) => m.textContent);
  expect(painted.sort()).toEqual(MARKED.slice().sort());
  expect(container.querySelector(`[data-hl-key="${prefix}5"]`).querySelector('mark')).toBeNull();
}

async function markBothThenBackUp() {
  markUp(renderLetter(LETTER_V1));
  cleanup();
  markUp(renderEntry(ENTRY_V1));
  cleanup();
  await relaunch();
  return disk();
}

describe('a backup keeps every mark on its words across a block inserted above them (address stage)', () => {
  it('v3 (.votbak): back up, the corpus gains a top block, restore into an empty profile', async () => {
    const before = await markBothThenBackUp();
    const built = await buildV3Manifest(exportCtx());
    expect(built.ok).toBe(true);
    const chunks = [];
    await writeContainer(built.manifest, built.mediaEntries, (u8) => chunks.push(u8.slice()));
    await wipeDevice();
    expect(Object.keys(AnnotationStore.all())).toEqual([]);
    const read = await readContainer(new NodeBlob(chunks));
    expect(validateImportEnvelope(read.manifest)).toEqual([]);
    expect(await applyV3(read.manifest, read.entries, importCtx())).toEqual(CLEAN);
    await relaunch();
    expect(await disk()).toEqual(before);
    expectOnTheirWords(renderLetter(LETTER_V2), 'letter:fx-roundtrip:');
    cleanup();
    expectOnTheirWords(renderEntry(ENTRY_V2), 'wtlb:fx-roundtrip-wtlb:');
  }, 30000);

  it('v2 (JSON, every older build): the same', async () => {
    const before = await markBothThenBackUp();
    const built = await buildExportPayload(exportCtx());
    expect(built.ok).toBe(true);
    const text = JSON.stringify(built.payload);
    await wipeDevice();
    expect(await applyImportPayload(JSON.parse(text), importCtx())).toEqual(CLEAN);
    await relaunch();
    expect(await disk()).toEqual(before);
    expectOnTheirWords(renderLetter(LETTER_V2), 'letter:fx-roundtrip:');
    cleanup();
    expectOnTheirWords(renderEntry(ENTRY_V2), 'wtlb:fx-roundtrip-wtlb:');
  }, 30000);

  it('the same marks on positions alone (the old keying) would have slid: the test can tell', async () => {
    await markBothThenBackUp();
    // What every build before the address stage drew for v2: each block keyed by its place.
    const byPlace = { ...LETTER_V2, blocks: LETTER_V2.blocks.map(({ bid: _b, ...b }) => b) };
    const c = renderLetter(byPlace);
    const [k, segs] = Object.entries(AnnotationStore.all()).find(([key]) => key.startsWith('letter:fx-roundtrip:'));
    const el = c.querySelector(`[data-hl-key="${k}"]`);
    expect(el.textContent.slice(segs[0].start, segs[0].end)).not.toBe(segs[0].text);
  }, 30000);
});
