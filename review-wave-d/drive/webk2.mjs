// what WebGL really drew: keep the drawing buffer, read its pixels, and ask each program whether it linked
import { reader, note, done, sleep } from './lib.mjs';
const [engine, build] = process.argv.slice(2);
const init = () => {
  const real = HTMLCanvasElement.prototype.getContext; window.__gl = []; window.__progs = [];
  HTMLCanvasElement.prototype.getContext = function (kind, o) {
    const c = real.call(this, kind, /webgl/.test(kind) ? { ...(o || {}), preserveDrawingBuffer: true } : o);
    if (c && /webgl/.test(kind) && !window.__gl.includes(c)) { window.__gl.push(c); const link = c.linkProgram.bind(c); c.linkProgram = (p) => { link(p); window.__progs.push([c, p]); }; }
    return c;
  };
};
const r = await reader({ engine, build, w: 390, h: 780, init });
await r.go('?p=bible:psalms:23:1&web=verse', 500);
await r.page.waitForFunction(() => document.querySelector('canvas'), null, { timeout: 40000 }); await sleep(7000);
const s = await r.page.evaluate(() => window.__gl.map((g) => { const w = g.drawingBufferWidth, h = g.drawingBufferHeight, b = new Uint8Array(w * h * 4); g.bindFramebuffer(g.FRAMEBUFFER, null); g.readPixels(0, 0, w, h, g.RGBA, g.UNSIGNED_BYTE, b);
  let lit = 0, sum = 0, gold = 0; for (let i = 0; i < b.length; i += 4) { const m = b[i] + b[i + 1] + b[i + 2]; if (m > 30) lit++; sum += m; if (b[i] > 150 && b[i + 1] > 110 && b[i + 2] < 140) gold++; }
  return { w, h, lit: +(lit / (w * h)).toFixed(3), mean: +(sum / (w * h * 3)).toFixed(2), gold, err: g.getError() }; }));
const p = await r.page.evaluate(() => window.__progs.map(([g, q]) => [g.getProgramParameter(q, g.LINK_STATUS), (g.getProgramInfoLog(q) || '').slice(0, 80)]));
note(r.name, s, 'programs linked', p.filter((x) => x[0]).length + ' of ' + p.length, p.filter((x) => !x[0] || x[1]).slice(0, 3));
await done();
