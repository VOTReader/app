import { reader as reader0, check, note, done, sleep, SHOTS } from '../lib.mjs';
export { check, note, done, sleep, SHOTS };
export async function reader(o) { const r = await reader0(o); await r.ctx.addInitScript(() => { try { localStorage.setItem('vot-safari-7day', '{"done":true}'); } catch (_e) { /* none */ } }); return r; }
/** A mark as the toolbar keeps one: words of paragraphs now on the page. */
export const plant = (r, list) => r.page.evaluate((list) => {
  const out = [];
  for (const { key, words, nth = 0, kind = 'highlight', color = 'yellow', group } of list) {
    const p = document.querySelector('.pager-page.is-active [data-hl-key="' + key + '"]') || document.querySelector('[data-hl-key="' + key + '"]');
    const t = p.textContent; let i = -1; for (let k = 0; k <= nth; k++) i = t.indexOf(words, i + 1);
    if (i < 0) { out.push('NO ' + words); continue; }
    const id = 'hl_' + Date.now() + '_' + Math.random().toString(36).slice(2, 6), g = group || id.replace('hl_', 'hlg_');
    AnnotationStore.add(key, { id, groupId: g, kind, color, start: i, end: i + words.length, text: words, created: Date.now() }); out.push(g + '@' + i);
  }
  return out;
}, list);
/** Answers home, then a row of it. */
export const toAnswers = async (r, row) => { await r.press('Home', { soft: true, wait: 3000 }); await sleep(250); await r.press(/Answers Only God Can Give/); await sleep(500); if (row) { await r.press(row); await sleep(500); } };
/** What stands on show: the words at some heights of the page, each with its paragraph's key. */
export const lines = (r, ys = [120, 200, 390, 600]) => r.page.evaluate((ys) => {
  const c = document.querySelector('.pager-page.is-active .screen-scroll') || [...document.querySelectorAll('.screen-scroll')].find((x) => !x.closest('[inert]') && x.getClientRects().length);
  const b = c.getBoundingClientRect();
  const mid = b.left + Math.min(b.width / 2, 195);
  return ys.map((y) => {
    const R = document.caretRangeFromPoint ? document.caretRangeFromPoint(mid, y) : null;
    let n = R && R.startContainer, o = R ? R.startOffset : 0;
    if (!n && document.caretPositionFromPoint) { const p = document.caretPositionFromPoint(mid, y); n = p && p.offsetNode; o = p ? p.offset : 0; }
    if (!n) return y + ': -';
    const el = n.nodeType === 1 ? n : n.parentElement; const k = el.closest('[data-hl-key]');
    const t = n.nodeType === 3 ? n.data.slice(Math.max(0, o - 14), o + 14).replace(/\s+/g, ' ') : (el.textContent || '').slice(0, 28);
    return y + ': ' + (k ? k.getAttribute('data-hl-key').split(':').pop() : '(' + (el.className || el.tagName) + ')') + ' "' + t + '"';
  });
}, ys);
/** Where a paragraph stands: its top and bottom, the head's lower edge, the column. */
export const para = (r, id, n) => r.page.evaluate(({ id, n }) => {
  const p = document.querySelector('.pager-page.is-active [data-hl-key="wtlb:' + id + ':' + n + '"]') || document.querySelector('[data-hl-key="wtlb:' + id + ':' + n + '"]');
  const c = p && p.closest('.screen-scroll'); const rh = document.querySelector('.ans-runhead'); const cr = c && c.getBoundingClientRect();
  const q = p && p.getBoundingClientRect(); const h = rh && rh.getBoundingClientRect();
  return p ? { top: Math.round(q.top), bottom: Math.round(q.bottom), h: Math.round(q.height), col: Math.round(cr.top), st: Math.round(c.scrollTop), headShown: !!rh && !rh.classList.contains('is-hidden') && rh.classList.contains('is-under'), headBottom: h ? Math.round(h.bottom) : null, headHidden: rh ? rh.classList.contains('is-hidden') : null, folded: !!p.closest('[hidden]'), ledTo: p.hasAttribute('data-led-to'), pulse: p.classList.contains('pulse') } : null;
}, { id, n });
export const folds = (r, T) => r.page.evaluate((T) => { let kept; try { kept = JSON.parse(localStorage.getItem('vot-answers-fold') || '{}')[T]; } catch (e) { kept = 'ERR'; } const F = [...document.querySelectorAll('.ans-topic .ans-fold')]; return { kept, open: F.map((e, i) => (e.hasAttribute('hidden') ? null : i)).filter((x) => x != null), folds: F.length, h: document.querySelector('.ans-topic') && Math.round(document.querySelector('.ans-topic').getBoundingClientRect().height) }; }, T);
/** Hold the details file back until let go. */
export const holdMeta = async (r) => {
  let go; const gate = new Promise((f) => { go = f; });
  const st = { asked: 0 };
  await r.page.route('**/answers-meta.js*', async (route) => { st.asked++; const v = await gate; if (v === 'fail') await route.abort(); else await route.continue(); });
  return { let: (v) => go(v), st };
};
export const metaIn = (r) => r.page.waitForFunction(() => !!window.ANSWERS_META, null, { timeout: 15000 });
export const setFold = (r, T, v) => r.ctx.addInitScript(({ T, v }) => { try { if (!sessionStorage.getItem('fold-set')) { sessionStorage.setItem('fold-set', '1'); localStorage.setItem('vot-answers-fold', JSON.stringify({ [T]: v })); } } catch (_e) {} }, { T, v });
export const settle = async (r, ms = 3000) => { let last = null, same = 0; const t0 = Date.now(); while (Date.now() - t0 < ms) { const y = await r.top(); if (y === last) { if (++same >= 4) break; } else same = 0; last = y; await sleep(60); } return last; };
/** The words that begin the first whole line under `y`: their paragraph, a snippet of their text, and where it stands. */
export const lineAt = (r, y) => r.page.evaluate((y) => {
  const c = document.querySelector('.pager-page.is-active .screen-scroll') || [...document.querySelectorAll('.screen-scroll')].find((x) => !x.closest('[inert]') && x.getClientRects().length);
  for (const p of c.querySelectorAll('[data-hl-key]:not([role=button])')) {
    const q = p.getBoundingClientRect(); if (!(q.height > 0) || q.bottom < y + 8 || p.closest('[hidden]')) continue;
    const w = document.createTreeWalker(p, 4); let flat = '', map = [];
    for (let n; (n = w.nextNode());) for (let i = 0; i < n.data.length; i++) { flat += n.data[i]; map.push([n, i]); }
    for (let i = 0; i < map.length; i++) {
      const R = document.createRange(); R.setStart(map[i][0], map[i][1]); R.setEnd(map[i][0], map[i][1] + 1); const b = R.getBoundingClientRect();
      if (b.height > 0 && b.width > 0 && b.top >= y && /\S/.test(flat[i])) return { key: p.getAttribute('data-hl-key'), at: i, y: Math.round(b.top), words: flat.slice(i, i + 40) };
    }
  }
  return null;
}, y);
/** Where that same character stands now. */
export const lineNow = (r, L) => r.page.evaluate((L) => {
  const p = document.querySelector('.pager-page.is-active [data-hl-key="' + L.key + '"]') || document.querySelector('[data-hl-key="' + L.key + '"]'); if (!p) return null;
  const w = document.createTreeWalker(p, 4); let flat = '', map = [];
  for (let n; (n = w.nextNode());) for (let i = 0; i < n.data.length; i++) { flat += n.data[i]; map.push([n, i]); }
  let i = flat.indexOf(L.words); if (i < 0) i = flat.indexOf(L.words.slice(0, 15)); if (i < 0) return { missing: true, near: flat.slice(L.at, L.at + 40) };
  let best = i; for (let j = i; j >= 0; j = flat.indexOf(L.words, j + 1)) if (Math.abs(j - L.at) < Math.abs(best - L.at)) best = j;
  const R = document.createRange(); R.setStart(map[best][0], map[best][1]); R.setEnd(map[best][0], map[best][1] + 1); const b = R.getBoundingClientRect(); return { y: Math.round(b.top), h: b.height };
}, L);
/** Choose words of the page as a reader's selection: [key, from, to) by characters of the paragraph's text, or by words. */
export const choose = (r, key, from, to, key2) => r.page.evaluate(({ key, from, to, key2 }) => {
  const root = document.querySelector('.pager-page.is-active') || document;
  const map = (k) => { const p = root.querySelector('[data-hl-key="' + k + '"]'); const w = document.createTreeWalker(p, 4); let flat = '', m = []; for (let n; (n = w.nextNode());) for (let i = 0; i < n.data.length; i++) { flat += n.data[i]; m.push([n, i]); } return { p, flat, m }; };
  const A = map(key), B = key2 ? map(key2) : A;
  let a = from, b = to;
  if (typeof from === 'string' && from[0] === '#') { const [, w, k] = from.split('#'); let i = -1; for (let j = 0; j < +k; j++) i = A.flat.indexOf(w, i + 1); a = i; b = i + w.length; from = 0; }
  if (typeof from === 'string') { a = A.flat.indexOf(from); if (a < 0) return null; b = a + from.length; }
  if (typeof b === 'number') b = Math.min(b, B.m.length);
  if (key2 && typeof to === 'string') { b = B.flat.indexOf(to) + to.length; }
  A.p.scrollIntoView({ block: 'center', behavior: 'instant' });
  const R = document.createRange(); R.setStart(A.m[a][0], A.m[a][1]); R.setEnd(B.m[b - 1][0], B.m[b - 1][1] + 1);
  const x = R.getBoundingClientRect(); const c = A.p.closest('.screen-scroll'); c.scrollTop += x.top - 300;
  const s = getSelection(); s.removeAllRanges(); s.setBaseAndExtent(R.startContainer, R.startOffset, R.endContainer, R.endOffset);
  return { a, b, said: R.toString().slice(0, 90) };
}, { key, from, to, key2 });
/** Chosen words get a colour, by the app's own sheet. */
export const colour = async (r, name = /highlight$/, nth = 0) => { await r.page.waitForFunction(() => [...document.querySelectorAll('.sel-toolbar-colors')].some((e) => e.getClientRects().length), null, { timeout: 6000 }).catch(() => {}); await sleep(250); return r.press(name, { within: '.sel-toolbar-colors', nth, after: 500 }); };

/** The blocks on show, by their tops. */
export const live = (r, from = 125, n = 5) => r.page.evaluate(({ from, n }) => { const c = document.querySelector('.pager-page.is-active .screen-scroll') || [...document.querySelectorAll('.screen-scroll')].find((x) => !x.closest('[inert]') && x.getClientRects().length); const o = []; for (const e of c.querySelectorAll('[data-hl-key],h2.ans-sh,.ans-topic button')) { if (e.closest('[hidden]')) continue; const b = e.getBoundingClientRect(); if (b.height > 0 && b.bottom > from && b.top < 780) o.push([Math.round(b.top), (e.getAttribute('data-hl-key') || '').split(':').pop() || 'btn', (e.textContent || '').trim().slice(0, 34)]); } return o.slice(0, n); }, { from, n });
/** Open a topic by its link and wait until its text stands there, uncovered. */
export const open = async (r, T, n = 1, ms = 300) => {
  await r.page.goto('/index.html?p=wtlb:' + T + ':' + n, { waitUntil: 'load' });
  await r.page.waitForFunction((T) => [...document.querySelectorAll('.screen-scroll')].some((x) => !x.closest('[inert]') && x.getClientRects().length && x.querySelector('[data-hl-key^="wtlb:' + T + ':"]')), T, { timeout: 45000 });
  await sleep(ms);
};
