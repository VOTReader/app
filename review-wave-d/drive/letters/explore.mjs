import { reader, check, note, done, sleep } from '../lib.mjs';
const r = await reader({ engine: 'chromium', w: 390, h: 780 });
await r.go('?p=letter:the-wide-path:1', 2500);
const out = await r.page.evaluate(() => {
  const res = { keys: {}, cols: [], letters: [] };
  const cols = [...COL_BY_KEY.values()];
  for (const c of cols) {
    const arr = colLetterArr(c) || [];
    res.cols.push([c.volKey, c.readKey, c.kind, c.letterScreen, arr.length]);
    if (c.volKey === 'answers') continue;
    for (const l of arr) {
      for (const k of Object.keys(l)) res.keys[k] = (res.keys[k] || 0) + 1;
      const blocks = l.blocks || [];
      const text = JSON.stringify(blocks);
      const fn = l.footnotes ? Object.keys(l.footnotes).length : 0;
      const lastBlocks = blocks.slice(-3).map((b) => b.type + (JSON.stringify(b).includes('"t":"fn"') || JSON.stringify(b).includes('fn') ? '*' : ''));
      res.letters.push({ v: c.volKey, id: l.id, n: blocks.length, words: text.length / 6 | 0, fn, poetry: blocks.filter((b) => b.type === 'poetry').length, last: lastBlocks.join(','), types: [...new Set(blocks.map((b) => b.type))].join(','), nk: Object.keys(l).filter((k) => !['id','num','title','date','from','spoken','forLine','blocks','footnotes','nkjv','related','audio','videos','addendum','addendumUrl'].includes(k)).join(',') });
    }
  }
  return res;
});
note('keys', out.keys);
for (const c of out.cols) note(c);
import { writeFileSync } from 'node:fs';
writeFileSync('letters.json', JSON.stringify(out, null, 0));
const L = out.letters;
note('most footnotes'); for (const l of L.slice().sort((a, b) => b.fn - a.fn).slice(0, 15)) note(l);
note('most poetry'); for (const l of L.slice().sort((a, b) => b.poetry - a.poetry).slice(0, 10)) note(l);
note('fn in last block'); for (const l of L.filter((l) => /\*$/.test(l.last)).slice(0, 20)) note(l);
note('errors', r.errors);
await done();
