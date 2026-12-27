// copy a selection that runs across footnote numbers: by the browser's copy and by the app's own Copy
import { reader, check, note, done, sleep } from './kit.mjs';
const [engine = 'chromium', build = 'd'] = process.argv.slice(2);
const cases = [
  ['a poem of several lines with numbers, into the next', '?p=letter:a-rock-of-offense:0', 'letter:a-rock-of-offense:', 9],
  ['a poem, blessed entry', '?p=blessed:blessed-are-those-who-walk-in-my-ways:0', 'blessed:blessed-are-those-who-walk-in-my-ways:', 0],
  ['1 John by the KJV with headings', '?p=bible:1john:2:1', 'bible:1john:2:', 14],
];
const r = await reader({ engine, build, w: 390, h: 780, extra: engine === 'chromium' ? { permissions: ['clipboard-read', 'clipboard-write'] } : {} });
for (const [what, path, pre, i] of cases) {
  await r.go(path, 3500);
  const sel = await r.page.evaluate(({ pre, i }) => {
    window.__got = []; window.addEventListener('copy', (e) => { window.__got.push(e.clipboardData ? { plain: e.clipboardData.getData('text/plain'), html: (e.clipboardData.getData('text/html') || '').slice(0, 200) } : null); });
    const root = document.querySelector('.pager-page.is-active'); const a = root.querySelector(`[data-hl-key="${pre}${i}"]`), b = root.querySelector(`[data-hl-key="${pre}${i + 1}"]`) || a; if (!a) return 'no block';
    a.scrollIntoView({ block: 'center', behavior: 'instant' });
    const words = (el) => { const w = document.createTreeWalker(el, 4); const ns = []; for (let n; (n = w.nextNode());) if (n.data.trim().length > 12 && !n.parentElement.closest('.fn-ref')) ns.push(n); return ns; };
    const A = words(a), B = words(b); const s = getSelection(); s.removeAllRanges(); const from = A[0], to = B[B.length - 1]; s.setBaseAndExtent(from, Math.min(4, from.data.length), to, Math.max(1, to.data.length - 3)); return { nums: [a, b].map((x) => [...x.querySelectorAll('.fn-ref')].map((f) => f.textContent.trim())), said: String(s).slice(0, 80) };
  }, { pre, i });
  note('#', what, sel);
  await sleep(900);
  await r.page.keyboard.press('ControlOrMeta+C'); await sleep(400);
  const got = await r.page.evaluate(() => window.__got); note('browser copy:', got.length ? got[got.length - 1].plain : 'nothing');
  const keys = await r.page.evaluate(() => { const t = [...document.querySelectorAll('[aria-label$="Text selection actions"]')].find((e) => e.getClientRects().length); return t ? [...t.querySelectorAll('button')].map((b) => (b.getAttribute('aria-label') || b.textContent).trim()) : null; });
  if (!keys) { note('no selection bar'); continue; }
  await r.page.evaluate(() => { window.__put = []; const c = navigator.clipboard; if (c) { const w = c.writeText && c.writeText.bind(c); c.writeText = (t) => { window.__put.push(t); return w ? w(t).catch(() => {}) : Promise.resolve(); }; const wr = c.write && c.write.bind(c); if (wr) c.write = async (items) => { for (const it of items) { try { window.__put.push(await (await it.getType('text/plain')).text()); } catch (e) { window.__put.push('? ' + e); } } return wr(items).catch(() => {}); }; } });
  const p = await r.press(/^Copy/, { soft: true, within: '[aria-label$="Text selection actions"]' }); await sleep(700);
  const put = await r.page.evaluate(() => ({ put: window.__put, got: window.__got })); const app = put.put.length ? put.put[put.put.length - 1] : put.got.length ? put.got[put.got.length - 1].plain : 'nothing';
  const last = got.length ? got[got.length - 1].plain : ''; check(app === last, 'app\'s ' + p + ' gives the same words', app === last ? undefined : app);
  await r.page.evaluate(() => getSelection().removeAllRanges()); await sleep(300);
}
note('errors', r.errors.filter((e) => !/404|ResizeObserver/.test(e)));
await done();
