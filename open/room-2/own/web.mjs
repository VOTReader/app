import { open, sleep } from './kit.mjs';
import { createHash } from 'node:crypto';
import { writeFileSync } from 'node:fs';
const [, , ROOT, tag, w = '1280', h = '800', places = 'John 3|Romans 8|Genesis 1|Psalms 23|Isaiah 53|Matthew 24'] = process.argv;
const a = await open(ROOT, { width: +w, height: +h, touch: +w < 900, args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'], state: { theme: 'dark' } });
for (const p of places.split('|')) {
  const got = [];
  for (let n = 0; n < 2; n++) {
    await a.ev(() => window.__openScriptureWeb({ book: 'genesis' })); await sleep(2600);
    await a.ev(() => { const e = [...document.querySelectorAll('.sw-guide-close')].find((b) => /^got it$/i.test(b.textContent.trim())); if (e) e.click(); }); await sleep(500);
    await a.ev(() => { const e = document.querySelector('.sw-goto-btn'); if (e) e.click(); }); await sleep(600);
    await a.ev(() => { const i = [...document.querySelectorAll('input')].find((x) => x.getBoundingClientRect().width > 0); if (i) { i.focus(); i.select && i.select(); } });
    await a.page.keyboard.type(p, { delay: 15 }); await a.page.keyboard.press('Enter'); await sleep(2500); await a.page.keyboard.press('Escape'); await sleep(1500);
    const r = await a.ev(() => { const e = document.querySelector('.sw-root'); return e ? `labels ${e.getAttribute('data-thread-labels')} rails ${(e.getAttribute('data-rails') || '').replace(/"ppv":[\d.]+/g, '').slice(0, 150)}` : 'no web'; });
    const s = await a.page.screenshot(); const k = createHash('sha1').update(s).digest('hex').slice(0, 6); writeFileSync(`${process.env.OUT}/${tag}-${p.replace(' ', '')}-${n}.png`, s);
    got.push(`${r} pic ${k}`);
    for (let i = 0; i < 4 && await a.ev(() => !!document.querySelector('.sw-root')); i++) { await a.ev(() => (window.__screenBack ? window.__screenBack() : history.back())); await sleep(700); }
  }
  console.log(p, '|', got.join(' || '));
}
console.log('errors', a.errors.length, a.errors.slice(0, 2)); await a.close();
