// the [ and ] keys at the card a prophecy's line leads to: Isaiah 7:14 → Matthew 1:22(-23)
import { reader, check, note, done, sleep, card, line, openWeb, webUp, cardUp, row, rows, goTo } from './kit.mjs';
const [, , engine = 'chromium', build = 'd', from = '?p=bible:isaiah:7:14&web=verse', to = 'Matthew 1:22'] = process.argv;
const r = await reader({ engine, build, w: 1280, h: 800 });
await openWeb(r, from, { ms: 700 });
await row(r, to, 'Go to this verse');
note('card', line(await card(r)));
for (const k of [']', ']', '[']) {
  await r.page.keyboard.press(k); await sleep(900);
  const c = await card(r);
  note(build, engine, 'key ' + k, '→', c.title, '| open:', c.open, '| said:', c.live);
}
await r.shot('webb-y2');
if (build === 'main') { // a passage typed into Go to, where main had one
  await goTo(r, 'John 3:16-18'); await cardUp(r, 500); note('typed', line(await card(r)));
  await r.page.keyboard.press(']'); await sleep(900); const c = await card(r); note(build, 'key ]', c.title, '| open:', c.open, '| said:', c.live);
}
note('errors', r.errors);
await done();
