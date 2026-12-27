// the card of a letter of every collection: its button's words, and the page it opens
import { reader, check, note, done, sleep, webUp, cardUp, card } from './kit.mjs';
import { g } from './model.mjs';
const [, , engine = 'chromium', build = 'd', per = '3', seed = '7'] = process.argv;
const by = new Map(); for (const e of g.votEdges) if (!/^study:/.test(e.key)) { const c = e.key.split('/')[0]; if (!by.has(c)) by.set(c, []); if (!by.get(c).includes(e.key)) by.get(c).push(e.key); }
let s = +seed; const rnd = () => (s = (s * 1103515245 + 12345) % 2147483648) / 2147483648;
const mine = [...by.values()].flatMap((l) => Array.from({ length: Math.min(+per, l.length) }, () => l[Math.floor(rnd() * l.length)]));
note([...by.entries()].map(([k, v]) => k + ' ' + v.length).join(', '), '| tried', mine.length);
const r = await reader({ engine, build }); await r.go('', 400);
let bad = 0; const words = {}; const t0 = Date.now(); let n = 0;
for (const key of mine) {
  if (Date.now() - t0 > 140000) break; n++;
  const ok = await r.page.evaluate((k) => window.__openScriptureWeb({ letterKey: k }), key);
  await webUp(r, 50); await cardUp(r, 150); const c = await card(r);
  const b = await r.page.evaluate(() => { const e = document.querySelector('.sw-panel .sw-verses .sw-act'); return e ? [e.textContent.trim(), e.getAttribute('aria-label')] : null; }); words[b ? b[0] : 'none'] = (words[b ? b[0] : 'none'] || 0) + 1;
  await r.press(/^Open /, { within: '.sw-panel .sw-verses', after: 300 });
  await r.page.waitForFunction(() => !/Scripture Web/.test(document.title), null, { timeout: 12000 }).catch(() => {}); await sleep(150);
  const t = await r.page.title(); const N = (x) => String(x).replace(/ — VOTReader$/, '').replace(/[“”]/g, '"').replace(/[‘’]/g, "'").replace(/\s+/g, ' ').trim();
  if (!ok || !b || b[0] !== 'Open letter' || N(t) !== N(c.title)) { bad++; note('LOOK', key, '| card:', c.title, '|', c.meta, '| button:', b, '| page:', t); }
}
check(!bad, n + ' letters’ cards each say "Open letter" and open the page of their name', words);
if (r.errors.length) note('errors', r.errors.slice(0, 4));
await done();
