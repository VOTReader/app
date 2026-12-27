// Undo at the end of a short page; he stands there; then goes back up until the end is off the screen: does it mark itself?
import { reader, check, note, done, sleep } from './lib.mjs';
const [, , engine = 'chromium', build = 'd', q = '?p=letter:three-aspects:1', stay = '20', more = '80'] = process.argv;
const r = await reader({ engine, build }); await r.go(q, 2500);
const st = () => r.page.evaluate(() => { const c = [...document.querySelectorAll('.screen-scroll')].find((x) => !x.closest('[inert]') && x.getClientRects().length); const row = [...c.querySelectorAll('.mark-read-btn, .mark-read-undo')].filter((e) => e.getClientRects().length).map((e) => e.textContent.trim() || e.getAttribute('aria-label')); const e = c.querySelector('.reading-end'); return { row: row.join('|'), top: Math.round(c.scrollTop), max: c.scrollHeight - c.clientHeight, endAt: e && Math.round(e.getBoundingClientRect().top), h: c.clientHeight, words: [...c.querySelectorAll('[data-hl-key]')].map((x) => x.textContent).join(' ').split(/\s+/).length }; });
const swipe = async (dy, n = 1) => { for (let i = 0; i < n; i++) { await r.drag ? 0 : 0; await r.scroll((await st()).top + dy); await sleep(900); } };
note(build, engine, 'opened', JSON.stringify(await st()));
await swipe(300, 1); let s = await st(); for (let i = 0; i < 8 && s.endAt > 600; i++) { await swipe(250, 1); s = await st(); }
note('the end on screen', JSON.stringify(s));
await r.press(/^Mark as read/, { after: 1300 }); note('marked', JSON.stringify(await st())); await r.press(/^Undo/, { after: 1300 }); const u = await st(); note('undone', JSON.stringify(u));
await sleep(+stay * 1000); note('stood ' + stay + ' s', JSON.stringify(await st()));
const up = u.top - (u.h - u.endAt) - +more; await r.scroll(Math.max(0, up)); const t = Date.now(); let when = null; while (Date.now() - t < 6000) { await sleep(150); if (/Undo/.test((await st()).row)) { when = Date.now() - t; break; } }
const z = await st(); check(!when, build + ' ' + engine + ' ' + q + ' after going up ' + (u.top - z.top) + ' px it stays not read', when ? 'READ BY ITSELF ' + when + ' ms after' : JSON.stringify(z)); await r.shot('d2hole-' + stay);
await done();
