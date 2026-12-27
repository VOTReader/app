// add a backup to a phone, or put it in place of what is there. env: E engine, V version, WHO (or empty), MODE add|replace, UNDO=1, T theme, W width, S scale, TAG
const k = require('./kit.cjs'), L = require('./lib.cjs'), A = require('./acts.cjs'), fs = require('fs');
const env = process.env, tag = env.TAG || [env.V || 'new', env.MODE || 'add', env.WHO || 'empty', env.E || 'chromium'].join('-');
async function pick(p, file) {
  await p.evaluate(() => { try { delete window.showOpenFilePicker; } catch (_e) { /* */ } window.showOpenFilePicker = undefined; });
  const fc = p.waitForEvent('filechooser', { timeout: 15000 });
  await k.press(p, /^Restore from a backup/); (await fc).setFiles(file); await k.sleep(1200);
}
async function result(p) { await p.waitForFunction(() => /Backup (added|restored)|didn’t finish|Not all of the backup/.test(document.body.innerText), null, { timeout: 25000 }); await k.sleep(300); await p.waitForFunction(() => { const e = document.elementFromPoint(innerWidth / 2, innerHeight - 200); return !!e && !!document.querySelector('.merge-result') && !!e.closest('.merge-result, [role=dialog], .ws3-sheet, .action-sheet'); }, null, { timeout: 9000 }).catch(() => k.log('   (sheet never on top?)')); await k.sleep(400); }
module.exports = { pick, result };
if (require.main === module) (async () => {
  const file = process.argv[2], mode = env.MODE || 'add';
  const dir = env.E === 'webkit' || env.DIR ? k.tmp('b2') : undefined; const s = await k.open({ dir, engine: env.E, version: env.V || 'new', theme: env.T, width: +env.W || 390, scale: env.S }); const p = s.page; await k.go(s);
  const who = env.WHO || '';
  if (who) { await L.make(p, who, { lineBookmark: env.V === 'old' ? 'letter:the-wide-path:6' : undefined }); await p.reload(); await k.up(p); await k.sleep(500); }
  const before = await L.all(p); k.log('BEFORE', L.brief(before)); fs.writeFileSync('../files/before-' + tag + '.json', JSON.stringify(before));
  await A.yourData(p); await pick(p, file);
  await k.shot(p, 'b2-' + tag + '-1sheet'); k.log('sheet:', (await k.names(p)).join(' | ').slice(-260));
  k.log((await k.text(p, '[role=dialog]') || '').replace(/\n+/g, ' / ').slice(0, 700));
  if (!who) await k.press(p, /^Restore$/);
  else if (mode === 'add') await k.press(p, /^Add what is missing/);
  else { await k.press(p, /^Replace/); await k.sleep(500); await k.shot(p, 'b2-' + tag + '-1b'); await k.press(p, /^Replace what is here/, { optional: true, ms: 2500 }); }
  await result(p); await k.shot(p, 'b2-' + tag + '-2result'); k.log('result:', (await k.text(p, '#merge-result-sheet') || await k.text(p, '.merge-result') || '').replace(/\n+/g, ' / ').slice(0, 900));
  const after = await L.all(p); k.log('AFTER', L.brief(after)); fs.writeFileSync('../files/after-' + tag + '.json', JSON.stringify(after)); 
  const src = JSON.parse(fs.readFileSync(file + '.json', 'utf8'));
  k.log('differs from the file\'s library in:', L.diff(src, after).join(', '));
  k.log('differs from what was here in:', L.diff(before, after).join(', '));
  if (env.UNDO) {
    const nav = p.waitForNavigation({ timeout: 25000 }).catch((e) => k.log('no reload', e.message)); await k.press(p, 'Undo', { exact: true }); await nav; await k.up(p); await k.sleep(1500);
    await k.shot(p, 'b2-' + tag + '-3undone'); const un = await L.all(p); k.log('UNDONE', L.brief(un)); k.log('after Undo differs from before in:', L.diff(before, un).map((x) => x + ' ' + JSON.stringify(Object.keys({ ...before[x], ...un[x] }).filter((y) => JSON.stringify((before[x] || {})[y]) !== JSON.stringify((un[x] || {})[y]))).slice(0, 200)).join(', ') || 'nothing');
  }
  if (s.errors.length) k.log('errors', [...new Set(s.errors)].slice(0, 5));
  await s.close(); if (dir) fs.rmSync(dir, { recursive: true, force: true });
})().catch((e) => { console.error('FAILED', tag, e.message); process.exit(1); });
