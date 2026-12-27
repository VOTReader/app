/* webb's own helpers over lib.mjs: the web's card, its path, its share. */
import { reader as base, check, note, done, sleep, SHOTS, closeAll, browserOf, PORTS } from '../lib.mjs';
export { check, note, done, sleep, SHOTS, closeAll, browserOf, PORTS };
export const QUIET = { swGuideSeen: true, swTurnSeen: true };
/** share sheet caught: window.__shared holds what was sent */
const CATCH = () => {
  window.__shared = [];
  try { Object.defineProperty(navigator, 'share', { configurable: true, value: (d) => { window.__shared.push(d); return Promise.resolve(); } }); } catch (_e) { /* */ }
  try { Object.defineProperty(navigator, 'canShare', { configurable: true, value: () => true }); } catch (_e) { /* */ }
};
export async function reader(o = {}) {
  const r = await base({ ...o, settings: { ...QUIET, ...(o.settings || {}) }, init: o.init || CATCH });
  return r;
}
export async function webUp(r, ms = 300) {
  await r.page.waitForFunction(() => { const s = document.querySelector('.sw-root'); return s && !s.closest('[inert]') && !document.querySelector('.sw-loading') && document.querySelector('.sw-wfilters, .sw-wlist'); }, null, { timeout: 60000 });
  await sleep(ms);
}
export async function cardUp(r, ms = 300, wait = 20000) {
  await r.page.waitForFunction(() => { const p = document.querySelector('.sw-panel'); return p && p.querySelector('.sw-panel-title, .sw-pbar-title'); }, null, { timeout: wait });
  await sleep(ms);
}
/** open the app at a web address and wait for the web (and its card unless card:false) */
export async function openWeb(r, q, { card = true, ms = 500 } = {}) {
  await r.page.goto('/index.html' + q, { waitUntil: 'load' });
  await webUp(r, 100);
  if (card) await cardUp(r, ms); else await sleep(ms);
}
export async function fromHome(r, ms = 500) {
  await r.go('', 500);
  await r.press(/^(The )?Scripture Web/, { after: 100, wait: 15000 });
  await webUp(r, ms);
}
export const card = (r) => r.page.evaluate(() => {
  const vis = (e) => e && e.getClientRects().length;
  const q = (s, root = document) => { const e = [...root.querySelectorAll(s)].find(vis); return e ? e.textContent.trim().replace(/\s+/g, ' ') : null; };
  const root = document.querySelector('.sw-root');
  const p = document.querySelector('.sw-panel');
  const body = p && (p.querySelector('.sw-panel-body') || p);
  const bar = p && p.querySelector('.sw-pbar');
  const back = p && p.querySelector('.sw-pbar-back');
  const path = p && p.querySelector('.sw-pbar-path');
  const a = document.activeElement;
  return {
    screen: root ? 'web' : document.title,
    title: p ? q('.sw-panel-title', p) : null, over: p ? q('.sw-panel-over', p) : null, meta: p ? q('.sw-panel-meta', p) : null,
    back: back ? back.getAttribute('aria-label') : null, path: path ? path.textContent.trim() : bar && bar.querySelector('.sw-pbar-title') ? 'YOUR PATH OPEN' : null,
    v: p ? q('.sw-vlist-title', p) : null, rows: p ? p.querySelectorAll('.sw-vr').length : 0,
    open: p ? [...p.querySelectorAll('.sw-vr.is-open .sw-vr-ref')].map((e) => e.textContent.trim()) : [],
    came: p ? [...p.querySelectorAll('.sw-vr')].filter((e) => { const n = e.querySelector('.sw-vr-note'); return n && /came from/.test(n.textContent); }).map((e) => e.querySelector('.sw-vr-ref').textContent.trim()) : [],
    scroll: body ? Math.round(body.scrollTop) : null,
    pill: q('.sw-path-pill'), filt: q('.sw-filter-pill'), live: (document.querySelector('.sw-live') || {}).textContent || '',
    list: !!document.querySelector('.sw-list'), focus: !a || a === document.body ? 'body' : a === root ? 'root' : (a.getAttribute('aria-label') || a.textContent || '').trim().slice(0, 40) + ' .' + String(a.className).split(' ').slice(0, 2).join('.'),
    href: location.pathname + location.search, hist: history.length,
  };
});
/** a card in one line */
export const line = (c) => c && `${c.title || c.path || c.screen} | ${c.v || c.meta || ''} | back: ${c.back || '-'} | ${c.path || c.pill || '-'} | open: ${c.open.join(', ') || '-'} | came: ${c.came.join(', ') || '-'} | y ${c.scroll}`;
/** the names of the rows, with each one's note */
export const rows = (r) => r.page.evaluate(() => [...document.querySelectorAll('.sw-panel .sw-vr')].map((e) => { const n = e.querySelector('.sw-vr-note'); return e.querySelector('.sw-vr-ref').textContent.trim() + (n ? ' [' + n.textContent.trim() + ']' : ''); }));
/** wait until an element stands still (a row that opens is brought into view with a glide) */
export async function steady(r, sel, max = 3000) {
  const t = Date.now(); let was = '';
  while (Date.now() - t < max) {
    const k = await r.page.evaluate((s) => { const e = [...document.querySelectorAll(s)].find((x) => x.getClientRects().length); if (!e) return ''; const q = e.getBoundingClientRect(); return [q.left, q.top].map((v) => Math.round(v)).join(); }, sel);
    if (k && k === was) return true;
    was = k; await sleep(110);
  }
  return false;
}
/** open the row at a place in the card's list (names repeat between verses) */
export async function openRow(r, i) {
  await r.page.evaluate((i) => { const e = document.querySelectorAll('.sw-panel .sw-vr .sw-vr-head')[i]; e.scrollIntoView({ block: 'center', behavior: 'instant' }); }, i);
  await sleep(120);
  await r.tapEl('.sw-panel .sw-vr .sw-vr-head', { nth: i, after: 250 });
  await steady(r, '.sw-panel .sw-vr.is-open .sw-act');
}
/** press what the open row offers */
export async function rowAct(r, go = 'Go to this verse', after = 900) { await steady(r, '.sw-panel .sw-vr.is-open .sw-act'); await r.press(go, { within: '.sw-panel .sw-vr.is-open', after }); }
/** press a row's head by its verse, then what it offers ("Go to this verse" by default) */
export async function row(r, ref, go = 'Go to this verse', o = {}) {
  const all = await rows(r);
  const i = all.findIndex((x) => x === ref || x.startsWith(ref + ' ['));
  if (i < 0) throw new Error('no row ' + ref + ' among ' + all.slice(0, 60).join(', '));
  await openRow(r, i);
  if (go) await rowAct(r, go, o.after ?? 900);
}
/** show every row of the card's list */
export async function allRows(r) { for (let i = 0; i < 40; i++) if (!(await r.press(/^Show (\d|more)/, { within: '.sw-panel .sw-vlist', soft: true, wait: 200, after: 80 }))) break; }
export async function goTo(r, q, { after = 1200, pick = true } = {}) {
  await r.press(/^Go to/, { within: '.sw-wbot', after: 250 });
  await r.page.waitForSelector('.sw-goto-input', { timeout: 8000 });
  await r.page.fill('.sw-goto-input', q); await sleep(300);
  if (pick) { await r.page.keyboard.press('Enter'); await sleep(after); }
}
export const goRows = (r) => r.page.evaluate(() => ({ rows: [...document.querySelectorAll('.sw-goto-row')].map((e) => e.textContent.trim().replace(/\s+/g, ' ')), hint: (document.querySelector('.sw-goto-hint') || {}).textContent || '' }));
/** what the Share row says and sends */
export async function share(r) {
  await r.press('More controls', { soft: true, wait: 600, after: 300 });
  const nm = await r.page.evaluate(() => { const b = [...document.querySelectorAll('.sw-mrow')].find((e) => /^Share/.test(e.textContent.trim())); return b ? (b.querySelector('small') || b).textContent.trim() : null; });
  if (!nm) { await r.page.keyboard.press('Escape'); await sleep(200); return { name: null, sent: null }; }
  await r.page.evaluate(() => { window.__shared = []; });
  await r.press(/^Share/, { within: '.sw-menu', after: 400 });
  const sent = await r.page.evaluate(() => window.__shared.slice());
  return { name: nm, sent: sent.map((s) => s.text || s.url || JSON.stringify(s)) };
}
export const urlOf = (s) => { const m = /https?:\S+/.exec(String((s && s.sent && s.sent[0]) || s || '')); return m ? m[0] : null; };
/** a shared address -> the same page on this machine's build */
export const local = (u) => u.replace(/^https:\/\/votreader\.github\.io\/app\/[^?]*/, '');
/** the reader's page: what is marked, and where the first of it stands */
export const inReader = (r) => r.page.evaluate(() => {
  const col = document.querySelector('.pager-page.is-active .screen-scroll') || [...document.querySelectorAll('.screen-scroll')].find((x) => !x.closest('[inert]') && x.getClientRects().length);
  const vis = (e) => e.getClientRects().length && !e.closest('[inert]');
  const marked = [...document.querySelectorAll('[class*=flash],[class*=surprise],[class*=anchor],[class*=glow],[class*=target]')].filter(vis);
  return { title: document.title, scroll: col ? Math.round(col.scrollTop) : null, h: innerHeight, back: [...document.querySelectorAll('button,a')].filter(vis).map((b) => (b.getAttribute('aria-label') || b.textContent || '').trim()).filter((t) => /back to/i.test(t)).slice(0, 3),
    marked: marked.map((e) => ({ c: String(e.className).slice(0, 60), key: e.getAttribute('data-hl-key') || e.getAttribute('data-verse') || (e.closest('[data-hl-key]') || { getAttribute() { return null; } }).getAttribute('data-hl-key'), y: Math.round(e.getBoundingClientRect().top), t: e.textContent.trim().slice(0, 24) })).slice(0, 40) };
});
/** choose words of the page as a reader's selection: a block's key, from a character to another (to: 0 = its end); key2 the last block */
export const choose = (r, key, from = 0, to = 0, key2) => r.page.evaluate(({ key, from, to, key2 }) => {
  const root = document.querySelector('.pager-page.is-active') || document;
  const map = (k) => { const p = root.querySelector('[data-hl-key="' + k + '"]'); if (!p) return null; const w = document.createTreeWalker(p, 4); const m = []; for (let n; (n = w.nextNode());) for (let i = 0; i < n.data.length; i++) m.push([n, i]); return { p, m }; };
  const A = map(key), B = key2 ? map(key2) : A;
  if (!A || !B) return null;
  const end = to ? Math.min(to, B.m.length) : B.m.length;
  A.p.scrollIntoView({ block: 'center', behavior: 'instant' });
  const R = document.createRange(); R.setStart(A.m[from][0], A.m[from][1]); R.setEnd(B.m[end - 1][0], B.m[end - 1][1] + 1);
  const s = getSelection(); s.removeAllRanges(); s.setBaseAndExtent(R.startContainer, R.startOffset, R.endContainer, R.endOffset);
  return R.toString().slice(0, 80);
}, { key, from, to, key2 });
/** the selection's sheet: its controls */
export const toolbar = async (r) => { await r.page.waitForFunction(() => [...document.querySelectorAll('.sel-toolbar-colors, .sel-toolbar')].some((e) => e.getClientRects().length), null, { timeout: 6000 }).catch(() => {}); await sleep(300); return r.page.evaluate(() => { const t = document.querySelector('.sel-toolbar'); return t ? [...t.querySelectorAll('button')].filter((b) => b.getClientRects().length).map((b) => (b.getAttribute('aria-label') || b.textContent).trim().replace(/\s+/g, ' ').slice(0, 50)) : null; }); };
export const keysOn = (r, n = 40) => r.page.evaluate((n) => [...(document.querySelector('.pager-page.is-active') || document).querySelectorAll('[data-hl-key]')].map((e) => e.getAttribute('data-hl-key')).slice(0, n), n);
/** leave the web by its own Back arrow, however many presses; says how many */
export const leaveWeb = async (r, max = 12) => { let n = 0; for (; n < max; n++) { const w = await r.page.evaluate(() => { const s = document.querySelector('.sw-root'); return !!s && !!s.getClientRects().length && !s.closest('[inert]'); }); if (!w) break; await r.press('Back', { within: '.sw-topbar', soft: true, after: 800, wait: 1500 }); } await sleep(400); return n; };
/** a verse or paragraph's top on the page */
export const topOf = (r, key) => r.page.evaluate((key) => { const e = (document.querySelector('.pager-page.is-active') || document).querySelector('[data-hl-key="' + key + '"]'); return e ? Math.round(e.getBoundingClientRect().top) : null; }, key);
/** words of verses on show chosen without moving the page */
export const pickHere = (r, k1, k2) => r.page.evaluate(({ k1, k2 }) => { const root = document.querySelector('.pager-page.is-active') || document; const m = (k) => { const w = document.createTreeWalker(root.querySelector('[data-hl-key="' + k + '"]'), 4); const o = []; for (let n; (n = w.nextNode());) for (let i = 0; i < n.data.length; i++) o.push([n, i]); return o; }; const A = m(k1), B = k2 ? m(k2) : A; const s = getSelection(); s.removeAllRanges(); s.setBaseAndExtent(A[4][0], A[4][1], B[B.length - 1][0], B[B.length - 1][1] + 1); return String(s).slice(0, 60); }, { k1, k2 });
/** what the reader has marked, and where it stands */
export const lit = (r) => r.page.evaluate(() => { const root = document.querySelector('.pager-page.is-active') || document; const all = [...root.querySelectorAll('[data-led-to], .pulse, .is-landed, .verse-hl')]; return { title: document.title, marked: all.map((e) => ((e.getAttribute('data-hl-key') || (e.querySelector('[data-hl-key]') || { getAttribute() { return e.id || e.className; } }).getAttribute('data-hl-key')) + ' ' + ['data-led-to'].map((a) => (e.hasAttribute(a) ? 'line' : '')).join('') + (e.classList.contains('pulse') ? '+pulse' : '') + ' @' + Math.round(e.getBoundingClientRect().top) + '-' + Math.round(e.getBoundingClientRect().bottom))), pill: [...document.querySelectorAll('button')].filter((b) => b.getClientRects().length && !b.closest('[inert]') && /^Back/.test(b.getAttribute('aria-label') || b.textContent)).map((b) => (b.getAttribute('aria-label') || b.textContent).trim()) }; });
