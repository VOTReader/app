// a footnote opened at the foot of the screen: the card whole and in reach, its number clear of it, its text scrolls
import { reader, check, note, done, sleep, st, drag } from './kit.mjs';
const [engine = 'chromium', build = 'd', set = 'a'] = process.argv.slice(2);
const SETS = {
  a: [
    ['?p=letter:chosen-by-god:0', -1, 360, 740, 1, 'dark'], ['?p=letter:chosen-by-god:0', -1, 360, 740, 1.8, 'dark'], ['?p=letter:chosen-by-god:0', -1, 780, 360, 1, 'light'],
    ['?p=letter:fear-god-and-put-all-your-trust-in-the-holy-one:0', 0, 360, 740, 1, 'light'], ['?p=letter:fear-god-and-put-all-your-trust-in-the-holy-one:0', 0, 360, 740, 1.8, 'dark'], ['?p=letter:fear-god-and-put-all-your-trust-in-the-holy-one:0', 0, 780, 360, 1, 'dark'],
  ],
  b: [
    ['?p=wtlb:who-do-you-serve:0', -1, 360, 740, 1, 'dark'], ['?p=wtlb:who-do-you-serve:0', -1, 360, 740, 1.8, 'dark'], ['?p=wtlb:building-the-gallows:0', -1, 780, 360, 1, 'dark'], ['?p=wtlb:building-the-gallows:0', -1, 390, 844, 1, 'light'],
    ['?p=letter:purity-ch1:0', -1, 360, 740, 1, 'dark'], ['?p=letter:purity-ch1:0', -1, 780, 360, 1, 'dark'],
  ],
};
const OPEN = '.fn-ref, .inline-scrip-ref, .wtlb-cite, .scripture-ref, .inline-note-scripture';
const still = async (r) => { const t0 = Date.now(); await r.page.waitForFunction(() => { const k = document.querySelector('.note-card.open'); return k && k.getBoundingClientRect().bottom <= innerHeight + 1; }, null, { timeout: 15000 }).catch(() => {}); let was = null, same = 0; while (Date.now() - t0 < 20000) { await sleep(200); const now = await r.page.evaluate(() => { const c = document.querySelector('.pager-page.is-active .screen-scroll'); return Math.round(c.scrollTop); }); if (now === was) { if (++same >= 6) break; } else same = 0; was = now; } };
let i = 0;
for (const [path, nth, w, h, scale, theme] of SETS[set]) {
  const r = await reader({ engine, build, w, h, scale, theme, touch: true });
  await r.go(path, 1700);
  const at = await r.page.evaluate(({ OPEN, nth }) => {
    const c = document.querySelector('.pager-page.is-active .screen-scroll'); const all = [...c.querySelectorAll(OPEN)]; const e = nth < 0 ? all[all.length + nth] : all[nth]; if (!e) return null; window.__e = e;
    c.scrollTop += e.getClientRects()[0].bottom - (innerHeight - 24); const b = e.getClientRects()[0]; return { x: b.left + b.width / 2, y: b.top + b.height / 2, t: e.textContent.trim(), n: all.length, top: Math.round(c.scrollTop), max: c.scrollHeight - c.clientHeight };
  }, { OPEN, nth });
  if (!at) { note('no number on', path, await r.page.title()); await r.close(); continue; }
  await sleep(500);
  await r.page.touchscreen.tap(at.x, at.y); await still(r);
  const m = await r.page.evaluate(() => { const k = document.querySelector('.note-card.open'); const e = window.__e.isConnected ? window.__e : null; if (!k) return { none: true, title: document.title }; const b = k.getBoundingClientRect(), n = e && e.getClientRects()[0]; const body = k.querySelector('.note-card-body'); const sc = [...k.querySelectorAll('*')].find((x) => x.scrollHeight > x.clientHeight + 2 && /auto|scroll/.test(getComputedStyle(x).overflowY)); const keys = [...k.querySelectorAll('button,a')].map((q) => { const z = q.getBoundingClientRect(); const mid = document.elementFromPoint(z.left + z.width / 2, z.top + z.height / 2); return { n: (q.getAttribute('aria-label') || q.textContent).trim().slice(0, 24), in: z.top >= 0 && z.bottom <= innerHeight + 0.5 && z.left >= 0 && z.right <= innerWidth + 0.5, reach: !!mid && (q === mid || q.contains(mid)), h: Math.round(z.height), w: Math.round(z.width) }; }); const bar = document.querySelector('.pager-page.is-active .screen-bar, .pager-page.is-active header, .top-bar'); return { card: [Math.round(b.top), Math.round(b.bottom), Math.round(b.left), Math.round(b.right)], num: n ? [Math.round(n.top), Math.round(n.bottom), Math.round(n.left)] : null, scrolls: sc ? [sc.className, sc.scrollHeight, sc.clientHeight] : null, keys, label: k.getAttribute('aria-label'), page: Math.round(document.querySelector('.pager-page.is-active .screen-scroll').scrollTop) }; });
  const clear = m.none ? false : m.num && (m.num[1] <= m.card[0] + 1 || m.num[2] > m.card[3] || m.num[0] >= m.card[1]);
  const whole = !m.none && m.card[0] >= 0 && m.card[1] <= h + 1 && m.keys.every((k) => k.in && k.reach);
  check(clear && whole && m.num[0] >= 40, `${r.name} ${h} high ${path} "${at.t.slice(0, 20)}" clear ${clear} whole ${whole}`, { from: Math.round(at.y), room: at.max - at.top, ...m });
  await r.shot('letters-foot-' + set + (++i));
  if (m.scrolls) {
    const x = (m.card[2] + m.card[3]) / 2, y1 = m.card[1] - 110, y0 = m.card[0] + 70;
    await drag(r, x, y1, x, y0, { ms: 220 }); await sleep(700);
    const s = await r.page.evaluate(() => { const k = document.querySelector('.note-card.open'); if (!k) return 'card gone'; const sc = [...k.querySelectorAll('*')].find((x) => x.scrollHeight > x.clientHeight + 2 && /auto|scroll/.test(getComputedStyle(x).overflowY)); return { inner: sc ? Math.round(sc.scrollTop) : null, page: Math.round(document.querySelector('.pager-page.is-active .screen-scroll').scrollTop) }; });
    note('   dragged up in the card', s, engine === 'webkit' ? '(a made-up touch does not scroll in WebKit)' : '');
  }
  if (r.errors.some((e) => !/404|ResizeObserver/.test(e))) note('errors', r.errors);
  await r.close();
}
await done();
