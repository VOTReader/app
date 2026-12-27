// A rich library, made through the app's own stores on a running page. who: a name mixed into every id and text.
const k = require('./kit.cjs');
async function make(page, who, o = {}) {
  return page.evaluate(async ({ who, o }) => {
    const W = window, now = Date.now() - (o.ago || 3 * 864e5);
    const canvas = document.createElement('canvas'); canvas.width = o.px || 640; canvas.height = o.px || 480; const c = canvas.getContext('2d');
    for (let i = 0; i < 40; i++) { c.fillStyle = `hsl(${(i * 37 + who.length * 50) % 360} 60% 50%)`; c.fillRect((i * 53) % canvas.width, (i * 91) % canvas.height, 90, 70); }
    c.fillStyle = '#fff'; c.font = '48px serif'; c.fillText(who, 40, 80);
    const png = await new Promise((r) => canvas.toBlob(r, 'image/jpeg', 0.9));
    const sr = 8000, n = 16000, buf = new ArrayBuffer(44 + n * 2), v = new DataView(buf); const str = (a, s) => { for (let i = 0; i < s.length; i++) v.setUint8(a + i, s.charCodeAt(i)); };
    str(0, 'RIFF'); v.setUint32(4, 36 + n * 2, true); str(8, 'WAVE'); str(12, 'fmt '); v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true); v.setUint32(24, sr, true); v.setUint32(28, sr * 2, true); v.setUint16(32, 2, true); v.setUint16(34, 16, true); str(36, 'data'); v.setUint32(40, n * 2, true);
    for (let i = 0; i < n; i++) v.setInt16(44 + i * 2, Math.round(Math.sin(2 * Math.PI * 440 * i / sr) * 9000), true);
    const wav = new Blob([buf], { type: 'audio/wav' });
    const img = await W.JournalMediaStore.put({ type: 'image', blob: png, width: canvas.width, height: canvas.height });
    const aud = await W.JournalMediaStore.put({ type: 'audio', blob: wav, duration: 2 });
    const id = (s) => who + '-' + s;
    // highlights, a note on one, an underline
    W.AnnotationStore.add('bible:genesis:1:1', { id: id('hl'), groupId: id('hl'), kind: 'highlight', color: 'yellow', start: 0, end: 16, text: 'In the beginning', created: now, updated: now });
    W.AnnotationStore.add('bible:john:3:16', { id: id('note'), groupId: id('note'), kind: 'highlight', color: 'green', start: 0, end: 7, text: 'For God', created: now, updated: now });
    W.NoteStore.set(id('note'), { body: o.noteBody || who + ' note: loved so much', keys: ['bible:john:3:16'], notebookIds: [], created: now, updated: now });
    W.AnnotationStore.add('letter:the-wide-path:2', { id: id('ul'), groupId: id('ul'), kind: 'underline', color: 'blue', start: 3, end: 22, text: 'line of a letter', created: now, updated: now });
    // bookmarks: one both devices share by place and name, one of its own
    W.BookmarkStore.add({ id: id('bkm'), hlKey: 'bible:psalms:23', label: 'Psalm 23', thought: '', created: now, updated: now });
    W.BookmarkStore.add({ id: id('bkm2'), hlKey: o.lineBookmark || 'letter:the-wide-path', label: who + ' letter bookmark', thought: '', created: now + 5, updated: now + 5 });
    W.LinkStore.add({ id: id('lnk'), source: { key: 'bible:genesis:1:1', start: 0, end: 12, text: 'In the begin', type: 'bible', bookId: 'genesis', chapter: 1, verse: 1 }, target: { key: 'bible:john:1:1', start: 0, end: 12, text: 'In the begin', type: 'bible', bookId: 'john', chapter: 1, verse: 1 }, created: now });
    const nb = W.NotebookStore.add(who + ' notebook'); const jnb = W.JournalNotebookStore.add(who + ' journal book');
    const H = W.JournalHelpers; const B = (t, x) => H.newBlock(t, x);
    const other = W.JournalStore.add({ id: 'j_' + who + '_2', title: who + ' second entry', blocks: [B('p', { text: who + ' second words' })], created: now - 1000, updated: now - 1000 });
    W.JournalStore.add({ id: 'j_' + who + '_1', title: who + ' entry', created: now, updated: now, tags: ['prayer'], notebookIds: jnb ? [jnb.id] : [], blocks: [
      B('p', { text: who + ' first paragraph with **bold** and _italic_ words and a verse {{ref:John 3:16}}.' }),
      B('image', { mediaId: img, caption: who + ' photo' }), B('audio', { mediaId: aud, duration: 2, samples: null }),
      B('letter-card', { volKey: 'one', letterId: 'the-wide-path', title: 'The Wide Path' }), B('chapter-card', { bookId: 'john', chapter: 3 }),
      B('bookmark-card', { bookmarkId: id('bkm') }), B('bookmark-card', { bookmarkId: id('bkm2') }), B('note-card', { noteGroupId: id('note') }), B('journal-card', { entryId: other.id }),
      B('notebook-card', { notebookId: nb && nb.id }), B('quote', { text: who + ' quote', cite: 'John 1:1' }), B('divider'), B('p', { text: who + ' last paragraph.' }),
    ] });
    if (W.AudioLibraryStore) { try { W.AudioLibraryStore.setSongSaved && W.AudioLibraryStore.setSongSaved(o.song || 'vs-1', true); } catch (_e) { /* */ } }
    const names = ['JournalStore', 'JournalNotebookStore', 'JournalStatsStore', 'AnnotationStore', 'NoteStore', 'BookmarkStore', 'LinkStore', 'NotebookStore', 'AudioLibraryStore', 'ReadingPlanStore', 'StateStore'];
    await Promise.all(names.map((s) => W[s] && W[s].whenSaved ? W[s].whenSaved() : null));
    await W.JournalStore.linkMediaWhenSaved([img, aud]);
    return { img, aud, nb: nb && nb.id, jnb: jnb && jnb.id };
  }, { who, o });
}
/** the whole library as it is on the disk, by store, with a hash of each photo and voice note */
async function all(page) {
  return page.evaluate(async () => {
    const out = {};
    const names = await new Promise((ok, no) => { const r = indexedDB.open('votreader'); r.onerror = () => no(r.error); r.onsuccess = () => { const x = [...r.result.objectStoreNames]; r.result.close(); ok(x); }; });
    for (const n of names) if (n !== 'offline-songs' && n !== 'meta') { const v = await window.IDBAdapter.get(n, 'v'); if (v !== undefined) out[n] = v; }
    const media = {};
    await new Promise((ok) => { const r = indexedDB.open('vot-journal-media'); r.onerror = () => ok(); r.onsuccess = async () => { const db = r.result; if (!db.objectStoreNames.contains('media')) { db.close(); ok(); return; } const g = db.transaction('media').objectStore('media').getAll(); g.onsuccess = async () => { db.close(); for (const m of g.result) { const d = new Uint8Array(await crypto.subtle.digest('SHA-256', await m.blob.arrayBuffer())); media[m.id] = m.type + ':' + m.blob.size + ':' + [...d].slice(0, 6).map((b) => b.toString(16).padStart(2, '0')).join('') + (m.unlinked ? ':unlinked' : ''); } ok(); }; }; });
    out.__media = media; return out;
  });
}
/** a short line about a library */
function brief(L) {
  const j = ((L['vot-journal'] || {}).list || []);
  return JSON.stringify({ journal: j.map((e) => e.id + '(' + e.blocks.length + ')').sort(), notes: Object.keys(L['vot-notes'] || {}).sort(), hl: Object.values(L['vot-annotations'] || {}).flat().length, bkm: (L['vot-bookmarks'] || []).map((b) => b.id).sort(), links: (L['vot-links'] || []).length, nb: ((L['vot-notebooks'] || {}).list || []).map((x) => x.name), jnb: ((L['vot-journal-notebooks'] || {}).list || []).map((x) => x.name), plans: (L['vot-reading-plans'] || []).map((x) => x.plan + ':' + Object.keys(x.ticks || {}).length), media: Object.keys(L.__media).length });
}
/** what differs between two libraries, by store */
function diff(a, b, skip = []) {
  const canon = (v) => Array.isArray(v) ? '[' + v.map(canon).join(',') + ']' : v && typeof v === 'object' ? '{' + Object.keys(v).sort().map((x) => JSON.stringify(x) + ':' + canon(v[x])).join(',') + '}' : JSON.stringify(v);
  return [...new Set(Object.keys(a).concat(Object.keys(b)))].filter((x) => !skip.includes(x) && canon(a[x]) !== canon(b[x]));
}
module.exports = { make, all, brief, diff };
