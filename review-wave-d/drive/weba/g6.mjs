/* an edition that lands late: the card, its rows, the box's rows */
import { reader, note, done, sleep, openWeb, goReal, slid } from './w.mjs';
const T = (r) => r.page.evaluate(() => ({ card: ((document.querySelector('.sw-panel .sw-verse-text') || {}).textContent || '').slice(0, 60), row: ((document.querySelector('.sw-panel .sw-vr-quote, .sw-panel .sw-vr-text') || {}).textContent || '').slice(0, 50), box: [...document.querySelectorAll('.sw-goto-text')].map((e) => e.textContent.slice(0, 50)).slice(0, 2), kjv: !!window.BIBLE_KJV }));
for (const build of process.argv.slice(2)) {
  const r = await reader({ build, settings: { swGuideSeen: true, swTurnSeen: true, translation: 'kjv' } }); let go; const gate = new Promise((k) => { go = k; });
  await r.page.route(/bible-kjv/, async (x) => { await gate; await x.continue().catch(() => {}); });
  await openWeb(r); await goReal(r, 'Matthew 1:21'); note(build, 'card, before', await T(r)); await r.press(/^Go to a book/, { after: 500, quiet: true }); note(build, 'box open, before', await T(r));
  go(); await r.page.waitForFunction(() => !!window.BIBLE_KJV, null, { timeout: 30000 }); await sleep(1500); note(build, 'landed', await T(r));
  await r.page.keyboard.type('Matthew 1:21'); await sleep(400); note(build, 'typed after', await T(r)); await r.close();
}
await done();
