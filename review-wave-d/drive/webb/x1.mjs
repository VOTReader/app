// a phone that refuses WebGL: the web as a list; a prophecy's row, its door to the reader; a shared address
import { reader, check, note, done, sleep, lit } from './kit.mjs';
const [, , engine = 'chromium', build = 'd', q = '?p=bible:isaiah:7:14&web=verse'] = process.argv;
const REFUSE = () => { window.__shared = []; try { navigator.share = async (d) => { window.__shared.push(d); }; } catch (_e) {} const g = HTMLCanvasElement.prototype.getContext; HTMLCanvasElement.prototype.getContext = function (t, ...a) { return /webgl/i.test(t) ? null : g.call(this, t, ...a); }; };
const r = await reader({ engine, build, init: REFUSE });
if (q.includes('web=')) { await r.page.goto('/index.html' + q, { waitUntil: 'load' }); await r.up(); await sleep(3500); }
else { await r.go(q, 6000); await r.page.evaluate(() => window.__openScriptureWeb({ verse: { bookId: 'isaiah', chapter: 7, verse: 14 } })); await sleep(2500); }
note(await r.where()); note((await r.names()).slice(0, 30)); await r.shot('webb-x1-list');
const txt = await r.page.evaluate(() => (document.querySelector('.sw-fallback, .sw-list, main, #root') || { innerText: '' }).innerText.replace(/\s+/g, ' ').slice(0, 500)); note(txt);
const row = await r.press(/^Matthew 1:22/, { soft: true, after: 900, wait: 2500 }); note('row', row); note((await r.names()).slice(-12)); await r.shot('webb-x1-row');
const go = await r.press(/^(Open|Read)/, { soft: true, after: 1800, wait: 800 }); note('open', go, await lit(r)); await r.shot('webb-x1-reader');
note('errors', r.errors.slice(0, 4));
await done();
