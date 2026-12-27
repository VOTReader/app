// where does a long figure break
import { reader, note, done, sleep } from './studies/kit.mjs';
const [engine = 'chromium', build = 'fix', w = '390', sc = '1.8'] = process.argv.slice(2);
const r = await reader({ engine, build, w: +w, h: 780, scale: +sc }); await r.go('?p=letter:odds-chart-ch1:0', 900);
await r.page.waitForSelector('.pager-page.is-active .is-figure-row', { state: 'attached', timeout: 20000 }); await sleep(300);
const got = await r.page.evaluate(() => { const out = []; for (const f of document.querySelectorAll('.pager-page.is-active .letter-para.is-figure-row .bold-italic')) { const w = document.createTreeWalker(f, 4); let s = '', last = null; for (let n; (n = w.nextNode());) for (let i = 0; i < n.data.length; i++) { const g = document.createRange(); g.setStart(n, i); g.setEnd(n, i + 1); const b = g.getClientRects()[0]; if (!b) continue; if (last !== null && b.top - last > 8) s += ' // '; last = b.top; s += n.data[i]; } if (s.includes('//')) out.push(s); } return out; });
note(build, engine, w, sc, JSON.stringify(got));
await r.page.evaluate(() => { const l = [...document.querySelectorAll('.pager-page.is-active .is-figure-row')]; l[l.length - 1].scrollIntoView({ block: 'center' }); }); await sleep(400); note(await r.shot('c5-' + build + '-' + w + '-' + sc));
await done();
