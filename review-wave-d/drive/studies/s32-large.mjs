// each study's contents, its first and last page at 360 with text at 180 %, parchment: what is cut or wider than the screen
import { readFileSync } from 'node:fs';
import { reader, check, note, done, sleep } from './kit.mjs';
const [engine = 'chromium', build = 'd', which = '0,1,2', theme = 'parchment', sc = '1.8', w = '360'] = process.argv.slice(2);
const A = '/home/user/app/app/src/main/assets/src/data/';
const S = new Function(readFileSync(A + 'bible-studies.js', 'utf8') + ';return BIBLE_STUDIES')();
const r = await reader({ engine, build, w: Number(w), h: 780, theme, scale: Number(sc) });
const p = r.page;
// every element whose words are wider or taller than its box and hidden, or that sticks out of the screen
const bad = () => p.evaluate(() => {
  const pg = document.querySelector('.pager-page.is-active') || document.body; const out = [];
  for (const e of pg.querySelectorAll('*')) {
    if (!e.getClientRects().length || e.closest('[inert]') || e.closest('.sr-only, .ws1-sr-only, svg')) continue;
    const s = getComputedStyle(e), b = e.getBoundingClientRect();
    const own = [...e.childNodes].some((n) => n.nodeType === 3 && n.data.trim());
    if (own && b.width && (b.left < -1 || b.right > innerWidth + 1)) out.push('out of the screen: ' + e.className + ' "' + e.textContent.trim().slice(0, 40) + '" ' + Math.round(b.left) + '-' + Math.round(b.right));
    if ((s.overflowX === 'hidden' || s.overflowX === 'clip') && e.scrollWidth > e.clientWidth + 1 && e.textContent.trim() && !e.matches('.screen-scroll, .pager-track')) out.push('cut wide: ' + e.className + ' "' + e.textContent.trim().slice(0, 40) + '" ' + e.scrollWidth + '>' + e.clientWidth);
    if ((s.overflowY === 'hidden' || s.overflowY === 'clip') && e.scrollHeight > e.clientHeight + 3 && e.textContent.trim() && !e.matches('.screen-scroll')) out.push('cut tall: ' + e.className + ' "' + e.textContent.trim().slice(0, 40) + '" ' + e.scrollHeight + '>' + e.clientHeight);
  }
  return [...new Set(out)].slice(0, 6);
});
for (const i of which.split(',').map(Number)) {
  const s = S[i];
  for (const [k, c] of [[0, s.chapters[0]], [1, s.chapters[Math.floor(s.chapters.length / 2)]], [2, s.chapters[s.chapters.length - 1]]]) {
    if (k && s.chapters.length === 1) break;
    await r.go('?p=letter:' + c.id + ':0', 1300);
    note(c.id, await bad());
    await r.shot('studies-32-' + s.id + '-' + k + 'a');
    await p.evaluate(async () => { const c = (document.querySelector('.pager-page.is-active') || document).querySelector('.screen-scroll'); for (let i = 0; i < 6; i++) { c.scrollTop = 1e7; await new Promise((q) => setTimeout(q, 60)); } }); await sleep(300);
    await r.shot('studies-32-' + s.id + '-' + k + 'z');
  }
}
note('errors', r.errors.filter((e) => !/404/.test(e)));
await done();
