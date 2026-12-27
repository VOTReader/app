// inside the app: a link from a page into the same page, then Back
import { reader, check, note, done, sleep } from './kit.mjs';
const [engine = 'chromium', build = 'd'] = process.argv.slice(2);
const r = await reader({ engine, build, w: 390, h: 780 });
const P = () => r.page.evaluate(() => { const c = document.querySelector('.pager-page.is-active .screen-scroll'); const t = c.getBoundingClientRect().top; const e = [...c.querySelectorAll('[data-hl-key]')].find((x) => x.getBoundingClientRect().bottom > t + 40); return { t: document.title.slice(0, 20), top: Math.round(c.scrollTop), at: e.getAttribute('data-hl-key'), back: ([...document.querySelectorAll('button')].find((b) => /^Back to/.test(b.getAttribute('aria-label') || '')) || { getAttribute: () => null }).getAttribute('aria-label') }; });
await r.go('?p=bible:psalms:119:1', 1800); 
for (const v of [11, 47]) {
  await r.page.evaluate((v) => { const c = document.querySelector('.pager-page.is-active .screen-scroll'); const e = c.querySelector('#v-' + v); c.scrollTop += e.getBoundingClientRect().top - 300; }, v); await sleep(800);
  await r.tapEl('#v-' + v, { into: false, after: 1200 }); await r.press(/^Related verses/); await sleep(1500);
  const rows = await r.page.evaluate(() => [...document.querySelectorAll('button,a,[role=button]')].filter((b) => /^Psalms? 119:/.test((b.getAttribute('aria-label') || b.textContent).trim()) && b.getClientRects().length && !b.closest('[inert]')).map((b) => (b.getAttribute('aria-label') || b.textContent).trim().slice(0, 60)));
  note('v', v, 'rows into the same page', rows); await r.shot('letters-same-rel-' + v);
  if (!rows.length) { await r.page.keyboard.press('Escape'); await sleep(500); await r.page.keyboard.press('Escape'); await sleep(500); continue; }
  const before = await P(); await r.press(new RegExp('^Psalms? 119:' + rows[0].match(/119:(\d+)/)[1])); await sleep(1800); note('pressed', rows[0], 'before', before, 'after', await P()); await r.shot('letters-same-after-' + v); note((await r.names()).slice(0, 26).join(' | '));
  const b = await r.press(/^Back to/, { soft: true }); await sleep(1500); note('pressed', b, await P()); break;
}
await done();
