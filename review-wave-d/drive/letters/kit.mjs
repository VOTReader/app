import { reader, check, note, done, sleep } from '../lib.mjs';
export { reader, check, note, done, sleep };
/** What the stores say, without leaving the page. */
export const st = (r, key) => r.page.evaluate((key) => {
  const c = document.querySelector('.pager-page.is-active .screen-scroll') || [...document.querySelectorAll('.screen-scroll')].find((x) => !x.closest('[inert]') && x.getClientRects().length);
  const p = key ? ReadingStatsStore.getProgress(key) : null;
  const words = p && p.w ? p.w : null;
  let pct = null;
  if (p) { const c1 = p.c || []; pct = `${Array.isArray(c1) ? c1.length : c1}/${p.b}` + (p.tw ? ` of ${p.tw}w` : ''); }
  return { title: document.title.replace(' — VOTReader', '').slice(0, 40), top: c ? Math.round(c.scrollTop) : null, count: key ? (StateStore.get().readItems || {})[key] || 0 : undefined, part: pct,
    hist: HistoryStore.list().slice(0, 5).map((v) => (v.letterId || (v.studyChapterId ? v.studyChapterId : v.bookId + ' ' + v.chapterNum)).slice(0, 22) + (v.done === true ? '+done' : v.done === false ? '+notdone' : '') + (v.aside === true ? '+aside' : v.aside === false ? '+stayed' : '')) };
}, key);
/** Home's own Continue. Leaves the page by the bar's Home button (or the bottom one). */
export const goHome = async (r) => {
  await r.press(/^Home$/, { soft: true, wait: 1500, quiet: true }) || await r.press(/^Read$/, { soft: true, wait: 800, quiet: true });
  await sleep(500);
  return homeSays(r);
};
export const homeSays = (r) => r.page.evaluate(() => { const h = document.querySelector('.home-half.home-now'); if (!h) return 'NO CONTINUE on ' + document.title; const q = (c) => (h.querySelector(c) || { textContent: '' }).textContent.trim(); return q('.home-half-name') + ' | ' + q('.home-half-more'); });
export const pressContinue = async (r) => { const at = await r.page.evaluate(() => { const h = document.querySelector('.home-half.home-now'); if (!h) return null; h.scrollIntoView({ block: 'nearest', behavior: 'instant' }); const b = h.getBoundingClientRect(); return { x: b.left + b.width / 2, y: b.top + b.height / 2 }; }); if (!at) return false; await r.page.touchscreen.tap(at.x, at.y); await sleep(1200); return true; };
/** From Home: the Volumes page, a volume's contents; what the row of a letter says, and the place's own Continue on the way. */
export const contents = async (r, vol, title, home = /^Prophetic Letters/) => {
  await r.press(home); await sleep(400);
  const own = await r.page.evaluate(() => { const e = [...document.querySelectorAll('.sty-next')].find((x) => x.getClientRects().length && !x.closest('[inert]')); return e ? e.textContent.trim().replace(/\s+/g, ' ').slice(0, 110) : null; });
  await r.press(vol); await sleep(600);
  const row = await rowOf(r, title);
  return { own, row };
};
export const rowOf = (r, title) => r.page.evaluate((title) => {
  const all = [...document.querySelectorAll('button,a,[role=button],.ui-row')].filter((e) => e.getClientRects().length && !e.closest('[inert]') && (e.getAttribute('aria-label') || e.textContent).includes(title));
  const e = all.sort((a, b) => a.textContent.length - b.textContent.length)[0]; if (!e) return 'no row ' + title + ' on ' + document.title;
  e.scrollIntoView({ block: 'center', behavior: 'instant' });
  const row = e.closest('.ui-row, li') || e; const chip = row.querySelector('.idx-min-chip');
  return row.textContent.trim().replace(/\s+/g, ' ').slice(0, 130) + (chip ? ' [chip: ' + chip.textContent.trim() + (chip.classList.contains('in-progress') ? ' in-progress' : '') + ']' : '');
}, title);
/** Read down the page as a reader does: each screen for `ms`, until the end and `until()` says so (at most `max` ms). */
export const readDown = async (r, { ms = 1000, stopAt = 1, max = 60000, until } = {}) => {
  const t0 = Date.now();
  for (;;) {
    const s = await r.page.evaluate((stopAt) => { const c = document.querySelector('.pager-page.is-active .screen-scroll'); const max = c.scrollHeight - c.clientHeight; const cap = Math.round(max * stopAt); if (c.scrollTop < cap - 2) { c.scrollTop = Math.min(cap, c.scrollTop + Math.round(c.clientHeight * 0.6)); return false; } return true; }, stopAt);
    await sleep(ms);
    if (s && (!until || await until())) return true;
    if (Date.now() - t0 > max) return false;
  }
};
export const readCount = (r, key) => r.page.evaluate((key) => (StateStore.get().readItems || {})[key] || 0, key);
export const mark = async (r) => { await r.tapEl('.pager-page.is-active .mark-read-btn', { into: 'center', after: 900 }); };
export const undo = async (r) => { await r.tapEl('.pager-page.is-active .mark-read-undo', { into: 'center', after: 900 }); };
/** Several readers side by side: each waits most of the time. */
export const together = async (jobs) => { const out = await Promise.all(jobs.map((j) => j().catch((e) => ['THREW ' + e.message.slice(0, 300)]))); for (const lines of out) for (const l of lines) note(l); };
/** A finger's drag; WebKit here has no Touch constructor, so createTouch makes it. */
export const drag = async (r, x0, y0, x1, y1, { steps = 12, ms = 160, hold = 0, via = null } = {}) => {
  if (r.engine === 'chromium') return r.drag(x0, y0, x1, y1, { steps, ms, hold });
  await r.page.evaluate(async ({ x0, y0, x1, y1, steps, ms, hold }) => {
    const el = document.elementFromPoint(x0, y0);
    const mk = (type, x, y) => {
      const t = document.createTouch(window, el, 7, x, y, x, y); const list = (...a) => document.createTouchList(...a); const live = type === 'touchend' ? list() : list(t);
      const p = { touchstart: 'pointerdown', touchmove: 'pointermove', touchend: 'pointerup' }[type];
      el.dispatchEvent(new PointerEvent(p, { bubbles: true, cancelable: true, composed: true, clientX: x, clientY: y, pointerType: 'touch', pointerId: 7, isPrimary: true, buttons: type === 'touchend' ? 0 : 1 }));
      el.dispatchEvent(new TouchEvent(type, { bubbles: true, cancelable: true, composed: true, touches: live, targetTouches: live, changedTouches: list(t) }));
    };
    const wait = (m) => new Promise((q) => setTimeout(q, m));
    mk('touchstart', x0, y0);
    for (let i = 1; i <= steps; i++) { await wait(ms / steps); mk('touchmove', x0 + (x1 - x0) * i / steps, y0 + (y1 - y0) * i / steps); }
    if (hold) await wait(hold);
    mk('touchend', x1, y1);
  }, { x0, y0, x1, y1, steps, ms, hold });
};
