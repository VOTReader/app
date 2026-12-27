// the door from the Hebrew/Greek page, and from a restored-name edition, a chapter with nothing
import { reader, check, note, done, sleep, card, line, choose, toolbar, keysOn, webUp, cardUp, leaveWeb } from './kit.mjs';
const [, , engine = 'chromium', build = 'd', which = 'a,b,c'] = process.argv;
const cases = { a: ['orig', '?p=bible:john:3:16', 'bible:john:3:16', '', 'John 3:16'], b: ['rnkjv', '?p=bible:john:3:16', 'bible:john:3:16', 'bible:john:3:18', 'John 3:16-18'], c: ['nkjv', '?p=bible:1chronicles:1:2', 'bible:1chronicles:1:2', 'bible:1chronicles:1:3', '1 Chronicles 1:2-3'], d: ['orig', '?p=bible:genesis:1:1', 'bible:genesis:1:1', '', 'Genesis 1:1'] };
for (const c of which.split(',')) {
  const [tr, q, k1, k2, want] = cases[c];
  const r = await reader({ engine, build, settings: { translation: tr } });
  await r.go(q, 2500);
  const ks = await keysOn(r, 400); note(c, tr, (await r.where()).title, ks.filter((k) => k.startsWith(k1.replace(/\d+$/, ''))).slice(0, 4));
  if (tr === 'orig') { // a tap on a word
    const at = await r.page.evaluate((k) => { const e = [...document.querySelectorAll('[data-ow]')].find((x) => x.getAttribute('data-ow').split(' ').includes(k)) || document.querySelector('[data-hl-key="' + k + '"]'); if (!e) return null; e.scrollIntoView({ block: 'center', behavior: 'instant' }); const b = e.getClientRects()[0]; return { x: b.left + Math.min(40, b.width / 2), y: b.top + b.height / 2, ow: e.getAttribute('data-ow'), t: e.textContent.slice(0, 30) }; }, k1);
    note('   word', at); if (!at) { await r.close(); continue; }
    await r.page.touchscreen.tap(at.x, at.y); await sleep(1200);
  } else { note('chosen', await choose(r, k1, 0, 0, k2 || undefined)); await toolbar(r); await r.press(/^Related verses/, { after: 900, soft: true }); }
  const nm = await r.names(); note('   sheet', nm.slice(-14)); await r.shot('webb-d11-' + c);
  if (tr === 'orig') await r.press(/^Related verses/, { soft: true, after: 800, wait: 1500 });
  const got = await r.press(/See it in the Scripture Web/, { soft: true, after: 300, wait: 1500 });
  if (got) { await webUp(r, 200); await cardUp(r, 500); const k = await card(r); check(k.title === want, `${build} ${engine} ${tr} ${want}`, line(k)); await r.shot('webb-d11-web-' + c); note('   back x', await leaveWeb(r), (await r.where()).title); } else note('   no door');
  if (r.errors.length) note('errors', r.errors.slice(0, 3));
  await r.close();
}
await done();
