// The switch by hand: on, the button is there and works; off again, it is gone.
import { reader, check, note, done, sleep } from '../lib.mjs';
const [engine, build] = process.argv.slice(2);
const r = await reader({ engine, build, w: 390, h: 780 });
const on = () => r.page.evaluate(() => { try { return !!JSON.parse(localStorage.getItem('vot-state')).settings.showReadingDot; } catch (e) { return String(e); } });
await r.go('?p=letter:the-wide-path:1', 1200); await r.scroll(500); await sleep(800);
await r.press(/^Home/, { after: 600 });
for (const want of [true, false]) {
  await r.press('Quick settings', { after: 500 }); await r.press(/^Settings$/, { after: 700 }); await r.press(/^ReadingNKJV/, { after: 600 });
  const sw = await r.press(/^Continue button/, { within: 'label, .settings-row, body', after: 700 });
  check((await on()) === want, 'the switch by hand', [sw, await on()]);
  await r.shot('cont20-' + want);
  await r.press(/^Read$/, { after: 800 });
  await r.press(/^Holy Scripture/, { after: 700 });
  const b = (await r.names()).find((x) => /^Continue reading:/.test(x));
  check(!!b === want, want ? 'the button is there' : 'the button is gone', b || null);
  if (want) { await r.press(/^Continue reading/, { within: '.top-nav', after: 1200 }); note((await r.where()).title, await r.top()); await r.press(/^Back/, { after: 600 }); }
  await r.press(/^(Home|Read|Back to Read)$/, { after: 600 });
}
await done();
