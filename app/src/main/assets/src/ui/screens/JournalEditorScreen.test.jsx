// @ts-nocheck -- the real stores on the classic globals
/* The journal: what he writes, puts in, moves and deletes is kept, whatever happens to the page, the app or the phone. */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { render, cleanup, act, fireEvent } from '@testing-library/react';
import { JournalEditorScreen, restoreJournalDrafts } from './JournalEditorScreen.jsx';
import { ConfirmStrip } from '../components/ConfirmStrip.jsx';
import { JournalHelpers } from '../../data/journal-helpers.js';
import { JournalStore } from '../../stores/journal-store.js';
import { JournalStatsStore } from '../../stores/journal-stats-store.js';
import { AnnotationStore } from '../../stores/annotation-store.js';
import { NoteStore } from '../../stores/note-store.js';
import { BookmarkStore } from '../../stores/bookmark-store.js';
import { LinkStore } from '../../stores/link-store.js';
import { IDBAdapter } from '../../stores/idb-adapter.js';
import { setRemoteWriteFence, isStoreWriteFenced } from '../../stores/cached-store.js';
import { createPressDrag } from '../../utils/press-drag.js';
import { holdUpdateReload, updateHolds } from '../../utils/update-hold.js';
import { showToast, hideToast, _resetToasts } from '../../utils/toast.js';
import { applyImportPayload } from '../../utils/backup.js';
import { validateStorePayload, validateMediaRecord } from '../../utils/import-validators.js';
import { tap, control, controls, write, hidePage, memoryDisk } from '../test-utils.js';

const DONE = /^done$/i, OPTIONS = /entry options/i, ARRANGE = /move or delete/i, GRIP = /reorder/i, REMOVE = /delete this part/i, YES = /^yes|^delete$/i;
const INSERT = /^insert/i, LINE = /^a divider$/, VOICE = /^voice$/i, KEEP = /^keep the voice note$/, PHOTO = /^photo$/i, UNDO = /^undo/i, REDO = /^redo/i;
const NEW = 'vot-journal-new-entry-stats', YEAR_AGO = Date.now() - 365 * 86400000;
const G = {
  ConfirmStrip, JournalHelpers, JournalStore, JournalStatsStore, AnnotationStore, NoteStore, BookmarkStore, LinkStore, createPressDrag, holdUpdateReload, isStoreWriteFenced, showToast, hideToast,
  ScreenLayout: ({ utility, children }) => <div>{utility?.lead}{utility?.actions}{utility?.menu}{children}</div>, LibraryNav: ({ leftExtras }) => leftExtras ?? null,
  JournalImageBlock: () => null, JournalAudioBlock: () => null, JournalBlockView: () => null,
  JournalInsertSheet: ({ onInsertBlock, onClose }) => <button onClick={() => { onInsertBlock(JournalHelpers.newBlock('divider')); onClose(); }}>a divider</button>,
  JournalRecordingSheet: ({ onSave }) => <button onClick={() => onSave({ mediaId: 'voice', duration: 3, samples: null })}>keep the voice note</button>,
};
let disk, full, page;

const p = (id, text = '') => ({ id, type: 'p', text }), photo = (id) => ({ id: 'part-' + id, type: 'image', mediaId: id }), voice = { id: 'v', type: 'audio', mediaId: 'memo', duration: 3 };
const entry = (blocks, more) => ({ id: 'j1', title: 'Title', blocks, mood: null, tags: [], notebookIds: [], pinned: false, created: YEAR_AGO, updated: YEAR_AGO, ...more });
const library = (...list) => JournalStore.replaceAll({ list });
const open = (id = 'j1') => { page = render(<JournalEditorScreen entryId={id} onBack={() => page.unmount()} />); };
/** The boxes he writes in: the title, then the paragraphs. */
const box = (i) => page.container.querySelectorAll('textarea')[i];
const type = (text, i = 1) => write(text, box(i));
const words = (id = 'j1') => JournalStore.get(id)?.blocks.map((b) => b.mediaId || (b.text ?? b.type));
const ms = (n = 0) => act(async () => { await vi.advanceTimersByTimeAsync(n); });
const leave = () => act(async () => { page.unmount(); });
const pick = (...names) => fireEvent.change(document.querySelector('input[type="file"]'), { target: { files: names.map((n) => new File(['x'], n)) } });
const arrange = () => { if (!controls(REMOVE).some((b) => REMOVE.test(b.getAttribute('aria-label')))) { tap(OPTIONS); tap(ARRANGE); } };
const remove = async (i) => { arrange(); fireEvent.click(controls(REMOVE)[i]); tap(YES); await ms(1); };
/** The app is killed where it stands and begun again: what was on the disk then is all there is (or what another tab made of it). */
async function restart(list) {
  await ms(0);
  const was = [new Map(disk), { ...localStorage }];
  cleanup(); setRemoteWriteFence(false); await ms(0);
  disk.clear(); was[0].forEach((v, k) => disk.set(k, v)); localStorage.clear(); Object.assign(localStorage, was[1]);
  if (list) disk.set('vot-journal/v', { list });
  full = false; JournalStore._resetForTests();
  await JournalStore._hydrate();
  restoreJournalDrafts(); await ms(0);
}

beforeEach(async () => {
  vi.restoreAllMocks(); vi.useFakeTimers();
  disk = memoryDisk(); full = false;
  const put = IDBAdapter.put.getMockImplementation();
  IDBAdapter.put.mockImplementation(async (...a) => { if (full) throw Object.assign(new Error('full'), { name: 'QuotaExceededError' }); return put(...a); });
  Object.assign(globalThis, G, {
    JournalMediaStore: {   // a photo takes a second to save
      compressImage: async (file) => ({ blob: file, width: 1, height: 1 }), get: async () => null, unclaimed: async () => [], delete: vi.fn(async () => {}),
      put: ({ blob }) => new Promise((ok, no) => { setTimeout(() => (blob.name === 'bad' ? no(new Error('not a photo')) : ok(blob.name)), 1000); }),
    },
  });
  localStorage.clear(); modalRegistry._reset(); _resetToasts(); document.body.innerHTML = '';
  for (const s of [JournalStore, JournalStatsStore, AnnotationStore, NoteStore, BookmarkStore, LinkStore]) s._resetForTests({ forceLoaded: true });
});
afterEach(async () => { cleanup(); setRemoteWriteFence(false); await ms(20000); vi.useRealTimers(); for (const k of [...Object.keys(G), 'JournalMediaStore']) delete globalThis[k]; });

describe('what he writes is stored when', () => {
  it.each([
    ['he stops for a moment', () => ms(1300)], ['he turns to another app', hidePage], ['the page goes', () => { window.dispatchEvent(new Event('pagehide')); }],
    ['he taps Done', () => tap(DONE)], ['he goes back', () => page.unmount()],
  ])('%s', async (_when, go) => {
    library(entry([p('a', 'old words')]));
    open();
    type('A new title', 0); type('new words');
    await act(async () => { await go(); });
    expect(JournalStore.get('j1')).toMatchObject({ title: 'A new title', blocks: [p('a', 'new words')] });
  });

  it('he writes on without a pause: it is never more than two seconds behind', async () => {
    library(entry([p('a')]));
    open();
    for (let i = 1; i <= 12; i++) {
      type('word ' + i); await ms(500);
      if (i > 5) expect(Number(words()[0].slice(5))).toBeGreaterThanOrEqual(i - 5);
    }
  });

  it('he puts a voice note in: at once', () => {
    library(entry([p('a')]));
    open();
    tap(VOICE); tap(KEEP);
    expect(words()).toContain('voice');
  });
});

describe('the app is killed, and begun again', () => {
  const typed = async (text, wait) => { type(text); await ms(wait); };

  it('a beat after the last key: the words are there', async () => {
    library(entry([p('a', 'old words')])); open();
    await typed('new words', 400);
    expect(words()).toEqual(['old words']);
    await restart();
    expect(words()).toEqual(['new words']);
  });

  it('with no room on the phone for a save: the words are there, a new entry whole', async () => {
    library(entry([p('a', 'old words')])); await ms(0);
    full = true; vi.spyOn(console, 'error').mockImplementation(() => {});
    const { id } = JournalStore.add(); open(id);
    await typed('written on a full phone', 5000); await leave();
    open(); await typed('new words', 5000);
    await restart();
    expect([words(), words(id)]).toEqual([['new words'], ['written on a full phone']]);
  });

  it('after it was saved, and deleted since: it stays deleted, though its words still stood in a draft', async () => {
    library(entry([p('a', 'old words')])); open();
    await typed('new words', 400);
    const draft = { ...localStorage };
    await ms(1100); await leave();
    JournalStore.remove('j1'); await ms(0);
    Object.assign(localStorage, draft);
    await restart();
    expect(JournalStore.all()).toEqual([]);
  });

  it('what another window wrote meanwhile stays, beside the words typed last', async () => {
    library(entry([p('a', 'One.'), p('b', 'Two.')])); open(); await ms(0);
    await typed('One, and more.', 400);
    await restart([entry([p('a', 'One.'), p('b', 'Two, from there.')], { updated: YEAR_AGO + 5 })]);
    expect(words()).toEqual(['One, and more.', 'Two, from there.']);
  });
});

describe('in a tab that may not save, as another one is open', () => {
  it.each([
    ['only read here, and deleted there: it stays deleted', [], [], undefined],
    ['words written here and taken back are nothing new', ['a body, and more', 'a body'], [p('a', 'a body, and there')], ['a body, and there']],
    ['words written here join those written there', ['a body, and here'], [p('a', 'a body'), p('b', 'And there.')], ['a body, and here', 'And there.']],
  ])('%s', async (_what, here, there, kept) => {
    library(entry([p('a', 'a body')])); await ms(0);
    setRemoteWriteFence(true);
    open(); await ms(0);
    for (const text of here) { type(text); await act(async () => { window.dispatchEvent(new Event('pagehide')); }); }
    await leave();
    await restart(there.length ? [entry(there)] : []);
    expect(words()).toEqual(kept);
  });

  it('left and opened again there, its words are still the only copy, and stay', async () => {
    library(entry([p('a', 'a body')])); await ms(0);
    setRemoteWriteFence(true);
    open(); type('a body, and more'); await leave();
    open(); await ms(0);
    await restart();
    expect(words()).toEqual(['a body, and more']);
  });
});

it('a backup brought back is what the entry then says, not what the phone last had of it', async () => {
  library(entry([p('a', 'the phone’s words')])); open();
  type('the phone’s last words'); await ms(400); await leave();
  await applyImportPayload({ app: 'VOTReader', exportVersion: 2, data: {}, stores: { 'vot-journal': { list: [entry([p('a', 'the backup’s words')])] } }, media: {} }, {
    storesMap: { 'vot-journal': { store: JournalStore, method: 'replaceAll' } }, flagMap: {}, mediaStore: { allIds: async () => [], put: async () => {}, delete: async () => {} }, validateStorePayload, validateMediaRecord,
  });
  open(); await leave();
  expect(words()).toEqual(['the backup’s words']);
});

describe('its date', () => {
  it.each([
    ['opened and left', async () => {}], ['the app put away meanwhile', async () => { hidePage(); }],
    ['a word typed and undone', async () => { type('words, more'); type('words'); await ms(1500); }],
  ])('stays as it was: %s', async (_how, go) => {
    library(entry([p('a', 'words')])); open();
    await act(go); await leave();
    expect(JournalStore.get('j1').updated).toBe(YEAR_AGO);
  });

  it('a day he picks for it is kept, whatever he writes after', async () => {
    library(entry([p('a', 'words')])); open();
    const day = (value) => fireEvent.change(page.container.querySelector('input[type="date"]'), { target: { value } });
    day('0002-03-09');   // a year half typed
    expect(JournalStore.get('j1').created).toBe(YEAR_AGO);
    // an iPhone's wheels tell each year they stop at, and go on into days to come: the entry keeps the day it had
    fireEvent.focus(page.container.querySelector('input[type="date"]'));
    for (const y of ['2023', '2024', '2999']) day(y + '-03-09');
    expect(JournalStore.get('j1').created).toBe(YEAR_AGO);
    day('2024-03-09');
    type('more words'); await leave();
    const { created, updated } = JournalStore.get('j1');
    expect([new Date(created).toDateString(), words()]).toEqual(['Sat Mar 09 2024', ['more words']]);
    expect(updated).toBeGreaterThan(YEAR_AGO);
  });
});

describe('a new entry, left', () => {
  const card = { id: 'c', type: 'chapter-card', bookId: 'john', chapter: 15 };
  it.each([
    ['with nothing in it', { title: '' }, [p('a')], null, false],
    ['with the title a plan gave it', { title: 'Psalms, day 3' }, [p('a')], null, false],
    ['with the card of its page alone', { title: '' }, [card, p('a')], null, false],
    ['with a word under that card', { title: '' }, [card, p('a')], 'Abide.', true],
    ['with a title he gave it', { title: '', write: 'Mine' }, [p('a')], null, true],
    ['with a voice note alone', { title: '' }, [voice], null, true],
  ])('%s', async (_how, { title, write: named }, blocks, text, stays) => {
    library(entry(blocks, { title })); localStorage.setItem(NEW, 'j1');
    open();
    if (named) type(named, 0);
    if (text) type(text);
    await leave();
    expect(!!JournalStore.get('j1')).toBe(stays);
  });

  it('counts once among his entries, from its first words on, and no more once it is emptied', async () => {
    const counted = () => JournalStatsStore.get().totalEntries;
    library(entry([p('a')], { title: '' })); localStorage.setItem(NEW, 'j1');
    open();
    expect(counted()).toBe(0);
    type('first words'); await ms(1500); type('first words, and more'); await ms(1500);
    expect(counted()).toBe(1);
    type(''); await leave();
    expect([JournalStore.get('j1'), counted()]).toEqual([null, 0]);
  });
});

it('the page says Saved only once the words are stored, and that they are not when they could not be', async () => {
  const says = (w) => [...page.container.querySelectorAll('*')].some((el) => !el.children.length && w.test(el.textContent.trim()));
  library(entry([p('a', 'words')])); open(); await ms(0);
  full = true; vi.spyOn(console, 'error').mockImplementation(() => {});
  type('words nobody has'); await ms(1500);
  expect([says(/^saved$/i), says(/not saved/i)]).toEqual([false, true]);
  full = false;
  type('words'); type('words again'); await ms(5000);
  expect([says(/^saved$/i), says(/not saved/i)]).toEqual([true, false]);
});

describe('photos', () => {
  it('words typed while one is saved stay, and it stands under the paragraph he was in', async () => {
    library(entry([p('a', 'first'), p('b', 'second')])); open();
    act(() => { box(1).focus(); });
    pick('sunrise'); await ms(200);
    type('first, and more'); await ms(2000);
    expect(words()).toEqual(['first, and more', 'sunrise', 'second']);
  });

  it('several stand in the order he picked them; one that is no photo is left out', async () => {
    library(entry([p('a', 'words'), p('b', 'end')])); open();
    act(() => { box(1).focus(); });
    pick('one', 'bad', 'two'); await ms(5000); pick('three'); await ms(5000);
    expect(words()).toEqual(['words', 'one', 'two', 'three', 'end']);
  });

  it.each([
    ['it is in the entry', [p('a', 'words')], 'sunrise', () => {}, ['words', 'sunrise']],
    ['it is all a new entry holds, and keeps it', [p('a')], 'sunrise', () => {}, ['sunrise']],
    ['it fails: the empty entry goes', [p('a')], 'bad', () => {}, undefined],
    ['the entry is deleted: nothing comes back', [p('a', 'words')], 'sunrise', () => JournalStore.remove('j1'), undefined],
  ])('he leaves while one is saved: %s', async (_what, blocks, name, then, kept) => {
    library(entry(blocks, { title: '' })); open();
    pick(name); await ms(200); await leave();
    then(); await ms(3000);
    expect(words()?.filter(Boolean)).toEqual(kept);
  });

  it('no update of the app comes between the tap on Photo and the last of them', async () => {
    library(entry([p('a', 'words')])); open();
    fireEvent.pointerDown(control(PHOTO)); tap(PHOTO);
    expect(updateHolds()).toHaveLength(1);
    pick('one', 'two'); fireEvent.pointerDown(document.body); await ms(1500); await leave();
    expect(updateHolds()).toHaveLength(1);
    await ms(5000);
    expect([updateHolds(), words().filter(Boolean)]).toEqual([[], ['words', 'one', 'two']]);
    open(); tap(PHOTO); fireEvent.pointerDown(document.body);   // he picks none, in a browser that does not say so
    expect(updateHolds()).toHaveLength(1);
    vi.spyOn(document, 'hasFocus').mockReturnValue(true); await ms(10000);
    expect(updateHolds()).toEqual([]);
  });
});

describe('Undo', () => {
  const here = () => tap(UNDO, page.container), toast = () => tap(UNDO);
  const marks = () => Object.keys(AnnotationStore.all());
  beforeEach(() => { AnnotationStore.replaceAll({ 'journal:j1:a': [{ id: 'm1', groupId: 'g1', start: 0, end: 3, style: 'highlight', color: 'yellow', text: 'one', created: 1 }] }); });

  it('words written over come back, and go again', async () => {
    library(entry([p('a', 'a prayer of a week')])); open();
    type('x'); await ms(2000);
    here(); await ms(2000);
    expect(words()).toEqual(['a prayer of a week']);
    tap(REDO, page.container); await leave();
    expect(words()).toEqual(['x']);
  });

  it.each([
    ['a moment later', () => ms(1500), toast],
    ['a minute later, by the page’s own button', () => ms(60000), here],
    ['when the entry was left', leave, toast],
    ['when it was left and opened again', async () => { await leave(); open(); }, toast],
  ])('a deleted part comes back %s, where it was, with its marks', async (_when, then, undo) => {
    library(entry([p('a', 'one'), p('b', 'two')])); open();
    await remove(0);
    await then();
    expect(words()).toEqual(['two']);
    act(undo); await leave(); await ms(20000);
    expect([words(), marks()]).toEqual([['one', 'two'], ['journal:j1:a']]);
  });

  it('a deleted photo’s file, and a part’s marks, go only when nothing can bring them back any more', async () => {
    library(entry([p('a', 'one'), photo('sunrise'), p('b', 'two')])); open();
    await remove(0); await remove(0); await ms(60000);
    expect([marks().length, JournalMediaStore.delete.mock.calls]).toEqual([1, []]);
    await leave(); await ms(20000);
    expect([words(), marks(), JournalMediaStore.delete.mock.calls]).toEqual([['two'], [], [['sunrise']]]);
  });

  it('an entry left empty by it is gone, and back with its photo', async () => {
    library(entry([photo('sunrise')], { title: '' })); open();
    await remove(0); await leave();
    expect(JournalStore.get('j1')).toBe(null);
    act(toast); await ms(20000);
    expect([words(), JournalStore.get('j1').created, JournalMediaStore.delete.mock.calls]).toEqual([['sunrise'], YEAR_AGO, []]);
  });
});

describe('the parts of an entry', () => {
  it.each([
    ['under the paragraph he is in, and never splits it', 'hello world', 5, ['hello world', 'divider', 'end']],
    ['before an empty one, where he writes on', '', 0, ['divider', '', 'end']],
  ])('what is put in goes %s', async (_where, text, at, now) => {
    library(entry([p('a', text), p('b', 'end')])); open();
    act(() => { box(1).focus(); box(1).setSelectionRange(at, at); });
    tap(INSERT); tap(LINE); await leave();
    expect(words()).toEqual(now);
  });

  it('Backspace before its first letter joins a paragraph to the one above, but not one that has marks', async () => {
    library(entry([p('a', 'one '), p('b', 'two'), p('c', ' three')]));
    AnnotationStore.replaceAll({ 'journal:j1:c': [{ id: 'm1', groupId: 'g1', start: 0, end: 3, style: 'highlight', color: 'yellow', text: 'th', created: 1 }] });
    open();
    for (const i of [3, 2]) { act(() => { box(i).focus(); box(i).setSelectionRange(0, 0); }); fireEvent.keyDown(box(i), { key: 'Backspace' }); }
    await leave();
    expect(words()).toEqual(['one two', ' three']);
  });

  it('the words he chose are made bold, all of them where he drew a handle on', async () => {
    library(entry([p('a', 'Words of his own')])); open();
    act(() => box(1).focus());
    // An iPhone tells it at the field, and by this event alone.
    for (const to of [8, 12]) act(() => { box(1).setSelectionRange(6, to); box(1).dispatchEvent(new Event('selectionchange', { bubbles: true })); });
    tap(/^bold$/i); await leave();
    expect(words()).toEqual(['Words **of his** own']);
  });

  it.each([
    ['dragged by its handle', () => {
      const at = (i) => 150 + 100 * i;
      [...page.container.querySelectorAll('[data-block-id]')].forEach((el, i) => { el.getBoundingClientRect = () => ({ left: 0, right: 300, width: 300, height: 90, top: at(i), bottom: at(i) + 90 }); });
      const send = (on, name, y) => { const e = new window.MouseEvent(name, { bubbles: true, cancelable: true, clientX: 20, clientY: y }); Object.assign(e, { pointerId: 1, isPrimary: true, pointerType: 'touch' }); act(() => { on.dispatchEvent(e); }); };
      send(controls(GRIP)[0], 'pointerdown', at(0) + 10); send(document, 'pointermove', 380); send(document, 'pointerup', 380);
    }],
    ['by the arrow keys', () => { for (const i of [0, 1]) fireEvent.keyDown(controls(GRIP)[i], { key: 'ArrowDown' }); }],
  ])('a part %s stands where he put it', async (_how, move) => {
    library(entry([p('a', 'one'), p('b', 'two'), p('c', 'three'), p('d', 'four')])); open();
    arrange(); move(); await leave();
    expect(words()).toEqual(['two', 'three', 'one', 'four']);
  });
});
