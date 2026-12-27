import { reader, check, note, done, sleep } from '../lib.mjs';
const [engine = 'webkit', build = 'd'] = process.argv.slice(2);
const label = (r) => r.page.evaluate(() => { const c = document.querySelector('.note-card.open'); return c ? c.getAttribute('aria-label') : null; });
const focus = (r) => r.page.evaluate(() => { const a = document.activeElement; return a === document.body ? 'body' : (a.getAttribute('aria-label') || a.textContent || a.tagName).trim().slice(0, 30) + (a.closest('.note-card') ? ' (in the card)' : ''); });
for (let i = 0; i < 2; i++) {
  const r = await reader({ engine, build, w: 390, h: 780, touch: false }); await r.go('?p=letter:it-is-time:0', 4000);
  await r.page.evaluate(() => { const c = document.querySelector('.pager-page.is-active .screen-scroll'); const e = c.querySelector('.fn-ref'); e.scrollIntoView({ block: 'center' }); e.focus(); });
  await sleep(300); note('focus', await focus(r)); await r.page.keyboard.press('Enter'); await r.page.waitForFunction(() => document.querySelector('.note-card.open'), null, { timeout: 6000 }).catch(() => {}); await sleep(900); note('Enter opens', await label(r), 'focus', await focus(r));
  await r.page.keyboard.press('Escape'); await sleep(1200); note('Escape', await label(r), 'focus', await focus(r));
  await r.close();
}
await done();
