// @ts-nocheck
/* Merge: what the phone has always stays, what the file has is added once, and Undo puts the disk back as it was. */
import 'fake-indexeddb/auto';
import { describe, it, expect, beforeEach, beforeAll, afterAll, vi } from 'vitest';
import { Blob as NodeBlob } from 'node:buffer';
import { mergeBackup, MERGE_PHONE_ONLY, backupStoresOf } from './backup-merge.js';
import { applyV3, applyImportPayload, RESTORE_LS_KEYS_TOUCHED } from './backup.js';
import { validateStorePayload, validateMediaRecord } from './import-validators.js';
import { takeMergeUndo, saveMergeUndo, readMergeUndo, applyMergeUndo, dropMergeUndo, REPLACE_UNDO_LS_KEYS } from './merge-undo.js';
import { NOTE_DRAFT_KEY, copyNoteDrafts, bringBackNoteDrafts } from './note-draft.js';
import { IDBAdapter } from '../stores/idb-adapter.js';
import { hydrateAllStores } from '../stores/cached-store.js';
import { JournalMediaStore } from '../stores/journal-media-store.js';
import { AnnotationStore } from '../stores/annotation-store.js';
import { NoteStore } from '../stores/note-store.js';
import { BookmarkStore } from '../stores/bookmark-store.js';
import { LinkStore } from '../stores/link-store.js';
import { NotebookStore } from '../stores/notebook-store.js';
import { ReadingPlanStore } from '../stores/reading-plan-store.js';
import { JournalStore, JournalNotebookStore } from '../stores/journal-store.js';
import { JournalStatsStore } from '../stores/journal-stats-store.js';
import { ReadingStreakStore } from '../stores/reading-streak-store.js';
import { ReadingStatsStore } from '../stores/reading-stats-store.js';
import { GardenPosStore } from '../stores/garden-pos-store.js';
import { RecentNavStore } from '../stores/recent-nav-store.js';
import { HistoryStore } from '../stores/history-store.js';
import { ProphecyCardsStore } from '../stores/prophecy-cards-store.js';
import { HomeOrderStore } from '../stores/home-order-store.js';
import { LibraryOrderStore } from '../stores/library-order-store.js';
import { NoteDefaultStore } from '../stores/note-default-store.js';
import { StateStore } from '../stores/state-store.js';
import { AudioLibraryStore } from '../stores/audio-library-store.js';
import { AudioPositionsStore } from '../stores/audio-positions-store.js';
import { WelcomedFlagStore, AboutSeenFlagStore, GardenWarningFlagStore, AnnHintDismissedFlagStore, TourDoneFlagStore } from '../stores/app-flag-stores.js';

describe('the rules', () => {
  /* ── a seeded generator ───────────────────────────────────────────────── */
  /** @param {number} seed */
  function rng(seed) {
    let a = seed >>> 0;
    return () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  }
  const KINDS = ['highlight', 'underline', 'squiggle'];
  const COLORS = ['yellow', 'green', 'blue', 'pink'];
  const BOOKS = ['genesis', 'john', 'ruth', 'acts'];
  const DAY = 86400000;
  const T0 = Date.UTC(2026, 5, 1);
  const isoDay = (/** @type {number} */ ms) => new Date(ms).toISOString().slice(0, 10);

  /** A library as the stores hold it. @param {() => number} r @param {string} tag */
  function library(r, tag) {
    const n = (/** @type {number} */ k) => Math.floor(r() * k);
    /** @type {Record<string, any[]>} */ const ann = {};
    /** @type {Record<string, any>} */ const notes = {};
    const groups = 3 + n(12);
    for (let g = 0; g < groups; g++) {
      const gid = tag + '-g' + g, kind = KINDS[n(3)], color = COLORS[n(4)];
      const created = T0 + n(90) * DAY, updated = created + n(5) * DAY;
      const segs = 1 + n(2);
      for (let s = 0; s < segs; s++) {
        const key = 'bible:' + BOOKS[n(4)] + ':' + (1 + n(5)) + ':' + (1 + n(20));
        const start = n(40), end = start + 1 + n(30);
        (ann[key] = ann[key] || []).push({ id: s ? gid + '-s' + s : gid, groupId: gid, kind, color, start, end, text: 'w' + start, created, updated });
      }
      if (r() < 0.4) notes[gid] = { groupId: gid, notebookIds: [], body: 'note ' + tag + g, color, fullText: 'w', keys: [], created, updated: updated + n(3) * DAY };
    }
    const bookmarks = [], links = [], journal = [], notebooks = [], jnb = [], plans = [];
    for (let i = 0, m = n(6); i < m; i++) bookmarks.push({ id: tag + '-b' + i, hlKey: 'bible:' + BOOKS[n(4)] + ':' + (1 + n(9)) + ':1', label: 'B' + i, thought: r() < 0.3 ? 'why ' + i : undefined, created: T0 + i * DAY, updated: T0 + i * DAY });
    for (let i = 0, m = n(4); i < m; i++) links.push({ id: tag + '-l' + i, source: { type: 'bible', key: 'bible:john:3:' + (1 + n(30)), label: 'a', start: 0, end: 4 }, target: { type: 'letter', key: 'letter:x:' + n(9), label: 'b' }, created: T0 + i * DAY });
    for (let i = 0, m = n(3); i < m; i++) notebooks.push({ id: tag + '-nb' + i, name: 'Notebook ' + tag + i, sortIndex: i, created: T0, updated: T0 + n(9) * DAY });
    for (let i = 0, m = n(3); i < m; i++) jnb.push({ id: tag + '-jnb' + i, name: 'J ' + i, sortIndex: i, created: T0, updated: T0 });
    for (let i = 0, m = n(6); i < m; i++) {
      const created = T0 + n(60) * DAY;
      journal.push({ id: tag + '-j' + i, title: 'Entry ' + tag + i, blocks: /** @type {any[]} */ ([{ id: 'p' + i, type: 'p', text: 'x' }]).concat(r() < 0.3 ? [{ id: 'm' + i, type: 'image', mediaId: tag + '-media' + i }] : []), mood: null, tags: [], notebookIds: [], pinned: false, created, updated: created + n(4) * DAY });
    }
    for (let i = 0, m = n(3); i < m; i++) {
      /** @type {Record<string, string>} */ const ticks = {};
      for (let k = 0, kk = n(10); k < kk; k++) ticks[BOOKS[n(4)] + ':' + (1 + n(20))] = isoDay(T0 + n(60) * DAY);
      plans.push({ id: tag + '-run' + i, plan: 'plan-' + n(4), start: isoDay(T0), status: r() < 0.7 ? 'running' : 'finished', tracks: [], weekdays: [true, true, true, true, true, true, true], segs: [], target: isoDay(T0 + 90 * DAY), ticks, created: T0, updated: T0 + n(30) * DAY });
    }
    /** @type {Record<string, any>} */ const readItems = {};
    for (let i = 0, m = 5 + n(20); i < m; i++) readItems['bible:' + BOOKS[n(4)] + ':' + (1 + n(30))] = 1 + n(3);
    const history = [];
    for (let i = 0, m = n(15); i < m; i++) history.push({ type: 'chapter', key: BOOKS[n(4)] + ':' + (1 + n(30)), ts: T0 + n(90) * DAY + n(1000) });
    history.sort((a, b) => b.ts - a.ts);
    const last = isoDay(T0 + (60 + n(30)) * DAY);
    return {
      'vot-annotations': ann,
      'vot-notes': notes,
      'vot-bookmarks': bookmarks,
      'vot-links': links,
      'vot-notebooks': { list: notebooks },
      'vot-journal': { list: journal },
      'vot-journal-notebooks': { list: jnb },
      'vot-journal-index': { ['bible:john:3']: journal.map((j) => j.id) },
      'vot-journal-stats': { totalEntries: journal.length, currentStreak: n(4), longestStreak: 4 + n(4), lastEntryDate: journal.length ? isoDay(T0 + 50 * DAY) : null, milestonesUnlocked: [] },
      'vot-reading-plans': plans,
      'vot-reading-streak': { currentStreak: 1 + n(9), longestStreak: 10 + n(9), lastReadDate: last, totalDays: 20 + n(40) },
      'vot-reading-stats': { totalWordsRead: n(90000), totalActiveMs: n(9e6), totalCompletions: n(30), rereads: n(5), wordsByDay: { [last]: n(5000) }, wpmSamples: [200 + n(50)], progress: {} },
      'vot-history': history,
      'vot-recent-nav': [{ kind: 'chapter', bookId: BOOKS[n(4)], chapter: 1 + n(9), ts: T0 + n(90) * DAY }],
      'vot-garden-pos': { page: n(40) },
      'vot-home-order': ['a', 'b'],
      'vot-note-default': { style: 'highlight', color: COLORS[n(4)] },
      'vot-state': { tabs: [{ id: tag + '-tab' }], activeTabIdx: 0, theme: tag === 'A' ? 'dark' : 'light', settings: { fontScale: tag === 'A' ? '1' : '1.5' }, activeReadKey: 'bible:john:3', readItems, lastReadChapters: { john: 3 }, lastReadLetterMap: {} },
      'vot-audio-positions': { v: 1, positions: { ['u' + n(4)]: { t: n(500), d: 600, at: T0 + n(90) * DAY } } },
      'vot-audio-library': { saved: [], recent: [], rate: tag === 'A' ? 1 : 1.5, plays: n(40), completions: n(9), songKept: tag === 'A' ? ['s1'] : ['s9'], songSaved: [], songRecent: [] },
    };
  }

  /** What a second device does to a copy of A: drops some, edits some later, edits some EARLIER, adds new ones. */
  function secondDevice(/** @type {any} */ A, /** @type {() => number} */ r) {
    const B = JSON.parse(JSON.stringify(A));
    const later = 400 * DAY, earlier = -400 * DAY;
    for (const k of Object.keys(B['vot-annotations'])) {
      B['vot-annotations'][k] = B['vot-annotations'][k].filter(() => r() > 0.2).map((/** @type {any} */ s) => {
        if (r() < 0.2) return { ...s, color: 'teal', updated: s.updated + later };
        if (r() < 0.1) return { ...s, color: 'grey', updated: s.updated + earlier };
        return s;
      });
      if (!B['vot-annotations'][k].length) delete B['vot-annotations'][k];
    }
    for (const gid of Object.keys(B['vot-notes'])) {
      const roll = r();
      if (roll < 0.2) delete B['vot-notes'][gid];
      else if (roll < 0.45) B['vot-notes'][gid] = { ...B['vot-notes'][gid], body: 'edited later', updated: B['vot-notes'][gid].updated + later };
      else if (roll < 0.6) B['vot-notes'][gid] = { ...B['vot-notes'][gid], body: 'edited earlier', updated: B['vot-notes'][gid].updated + earlier };
    }
    const extra = library(r, 'B' + Math.floor(r() * 1e6));
    for (const [k, segs] of Object.entries(extra['vot-annotations'])) B['vot-annotations'][k] = (B['vot-annotations'][k] || []).concat(segs);
    Object.assign(B['vot-notes'], extra['vot-notes']);
    B['vot-bookmarks'] = B['vot-bookmarks'].filter(() => r() > 0.2).concat(extra['vot-bookmarks']);
    B['vot-links'] = B['vot-links'].concat(extra['vot-links']);
    B['vot-journal'].list = B['vot-journal'].list.map((/** @type {any} */ e) => (r() < 0.3 ? { ...e, title: 'later', updated: e.updated + later } : e)).concat(extra['vot-journal'].list);
    B['vot-notebooks'].list = B['vot-notebooks'].list.concat(extra['vot-notebooks'].list);
    B['vot-reading-plans'] = B['vot-reading-plans'].map((/** @type {any} */ p) => ({ ...p, ticks: { ...p.ticks, ['acts:' + Math.floor(r() * 28 + 1)]: isoDay(T0 + 70 * DAY) } })).concat(extra['vot-reading-plans']);
    for (const [k, v] of Object.entries(extra['vot-state'].readItems)) B['vot-state'].readItems[k] = v;
    B['vot-state'].tabs = [{ id: 'B-tab' }];
    B['vot-state'].theme = 'light';
    B['vot-history'] = B['vot-history'].concat(extra['vot-history']);
    return B;
  }

  const after = (/** @type {any} */ phone, /** @type {any} */ res) => ({ ...phone, ...res.stores });
  const groupIds = (/** @type {any} */ ann) => new Set(Object.values(ann || {}).flat().map((/** @type {any} */ s) => s.groupId || s.id));
  const stamp = (/** @type {any} */ r) => (r && (typeof r.updated === 'number' ? r.updated : typeof r.created === 'number' ? r.created : 0)) || 0;
  const SEEDS = Array.from({ length: 40 }, (_, i) => 1000 + i * 7919);
  const sumAdded = (/** @type {any} */ c) => Object.values(c.added).reduce((a, b) => /** @type {number} */ (a) + /** @type {number} */ (b), 0);

  describe('mergeBackup: the laws (generated libraries)', () => {
    it('merge(A, A) writes nothing and adds 0', () => {
      for (const seed of SEEDS) {
        const A = library(rng(seed), 'A');
        const res = mergeBackup(A, JSON.parse(JSON.stringify(A)));
        expect(Object.keys(res.stores)).toEqual([]);
        expect(sumAdded(res.counts)).toBe(0);
        expect(res.counts.newer).toBe(0);
      }
    });

    it('merge(A, empty) = A', () => {
      for (const seed of SEEDS) {
        const A = library(rng(seed), 'A');
        const res = mergeBackup(A, {});
        expect(res.stores).toEqual({});
        expect(sumAdded(res.counts)).toBe(0);
      }
    });

    it('merge(empty, B) = B, without tabs, settings and the other phone-only parts', () => {
      for (const seed of SEEDS) {
        const B = library(rng(seed), 'B');
        const res = mergeBackup({}, B);
        const out = res.stores;
        for (const name of ['vot-annotations', 'vot-notes', 'vot-bookmarks', 'vot-links', 'vot-notebooks', 'vot-journal', 'vot-journal-notebooks', 'vot-reading-plans', 'vot-history']) {
          if (name in out) expect(out[name]).toEqual(B[name]);
          else expect(B[name] == null || (Array.isArray(B[name]) ? B[name].length === 0 : Object.keys(B[name].list || B[name]).length === 0)).toBe(true);
        }
        for (const name of MERGE_PHONE_ONLY) expect(name in out).toBe(false);
        const st = out['vot-state'];
        expect(st.readItems).toEqual(B['vot-state'].readItems);
        for (const f of ['tabs', 'activeTabIdx', 'theme', 'settings', 'activeReadKey']) expect(f in st).toBe(false);
        expect(out['vot-audio-library'].songKept).toEqual([]);   // downloads are the phone's
      }
    });

    it('every record A had is still there, with A\'s content unless B\'s was edited later', () => {
      for (const seed of SEEDS) {
        const r = rng(seed);
        const A = library(r, 'A');
        const B = secondDevice(A, r);
        const M = after(A, mergeBackup(A, B));
        // highlights, segment by segment
        const bSeg = new Map(Object.values(B['vot-annotations']).flat().map((/** @type {any} */ s) => [s.id, s]));
        const mSeg = new Map(Object.values(M['vot-annotations']).flat().map((/** @type {any} */ s) => [s.id, s]));
        const groupStamp = (/** @type {any} */ ann, /** @type {string} */ gid) => Math.max(0, ...Object.values(ann).flat().filter((/** @type {any} */ s) => (s.groupId || s.id) === gid).map(stamp));
        for (const s of /** @type {any[]} */ (Object.values(A['vot-annotations']).flat())) {
          const gid = s.groupId;
          const bNewer = groupStamp(B['vot-annotations'], gid) > groupStamp(A['vot-annotations'], gid);
          if (!bNewer) expect(mSeg.get(s.id)).toEqual(s);
          else if (bSeg.has(s.id)) expect(mSeg.get(s.id)).toEqual(bSeg.get(s.id));
        }
        expect([...groupIds(A['vot-annotations'])].every((g) => groupIds(M['vot-annotations']).has(g))).toBe(true);
        // the id stores
        for (const [name, list] of /** @type {[string, (x: any) => any[]][]} */ ([
          ['vot-notes', (x) => Object.values(x || {})], ['vot-bookmarks', (x) => x || []], ['vot-links', (x) => x || []],
          ['vot-journal', (x) => (x && x.list) || []], ['vot-notebooks', (x) => (x && x.list) || []],
        ])) {
          const idOf = (/** @type {any} */ x) => x.id || x.groupId;
          const bBy = new Map(list(B[name]).map((x) => [idOf(x), x]));
          const mBy = new Map(list(M[name]).map((x) => [idOf(x), x]));
          for (const a of list(A[name])) {
            expect(mBy.has(idOf(a))).toBe(true);
            const b = bBy.get(idOf(a));
            expect(mBy.get(idOf(a))).toEqual(b && stamp(b) > stamp(a) ? b : a);
          }
        }
      }
    });

    it('merging the same file twice adds 0 the second time', () => {
      for (const seed of SEEDS) {
        const r = rng(seed);
        const A = library(r, 'A');
        const B = secondDevice(A, r);
        const once = after(A, mergeBackup(A, B));
        const twice = mergeBackup(once, B);
        expect(sumAdded(twice.counts)).toBe(0);
        expect(twice.counts.newer).toBe(0);
        expect(Object.keys(twice.stores)).toEqual([]);
      }
    });

    it('the same highlight made twice under two ids is one (the phone\'s); a twin carrying a different note is kept', () => {
      for (const seed of SEEDS) {
        const A = library(rng(seed), 'A');
        const B = JSON.parse(JSON.stringify(A));
        const groupsA = [...groupIds(A['vot-annotations'])];
        let twins = 0, kept = 0;
        for (const gid of groupsA) {
          const twinGid = 'twin-' + gid;
          for (const segs of /** @type {any[][]} */ (Object.values(B['vot-annotations']))) {
            for (const s of segs.slice()) if (s.groupId === gid) segs.push({ ...s, id: s.id.replace(gid, twinGid), groupId: twinGid, created: s.created + 5, updated: s.updated + 5 });
          }
          const note = A['vot-notes'][gid];
          if (note && kept === 0) { B['vot-notes'][twinGid] = { ...note, groupId: twinGid, body: 'different words' }; kept++; }
          else { if (note) B['vot-notes'][twinGid] = { ...note, groupId: twinGid }; twins++; }
        }
        const res = mergeBackup(A, B);
        const M = after(A, res);
        expect(res.counts.twins).toBe(twins);
        expect(groupIds(M['vot-annotations']).size).toBe(groupsA.length + kept);
        if (kept) expect(Object.values(M['vot-notes']).some((/** @type {any} */ n) => n.body === 'different words')).toBe(true);
      }
    });

    it('the same bookmark place or the same link ends twice: one copy, the phone\'s', () => {
      const A = library(rng(5), 'A');
      A['vot-bookmarks'] = [{ id: 'b1', hlKey: 'bible:john:3:16', label: 'J', created: T0, updated: T0 }];
      A['vot-links'] = [{ id: 'l1', source: { type: 'bible', key: 'bible:john:3:16', label: 'a', start: 0, end: 4 }, target: { type: 'letter', key: 'letter:x:1', label: 'b' }, created: T0 }];
      const B = { 'vot-bookmarks': [{ id: 'b2', hlKey: 'bible:john:3:16', label: 'J', created: T0 + 9, updated: T0 + 9 }, { id: 'b3', hlKey: 'bible:john:3:16', label: 'J', thought: 'my own words', created: T0, updated: T0 }],
        'vot-links': [{ id: 'l2', source: { type: 'bible', key: 'bible:john:3:16', label: 'x', start: 0, end: 4 }, target: { type: 'letter', key: 'letter:x:1', label: 'y' }, created: T0 + 9 }] };
      const res = mergeBackup(A, B);
      expect(res.stores['vot-bookmarks'].map((/** @type {any} */ b) => b.id)).toEqual(['b1', 'b3']);   // b3 carries words b1 lacks
      expect('vot-links' in res.stores).toBe(false);
      expect(res.counts.added.bookmarks).toBe(0);   // the chapter had its bookmark: one is shown, with b3's words
      expect(res.counts.twins).toBe(1);             // the link
    });

    it('bookmarks are counted by the page, and a name typed on the other device is kept', () => {
      const bk = (/** @type {string} */ id, /** @type {string} */ hlKey, /** @type {string} */ label, updated = T0) => ({ id, hlKey, label, created: T0, updated });
      const phone = [bk('p1', 'letter:x:2', 'X'), bk('p2', 'bible:ruth:1', 'Ruth 1')];
      // the other device: the same letter under a name of its own, Ruth 1 renamed later, John 3 on two verses (an older version)
      const file = [bk('f1', 'letter:x:2', 'For Anna'), bk('p2', 'bible:ruth:1', 'Where you go', T0 + 5), bk('f3', 'bible:john:3:3', 'Born again'), bk('f4', 'bible:john:3:16', 'Love')];
      const res = mergeBackup({ 'vot-bookmarks': phone }, { 'vot-bookmarks': file });
      expect(res.stores['vot-bookmarks'].map((/** @type {any} */ b) => [b.id, b.label])).toEqual([['p1', 'X'], ['p2', 'Where you go'], ['f1', 'For Anna'], ['f3', 'Born again'], ['f4', 'Love']]);
      expect(res.counts).toMatchObject({ added: { bookmarks: 1 }, newer: 1, already: 1 });
    });

    it('names the entries and notes of the phone whose place the file\'s newer copy took: an Undo has to know', () => {
      const e = (/** @type {string} */ id, /** @type {string} */ text, updated = T0) => ({ id, title: '', created: T0, updated, blocks: [{ id: 'p', type: 'p', text }] });
      const n = (/** @type {string} */ id, /** @type {string} */ body, updated = T0) => ({ [id]: { groupId: id, body, created: T0, updated } });
      const res = mergeBackup({ 'vot-journal': { list: [e('older', 'mine'), e('newer', 'mine', T0 + 9), e('same', 'as here')] }, 'vot-notes': { ...n('g-older', 'mine'), ...n('g-same', 'as here') } },
        { 'vot-journal': { list: [e('older', 'theirs', T0 + 5), e('newer', 'theirs', T0 + 5), e('same', 'as here'), e('new', 'theirs')] }, 'vot-notes': { ...n('g-older', 'theirs', T0 + 5), ...n('g-same', 'as here'), ...n('g-new', 'theirs') } });
      expect(res.took).toEqual(['older', 'g-older']);
      expect(mergeBackup({}, { 'vot-bookmarks': [] }).took).toEqual([]);
    });

    it('a card in an entry follows its bookmark or note to the phone\'s copy of it', () => {
      const mark = (/** @type {string} */ id) => ({ 'bible:john:3:16': [{ id, groupId: id, kind: 'highlight', start: 0, end: 4, created: T0 }] });
      const note = (/** @type {string} */ id) => ({ [id]: { groupId: id, body: 'the same words', keys: ['bible:john:3:16'], created: T0 } });
      const A = { 'vot-bookmarks': [{ id: 'b1', hlKey: 'bible:john:3:16', label: 'J', created: T0 }], 'vot-annotations': mark('g1'), 'vot-notes': note('g1'), 'vot-journal': { list: [] } };
      const B = { 'vot-bookmarks': [{ id: 'b2', hlKey: 'bible:john:3:16', label: 'J', created: T0 + 9 }, { id: 'b3', hlKey: 'bible:john:3:17', label: 'J', created: T0 }], 'vot-annotations': mark('g2'), 'vot-notes': note('g2'),
        'vot-journal': { list: [{ id: 'j1', title: 'E', blocks: [{ id: 'x1', type: 'bookmark-card', bookmarkId: 'b2' }, { id: 'x2', type: 'bookmark-card', bookmarkId: 'b3' }, { id: 'x3', type: 'note-card', noteGroupId: 'g2' }], created: T0, updated: T0 }] } };
      const M = after(A, mergeBackup(A, B));
      expect(M['vot-journal'].list[0].blocks.map((/** @type {any} */ b) => b.bookmarkId || b.noteGroupId)).toEqual(['b1', 'b3', 'g1']);
      expect(B['vot-journal'].list[0].blocks[0].bookmarkId).toBe('b2');   // the file's own copy is not touched
      expect('vot-journal' in mergeBackup(M, B).stores).toBe(false);
    });

    it('two verses linked here and, from the other one, on the second device are one link; to some words of the verse, or to several verses from it on, is another', () => {
      const text = 'For God so loved the world that He gave His only begotten Son';
      const inText = (/** @type {string} */ key, n = text.length) => ({ type: 'bible', key: `${key}:0-${n}`, start: 0, end: n, text: text.slice(0, n) }), chosen = (/** @type {string} */ key) => ({ type: 'bible', key, preview: text });
      const [john, romans] = ['bible:john:3:16', 'bible:romans:8:28'], made = (/** @type {string} */ id, /** @type {any} */ source, /** @type {any} */ target) => ({ id, source, target, created: T0 });
      const here = { 'vot-links': [made('m1', inText(john), chosen(romans))] };
      const there = { 'vot-links': [made('m2', inText(romans), chosen(john)), made('m3', chosen(john), chosen(romans)), made('m4', inText(romans, 16), chosen(john))] };
      expect(mergeBackup(here, there).stores['vot-links'].map((/** @type {any} */ l) => l.id)).toEqual(['m1', 'm4']);

      const link = (/** @type {string} */ id, /** @type {any} */ over) => ({ id, created: T0, source: { type: 'letter', key: 'letter:x:1', start: 0, end: 4 },
        target: { type: 'bible', key: 'bible:john:3:16', verse: 16, ...over } });
      const phone = { 'vot-links': [link('l1', {})] }, file = { 'vot-links': [link('l2', { verseEnd: 18 }), link('l3', {})] };
      expect(mergeBackup(phone, file).stores['vot-links'].map((/** @type {any} */ l) => l.id)).toEqual(['l1', 'l2']);
    });

    it('two plans put together by hand are two, whatever they are called inside; the same one twice is one', () => {
      const own = (/** @type {string} */ id, /** @type {string} */ book, /** @type {number} */ n, /** @type {number} */ read) => ({ id, plan: 'custom', name: book, start: isoDay(T0), status: 'running', created: T0, updated: T0,
        tracks: [{ kind: 'bible', by: 'words', items: Array.from({ length: n }, (_, i) => ({ k: book + ':' + (i + 1), w: 600 })) }], segs: [], weekdays: Array(7).fill(true),
        ticks: Object.fromEntries(Array.from({ length: read }, (_, i) => [book + ':' + (i + 1), isoDay(T0 + i * DAY)])) });
      const A = { 'vot-reading-plans': [own('p1', 'genesis', 50, 3)] }, B = { 'vot-reading-plans': [own('p2', 'romans', 16, 5), own('p3', 'genesis', 50, 4)] };
      const res = mergeBackup(A, B), plans = after(A, res)['vot-reading-plans'];
      expect(plans.map((/** @type {any} */ p) => [p.id, p.name, Object.keys(p.ticks).length])).toEqual([['p1', 'genesis', 4], ['p2', 'romans', 5]]);
      expect(res.counts.added).toMatchObject({ plans: 1, planReadings: 1 });   // 'romans', and genesis 4
    });

    it('plan ticks and read marks only ever grow; a plan both sides run is one, with the ticks of both', () => {
      for (const seed of SEEDS) {
        const r = rng(seed);
        const A = library(r, 'A');
        const B = secondDevice(A, r);
        // the same plan started again on the other device under a new id
        const live = A['vot-reading-plans'].find((/** @type {any} */ p) => p.status === 'running');
        let restarted = false;
        if (live && !A['vot-reading-plans'].some((/** @type {any} */ p) => p !== live && p.plan === live.plan && p.status === 'running')) {
          B['vot-reading-plans'] = B['vot-reading-plans'].filter((/** @type {any} */ p) => !(p.plan === live.plan && p.status === 'running'))
            .concat([{ ...live, id: 'restarted', ticks: { 'ruth:1': isoDay(T0 + 80 * DAY), 'ruth:2': isoDay(T0 + 81 * DAY) }, updated: live.updated + 1 }]);
          restarted = true;
        }
        const res = mergeBackup(A, B);
        const M = after(A, res);
        const mPlans = new Map(M['vot-reading-plans'].map((/** @type {any} */ p) => [p.id, p]));
        for (const p of A['vot-reading-plans']) for (const k of Object.keys(p.ticks)) expect(k in mPlans.get(p.id).ticks).toBe(true);
        // every tick of the file is in some run (its own, or the phone's run of the same plan it joined)
        for (const p of B['vot-reading-plans']) {
          expect(M['vot-reading-plans'].some((/** @type {any} */ m) => Object.keys(p.ticks).every((k) => k in m.ticks))).toBe(true);
        }
        if (restarted) {
          expect(mPlans.has('restarted')).toBe(false);
          expect(Object.keys(mPlans.get(live.id).ticks)).toEqual(expect.arrayContaining(['ruth:1', 'ruth:2']));
        }
        const ri = M['vot-state'].readItems;
        for (const side of [A, B]) for (const [k, v] of Object.entries(side['vot-state'].readItems)) expect(ri[k]).toBeGreaterThanOrEqual(/** @type {number} */ (v));
        // the phone's session stays the phone's
        expect(M['vot-state'].tabs).toEqual(A['vot-state'].tabs);
        expect(M['vot-state'].theme).toBe(A['vot-state'].theme);
        expect(M['vot-state'].settings).toEqual(A['vot-state'].settings);
        expect(M['vot-garden-pos']).toEqual(A['vot-garden-pos']);
        expect(M['vot-audio-library'].rate).toBe(A['vot-audio-library'].rate);
        expect(M['vot-audio-library'].songKept).toEqual(A['vot-audio-library'].songKept);
        // streak and stats never end lower than either side
        for (const side of [A, B]) {
          expect(M['vot-reading-streak'].longestStreak).toBeGreaterThanOrEqual(side['vot-reading-streak'].longestStreak);
          expect(M['vot-reading-streak'].totalDays).toBeGreaterThanOrEqual(side['vot-reading-streak'].totalDays);
          expect(M['vot-reading-stats'].totalWordsRead).toBeGreaterThanOrEqual(side['vot-reading-stats'].totalWordsRead);
        }
        expect(M['vot-journal-stats'].totalEntries).toBe(M['vot-journal'].list.length);
        // the journal stats are rebuilt from the merged entries when the journal changed (rule 11), never lower
        if ('vot-journal' in res.stores) for (const side of [A, B]) expect(M['vot-journal-stats'].longestStreak).toBeGreaterThanOrEqual(side['vot-journal-stats'].longestStreak);
        // history: joined, newest first, no repeats
        const ts = M['vot-history'].map((/** @type {any} */ h) => h.ts);
        expect(ts).toEqual(ts.slice().sort((a, b) => b - a));
        expect(new Set(M['vot-history'].map((/** @type {any} */ h) => h.type + h.key + h.ts)).size).toBe(M['vot-history'].length);
      }
    });

    it('a file part that fails its shape check is left out; the phone keeps its own', () => {
      const A = library(rng(3), 'A');
      const res = mergeBackup(A, { 'vot-bookmarks': 'not a list', 'vot-notes': { x: { groupId: 'x', body: 'k', created: T0, updated: T0 } } },
        { validate: (name, v) => (name === 'vot-bookmarks' && !Array.isArray(v) ? ['not an array'] : []) });
      expect(res.skipped).toEqual(['vot-bookmarks']);
      expect('vot-bookmarks' in res.stores).toBe(false);
      expect(res.stores['vot-notes'].x.body).toBe('k');
    });

    it('never throws on odd input (a store of the wrong type merges as empty)', () => {
      const A = library(rng(4), 'A');
      expect(() => mergeBackup(A, { 'vot-annotations': [1, 2], 'vot-journal': 'x', 'vot-reading-plans': { a: 1 }, 'vot-state': 7, 'vot-history': null })).not.toThrow();
      expect(() => mergeBackup({ 'vot-notes': null, 'vot-state': [] }, library(rng(4), 'B'))).not.toThrow();
    });
  });

  describe('lw-data-20: a full Saved recordings shelf in the file never pushes off the phone\'s own (rule 1)', () => {
    const rec = (/** @type {string} */ id, /** @type {number} */ at) => ({ url: 'https://x/' + id + '.mp3', title: id, savedAt: at });
    it('keeps every recording the phone saved; the file fills only the room left, newest first', () => {
      const phone = { 'vot-audio-library': { saved: Array.from({ length: 60 }, (_, i) => rec('p' + i, 1000 + i)) } };
      const file = { 'vot-audio-library': { saved: Array.from({ length: 80 }, (_, i) => rec('f' + i, 9000 + i)) } };
      const saved = mergeBackup(phone, file).stores['vot-audio-library'].saved;
      const urls = new Set(saved.map((/** @type {any} */ r) => r.url));
      for (const r of phone['vot-audio-library'].saved) expect(urls.has(r.url)).toBe(true);
      expect(saved.length).toBe(100);
      expect(urls.has(rec('f79', 0).url)).toBe(true);   // the file's newest 40 take the room
      expect(urls.has(rec('f39', 0).url)).toBe(false);
      expect(saved.map((/** @type {any} */ r) => r.savedAt)).toEqual(saved.map((/** @type {any} */ r) => r.savedAt).slice().sort((a, b) => b - a));
    });
    it('where a volume\'s listening has come to is the later of the two, and a volume only one side heard stays', () => {
      const at = (/** @type {string} */ id, /** @type {number} */ t) => ({ key: 'one:' + id, url: 'https://x/' + id + '.mp3', title: id, at: t, heard: false });
      const phone = { 'vot-audio-library': { places: { one: at('a', 9), two: at('b', 1) } } };
      const file = { 'vot-audio-library': { places: { one: at('c', 5), two: at('d', 7), three: at('e', 2) } } };
      const places = mergeBackup(phone, file).stores['vot-audio-library'].places;
      expect([places.one.title, places.two.title, places.three.title]).toEqual(['a', 'd', 'e']);
    });
    it('a recording on both sides keeps its later save time and counts once', () => {
      const phone = { 'vot-audio-library': { saved: [rec('a', 5), rec('b', 4)] } };
      const file = { 'vot-audio-library': { saved: [rec('a', 50), rec('c', 3)] } };
      const saved = mergeBackup(phone, file).stores['vot-audio-library'].saved;
      expect(saved.map((/** @type {any} */ r) => r.title)).toEqual(['a', 'b', 'c']);
      expect(saved[0].savedAt).toBe(50);
    });
  });

  describe('lw-data-21: each capped join keeps Merge\'s rule (the phone\'s side never shrinks; logs cut newest first by rule 7)', () => {
    const AL = 'vot-audio-library', AP = 'vot-audio-positions';
    const rec = (/** @type {string} */ id, /** @type {number} */ at) => ({ url: 'https://x/' + id + '.mp3', title: id, savedAt: at, playedAt: at });
    const ids = (/** @type {string} */ p, /** @type {number} */ k) => Array.from({ length: k }, (_, i) => p + String(i).padStart(4, '0'));
    const run = (/** @type {any} */ P, /** @type {any} */ F) => mergeBackup(P, F);

    it('saved recordings: the phone\'s 100 stay, the file\'s newer ones are counted as not fitting', () => {
      const r = run({ [AL]: { saved: ids('p', 100).map((x, i) => rec(x, i)) } }, { [AL]: { saved: ids('f', 7).map((x, i) => rec(x, 500 + i)) } });
      expect(r.stores[AL].saved.filter((/** @type {any} */ x) => x.title[0] === 'p').length).toBe(100);
      expect(r.counts.full).toEqual({ recordings: 7, songs: 0, playlists: 0, places: 0 });
    });
    it('saved songs: the phone\'s all stay at the cap; the file\'s extras are counted', () => {
      const phone = ids('p', 4990), file = ids('f', 20);
      const r = run({ [AL]: { songSaved: phone } }, { [AL]: { songSaved: file.concat(phone.slice(0, 5)) } });
      expect(r.stores[AL].songSaved.slice(0, 4990)).toEqual(phone);
      expect(r.stores[AL].songSaved.length).toBe(5000);
      expect(r.counts.full.songs).toBe(10);
    });
    it('playlists: the phone\'s all stay at the cap; the file\'s extras are counted', () => {
      const set = (/** @type {string} */ k) => ({ k, all: false, grow: false, at: 1 });
      const r = run({ [AL]: { songSets: ids('p', 195).map(set) } }, { [AL]: { songSets: ids('f', 10).map(set) } });
      expect(r.stores[AL].songSets.filter((/** @type {any} */ s) => s.k[0] === 'p').length).toBe(195);
      expect(r.stores[AL].songSets.length).toBe(200);
      expect(r.counts.full.playlists).toBe(5);
    });
    it('places in recordings: the phone\'s all stay even when the file\'s are fresher; a place on both keeps the later touch', () => {
      /** @type {Record<string, any>} */ const mine = {}; /** @type {Record<string, any>} */ const theirs = {};
      ids('p', 150).forEach((u, i) => { mine[u] = { t: 1, at: i }; });
      ids('f', 100).forEach((u, i) => { theirs[u] = { t: 2, at: 1000 + i }; });
      theirs.p0000 = { t: 9, at: 5000 };
      const r = run({ [AP]: { positions: mine } }, { [AP]: { positions: theirs } });
      const got = r.stores[AP].positions;
      for (const u of Object.keys(mine)) expect(u in got).toBe(true);
      expect(Object.keys(got).length).toBe(200);
      expect(got.p0000.t).toBe(9);
      expect('f0099' in got).toBe(true);   // the freshest of the file's take the room
      expect('f0000' in got).toBe(false);
      expect(r.counts.full.places).toBe(50);
    });
    it('recent recordings and history (rule 7): logs joined by time, newest first, cut at the cap', () => {
      const r = run({ [AL]: { recent: ids('p', 30).map((x, i) => rec(x, i)) }, 'vot-history': ids('p', 2000).map((k, i) => ({ type: 'l', key: k, ts: i })) },
        { [AL]: { recent: ids('f', 5).map((x, i) => rec(x, 900 + i)) }, 'vot-history': ids('f', 5).map((k, i) => ({ type: 'l', key: k, ts: 9000 + i })) });
      expect(r.stores[AL].recent.length).toBe(30);
      expect(r.stores[AL].recent[0].title).toBe('f0004');
      expect(r.stores['vot-history'].length).toBe(2000);
      expect(r.stores['vot-history'][0].key).toBe('f0004');
      expect(r.counts.full).toEqual({ recordings: 0, songs: 0, playlists: 0, places: 0 });   // logs are not shelves
    });
    it('a photo of an entry from the file that is on neither side is counted as missing, one that is here is not', () => {
      const e = { id: 'j1', title: 'Prayer', created: 1, updated: 1, blocks: [{ id: 'b1', type: 'image', mediaId: 'gone' }, { id: 'b2', type: 'audio', mediaId: 'here' }] };
      expect(mergeBackup({}, { 'vot-journal': { list: [e] } }, { phoneMediaIds: ['here'] }).missingMedia).toEqual(['gone']);
    });
    it('reading-stats days (rule 5) and link-picker places (rule 7): newest kept at the cap, as the store keeps them', () => {
      /** @type {Record<string, number>} */ const pd = {}; /** @type {Record<string, number>} */ const fd = {};
      for (let i = 0; i < 400; i++) pd['2025-' + String(1000 + i)] = 10;
      for (let i = 0; i < 5; i++) fd['2026-' + String(1000 + i)] = 20;
      const nav = (/** @type {string} */ id, /** @type {number} */ at) => ({ kind: 'letter', letterId: id, ts: at });
      const r = run({ 'vot-reading-stats': { wordsByDay: pd }, 'vot-recent-nav': ids('p', 30).map((x, i) => nav(x, i)) },
        { 'vot-reading-stats': { wordsByDay: fd }, 'vot-recent-nav': ids('f', 3).map((x, i) => nav(x, 900 + i)) });
      const days = Object.keys(r.stores['vot-reading-stats'].wordsByDay).sort();
      expect(days.length).toBe(400);
      expect(days.slice(-5)).toEqual(Object.keys(fd).sort());
      expect(r.stores['vot-recent-nav'].length).toBe(30);
      expect(r.stores['vot-recent-nav'][0].letterId).toBe('f0002');
    });

    /* 12-31: he put a photo and a voice note into an entry on the phone, later wrote a line in it on the tablet, and added the tablet's
       backup on the phone: both were gone from the entry, and a week later from the phone. */
    it('an entry changed later in the file takes its words from there and keeps the photos and voice notes only the phone has', () => {
      const p = (/** @type {string} */ id, /** @type {string} */ text) => ({ id, type: 'p', text }), m = (/** @type {string} */ id, type = 'image') => ({ id: 'b-' + id, type, mediaId: id });
      const journal = (/** @type {number} */ updated, /** @type {any[]} */ blocks) => ({ 'vot-journal': { list: [{ id: 'e', created: 1, updated, blocks }] } });
      const phone = journal(5, [m('first'), p('a', 'words'), m('both'), m('photo'), p('b', 'phone'), m('note', 'audio')]), file = journal(9, [p('a', 'words, and a line'), m('both'), m('tablet')]);
      const once = mergeBackup(phone, file).stores['vot-journal'], [e] = once.list;
      expect(e.blocks.map((/** @type {any} */ b) => b.mediaId || b.text)).toEqual(['first', 'words, and a line', 'both', 'photo', 'tablet', 'note']);
      expect(mergeBackup({ 'vot-journal': once }, file).stores).toEqual({});                                      // the same file again: nothing twice
      expect(mergeBackup(file, { 'vot-journal': once }).stores['vot-journal'].list[0].blocks).toEqual(e.blocks);  // and the tablet gets them too
      expect(mergeBackup(phone, journal(4, [m('older')])).stores).toEqual({});
    });
  });
});

describe('on the real stores', () => {
  /** @type {any} */ (globalThis).Blob = NodeBlob;



  const storesMap = () => ({
    'vot-annotations': { store: AnnotationStore, method: 'replaceAll' }, 'vot-notes': { store: NoteStore, method: 'replaceAll' },
    'vot-bookmarks': { store: BookmarkStore, method: 'replaceAll' }, 'vot-links': { store: LinkStore, method: 'replaceAll' },
    'vot-reading-plans': { store: ReadingPlanStore, method: 'replaceAll' }, 'vot-notebooks': { store: NotebookStore, method: 'replaceAll' },
    'vot-journal': { store: JournalStore, method: 'replaceAll' }, 'vot-journal-notebooks': { store: JournalNotebookStore, method: 'replaceAll' },
    'vot-journal-stats': { store: JournalStatsStore, method: 'replaceAll' },
    'vot-reading-streak': { store: ReadingStreakStore, method: 'replaceAll' }, 'vot-reading-stats': { store: ReadingStatsStore, method: 'replaceAll' },
    'vot-garden-pos': { store: GardenPosStore, method: 'replaceAll' }, 'vot-recent-nav': { store: RecentNavStore, method: 'replaceAll' },
    'vot-history': { store: HistoryStore, method: 'setAll' }, 'vot-prophecy-cards': { store: ProphecyCardsStore, method: 'setAll' },
    'vot-home-order': { store: HomeOrderStore, method: 'set' }, 'vot-library-order': { store: LibraryOrderStore, method: 'set' },
    'vot-note-default': { store: NoteDefaultStore, method: 'replaceAll' }, 'vot-state': { store: StateStore, method: 'set' },
    'vot-audio-library': { store: AudioLibraryStore, method: 'replaceAll' }, 'vot-audio-positions': { store: AudioPositionsStore, method: 'replaceAll' },
  });
  const flagMap = () => ({ 'vot-welcomed': WelcomedFlagStore, 'vot-about-seen': AboutSeenFlagStore, 'vot-garden-warning-acked': GardenWarningFlagStore, 'vot-ann-hint-dismissed': AnnHintDismissedFlagStore, 'vot-tour-done': TourDoneFlagStore });
  const STORE_NAMES = Object.keys(storesMap());
  const ALL = [...Object.values(storesMap()).map((e) => e.store), ...Object.values(flagMap())];
  const flush = () => Promise.all(ALL.map((s) => s.whenSaved()));
  const deleteDb = (/** @type {string} */ name) => new Promise((resolve) => { const req = indexedDB.deleteDatabase(name); req.onsuccess = req.onerror = req.onblocked = () => resolve(undefined); });
  async function relaunch() { await flush(); ALL.forEach((s) => s._resetForTests()); IDBAdapter._resetForTests(); await hydrateAllStores(); await flush(); }
  async function disk() {
    /** @type {Record<string, any>} */ const stores = {};
    for (const name of [...STORE_NAMES, ...Object.keys(flagMap())]) stores[name] = await IDBAdapter.get(name, 'v');
    /** @type {Record<string, any>} */ const media = {};
    for (const id of (await JournalMediaStore.allIds()).sort()) { const r = await JournalMediaStore.get(id); media[id] = Array.from(new Uint8Array(await r.blob.arrayBuffer())); }
    return { stores, media, votes: await IDBAdapter.get('meta', 'song-votes') };
  }
  const T = Date.UTC(2026, 9, 1);
  const seg = (/** @type {string} */ id, /** @type {number} */ start, /** @type {number} */ end, /** @type {number} */ at, kind = 'highlight', color = 'yellow') => ({ id, groupId: id, kind, color, start, end, text: 'words', created: at, updated: at });
  const entry = (/** @type {string} */ id, /** @type {number} */ at, /** @type {string} */ title, /** @type {string | null} */ mediaId) => ({ id, title, blocks: [{ id: 'b0', type: 'chapter-card', bookId: id === 'jo' ? 'gen' : 'john', chapter: 1 }, { id: 'b1', type: 'paragraph', text: 'Read today' }].concat(mediaId ? [{ id: 'b2', type: 'image', mediaId }] : []), mood: null, tags: [], notebookIds: [], pinned: false, created: at, updated: at });

  const PHONE = {
    'vot-annotations': { 'bible:john:3:16': [seg('ph1', 0, 10, T + 50)], 'bible:ruth:1:1': [seg('shared', 2, 8, T + 10)] },
    'vot-notes': { ph1: { groupId: 'ph1', notebookIds: [], body: 'phone thought', color: 'yellow', fullText: 'words', keys: ['bible:john:3:16'], created: T + 50, updated: T + 60 } },
    'vot-bookmarks': [{ id: 'bk1', hlKey: 'bible:acts:2:1', label: 'Acts 2', created: T, updated: T }],
    'vot-journal': { list: [entry('jp', T + 40, 'Phone entry', 'm-shared')] },
    'vot-state': { tabs: [{ id: 'phone-tab', type: 'bible' }], activeTabIdx: 0, theme: 'dark', settings: { fontScale: '1.3' }, readItems: { 'bible:john:3': 1 }, lastReadChapters: { john: 3 }, lastReadLetterMap: {} },
    'vot-garden-pos': { page: 7 },
    'vot-reading-streak': { currentStreak: 2, longestStreak: 9, lastReadDate: '2026-11-27', totalDays: 30 },
  };
  const FILE = {
    'vot-annotations': { 'bible:ruth:1:1': [{ ...seg('shared', 2, 8, T + 90, 'underline', 'blue') }], 'bible:gen:1:1': [seg('old1', 0, 4, T - 90 * 86400000)], 'bible:john:3:16': [seg('twin-of-ph1', 0, 10, T + 1)] },
    'vot-notes': { old1: { groupId: 'old1', notebookIds: [], body: 'from the old phone', color: 'yellow', fullText: 'In the', keys: ['bible:gen:1:1'], created: T - 90 * 86400000, updated: T - 90 * 86400000 },
      'twin-of-ph1': { groupId: 'twin-of-ph1', notebookIds: [], body: 'phone thought', color: 'yellow', fullText: 'words', keys: ['bible:john:3:16'], created: T + 1, updated: T + 1 } },
    'vot-bookmarks': [{ id: 'bk-old', hlKey: 'bible:ps:23:1', label: 'Psalm 23', created: T - 9, updated: T - 9 }],
    'vot-journal': { list: [entry('jo', T - 30 * 86400000, 'Old entry', 'm-old')] },
    'vot-state': { tabs: [{ id: 'old-tab', type: 'letter' }], activeTabIdx: 0, theme: 'light', settings: { fontScale: '2' }, readItems: { 'bible:gen:1': 2, 'bible:john:3': 3 }, lastReadChapters: { john: 1, gen: 1 }, lastReadLetterMap: {} },
    'vot-garden-pos': { page: 200 },
    'vot-reading-streak': { currentStreak: 40, longestStreak: 41, lastReadDate: '2026-10-01', totalDays: 120 },
  };
  const png = (/** @type {number[]} */ bytes) => new NodeBlob([new Uint8Array(bytes)], { type: 'image/png' });

  // The phone's streak fixture last read on 2026-11-27, and ReadingStreakStore breaks a streak two days old when it
  // loads: pin the day after (noon local), or this file fails from 2026-11-29 on. Only Date is faked; IndexedDB and
  // timers keep the real clock.
  beforeAll(() => { vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-11-28T12:00:00') }); });
  afterAll(() => { vi.useRealTimers(); });

  beforeEach(async () => {
    await flush();
    ALL.forEach((s) => s._resetForTests());
    IDBAdapter._resetForTests();
    await deleteDb('votreader');
    await deleteDb(/** @type {string} */ ('vot-merge-undo'));
    await JournalMediaStore.pruneOrphans([]);
    localStorage.clear();
    for (const [name, v] of Object.entries(PHONE)) await IDBAdapter.put(name, 'v', v);
    await IDBAdapter.put('meta', 'song-votes', { s1: { v: 1, at: T } });
    await JournalMediaStore.put({ id: 'm-shared', type: 'image', blob: png([1, 2, 3]), mime: 'image/png', size: 3, created: T });
    await relaunch();
    localStorage.setItem('vot-state', JSON.stringify({ theme: 'dark', settings: { fontStyle: 'classic', fontScale: '1.3' } }));
    localStorage.setItem('vot-note-draft', JSON.stringify({ ph1: 'half a thought' }));
  });

  /** The file as a v3 container's manifest and frames: one photo under the phone's id (other bytes), one of its own. */
  function v3File() {
    const media = [{ id: 'm-shared', type: 'image', mime: 'image/png', size: 4, created: T }, { id: 'm-old', type: 'image', mime: 'image/png', size: 2, created: T }];
    const manifest = { app: 'VOTReader', exportVersion: 3, exportDate: '2026-10-02T00:00:00.000Z', counts: { _media: 2 }, data: { 'vot-state': '{"theme":"light"}' }, stores: FILE, media,
      meta: { 'song-votes': { s2: { v: 1, at: T } } } };
    const bytes = { 'm-shared': [9, 9, 9, 9], 'm-old': [7, 7] };
    const entries = async function* () { for (const m of media) yield { id: m.id, meta: m, blob: png(bytes[/** @type {'m-shared' | 'm-old'} */ (m.id)]) }; };
    return { manifest, entries };
  }

  /** What the flow does: read the phone, merge, keep the Undo copy, write through Restore's path in merge mode. */
  async function mergeIn(/** @type {any} */ manifest, /** @type {any} */ entries, apply = 'v3') {
    /** @type {Record<string, any>} */ const phone = {};
    for (const name of STORE_NAMES) { const v = await IDBAdapter.get(name, 'v'); if (v !== undefined) phone[name] = v; }
    const phoneMedia = await JournalMediaStore.allIds();
    const fileMedia = Array.isArray(manifest.media) ? manifest.media.map((/** @type {any} */ m) => m.id) : Object.keys(manifest.media || {});
    const res = mergeBackup(phone, backupStoresOf(manifest, STORE_NAMES), { validate: validateStorePayload, phoneMediaIds: phoneMedia, fileMediaIds: fileMedia });
    const names = Object.keys(res.stores);
    expect(await saveMergeUndo(await takeMergeUndo(names, { idb: IDBAdapter, mediaStore: JournalMediaStore }, T))).toBe(true);
    const ctx = { storesMap: storesMap(), flagMap: flagMap(), mediaStore: JournalMediaStore, idbAdapter: IDBAdapter, validateStorePayload, validateMediaRecord, merge: { keepMediaIds: phoneMedia } };
    const merged = { ...manifest, exportVersion: apply === 'v3' ? 3 : 2, stores: res.stores, counts: undefined };
    const out = apply === 'v3' ? await applyV3(merged, entries(), ctx) : await applyImportPayload(merged, ctx);
    await relaunch();
    return { res, out };
  }

  describe('Merge through the restore path (real stores)', () => {
    it('adds the file\'s records and photo; the phone\'s records, photo bytes, drafts, shim, tabs and settings stand', async () => {
      const { manifest, entries } = v3File();
      const { res, out } = await mergeIn(manifest, entries);
      expect(out).toMatchObject({ importFailures: 0, writeFailures: 0, skippedStores: [] });
      expect(res.counts.added).toMatchObject({ notes: 1, bookmarks: 1, journal: 1, readMarks: 1 });
      expect(res.counts.twins).toBe(1);   // twin-of-ph1: same range, same style, the same note words
      expect(res.counts.newer).toBe(1);   // 'shared' was restyled later on the old phone
      const d = await disk();
      const groups = Object.values(d.stores['vot-annotations']).flat().map((/** @type {any} */ s) => s.groupId);
      expect(groups.sort()).toEqual(['old1', 'ph1', 'shared']);
      expect(d.stores['vot-annotations']['bible:ruth:1:1'][0]).toMatchObject({ kind: 'underline', color: 'blue' });   // rule 3
      expect(Object.keys(d.stores['vot-notes']).sort()).toEqual(['old1', 'ph1']);
      expect(d.stores['vot-notes'].ph1.body).toBe('phone thought');
      expect(d.stores['vot-bookmarks'].map((/** @type {any} */ b) => b.id)).toEqual(['bk1', 'bk-old']);
      expect(d.stores['vot-journal'].list.map((/** @type {any} */ e) => e.id)).toEqual(['jp', 'jo']);
      // photos: the phone's bytes kept under its id; the file's own photo added; none removed
      expect(d.media).toEqual({ 'm-old': [7, 7], 'm-shared': [1, 2, 3] });
      // the phone's session and setup
      expect(d.stores['vot-state'].tabs).toEqual(PHONE['vot-state'].tabs);
      expect(d.stores['vot-state'].theme).toBe('dark');
      expect(d.stores['vot-state'].settings).toEqual({ fontScale: '1.3' });
      expect(d.stores['vot-state'].readItems).toEqual({ 'bible:john:3': 3, 'bible:gen:1': 2 });
      expect(d.stores['vot-state'].lastReadChapters).toEqual({ gen: 1, john: 3 });
      expect(d.stores['vot-garden-pos']).toEqual({ page: 7 });
      expect(d.stores['vot-reading-streak']).toMatchObject({ currentStreak: 2, lastReadDate: '2026-11-27', longestStreak: 41, totalDays: 120 });
      expect(localStorage.getItem('vot-state')).toContain('"fontScale":"1.3"');
      expect(localStorage.getItem('vot-note-draft')).toContain('half a thought');
      // Liked Songs join
      expect(Object.keys(d.votes).sort()).toEqual(['s1', 's2']);
    });

    it('a note half written stays as it is, and so does its copy in IndexedDB (note-draft.js), read yet or not', async () => {
      await IDBAdapter.put('meta', NOTE_DRAFT_KEY, 'what a browser that died left there');
      const { manifest, entries } = v3File();
      await mergeIn(manifest, entries);
      expect(await IDBAdapter.get('meta', NOTE_DRAFT_KEY)).toBe('what a browser that died left there');
    });

    it('Undo puts the disk back exactly as it was before the merge, photos included', async () => {
      await relaunch();   // the stores settle their own loaded shape first (reading stats fills its fields on a load)
      const before = await disk();
      const { manifest, entries } = v3File();
      await mergeIn(manifest, entries);
      expect(await disk()).not.toEqual(before);
      const copy = await readMergeUndo();
      expect(copy).toBeTruthy();
      await flush();
      await applyMergeUndo(/** @type {any} */ (copy), { idb: IDBAdapter, mediaStore: JournalMediaStore });
      await dropMergeUndo();
      await relaunch();
      expect(await disk()).toEqual(before);
      expect(await readMergeUndo()).toBeNull();
    });

    it('a v2 JSON file and an old v1 file merge too, and merging the same file twice adds nothing', async () => {
      const v2 = { app: 'VOTReader', exportVersion: 2, exportDate: '2026-10-02T00:00:00.000Z', data: {}, stores: FILE,
        media: { 'm-old': { type: 'image', mime: 'image/png', size: 2, created: T, data: btoa(String.fromCharCode(7, 7)) } } };
      await mergeIn(v2, null, 'v2');
      const once = await disk();
      expect(once.media['m-old']).toEqual([7, 7]);
      const again = await mergeIn(v2, null, 'v2');
      expect(Object.keys(again.res.stores)).toEqual([]);
      expect(await disk()).toEqual(once);
      /** @type {Record<string, string>} */ const data = {};
      for (const [k, v] of Object.entries(FILE)) data[k] = JSON.stringify(v);
      const v1 = { app: 'VOTReader', exportDate: '2026-01-01T00:00:00.000Z', data };
      const third = await mergeIn(v1, null, 'v2');
      expect(Object.keys(third.res.stores)).toEqual([]);
    });
  });

  /* lw-data-1 (audit data-2): Replace gets Merge's Undo. The flow keeps every part and flag a restore can write, the
     localStorage keys it rewrites or drops, the Liked Songs and the media ids before the first write, and Replace leaves
     the phone's photos the backup lacks on disk (keepPhoneMedia) so Undo finds them. */
  describe('Replace with Undo (real stores)', () => {
    /** What the flow does for Replace: keep the copy, then today's restore with keepPhoneMedia. */
    async function replaceIn(/** @type {any} */ manifest, /** @type {any} */ entries, apply = 'v3') {
      const names = STORE_NAMES.concat(Object.keys(flagMap()));
      const copy = await takeMergeUndo(names, { idb: IDBAdapter, mediaStore: JournalMediaStore }, T, { kind: 'replace', lsKeys: REPLACE_UNDO_LS_KEYS });
      expect(await saveMergeUndo(copy)).toBe(true);
      const ctx = { storesMap: storesMap(), flagMap: flagMap(), mediaStore: JournalMediaStore, idbAdapter: IDBAdapter, validateStorePayload, validateMediaRecord, keepPhoneMedia: true };
      const out = apply === 'v3' ? await applyV3(manifest, entries(), ctx) : await applyImportPayload(manifest, ctx);
      await relaunch();
      return out;
    }
    const lsNow = () => Object.fromEntries(REPLACE_UNDO_LS_KEYS.map((k) => [k, localStorage.getItem(k)]));

    beforeEach(async () => {
      // a photo only this phone has, and a flag the file clears
      await JournalMediaStore.put({ id: 'm-phone-only', type: 'audio', blob: png([5, 5, 5, 5, 5]), mime: 'audio/webm', size: 5, created: T });
      TourDoneFlagStore.set();
      localStorage.setItem('vot-journal-draft', JSON.stringify({ title: 'half an entry' }));
      await relaunch();
    });

    it('the backup replaces the phone\'s records, yet the photos and voice notes only the phone had stay on disk', async () => {
      const { manifest, entries } = v3File();
      manifest.stores = { ...FILE, 'vot-tour-done': false };
      const out = await replaceIn(manifest, entries);
      expect(out).toMatchObject({ importFailures: 0, writeFailures: 0, skippedStores: [] });
      const d = await disk();
      expect(d.stores['vot-bookmarks'].map((/** @type {any} */ b) => b.id)).toEqual(['bk-old']);
      expect(d.stores['vot-journal'].list.map((/** @type {any} */ e) => e.id)).toEqual(['jo']);
      expect(d.stores['vot-tour-done']).toBe(false);
      expect(localStorage.getItem('vot-journal-draft')).toBeNull();
      // the file's photo bytes under the shared id, its own photo, and the phone's voice note kept for Undo
      expect(d.media).toEqual({ 'm-old': [7, 7], 'm-phone-only': [5, 5, 5, 5, 5], 'm-shared': [9, 9, 9, 9] });
    });

    for (const apply of ['v3', 'v2']) {
      it(`Undo puts the disk, the flags and the drafts back exactly as they were before the Replace (${apply})`, async () => {
        await relaunch();
        const before = await disk();
        const lsBefore = lsNow();
        let manifest, entries;
        if (apply === 'v3') ({ manifest, entries } = v3File());
        else {
          manifest = { app: 'VOTReader', exportVersion: 2, exportDate: '2026-10-02T00:00:00.000Z', data: { 'vot-state': '{"theme":"light"}' }, stores: { ...FILE, 'vot-tour-done': false },
            media: { 'm-old': { type: 'image', mime: 'image/png', size: 2, created: T, data: btoa(String.fromCharCode(7, 7)) } } };
          entries = null;
        }
        await replaceIn(manifest, entries, apply);
        expect(await disk()).not.toEqual(before);
        expect(lsNow()).not.toEqual(lsBefore);
        const copy = await readMergeUndo();
        expect(copy && copy.kind).toBe('replace');
        await flush();
        await applyMergeUndo(/** @type {any} */ (copy), { idb: IDBAdapter, mediaStore: JournalMediaStore });
        await dropMergeUndo();
        await relaunch();
        const after = await disk();
        // the shared id's bytes are the backup's: one id is one photo, and Replace takes the backup's copy of it
        expect({ ...after, media: { ...after.media, 'm-shared': null } }).toEqual({ ...before, media: { ...before.media, 'm-shared': null } });
        expect(Object.keys(after.media).sort()).toEqual(Object.keys(before.media).sort());
        expect(lsNow()).toEqual(lsBefore);
      });
    }

    // The drafts stand in IndexedDB too (note-draft.js, 2026-12-27), and each start makes one of the key and that copy.
    for (const apply of ['v3', 'v2']) {
      it(`a note half written on the phone is not offered over the restored note, and is there again after Undo (${apply})`, async () => {
        const words = JSON.stringify({ v: 1, drafts: { ph1: { body: 'half a thought', ts: T } } }), now = () => localStorage.getItem(NOTE_DRAFT_KEY);
        localStorage.setItem(NOTE_DRAFT_KEY, words);
        await copyNoteDrafts();
        const v3 = v3File();
        const v2 = { app: 'VOTReader', exportVersion: 2, exportDate: '2026-10-02T00:00:00.000Z', data: {}, stores: FILE, media: {} };
        await replaceIn(apply === 'v3' ? v3.manifest : v2, v3.entries, apply);
        expect(now()).not.toContain('half a thought');
        const replaced = /** @type {string} */ (now());
        await bringBackNoteDrafts();
        expect(now()).not.toContain('half a thought');
        localStorage.setItem(NOTE_DRAFT_KEY, words);   // the browser died before that was on the disk
        await bringBackNoteDrafts();
        expect(now()).not.toContain('half a thought');
        const undo = async () => { await applyMergeUndo(/** @type {any} */ (await readMergeUndo()), { idb: IDBAdapter, mediaStore: JournalMediaStore }); };
        await undo();
        expect(now()).toBe(words);
        localStorage.setItem(NOTE_DRAFT_KEY, replaced);   // it died again, and the disk has the Replace, not yet its Undo
        await bringBackNoteDrafts();
        expect(now()).toContain('half a thought');

        // and where the database refuses the copy that one time
        localStorage.setItem(NOTE_DRAFT_KEY, replaced); await IDBAdapter.put('meta', NOTE_DRAFT_KEY, replaced);
        const put = IDBAdapter.put;
        const refuses = vi.spyOn(IDBAdapter, 'put').mockImplementation(async (s, k, v) => { if (k === NOTE_DRAFT_KEY) throw new Error('refused'); return put.call(IDBAdapter, s, k, v); });
        await undo(); refuses.mockRestore();
        await bringBackNoteDrafts();
        expect(now()).toContain('half a thought');
      });
    }

    it('Undo keeps every localStorage key a restore rewrites or drops', () => {
      for (const k of RESTORE_LS_KEYS_TOUCHED) expect(REPLACE_UNDO_LS_KEYS).toContain(k);
    });
  });
});
