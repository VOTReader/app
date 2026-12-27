// The button: Back from the page it opened, from several contents pages; an entry of Words To Live By; a second tab; the switch off again.
import { reader, check, note, done, sleep } from '../lib.mjs';
const [engine, build] = process.argv.slice(2);
const r = await reader({ engine, build, w: 390, h: 780, settings: { showReadingDot: true, tabsEnabled: true } });
const title = async () => (await r.where()).title.replace(/ — VOTReader$/, '');
const bar = (o) => r.press(/^Continue reading/, { within: '.top-nav', soft: true, wait: 1500, after: 1200, ...o });
await r.go('?p=letter:the-wide-path:1', 1300); await r.scroll(700); await sleep(900);
for (const door of [/^Prophetic Letters/, /^Holy Scripture/, /^Study Editions/, /^Topics & Doctrines/]) {
  await r.press(/^(Home|Read|Back to Read)$/, { after: 500 }); await r.press(door, { after: 700 });
  const from = await title(), name = await bar(), at = await title(), y = await r.top();
  const b = await r.press(/^Back/, { soft: true, after: 700 });
  check(/^The Wide Path/.test(at) && Math.abs(y - 700) < 30 && (await title()) === from, `${from}: ${name}, at ${y}, and Back returns there`, [at, b, await title()]);
}
// one page deeper: a volume's own contents
await r.press(/^(Home|Read|Back to Read)$/, { after: 500 }); await r.press(/^Prophetic Letters/, { after: 700 }); await r.press(/^Volume Three/, { after: 700, soft: true });
{ const from = await title(), name = await bar(), at = await title(); await r.press(/^Back/, { after: 700 }); check((await title()) === from && /^The Wide Path/.test(at), `${from}: ${name} and Back`, [at, await title()]); }
// a short entry
await r.press(/^(Home|Read|Back to Read)$/, { after: 500 }); await r.press(/^Prophetic Letters/, { after: 700 });
const w = await r.press(/^(Words To Live By|WTLB)/i, { soft: true, after: 800 });
const names = (await r.names()).slice(8, 30);
const e = await r.page.evaluate(() => { const b = [...document.querySelectorAll('.screen-scroll button, .screen-scroll a')].filter((x) => x.getClientRects().length && /^\d+/.test(x.textContent.trim())); return b.slice(0, 6).map((x) => x.textContent.trim().slice(0, 50)); });
note('Words To Live By:', w, e, names.slice(0, 6));
if (e.length > 3) {
  await r.press(e[3].slice(0, 12), { after: 1200 }); const at = await title();
  await r.press(/^(Home|Read|Back to Read)$/, { after: 500 }); await r.press(/^Study Editions/, { after: 700 });
  const name = await bar(); check((await title()) === at, 'an entry of Words To Live By', [at, name, await title()]);
}
await r.shot('cont18');
note([...new Set(r.errors)].filter((x) => !/404|access control/.test(x)));
await done();
