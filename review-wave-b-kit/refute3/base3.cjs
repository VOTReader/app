// my helpers of the first round, with the version before the seven commits (52f7744, built in refute3/prev, port 8110) and a sturdier way into an entry
const b = require('../refute2/base2.cjs'); const { k, L, A, fs } = b; const HERE3 = '/tmp/claude-0/s/011848073382/scratchpad/refute3/';
{ const was = k.open; k.open = async (o) => { const s = await was(o); if (o.version === 'prev') s.base = 'http://127.0.0.1:8110/'; return s; }; }
const now = Date.now;
/** an empty profile with a small library of his own in it: two entries (one pinned, in a notebook, tagged, five days old), a note, a highlight, a bookmark */
async function fresh(name, V, E) {
  const dir = fs.mkdtempSync(HERE3 + 'prof-' + name + '-'); const s = await k.open({ version: V, dir, engine: E }); await k.go(s); const T = now() - 5 * 864e5;
  await s.page.evaluate(async (T) => {
    const W = window, P = (id, text) => ({ id, type: 'p', text });
    const nb = W.JournalNotebookStore.add('His book');
    W.JournalStore.add({ id: 'j_own', title: 'My own', blocks: [P('own1', 'A paragraph of mine from last week.')], created: T, updated: T, pinned: true, tags: ['prayer'], notebookIds: nb ? [nb.id] : [] });
    W.JournalStore.add({ id: 'j_two', title: 'Second own', blocks: [P('two1', 'Another day.')], created: T + 1000, updated: T + 1000 });
    W.BookmarkStore.add({ id: 'bk_own', hlKey: 'bible:psalms:23', label: 'Psalm 23', thought: '', created: T, updated: T });
    W.AnnotationStore.add('bible:john:3:16', { id: 'n_own', groupId: 'n_own', kind: 'highlight', color: 'green', start: 0, end: 7, text: 'For God', created: T, updated: T });
    W.NoteStore.set('n_own', { body: 'My note of last week.', keys: ['bible:john:3:16'], notebookIds: [], created: T, updated: T });
    await Promise.all(['JournalStore', 'JournalNotebookStore', 'BookmarkStore', 'AnnotationStore', 'NoteStore'].map((n) => W[n].whenSaved()));
  }, T);
  return { s, dir, T };
}
async function edit(p, title) {
  await b.toJournal(p); const row = p.getByRole('button', { name: 'Entry options: ' + title, exact: true }).first(); await row.scrollIntoViewIfNeeded({ timeout: 5000 }); await row.click(); await k.sleep(750);
  await k.press(p, 'Edit', { exact: true, quiet: true }); await p.waitForSelector('textarea.jrn-block-textarea', { timeout: 6000 }); await k.sleep(400);
}
const png = async (p) => Buffer.from(await p.evaluate(() => { const c = document.createElement('canvas'); c.width = 200; c.height = 150; const x = c.getContext('2d'); x.fillStyle = '#a33'; x.fillRect(0, 0, 200, 150); x.fillStyle = '#fff'; x.fillText(String(Math.random()), 10, 50); return c.toDataURL('image/png').split(',')[1]; }), 'base64');
module.exports = { ...b, HERE3, fresh, edit, png };
