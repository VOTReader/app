/* Makes a library a reader of long standing could have, in BASE, and keeps its raw rows (fx/library.json). */
import { start, boot, sleep } from '../h.mjs';
import { kit } from '../kit.mjs';
import { writeFileSync } from 'node:fs';
const ctx = await start('wt-base', {});
const say = (...a) => console.log(...a);
const k = kit(ctx, say), { page } = ctx, ev = k.ev;
await boot(ctx);
const mark = async (i, k0, n, lead, color) => { const s = await k.select(i, k0, n, lead); if (!s) { say('no words at', i, k0); return; } await sleep(900); await ctx.press(color, { wait: 5000 }); await sleep(400); };
// 1. a letter: marks in the three styles, a note with places, a link, a bookmark
await k.letter(/^Volume Two/, /The Seventh Day/);
await mark(0, 0, 34, 0, /^yellow highlight/i);
await mark(1, 0, 30, 0, /^green highlight/i);
await k.select(2, 0, 60); await sleep(900); await ctx.press(/^note$/i); await sleep(500);
await k.type('textarea', 'Be steadfast. See John 3:16 and Psalm 23:1-3.\nA second line, with more words to fill the row so that it is cut in the list and must be opened to be read to its end, as long notes are.'); await ctx.press(/^save$/i); await sleep(600);
await ctx.press(/^Bookmark/); await sleep(500);
say('letter keys', await ev(() => Object.keys(AnnotationStore.all())));
// 2. another letter of another volume
await k.letter(/^Volume One/, /Chosen by God/).catch((e) => say(e.message.slice(0, 200)));
await mark(1, 0, 25, 0, /^pink highlight/i);
// 3. two chapters
await k.tab('Read'); await ctx.press(/The Bible/); await ctx.press(/^Genesis/); await sleep(600); await ctx.press(/^Chapter 1The/); await sleep(1000);
await mark(0, 0, 20, 0, /^blue highlight/i);
await mark(2, 0, 30, 0, /^orange highlight/i);
say('keys', await ev(() => JSON.stringify(AnnotationStore.all()).slice(0, 1500)));
say('links/bm', await ev(() => JSON.stringify([BookmarkStore.all(), LinkStore.all()])));
say(await k.screen());
await ev(async () => {
  const D = 86400000, now = Date.now();
  // marks of every colour and style, on the words of the first (copies, as the contrast walk makes them)
  const cols = ['yellow', 'green', 'pink', 'red', 'orange', 'blue', 'purple', 'teal', 'brown', 'gray'];
  const all = AnnotationStore.all(), key = Object.keys(all).find((q) => /genesis/.test(q)) || Object.keys(all)[0];
  ['highlight', 'underline', 'squiggle'].forEach((kind, ki) => cols.forEach((color, ci) => { const id = `fx-${kind}-${color}`, s = 40 + (ki * 10 + ci) * 3; AnnotationStore.add(key, { id, groupId: id, kind, color, start: s, end: s + 2, text: `${color} ${kind}`, created: now - (ci + 1) * D, updated: now - (ci + 1) * D }); }));
  // an old note segment (kind note), with its note
  AnnotationStore.add('bible:john:3:16', { id: 'fx-old-note', groupId: 'fx-old-note', kind: 'note', color: 'yellow', start: 0, end: 20, text: 'For God so loved the', created: now - 400 * D, updated: now - 400 * D });
  NoteStore.set('fx-old-note', { body: 'An old note, of the first kind.', notebookIds: [], keys: ['bible:john:3:16'], fullText: 'For God so loved the', color: 'yellow' });
  // notebooks, one with a colour, notes in them
  const a = NotebookStore.add('Steadfast'), b = NotebookStore.add('Prayer'), c = NotebookStore.add('Empty one');
  const id = (n) => (n && n.id) || n; if (NotebookStore.setColor) NotebookStore.setColor(id(b), 'green');
  Object.keys(NoteStore.all()).forEach((g, i) => { NoteStore.toggleNotebook(g, id(i % 2 ? a : b)); });
  // bookmarks of every age
  const T0 = now - 3600000;
  [{ id: 'bkm_1', hlKey: 'bible:john:3:16', label: 'An old one, of a verse', created: T0 - 500 * D, updated: T0 - 500 * D },
    { id: 'bkm_2', hlKey: 'bible:john:3:18', label: 'A second in the same chapter', thought: 'why I kept it', created: T0 - 400 * D, updated: T0 - 300 * D },
    { id: 'bkm_3', hlKey: 'bible:genesis:1:1', label: 'Genesis one', created: T0, updated: T0 },
    { id: 'bkm_4', hlKey: 'letter:the-seventh-day:2', label: 'A line of the letter', thought: 'kept with it', created: T0 - D, updated: T0 - D }].forEach((x) => BookmarkStore.add(x));
  const ep = (book, title, ch, v) => ({ type: 'bible', key: `bible:${book}:${ch}:${v}`, bookId: book, chapter: ch, verse: v, label: `${title} ${ch}:${v}` });
  [{ id: 'lnk_1', created: T0, source: ep('john', 'John', 3, 16), target: ep('romans', 'Romans', 5, 8) },
    { id: 'lnk_2', created: T0 + 1000, source: ep('john', 'John', 1, 1), target: ep('genesis', 'Genesis', 1, 1) },
    { id: 'lnk_3', created: T0 + 2000, source: ep('psalms', 'Psalms', 23, 1), target: ep('john', 'John', 10, 11) }].forEach((x) => LinkStore.add(x));
  // visits of several days
  [['genesis', 'Genesis', 1, 40], ['john', 'John', 3, 9], ['romans', 'Romans', 5, 8], ['john', 'John', 3, 3], ['psalms', 'Psalms', 23, 2], ['matthew-plain', 'Matthew', 5, 1], ['john', 'John', 1, 0]].forEach(([bookId, bookTitle, chapterNum, d], i) => HistoryStore.add({ type: 'chapter', bookId, bookTitle, chapterNum }, now - d * D - i * 60000));
  ReadingStatsStore.recordProgress('v1:john:3', 36, [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11], Array(36).fill(25));
  // a journal: every kind of block, a photo and a voice memo
  const cv = document.createElement('canvas'); cv.width = 320; cv.height = 200; const g = cv.getContext('2d'); g.fillStyle = '#6a8caf'; g.fillRect(0, 0, 320, 200); g.fillStyle = '#e8d8b0'; g.fillRect(40, 40, 120, 90);
  const img = await new Promise((r) => cv.toBlob(r, 'image/png'));
  const pid = await JournalMediaStore.put({ type: 'image', blob: img, mime: 'image/png', width: 320, height: 200 });
  const aid = await JournalMediaStore.put({ type: 'audio', blob: new Blob([new Uint8Array(2048)], { type: 'audio/webm' }), mime: 'audio/webm', duration: 12 });
  const j1 = JournalNotebookStore.add('Mornings'), j2 = JournalNotebookStore.add('Dreams');
  const long = 'Grace and peace to you from the Lord. '.repeat(60);
  const blocks = [{ type: 'h2', text: 'What I read' }, { type: 'p', text: 'I read John 3:16 and Psalm 23:1-3 this morning.' }, { type: 'p', text: long }, { type: 'quote', text: 'Be steadfast.', cite: 'A letter' }, { type: 'divider' },
    { type: 'verse-block', ref: 'John 3:16', bookId: 'john', chapter: 3, verse: 16, text: 'For God so loved the world that He gave His only begotten Son' }, { type: 'chapter-card', bookId: 'john', chapter: 15 }, { type: 'letter-card', volKey: 'two', letterId: 'the-seventh-day' },
    { type: 'note-card', noteGroupId: 'fx-old-note' }, { type: 'bookmark-card', bookmarkId: 'bkm_1' }, { type: 'notebook-card', notebookId: id(a) },
    { type: 'image', mediaId: id(pid), caption: 'The vine, John 15:1' }, { type: 'audio', mediaId: id(aid), duration: 12, samples: null }, { type: 'p', text: 'The end of it.' }];
  const e1 = JournalStore.add({ title: 'Morning reading', blocks, notebookIds: [id(j1)], created: now - 3 * D, updated: now - 3 * D });
  JournalStore.add({ title: 'A second entry', blocks: [{ type: 'p', text: 'Short. See Genesis 1:1.' }, { type: 'journal-card', entryId: e1.id }], notebookIds: [id(j2)], created: now - D, updated: now - D, pinned: true });
  JournalStore.add({ title: '', blocks: [{ type: 'p', text: 'An entry with no title, of an old day.' }], created: now - 500 * D, updated: now - 500 * D });
  WelcomedFlagStore && 0;
});
await sleep(2500);
say(await ev(() => JSON.stringify({ n: Object.keys(NoteStore.all()).length, nb: NotebookStore.list(), j: JournalStore.all().map((e) => [e.id, e.title, e.blocks.length]), jn: JournalNotebookStore.list(), m: 0 }).slice(0, 1500)));
// leave to a page without the app and read the raw rows
await page.goto(ctx.base + '/offline.html', { waitUntil: 'domcontentloaded' }); await sleep(500);
const raw = await ev(async () => {
  const open = (n) => new Promise((ok, no) => { const r = indexedDB.open(n); r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); });
  const all = (db, s) => new Promise((ok, no) => { const out = []; const r = db.transaction(s).objectStore(s).openCursor(); r.onsuccess = () => { const c = r.result; if (!c) { ok(out); return; } out.push([c.key, c.value]); c.continue(); }; r.onerror = () => no(r.error); });
  const pack = async (v) => { if (v instanceof Blob) { const b = new Uint8Array(await v.arrayBuffer()); let s = ''; for (const x of b) s += String.fromCharCode(x); return { __blob: btoa(s), type: v.type }; } if (Array.isArray(v)) return Promise.all(v.map(pack)); if (v && typeof v === 'object') { const o = {}; for (const q of Object.keys(v)) o[q] = await pack(v[q]); return o; } return v; };
  const out = {};
  for (const n of ['votreader', 'vot-journal-media']) { const db = await open(n); out[n] = { version: db.version, stores: {} }; for (const s of db.objectStoreNames) out[n].stores[s] = { keyPath: db.transaction(s).objectStore(s).keyPath, rows: await pack(await all(db, s)) }; db.close(); }
  const ls = {}; for (let i = 0; i < localStorage.length; i++) ls[localStorage.key(i)] = localStorage.getItem(localStorage.key(i));
  return { idb: out, ls };
});
writeFileSync(new URL('./library.json', import.meta.url), JSON.stringify(raw));
for (const [n, d] of Object.entries(raw.idb)) say(n, d.version, Object.entries(d.stores).map(([s, o]) => s + ':' + o.rows.length + '/' + JSON.stringify(o.rows).length).join(' '));
say('ls', Object.keys(raw.ls).join(' '));
say('errors', ctx.errors.slice(0, 5));
await ctx.close();
