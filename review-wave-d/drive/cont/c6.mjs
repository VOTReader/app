// The bar with the Continue button on every contents page of Read, narrow and wide: does anything get cut or pushed out; the name after a cold start.
import { reader, check, note, done, sleep } from '../lib.mjs';
const [engine, build, W = '390', H = '780', scale = '1', theme = 'dark'] = process.argv.slice(2);
const r = await reader({ engine, build, w: +W, h: +H, scale: +scale, theme, settings: { showReadingDot: true } });
await r.go('?p=letter:the-wide-path:1', 1500);
await r.scroll(700); await sleep(700);
const bar = () => r.page.evaluate(() => { const n = [...document.querySelectorAll('.top-nav')].find((x) => x.getClientRects().length && !x.closest('[inert]')); if (!n) return null; const w = n.getBoundingClientRect(); const kids = [...n.querySelectorAll('button,a,.top-nav-title,h1,h2,.utility-title')].filter((o) => o.getClientRects().length); const boxes = kids.map((o) => { const c = o.getBoundingClientRect(); return { t: (o.getAttribute('aria-label') || o.textContent.trim()).slice(0, 34), l: Math.round(c.left), r: Math.round(c.right), h: Math.round(c.height), cut: o.scrollWidth > o.clientWidth + 1 && getComputedStyle(o).overflow !== 'visible' }; }); const over = []; const btns = boxes.filter((b) => b.h >= 30); for (let i = 0; i < btns.length; i++) for (let j = i + 1; j < btns.length; j++) if (btns[i].l < btns[j].r - 1 && btns[j].l < btns[i].r - 1) over.push([btns[i].t, btns[j].t]); return { w: Math.round(w.width), h: Math.round(w.height), sw: n.scrollWidth, out: boxes.filter((b) => b.r > w.right + 1 || b.l < w.left - 1).map((b) => b.t), over, title: boxes.find((b) => !/^(Back|Search|Continue|Open tabs|Settings|Quick|More)/.test(b.t)), has: boxes.some((b) => /^Continue reading/.test(b.t)), name: (boxes.find((b) => /^Continue reading/.test(b.t)) || {}).t }; });
const PAGES = [['volumes', [/^Prophetic Letters/]], ['vol7', [/^Prophetic Letters/, /Volume Seven/]], ['timothy', [/^Prophetic Letters/, /Timothy/]], ['flock', [/^Prophetic Letters/, /Flock/]], ['holydays', [/^Prophetic Letters/, /Holy Days/]], ['bible', [/^Holy Scripture/]], ['genesis', [/^Holy Scripture/, /^Genesis/]], ['studies', [/^Study Editions/]], ['matthewsb', [/^Study Editions/, /Matthew/]], ['answers', [/^Topics & Doctrines/]]];
for (const [n, steps] of PAGES) {
  await r.press('Home', { soft: true, wait: 700, after: 350 }) || await r.press(/^Read$/, { after: 350 });
  let ok = true;
  for (const s of steps) { if (!(await r.press(s, { soft: true, wait: 2500, after: 450 }))) { note(n, 'no door', String(s)); ok = false; break; } }
  if (!ok) continue;
  const b = await bar();
  check(b && b.has && !b.out.length && !b.over.length && b.sw <= b.w + 1, n + ' ' + (await r.where()).title, b && { bar: [b.w, b.h, b.sw], title: b.title, out: b.out, over: b.over, name: b.name });
  if (['vol7', 'holydays', 'answers', 'matthewsb'].includes(n)) await r.shot('cont-bar-' + n);
}
await r.page.reload(); await r.up(); await sleep(400); const n1 = (await bar()).name; await sleep(3500); note('name after a cold start', n1, '→', (await bar()).name);
note('errors', [...new Set(r.errors)].filter((e) => !/404/.test(e)));
await done();
