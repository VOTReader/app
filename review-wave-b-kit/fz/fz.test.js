// @vitest-environment jsdom
// @ts-nocheck
// the second refuter's own trial (removed after the run): random restores, Adds, cuts, writes and Undos on the real merge-undo.js, against a model
import { it, expect } from 'vitest';
import { IDBFactory, IDBKeyRange as FakeKeyRange } from 'fake-indexeddb';
import { beginRestoreUndo, endRestoreUndo, applyMergeUndo, dropRestoreUndo, settleDeadTries, readUndoRecords, topUndo, confirmRestoreUndo } from './merge-undo.js';
import { mergeForRestore } from './data-safety.js';
import { mergeBackup } from './backup-merge.js';
import process from 'node:process';
import fs from 'node:fs';
const OUT = []; const put = (...a) => OUT.push(a.join(' '));
const N = +(process.env.FZ_N || 150), SEED = +(process.env.FZ_SEED || 1), ADDS = process.env.FZ_ADDS !== '0';
const clone = (v) => (v === undefined ? undefined : JSON.parse(JSON.stringify(v)));
const canon = (v) => Array.isArray(v) ? '[' + v.map(canon).join(',') + ']' : v && typeof v === 'object' ? '{' + Object.keys(v).sort().map((x) => JSON.stringify(x) + ':' + canon(v[x])).join(',') + '}' : JSON.stringify(v);
let seed = SEED; const rnd = () => { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return seed / 0x7fffffff; }, R = (n) => Math.floor(rnd() * n), pick = (a) => a[R(a.length)];
let uid = 0, CLOCK = 1.8e12; const tick = (n = 1000 + R(60000)) => (CLOCK += n);
const NAMES = ['vot-annotations', 'vot-notes', 'vot-bookmarks', 'vot-links', 'vot-notebooks', 'vot-journal', 'vot-journal-notebooks', 'vot-reading-plans'];
const w = (who) => who + (++uid);
const IDS = Array.from({ length: 6 }, (_, i) => 'e' + i), NIDS = ['g0', 'g1', 'g2'], BIDS = ['bk0', 'bk1', 'bk2'];
const p = (id, text) => ({ id, type: 'p', text });
function lib(who, t) {   // a library of `who`, everything written before t
  const at = () => t - 1e6 - R(1e9); const L = {}; const media = new Set();
  L['vot-journal'] = { list: IDS.filter(() => rnd() < 0.6).map((id) => { const c = at(); const blocks = [p(id + 'a', 'shared words of ' + id + '.'), ...(rnd() < 0.7 ? [p(id + who, w(who) + ' said ' + w(who) + '.')] : [])]; if (rnd() < 0.4) { const m = 'm' + w(who); media.add(m); blocks.push({ id: id + m, type: 'image', mediaId: m, caption: '' }); } return { id, title: 'T' + id, blocks, notebookIds: [], created: c, updated: c + R(5e5) }; }) };
  L['vot-notes'] = Object.fromEntries(NIDS.filter(() => rnd() < 0.6).map((id) => [id, { body: 'note ' + w(who), keys: ['k'], notebookIds: [], created: at(), updated: at() }]));
  L['vot-bookmarks'] = BIDS.filter(() => rnd() < 0.6).map((id) => ({ id, hlKey: 'bible:psalms:' + (10 + R(80)) + who, label: w(who), thought: '', created: at(), updated: at() }));
  L['vot-links'] = rnd() < 0.5 ? [{ id: 'l' + who, source: { key: 'a' + who }, target: { key: 'b' + who }, created: at() }] : [];
  L['vot-notebooks'] = { list: rnd() < 0.5 ? [{ id: 'nb' + who, name: w(who), created: at(), updated: at() }] : [] };
  L['vot-journal-notebooks'] = { list: rnd() < 0.5 ? [{ id: 'jn' + who, name: w(who), created: at(), updated: at() }] : [] };
  L['vot-annotations'] = Object.fromEntries(NIDS.filter(() => rnd() < 0.6).map((id) => ['bible:x:' + id, [{ id: 'h' + id, groupId: id, kind: 'highlight', color: pick(['y', 'g']), start: 0, end: 5, text: 'x', created: at(), updated: at() }]]));
  L['vot-reading-plans'] = [];
  return { L, media, date: who + '-' + t };
}
const flat = (L) => { const m = new Map(); for (const n of NAMES) { const v = L[n]; if (!v) continue; if (n === 'vot-annotations') { for (const [k, l] of Object.entries(v)) for (const a of l) m.set(n + ' ' + k + ' ' + a.id, a); } else if (n === 'vot-notes') for (const [g, r] of Object.entries(v)) m.set(n + ' ' + g, r); else for (const r of Array.isArray(v) ? v : v.list || []) m.set(n + ' ' + r.id, r); } return m; };
const wordsIn = (r) => (JSON.stringify(r).replace(/\\n/g, ' ').match(/\b(?:me|A|B|now)\d+/g) || []);
class Dies extends Error {}
it('random restores, cuts, writes and Undos', async () => {
  globalThis.IDBKeyRange = FakeKeyRange; const bad = {}; let undos = 0; const say = (k, o) => { bad[k] = (bad[k] || 0) + 1; if (bad[k] <= +(process.env.FZ_SHOW || 2)) put(k, JSON.stringify(o).slice(0, 1800)); };
  for (let n = 0; n < N; n++) {
    globalThis.indexedDB = new IDBFactory(); localStorage.clear(); const log = [];
    const me = lib('me', CLOCK); let LIB = clone(me.L); let MEDIA = new Set(me.media); const MADE = new Map(); let budget = Infinity;
    const spend = () => { if (budget-- <= 0) throw new Dies('dies'); };
    const env = { join: process.env.FZ_CURE ? (a, b, c, o) => mergeForRestore(a, b, c, { ...o, before: true }) : mergeForRestore, idb: { get: async (s, k) => (k === 'v' ? clone(LIB[s]) : undefined), put: async (s, k, v) => { if (k === 'v') { spend(); LIB[s] = clone(v); } }, delete: async (s, k) => { if (k === 'v') { spend(); delete LIB[s]; } } }, mediaStore: { list: async () => [...MEDIA].map((id) => ({ id, created: MADE.get(id) || 1 })), allIds: async () => [...MEDIA], delete: async (id) => { spend(); MEDIA.delete(id); } } };
    const files = [lib('A', CLOCK), lib('B', CLOCK)]; tick();
    const stack = [];   // one per record: { id, before: flat, media, kind, mine: Map name -> words written since }
    const steps = 2 + R(5);
    const write = () => {   // the reader writes: a new entry (perhaps with a photo), or on in one that stands
      const t = tick(); const kind = R(5);
      const J = LIB['vot-journal'] || (LIB['vot-journal'] = { list: [] });
      if (kind < 2 || !J.list.length) { const id = 'new' + (++uid), word = w('now'); const blocks = [p(id + 'a', word)]; if (rnd() < 0.5) { const m = 'mnow' + (++uid); MEDIA.add(m); MADE.set(m, t); blocks.push({ id: id + m, type: 'image', mediaId: m, caption: '' }); } J.list.push({ id, title: '', blocks, notebookIds: [], created: t, updated: t }); stack.forEach((s) => s.mine.set('vot-journal ' + id, { words: [word] })); log.push('new ' + id); }
      else if (kind === 2) { const e = pick(J.list), word = w('now'), b = pick(e.blocks.filter((x) => x.type === 'p')); if (b && rnd() < 0.5) b.text += ' ' + word; else e.blocks.push(p('x' + (++uid), word)); e.updated = t; stack.forEach((s) => { const k = 'vot-journal ' + e.id, h = s.mine.get(k) || { words: [], on: true }; h.words.push(word); s.mine.set(k, h); }); log.push('on ' + e.id + ' ' + word); }
      else if (kind === 3) { const N0 = LIB['vot-notes'] || (LIB['vot-notes'] = {}); const id = pick(NIDS), word = w('now'), was = N0[id]; N0[id] = was ? { ...was, body: was.body + ' ' + word, updated: t } : { body: word, keys: ['k'], notebookIds: [], created: t, updated: t }; stack.forEach((s) => { const k = 'vot-notes ' + id, h = s.mine.get(k) || { words: [], on: true }; h.words.push(word); s.mine.set(k, h); }); log.push('note ' + id + ' ' + word); }
      else { const B = LIB['vot-bookmarks'] || (LIB['vot-bookmarks'] = []); const id = 'bnew' + (++uid), word = w('now'); B.push({ id, hlKey: 'bible:ruth:' + uid, label: word, thought: '', created: t, updated: t }); stack.forEach((s) => s.mine.set('vot-bookmarks ' + id, { words: [word] })); log.push('bookmark ' + id); }
    };
    const restore = async (f, kind, cut) => {
      const now = tick(); const res = kind === 'merge' ? mergeBackup(clone(LIB), clone(f.L), {}) : null, merged = res && res.stores; const pay = merged || f.L; const names = kind === 'merge' ? Object.keys(merged) : NAMES.slice(); if (!names.length) return;
      const had = topUndo(await readUndoRecordsAt()); const before = flat(LIB), mediaBefore = new Set(MEDIA);
      const rec = await beginRestoreUndo(names, env, now, { kind: kind === 'merge' ? 'merge' : 'replace', file: f.date, ...(res && !process.env.FZ_NOTOOK ? { took: res.took } : null) });
      if (!had || rec.id !== had.id) stack.push({ id: rec.id, before, media: mediaBefore, kind, mine: new Map(), names: new Set(names) }); else names.forEach((x) => stack[stack.length - 1].names.add(x));
      const order = names.slice().sort(() => rnd() - 0.5); const upto = cut ? R(order.length + 1) : order.length;
      if (rnd() < 0.5 || !cut) f.media.forEach((m) => MEDIA.add(m));
      for (const name of order.slice(0, upto)) LIB[name] = clone(pay[name]);
      if (cut) { log.push(kind + ' ' + f.date + ' CUT at ' + order.slice(0, upto).join('+')); if (rnd() < 0.5) await endRestoreUndo(rec.id, 'failed'); } else { await endRestoreUndo(rec.id, 'landed'); log.push(kind + ' ' + f.date); }
      tick();
    };
    const realNow = Date.now; Date.now = () => CLOCK; const readUndoRecordsAt = readUndoRecords;
    try {
      let lastFile = null, status = null;
      for (let s = 0; s < steps; s++) {
        const kind = ADDS && rnd() < 0.5 ? 'merge' : 'replace'; const f = lastFile && status === 'cut' && rnd() < 0.75 ? lastFile.f : pick(files); const k = lastFile && status === 'cut' && f === lastFile.f ? (rnd() < 0.85 ? lastFile.kind : kind) : kind;
        const cut = rnd() < 0.55; await restore(f, k, cut); lastFile = { f, kind: k }; status = cut ? 'cut' : 'landed'; await settleDeadTries(null); if (rnd() < 0.7) for (let i = 1 + R(3); i > 0; i--) write();
        if (status === 'landed' && rnd() < 0.3) break;
        if (rnd() < 0.15) break;
      }
      // Undo, perhaps cut once or twice
      for (let top = topUndo(await readUndoRecords()), first = true; top && (first || top.status === 'failed'); top = topUndo(await readUndoRecords()), first = false) {
        const S = stack.find((x) => x.id === top.id); if (!S) { say('no model of the record', { log }); break; }
        for (let c = rnd() < 0.5 ? 1 + R(2) : 0; c > 0; c--) { budget = R(10); try { await endRestoreUndo(top.id, 'undoing'); await applyMergeUndo(top, env); budget = Infinity; } catch (e) { if (!(e instanceof Dies)) throw e; log.push('UNDO CUT'); budget = Infinity; tick(); await settleDeadTries(null); top = topUndo(await readUndoRecords()); if (!top || top.id !== S.id) { say('the copy of a cut Undo is gone', { log }); break; } } }
        if (!top) break; budget = Infinity; await applyMergeUndo(top, env); await dropRestoreUndo(top.id); undos++; log.push('UNDO of ' + top.id.slice(-5) + ' ' + S.kind);
        const got = flat(LIB), why = { log, kind: S.kind };
        for (const [name, r] of S.before) { const g = got.get(name), mine = S.mine.get(name); if (!g) { say('LOST: his record from before', { name, ...why, r }); continue; } if (!mine && canon(g) !== canon(r)) say('CHANGED: his record from before, not written in since', { name, ...why, was: r, is: g }); if (mine) { const have = wordsIn(g); const lost = wordsIn(r).filter((x) => !have.includes(x)); if (lost.length) say('WORDS OF BEFORE LOST in one written on (' + S.kind + ')', { name, lost, ...why, was: r, is: g }); } }
        for (const [name, m] of S.mine) { const g = got.get(name); if (!g) { say('LOST: written since', { name, m, ...why }); continue; } const have = wordsIn(g); const lost = m.words.filter((x) => !have.includes(x)); if (lost.length) say('WORDS SINCE LOST', { name, lost, ...why, is: g }); for (const x of m.words) if (have.filter((y) => y === x).length > 1) { say('WORDS SINCE TWICE', { name, x, ...why, is: g, was: S.before.get(name) }); break; } }
        for (const [name] of got) if (!S.before.has(name) && !S.mine.has(name)) say('TOO MANY: of the backup, never touched', { name, ...why });
        for (const e of (LIB['vot-journal'] || {}).list || []) for (const b of e.blocks) if (b.mediaId && !MEDIA.has(b.mediaId) && (S.media.has(b.mediaId) || /^mnow/.test(b.mediaId))) say('PHOTO LOST (' + S.kind + (S.names.has('vot-journal') ? '' : ', the backup brought nothing for the journal') + ')', { e: e.id, m: b.mediaId, ...why });
        for (const m of S.media) if (!MEDIA.has(m)) say('PHOTO OF BEFORE LOST', { m, ...why });
        stack.splice(stack.indexOf(S), 1);
      }
    } finally { Date.now = realNow; }
  }
  put('TRIALS', N, 'seed', SEED, 'Undos looked at', undos, JSON.stringify(bad, null, 1)); fs.writeFileSync(process.env.FZ_OUT || '/tmp/claude-0/s/011848073382/scratchpad/fz/fz.out', OUT.join('\n') + '\n'); expect(1).toBe(1);
}, 100000);
