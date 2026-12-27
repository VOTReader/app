/* restoreJournalDrafts (2026-12-23): what was written in the journal while nothing could be stored (a full phone)
   waits in vot-journal-draft; the next start puts it into the store. */
import { describe, it, expect, beforeEach, vi } from 'vitest';
import 'fake-indexeddb/auto';
import { restoreJournalDrafts } from './JournalEditorScreen.jsx';
import { JournalStore } from '../../stores/journal-store.js';
import { JournalStatsStore } from '../../stores/journal-stats-store.js';
import { isStoreWriteFenced, setStoreWriteFence } from '../../stores/cached-store.js';

const KEY = 'vot-journal-draft';
const p = (text) => [{ id: 'b1', type: 'p', text }];
const put = (drafts) => localStorage.setItem(KEY, JSON.stringify({ v: 2, drafts }));
const settle = () => new Promise((r) => setTimeout(r, 30));

beforeEach(() => {
  vi.restoreAllMocks(); setStoreWriteFence(false); localStorage.clear();
  JournalStore._resetForTests({ forceLoaded: true });
  Object.assign(globalThis, { JournalStore, JournalStatsStore, isStoreWriteFenced });
});
/** What waits on disk: a draft not marked `durable` is taken up again at the next start. */
const waiting = () => Object.values(JSON.parse(localStorage.getItem(KEY) || '{}').drafts || {}).filter((d) => !d.durable).length;

describe('restoreJournalDrafts', () => {
  it('an entry that never reached the database comes back whole, once, and is counted', async () => {
    const count = vi.spyOn(JournalStatsStore, 'recordNewEntry').mockImplementation(() => {});
    const ts = Date.now() - 5000;
    put({ j_new: { title: 'Full phone', blocks: p('Written while nothing could be saved.'), mood: null, ts, n: 'a' } });
    localStorage.setItem('vot-journal-new-entry-stats', 'j_new');
    restoreJournalDrafts();
    expect(JournalStore.get('j_new')).toMatchObject({ title: 'Full phone', created: ts });
    expect(JournalStore.get('j_new').blocks[0].text).toBe('Written while nothing could be saved.');
    expect(count).toHaveBeenCalledWith(ts);
    expect(localStorage.getItem('vot-journal-new-entry-stats')).toBeNull();
    await vi.waitFor(() => expect(waiting()).toBe(0), 5000);
    JournalStore.remove('j_new');                 // deleted later: it stays deleted
    restoreJournalDrafts();
    expect(JournalStore.get('j_new')).toBeFalsy();
  });

  it('words newer than the entry are saved into it; older ones, and a blank draft, are let go', async () => {
    const a = JournalStore.add({ title: '', blocks: p('') }), b = JournalStore.add({ title: 'B', blocks: p('newer words') });
    put({ [a.id]: { title: 'A', blocks: p('last words'), mood: null, ts: Date.now() + 5, n: '1' },
      [b.id]: { title: 'B', blocks: p('older words'), mood: null, ts: 1, n: '2' },
      j_blank: { title: '', blocks: p(''), mood: null, ts: Date.now(), n: '3' } });
    restoreJournalDrafts();
    expect(JournalStore.get(a.id)).toMatchObject({ title: 'A' });
    expect(JournalStore.get(a.id).blocks[0].text).toBe('last words');
    expect(JournalStore.get(b.id).blocks[0].text).toBe('newer words');
    expect(JournalStore.get('j_blank')).toBeFalsy();
    await vi.waitFor(() => expect(waiting()).toBe(0), 5000);
  });

  // review of batch 54: written within a quarter second of a key, a draft put the page as it was over what another window had saved
  it('what another window saved after the page last saw the entry stays, beside the words typed last', () => {
    const two = (/** @type {string} */ a, /** @type {string} */ b) => [{ id: 'b1', type: 'p', text: a }, { id: 'b2', type: 'p', text: b }];
    const e = JournalStore.add({ title: 'Diary', blocks: two('First line. Written in the first window.', 'Second line.') });
    const was = { title: 'Diary', blocks: two('First line.', 'Second line.') };
    put({ [e.id]: { title: 'Diary', blocks: two('First line.', 'Second line. And in the second'), was, mood: null, ts: Date.now() + 5, n: 'a' } });
    restoreJournalDrafts();
    expect(JournalStore.get(e.id).blocks.map((b) => b.text)).toEqual(['First line. Written in the first window.', 'Second line. And in the second']);
  });

  it('a draft whose words were on disk is never put back (the entry was deleted since)', () => {
    put({ j_gone: { title: 'Gone', blocks: p('deleted on purpose'), mood: null, ts: Date.now(), n: '1', durable: true } });
    restoreJournalDrafts();
    expect(JournalStore.get('j_gone')).toBeFalsy();
  });

  // Chrome writes localStorage to the disk seconds after the page did: a phone that dies in between holds the draft as it
  // was while he wrote, and neither that it was saved nor that it went with its entry.
  it('an entry deleted just before the phone died stays deleted, though its old draft is still on the disk', () => {
    const e = JournalStore.add({ title: 'Diary', blocks: p('all he wrote') });
    const onDisk = { [e.id]: { title: 'Diary', blocks: p('all he'), was: { title: 'Diary', blocks: p('all') }, mood: null, ts: Date.now(), n: 'a' } };
    JournalStore.remove(e.id);
    put(onDisk);
    restoreJournalDrafts();
    expect(JournalStore.get(e.id)).toBeFalsy();
    expect(localStorage.getItem(KEY)).toBeNull();
  });

  it('what is written into it after that, in a window still open on it, comes back', () => {
    const e = JournalStore.add({ title: 'Diary', blocks: p('before') });
    JournalStore.remove(e.id);
    put({ [e.id]: { title: 'Diary', blocks: p('before, and after'), mood: null, ts: Date.now() + 5, n: 'a' } });
    restoreJournalDrafts();
    expect(JournalStore.get(e.id).blocks[0].text).toBe('before, and after');
  });

  it('"Delete all my data" the same: a draft from before it is let go, one written since comes back', () => {
    const old = { j_old: { title: 'Diary', blocks: p('all he'), mood: null, ts: Date.now() - 1, n: 'a' } };
    localStorage.setItem('vot-health-skip', 'clear-all');   // the start after it, with nothing left
    restoreJournalDrafts();
    localStorage.clear(); put(old);                         // the phone died, and its disk had not heard of any of it
    restoreJournalDrafts();
    expect(JournalStore.all()).toEqual([]);
    expect(localStorage.getItem(KEY)).toBeNull();
    // The disk may still hold the word that all was deleted, too: what was written since is not touched by it.
    const kept = JournalStore.add({ title: 'Kept', blocks: p('since') });
    localStorage.setItem('vot-health-skip', 'clear-all');
    put({ j_new: { title: 'New', blocks: p('since too'), mood: null, ts: Date.now() + 5, n: 'a' } });
    restoreJournalDrafts();
    expect(JournalStore.all().map((e) => e.id).sort()).toEqual(['j_new', kept.id].sort());
  });

  it('still not stored: the draft stays for the next start; under the fence nothing is touched', async () => {
    put({ j_new: { title: 'Again', blocks: p('x'), mood: null, ts: Date.now(), n: 'a' } });
    setStoreWriteFence(true);
    restoreJournalDrafts();
    expect(JournalStore.get('j_new')).toBeFalsy();
    setStoreWriteFence(false);
    vi.spyOn(JournalStore, 'whenSaved').mockResolvedValue(false);
    restoreJournalDrafts();
    await settle();
    expect(JSON.parse(localStorage.getItem(KEY)).drafts.j_new.title).toBe('Again');
  });
});
