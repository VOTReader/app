// empty Journal and Notes on a phone held sideways. env V SC W H
const k = require('./kit.cjs');
(async () => {
  for (const [W, H, SC] of [[800, 360, ''], [640, 360, '1.8'], [915, 412, '1.8']]) for (const V of ['old', 'walk']) {
    const s = await k.open({ engine: 'chromium', version: V, width: W, height: H, scale: SC }); const p = s.page; await k.go(s); await k.sleep(400);
    for (const [name, steps] of [['journal', ['Yours', /^Journal/]], ['notes', ['Yours', /^(My )?Notes/]]]) {
      await p.evaluate(() => goHome && 0).catch(() => {}); for (const x of steps) await k.press(p, x, { quiet: true, optional: true, ms: 4000 }); await k.sleep(500);
      const m = await p.evaluate(() => { const e = [...document.querySelectorAll('[role=status], .ui-empty, .empty-state')].filter((x) => x.innerText && /yet/.test(x.innerText)).pop(); if (!e) return 'none'; const r = e.getBoundingClientRect(); const sc = document.querySelector('.screen-scroll'); const b = [...document.querySelectorAll('nav, .tab-bar, .dock, .bottom-nav')].map((x) => [x.className.slice(0, 20), Math.round(x.getBoundingClientRect().top)].join('@')).join(' '); return JSON.stringify({ text: e.innerText.replace(/\n/g, ' / ').slice(0, 90), top: Math.round(r.top), bottom: Math.round(r.bottom), scroll: sc ? sc.scrollHeight - sc.clientHeight : null, bars: b, h: innerHeight }); });
      k.log(V, W + 'x' + H, SC || 1, name, m); await k.shot(p, `z1-${V}-${W}-${SC || 1}-${name}`);
    }
    await s.close();
  }
})().catch((e) => { console.error('FAILED', e.message.slice(0, 500)); process.exit(1); });
