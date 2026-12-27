// every study from its first page to its last by the "Next" card; what stands last and first
import { readFileSync } from 'node:fs';
import { reader, check, note, done, sleep } from './kit.mjs';
const [engine = 'chromium', build = 'd', which = '0,1,2'] = process.argv.slice(2);
const A = '/home/user/app/app/src/main/assets/src/data/';
const S = new Function(readFileSync(A + 'bible-studies.js', 'utf8') + ';return BIBLE_STUDIES')();
const r = await reader({ engine, build, w: 360, h: 780 });
const p = r.page;
const end = () => p.evaluate(async () => {
  const pg = document.querySelector('.pager-page.is-active'), c = pg.querySelector('.screen-scroll');
  for (let i = 0; i < 6; i++) { c.scrollTop = 1e7; await new Promise((q) => setTimeout(q, 60)); }
  const cr = c.getBoundingClientRect(); const blocks = [...pg.querySelectorAll('[data-hl-key]')].filter((e) => e.getClientRects().length); const last = blocks[blocks.length - 1];
  const nav = [...pg.querySelectorAll('button, a')].filter((b) => /^(Next|Previous)/.test((b.getAttribute('aria-label') || b.textContent || '').trim()) && b.getClientRects().length);
  const lb = last && last.getBoundingClientRect();
  return { last: last && last.textContent.trim().slice(-46), nav: nav.map((b) => (b.innerText || b.getAttribute('aria-label')).replace(/\s+/g, ' ').trim().slice(0, 90)), gap: lb && nav[0] ? Math.round(nav[0].getBoundingClientRect().top - lb.bottom) : null, foot: nav.length ? Math.round(cr.bottom - nav[nav.length - 1].getBoundingClientRect().bottom) : null, wide: pg.scrollWidth > innerWidth + 1 };
});
const head = () => p.evaluate(() => { const pg = document.querySelector('.pager-page.is-active'), c = pg.querySelector('.screen-scroll'); const t = pg.querySelector('h1'); const f = [...pg.querySelectorAll('[data-hl-key]')].find((e) => e.getClientRects().length); return { doc: document.title.replace(' — VOTReader', ''), h1: t && t.textContent.trim().slice(0, 60), top: Math.round(c.scrollTop), h1y: t && Math.round(t.getBoundingClientRect().top), first: f && f.textContent.trim().slice(0, 40) }; });
for (const i of which.split(',').map(Number)) {
  const s = S[i];
  await r.go('?p=letter:' + s.chapters[0].id + ':0', 1300);
  for (let k = 0; k < s.chapters.length; k++) {
    const h = await head(); const e = await end();
    const c = s.chapters[k], n = s.chapters[k + 1], pr = s.chapters[k - 1];
    const norm = (t) => (t || '').replace(/[’‘]/g, "'").replace(/[“”]/g, '"').toLowerCase();
    const tail = (t) => norm(t).replace(/^section [a-z]+: /, '').slice(0, 24);
    const okT = norm(h.doc).includes(tail(c.title)), next = e.nav.find((x) => /^Next/.test(x)), prev = e.nav.find((x) => /^Previous/.test(x));
    const okN = n ? !!next && norm(next).includes(tail(n.title).slice(0, 16)) : !next, okP = pr ? !!prev && norm(prev).includes(tail(pr.title).slice(0, 16)) : !prev;
    if (!okT || !okN || !okP || h.top !== 0 || e.wide || (e.gap !== null && e.gap < 0) || k === 0 || k === s.chapters.length - 1) console.log((okT && okN && okP && h.top === 0 && !e.wide ? '     ' : 'LOOK ') + c.id, JSON.stringify(h), JSON.stringify(e));
    if (k === 0 || k === s.chapters.length - 1) await r.shot('studies-31-' + s.id + '-' + (k ? 'last' : 'first'));
    if (n) { if (!await r.press(/^Next/, { within: '.pager-page.is-active', soft: true, after: 700 })) { console.log('no Next'); break; } }
  }
  note(s.id, 'walked', s.chapters.length);
}
note('errors', r.errors.filter((e) => !/404/.test(e)));
await done();
