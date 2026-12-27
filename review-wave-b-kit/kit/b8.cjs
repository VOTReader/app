// the offline-library strip, all three states (its real markup laid into the page), old against new
const k = require('./kit.cjs'), strip = JSON.parse(require('fs').readFileSync('../files/strip.json', 'utf8'));
(async () => {
  for (const [E, W, H, SC, TH] of [['chromium', 360, 740, '', 'dark'], ['chromium', 360, 740, '1.8', 'light'], ['webkit', 390, 844, '1.8', 'dark'], ['webkit', 844, 390, '1.8', 'light']]) for (const V of ['old', 'new']) {
    const s = await k.open({ engine: E, version: V, width: W, height: H, scale: SC, theme: TH }); const p = s.page; await k.go(s, '?p=letter:the-wide-path:1'); await k.sleep(900);
    for (const phase of ['retrying', 'fixed', 'still']) {
      const m = await p.evaluate((html) => { document.querySelectorAll('.zz').forEach((e) => e.remove()); const d = document.createElement('div'); d.className = 'zz'; d.innerHTML = html; const at = document.querySelector('#root > *') || document.body; at.appendChild(d); document.body.classList.add('offline-strip-open'); const b = d.querySelector('.offline-library-banner'); document.documentElement.style.setProperty('--offline-strip-h', b.getBoundingClientRect().height + 'px');
        const R = (e) => { const r = e.getBoundingClientRect(); return [r.top, r.bottom, r.left, r.right].map(Math.round).join(','); }; const n = b.querySelector('.ui-notice'); return JSON.stringify({ strip: R(b), room: [n.clientHeight, n.scrollHeight], buttons: [...b.querySelectorAll('button')].map((e) => (e.textContent || e.getAttribute('aria-label')) + ' ' + R(e)) }); }, strip[phase]);
      k.log(E, W + 'x' + H, SC || 1, V, phase.padEnd(8), m); await k.shot(p, `b8-${V}-${E}-${W}-${SC || 1}-${phase}`);
    }
    await s.close();
  }
})().catch((e) => { console.error('FAILED', e.message.slice(0, 500)); process.exit(1); });
