// Where does a letter open after its Undo, step by step (from Home's Continue)
import { reader, note, done, sleep } from '../lib.mjs';
const [engine, build, undo = 'undo'] = process.argv.slice(2);
const r = await reader({ engine, build, w: 390, h: 780, settings: { showReadingDot: true } });
const settle = () => r.page.waitForFunction(() => !document.getElementById('opening'), null, { timeout: 30000 }).catch(() => {});
const cont = () => r.page.evaluate(() => { const b = [...document.querySelectorAll('button')].find((x) => /^Continue reading/.test(x.textContent.trim()) && x.getClientRects().length && !x.closest('.top-nav')); return b && b.textContent.trim().replace(/^Continue reading/, ''); });
const bottom = () => r.page.evaluate(() => { const c = document.querySelector('.pager-page.is-active .screen-scroll') || document.querySelector('.screen-scroll'); c.scrollTop = c.scrollHeight; });
const kept = () => r.page.evaluate(() => { const o = {}; for (let i = 0; i < localStorage.length; i++) { const k = localStorage.key(i); if (/scroll|pos/i.test(k)) o[k] = localStorage.getItem(k).slice(0, 500); } return o; });
const home = async () => { for (let i = 0; i < 4 && !(await cont()); i++) await r.press(/^(Home|Read|Back to Read|Back)$/, { soft: true, wait: 900, after: 800 }); return cont(); };
await r.go('?p=letter:the-wide-path:1', 1500); await settle(); await bottom(); await sleep(900);
note('mark', await r.press(/^Mark as read/, { after: 900 }), await r.top());
await home(); await r.press(/^Prophetic Letters/, { after: 700 }); await r.press(/^Volume Two/, { after: 700 }); await r.press(/The Wide Path/, { after: 1300 });
note('opened again', await r.top()); await bottom(); await sleep(1200); note('at the foot', await r.top());
if (undo === 'undo') note('Undo', await r.press(/^Undo/, { soft: true, wait: 2500, after: 900 }), await r.top());
note('kept', await kept());
note('Continue', await home()); note('kept', await kept());
if (undo === 'undo') await r.press(/^Continue reading/, { after: 200 }); else { await r.press(/^Prophetic Letters/, { after: 700 }); await r.press(/^Volume Two/, { after: 700 }); await r.press(/The Wide Path/, { after: 200 }); }
for (const ms of [0, 300, 600, 1200]) { await sleep(ms); note('at', await r.top()); }
await done();
