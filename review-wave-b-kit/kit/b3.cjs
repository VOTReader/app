// kill (SIGKILL) in the middle of a restore or of its Undo, then start again. usage: b3.cjs <add|replace> <during: restore|undo> <ms after the tap> <then: undo|keep|retry|none>
const k = require('./kit.cjs'), L = require('./lib.cjs'), A = require('./acts.cjs'), fs = require('fs'), path = require('path');
const { pick, result } = require('./b2.cjs');
const [mode, during, ms, then] = process.argv.slice(2); const tag = ['b3', mode, during, ms, then, process.env.V || 'new'].join('-');
const sheet = async (p) => (await k.text(p, '#merge-result-sheet') || await k.text(p, '.merge-result') || '(no sheet)').replace(/\n+/g, ' / ').slice(0, 420);
const say = async (p) => p.evaluate(() => [...document.querySelectorAll('.vot-toast, .sh-banner, [role=alert], [role=status]')].map((e) => e.innerText.trim()).filter(Boolean).join(' || ').slice(0, 300));
const missing = (lib) => { const m = []; for (const e of ((lib['vot-journal'] || {}).list || [])) for (const b of e.blocks) if ((b.type === 'image' || b.type === 'audio') && !lib.__media[b.mediaId]) m.push(e.id); return m.length; };
const br = (l) => { const b = JSON.parse(L.brief(l)); return `journal ${b.journal.length} (ben ${b.journal.filter((x) => /ben/.test(x)).length}, dora ${b.journal.filter((x) => /dora/.test(x)).length}) notes ${b.notes} hl ${b.hl} bkm ${b.bkm.length} media ${b.media} entries without their photo ${missing(l)}`; };
// a slow phone: each write or deletion takes SLOW ms more
const slow = (p) => process.env.SLOW ? p.evaluate((ms) => { const w = (o, f) => { const was = o[f]; if (typeof was === 'function') o[f] = async function (...a) { await new Promise((r) => setTimeout(r, ms)); return was.apply(this, a); }; }; w(window.JournalMediaStore, 'delete'); w(window.IDBAdapter, 'put'); w(window.IDBAdapter, 'delete'); }, +process.env.SLOW) : null;
async function choose(p, m) { if (m === 'add') await k.press(p, /^Add what is missing/, { after: 0, quiet: true }); else { await k.press(p, /^Replace/, { quiet: true }); await k.sleep(400); await k.press(p, /^Replace what is here/, { after: 0, quiet: true }); } }
(async () => {
  const dir = k.tmp('b3'); fs.cpSync(path.resolve('../files/prof-ben' + (process.env.V && process.env.V !== 'new' ? '-' + process.env.V : '')), dir, { recursive: true });
  let s = await k.open({ version: process.env.V || 'new', dir }); let p = s.page; await k.go(s); await k.sleep(600);
  const before = await L.all(p); k.log(tag, 'BEFORE', br(before));
  await A.yourData(p); await pick(p, path.resolve('../files/old-dora.votbak'));
  if (during === 'restore') { await choose(p, mode); await k.sleep(+ms); }
  else { await choose(p, mode); await result(p); k.log('restored:', br(await L.all(p))); await slow(p); await k.press(p, 'Undo', { exact: true, after: 0 }); await k.sleep(+ms); }
  k.kill(dir); await k.sleep(500); await s.close();
  s = await k.open({ version: process.env.V || 'new', dir }); p = s.page; await k.go(s); await k.sleep(2500);
  k.log('AGAIN  ', br(await L.all(p))); k.log('  sheet:', await sheet(p)); k.log('  said:', await say(p)); await k.shot(p, tag + '-again');
  const has = /Undo/.test(await sheet(p));
  if (then === 'undo' && has) { const nav = p.waitForNavigation({ timeout: 20000 }).catch(() => k.log('no reload')); await k.press(p, 'Undo', { exact: true }); await nav; await k.up(p); await k.sleep(1800); const l = await L.all(p); k.log('UNDONE ', br(l)); k.log('  differs from before in:', L.diff(before, l).join(', ') || 'nothing', '| said:', await say(p), '| sheet:', await sheet(p)); }
  if (then === 'keep' && has) { await k.press(p, /^(Keep it as it is|Done)/, { quiet: true }); await k.sleep(800); await p.reload(); await k.up(p); await k.sleep(2500); k.log('KEPT   ', br(await L.all(p)), '| sheet:', await sheet(p)); }
  if (then === 'retry') { if (has) await k.press(p, /^(Keep it as it is|Done)/, { quiet: true }); await A.yourData(p); await pick(p, path.resolve('../files/old-dora.votbak')); await choose(p, mode); await result(p); k.log('RETRIED', br(await L.all(p))); k.log('  sheet:', await sheet(p));
    const nav = p.waitForNavigation({ timeout: 20000 }).catch(() => k.log('no reload')); await k.press(p, 'Undo', { exact: true }); await nav; await k.up(p); await k.sleep(1800); const l = await L.all(p); k.log('UNDONE ', br(l)); k.log('  differs from before in:', L.diff(before, l).join(', ') || 'nothing'); }
  if (s.errors.length) k.log('errors', [...new Set(s.errors)].slice(0, 4));
  await s.close(); fs.rmSync(dir, { recursive: true, force: true });
})().catch((e) => { console.error('FAILED', tag, e.message.slice(0, 600)); process.exit(1); });
