// deleting and sudden death: something is deleted, the browser is killed <ms> later, started again: is it gone, and is everything else there? then a normal reload.
// usage: t6.cjs <what> <ms ...> ; what: entry | written (an entry written on just before) | fresh (an entry begun just before) | open (deleted while its editor's draft is new) | book | bookmark | note | all | photo ; env V
const b = require('./base2.cjs'), { k, L, A, fs, br, say, sheet, profile, settled, flat, cmp, done, missing } = b;
const V = process.env.V || 'walk', [what, ...times] = process.argv.slice(2);
(async () => { for (const ms of times) {
  const dir = profile('t6', V); let s = await k.open({ version: V, dir }), p = s.page; await k.go(s); await k.sleep(1500); const before = flat(await L.all(p)); let gone = [], T = 'ben day 0', id = 'j_ben_p0', want = new Map(before);
  if (what === 'written') { await b.edit(p, T); await A.end(p, 0); await p.keyboard.type(' JUST WRITTEN', { delay: 10 }); await k.sleep(300); await k.press(p, 'Done', { exact: true, quiet: true }); await k.sleep(400); await k.press(p, /^Back to Journal/, { optional: true, ms: 800, quiet: true }); }
  if (what === 'fresh') { await b.newEntry(p, 'FRESH WORDS', false); const t = p.locator('.jrn-editor-title'); await t.fill('Fresh one'); await k.sleep(300); await k.press(p, 'Done', { exact: true, quiet: true }); await k.sleep(400); T = 'Fresh one'; await k.press(p, /^Back to Journal/, { optional: true, ms: 800, quiet: true }); id = await p.evaluate(() => (window.JournalStore.all().find((e) => e.title === 'Fresh one') || {}).id); }
  const t0 = () => Date.now(); let at;
  if (['entry', 'written', 'fresh'].includes(what)) { await b.delEntry(p, T); at = t0(); gone = ['vot-journal ' + id]; }
  if (what === 'open') { await b.edit(p, T); await A.end(p, 0); await p.keyboard.type(' JUST WRITTEN', { delay: 10 }); await p.evaluate((id) => { window.JournalStore.remove(id); }, id); at = t0(); gone = ['vot-journal ' + id]; }
  if (what === 'photo') { await b.edit(p, T); await k.press(p, /^(Photo options|Options for|Delete photo|Delete this photo|Remove photo)/, { optional: true, ms: 1500, quiet: true }); await k.press(p, /^Delete/, { optional: true, ms: 1500, quiet: true, after: 0 }); at = t0(); }
  if (what === 'bookmark') { const r = await p.evaluate(() => { const l = window.BookmarkStore.all(); window.BookmarkStore.remove(l[0].id); return l[0].id; }); at = t0(); gone = ['vot-bookmarks ' + r]; }
  if (what === 'note') { const r = await p.evaluate(() => { const g = Object.keys(window.NoteStore.raw())[0]; window.NoteStore.remove(g); return g; }); at = t0(); gone = ['vot-notes ' + r]; }
  if (what === 'book') { const r = await p.evaluate(() => { const l = window.JournalNotebookStore.raw().list; window.JournalNotebookStore.remove(l[0].id); return l[0].id; }); at = t0(); gone = ['vot-journal-notebooks ' + r]; }
  if (what === 'all') { await b.data(p); await k.press(p, 'Delete all my data'); await p.locator('input[aria-label="Type DELETE to confirm"]').fill('DELETE'); await k.sleep(150); const nav = p.waitForNavigation({ timeout: 20000 }).catch(() => null); await k.press(p, /^(Delete|Delete everything|Delete all)/, { within: '[aria-labelledby="settings-wipe-title"]', after: 0 }); if (!process.env.NOWAIT) { await nav; } at = t0(); gone = [...before.keys()]; }
  await k.sleep(Math.max(0, +ms - (Date.now() - at))); k.kill(dir); await k.sleep(600); await s.close().catch(() => {});
  s = await k.open({ version: V, dir }); p = s.page; await k.go(s); await k.sleep(2500); const l1 = await L.all(p), f1 = flat(l1); for (const g of gone) want.delete(g);
  const back = gone.filter((g) => f1.has(g)), extra = [...f1.keys()].filter((n) => !before.has(n) && !gone.includes(n)), lost = [...want.keys()].filter((n) => !f1.has(n) && !n.startsWith('photo'));
  await p.reload(); await k.up(p); await k.sleep(2000); const f2 = flat(await L.all(p)); const back2 = gone.filter((g) => f2.has(g));
  k.log(V, what, ms, 'ms |', br(l1), '| came back', back.length, JSON.stringify(back.slice(0, 4)), '| others lost', JSON.stringify(lost.slice(0, 4)), '| new', JSON.stringify(extra.slice(0, 3)), '| after a reload came back', back2.length, '| without photo', missing(l1).length, '| says', (await say(p)).slice(0, 60), (await sheet(p)).slice(0, 40), 'draft', ((await b.ls(p)).draft || '').slice(0, 60));
  await done(s, dir);
} })().catch((e) => { console.error('FAILED', what, e.message.slice(0, 600)); process.exit(1); });
