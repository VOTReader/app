// we.cjs : WebKit, the journal's row menu -> Edit, in a tab that is not held (HELD=1: held). pictures of each step
const b = require('../refute2/base2.cjs'), { k, L, A, pick, result, fs, settled, choose, slow, profile, done } = b, mk = require('../refute2/mk.cjs');
const V = process.env.V || 'fix', E = process.env.E || 'webkit';
(async () => {
  const dir = E === 'webkit' ? b.emptyDir('we') : profile('we', V); const s = await k.open({ version: V, dir, engine: E }); const a = s.page; await k.go(s);
  if (E === 'webkit') { await L.make(a, 'ben'); await a.reload(); await k.up(a); await k.sleep(600); }
  const T = Date.now() - 5 * 864e5; await a.evaluate(async (e) => { window.JournalStore.add(e); await window.JournalStore.whenSaved(); }, mk.entry('j_own', 'My own', ['A paragraph of mine from last week.'], T));
  let p = a; if (process.env.TWO) { p = await s.ctx.newPage(); await k.go(s, '', p); await p.bringToFront(); }
  if (process.env.HELD) await p.evaluate(() => window.setRemoteWriteFence ? window.setRemoteWriteFence(true) : null);
  await b.toJournal(p); await k.sleep(400); await b.shot(p, 'we-1-hub');
  const row = p.getByRole('button', { name: 'Entry options: My own', exact: true }).first(); k.log('row there', await row.count()); await row.scrollIntoViewIfNeeded({ timeout: 5000 }); await row.click(); await k.sleep(500); await b.shot(p, 'we-2-menu');
  k.log('names', (await k.names(p)).slice(0, 40).join(' | ').slice(0, 700));
  await k.press(p, 'Edit', { exact: true, quiet: true }); await k.sleep(900); await b.shot(p, 'we-3-edit'); k.log('textareas', await p.locator('textarea.jrn-block-textarea').count(), '| says', (await k.text(p)).replace(/\s+/g, ' ').slice(0, 300));
  await done(s, dir);
})().catch((e) => { console.error('FAILED', e.message.slice(0, 700)); process.exit(1); });
