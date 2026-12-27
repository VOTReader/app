// claim 5 in wave-b: is the search right again once the list is left and opened again, without a reload?
const { k } = require('./base.cjs'); const sd = require('/tmp/claude-0/s/011848073382/scratchpad/kit/seed.cjs'); const http = require('http'); const V = process.env.V || 'new', ms = 5000;
const get = (u) => new Promise((r) => http.get('http://127.0.0.1:8104/' + u, (x) => { x.resume(); x.on('end', r); }));
(async () => {
  await get('__use/' + V); await get('__slow/0/bundle-a-vot.js'); const s = await k.open({ version: 'sw2' }); const p = s.page; await k.go(s);
  await sd.put(p, { 'vot-journal': { list: [sd.entry('j_2', '', [{ id: 'c2', type: 'letter-card', volKey: 'one', letterId: 'the-wide-path' }]), sd.entry('j_3', 'Other', ['words'])] } }); await p.reload(); await k.up(p); await k.press(p, 'Yours', { quiet: true }); await k.press(p, /^Journal/, { quiet: true }); await k.sleep(1500);
  await get('__slow/' + ms + '/bundle-a-vot.js'); await p.goto(s.base, { waitUntil: 'commit' }).catch(() => {}); await p.waitForFunction(() => /Newest first/.test((document.body || { innerText: '' }).innerText), null, { timeout: 40000 });
  const box = () => p.locator('input[aria-label="Search journal entries"], input[placeholder*="earch"]').first(); const say = async (n) => k.log(V, n, (await k.text(p)).replace(/\s+/g, ' ').slice(0, 130));
  await box().fill('wide path'); await k.sleep(300); await say('typed before the letters:'); await k.sleep(ms + 4000); await say('letters long there:');
  await box().fill(''); await k.sleep(400); await say('search emptied:'); await box().fill('wide path'); await k.sleep(400); await say('typed again:');
  await k.press(p, 'Read', { exact: true, quiet: true }); await k.sleep(500); await k.press(p, 'Yours', { quiet: true }); await k.sleep(500); if (!/Newest first/.test(await k.text(p))) { await k.press(p, /^Journal/, { quiet: true }); await k.sleep(700); } await say('left and opened again:'); await box().fill('wide path'); await k.sleep(500); await say('typed there:');
  await get('__slow/0/bundle-a-vot.js'); await s.close();
})().catch(async (e) => { await get('__slow/0/bundle-a-vot.js'); console.error('FAILED', e.message.slice(0, 500)); process.exit(1); });
