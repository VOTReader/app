/* e2e:select: a selection's handle dragged up, down, across and held still, in a letter, as an iPhone's finger does it.
   ─────────────────────────────────────────────────────────────────
   Brianna, 12-23, on an iPhone: "copy and paste is acting up again. It's glitching out when I'm trying to highlight a
   selection." Three things were wrong, and none of them could be seen on Android or with a mouse:
     - a finger near a footnote number counted as one at the top of the paragraph (Safari and a pseudo-element of an inline box);
     - the START handle was not guarded: over the top bar the page flew to its first words and all of it was chosen;
     - an end at the end of a line counted as lost, so the page began to roll under a finger in the right margin.
   And the one she met first: the menu took the focus as it rose, Safari let go of the words, and the menu left again.
   tools/select-driver.mjs plays what Safari does for the finger the page never hears. The first of the three shows only in
   Safari's own engine: `SELECT_WEBKIT=path/to/playwright node tools/e2e-select.mjs` runs all of this there (app-css.test.js
   holds the cause of it). */
import { createRequire } from 'node:module';
import { serveOwnTree } from './e2e-read-serve.mjs';
import { beApple, putFinger, holdWord } from './select-driver.mjs';

const W = 390, H = 844, PAGE = '?p=' + encodeURIComponent('letter:death-and-awakening:3');
const sleep = (/** @type {number} */ ms) => new Promise((r) => setTimeout(r, ms));
const { url, server } = await serveOwnTree();
const init = `(${beApple})(); try { localStorage.setItem('vot-state', JSON.stringify({ theme: 'dark', hasSeenWelcome: true, settings: {} })); } catch (_e) { /* none */ }`;
/** @type {any} */ let browser; /** @type {any} */ let page;
if (process.env.SELECT_WEBKIT) {
  browser = await createRequire(process.env.SELECT_WEBKIT + '/package.json')('playwright').webkit.launch();
  page = await (await browser.newContext({ bypassCSP: true, viewport: { width: W, height: H }, isMobile: true, hasTouch: true, serviceWorkers: 'block' })).newPage();
  await page.addInitScript(init);
} else {
  browser = await (await import('puppeteer')).default.launch({ headless: true, args: ['--no-sandbox', '--disable-dev-shm-usage'] });
  page = (await browser.pages())[0];
  await page.setViewport({ width: W, height: H, deviceScaleFactor: 1, isMobile: true, hasTouch: true });
  await page.evaluateOnNewDocument(init);
}
/** @type {string[]} */ const errors = [];
page.on('pageerror', (/** @type {any} */ e) => errors.push(String((e && e.message) || e).slice(0, 200)));
await page.goto(url + PAGE, { waitUntil: 'load' });
await page.waitForSelector('.pager-page.is-active [data-hl-key]', { timeout: 60000 });
await sleep(3500);
await page.evaluate(putFinger);

/** The finger's way, in the page: legs of [x, y, ms, still]; what the reader sees as it goes, and for 2.4 s after the lift. */
const drag = async (/** @type {any[][]} */ legs) => {
  const F = /** @type {any} */ (window).__finger, seen = /** @type {any[]} */ ([]);
  let { x, y } = /** @type {any} */ (window).__at, k = 0;
  const t0 = performance.now();
  // In the frame itself, after its scroll events and before it paints: what the eye gets, not a state in between.
  const look = (/** @type {string} */ leg) => new Promise((done) => requestAnimationFrame(() => {
    const c = F.column(), m = c.querySelector('.mini-title.shown');
    seen.push({ t: performance.now() - t0, leg, x, y, first: Math.max(c.getBoundingClientRect().top, m ? m.getBoundingClientRect().bottom : 0), ...F.see() });
    done(null);
  }));
  for (const [i, [tx, ty, ms, still]] of legs.entries()) {
    const x0 = x, y0 = y, from = performance.now();
    while (performance.now() - from < ms) {
      const f = Math.min(1, (performance.now() - from) / ms);
      x = x0 + (tx - x0) * f; y = y0 + (ty - y0) * f; k++;
      if (!still) F.to(x, y + (k % 8 < 4 ? 0 : 0.8));
      await new Promise((r) => setTimeout(r, 14));
      if (k % 3 === 0) await look('leg ' + i);
    }
    x = tx; y = ty;   // however slow the machine, the finger gets there
    if (!still) F.to(x, y);
  }
  F.up();
  const lift = performance.now();
  while (performance.now() - lift < 2400) { await look('up'); await new Promise((r) => setTimeout(r, 60)); }
  return seen;
};

/** @type {[string, 'end' | 'start', number, any[][]][]} */
const CASES = [
  ['down past the foot of the screen', 'end', 0.45, [[200, H - 12, 900], [200, H - 12, 1800]]],
  ['up over the top bar', 'start', 0.6, [[200, 20, 900], [200, 20, 1800]]],
  ['the end handle, up past the start and over the top bar', 'end', 0.4, [[120, 24, 900], [120, 24, 1200]]],
  ['down the right margin and back to the left one', 'end', 0.3, [[W - 2, 420, 600], [W - 2, 600, 700], [3, 640, 600]]],
  ['held still till the menu rises, then on', 'end', 0.3, [[220, 640, 700], [220, 640, 2200, true], [220, 646, 200], [220, 700, 400]]],
];
let failed = 0;
for (const [name, which, at, legs] of CASES) {
  await page.evaluate(() => { const s = getSelection(); if (s) s.removeAllRanges(); /** @type {any} */ (window).__finger.column().scrollTop = 1500; });
  await sleep(700);
  const word = await page.evaluate((/** @type {number} */ f) => { for (let y = innerHeight * f; y < innerHeight - 60; y += 5) for (const x of [180, 120, 240]) { const w = /** @type {any} */ (window).__finger.hold(x, y); if (w && /[A-Za-z]{4}/.test(w)) return w; } return null; }, at);
  await sleep(500);
  await page.evaluate((/** @type {string} */ w) => { /** @type {any} */ (window).__at = /** @type {any} */ (window).__finger.down(w); }, which);
  await sleep(200);
  /** @type {any[]} */ const seen = await page.evaluate(drag, legs);
  const held = seen.filter((s) => s.leg !== 'up'), up = seen.filter((s) => s.leg === 'up'), still = legs.findIndex((l) => l[3]);
  const wrong = /** @type {string[]} */ ([]);
  // The end stands with the finger, or on the nearest line that shows. (Not while the menu that rose for a still finger is up.)
  const away = held.filter((s) => s.leg !== 'leg ' + still && !(still >= 0 && s.leg === 'leg ' + (still + 1))).map((s) => { const y = Math.min(Math.max(s.y, s.first + 14), H - 14); return Math.min(...[s.sy, s.ey].filter((v) => v != null).map((v) => Math.abs(v - y))); });
  const far = away.filter((d) => !(d <= 90)).length;
  if (!word || !held.length) wrong.push('no word was chosen');
  if (far > Math.max(1, away.length * 0.1)) wrong.push(`the end was away from the finger ${far} times of ${away.length}, up to ${Math.round(Math.max(...away))} px`);
  if (seen.some((s) => s.out)) wrong.push('something outside the letter was chosen');
  if (still < 0 && held.some((s) => s.sheet && s.t > 500)) wrong.push('the menu rose with the finger on the handle');
  let fastest = 0;
  for (let i = 6; i < held.length; i++) fastest = Math.max(fastest, Math.abs(held[i].top - held[i - 6].top) / Math.max(60, held[i].t - held[i - 6].t) * 1000);
  if (still < 0 && fastest > 650) wrong.push(`the page ran at ${Math.round(fastest)} px/s`);
  const last = held[held.length - 1], end = up[up.length - 1], before = up.filter((s) => s.t - last.t < 800).pop() || last;   // the menu rises after that, and scrolls the words clear of itself
  if (/over the top|foot of/.test(name) && Math.abs(last.top - 1500) < 60) wrong.push('the page did not roll on');
  if (/margin/.test(name) && last.top !== held[0].top) wrong.push(`the page rolled by itself, ${last.top - held[0].top} px`);
  if (Math.abs(before.top - last.top) > 130) wrong.push(`the page ran on ${before.top - last.top} px after the lift`);
  if (Math.abs(end.len - last.len) > 140) wrong.push(`the selection changed by ${end.len - last.len} characters after the lift`);
  if (!end.sheet) wrong.push('no menu rose after the lift');
  else if (end.ey > end.sheetTop && end.sy > end.sheetTop) wrong.push('the menu covers the words');
  if (wrong.length && process.env.TRACE) for (const s of process.env.TRACE === 'all' ? held : [...held.slice(-3), ...up.filter((_, i) => i % 3 === 0)]) console.log('      ', JSON.stringify(s));
  if (wrong.length) failed++;
  console.log(`${wrong.length ? 'FAIL' : 'ok  '} ${name}: from "${word}" ${last.len} characters, the page ${Math.round(Math.abs(last.top - held[0].top))} px at up to ${Math.round(fastest)} px/s${wrong.length ? '\n       ' + wrong.join('\n       ') : ''}`);
}
// A word held from the first touch, and a tap on a verse: the menu rises and stays, and the words stay chosen.
/** @type {[string, string, string][]} */
const HOLDS = [
  ['a word held in a letter', 'letter:death-and-awakening:3', ''], ['a touch Safari took for itself', 'letter:death-and-awakening:3', 'lost'],
  ['a word held in the Bible', 'bible:john:3:16', ''], ['a tap on a verse', 'bible:john:3:16', 'tap'],
];
let there = '';
for (const [name, where, how] of HOLDS) {
  if (where !== there) {
    there = where;
    await page.goto(url + '?p=' + encodeURIComponent(where), { waitUntil: 'load' });
    await page.waitForSelector('.pager-page.is-active [data-hl-key]', { timeout: 60000 });
    await sleep(3000);
  } else { await page.evaluate(() => { const s = getSelection(); if (s) s.removeAllRanges(); }); await sleep(900); }
  const at = await page.evaluate(() => {
    for (let y = 300; y < innerHeight - 160; y += 4) {
      const h = document.caretRangeFromPoint(180, y), on = document.elementFromPoint(180, y), n = /** @type {any} */ (h && h.startContainer);
      if (h && n.nodeType === 3 && on && on.closest('[data-hl-key]') && !on.closest('.fn-ref') && /[A-Za-z]{5}/.test(n.data.slice(Math.max(0, h.startOffset - 4), h.startOffset + 5))) return { x: 180, y };
    }
    return null;
  });
  /** @type {any} */ let r = null;
  if (at && how === 'tap') {
    await page.touchscreen.tap(at.x, at.y);
    await sleep(2500);
    r = await page.evaluate(() => ({ word: '', words: String(getSelection()), menu: !!document.querySelector('.sel-toolbar') }));
  } else if (at) r = await page.evaluate(holdWord, { ...at, lost: how === 'lost' });
  const good = !!r && r.menu && r.words.trim().length > 1 && (!r.word || r.words === r.word);
  if (!good) failed++;
  console.log(`${good ? 'ok  ' : 'FAIL'} ${name}: ${r ? `"${r.words.slice(0, 30)}" chosen, the menu ${r.menu ? 'stands' : 'is not there'}` : 'no word found'}`);
}
await page.goto(url + PAGE, { waitUntil: 'load' });
await page.waitForSelector('.pager-page.is-active [data-hl-key]', { timeout: 60000 });
await sleep(2500);
await page.evaluate(putFinger);
// Every footnote number of the letter, pressed on and just beside: the caret stands where the finger is.
const presses = await page.evaluate(async () => {
  const c = /** @type {any} */ (window).__finger.column(); let tried = 0; const bad = [];
  for (const n of c.querySelectorAll('.fn-ref')) {
    n.scrollIntoView({ block: 'center' }); await new Promise((r) => setTimeout(r, 40));
    const b = n.getBoundingClientRect();
    for (const [dx, dy] of [[0, 0], [-12, 0], [12, 0], [0, -10], [0, 12]]) {
      const x = b.left + b.width / 2 + dx, y = b.top + b.height / 2 + dy, h = document.caretRangeFromPoint(x, y); if (!h) continue;
      tried++;
      const e = /** @type {any} */ (h.startContainer.nodeType === 1 ? h.startContainer : h.startContainer.parentElement), r = document.createRange();
      r.setStart(h.startContainer, Math.max(0, h.startOffset - 1)); if (h.startContainer.nodeType === 3) r.setEnd(h.startContainer, Math.min(h.startContainer.textContent.length, h.startOffset + 1));
      const q = [...r.getClientRects()]; if (!q.length) q.push(e.getBoundingClientRect());
      if (!q.some((s) => Math.abs((s.top + s.bottom) / 2 - y) < 50)) bad.push(n.textContent + ' ' + dx + ',' + dy);
    }
  }
  return { tried, bad };
});
if (presses.bad.length || presses.tried < 20) failed++;
console.log(`${presses.bad.length || presses.tried < 20 ? 'FAIL' : 'ok  '} ${presses.tried} presses round the footnote numbers, ${presses.bad.length} land elsewhere ${presses.bad.slice(0, 5).join(' | ')}`);
if (errors.length) { failed++; console.log('FAIL page errors: ' + errors.join(' | ')); }
await browser.close(); server.close();
console.log(failed ? `e2e:select FAIL, ${failed} of ${CASES.length + HOLDS.length + 1}` : 'e2e:select PASS');
process.exit(failed ? 1 : 0);
