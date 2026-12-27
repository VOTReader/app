// the row "you came from here", gone along: a step back. To what?
import { reader, check, note, done, sleep, fromHome, goTo, card, line, rows, openRow, rowAct, cardUp } from './kit.mjs';
const [, , engine = 'chromium', build = 'd', which = 'typed,prophecy'] = process.argv;
for (const w of which.split(',')) {
  const r = await reader({ engine, build });
  await fromHome(r);
  const along = async (re) => { const all = await rows(r); const i = all.findIndex((x) => re.test(x)); if (i < 0) throw new Error('no row ' + re + ' in ' + all.join(', ')); await openRow(r, i); await rowAct(r); return all[i]; };
  const say = async (x) => note(build, w, x.padEnd(34), '→', line(await card(r)));
  if (w === 'typed') { await goTo(r, 'John 3:16-18'); await cardUp(r, 300); await say('Go to John 3:16-18'); await say('row ' + await along(/^Romans 5:8/)); await say('row ' + await along(/^John 3:16/)); }
  else { await goTo(r, 'Isaiah 7:14'); await cardUp(r, 300); await say('row ' + await along(/^Matthew 1:22.*prophecy/)); await say('row ' + await along(/^Matthew 8:17/)); await say('row ' + await along(/^Matthew 1:22/)); }
  const stops = async () => { await r.tapEl('.sw-pbar-path', { after: 800 }); const s = await r.page.evaluate(() => [...document.querySelectorAll('.sw-stops .sw-vr')].map((e) => e.querySelector('.sw-vr-ref').textContent.trim())); return s; };
  note(build, w, 'the path now', await stops()); await r.shot('webb-w7-' + w);
  if (r.errors.length) note('errors', r.errors);
  await r.close();
}
await done();
