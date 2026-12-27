import { reader, check, note, done, sleep, openWeb, card, line, rows, share, urlOf, local, fromHome } from './kit.mjs';
for (const engine of ['webkit']) {
  const r = await reader({ engine, w: 390, h: 780 });
  let t = Date.now();
  await openWeb(r, '?p=bible:john:3:16&web=verses:3');
  note(engine, 'card in', Date.now() - t);
  const c = await card(r); note(line(c), c.focus, c.href, c.hist);
  await r.shot('webb-k0');
  const s = await share(r); note('share', s);
  note('href', await r.page.evaluate(() => location.href));
  note('errors', r.errors);
  await r.close();
}
await done();
