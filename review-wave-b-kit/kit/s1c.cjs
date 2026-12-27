// the journal list opened at once with a search, while the letters are still coming (slow line). arg: ms of delay
const k = require('./kit.cjs'), sd = require('./seed.cjs'), fs = require('fs'), http = require('http');
const V = process.env.V || 'new', ms = +(process.argv[2] || 6000), E = process.env.E || 'chromium';
const get = (u) => new Promise((r) => http.get('http://127.0.0.1:8106/' + u, (x) => { x.resume(); x.on('end', r); }));
let T0 = Date.now(); const reqs = [];
(async () => {
  await get('__use/' + V); await get('__slow/0/bundle-a-vot.js'); const s = await k.open({ version: 'walk', engine: E, dir: E === 'webkit' ? k.tmp('s1') : undefined }); const p = s.page; p.on('requestfinished', (r) => { if (/bundle-a|corpus|vot/.test(r.url())) reqs.push(r.url().split('/').pop() + ' ' + ((Date.now() - T0) / 1000).toFixed(1)); }); await k.go(s);
  await sd.put(p, { 'vot-journal': { list: [sd.entry('j_1', 'Evening', [{ id: 'c1', type: 'letter-card', volKey: 'five', letterId: 'the-measuring-line' }, sd.para('Only words of mine.', 'p1')]), sd.entry('j_2', '', [{ id: 'c2', type: 'letter-card', volKey: 'one', letterId: 'the-wide-path' }]), sd.entry('j_3', 'Link inside', ['see [[letter:one/the-wide-path]] tonight'])] } });
  await p.reload(); await k.up(p); await k.press(p, 'Yours'); await k.press(p, /^Journal/); await k.sleep(1600);
  k.log(V, 'hub, all loaded:', (await k.text(p)).replace(/\s+/g, ' ').slice(0, 200));
  await get('__slow/' + ms + '/bundle-a-vot.js'); await p.goto(s.base, { waitUntil: 'commit' }).catch(() => {}); const t0 = Date.now(); T0 = t0; reqs.length = 0;
  await p.waitForFunction(() => /Newest first/.test((document.body || { innerText: "" }).innerText), null, { timeout: 40000 }); const at = () => ((Date.now() - t0) / 1000).toFixed(1) + ' s';
  k.log(at(), 'hub shows:', (await k.text(p)).replace(/\s+/g, ' ').slice(0, 200));
  const box = p.locator('input[aria-label="Search journal entries"], input[placeholder*="earch"]').first(); await box.fill('wide path'); await k.sleep(300);
  const say = async () => k.log(at(), 'letters', await p.evaluate(() => typeof COLLECTIONS !== 'undefined' && COLLECTIONS.some((c) => { try { return (c.data() || []).length > 0; } catch (e) { return false; } })).catch((e) => '?'), '|', (await k.text(p)).replace(/\s+/g, ' ').slice(0, 220)); await say();
  for (let i = 0; i < 5; i++) { await k.sleep(ms / 3); await say(); }
  await box.fill('wide pat'); await k.sleep(400); await say(); await box.fill('measuring'); await k.sleep(400); await say();
  k.log('loaded:', reqs.join(' | ')); await get('__slow/0/bundle-a-vot.js'); if (s.errors.length) k.log([...new Set(s.errors)].slice(0, 3)); await s.close();
})().catch(async (e) => { await get('__slow/0/bundle-a-vot.js'); console.error('FAILED', e.message.slice(0, 700)); process.exit(1); });
