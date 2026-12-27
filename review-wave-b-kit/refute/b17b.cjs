// claim 17: the link of the page being read, opened again; then Back, three times. env V E; arg: what is opened first (chapter) and the link
const { k } = require('./base.cjs'); const { where } = require('/tmp/claude-0/s/011848073382/scratchpad/kit/d1.cjs'); const V = process.env.V || 'new', E = process.env.E || 'chromium', LINK = process.argv[2] || '?p=letter:the-wide-path:3';
(async () => {
  const dir = E === 'webkit' ? k.tmp('b17') : undefined; const s = await k.open({ engine: E, version: V, dir }); const p = s.page, out = [];
  const say = async (n) => { const sc = await p.evaluate(() => (typeof __scrollEl !== 'undefined' && __scrollEl ? Math.round(__scrollEl.scrollTop) : null)); out.push(n.padEnd(26) + '-> ' + await where(p) + ' top ' + sc + ' ' + await p.evaluate(() => location.search + ' ' + JSON.stringify(history.state) + ' len ' + history.length)); };
  await k.go(s); await k.press(p, /^Holy Scripture/, { quiet: true }); await k.press(p, /^Genesis/, { quiet: true }); await k.press(p, /^Chapter 3The/, { quiet: true }); await k.sleep(600); await say('Genesis 3');
  await p.goto(s.base + LINK); await k.up(p); await k.sleep(1200); await say('the link'); await p.evaluate(() => { document.dispatchEvent(new Event('wheel')); __scrollEl.scrollTop += 700; }); await k.sleep(700); await say('read on');
  if (!process.env.ONCE) { await p.goto(s.base + LINK); await k.up(p); await k.sleep(1200); await say('the same link again'); }
  for (let i = 1; i <= 3; i++) { out.push('   pressed ' + await k.press(p, /^Back/, { quiet: true, optional: true, ms: 1500 })); await k.sleep(400); await k.up(p).catch(() => {}); await k.sleep(600); if (!/^http/.test(p.url())) { out.push('Back ' + i + ' -> out of the app'); break; } await say('app Back ' + i); }
  k.log(`== ${V} ${E} ${LINK}\n   ` + out.join('\n   ')); await s.close(); if (dir) require('fs').rmSync(dir, { recursive: true, force: true });
})().catch((e) => { console.error('FAILED', e.message.slice(0, 600)); process.exit(1); });
