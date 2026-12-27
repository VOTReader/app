// the [ and ] keys (step through the connections) at a passage's card, 1280 with a keyboard
import { reader, check, note, done, sleep, card, line, openWeb, webUp, cardUp } from './kit.mjs';
const [, , engine = 'chromium', build = 'd', q = '?p=bible:john:3:16&web=verses:3', keys = ']]['] = process.argv;
const r = await reader({ engine, build, w: 1280, h: 800 });
await openWeb(r, q, { ms: 700 });
note('card', line(await card(r)));
const focus = () => r.page.evaluate(() => { const a = document.activeElement; return a ? a.tagName + '.' + String(a.className).slice(0, 40) : null; });
note('focus', await focus());
for (const k of keys) {
  await r.page.keyboard.press(k); await sleep(900);
  const c = await card(r);
  note('key ' + k, '→', c.title, '|', c.v, '| live:', c.live, '|', await focus());
}
await r.shot('webb-y1');
note('errors', r.errors);
await done();
