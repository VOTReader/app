/* My Web: + and - with a link's card, a chapter's, and after the upper rail was moved */
import { reader, check, note, done, sleep, state, slid, cam, settled, toGlass, myWeb, KEEP, finger } from './w.mjs';
const rails = (r) => r.page.evaluate(() => { const a = document.querySelector('.sw-root').getAttribute('data-rails'); return a ? JSON.parse(a) : null; });
const brief = (x) => x && Object.fromEntries(Object.entries(x).filter(([k]) => !Array.isArray(x[k])));
for (const a of process.argv.slice(2)) { const [engine, build, w, h] = a.split(':');
  const r = await reader({ engine, build, w: +w, h: +h, settings: { swGuideSeen: true, swTurnSeen: true }, init: KEEP }); note('links', await myWeb(r)); const c = await cam(r); const big = +w > 1000;
  const tap = async (x, y) => { const p = await toGlass(r, x, y); if (big) await r.page.mouse.click(p.x, p.y); else await r.page.touchscreen.tap(p.x, p.y); await sleep(700); await slid(r); };
  const z = async (n) => { await r.page.evaluate((n) => [...document.querySelectorAll('.sw-wzoom button')].find((b) => b.getAttribute('aria-label') === n).click(), n); await sleep(200); return settled(r); };
  const R = await rails(r); note(a, 'rails', R && Object.keys(R), JSON.stringify(R).slice(0, 300));
  const H = big ? +h : Math.min(+w, +h);
  // the ruler's names: tap JOHN on the lower rail
  const j = await r.page.evaluate(() => { const R = JSON.parse(document.querySelector('.sw-root').getAttribute('data-rails')); const b = (R.bottom || R.bible || []).find((x) => /^john$/i.test(x.label || x.title || '')); return b || null; }); note(a, 'John on the rail', j);
  await tap(c.W * 0.84, H * 0.6); let s = await state(r); note(a, 'tapped', s.title); const X = (c, v) => Math.round((v - c.x) * c.ppv + c.W / 2);
  let k = await cam(r); note(a, 'card: Genesis 1:1 at', X(k, 0.5), 'John 1:1 at', X(k, 26046.5), 'of', k.W); await r.shot('weba-my-z0');
  for (let i = 0; i < 3; i++) k = await z('Zoom in'); note(a, 'after 3 +: Genesis 1:1 at', X(k, 0.5), 'John 1:1 at', X(k, 26046.5), 'of', k.W, 'x', k.x.toFixed(0), 'ppv', k.ppv.toFixed(3)); await r.shot('weba-my-z3');
  note(a, r.errors.slice(0, 2)); await r.close(); }
await done();
