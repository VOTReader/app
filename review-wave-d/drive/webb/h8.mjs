// what the web's drawing holds after the Filters sheet closes, against what the picture shows (Safari's engine)
import { reader, note, done, sleep, fromHome } from './kit.mjs';
import { execFileSync } from 'node:child_process';
const [, , engine = 'webkit', build = 'd', size = '390x664'] = process.argv;
const init = () => { try { navigator.share = async () => {}; } catch (_e) { /* */ }
  const real = HTMLCanvasElement.prototype.getContext; window.__gl = [];
  HTMLCanvasElement.prototype.getContext = function (kind, o) { const c = real.call(this, kind, /webgl/.test(kind) ? { ...(o || {}), preserveDrawingBuffer: true } : o); if (c && /webgl/.test(kind) && !window.__gl.includes(c)) window.__gl.push(c); return c; }; };
const [w, h] = size.split('x').map(Number); const r = await reader({ engine, build, w, h, init });
await fromHome(r, 2500);
const held = () => r.page.evaluate(() => window.__gl.filter((g) => g.canvas.isConnected).map((g) => { const W = g.drawingBufferWidth, H = g.drawingBufferHeight, b = new Uint8Array(W * H * 4); g.bindFramebuffer(g.FRAMEBUFFER, null); g.readPixels(0, 0, W, H, g.RGBA, g.UNSIGNED_BYTE, b); const part = (x0, x1) => { let n = 0, k = 0; for (let y = Math.round(H * 0.3); y < H * 0.85; y++) for (let x = Math.round(x0 * W); x < x1 * W; x++) { const i = (y * W + x) * 4; k++; if (b[i] + b[i + 1] + b[i + 2] > 90) n++; } return +(n / k).toFixed(3); }; return W + 'x' + H + ' near ' + part(0.05, 0.45) + ' far ' + part(0.55, 0.82); }));
const shown = async (n) => { const p = '/tmp/claude-0/s/119878012434/scratchpad/shots/webb-h8-' + n + '.png'; await r.page.screenshot({ path: p }); return execFileSync('python3', ['-W', 'ignore', '-c', `
from PIL import Image
im=Image.open('${p}').convert('RGB'); W,H=im.size
s=W/${w}
def lit(a,b):
    c=im.crop((int(110*s),int(a*H),int(330*s),int(b*H))).resize((110,120)); px=list(c.getdata()); return round(sum(1 for q in px if sum(q)>90)/len(px),3)
print('near',lit(0.05,0.45),'far',lit(0.55,0.82))`]).toString().trim(); };
note('before', 'drawn:', await held(), '| shown:', await shown('0'));
await r.press(/^Filters/, { within: '.sw-wbot', after: 1500 }); note('sheet up', 'drawn:', await held(), '| shown:', await shown('1'));
await r.press('Close the filters', { soft: true, wait: 800, after: 3000 }); note('closed, 3 s', 'drawn:', await held(), '| shown:', await shown('2'));
await sleep(3000); note('closed, 6 s', 'drawn:', await held(), '| shown:', await shown('3'));
await done();
