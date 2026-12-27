// a browser left as an old build of the app left it, then opened by each copy: what is kept, what is seen
import { both, sleep } from '../h.mjs';
import { kit } from '../kit.mjs';
import { sayStored } from '../stored.mjs';
import { readFileSync } from 'node:fs';
const F = '/tmp/claude-0/s/624242455109/scratchpad/wt-lane/tools/fixtures/';
const read = (f) => JSON.parse(readFileSync(F + f, 'utf8'));
/** rows into a database made at an old version, holding only the stores of that time */
const put = (ctx, name, version, stores, media) => ctx.page.evaluate(async (name, version, stores, media) => {
  const db = await new Promise((ok, no) => { const r = indexedDB.open(name, version); r.onupgradeneeded = () => { for (const s of Object.keys(stores)) r.result.createObjectStore(s, media ? { keyPath: 'id' } : undefined); }; r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); });
  for (const [s, rows] of Object.entries(stores)) if (rows.length) await new Promise((ok, no) => { const t = db.transaction(s, 'readwrite'); for (const [k, v] of rows) { if (media) t.objectStore(s).put(v); else t.objectStore(s).put(v, k); } t.oncomplete = () => ok(0); t.onerror = () => no(t.error); });
  db.close();
}, name, version, stores, media);
const ls = (ctx, o) => ctx.page.evaluate((o) => { for (const [k, v] of Object.entries(o)) if (v != null) localStorage.setItem(k, v); }, o);
const v1 = read('backups/v1-bea5877d6.json').data, v2 = read('backups/v2-ef8834b90.json');
const OLD = { // the names each database version had
  1: ['vot-welcomed', 'vot-about-seen', 'vot-garden-warning-acked', 'vot-recent-nav', 'vot-prophecy-cards', 'vot-journal', 'vot-journal-notebooks', 'vot-journal-index', 'vot-journal-stats', 'vot-bookmarks', 'vot-notebooks', 'vot-history', 'vot-state', 'vot-annotations', 'vot-notes', 'vot-links', 'meta'] };
const asRow = (v) => { try { return typeof v === 'string' ? JSON.parse(v) : v; } catch (_e) { return v; } };
const STATES = {
  // the first builds: every store a string in localStorage, no database at all
  ls: async (ctx) => { await ls(ctx, v1); },
  // a database of the first version, the values as rows, and the state of the time in both places
  db1: async (ctx) => { const s = Object.fromEntries(OLD[1].map((n) => [n, v2.stores[n] !== undefined ? [['v', asRow(v2.stores[n])]] : []])); await put(ctx, 'votreader', 1, s); await ls(ctx, { 'vot-state': v1['vot-state'], 'vot-welcomed': '1' }); },
  // version 9 with a few stores only
  db9: async (ctx) => { const names = [...OLD[1], 'vot-home-order', 'vot-note-default', 'vot-library-order', 'vot-reading-streak', 'vot-garden-pos', 'vot-ann-hint-dismissed', 'vot-reading-stats', 'vot-audio-library']; const w = read('backups/weekly-02424434d.json'); await put(ctx, 'votreader', 9, Object.fromEntries(names.map((n) => [n, (w.stores || {})[n] !== undefined ? [['v', asRow(w.stores[n])]] : []]))); await ls(ctx, { 'vot-welcomed': '1' }); },
  // broken values: a list where an object was, words that are no JSON, null rows
  broken: async (ctx) => { await put(ctx, 'votreader', 14, { 'vot-annotations': [['v', { 'letter:x:0': null, 'bible:john:3:16': [null, { id: 'a', groupId: 'a', kind: 'highlight', color: 'cyan', start: 0, end: 5, text: 'For G' }] }]], 'vot-notes': [['v', { g: null, a: { groupId: 'a', body: 'x' } }]], 'vot-notebooks': [['v', { list: [{ id: 'n1', name: 'A' }, { id: 'n2' }] }]], 'vot-bookmarks': [['v', [{ id: 'b1', hlKey: 'bible:john:3:16' }, null]]], 'vot-links': [['v', [{ id: 'l1' }]]], 'vot-history': [['v', [{ type: 'letter', letterId: 'nothing-like-it', key: 'lt:nothing', ts: 1796256363801 }]]], 'vot-journal': [['v', { list: [{ id: 'j1', blocks: null }, { id: 'j2', title: 't', blocks: [{ type: 'p' }, { type: 'zzz', text: 'q' }] }] }]], 'vot-state': [['v', { tabs: [{ id: 't1', screen: 'no-such-screen' }, { screen: 'letter' }], activeTabIdx: 7, theme: 'sepia' }]], 'vot-audio-library': [['v', { saved: [{ url: 5 }], recent: 'x' }]], 'vot-reading-stats': [['v', { items: { a: { b: 3 } } }]], meta: [] }); await ls(ctx, { 'vot-welcomed': '1', 'vot-state': '{broken' }); },
};
for (const n of ['killed', 'landed', 'refused', 'failed-note', 'failed-kept', 'landed-done']) STATES['restore-' + n] = async (ctx) => { const d = read('restore-states/97bda7084/' + n + '.json'); const names = ['vot-bookmarks', 'vot-notes', 'vot-annotations', 'vot-links', 'vot-reading-plans', 'vot-notebooks', 'vot-journal', 'vot-journal-notebooks', 'vot-state', 'vot-history', 'meta']; await put(ctx, 'votreader', 13, Object.fromEntries(names.map((s) => [s, d.lib[s] !== undefined ? [['v', d.lib[s]]] : []]))); await ctx.page.evaluate(async (rows) => { const db = await new Promise((ok) => { const r = indexedDB.open('vot-merge-undo', 1); r.onupgradeneeded = () => r.result.createObjectStore('undo'); r.onsuccess = () => ok(r.result); }); await new Promise((ok) => { const t = db.transaction('undo', 'readwrite'); for (const [k, v] of rows || []) t.objectStore('undo').put(v, k); t.oncomplete = () => ok(0); t.onerror = () => ok(0); }); db.close(); }, d.undo); await ls(ctx, { ...d.ls, 'vot-welcomed': '1' }); };
const want = (process.argv[2] || Object.keys(STATES).join(',')).split(',');
for (const n of want) await both('old state: ' + n, async (ctx, say) => {
  const k = kit(ctx, say);
  await ctx.page.goto(ctx.base + '/offline.html', { waitUntil: 'domcontentloaded' }); await ctx.page.evaluate(() => { localStorage.clear(); }); await STATES[n](ctx);
  await ctx.go(); await sleep(4500); await ctx.snap('first'); say('focus', await ctx.focus()); say(await ctx.controls()); say('toast', await k.toasts());
  await sayStored(ctx, say, 'after the first start');
  if (await k.ev(() => !!document.querySelector('.tabbar-tab'))) for (const t of ['Yours', 'Read', 'Listen']) { await k.tab(t).catch((e) => say(e.message)); await sleep(900); await ctx.snap('tab ' + t); }
  for (const l of [/^Notes/, /^Highlights/, /^Bookmarks/, /^Links/, /^Journal/]) { await k.tab('Yours').catch(() => {}); if (await ctx.press(l, { wait: 1500 }).catch(() => null)) { await sleep(900); await ctx.snap('list ' + l); } }
  await ctx.go(); await sleep(3500); await ctx.snap('second'); await sayStored(ctx, say, 'after the second start');
}, { max: 10, lines: 8, start: { at: Date.UTC(2026, 11, 4, 4, 0, 0) } });
