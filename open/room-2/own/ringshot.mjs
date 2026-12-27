import { open, sleep } from './kit.mjs';
import { createHash } from 'node:crypto';
import { writeFileSync } from 'node:fs';
const a = await open(process.argv[2], { state: { theme: 'dark' } }); const seen = [];
for (let n = 0; n < 6; n++) {
  await a.tab('Read'); await a.tap('^quick settings$'); await a.tap('^settings$'); await a.tap('^appearance', '', 900 + n * 60);
  const s = await a.page.screenshot({ clip: { x: 40, y: 8, width: 30, height: 40 } }); const h = createHash('sha1').update(s).digest('hex').slice(0, 8); seen.push(h); writeFileSync(`${process.argv[3]}-${h}.png`, s);
  await a.tap('^back to settings');
}
console.log(seen.join(' ')); await a.close();
