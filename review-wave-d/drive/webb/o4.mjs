// Matthew with its study notes on or off in this tab: the web's "Open in reader" for a passage of Matthew
import { reader, check, note, done, sleep, fromHome, goTo, card, line, cardUp, webUp, lit } from './kit.mjs';
const [, , engine = 'chromium', build = 'd'] = process.argv;
for (const p of ['bible:matthew:5:3', 'bible:matthew-plain:5:3']) {
  const r = await reader({ engine, build });
  await r.go('?p=' + p, 1500); note(p, '→', await r.page.title(), await r.page.evaluate(() => [...document.querySelectorAll('.pager-page.is-active [data-hl-key], [data-hl-key]')].slice(0, 2).map((e) => e.getAttribute('data-hl-key'))));
  await r.press(/^(More|More controls|Menu)$/, { after: 500, soft: true }); const door = await r.press(/Scripture Web/, { after: 300, soft: true, wait: 2500 });
  note('door', door); if (!door) { note((await r.names()).slice(0, 40)); await r.close(); continue; }
  await webUp(r, 200); await cardUp(r, 400).catch(() => {}); note('web', line(await card(r)));
  await goTo(r, 'Matthew 5:3-5'); await cardUp(r, 400); note(line(await card(r)));
  await r.press(/^Open in reader/, { within: '.sw-panel', after: 2200 }); const l = await lit(r); note('reader', l.title, l.marked, l.pill.slice(0, 2)); await r.shot('webb-o4-' + p.split(':')[1]);
  await r.press(/^Back to The Scripture Web/, { after: 900 }); await webUp(r, 200); await cardUp(r, 500); note('back', line(await card(r)));
  let n = 0; for (; n < 6; n++) { const on = await r.page.evaluate(() => { const s = document.querySelector('.sw-root'); return !!s && !!s.getClientRects().length && !s.closest('[inert]'); }); if (!on) break; await r.press('Back', { within: '.sw-topbar', after: 900 }); } note('out after', n, 'Backs:', await r.page.title(), await r.page.evaluate(() => [...document.querySelectorAll('.pager-page.is-active [data-hl-key], [data-hl-key]')].slice(0, 1).map((e) => e.getAttribute('data-hl-key'))));
  if (r.errors.length) note('errors', r.errors.slice(0, 3));
  await r.close();
}
await done();
