// B and I on a paragraph selected whole with its marks ("Select all"), then what the page shows. usage: f2.cjs ; env V E T W
const k = require('./kit.cjs'), A = require('./acts.cjs');
(async () => {
  const V = process.env.V || 'fix', s = await k.open({ version: V, engine: process.env.E, theme: process.env.T || 'dark', width: +(process.env.W || 390) }); const p = s.page; await k.go(s); await k.sleep(500);
  await k.press(p, 'Yours', { optional: true, ms: 2500, quiet: true }); await k.press(p, /^Journal/, { quiet: true }); await k.press(p, /^(New entry|Write your first entry)/, { quiet: true }); await k.sleep(500);
  const area = A.area(p, 0); await area.focus(); await p.keyboard.type('Bold and slanted words');
  const all = async () => { await area.focus(); await p.keyboard.press('ControlOrMeta+a'); await k.sleep(120); };
  const mark = async (n) => { await k.press(p, n, { exact: true, quiet: true, after: 200 }); return (await A.vals(p))[0]; };
  await all(); const one = await mark('Bold'); await all(); const two = await mark('Italic'); await all(); const three = await mark('Italic'); await all(); const four = await mark('Italic'); await all(); const five = await mark('Bold'); await all(); const six = await mark('Italic');
  await k.press(p, 'Done', { exact: true, quiet: true }); await k.sleep(900); await k.shot(p, 'f2-' + V + '-' + (process.env.E || 'chromium'));
  const html = await p.evaluate(() => { const e = [...document.querySelectorAll('p, div')].find((x) => /slanted/.test(x.textContent) && !x.querySelector('p, div')); return e ? e.innerHTML.slice(0, 200) : ''; });
  console.log(V, process.env.E || 'chromium', JSON.stringify([one, two, three, four, five, six]), '| page:', html);
  await s.close();
})().catch((e) => { console.error('FAILED', e.message.slice(0, 500)); process.exit(1); });
