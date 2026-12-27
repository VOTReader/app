// where the canvas writes the books' names, frame by frame
import { reader, note, done, sleep, fromHome } from './kit.mjs';
const [, , engine = 'chromium', build = 'd', w = '390', h = '664'] = process.argv;
const r = await reader({ engine, build, w: +w, h: +h, init: () => {
  const f = CanvasRenderingContext2D.prototype.fillText; window.__ft = [];
  CanvasRenderingContext2D.prototype.fillText = function (t, x, y, ...a) { if (/^(ISA|PS|JOB|MATT)$/i.test(t) && window.__rec) { const m = this.getTransform(); window.__ft.push([t, Math.round(x * m.a + m.e), Math.round(y * m.d + m.f), Math.round(performance.now())]); } return f.call(this, t, x, y, ...a); };
} });
await fromHome(r);
const rec = async (what, act) => { await r.page.evaluate(() => { window.__ft = []; window.__rec = true; }); await act(); const o = await r.page.evaluate(() => { window.__rec = false; const root = document.querySelector('.sw-root'); return { ft: window.__ft, dpr: devicePixelRatio, cw: [...root.querySelectorAll('canvas')].map((c) => [c.width, c.height]) }; }); const isa = o.ft.filter((x) => /isa/i.test(x[0])); note(what, 'frames', isa.length, 'first', isa[0], 'last', isa[isa.length - 1], 'dpr', o.dpr, o.cw); };
await rec('no filter, resize', async () => { await r.page.evaluate(() => window.dispatchEvent(new Event('resize'))); await sleep(900); });
await rec('zoom in and out', async () => { await r.press('Zoom in', { within: '.sw-root', after: 1200 }); await r.press('Zoom out', { within: '.sw-root', after: 1800 }); });
await r.press(/^Filters/, { within: '.sw-root', after: 600 }); await r.press(/^Old to New$/, { within: '.sw-filter-sheet', after: 500 });
await rec('sheet closing', async () => { await r.press('Close the filters', { after: 3500 }); });
await rec('zoom in and out', async () => { await r.press('Zoom in', { within: '.sw-root', after: 1200 }); await r.press('Zoom out', { within: '.sw-root', after: 1800 }); });
await done();
