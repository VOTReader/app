// the reading place when he comes back: Next then Previous, Home > Continue, a reload, another layout; Matthew and a study with cards
import { reader, check, note, done, sleep } from './kit.mjs';
const [engine = 'chromium', build = 'd', which = 'm'] = process.argv.slice(2);
const r = await reader({ engine, build, w: 390, h: 780 });
const p = r.page;
const line = () => p.evaluate(() => { const pg = document.querySelector('.pager-page.is-active'), c = pg && pg.querySelector('.screen-scroll'); if (!c) return { doc: document.title }; const y0 = c.getBoundingClientRect().top + 90; const e = [...pg.querySelectorAll('[data-hl-key]')].filter((e) => e.getClientRects().length).find((e) => e.getBoundingClientRect().bottom > y0); return { doc: document.title.replace(' — VOTReader', ''), top: Math.round(c.scrollTop), at: e && e.dataset.hlKey, y: e && Math.round(e.getBoundingClientRect().top), cards: [...pg.querySelectorAll('.prophecy-card-header')].map((h) => (h.getAttribute('aria-expanded') === 'true' ? 'o' : '-')).join('') }; });
const swipe = async (n) => { for (let i = 0; i < n; i++) { await r.drag(195, 620, 195, 220, { ms: 160 }); await sleep(120); } await sleep(700); };
const url = which === 'm' ? '?p=study:matthew-16:1' : which === 'c' ? '?p=letter:more-than-a-man-ch3:0' : '?p=letter:purity-ch2:0';
await r.go(url, 1500);
await swipe(5); const a = await line(); note('read to', a);
await r.press(/^Next chapter|^Next/, { within: '.pager-page.is-active', after: 1200, soft: true }) || note('no Next');
const n1 = await line(); note('Next', n1); check(n1.top === 0, 'the next one opens at its top');
await r.press(/^Previous/, { within: '.pager-page.is-active', after: 1400 });
const b = await line(); note('Previous', b);
// back to the place, then leave by Home and come back by Continue
await r.go(url.replace(':1', ':1'), 1200); await swipe(5); const c = await line(); note('read again to', c);
await p.reload(); await r.up(); await sleep(1600); const d = await line(); note('after a reload', d); check(d.at === c.at && Math.abs(d.y - c.y) < 40, 'a reload keeps the place');
await r.press(/^Home$/, { after: 1200 }); const cont = await r.names(); note('Home', cont.slice(0, 9)); await r.shot('studies-35-home-' + which);
const got = await r.press(which === 'm' ? /Matthew 16/ : which === 'c' ? /Lineage/ : /Avoiding Sin|Purity/, { soft: true, after: 1700 }); const e = await line(); note('Continue', got, e); check(e.at === c.at && Math.abs(e.y - c.y) < 40, 'Continue opens at the place');
if (which === 'm') { for (const L of [/In the text/, /^Off/, /At the end/]) { await r.layout(L); await sleep(500); note(String(L), await line()); } }
note('errors', r.errors.filter((x) => !/404/.test(x)));
await done();
