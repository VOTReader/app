// A random reader over the five subsystems: taps, swipes, scrolls, Backs; watching for errors, the crash panel, an empty
// page, sideways overflow, a scroll lock left behind, a way out that is gone. Each run about a minute, repeatable by its seed.
import { reader, sleep, closeAll } from './lib.mjs';
const [engine = 'chromium', build = 'd', seed0 = '1', secs = '55', w0 = '390', theme = 'dark', scale0 = '1'] = process.argv.slice(2);
let seed = Number(seed0) * 7919 + 13;
const rnd = () => { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return seed / 0x7fffffff; };
const pick = (a) => a[Math.floor(rnd() * a.length)];
const w = Number(w0), h = w > 800 ? 800 : 780;
const r = await reader({ engine, build, w, h, theme, scale: Number(scale0), settings: { showReadingDot: true, showStudyNotes: rnd() < 0.7 } });
const DOORS = ['?p=study:matthew-5:b1', '?p=letter:the-wide-path:1', '?p=wtlb:regarding-what-is-an-abomination-to-the-lord:1', '?p=bible:john:3:16',
  '?p=bible:john:3:16&web=verse', '?p=bible:psalms:23:1&web=verses:3', '?p=study:matthew-24:b1', ''];
const NEVER = /export|import|erase|delete all|reset|download|share|send|open votreader|print|system|install|record|microphone|photo|camera|file|email|copy link|full screen|proceed to|website|listen|play|song|hear/i;
const seen = [], trail = [];
const bad = (what, more) => { seen.push({ what, more, trail: trail.slice(-9) }); console.log(`BAD  ${r.name} seed ${seed0}: ${what}  ${more ? JSON.stringify(more).slice(0, 300) : ''}\n       after: ${trail.slice(-9).join(' → ')}`); };
let errs = 0;
const known = new Set();
async function look(again) {
  const s = await r.page.evaluate(() => {
    const live = (e) => e.getClientRects().length > 0 && !e.closest('[inert]');
    const root = document.getElementById('root');
    const wide = document.scrollingElement.scrollWidth - innerWidth;
    const col = document.querySelector('.pager-page.is-active .screen-scroll') || [...document.querySelectorAll('.screen-scroll')].find(live);
    const over = col ? col.scrollWidth - col.clientWidth : 0;
    const sheet = [...document.querySelectorAll('[role=dialog],[aria-modal=true]')].some(live);
    return { crash: /Something went wrong/.test(document.body.innerText), text: (root.innerText || '').trim().length, wide, over, colH: col ? col.clientHeight : null, sheet, title: document.title, canvas: !!document.querySelector('.sw-root canvas, .sw-screen canvas, canvas'),
      locked: getComputedStyle(document.body).overflow === 'hidden' && !sheet && !document.querySelector('canvas') ? document.body.className : '', undef: (document.body.innerText.match(/\b(undefined|NaN|\[object Object\])\b/) || [])[0] || '' };
  }).catch((e) => ({ dead: String(e).slice(0, 160) }));
  const say = (k, m) => { const id = k + '|' + (s.title || ''); if (known.has(id)) return; known.add(id); bad(k, m); };
  if (s.dead) { say('the page is gone', s.dead); return s; }
  if (s.crash) say('Something went wrong', s.title);
  if (s.text < 15 && !s.canvas && !again) { await sleep(3000); return look(true); }   // the opening page, after Back out of the app
  if (s.text < 15 && !s.canvas) say('an empty page', s);
  if (s.wide > 1) say('the window scrolls sideways', s);
  if (s.over > 1) say('the column scrolls sideways', s);
  if (s.undef) say('a word of the machine on show', s.undef);
  for (; errs < r.errors.length; errs++) { const e = r.errors[errs]; if (!/404|access control|ResizeObserver loop|due to access|Failed to load resource|WebGL|GPU stall|fallback WebGL|net::ERR/.test(e)) say('error: ' + e.slice(0, 220)); }
  return s;
}
const until = Date.now() + Number(secs) * 1000;
await r.go(pick(DOORS), 1200); trail.push('open ' + (await r.where()).title);
let n = 0, still = 0;
while (Date.now() < until) {
  const dice = rnd();
  try {
    if (dice < 0.07) { const d = pick(DOORS); trail.push('link ' + (d || 'home')); await r.go(d, 900); }
    else if (dice < 0.2) { trail.push('scroll'); await r.scroll(Math.round(rnd() * 4000)); await sleep(150); }
    else if (dice < 0.27 && w < 1000) { const way = rnd() < 0.5; trail.push(way ? 'swipe on' : 'swipe back'); await r.drag(way ? w * 0.8 : w * 0.2, h * 0.55, way ? w * 0.15 : w * 0.85, h * 0.55, { ms: 120, steps: 8 }); await sleep(500); }
    else if (dice < 0.36) { trail.push('device Back'); await r.page.evaluate(() => history.back()); await sleep(450); }
    else if (dice < 0.40) { trail.push('Escape'); await r.page.keyboard.press('Escape'); await sleep(250); }
    else if (dice < 0.44) { trail.push('reload'); await r.page.reload(); await r.up(); await sleep(900); }
    else {
      const at = await r.page.evaluate(({ never, x }) => {
        const re = new RegExp(never, 'i');
        const all = [...document.querySelectorAll('button,a,[role=button],[role=menuitem],[role=tab],[role=switch],[role=radio],[data-ans],[data-hl-key],.fn-ref,sup')].filter((b) => {
          const q = b.getBoundingClientRect(); if (!q.width || !q.height || b.closest('[inert]') || q.bottom < 0 || q.top > innerHeight) return false;
          const n = (b.getAttribute('aria-label') || b.textContent || '').trim(); if (re.test(n.slice(0, 60))) return false;
          if (b.tagName === 'A' && /^https?:/.test(b.getAttribute('href') || '')) return false;
          const px = q.left + q.width / 2, py = q.top + Math.min(q.height / 2, 30), t = document.elementFromPoint(px, py); return t && (b === t || b.contains(t));
        });
        // controls before words: a sheet's own first
        const top = all.filter((b) => b.closest('[role=dialog],[aria-modal=true]')); const from = top.length ? top : all;
        const b = from[Math.floor(x * from.length)]; if (!b) return null;
        const q = b.getBoundingClientRect(); return { x: q.left + q.width / 2, y: q.top + Math.min(q.height / 2, 30), n: (b.getAttribute('aria-label') || b.textContent || b.className || '').toString().trim().replace(/\s+/g, ' ').slice(0, 44) };
      }, { never: NEVER.source, x: rnd() });
      if (!at) { still++; trail.push('nothing to tap'); await sleep(500); if (still > 6) { bad('nothing to tap any more', (await r.where()).title); await r.go('', 700); still = 0; } continue; }
      still = 0; trail.push(at.n);
      if (w < 1000) await r.page.touchscreen.tap(at.x, at.y); else await r.page.mouse.click(at.x, at.y);
      await sleep(350 + Math.round(rnd() * 300));
    }
  } catch (e) { trail.push('! ' + String(e.message || e).split('\n')[0].slice(0, 80)); }
  n++;
  if (!/127\.0\.0\.1/.test(r.page.url())) { trail.push('out of the app; opened again'); await r.go('', 700); }   // Back from its first page
  await look();
  if (r.ctx.pages().length > 1) { for (const p of r.ctx.pages().slice(1)) { trail.push('window opened ' + p.url().slice(0, 60)); await p.close().catch(() => {}); } }
}
console.log(`${seen.length ? '==' : 'ok'} ${r.name} seed ${seed0}: ${n} steps, ${seen.length} things seen`);
await closeAll(); process.exit(0);
