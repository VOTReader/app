import { open, sleep } from './kit.mjs';
const a = await open(process.argv[2], { state: { theme: 'dark' } });
await a.tab('Read'); await a.tap('^quick settings$'); await a.tap('^settings$'); await a.tap('^appearance');
const r = await a.ev(() => {
  const h = [...document.querySelectorAll('h1')].find((e) => /Appearance/.test(e.textContent)); const out = {};
  const all = (e) => { const c = getComputedStyle(e), o = {}; for (const k of c) o[k] = c.getPropertyValue(k); return o; };
  const box = (e) => { const r = e.getBoundingClientRect(); return [r.x, r.y, r.width, r.height].map((v) => +v.toFixed(4)); };
  let e = h, n = 0; while (e && n < 6) { out[`${n} ${e.tagName}.${e.className}`] = { box: box(e), css: all(e) }; e = e.parentElement; n++; }
  [...h.parentElement.children].forEach((c, i) => { out[`sib ${i} ${c.tagName}.${c.className && c.className.baseVal === undefined ? c.className : ''}`] = { box: box(c), css: all(c) }; });
  const s = h.parentElement.querySelector('svg'); if (s) out.svg = { box: box(s), css: all(s), html: s.outerHTML };
  out.focus = document.activeElement === h; return out;
});
(await import('node:fs')).writeFileSync(process.argv[3], JSON.stringify(r)); await a.close();
