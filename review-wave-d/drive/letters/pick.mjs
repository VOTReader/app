// Another translation picked from the ⋯ menu deep in Psalm 119: does the verse at the top stay? And the recording's start and stop?
import { reader, note, done, sleep } from '../lib.mjs';
const [engine = 'chromium', build = 'd', scale = '1'] = process.argv.slice(2);
const r = await reader({ engine, build, scale: +scale, settings: { translation: 'net' } });
const at = () => r.page.evaluate(() => { const c = document.querySelector('.pager-page.is-active .screen-scroll'); const e = c.querySelector('#v-105'); const top = c.getBoundingClientRect().top; const f = [...c.querySelectorAll('[data-hl-key]')].find((x) => x.getBoundingClientRect().bottom > top + 40); return `v105 at ${Math.round(e.getBoundingClientRect().top)}, first ${f.getAttribute('data-hl-key').split(':').pop()}, scrollTop ${Math.round(c.scrollTop)}, height ${c.scrollHeight}`; });
await r.go('?p=bible:psalms:119:1', 1800); await r.page.evaluate(() => { const c = document.querySelector('.pager-page.is-active .screen-scroll'); const e = c.querySelector('#v-105'); c.scrollTop += e.getBoundingClientRect().top - 360; }); await sleep(1000);
note('=====', engine, build, scale); note('NET      ', await at());
for (const [want, back] of [[/^KJVKing/, 'KJV'], [/^NETNET/, 'NET again'], [/^NKJVNew/, 'NKJV']]) {
  await r.press(/^More/, { soft: true }).catch(() => {}); await sleep(600);
  await r.press(/^Bible translation/); await sleep(700);
  if (back === 'KJV') note((await r.names()).filter((n) => /King|NET|Bible|Version/.test(n)).slice(0, 14).join(' / '));
  await r.press(want); await sleep(1500);
  note(back.padEnd(9), await at());
}
await done();
