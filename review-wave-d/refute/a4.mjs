// A4 (finished letter), A5 (a study's contents page), clearing the History, History off
import { reader, check, note, done, sleep, at, back } from './kit.mjs';
import { mark } from './letters/kit.mjs';
const [, , engine = 'chromium', build = 'd'] = process.argv;
const btn = (r) => r.page.evaluate(() => [...document.querySelectorAll('.reading-dot-nav')].filter((x) => x.getClientRects().length && !x.closest('[inert]')).map((x) => x.getAttribute('aria-label'))[0] || null);
const cards = (r) => r.page.evaluate(() => [...document.querySelectorAll('.home-half, .sty-next')].filter((x) => x.getClientRects().length && !x.closest('[inert]')).map((x) => x.textContent.trim().replace(/\s+/g, ' ').slice(0, 70)));
const home = async (r) => { await r.press(/^(Home|Read)$/, { soft: true, wait: 1500, after: 700, quiet: true }); };
{ const r = await reader({ engine, build, settings: { showReadingDot: true } });
  await r.go('?p=letter:the-wide-path:1', 1800); await r.scroll(1e6); await sleep(500); await mark(r); await home(r); const h = await cards(r);
  await r.press(/^Prophetic Letters/, { after: 900 }); note(build, engine, 'A4 Home', h, 'Volumes page', await cards(r), 'button', await btn(r));
  await r.tapEl('.reading-dot-nav', { soft: true, after: 1500 }); note('   opens', JSON.stringify(await at(r)));
  // the studies
  await home(r); await r.press(/^Study Editions/, { after: 900 }); await r.press(/^Purity|Purity/, { after: 1200, soft: true }); const t = await at(r); note('A5 on', t.title, 'button', await btn(r));
  await sleep(23000); note('   23 s later', await btn(r)); const before = await at(r); await r.tapEl('.reading-dot-nav', { soft: true, after: 1500 }); note('   pressed →', (await at(r)).title, before.title === (await at(r)).title ? 'NOTHING' : '');
  await r.close(); }
{ const r = await reader({ engine, build, settings: { showReadingDot: true, historyEnabled: false } });
  await r.go('?p=letter:purity-ch1:3', 1800); await sleep(22000); await r.scroll(700); await sleep(1200); const l = await at(r); await home(r); await r.press(/^Study Editions/, { after: 1000 });
  note('History off: read', l.title, l.top, 'button', await btn(r)); await r.tapEl('.reading-dot-nav', { soft: true, after: 1500 }); note('   pressed →', JSON.stringify(await at(r)));
  await r.close(); }
await done();
