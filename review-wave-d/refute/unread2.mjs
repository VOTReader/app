// the reading claim: History, Home, contents after Undo; an ordinary first reading still marks itself at the proper time (no Undo) — on a two-screen letter by finger-sized moves
import { reader, check, note, done, sleep, at } from './kit.mjs';
const [, , engine = 'chromium', build = 'fix', q = '?p=letter:three-aspects:0', pace = '2600'] = process.argv;
const r = await reader({ engine, build }); await r.go('', 1500); await r.go(q, 1500);
const row = () => r.page.evaluate(() => { const c = [...document.querySelectorAll('.screen-scroll')].find((x) => !x.closest('[inert]') && x.getClientRects().length); return [...c.querySelectorAll('.mark-read-btn, .mark-read-undo')].map((e) => e.textContent.trim()).join('|'); });
const t0 = Date.now(); let when = null; for (let i = 0; i < 9 && !when; i++) { await r.scroll((await at(r)).top + 260); await sleep(+pace); if (/Undo/.test(await row())) when = Date.now() - t0; }
for (let i = 0; i < 40 && !when; i++) { await sleep(500); if (/Undo/.test(await row())) when = Date.now() - t0; }
check(!!when, build + ' ' + engine + ' ' + q + ' read once through marks itself', when + ' ms'); await done();
