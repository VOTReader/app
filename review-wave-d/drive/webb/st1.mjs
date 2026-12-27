// the card of every study page: its button's words, and the page it opens
import { reader, check, note, done, sleep, webUp, cardUp, card } from './kit.mjs';
import { g } from './model.mjs';
const [, , engine = 'chromium', build = 'd', part = '0', of = '4'] = process.argv;
const seen = new Map(); for (const e of g.votEdges) if (/^study:/.test(e.key)) { const s = seen.get(e.key) || { title: e.title, n: 0, kinds: new Set() }; s.n++; s.kinds.add(e.kind); seen.set(e.key, s); }
const all = [...seen.entries()]; const mine = all.filter((_, i) => i % +of === +part);
note(all.length, 'study pages the web cites; this part', mine.length);
const r = await reader({ engine, build });
await r.go('', 400);
let bad = 0; const words = {};
for (const [key, s] of mine) {
  const ok = await r.page.evaluate((k) => window.__openScriptureWeb({ letterKey: k }), key);
  await webUp(r, 50); await cardUp(r, 150);
  const c = await card(r); const b = await r.page.evaluate(() => { const e = document.querySelector('.sw-panel .sw-verses .sw-act'); return e ? [e.textContent.trim(), e.getAttribute('aria-label')] : null; });
  words[b ? b[0] : 'none'] = (words[b ? b[0] : 'none'] || 0) + 1;
  await r.press(/^Open /, { within: '.sw-panel .sw-verses', after: 300 });
  await r.page.waitForFunction(() => !document.querySelector('.sw-root') || document.querySelector('.sw-root').closest('[inert]') || !document.querySelector('.sw-root').getClientRects().length, null, { timeout: 15000 }).catch(() => {});
  await r.page.waitForFunction(() => !/Scripture Web/.test(document.title), null, { timeout: 8000 }).catch(() => {});
  await sleep(150);
  const t = await r.page.evaluate(() => ({ title: document.title, h: ((document.querySelector('.pager-page.is-active h1') || document.querySelector('h1') || {}).textContent || '').trim() }));
  const N = (x) => String(x).replace(/ — VOTReader$/, '').replace(/[“”]/g, '"').replace(/[‘’]/g, "'").replace(/\s+/g, ' ').trim();
  const same = N(t.title) === N(c.title) || N(t.title) === N(c.meta) + ': ' + N(c.title);
  if (!ok || !b || b[0] !== 'Open study' || !same) { bad++; note('LOOK', key, '| card:', c.title, '|', c.over, '|', c.meta, '| button:', b, '| page:', t); }
}
check(!bad, mine.length + ' study cards each say "Open study" and open the page of their name', words);
if (r.errors.length) note('errors', r.errors.slice(0, 4));
await done();
