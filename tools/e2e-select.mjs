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

const W = 390, H = 844, LETTER = 'letter:death-and-awakening:3';
const sleep = (/** @type {number} */ ms) => new Promise((r) => setTimeout(r, ms));
const { url } = await serveOwnTree();
const init = `(${beApple})(); try { localStorage.setItem('vot-state', JSON.stringify({ theme: 'dark', hasSeenWelcome: true, settings: {} })); } catch (_e) { /* none */ }`;
/** @type {any} */ let browser;
if (process.env.SELECT_WEBKIT) browser = await createRequire(process.env.SELECT_WEBKIT + '/package.json')('playwright').webkit.launch();
else browser = await (await import('puppeteer')).default.launch({ headless: true, args: ['--no-sandbox', '--disable-dev-shm-usage', '--disable-gpu'] });
/** @type {string[]} */ const errors = [];
/** Until nothing of the page has changed or moved for half a second. @param {any} page */
const settled = (page) => page.evaluate(() => new Promise((done) => {
  const began = performance.now(), col = () => document.querySelector('.pager-page.is-active .screen-scroll'); let last = began, at = -1;
  const seen = new MutationObserver(() => { last = performance.now(); }); seen.observe(document.body, { subtree: true, childList: true, attributes: true });
  const ask = () => { const y = col()?.scrollTop || 0, now = performance.now(); if (y !== at) { at = y; last = now; } if (now - last > 500 || now - began > 20000) { seen.disconnect(); done(null); } else requestAnimationFrame(ask); };
  ask();
}));
/** A reader of his own, with that page open and at rest. @param {string} where @param {any} [glass] without it an iPhone's @param {string} [first] runs before the app */
async function reader(where, glass = { width: W, height: H, deviceScaleFactor: 1, isMobile: true, hasTouch: true }, first = init) {
  /** @type {any} */ let page;
  if (process.env.SELECT_WEBKIT) {
    page = await (await browser.newContext({ bypassCSP: true, viewport: { width: W, height: H }, isMobile: true, hasTouch: true, serviceWorkers: 'block' })).newPage();
    await page.addInitScript(first);
  } else {
    page = await (await browser.createBrowserContext()).newPage();
    await page.setViewport(glass); await page.evaluateOnNewDocument(first);
  }
  page.on('pageerror', (/** @type {any} */ e) => errors.push(String((e && e.message) || e).slice(0, 200)));
  await page.goto(url + '?p=' + encodeURIComponent(where), { waitUntil: 'load' });
  await page.waitForSelector('.pager-page.is-active [data-hl-key]', { timeout: 60000 });
  await settled(page); await page.evaluate(putFinger);
  return page;
}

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
const drags = CASES.map(([name, which, at, legs]) => async () => {
  const page = await reader(LETTER);
  await page.evaluate(() => { /** @type {any} */ (window).__finger.column().scrollTop = 1500; }); await settled(page);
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
  if (seen.some((s, i) => s.out && (!seen[i + 1] || seen[i + 1].out))) wrong.push(   // for one frame, on a busy PC, the app has not been told yet
    'something outside the letter was chosen');
  // (A frame that comes half a second or more after the last still has the sheet as it was: its fade runs in frames.)
  if (still < 0 && held.some((s, i) => s.sheet && s.t > 500 && s.t - (held[i - 1]?.t || 0) < 500)) wrong.push('the menu rose with the finger on the handle');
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
});
// A word held from the first touch, and a tap on a verse: the menu rises and stays, and the words stay chosen.
/** @type {[string, string, string][]} */
const HOLDS = [
  ['a word held in a letter', 'letter:death-and-awakening:3', ''], ['a touch Safari took for itself', 'letter:death-and-awakening:3', 'lost'],
  ['a word held in the Bible', 'bible:john:3:16', ''], ['a tap on a verse', 'bible:john:3:16', 'tap'],
];
const holds = HOLDS.map(([name, where, how]) => async () => {
  const page = await reader(where);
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
    await page.waitForSelector('.sel-toolbar', { timeout: 20000 }).catch(() => null); await settled(page);
    r = await page.evaluate(() => ({ word: '', words: String(getSelection()), menu: !!document.querySelector('.sel-toolbar') }));
  } else if (at) r = await page.evaluate(holdWord, { ...at, lost: how === 'lost' });
  const good = !!r && r.menu && r.words.trim().length > 1 && (!r.word || r.words === r.word);
  if (!good) failed++;
  console.log(`${good ? 'ok  ' : 'FAIL'} ${name}: ${r ? `"${r.words.slice(0, 30)}" chosen, the menu ${r.menu ? 'stands' : 'is not there'}` : 'no word found'}`);
});
// Every footnote number of the letter, pressed on and just beside: the caret stands where the finger is.
const numbers = async () => {
 const page = await reader(LETTER);
 const presses = await page.evaluate(async () => {
  const c = /** @type {any} */ (window).__finger.column(); let tried = 0; const bad = [];
  for (const n of c.querySelectorAll('.fn-ref')) {
    n.scrollIntoView({ block: 'center' }); await new Promise((r) => requestAnimationFrame(r));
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
};
// A finger that rests where Chrome on Android finds no word (right of the middle of a word's last letter, between two lines, on
// a number's wide tap area): the word comes under it, and not one pixel changes (hold-aim.js). A Chrome without a phone
// chooses nothing at a hold, so what is asked is what Chrome would find: the letter under the finger, while it rests. On and beside
// a number the word is then chosen as Chrome does it, and still stands with its sheet once the finger has lifted.
const rests = [['a letter', LETTER], ['the Bible', 'bible:john:3:16']].map(([name, where]) => async () => {
  const finds = (/** @type {number} */ x, /** @type {number} */ y) => {
    const c = /** @type {any} */ (document).caretPositionFromPoint(x, y), on = document.elementFromPoint(x, y), n = c && c.offsetNode;
    if (!n || n.nodeType !== 3 || !on || on.closest('.fn-ref') || !/\p{L}/u.test(n.data[c.offset] || '')) return false;
    const r = document.createRange(); r.setStart(n, c.offset); r.setEnd(n, c.offset + 1);
    const b = r.getClientRects()[0];
    return !!b && y >= b.top && y <= b.bottom;
  };
  /** What Chrome on Android then does: it chooses the word there, and sends its menu event. */
  const chooses = (/** @type {number} */ x, /** @type {number} */ y) => {
    const c = /** @type {any} */ (document).caretPositionFromPoint(x, y), t = c.offsetNode.data, r = document.createRange(), s = /** @type {Selection} */ (getSelection());
    r.setStart(c.offsetNode, t.slice(0, c.offset).search(/\p{L}*$/u)); r.setEnd(c.offsetNode, c.offset + /^\p{L}*/u.exec(t.slice(c.offset))[0].length);
    s.removeAllRanges(); s.addRange(r);
    /** @type {Element} */ (document.elementFromPoint(x, y)).dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: x, clientY: y }));
    return String(r);
  };
  const phone = await reader(where, { width: 360, height: 740, deviceScaleFactor: 1, isMobile: true, hasTouch: true }, `try { localStorage.setItem('vot-state', JSON.stringify({ theme: 'dark', hasSeenWelcome: true, settings: {} })); } catch (_e) { /* none */ }`);
  const hand = await phone.createCDPSession();
  /** The text on the screen, without the bar over it, whose icons are drawn anew now and then. */
  const shot = async () => Buffer.from(await phone.screenshot({ captureBeyondViewport: false, clip: { x: 0, y: 125, width: 360, height: 610 } }));
    // Where the most footnote numbers show; the Bible has none.
    await phone.evaluate(() => {
      const col = /** @type {HTMLElement} */ (document.querySelector('.pager-page.is-active .screen-scroll')), at = [...col.querySelectorAll('.fn-ref')].map((n) => n.getBoundingClientRect().top + col.scrollTop - 200);
      const shown = (/** @type {number} */ y) => at.filter((n) => n >= y && n < y + innerHeight - 300).length;
      col.scrollTop = at.length ? at.reduce((a, b) => (shown(b) > shown(a) ? b : a)) : 1500;
    });
    await settled(phone);
    const places = await phone.evaluate(() => {
      const col = /** @type {Element} */ (document.querySelector('.pager-page.is-active .screen-scroll')), w = document.createTreeWalker(col, NodeFilter.SHOW_TEXT), r = document.createRange();
      const ends = /** @type {any[]} */ ([]), gaps = /** @type {any[]} */ ([]), nums = /** @type {any[]} */ ([]); let t;
      const shows = (/** @type {DOMRect} */ q) => q && q.width && q.top > 190 && q.bottom < innerHeight - 90;
      while ((t = /** @type {Text} */ (w.nextNode()))) {
        const el = /** @type {Element} */ (t.parentElement);
        if (!el.closest('[data-hl-key]') || el.closest('.fn-ref, a, button, [role="button"], [inert]')) continue;
        for (const m of t.data.matchAll(/[A-Za-z]{2,}(?= [A-Za-z])/g)) {
          r.setStart(t, m.index + m[0].length - 1); r.setEnd(t, m.index + m[0].length);
          const q = r.getClientRects()[0];
          if (shows(q)) { ends.push({ x: q.left + q.width * 0.85, y: (q.top + q.bottom) / 2 }); gaps.push({ x: q.left - 2, y: q.bottom + 1.5 }); }
        }
      }
      for (const n of col.querySelectorAll('.fn-ref')) { const q = n.getBoundingClientRect(); if (shows(q)) nums.push({ x: q.left - 9, y: q.top + q.height / 2 + 4, num: 1 }, { x: q.left + q.width / 2, y: q.top + q.height / 2, num: 1 }); }
      const some = (/** @type {any[]} */ a, /** @type {number} */ k) => a.filter((_, i) => i % Math.max(1, Math.floor(a.length / k)) === 0).slice(0, k);
      return [...some(ends, 2), ...some(gaps, 1), ...nums.slice(0, 2)];
    });
    const bad = /** @type {string[]} */ ([]); let without = 0;
    for (const { x, y, num } of places) {
      if (!await phone.evaluate(finds, x, y)) without++;
      const before = await shot();
        const held = hand.send('Input.synthesizeTapGesture', { x, y, duration: num ? 3000 : 1500, tapCount: 1, gestureSourceType: 'touch' });   // (a finger of touchStart clicks as it lifts, however long it was)
      await phone.waitForFunction(finds, { timeout: 3000 }, x, y).catch(() => null);
      const word = await phone.evaluate(finds, x, y), same = before.equals(await shot());
      const chosen = word && num ? await phone.evaluate(chooses, x, y) : '';
      await held; await settled(phone);
      const kept = !chosen || await phone.evaluate((/** @type {string} */ w) => String(getSelection()) === w && !!document.querySelector('.sel-toolbar'), chosen);
      const left = await phone.evaluate(() => !!document.getElementById('hold-aim'));
      if (!word || left || !same || !kept) bad.push(`${Math.round(x)},${Math.round(y)}:${word ? '' : ' no word'}${left ? ' something is left behind' : ''}${same ? '' : ' the picture changed'}${kept ? '' : ' its lift lets the word go'}`);
      await phone.evaluate(() => { const s = getSelection(); if (s) s.removeAllRanges(); });
      // the sheet goes, and the page goes back from where it had moved it: a busy machine takes its time over both
      await phone.waitForFunction(() => !document.querySelector('.sel-toolbar'), { timeout: 10000 }).catch(() => {});
      await settled(phone);
    }
    const good = !bad.length && places.length >= 3 && without > 1 && (name !== 'a letter' || places.some((p) => p.num));
    if (!good) failed++;
    console.log(`${good ? 'ok  ' : 'FAIL'} a finger resting in ${name}: ${places.length} places, ${without} without a word for Chrome, ${bad.length} of them left so or changed ${bad.slice(0, 6).join(' | ')}`);
});
const todo = [...(process.env.SELECT_WEBKIT ? [] : rests), ...drags, ...holds, numbers];
await Promise.all(Array.from({ length: 5 }, async () => { for (let one = todo.shift(); one; one = todo.shift()) await one(); }));
if (errors.length) { failed++; console.log('FAIL page errors: ' + errors.join(' | ')); }
console.log(failed ? `${failed} things wrong` : 'ok: a selection follows the finger');
browser.process?.()?.kill('SIGKILL'); process.exit(failed ? 1 : 0);
