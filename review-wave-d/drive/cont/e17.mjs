// A page a link opened, read on, left for one of the app's rooms, and Back: the line he left?
import { reader, check, note, done, sleep } from '../lib.mjs';
const [, , engine = 'chromium', build = 'd', what = 'all'] = process.argv;
const PAGES = { bible: '?p=bible:john:3:16', letter: '?p=letter:the-wide-path:3', answers: '?p=wtlb:regarding-pride:4', study: '?p=letter:purity-ch1:3', matthew: '?p=study:matthew-16:18' };
const at = (r) => r.page.evaluate(() => { const c = document.querySelector('.pager-page.is-active .screen-scroll') || [...document.querySelectorAll('.screen-scroll')].find((x) => !x.closest('[inert]') && x.clientHeight > 200); const b = c.getBoundingClientRect();
  const e = [...c.querySelectorAll('[data-hl-key]')].find((x) => x.getBoundingClientRect().top >= b.top + 90); return { top: Math.round(c.scrollTop), key: e && e.getAttribute('data-hl-key'), y: e && Math.round(e.getBoundingClientRect().top) }; });
for (const [k, path] of Object.entries(PAGES)) {
  if (what !== 'all' && what !== k) continue;
  const r = await reader({ engine, build });
  await r.go(path, 2600);
  const t0 = await at(r);
  for (let i = 0; i < 4; i++) { await r.scroll((await r.top()) + 300); await sleep(260); }
  await sleep(1300);
  const a = await at(r);
  for (const room of ['Settings', 'History']) {
    const n = await r.press(/^(More|Menu|More options|Options)/, { soft: true, wait: 1200, after: 700 });
    const m = await r.press(new RegExp('^' + room), { soft: true, wait: 1200, after: 1300 });
    const title = await r.page.title();
    await r.press(/^(Back|Go back)/, { soft: true, wait: 1500, after: 2300 });
    const b = await at(r);
    check(b && a && b.key === a.key && Math.abs(b.y - a.y) < 40, `${build} ${engine} ${k} after ${room}`, { menu: n, room: m, title, landed: t0.top, left: a, back: b });
    await r.scroll(a.top); await sleep(900);
  }
  if (r.errors.length) note('errors', r.errors.slice(0, 2));
  await r.close();
}
await done();
