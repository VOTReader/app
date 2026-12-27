/* the Go to box in the reader's own Bible, and an edition that lands late */
import { reader, check, note, done, sleep, openWeb, state, slid } from './w.mjs';
const engine = process.argv[2] || 'chromium';
const texts = (r) => r.page.evaluate(() => [...document.querySelectorAll('.sw-goto-row .sw-goto-ref, .sw-goto-row .sw-goto-text')].map((e) => e.textContent.slice(0, 74)));
const card = (r) => r.page.evaluate(() => { const e = document.querySelector('.sw-panel .sw-verse-text'); return e ? e.textContent.slice(0, 74) : null; });
for (const t of (process.argv[3] || 'kjv,rkjv,rnkjv,orig,rvr').split(',')) {
  const r = await reader({ engine, settings: { swGuideSeen: true, swTurnSeen: true, translation: t } });
  await openWeb(r); await r.page.waitForFunction((t) => t === 'orig' || !!window['BIBLE_' + t.toUpperCase()], t, { timeout: 20000 }).catch(() => note('not loaded', t)); await sleep(300);
  await r.press(/^Go to a book/, { after: 400, quiet: true }); note(t, 'resting', (await texts(r)).slice(0, 4));
  await r.page.keyboard.type('Matthew 1:21'); await sleep(350); note(t, 'typed', await texts(r)); if (t === 'orig') await r.shot('weba-goto-orig'); if (t === 'rkjv') await r.shot('weba-goto-rkjv');
  const row = (await texts(r))[1]; await r.page.keyboard.press('Enter'); await sleep(700); await slid(r); const c = await card(r);
  check(row && c && c.slice(0, 50) === row.slice(0, 50), t + ' the row says what the card says', c);
  await r.close();
}
// the edition comes late (a slow line): 7 s
const r = await reader({ engine, settings: { swGuideSeen: true, swTurnSeen: true, translation: 'kjv' } });
await r.page.route(/bible-kjv/, async (x) => { await sleep(9000); await x.continue().catch(() => {}); });
await openWeb(r); await r.press(/^Go to a book/, { after: 400, quiet: true }); await r.page.keyboard.type('Matthew 1:21'); await sleep(350);
note('late KJV, before', await texts(r), await r.page.evaluate(() => !!window.BIBLE_KJV));
await r.page.waitForFunction(() => !!window.BIBLE_KJV, null, { timeout: 30000 }); await sleep(900); note('late KJV, landed', await texts(r));
await r.page.keyboard.press('Enter'); await sleep(700); await slid(r); note('card', await card(r));
await r.close();
await done();
