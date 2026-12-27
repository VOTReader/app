// The Continue button after each kind of page, right after a cold start on a contents page, with the way Back named.
import { reader, check, note, done, sleep } from '../lib.mjs';
const [engine, build, W = '390', H = '780', scale = '1', theme = 'dark'] = process.argv.slice(2);
const KINDS = [['bible', '?p=bible:genesis:3:1', /Genesis 3/, 500], ['matthew', '?p=bible:matthew:5:3', /Matthew 5/, 900], ['study', '?p=study:matthew-5:b1', /./, 600], ['answers', '?p=wtlb:regarding-pride:1', /Regarding Pride/, 2600], ['wtlb', '?p=wtlb:the-lord-is-my-shepherd:1', /./, 300]];
for (const [kind, path, want, y] of KINDS.slice(+(process.argv[8] || 0), +(process.argv[9] || 9))) {
  const r = await reader({ engine, build, w: +W, h: +H, scale: +scale, theme, settings: { showReadingDot: true } });
  const line = () => r.page.evaluate(() => { const c = document.querySelector('.pager-page.is-active .screen-scroll') || [...document.querySelectorAll('.screen-scroll')].find((x) => !x.closest('[inert]') && x.getClientRects().length); const b = c.getBoundingClientRect(); for (let y = b.top + 220; y < b.bottom; y += 10) { const e = document.elementFromPoint(b.left + b.width / 2, y); const p = e && e.closest('[data-hl-key]'); if (p) return p.getAttribute('data-hl-key'); } return null; });
  await r.go(path, 2200);
  await r.scroll(y + await r.top()); await sleep(1000);
  const was = [(await r.where()).title, await line(), await r.top()];
  await r.press('Home'); await sleep(500);
  await r.press(/^Holy Scripture/); await sleep(700);
  // cold start on the contents page
  await r.page.reload(); await r.up(); 
  const name = await r.press(/^Continue reading/, { within: '.top-nav', soft: true, wait: 3000, after: 0 });
  await r.page.waitForFunction((k) => [...document.querySelectorAll('[data-hl-key]')].some((e) => e.getAttribute('data-hl-key') === k), was[1], { timeout: 9000 }).catch(() => {});
  await sleep(900);
  const now = [(await r.where()).title, await line(), await r.top()];
  note(r.name, kind, 'button:', name, 'was', was, 'now', now);
  check(!!name && want.test(name), kind + ': the button names the page', name);
  check(now[0] === was[0] && now[1] === was[1], kind + ': same page, same line');
  await r.shot('cont-kind-' + kind);
  const back = await r.press(/^Back/, { soft: true }); await sleep(600);
  note('   Back', back, '→', (await r.where()).title, [...new Set(r.errors)].filter((e) => !/404/.test(e)));
  await r.close();
}
await done();
