// Deep in a long study note: the phone turned and turned back, the text made bigger, the app opened again (as it was, and with another text size). Where are his words?
// args engine build ch fractions
import { reader } from '../lib.mjs';
const sleep = (m) => new Promise((q) => setTimeout(q, m));
const [engine = 'chromium', build = 'next', ch = '16', fr = '0.7,0.31', mode = 'In the text'] = process.argv.slice(2);
const T = "const col = () => document.querySelector('.pager-page.is-active .screen-scroll') || [...document.querySelectorAll('.screen-scroll')].find((x) => !x.closest('[inert]'));";
const words = (r, y = 300) => r.page.evaluate(([T, y]) => { const c = (0, eval)('(() => {' + T + ' return col(); })()'); for (let dy = 0; dy < 120; dy += 12) { const p = document.caretRangeFromPoint ? document.caretRangeFromPoint(innerWidth / 2, y + dy) : null; if (p && p.startContainer.nodeType === 3 && c.contains(p.startContainer) && p.startContainer.data.trim().length > 25) { const n = p.startContainer, a = Math.min(p.startOffset, n.length - 24); const g = document.createRange(); g.setStart(n, Math.max(0, a)); g.setEnd(n, Math.max(0, a) + 20); return { w: n.data.slice(Math.max(0, a), Math.max(0, a) + 24), whole: n.data.slice(0, 60), at: Math.max(0, a), y: Math.round(g.getBoundingClientRect().top) }; } } return null; }, [T, y]);
const where = (r, was) => r.page.evaluate(([T, was]) => { const c = (0, eval)('(() => {' + T + ' return col(); })()'); const w = document.createTreeWalker(c, 4); while (w.nextNode()) { const n = w.currentNode; if (n.data.slice(0, 60) === was.whole && n.data.slice(was.at, was.at + 24) === was.w) { const g = document.createRange(); g.setStart(n, was.at); g.setEnd(n, was.at + 20); return Math.round(g.getBoundingClientRect().top); } } return 'gone'; }, [T, was]);
for (const f of fr.split(',').map(Number)) {
  const r = await reader({ engine, build, scale: 1 }); await r.go('?p=study:matthew-' + ch + ':1', 2500);
  await r.press(/^More/, { after: 600 }); await r.press(/^Study notes/, { after: 700 }); await r.press(new RegExp('^' + mode), { within: '[role=dialog]', after: 1000 });
  await r.page.evaluate(([T, f]) => { const c = (0, eval)('(() => {' + T + ' return col(); })()'); c.dispatchEvent(new Event('pointerdown', { bubbles: true })); c.scrollTop = Math.round(c.scrollHeight * f); }, [T, f]); await sleep(1200);
  const was = await words(r); const row = [engine, build, 'Matthew ' + ch, f, JSON.stringify(was)];
  await r.page.setViewportSize({ width: 780, height: 390 }); await sleep(900); row.push('turned: ' + await where(r, was)); const wide = await words(r, 200);
  await r.page.setViewportSize({ width: 390, height: 780 }); await sleep(900); row.push('and back: ' + await where(r, was));
  const now = await words(r); await sleep(600);
  await r.page.reload(); await sleep(3500); row.push('opened again: ' + await where(r, now) + ' (was ' + now.y + ')');
  const n2 = await words(r); await r.page.setViewportSize({ width: 780, height: 390 }); await sleep(200); await r.page.reload(); await sleep(3500); row.push('opened again on its side: ' + await where(r, n2) + ' (was ' + n2.y + ')');
  console.log(row.join(' | ')); await r.close();
}
process.exit(0);
