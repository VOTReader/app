// B types without a pause while A replaces / adds / deletes / undoes. env V E MODE(replace|add|wipe) ; arg: ms between keys
const k = require('./kit.cjs'), sd = require('./seed.cjs'), A = require('./acts.cjs'), B2 = require('./b2.cjs'), fs = require('fs');
const V = process.env.V || 'new', E = process.env.E || 'chromium', MODE = process.env.MODE || 'replace', gap = +(process.argv[2] || 60), FILE = '../files/new-ben.votbak';
(async () => {
  const dir = E === 'webkit' ? k.tmp('j7') : undefined; const s = await k.open({ version: V, engine: E, dir }); const a = s.page;
  await A.seed(s, { 'vot-journal': { list: [sd.entry('j_seed_1', 'Seeded', ['Alpha one.', 'Beta two.']), sd.entry('j_seed_2', 'Other', ['Other words.'])] } });
  await A.yourData(a);
  const b = await s.ctx.newPage(); await k.go(s, '', b); await A.toEditor(b, 'Seeded'); await A.end(b, 0);
  let n = 0, stop = false, last = 0; const typing = (async () => { while (!stop) { await b.keyboard.type(' ' + (++n), { delay: gap / 2 }); last = n; } })();
  if (MODE === 'wipe') { await k.press(a, 'Delete all my data'); await a.locator('input[aria-label="Type DELETE to confirm"]').fill('DELETE'); await k.sleep(150); const nav = a.waitForNavigation({ timeout: 20000 }).catch(() => null); await k.press(a, /^(Delete|Delete everything|Delete all)/, { within: '[aria-labelledby="settings-wipe-title"]' }); await nav; await k.up(a); }
  else { await B2.pick(a, FILE); if (MODE === 'add') await k.press(a, /^Add what is missing/); else { await k.press(a, /^Replace/); await k.sleep(300); await k.press(a, /^Replace what is here/, { optional: true, ms: 2000 }); } const t0 = Date.now(); await a.waitForFunction(() => /Backup (added|restored)|didn’t finish/.test(document.body.innerText), null, { timeout: 25000, polling: 100 }).catch(() => 0); k.log('landed after', Date.now() - t0, 'ms'); await B2.result(a).catch(async (e) => { k.log('NO RESULT', (await k.text(a)).replace(/\s+/g, ' ').slice(0, 500), '\n  b:', (await k.text(b)).replace(/\s+/g, ' ').slice(0, 200)); await k.shot(a, 'j7-noresult'); }); }
  const atEnd = n; await k.sleep(2500); stop = true; await typing; const typed = last;
  const shown = (await A.vals(b))[0] || '(entry gone from the page)';
  const nums = (t) => { const m = (t || '').match(/\d+/g) || []; let i = 0; const miss = []; for (let x = 1; x <= typed; x++) { if (+m[i] === x) i++; else miss.push(x); } return `${i}/${typed}` + (miss.length ? ' missing ' + miss.slice(0, 5).join(',') + (miss.length > 5 ? '…' + miss[miss.length - 1] : '') : ''); };
  k.log(V, E, MODE, 'typed', typed, 'numbers, at the landing', atEnd, '| page shows', nums(shown), '| banner', /changed in another tab/.test(await k.text(b)));
  k.log('  disk', A.words(await k.disk(a, 'vot-journal')).slice(0, 160));
  await b.reload(); await k.up(b); await k.sleep(2200); const j = await k.disk(b, 'vot-journal'); const seeded = ((j && j.list) || []).filter((e) => e.title === 'Seeded');
  k.log('RESULT after B loads again:', seeded.length, 'Seeded entries,', seeded.map((e) => nums(e.blocks[0].text)).join(' ; '), '| all titles', ((j && j.list) || []).map((e) => e.title).join(', '));
  if (s.errors.length) k.log([...new Set(s.errors)].slice(0, 5)); await s.close(); if (dir) fs.rmSync(dir, { recursive: true, force: true });
})().catch((e) => { console.error('FAILED', V, MODE, e.message.slice(0, 700)); process.exit(1); });
