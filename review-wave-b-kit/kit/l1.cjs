// a very long entry among many: how long a key takes, how long the page stands still at a save. env V E N (paragraphs) M (entries) CPU (throttle)
const k = require('./kit.cjs'), sd = require('./seed.cjs'), A = require('./acts.cjs'), fs = require('fs');
const env = process.env, E = env.E || 'chromium', V = env.V || 'new', N = +(env.N || 300), M = +(env.M || 800);
(async () => {
  const dir = k.tmp('l1'), s = await k.open({ engine: E, version: V, dir }); const p = s.page; await k.go(s);
  const words = (i) => ('Paragraph ' + i + ' with **bold** and _italic_ and John 3:16 in it, ' + 'and some more words to fill a line or two of it, '.repeat(3));
  await sd.put(p, { 'vot-journal': { list: [{ ...sd.entry('j_long', 'Long one', Array.from({ length: N }, (_, i) => words(i))) }].concat(Array.from({ length: M }, (_, i) => sd.entry('j_m' + i, 'Entry ' + i, [words(i), words(i + 1)]))) } }); await p.reload(); await k.up(p);
  let t0 = Date.now(); await k.press(p, 'Yours', { quiet: true }); await k.press(p, /^Journal/, { quiet: true }); await k.sleep(300); await p.locator('input[placeholder]').first().fill('Long one').catch(() => {}); await k.sleep(700); await k.press(p, /^Entry options: Long one/, { quiet: true }); await k.press(p, 'Edit', { exact: true, quiet: true }); await p.waitForSelector('textarea.jrn-block-textarea'); k.log(V, E, 'the editor is up after', Date.now() - t0, 'ms');
  if (env.CPU && E === 'chromium') { const c = await s.ctx.newCDPSession(p); await c.send('Emulation.setCPUThrottlingRate', { rate: +env.CPU }); }
  await A.end(p, 3); await p.evaluate(() => { window.__long = []; window.__keys = []; let last = performance.now(); const f = () => { const n = performance.now(); if (n - last > 60) window.__long.push(Math.round(n - last)); last = n; requestAnimationFrame(f); }; requestAnimationFrame(f); document.addEventListener('keydown', () => { const t = performance.now(); requestAnimationFrame(() => setTimeout(() => window.__keys.push(Math.round(performance.now() - t)), 0)); }, true); });
  const text = 'typing on and on without any pause at all in here '; for (const ch of text.repeat(4)) { await p.keyboard.press(ch === ' ' ? 'Space' : ch); await k.sleep(45); }
  await k.sleep(1800); const r = await p.evaluate(() => ({ keys: window.__keys.slice().sort((a, b) => a - b), long: window.__long })); const q = (f) => r.keys[Math.floor(r.keys.length * f)];
  k.log('   frames over 200 ms:', JSON.stringify(r.long.filter((x) => x > 200)));
  k.log(V, E, 'keys', r.keys.length, 'median', q(0.5), 'ms, 95 %', q(0.95), 'ms, worst', r.keys.at(-1), 'ms | frames over 60 ms:', r.long.length, 'longest', Math.max(0, ...r.long), 'ms'); await s.close(); fs.rmSync(dir, { recursive: true, force: true });
})().catch((e) => { console.error('FAILED', e.message.slice(0, 400)); process.exit(1); });
