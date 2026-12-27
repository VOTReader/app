/* weba's own helpers over lib.mjs: opening the web, reading its camera, tapping in the turned root's own space */
import { reader, check, note, done, sleep, SHOTS, closeAll, browserOf, PORTS } from '../lib.mjs';
export { reader, check, note, done, sleep, SHOTS, closeAll, browserOf, PORTS };
/** open the web from Home */
export async function fromHome(r, ms = 700) {
  await r.go('', 700);
  await r.press(/^(The )?Scripture Web/, { after: 200, wait: 15000 });
  await webUp(r, ms);
}
export async function webUp(r, ms = 700) {
  await r.page.waitForFunction(() => { const s = document.querySelector('.sw-root'); return s && !document.querySelector('.sw-loading') && document.querySelector('.sw-wfilters, .sw-wlist'); }, null, { timeout: 60000 });
  await sleep(ms);
}
/** what is on: the panel's title, count, pill... */
export const state = (r) => r.page.evaluate(() => {
  const q = (s) => { const e = document.querySelector(s); return e && e.getClientRects().length ? e.textContent.trim().replace(/\s+/g, ' ') : null; };
  const a = document.activeElement;
  const root = document.querySelector('.sw-root');
  return {
    title: q('.sw-panel-title'), bar: q('.sw-pbar'), vlist: q('.sw-vlist-title'), more: [...document.querySelectorAll('.sw-vlist > .sw-more')].map((b) => b.textContent.trim()),
    rows: document.querySelectorAll('.sw-vr').length, open: q('.sw-vr.is-open .sw-vr-ref'), pathPill: q('.sw-path-pill'), filterPill: q('.sw-filter-pill'), sheet: !!document.querySelector('.sw-filter-sheet'),
    list: !!document.querySelector('.sw-list'), goto: !!document.querySelector('.sw-goto'), live: q('.sw-live'), first: q('.sw-first-line'), turn: q('.sw-turn-line'),
    focus: !a || a === document.body ? 'body' : a === root ? 'root' : (a.getAttribute('aria-label') || a.textContent || '').trim().slice(0, 40) + ' .' + String(a.className).split(' ').slice(0, 2).join('.'),
    cls: root ? root.className : null,
  };
});
export const cam = (r) => r.page.evaluate(() => { const g = globalThis.__swCam; return g ? g() : null; });
export const spot = (r, page) => (page || r.page).evaluate(() => { try { const s = JSON.parse(localStorage.getItem('vot-sw-spot') || 'null'); return s && { filters: s.filters, trail: s.trail && { at: s.trail.at, n: s.trail.stops.length, stops: s.trail.stops.map((x) => x.label).slice(-8) } }; } catch (e) { return String(e); } });
/** wait until the camera has settled (its three numbers the same twice) */
export async function settled(r, max = 6000) {
  const t = Date.now(); let was = null;
  while (Date.now() - t < max) {
    const c = await cam(r); const k = c && [c.x, c.y, c.ppv, c.W].map((v) => Math.round(v * 1000)).join();
    if (k && k === was) return c;
    was = k; await sleep(180);
  }
  return cam(r);
}
/** a point of the web's own (landscape) space -> the glass */
export const toGlass = (r, x, y) => r.page.evaluate(({ x, y }) => { const root = document.querySelector('.sw-root'); return root.classList.contains('sw-rotated') ? { x: window.innerWidth - y, y: x } : { x, y }; }, { x, y });
/** type into Go to and take the first row */
export async function goTo(r, q, after = 1200) {
  await r.press(/^Go to a book/, { after: 250 });
  await r.page.fill('.sw-goto-input', q); await sleep(250);
  await r.page.keyboard.press('Enter');
  await sleep(after);
  await settled(r);
}
export async function goRow(r, i) { /* open row i in the list and "Go to this verse" */
  await r.page.evaluate((i) => { const h = document.querySelectorAll('.sw-vrs > .sw-vr > .sw-vr-box > .sw-vr-head')[i]; h.click(); }, i); await sleep(250);
  await r.page.evaluate(() => document.querySelector('.sw-vr.is-open .sw-vr-go').click()); await sleep(900); await settled(r);
}
export const jclick = (r, sel, i = 0) => r.page.evaluate(({ sel, i }) => { const e = [...document.querySelectorAll(sel)].filter((x) => x.getClientRects().length)[i]; if (!e) return null; e.click(); return e.textContent.trim().slice(0, 60); }, { sel, i });
/** a second page of the same reader: the few things I do on it, by the page's own clicks */
export function P(page, tag = 'p') {
  const o = { page, tag };
  o.click = async (re, ms = 400) => {
    const t = Date.now();
    for (;;) {
      const n = await page.evaluate((s) => { const re = new RegExp(s); const b = [...document.querySelectorAll('button,a,[role=button],[role=radio],[role=option]')].find((b) => re.test((b.getAttribute('aria-label') || b.textContent || '').trim().replace(/\s+/g, ' ')) && b.getBoundingClientRect().width > 0 && !b.closest('[inert]') && getComputedStyle(b).visibility !== 'hidden'); if (!b) return null; b.focus(); b.click(); return (b.getAttribute('aria-label') || b.textContent || '').trim().slice(0, 60); }, re.source);
      if (n) { await sleep(ms); return n; }
      if (Date.now() - t > 9000) throw new Error('no ' + re.source + ' on ' + tag);
      await sleep(120);
    }
  };
  o.up = async (ms = 700) => { await page.waitForFunction(() => { const s = document.querySelector('.sw-root'); return s && !document.querySelector('.sw-loading') && document.querySelector('.sw-wfilters, .sw-wlist'); }, null, { timeout: 60000 }); await sleep(ms); };
  o.web = async () => { await page.goto('/index.html', { waitUntil: 'load' }); await page.waitForFunction(() => document.getElementById('root') && document.getElementById('root').children.length, null, { timeout: 45000 }); await sleep(500); await o.click(/^(The )?Scripture Web/, 200); await o.up(); };
  o.goTo = async (q, ms = 900) => { await o.click(/^Go to a book/, 200); await page.fill('.sw-goto-input', q); await sleep(250); await page.keyboard.press('Enter'); await sleep(ms); await o.still(); };
  o.still = async () => { let was = null; const t = Date.now(); while (Date.now() - t < 6000) { const k = await page.evaluate(() => { const c = globalThis.__swCam && globalThis.__swCam(); return c ? [c.x, c.y, c.ppv * 1000].map(Math.round).join() : null; }); if (k && k === was) return; was = k; await sleep(180); } };
  o.away = () => page.evaluate(() => { Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'hidden' }); Object.defineProperty(document, 'hidden', { configurable: true, get: () => true }); document.dispatchEvent(new Event('visibilitychange')); window.dispatchEvent(new Event('pagehide')); });
  o.back = () => page.evaluate(() => { Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'visible' }); Object.defineProperty(document, 'hidden', { configurable: true, get: () => false }); document.dispatchEvent(new Event('visibilitychange')); });
  o.state = () => state({ page });
  o.spot = () => spot({ page });
  o.leave = async () => { for (let i = 0; i < 6; i++) { if (!(await page.evaluate(() => !!document.querySelector('.sw-root')))) return i; await page.evaluate(() => document.querySelector('[data-sw-goto-back]').click()); await sleep(450); } return -1; };
  return o;
}
/** wait for the panel's (or the sheet's) slide to end */
export async function slid(r, max = 15000) { await r.page.waitForFunction(() => { const p = document.querySelector('.sw-panel, .sw-filter-sheet'); return !p || !p.style.transform; }, null, { timeout: max }).catch(() => {}); await settled(r); }
/** open the web from Home with real taps, the first-visit lines put away beforehand by settings */
export async function openWeb(r) { await r.go('', 600); await r.press(/^(The )?Scripture Web/, { after: 200, wait: 15000, quiet: true }); await webUp(r, 500); }
/** Go to by real taps and typing */
export async function goReal(r, q, how = 'enter') { await r.press(/^Go to a book/, { after: 300, quiet: true }); await r.page.keyboard.type(q); await sleep(300); if (how === 'enter') await r.page.keyboard.press('Enter'); else await r.tapEl('.sw-goto-row', { nth: 0, after: 0 }); await sleep(400); await slid(r); }
/** set filters by the sheet, real taps: names of the choices */
export async function filtersOn(r, names) { await r.press(/^Filters/, { after: 400, quiet: true }); await slid(r); for (const n of names) await r.press(n, { within: '.sw-filter-sheet', after: 250, quiet: true }); await r.press(/^Close the filters/, { after: 400, quiet: true }); await settled(r); }
export const rowsOf = (r) => r.page.evaluate(() => [...document.querySelectorAll('.sw-vrs > .sw-vr')].map((e) => e.querySelector('.sw-vr-ref').textContent + (e.querySelector('.sw-vr-note') ? ' (' + e.querySelector('.sw-vr-note').textContent + ')' : '') + (e.classList.contains('is-open') ? '*' : '')));
/** a finger's drag in glass coordinates: Chromium's own touches, WebKit by pointer events alone (it has no Touch constructor here) */
export async function finger(r, x0, y0, x1, y1, o = {}) {
  if (r.engine === 'chromium') return r.drag(x0, y0, x1, y1, o);
  const { steps = 10, ms = 200, hold = 0 } = o;
  await r.page.evaluate(async ({ x0, y0, x1, y1, steps, ms, hold }) => {
    const el = document.elementFromPoint(x0, y0); const wait = (m) => new Promise((k) => setTimeout(k, m));
    const p = (t, x, y) => el.dispatchEvent(new PointerEvent(t, { bubbles: true, cancelable: true, composed: true, clientX: x, clientY: y, pointerType: 'touch', pointerId: 7, isPrimary: true, button: t === 'pointermove' ? -1 : 0, buttons: t === 'pointerup' ? 0 : 1 }));
    p('pointerdown', x0, y0); for (let i = 1; i <= steps; i++) { await wait(ms / steps); p('pointermove', x0 + (x1 - x0) * i / steps, y0 + (y1 - y0) * i / steps); } if (hold) await wait(hold); p('pointerup', x1, y1);
  }, { x0, y0, x1, y1, steps, ms, hold });
}
/** My Web with n links of the reader's own */
export async function myWeb(r, links = [['genesis', 1, 1, 'john', 1, 1], ['psalms', 23, 1, 'john', 10, 11], ['isaiah', 53, 5, 'romans', 5, 8]]) {
  await r.go('', 600);
  const n = await r.page.evaluate(async (links) => { const g = globalThis; if (typeof g.persistLink !== 'function') return 'none'; const name = { genesis: 'Genesis', john: 'John', psalms: 'Psalm', isaiah: 'Isaiah', romans: 'Romans', matthew: 'Matthew' }; const e = (b, c, v) => ({ type: 'bible', key: `bible:${b}:${c}:${v}`, bookId: b, chapter: c, verse: v, label: `${name[b]} ${c}:${v}` }); for (const [a, b, c, d, f, h] of links) g.persistLink(e(a, b, c), e(d, f, h)); await new Promise((k) => setTimeout(k, 300)); return g.LinkStore.all().length; }, links);
  await sleep(500); await r.tapEl('.sh-modal-btn-later', { soft: true, after: 500 });
  await r.press(/^(The )?Scripture Web/, { after: 200, wait: 15000, quiet: true }); await r.page.waitForFunction(() => document.querySelector('.sw-root') && !document.querySelector('.sw-loading'), null, { timeout: 60000 }); await sleep(600);
  await r.press(/^My Web/, { after: 1200, quiet: true, soft: true }); await r.press(/^(Got it|Close this hint)/, { soft: true, wait: 700, quiet: true, after: 300 });
  return n;
}
/** WebKit's pictures lose a WebGL canvas that was not drawn in the same frame: keep the drawing (for pictures only) */
export const KEEP = () => { const g = HTMLCanvasElement.prototype.getContext; HTMLCanvasElement.prototype.getContext = function (k, o) { if (/webgl/.test(k)) o = Object.assign({}, o, { preserveDrawingBuffer: true }); return g.call(this, k, o); }; };
