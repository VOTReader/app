// "Delete all my data" on a rich library with an entry just written and a note half written; SIGKILL soon after. What of it is there at the next start?
// usage: w4.cjs <version> <ms after the page is back>
const k = require('./kit.cjs'), L = require('./lib.cjs'), A = require('./acts.cjs'), fs = require('fs'), path = require('path'); const [V, ms] = process.argv.slice(2);
const lsAll = (p) => p.evaluate(() => Object.fromEntries(Object.keys(localStorage).sort().map((x) => [x, (localStorage.getItem(x) || '').slice(0, 160)])));
(async () => {
  const dir = k.tmp('w4'); fs.cpSync(path.resolve('../files/prof-ben' + (V !== 'new' ? '-' + V : '')), dir, { recursive: true });
  const open = () => k.open({ version: V, dir }); let s = await open(), p = s.page; await k.go(s); await k.sleep(2500);
  await p.evaluate(() => { localStorage.setItem('vot-note-draft', JSON.stringify({ probe: 'half a note' })); });   // stands for any words kept there
  await k.press(p, 'Yours'); await k.press(p, /^Journal/); await k.press(p, /^New entry/, { optional: true }) || await k.press(p, 'Write your first entry'); await k.sleep(500);
  const t0 = Date.now(); let n = 0; while (Date.now() - t0 < 5000) { n++; await p.keyboard.type('w' + n + ' ', { delay: 35 }); }
  await k.press(p, 'Done'); await k.sleep(300); await A.deleteAll(p); await k.sleep(+ms);
  const wiped = await L.all(p); k.log('w4', V, ms, '| after the wipe:', L.brief(wiped).slice(0, 200)); k.log('  localStorage then:', Object.keys(await lsAll(p)).join(' '));
  k.kill(dir); await k.sleep(700); await s.close().catch(() => {}); s = await open(); p = s.page; await k.go(s); await k.sleep(3500);
  const later = await L.all(p); k.log('  next start:', L.brief(later).slice(0, 300)); k.log('  parts that differ from just after the wipe:', L.diff(wiped, later).join(' ') || 'none');
  k.log('  localStorage now:', JSON.stringify(await lsAll(p)).slice(0, 1500)); await k.shot(p, ['w4', V, ms].join('-'));
  await s.close(); fs.rmSync(dir, { recursive: true, force: true });
})().catch((e) => { console.error('FAILED', V, ms, e.message.slice(0, 500)); process.exit(1); });
