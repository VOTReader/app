// The same, from Search: a verse, a letter's words, an Answers topic's words, Matthew; left for Settings and back.
import { reader, check, note, done, sleep } from '../lib.mjs';
const [, , engine = 'chromium', build = 'd', only = ''] = process.argv;
const LOOKS = [['narrow is the way few find', 0], ['narrow is the way few find', 2], ['regarding pride humble yourselves', 0], ['For God so loved the world', 0]];
const at = (r) => r.page.evaluate(() => { const c = document.querySelector('.pager-page.is-active .screen-scroll') || [...document.querySelectorAll('.screen-scroll')].find((x) => !x.closest('[inert]') && x.clientHeight > 200); return { top: Math.round(c.scrollTop), max: c.scrollHeight - c.clientHeight, title: document.title.slice(0, 40), pill: !!document.querySelector('[class*=find-pill], .fiu, [class*=finder]') }; });
for (const [q, nth] of LOOKS) {
  if (only && !q.startsWith(only)) continue;
  const r = await reader({ engine, build });
  await r.go('', 900);
  await r.press(/^Search/, { after: 900 });
  await r.page.keyboard.type(q, { delay: 25 }); await sleep(600); await r.page.keyboard.press('Enter'); await sleep(3400);
  const hit = await r.tapEl('.srch-card', { nth, soft: true, after: 3200 });
  const t0 = await at(r);
  const step = (t0.max - t0.top) > 500 ? 200 : -200;
  for (let i = 0; i < 3; i++) { await r.scroll((await r.top()) + step); await sleep(260); }
  await sleep(1300);
  const a = await at(r);
  await r.press(/^(More|Menu|More options|Options)/, { soft: true, wait: 1200, after: 700 }); await r.press(/^Settings/, { soft: true, wait: 1200, after: 1300 });
  const title = await r.page.title();
  await r.press(/^(Back|Go back)/, { soft: true, wait: 1500, after: 2600 });
  const b = await at(r);
  check(b.title === a.title && Math.abs(b.top - a.top) < 40, `${build} ${engine} "${q}" ${nth}`, { hit, landed: t0, left: a, room: title, back: b });
  if (r.errors.length) note('errors', r.errors.slice(0, 2));
  await r.close();
}
await done();
