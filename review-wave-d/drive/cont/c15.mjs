// He has read a page to its end before; now he reads the one before it again to its end. Continue offers the page after it: where does it open?
import { reader, check, note, done, sleep } from '../lib.mjs';
const [engine, build] = process.argv.slice(2);
const r = await reader({ engine, build, w: 390, h: 780, settings: { showReadingDot: true } });
const end = async (path) => {
  await r.go(path, 1500);
  await r.page.evaluate(() => { const c = document.querySelector('.pager-page.is-active .screen-scroll') || document.querySelector('.screen-scroll'); c.scrollTop = c.scrollHeight; });
  await sleep(700);
  const m = await r.press(/^Mark as read/, { soft: true, after: 700 });
  return [m, await r.top()];
};
for (const [what, before, now, where] of [
  ['the Bible', '?p=bible:genesis:2:1', '?p=bible:genesis:1:1', /^Holy Scripture/],
  ['a letter', '?p=letter:the-seventh-day:1', '?p=letter:the-wide-path:1', /^Prophetic Letters/],
]) {
  note(what, 'read before', await end(before));
  await r.press('Home', { after: 500 });
  note(what, 'read now', await end(now));
  await r.press('Home', { after: 600 });
  const got = await r.press(/^Continue reading/, { soft: true, after: 1500 });
  let t = await r.top();
  check(t < 40, `${what}: Home's Continue (${got}) opens the page after it at its top`, t);
  await r.press('Home', { after: 500 });
  await end(now); await r.press('Home', { after: 500 });
  await r.press(where, { after: 600 });
  const card = await r.press(/^Continue/, { within: '.screen-scroll', soft: true, after: 1500 });
  t = await r.top();
  check(t < 40, `${what}: the place's Continue (${card}) opens the page after it at its top`, t);
  await r.press('Home', { after: 500 });
}
await done();
