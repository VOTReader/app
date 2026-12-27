// The long way: an answer (folded, one section opened by hand) → its source letter → a footnote → what its card offers → the web → Open in reader → Back all the way.
import { reader, check, note, done, sleep } from '../lib.mjs';
const [engine, theme = 'dark', W = '390', H = '780'] = process.argv.slice(2);
const r = await reader({ engine, w: +W, h: +H, theme });
const T = 'regarding-what-is-an-abomination-to-the-lord';
const line = () => r.page.evaluate(() => { const c = document.querySelector('.pager-page.is-active .screen-scroll') || [...document.querySelectorAll('.screen-scroll')].find((x) => !x.closest('[inert]') && x.getClientRects().length); if (!c) return null; const b = c.getBoundingClientRect(); for (let y = b.top + 200; y < b.bottom; y += 10) { const e = document.elementFromPoint(b.left + b.width / 2, y); const p = e && e.closest('[data-hl-key]'); if (p) return p.getAttribute('data-hl-key'); } return null; });
const seen = [];
const say = async (what) => { const w = await r.where(); const s = { t: w.title.replace(/ — VOTReader$/, ''), top: await r.top(), line: await line(), open: await r.page.evaluate(() => { const F = [...document.querySelectorAll('.ans-topic .ans-fold')]; return F.length ? F.map((e, i) => (e.hasAttribute('hidden') ? null : i)).filter((x) => x != null) : undefined; }) }; note(what, '→', JSON.stringify(s)); return s; };
await r.go('?p=wtlb:' + T + ':1', 2200);
await r.scroll(0);
await r.press(/Contents/, { within: '.ans-hero' });
await r.press(/[Ff]old/, { within: '[role=dialog]' });
await r.page.keyboard.press('Escape'); await sleep(400);
await r.press(/^Show \d+ passage|^Show section/, { nth: 3 });
await r.tapEl('.ans-fold:not([hidden]) [data-ans=src]', { into: 'center', after: 0 }).catch(() => {});
seen.push(await (async () => { await sleep(1900); return null; })());
const letter = await say('letter');
// a footnote number in the letter
const fn = await r.tapEl('.pager-page.is-active .fn-ref', { into: 'center', after: 900 });
note('footnote', fn, (await r.names()).filter((n) => !/^(Home|Search|Bookmark|More|Open tabs)/.test(n)).slice(0, 26));
await r.shot('j1-note');
const web = await r.press(/Scripture Web|Connections|connections/, { soft: true, wait: 1200, after: 2500 });
note('to the web by', web);
await say('web'); await r.shot('j1-web');

const card = () => r.page.evaluate(() => { const b = [...document.querySelectorAll('button')].find((x) => /^Open in reader/.test(x.getAttribute('aria-label') || x.textContent.trim()) && x.getClientRects().length && !x.closest('[inert]')); return b && (b.getAttribute('aria-label') || b.textContent.trim()); });
note('card 1', await card());
await r.press(/^Psalm 1:1/, { after: 1300 }); note('card 2', await card());
await r.shot('j1-web2');
const open = await r.press(/^Open in reader/, { after: 1800 }); note('opened by', open);
const psalm = await say('reader'); await r.shot('j1-reader');
const again = await r.press(/Scripture Web/, { soft: true, wait: 600, after: 1500 }); note('a second door to the web from the reader', again);
if (again) await r.press(/^Back/, { after: 1200 });
await say('still the reader');
const back = [];
for (let i = 0; i < 6; i++) {
  const b = await r.press(/^Back/, { soft: true, wait: 1500, after: 1500 }); if (!b) break;
  const s = await say('Back ' + (i + 1) + ' (' + b.slice(0, 60) + ')'); back.push({ ...s, card: await card(), note: await r.page.evaluate(() => { const d = [...document.querySelectorAll('[role=dialog]')].find((x) => x.getClientRects().length && !x.closest('[inert]') && x.getAttribute('aria-hidden') !== 'true'); return d ? (d.getAttribute('aria-label') || '').slice(0, 50) : null; }) });
  note('   ', JSON.stringify(back[back.length - 1].card), JSON.stringify(back[back.length - 1].note));
  await r.shot('j1-back' + (i + 1));
  if (s.open) break;
}
const at = back.find((b) => b.t === letter.t); check(!!at && at.line === letter.line, 'Back in the letter at its line', [letter, at]);
const topic = back[back.length - 1]; check(topic.open && topic.open.length === 1, 'Back in the answer: the one section open', topic);
note([...new Set(r.errors)].filter((e) => !/404/.test(e)));
await done();
