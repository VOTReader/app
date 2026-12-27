import { open, sleep } from './kit.mjs';
const a = await open(process.argv[2], { state: { theme: 'dark' } });
const url = a.page.url().split('?')[0].split('#')[0]; const out = [];
for (const gap of [40, 70, 70, 100, 150]) {
  await a.page.goto(url + '?p=bible:genesis:1:1', { waitUntil: 'load' }); await sleep(3500);
  const took = await a.ev(async (gap) => {
    const W = innerWidth, wait = (t) => new Promise((r) => { const go = () => (performance.now() >= t ? r() : setTimeout(go, 1)); go(); });
    const fire = (el, type, x, y) => { const t = new Touch({ identifier: 7, target: el, clientX: x, clientY: y }); el.dispatchEvent(new TouchEvent(type, { bubbles: true, cancelable: true, touches: type === 'touchend' ? [] : [t], targetTouches: type === 'touchend' ? [] : [t], changedTouches: [t] })); };
    const swipe = async () => { const el = document.elementFromPoint(W * 0.82, 470), t0 = performance.now(); fire(el, 'touchstart', W * 0.82, 470); for (let i = 1; i <= 12; i++) { await wait(t0 + i * 11); const p = i / 12; fire(el, 'touchmove', W * 0.82 - W * 0.6 * (p * p * (3 - 2 * p)), 470 - 6 * p); } fire(el, 'touchend', W * 0.22, 464); return Math.round(performance.now() - t0); };
    const f1 = await swipe(); await wait(performance.now() + gap); const f2 = await swipe(); return [f1, f2];
  }, gap);
  await sleep(1500);
  const where = await a.ev(() => [...document.querySelectorAll('h1,[role=heading],.chapter-title,.bar-title')].filter((e) => { const r = e.getBoundingClientRect(); return r.width > 0 && r.left >= 0 && r.right <= innerWidth + 2; }).map((e) => e.textContent.trim())[0]);
  out.push(`gap ${gap}: fingers ${took} ms -> ${where}`);
}
console.log(out.join('\n')); await a.close();
