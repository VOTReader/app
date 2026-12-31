// @vitest-environment jsdom
/* Merge a backup into what is here (Corbin 11-28: "merging data should be an option too in the app"; the hub's
   ORDER-merge rules 1-12). mergeBackup is pure: the phone's stores and the file's in, the stores to write and the
   counts out. These cases are generated (a seeded random library, then a second one derived from it by the edits a
   second device makes), not hand-picked. */
import { describe, it, expect } from 'vitest';
import { mergeBackup, backupStoresOf, MERGE_PHONE_ONLY } from './backup-merge.js';
import { pagesMarked } from './hl-keys.js';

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

  it('a link to one verse and one from the same words to several, from that verse on, are two', () => {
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

  it('counts what was added per kind and what was already here', () => {
    const A = library(rng(11), 'A');
    const B = JSON.parse(JSON.stringify(A));
    B['vot-notes']['new-g'] = { groupId: 'new-g', notebookIds: [], body: 'n', color: 'yellow', fullText: '', keys: [], created: T0, updated: T0 };
    B['vot-annotations']['bible:ruth:99:1'] = [{ id: 'new-g', groupId: 'new-g', kind: 'highlight', color: 'yellow', start: 0, end: 3, text: 'x', created: T0, updated: T0 },
      { id: 'new-h', groupId: 'new-h', kind: 'underline', color: 'blue', start: 5, end: 9, text: 'y', created: T0, updated: T0 }];
    B['vot-bookmarks'].push({ id: 'new-b', hlKey: 'bible:ruth:4:1', label: 'R', created: T0, updated: T0 });
    B['vot-journal'].list.push({ id: 'new-j', title: 't', blocks: [{ id: 'i', type: 'image', mediaId: 'gone' }], mood: null, tags: [], notebookIds: [], pinned: false, created: T0, updated: T0 });
    const res = mergeBackup(A, B, { phoneMediaIds: [], fileMediaIds: [] });
    expect(res.counts.added).toMatchObject({ notes: 1, highlights: 1, bookmarks: 1, journal: 1 });
    const already = Object.keys(A['vot-notes']).length + groupIds(A['vot-annotations']).size + pagesMarked(A['vot-bookmarks']).size + A['vot-links'].length
      + A['vot-journal'].list.length + A['vot-notebooks'].list.length + A['vot-journal-notebooks'].list.length + A['vot-reading-plans'].length;
    expect(res.counts.already).toBe(already);
    expect(res.missingMedia).toEqual(['gone']);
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

describe('backupStoresOf', () => {
  it('reads a v2/v3 stores block, and an old v1 file\'s JSON strings', () => {
    expect(backupStoresOf({ exportVersion: 2, stores: { 'vot-notes': { a: 1 } } })).toEqual({ 'vot-notes': { a: 1 } });
    expect(backupStoresOf({ data: { 'vot-notes': '{"a":1}', 'vot-bookmarks': 'not json', other: '[]', 'vot-links': '{"__proto__":{"polluted":1}}' } }, ['vot-notes', 'vot-bookmarks', 'vot-links'])).toEqual({ 'vot-notes': { a: 1 } });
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
  it('nothing full, nothing counted', () => {
    const r = run({ [AL]: { saved: [rec('a', 1)], songSaved: ['s1'] } }, { [AL]: { saved: [rec('b', 2)], songSaved: ['s2'] } });
    expect(r.counts.added).toMatchObject({ recordings: 1, songs: 1, playlists: 0 });
    expect(r.counts.full).toEqual({ recordings: 0, songs: 0, playlists: 0, places: 0 });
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
