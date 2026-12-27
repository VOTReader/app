import { reader, note, done, sleep } from './kit.mjs';
const [engine = 'webkit', build = 'd'] = process.argv.slice(2);
const r = await reader({ engine, build, w: 390, h: 780 });
await r.go('?p=letter:a-rock-of-offense:0', 2500);
for (const i of [9, 10, 5]) for (const wait of [0, 700]) {
  const o = await r.page.evaluate(async ({ i, wait }) => {
    const root = document.querySelector('.pager-page.is-active'); const a = root.querySelector(`[data-hl-key="letter:a-rock-of-offense:${i}"]`), b = root.querySelector(`[data-hl-key="letter:a-rock-of-offense:${i + 1}"]`) || a;
    a.scrollIntoView({ block: 'center', behavior: 'instant' }); if (wait) await new Promise((q) => setTimeout(q, wait));
    const words = (el) => { const w = document.createTreeWalker(el, 4); const ns = []; for (let n; (n = w.nextNode());) if (n.data.trim().length > 12 && !n.parentElement.closest('.fn-ref')) ns.push(n); return ns; };
    const A = words(a), B = words(b); const s = getSelection(); s.removeAllRanges(); const from = A[0], to = B[B.length - 1]; s.setBaseAndExtent(from, 4, to, to.data.length - 3);
    const said = String(s); await new Promise((q) => setTimeout(q, 600));
    return { i, wait, n: A.length, tag: a.className, said: said.length, later: String(s).length, type: s.type, ranges: s.rangeCount, us: getComputedStyle(from.parentElement).webkitUserSelect || getComputedStyle(from.parentElement).userSelect };
  }, { i, wait });
  note(o);
}
await done();
