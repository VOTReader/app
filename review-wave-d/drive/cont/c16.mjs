// A page read to its end some time ago (nine pages since); now the one before it is read to its end: Continue offers the page after it. Where does it open?
import { reader, check, note, done, sleep } from '../lib.mjs';
const [engine, build, kind = 'letter'] = process.argv.slice(2);
const r = await reader({ engine, build, w: 390, h: 780, settings: { showReadingDot: true } });
const end = async (path) => {
  await r.go(path, 1300);
  await r.page.evaluate(() => { const c = document.querySelector('.pager-page.is-active .screen-scroll') || document.querySelector('.screen-scroll'); c.scrollTop = c.scrollHeight; });
  await sleep(600);
  const m = await r.press(/^Mark (this )?(chapter |letter )?(as )?read/i, { soft: true, wait: 600, after: 600 });
  if (!m) note('no mark; there are', (await r.names()).filter((n) => /mark|read/i.test(n)).slice(0, 12));
  return [m, await r.top()];
};
const W = kind === 'letter'
  ? { before: '?p=letter:the-seventh-day:1', now: '?p=letter:the-wide-path:1', where: /^Prophetic Letters/, since: ['john:3', 'john:4', 'john:5', 'mark:1', 'mark:2', 'mark:3', 'luke:1', 'luke:2', 'luke:3'].map((x) => '?p=bible:' + x + ':1') }
  : { before: '?p=bible:genesis:2:1', now: '?p=bible:genesis:1:1', where: /^Holy Scripture/, since: ['john:3', 'john:4', 'john:5', 'mark:1', 'mark:2', 'mark:3', 'luke:1', 'luke:2', 'luke:3'].map((x) => '?p=bible:' + x + ':1') };
note(kind, 'read before', await end(W.before));
for (const p of W.since) await r.go(p, 350);
note(kind, 'read now', await end(W.now));
await r.press('Home', { after: 600 });
const got = await r.press(/^Continue reading/, { soft: true, after: 1500 });
let t = await r.top();
check(t < 40, `${r.name} ${kind}: Home's Continue (${got}) opens the page after it at its top`, t);
await r.shot('cont-next-' + kind);
await done();
