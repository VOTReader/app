// every source door of a topic: where does the letter open, against the words it is quoted for?
import { reader, check, note, done, sleep } from './lib.mjs';
const [engine, build, T, from = '0', to = '99'] = process.argv.slice(2);
const r = await reader({ engine, build, w: 390, h: 780, settings: {} });
await r.go('?p=wtlb:' + T + ':1', 2500);
const srcs = await r.page.evaluate((T) => {
  const ps = [...document.querySelectorAll('.ans-topic [data-hl-key^="wtlb:' + T + ':"]')];
  const at = [...document.querySelectorAll('.ans-topic .ans-reading [data-ans=src]')];
  return at.map((s, n) => {
    const own = s.closest('[data-hl-key]') || s.parentElement;
    const i = ps.findIndex((p) => p === own || p.contains(s) || s.contains(p));
    // back to the passage's first paragraph
    let k = i - 1; const words = [];
    while (k >= 0 && !ps[k].querySelector('[data-ans=src]') && !/^H\d/.test(ps[k].tagName) && !ps[k].matches('.ans-sh,.ans-h,[data-ans-sec]')) { words.unshift(ps[k].innerText.replace(/\s+/g, ' ').trim()); k--; }
    return { n, label: (s.getAttribute('aria-label') || s.textContent).slice(0, 70), words: words.filter(Boolean) };
  });
}, T);
note(r.name, T, srcs.length + ' sources');
let good = 0, off = [];
for (const s of srcs.slice(Number(from), Number(to))) {
  const el = r.page.locator('.ans-topic .ans-reading [data-ans=src]').nth(s.n);
  await el.evaluate((e) => e.scrollIntoView({ block: 'center' })); await sleep(80);
  const b = await el.boundingBox();
  await r.page.touchscreen.tap(b.x + Math.min(b.width / 2, 100), b.y + 10);
  await r.page.waitForFunction(() => !document.querySelector('.ans-topic') && document.querySelector('.letter-para'), null, { timeout: 8000 }).catch(() => {});
  await sleep(1500);
  const got = await r.page.evaluate((words) => {
    const norm = (t) => t.toLowerCase().replace(/[^a-z0-9 ]+/g, ' ').replace(/\s+/g, ' ').trim();
    const c = document.querySelector('.pager-page.is-active .screen-scroll') || [...document.querySelectorAll('.screen-scroll')].find((x) => !x.closest('[inert]') && x.getClientRects().length);
    const paras = [...c.querySelectorAll('.letter-para, [data-hl-key]')];
    const first = words.find((w) => norm(w).split(' ').length >= 6 && !/^\d+\/\d+\/\d+/.test(w)) || '';
    const head = norm(first).split(' ').slice(0, 7).join(' ');
    // a text map of the letter
    let flat = '', map = [];
    const tw = document.createTreeWalker(c, NodeFilter.SHOW_TEXT, { acceptNode: (n) => (n.parentElement.closest('.fn-ref,sup,button,.mini-title') ? 2 : 1) });
    for (let n; (n = tw.nextNode());) { for (let i = 0; i < n.data.length; i++) { const ch = n.data[i].toLowerCase(); if (/[a-z0-9]/.test(ch)) { flat += ch; map.push([n, i]); } else if (flat && flat[flat.length - 1] !== ' ') { flat += ' '; map.push([n, i]); } } if (flat && flat[flat.length - 1] !== ' ') { flat += ' '; map.push([n, n.data.length]); } }
    const i = flat.indexOf(head);
    const all = []; for (let j = flat.indexOf(head); j >= 0 && all.length < 5; j = flat.indexOf(head, j + 1)) all.push(j);
    const rect = (j) => { const q = document.createRange(); const [n, o] = map[j]; q.setStart(n, Math.min(o, n.data.length)); const [m, u] = map[Math.min(map.length - 1, j + head.length - 1)]; q.setEnd(m, Math.min(u + 1, m.data.length)); return q.getBoundingClientRect(); };
    const band = document.querySelector('.mini-title-band, .mini-title'); const cr = c.getBoundingClientRect();
    const bandB = band && band.getClientRects().length && !band.closest('.is-hidden') ? band.getBoundingClientRect().bottom : cr.top;
    return { title: document.title.slice(0, 50), head, found: all.length, ys: all.map((j) => Math.round(rect(j).top)), band: Math.round(bandB), bottom: Math.round(cr.bottom), top: Math.round(c.scrollTop), pulse: [...document.querySelectorAll('.pulse')].length };
  }, s.words);
  const ok = got.ys.some((y) => y >= got.band - 4 && y < got.bottom - 40);
  if (ok) good++; else off.push({ n: s.n, label: s.label, ...got });
  if (got.title.startsWith(await r.page.evaluate(() => ''))) { /* same page either way */ }
  await r.press(/^Back/); await r.page.waitForSelector('.ans-topic .ans-reading [data-ans=src]', { timeout: 8000 }); await sleep(500);
}
note(`good ${good}, off ${off.length}`);
for (const o of off) note(o);
note('errors', [...new Set(r.errors)]);
await done();
