// a mark made in one layout, opened from Highlights and Notes with the other layout on; Off; reload
import { reader, check, note, done, sleep } from './kit.mjs';
const [engine = 'chromium', build = 'd'] = process.argv.slice(2);
const r = await reader({ engine, build, w: 390, h: 780 });
const p = r.page;
await r.go('?p=study:matthew-16:1', 1500);
// made in the text (key 18-s0)
await r.layout('In the text');
await r.choose('study:matthew-16:18-s0', 'an assembly');
await r.press(/^Pink/i, { within: '[aria-label$="Text selection actions"]' });
await r.choose('study:matthew-16:18-s0', 'called-out ones');
await r.press(/^Note$/, { within: '[aria-label$="Text selection actions"]', after: 900 });
await p.keyboard.type('Called out'); await r.press(/^Save/, { within: '[role=dialog]', after: 900 });
note('in the text', (await r.painted()).map((x) => x.key + (x.sign ? ' SIGN' : ' ' + x.text)));
await r.layout('At the end');
note('at the end', (await r.painted()).map((x) => x.key + (x.sign ? ' SIGN' : ' ' + x.text)));
// from Yours
await r.press(/^Home/); await sleep(700);
note((await r.names()).slice(0, 30));
await r.press(/^Yours/); await sleep(700);
note((await r.names()).slice(0, 40));
await r.shot('studies-04-yours');
await r.press(/^Highlights/); await sleep(700);
note((await r.names()).slice(0, 40));
await r.shot('studies-04-highlights');
await r.press(/an assembly/, { after: 1500 });
const seen = () => p.evaluate(() => { const c = document.querySelector('.pager-page.is-active .screen-scroll'); const cr = c.getBoundingClientRect(); const band = document.querySelector('.pager-page.is-active .mini-title'); return { title: document.title, layout: [...document.querySelectorAll('.pager-page.is-active [role=radio], .pager-page.is-active [aria-pressed]')].filter((e) => e.getAttribute('aria-checked') === 'true' || e.getAttribute('aria-pressed') === 'true').map((e) => e.textContent), top: Math.round(c.scrollTop), marks: [...document.querySelectorAll('.pager-page.is-active mark')].map((m) => { const b = m.getBoundingClientRect(); return m.closest('[data-hl-key]').getAttribute('data-hl-key') + ' "' + m.textContent + '" y ' + Math.round(b.top) + (b.top > cr.top + 100 && b.bottom < cr.bottom ? ' in view' : ' OUT'); }), led: [...document.querySelectorAll('.pager-page.is-active [data-led-to]')].map((e) => (e.id || e.getAttribute('data-hl-key')) + ' y ' + Math.round(e.getBoundingClientRect().top)) }; });
note('opened from Highlights', await seen());
await r.shot('studies-04-opened');
await p.goBack().catch(() => {}); await sleep(800);
note('after Android back', await r.where());
note('errors', r.errors);
await done();
