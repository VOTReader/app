import { reader, check, note, done, sleep, fromHome } from './webb/kit.mjs';
import { execFileSync } from 'node:child_process';
const [, , engine = 'webkit', build = 'd', w = '360', h = '640', n = '4'] = process.argv;
const r = await reader({ engine, build, w: +w, h: +h }); await fromHome(r); await sleep(800);
for (let i = 0; i < +n; i++) { await r.press(/^Filters/, { after: 900 }); await r.press(/^Old to New$/, { within: '.sw-filter-sheet', after: 500, quiet: true }); await r.press(/^Close the filters/, { after: 1500, quiet: true }); await sleep(1500 + i * 600); const p = await r.shot('e20w-' + i);
  const out = execFileSync('python3', ['-I', '-c', `
from PIL import Image
im=Image.open(${JSON.stringify(p)}).convert('L').rotate(90,expand=True); W,H=im.size; px=im.load()
y0,y1=int(H*.4),int(H*.68); c=[x for x in range(W) if sum(px[x,y]>40 for y in range(y0,y1))>6]; print(W, min(c), max(c))`]).toString().trim(); note(build, engine, i, 'web drawn from', out); }
await done();
