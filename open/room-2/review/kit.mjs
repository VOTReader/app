/* the ways into the app that my walks share */
import { sleep, clean } from './h.mjs';
export function kit(ctx, say) {
  const { page } = ctx;
  const ev = (f, ...a) => page.evaluate(f, ...a);
  const k = { ev };
  k.tab = async (name) => {
    for (let i = 0; i < 8; i++) {
      const ok = await ev((n) => { const b = [...document.querySelectorAll('.tabbar-tab')].find((x) => x.getClientRects().length && !x.closest('[inert]') && x.textContent.trim() === n); if (!b) return false; b.click(); return true; }, name);
      if (ok) { await sleep(500); return; }
      const how = await ev(() => { const vis = (x) => x && x.getClientRects().length && !x.closest('[inert]'); const b = [...document.querySelectorAll('button[title="Home"]')].find(vis) || [...document.querySelectorAll('button')].find((x) => vis(x) && /^(back|close)/i.test(x.getAttribute('aria-label') || '')); if (b) { b.click(); return b.getAttribute('aria-label') || b.title; } history.back(); return 'history'; });
      if (process.env.TRACE) console.log('  tab: ' + how);
      await sleep(600);
    }
    throw new Error('no tab ' + name);
  };
  k.letter = async (vol, title) => {   // through the pages, as a reader goes
    await k.tab('Read'); await ctx.press(/The Volumes of Truth/); await ctx.press(vol); await sleep(500); await ctx.press(title); await sleep(1200);
  };
  k.select = (i, n0, n, lead0 = 0) => ev((i, k, n, lead0) => {
    const p = [...document.querySelectorAll('[data-hl-key]')].filter((q) => q.getClientRects().length && !q.closest('[inert]') && q.textContent.trim().length > 60)[i]; if (!p) return null;
    const w = document.createTreeWalker(p, NodeFilter.SHOW_TEXT); let tn = w.nextNode(); let seen = 0;
    while (tn) { if (tn.textContent.trim().length >= 20) { if (seen === k) break; seen++; } tn = w.nextNode(); }
    if (!tn) return null;
    const r = document.createRange(); const lead = tn.textContent.length - tn.textContent.trimStart().length + lead0; r.setStart(tn, lead); r.setEnd(tn, Math.min(lead + n, tn.length));
    (tn.parentElement || p).scrollIntoView({ block: 'center' }); const s = getSelection(); s.removeAllRanges(); s.addRange(r); document.dispatchEvent(new Event('selectionchange'));
    const b = r.getBoundingClientRect(); const o = { bubbles: true, cancelable: true, clientX: b.x + 20, clientY: b.y + 8 };
    p.dispatchEvent(new PointerEvent('pointerup', { pointerId: 1, pointerType: 'touch', isPrimary: true, ...o })); p.dispatchEvent(new MouseEvent('mouseup', o)); return String(s);
  }, i, n0, n, lead0);
  const bar0 = () => ev(() => { const s = document.querySelector('.sel-toolbar'); if (!s) return 'no bar'; const cs = getComputedStyle(s), r = s.getBoundingClientRect(); return JSON.stringify({ v: cs.visibility, o: cs.opacity, h: Math.round(r.height), top: Math.round(r.top),  names: [...s.querySelectorAll('button')].filter((b) => b.getClientRects().length).map((b) => (b.getAttribute('aria-label') || b.textContent).trim()).join('|') }); });
  k.bar = async () => { let a = await bar0(); for (let i = 0; i < 12; i++) { await sleep(120); const b = await bar0(); if (b === a) return a; a = b; } return a; };   // once it stands still (its fade)
  k.stores = (...names) => ev((names) => names.map((n) => { const s = window[n]; const v = !s ? 'none' : typeof s.all === 'function' ? s.all() : typeof s.list === 'function' ? s.list() : typeof s.get === 'function' ? s.get() : '?'; return n + ' ' + JSON.stringify(v); }).join('\n'), names).then(clean);
  k.type = async (sel, words) => { await page.waitForFunction((s) => [...document.querySelectorAll(s)].some((x) => x.getClientRects().length && !x.closest('[inert]')), {}, sel); await ev((s) => { const e = [...document.querySelectorAll(s)].filter((x) => x.getClientRects().length && !x.closest('[inert]')).pop(); e.focus(); }, sel); await page.keyboard.type(words, { delay: 5 }); await sleep(200); };
  k.toasts = () => ev(() => [...document.querySelectorAll('[id^="vot-toast"], .vot-toast, .vot-undo-toast')].map((t) => t.id + ' [' + t.className + '] role=' + t.getAttribute('role') + ' live=' + t.getAttribute('aria-live') + ' "' + t.textContent + '"').join(' ; ') || 'no toast');
  k.undo = async () => { const t = await ev(() => { const b = [...document.querySelectorAll('.vot-undo-btn')].filter((x) => x.getClientRects().length).pop(); if (!b) return null; const n = b.closest('[id]'); b.click(); return n ? n.id : 'x'; }); await sleep(500); return t; };
  k.mark = (id, nth = 0) => ev((sel, nth) => { const m = [...document.querySelectorAll(sel)].filter((x) => x.getClientRects().length && !x.closest('[inert]'))[nth]; if (!m) return null; m.scrollIntoView({ block: 'center' }); const r = m.getClientRects()[0]; return { x: r.x + r.width / 2, y: r.y + r.height / 2, t: m.textContent }; }, id, nth);
  k.tap = async (sel, nth = 0) => { const p = await k.mark(sel, nth); if (!p) return null; await sleep(250); const q = await k.mark(sel, nth); await page.touchscreen.tap(q.x, q.y); await sleep(700); return q.t; };
  /** a finger on a verse (or any words) that stand still */
  k.touch = async (sel, nth = 0) => { const p = await k.mark(sel, nth); if (!p) return null; await sleep(1300); const q = await ev((sel, nth) => { const m = [...document.querySelectorAll(sel)].filter((x) => x.getClientRects().length && !x.closest('[inert]'))[nth]; if (!m) return null; const w = document.createTreeWalker(m, NodeFilter.SHOW_TEXT); let n; while ((n = w.nextNode())) if (n.textContent.trim().length > 12) break; const r = document.createRange(); if (n) { r.setStart(n, 2); r.setEnd(n, 8); } else r.selectNodeContents(m); const b = r.getClientRects()[0]; return { x: b.x + b.width / 2, y: b.y + b.height / 2 }; }, sel, nth); await page.touchscreen.tap(q.x, q.y); await sleep(900); return p.t; };
  k.esc = async (n = 1) => { for (let i = 0; i < n; i++) { await page.keyboard.press('Escape'); await sleep(350); } };
  k.back = async () => { await ev(() => history.back()); await sleep(600); };
  k.screen = () => ev(() => (document.querySelector('h1')?.textContent || '').trim() + ' | ' + location.hash + ' | ' + document.title);
  return k;
}
