// "Listen from here" on a verse far down a chapter read in another translation than the recording's; stop: where is the verse?
import { reader, note, done, sleep } from './kit.mjs';
const [engine = 'chromium', build = 'd', tr = 'net', ch = 'psalms:119', v = '105', scale = '1'] = process.argv.slice(2);
const r = await reader({ engine, build, scale: +scale, settings: { translation: tr } });
const at = () => r.page.evaluate((v) => { const c = document.querySelector('.pager-page.is-active .screen-scroll'); const e = c.querySelector('#v-' + v); const t = c.querySelector('[data-translation]'); const top = c.getBoundingClientRect().top; const f = [...c.querySelectorAll('[data-hl-key]')].find((x) => x.getBoundingClientRect().bottom > top + 40); return `v${v} at ${Math.round(e.getBoundingClientRect().top)}, first verse on the screen ${f.getAttribute('data-hl-key').split(':').pop()}, scrollTop ${Math.round(c.scrollTop)}, words ${t && t.getAttribute('data-translation')}, page ${c.scrollHeight}`; }, v);
await r.go('?p=bible:' + ch + ':1', 1800); await r.page.evaluate((v) => { const c = document.querySelector('.pager-page.is-active .screen-scroll'); const e = c.querySelector('#v-' + v); c.scrollTop += e.getBoundingClientRect().top - 360; }, v); await sleep(1000);
note('=====', engine, build, tr, ch, v); note('before   ', await at());
await r.tapEl('#v-' + v, { into: false, after: 1200 }); await r.press(/^Listen from here/); await sleep(500); note('+0.5 s   ', await at()); await sleep(3500); note('listening', await at()); await r.shot('letters-listen2-on');
await r.press(/^Stop and close player/); await sleep(300); note('stopped  ', await at()); await sleep(1500); note('+1.5 s   ', await at()); await r.shot('letters-listen2-off');
await done();
