// a link into a page read elsewhere: does it stay at its words? then the way back, and the page again without the link
import { reader, check, note, done, sleep } from '../lib.mjs';
const [engine = 'webkit', build = 'd', which = 'letter,wtlb,psalm', times = '4', how = 'same'] = process.argv.slice(2);
const CASES = {
  letter: { open: '?p=letter:it-is-time:0', link: '?p=letter:it-is-time:4', el: '[data-hl-key="letter:it-is-time:4"]' },
  letterEnd: { open: '?p=letter:it-is-time:0', link: '?p=letter:it-is-time:7', el: '[data-hl-key="letter:it-is-time:7"]' },
  wtlb: { open: '?p=wtlb:come-love-awaits-you:0', link: '?p=wtlb:come-love-awaits-you:4', el: '[data-hl-key="wtlb:come-love-awaits-you:4"]' },
  psalm: { open: '?p=bible:psalms:119:1', link: '?p=bible:psalms:119:105', el: '#v-105' },
  study: { open: '?p=study:matthew-5:1', link: '?p=study:matthew-5:30', el: '[data-hl-key="study:matthew-5:30"]' },
  answers: { open: '?p=wtlb:god-speaks-about-the-sabbath:0', link: '?p=wtlb:god-speaks-about-the-sabbath:59', el: '[data-hl-key="wtlb:god-speaks-about-the-sabbath:59"]' },
  chapter: { open: '?p=letter:purity-ch2:0', link: '?p=letter:purity-ch2:9', el: '[data-hl-key="letter:purity-ch2:9"]' },
};
const LATE = `(() => { const raf = window.requestAnimationFrame.bind(window), caf = window.cancelAnimationFrame.bind(window); const ids = new Map(); let n = 1e6; const t0 = performance.now(); if (!/[?&]p=/.test(location.search) || !sessionStorage.getItem('late')) { sessionStorage.setItem('late', '1'); return; } window.requestAnimationFrame = (cb) => { if (performance.now() - t0 > 4000) return raf(cb); const id = ++n; const wait = +(sessionStorage.getItem('lateMs') || 150) * Math.random() * 2; ids.set(id, setTimeout(() => { ids.set(id, 0); raf(cb); }, wait)); return id; }; window.cancelAnimationFrame = (id) => { if (ids.has(id)) { clearTimeout(ids.get(id)); return; } caf(id); }; })()`;
const measure = (page, css) => page.evaluate((css) => { const c = document.querySelector('.pager-page.is-active .screen-scroll'); const e = c && c.querySelector(css); if (!e) return { none: document.title }; const b = e.getBoundingClientRect(); return { top: Math.round(b.top), bottom: Math.round(b.bottom), at: Math.round(c.scrollTop), h: c.scrollHeight, title: document.title }; }, css);
const inView = (m, H) => m.top != null && m.top < H - 60 && m.bottom > 100;
for (const w of which.split(',')) {
  const c = CASES[w];
  for (const where of ['above', 'below']) {
    let bad = 0; const got = [];
    for (let i = 0; i < +times; i++) {
      const r = await reader({ engine, build, w: 360, h: 780, init: LATE });
      await r.go(c.open, 1500);
      const h = await r.page.evaluate(() => { const x = document.querySelector('.pager-page.is-active .screen-scroll'); return x ? [x.scrollHeight, x.clientHeight] : null; });
      const tgt = await measure(r.page, c.el);
      const T = tgt.at + tgt.top;   // the words' place in the page
      const y = where === 'above' ? Math.max(60, Math.min(T - 1500, 400)) : Math.min(h[0] - h[1] - 40, T + 1600);
      if (Math.abs(y - T) < 780) { got.push('page too short (' + y + ' vs ' + T + ')'); await r.close(); break; }
      await r.scroll(y); await sleep(1300);
      let page = r.page;
      if (how === 'tab') { page = await r.ctx.newPage(); }
      await page.goto('/index.html' + c.link, { waitUntil: 'load' });
      await page.waitForFunction(() => !(window.__votOpening && window.__votOpening.el) && document.querySelector('.pager-page.is-active .screen-scroll'), null, { timeout: 30000 });
      const seen = [];
      for (let k = 0; k < 6; k++) { await sleep(500); seen.push(await measure(page, c.el)); }
      const m = seen[seen.length - 1];
      const ok = inView(m, 780); if (!ok) bad++;
      got.push(`${ok ? '' : 'BAD '}read at ${Math.round(y)}, words top ${m.top} (page ${m.at})` + (seen.some((s) => !inView(s, 780)) && ok ? ' moved in between ' + seen.map((s) => s.top) : ''));
      if (!ok) await page.screenshot({ path: '/tmp/claude-0/s/119878012434/scratchpad/shots/letters-link-bad-' + w + '-' + where + '-' + build + '-' + engine + '.png' });
      await r.close();
    }
    check(bad === 0, `${build} ${engine} ${w} read ${where}: ${bad} of ${got.length} wrong`, got);
  }
}
await done();
