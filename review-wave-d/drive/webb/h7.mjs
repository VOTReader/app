// is the squeezed web after "Close the filters" really what stands there? does a touch, a zoom, or time put it right?
import { reader, note, done, sleep, fromHome, card, webUp } from './kit.mjs';
const [, , engine = 'webkit', build = 'd', size = '390x664', what = 'filters'] = process.argv;
const [w, h] = size.split('x').map(Number); const r = await reader({ engine, build, w, h });
await fromHome(r, 2500);
// how much of the web's far half is painted, in a fresh picture (rotated: the far half is the lower one)
import { execFileSync } from 'node:child_process';
const look = async (n) => { const p = '/tmp/claude-0/s/119878012434/scratchpad/shots/webb-h7-' + build + '-' + engine + '-' + n + '.png'; await r.page.screenshot({ path: p }); const o = execFileSync('python3', ['-c', `
from PIL import Image
im=Image.open('${p}').convert('RGB'); W,H=im.size
s=W/${w}
def lit(a,b):
    c=im.crop((int(110*s),int(a*H),int(330*s),int(b*H))).resize((110,120)); px=list(c.getdata()); return round(sum(1 for q in px if sum(q)>90)/len(px),3)
print('near half',lit(0.05,0.45),'far half',lit(0.55,0.82))`]).toString().trim(); note(build, engine, n.padEnd(26), o); };
await look('0-before');
if (what === 'filters') { await r.press(/^Filters/, { within: '.sw-wbot', after: 1500 }); await look('1-sheet-up'); await r.press('Close the filters', { soft: true, wait: 800, after: 0 }); }
else { await r.press(/^List/, { within: '.sw-wbot', after: 1500 }); await look('1-list-up'); await r.press('Close the list', { soft: true, wait: 800, after: 0 }); }
for (const ms of [700, 1500, 3000, 6000]) { await sleep(ms); await look('2-closed-' + ms); }
await r.page.evaluate(() => new Promise((q) => requestAnimationFrame(() => requestAnimationFrame(q)))); await look('3-after-frames');
await r.press('Zoom in', { soft: true, wait: 800, after: 1500 }); await look('4-zoom-in'); await r.press('Zoom out', { soft: true, wait: 800, after: 2000 }); await look('5-zoom-out');
await done();
