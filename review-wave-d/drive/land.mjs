// where does a link to a study's block stand? the block's own top against the page, and is it on the glass
import { reader, check, note, done, sleep } from './lib.mjs';
const [engine, build, scale = '1.8', w = '360', ...ks] = process.argv.slice(2);
const r = await reader({ engine, build, w: +w, h: 780, scale: +scale, settings: { showStudyNotes: true } });
for (const k of ks.length ? ks : ['study:matthew-5:b3', 'study:matthew-5:b12', 'study:matthew-5:b1']) {
  await r.go('?p=' + k, 200);
  await r.page.waitForFunction(() => !document.getElementById('opening'), null, { timeout: 30000 }).catch(() => {});
  await sleep(1800);
  const s = await r.page.evaluate((k) => { const c = document.querySelector('.pager-page.is-active .screen-scroll') || [...document.querySelectorAll('.screen-scroll')].find((x) => !x.closest('[inert]') && x.getClientRects().length); const e = [...c.querySelectorAll('[data-hl-key]')].find((x) => x.getAttribute('data-hl-key') === k); const b = e && e.getBoundingClientRect(), q = c.getBoundingClientRect(); const keys = [...c.querySelectorAll('[data-hl-key]')].slice(0, 6).map((x) => x.getAttribute('data-hl-key')); return { top: Math.round(c.scrollTop), page: c.clientHeight, block: b && [Math.round(b.top - q.top), Math.round(b.bottom - q.top)], words: e && e.textContent.trim().slice(0, 60), keys, title: document.title }; }, k);
  note(k, s);
  if (s.block) check(s.block[0] < s.page - 40 && s.block[1] > 40, `${r.name}: ${k} is on the glass`);
}
await r.shot('land'); await done();
