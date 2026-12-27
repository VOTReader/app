/**
 * tools/e2e-page-turn.mjs - a page turn is one slide of real pages, whichever way it was asked for (12-22).
 *
 * WHY. Corbin (12-21): "completely redesign the switching from one, like a swipe from one page to the next, and tapping
 * the next button. Right now, those use two different images, and the swipe one is not very good because some elements
 * don't load in until after the swipe is already finished. It's like a different engine."
 * This walk turns pages the way a finger does (touches through Chrome's own input path at a phone's size) and films
 * every one. For each kind of neighbour, by swipe and by the Next card at the end of the page:
 *   T1  the page that slides in IS the page landed on: its column, heading, first and last words and end card are the
 *       same DOM nodes before the turn and after it;
 *   T2  both ways slide (the page is seen on its way in), and both end on the same picture, pixel for pixel;
 *   T3  nothing on the whole screen changes between the landing frame and 1.5 s later;
 *   T4  the page is complete on its way in: a frame taken mid-slide shows what the landed page shows;
 *   T5  the frame round the pages stands still: no icon of the top bar moves, comes or goes.
 * And, once each:
 *   Q1  ten quick taps on Next land ten pages on, never stuck, never short;
 *   Q2  a second flick during a slide takes over from where the page is (no jump back, no lost turn);
 *   Q3  a drag let go early goes back to a page that is exactly what it was;
 *   Q4  a slanted, mostly downward drag scrolls and never turns; a page keeps its own scroll place both ways;
 *   Q5  the arrow keys, the autoscroll's page turn and a phone at 360 wide turn the same way;
 *   Q6  reduced motion: the same page, the same picture, no slide.
 *
 * Run (after npm run build; ~5 min):  node tools/e2e-page-turn.mjs [--only RE] [--tree DIR] [--film DIR] [--tag NAME]
 *                                     [--json FILE] [--theme light] [--measure]
 *   --tree   another build's assets folder, e.g. the one before this engine (every check is made from the glass, so the
 *            same walk runs on both)
 *   --theme  the theme of every case that names none (dark without it)
 *   --film   a strip of frames for every turn, DIR/<case>-<way>-<tag>.png
 *   --measure prints and exits 0
 */
import puppeteer from 'puppeteer';
import { mkdirSync, writeFileSync } from 'node:fs';
import { resolve, join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { decodePng, diff, encodePng, probe, putReader, markPage, readTurn, seenEverything, serveTree, shiftOf, sleep } from './e2e-page-turn-lib.mjs';
import { placeName, placeOfKey, navOfPlace, nextPlace, placeKey } from '../app/src/main/assets/src/utils/reading-order.js';

const argv = process.argv.slice(2);
const opt = (k) => { const i = argv.indexOf(k); return i >= 0 ? argv[i + 1] : null; };
const HERE = dirname(fileURLToPath(import.meta.url));
const TREE = resolve(opt('--tree') || join(HERE, '../app/src/main/assets'));
const ONLY = opt('--only') ? new RegExp(opt('--only')) : null;
const FILM = opt('--film') ? resolve(opt('--film')) : null;
const TAG = opt('--tag') || 'now';
const THEME = opt('--theme') || undefined;
const MEASURE = argv.includes('--measure');
if (FILM) mkdirSync(FILM, { recursive: true });

const H = 915;

/* Every kind of neighbour there is, by the page before it. `marks`: the neighbour is highlighted, noted, bookmarked. */
const CASES = [
  { id: 'chapter', from: 'genesis:1' },
  { id: 'chapter-marked', from: 'genesis:1', marks: true },
  { id: 'chapter-light-180', from: 'genesis:1', marks: true, theme: 'light', settings: { fontScale: '1.8' } },
  { id: 'book-to-book', from: 'genesis:50' },
  { id: 'bible-to-volumes', from: 'revelation:22' },
  { id: 'preface-to-letter', from: 'volume-one:a-word-of-warning', theme: 'light' },
  { id: 'letter', from: 'volume-one:chosen-by-god', marks: true },
  { id: 'letter-180', from: 'volume-one:chosen-by-god', settings: { fontScale: '1.8' } },
  { id: 'long-letter', from: 'lords-rebuke:shiloh' },
  { id: 'volume-to-volume', from: 'volume-seven:the-last-trumpet-before-the-time' },
  { id: 'rebuke-to-words', from: 'lords-rebuke:overthrow' },
  { id: 'words', from: 'wtlb-one:introduction', theme: 'light' },
  { id: 'words-to-words', from: 'wtlb-one:a-psalm-of-david' },
  { id: 'blessed-to-flock', from: 'the-blessed:blessed-are-those-who-serve-me-as-i-have-loved-them' },
  { id: 'holy-days', from: 'holy-days:consider-my-love' },
  { id: 'holy-days-to-garden', from: 'holy-days:the-feasts-of-the-lord' },
  { id: 'garden-to-study', from: 'garden-door' },
  { id: 'study', from: 'bible-study-purity:purity-ch1' },
  { id: 'study-to-study', from: 'bible-study-odds-chart:odds-chart-ch1' },
  { id: 'study-to-matthew', from: 'bible-study-purity:purity-ch6' },
  { id: 'matthew-study', from: 'matthew:5' },
  { id: 'matthew-to-answers', from: 'matthew:28' },
  { id: 'answers', from: 'answers:answers-main-page' },
  { id: 'answers-proceed', from: 'answers:regarding-the-flat-earth-theory' },
];
const EXTRAS = ['ten-taps', 'take-over', 'let-go', 'slant-and-places', 'keys', 'autoscroll', 'narrow-360', 'reduced-motion', 'player', 'focus', 'listening', 'listening-letter'];

const fails = [];
const out = { tree: TREE, cases: {} };
const line = (s) => process.stdout.write(s + '\n');

/* ── the browser, one page ── */
const { server, url } = await serveTree(TREE);
const browser = await puppeteer.launch({ headless: true, protocolTimeout: 120000, args: ['--no-sandbox', '--disable-dev-shm-usage', '--autoplay-policy=no-user-gesture-required', '--disable-features=CollectWebGPUSupportMetrics', '--force-color-profile=srgb'] });
const page = (await browser.pages())[0] || await browser.newPage();
page.setDefaultTimeout(60000);
let W = 412;
const size = (w) => { W = w; return page.setViewport({ width: w, height: H, deviceScaleFactor: 1, isMobile: true, hasTouch: true }); };
await size(412);
const cdp = await page.createCDPSession();
const errors = [];
page.on('pageerror', (e) => errors.push(String(e && e.message || e).slice(0, 200)));
await page.evaluateOnNewDocument(probe);
await page.goto(url, { waitUntil: 'domcontentloaded' });
await page.waitForFunction(() => !!(window.StateStore && window.WelcomedFlagStore && document.getElementById('root').children.length), { timeout: 60000 });
await sleep(800);
await page.evaluate(seenEverything);
await sleep(400);

/* ── a page, ready to be turned ── */
const words = (s) => String(s).replace(/\s+/g, ' ').trim();
const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
/* the heading a place carries on the glass. The words come from the reading order; quotes and dashes are left loose. */
const headingRe = (key) => {
  const p = placeOfKey(key); const n = placeName(p);
  if (p.kind === 'garden' || p.kind === 'garden-door') return /Garden/i;
  return new RegExp(esc(words(n.title)).replace(/["'\u2018\u2019\u201c\u201d]/g, '.').replace(/ /g, '\\s'), 'i');
};

/** Seed the reader onto a page and wait until it is on the glass and quiet. @param {string} key @param {any} [o] */
async function openAt(key, o = {}) {
  const nav = navOfPlace(placeOfKey(key));
  await page.evaluate(putReader, { nav, settings: o.settings, theme: o.theme || THEME, places: o.places });
  await page.reload({ waitUntil: 'domcontentloaded' });
  const re = headingRe(key);
  await page.waitForFunction((src) => { const l = window.__pt && window.__pt.live(); return !!l && new RegExp(src, 'i').test(l.name) && l.parts.first > 0 || (!!l && /Garden/.test(src)); }, { timeout: 45000 }, re.source);
  await page.evaluate(() => document.fonts.ready.then(() => 1));
  await sleep(o.settle || 1500);
}

async function setMarks(key) {
  // the neighbour's first three blocks: open it once to read their keys and words, mark them, come back
  await openAt(key);
  const b = await page.evaluate(() => { const at = document.elementFromPoint(innerWidth / 2, innerHeight * 0.55).closest('.screen-scroll'); const k = [...at.querySelectorAll('[data-hl-key]')].filter((e) => !e.querySelector('[data-hl-key]')).slice(0, 3); return { keys: k.map((e) => e.getAttribute('data-hl-key')), text: k.map((e) => e.textContent.trim().split(/\s+/).slice(1, 6).join(' ')) }; });
  await page.evaluate(markPage, b);
}

/* ── fingers ── */
const touch = (type, x, y) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' || type === 'touchCancel' ? [] : [{ x, y, id: 1, radiusX: 8, radiusY: 8, force: 0.6 }] });
/** A finger along points [x, y, at ms], each sent at its moment. @param {[number, number, number][]} path @param {boolean} [stay] */
async function finger(path, stay = false) {
  const t0 = Date.now();
  await touch('touchStart', path[0][0], path[0][1]);
  for (const [x, y, at] of path.slice(1)) { const wait = at - (Date.now() - t0); if (wait > 0) await sleep(wait); await touch('touchMove', x, y); }
  const last = path[path.length - 1];
  if (!stay) await touch('touchEnd', last[0], last[1]);
  return Date.now();
}
/** An ordinary swipe: 60% of the width in `ms`, quick in the middle. @param {'next' | 'prev'} way */
const swipePath = (way, ms = 170, part = 0.6, y = 470) => {
  const s = way === 'next' ? -1 : 1; const x0 = way === 'next' ? W * 0.82 : W * 0.18; const n = Math.max(6, Math.round(ms / 14));
  return Array.from({ length: n + 1 }, (_, i) => { const p = i / n; return /** @type {[number, number, number]} */ ([Math.round(x0 + s * W * part * (p * p * (3 - 2 * p))), Math.round(y - 6 * p), Math.round(ms * p)]); });
};
/** A quick flick: a finger still at speed as it lifts, where swipePath's has all but stopped. @param {'next' | 'prev'} way */
const flickPath = (way, ms = 90, part = 0.5) => swipePath(way, ms * 2, part * 2).filter(([, , at]) => at <= ms);
const tapAt = async (x, y) => { await touch('touchStart', x, y); await sleep(40); await touch('touchEnd', x, y); };
/** Wait, and note what comes and goes over the page meanwhile (a toast, a pill that changes its words). */
const watch = async (ms) => { const over = []; for (const end = Date.now() + ms; Date.now() < end; await sleep(300)) over.push(...await page.evaluate(() => window.__pt.over())); return { over }; };
const find = (src, sel) => page.evaluate((a, b) => window.__pt.find(a, b), src, sel);

/* ── the film ── */
async function record(act, { after = 1700 } = {}) {
  const frames = [];
  const on = (f) => { frames.push({ t: f.metadata.timestamp * 1000, data: f.data }); cdp.send('Page.screencastFrameAck', { sessionId: f.sessionId }).catch(() => {}); };
  cdp.on('Page.screencastFrame', on);
  await page.evaluate(() => window.__pt.start());
  await cdp.send('Page.startScreencast', { format: 'png', everyNthFrame: 1, maxWidth: W, maxHeight: H });
  await sleep(180);
  const before = await page.evaluate(() => window.__pt.pages());
  const overWas = await page.evaluate(() => window.__pt.over());
  const tAct = Date.now();
  const extra = await act();
  await sleep(after);
  await cdp.send('Page.stopScreencast');
  cdp.off('Page.screencastFrame', on);
  const rec = await page.evaluate(() => window.__pt.stop());
  const pages = await page.evaluate(() => window.__pt.pages());
  const box = await page.evaluate(() => window.__pt.box());
  const over = [...overWas, ...((extra && extra.over) || []), ...await page.evaluate(() => window.__pt.over())];   // the player, a pill, a toast on its way out: not the page's
  const final = decodePng(Buffer.from(await page.screenshot({ encoding: 'binary', type: 'png' })));
  return { frames, before, pages, box, over, rec, final, tAct, extra };
}
const frameImg = (f) => f.img || (f.img = decodePng(Buffer.from(f.data, 'base64')));

/** One turn, checked. @param {string} id @param {string} way @param {() => Promise<any>} act @param {RegExp} to @param {{ slides?: boolean, mask?: boolean, goesOn?: boolean }} [o] goesOn: the page scrolls or lights up by itself once it is there */
async function turn(id, way, act, to, o = {}) {
  const r = await record(act);
  const bad = []; const say = (m) => bad.push(m);
  const live = r.pages.find((p) => p.live) || null;
  const t = readTurn(r.rec.samples, to);
  const res = { landed: !!(live && to.test(live.name)), name: live && live.name, steps: t.steps, landMs: t.landAt ? Math.round(t.landAt - r.tAct) : null, frames: r.frames.length };
  if (!res.landed) say(`landed on "${live ? live.name : 'nothing'}", not ${to}`);
  // T1: the same nodes
  const was = r.before.filter((p) => to.test(p.name) && !p.live)[0] || null;
  if (!was) say('the page was not there before the turn');
  else if (live) { const other = Object.keys(was.parts).filter((k) => was.parts[k] !== live.parts[k]); res.sameNodes = !other.length; if (other.length) say('the page landed on is not the page that was waiting: ' + other.join(', ') + ' replaced'); }
  // T2: it slid
  if (o.slides !== false && t.steps < 4) say(`no slide: the page was seen at ${t.steps} places on its way in`);
  if (o.slides === false && t.steps > 0) say(`it slid (${t.steps} places) where it should be still`);
  // T5: the frame stands still: no icon of the bar moves, comes or goes
  const bars = [...new Set(r.rec.samples.map((s) => s.bar).filter(Boolean))];
  if (bars.length > 1) say('the bar\'s icons moved: ' + bars.join(' -> '));
  // T3: nothing changes once it has landed
  if (t.landAt) {
    // A page that goes on by itself is held against the picture it landed with, not the one it reached later.
    const there = o.goesOn ? r.frames.find((f) => f.t > t.landAt + 10) : null;
    const rest = there ? frameImg(there) : r.final;
    const skip = o.mask ? r.over : [];
    const whole = { x: 0, y: 0, w: W, h: H };
    let worst = null;
    for (const f of o.goesOn ? [] : r.frames.filter((x) => x.t > t.landAt + 20)) { const d = diff(frameImg(f), r.final, whole, { skip, tol: 2 }); if (d.bad > 0 && (!worst || d.bad > worst.bad)) worst = { ...d, at: Math.round(f.t - t.landAt), f }; }
    res.late = worst ? { px: worst.bad, box: worst.box, at: worst.at } : null;
    if (worst) {
      const seen = r.rec.muts.filter((m) => m.t > t.landAt + 20).slice(0, 400);
      const kinds = {}; for (const m of seen) { const k = (m.k === 'attributes' ? m.at + ' [' + m.a + '] ' + (m.was || '') + ' -> ' + (m.now || '') : m.at + ' +' + (m.add || []).join(',') + ' -' + (m.rem || []).join(',')).slice(0, 170); kinds[k] = (kinds[k] || 0) + 1; }
      res.lateWhy = Object.entries(kinds).sort((a, b) => b[1] - a[1]).slice(0, 8).map(([k, n]) => n + 'x ' + k);
      say(`something changed ${worst.at} ms after landing: ${worst.bad} pixels in ${JSON.stringify(worst.box)}`);
    }
    // T4: complete on its way in
    const mid = r.frames.filter((f) => f.t > (t.first || 0) && f.t < t.landAt - 4);
    let worstMid = null;
    for (const f of mid) {
      const near = r.rec.samples.filter((q) => q.t > f.t - 260 && q.t < f.t + 130).flatMap((q) => q.p.filter((p) => to.test(p.n)).map((p) => p.x));
      if (!near.length) continue;
      const m = shiftOf(frameImg(f), rest, r.box, Math.min(...near) - 3, Math.max(...near) + 3);
      if (Math.abs(m.x) > W * 0.8) continue;
      const box = m.x >= 0 ? { ...r.box, x: r.box.x + m.x, w: r.box.w - m.x } : { ...r.box, w: r.box.w + m.x };
      const d = diff(frameImg(f), rest, box, { bx: -m.x, tol: 40, skip: r.over, loose: true });
      if (!worstMid || d.pct > worstMid.pct) worstMid = { pct: d.pct, box: d.box, x: m.x, f, mad: m.mad, near: [Math.round(Math.min(...near)), Math.round(Math.max(...near))] };
    }
    res.mid = worstMid ? { pct: worstMid.pct, at: worstMid.x, of: mid.length } : null;
    if (worstMid && worstMid.pct > (o.goesOn ? 1 : 0.3)) say(`the page was not finished on its way in: ${worstMid.pct}% of it differs from the landed page (${JSON.stringify(worstMid.box)}, ${worstMid.x} px from rest)`);
  }
  res.tasks = r.rec.tasks.filter((k) => k.t > r.tAct - 50 && t.landAt && k.t < t.landAt + 50).map((k) => k.ms);
  if (FILM) await strip(id, way, r, t);
  return { res, bad, r, t };
}

/** A strip of frames: before, the slide, the landing, and 0.3 s later. */
async function strip(id, way, r, t) {
  const land = t.landAt || r.tAct + 400; const start = Math.min(land - 40, Math.max(r.tAct, (t.first || r.tAct) - 30));
  const want = [r.tAct - 60, ...Array.from({ length: 7 }, (_, i) => start + (land - start) * i / 6), land + 40, land + 120, land + 300, land + 1200];
  const pick = want.map((w) => { let best = r.frames[0]; for (const f of r.frames) if (f.t <= w + 8 && f.t >= best.t) best = f; return { f: best, ms: Math.round(w - r.tAct) }; });
  const sheet = await browser.newPage();
  const w = 190;
  await sheet.setViewport({ width: (w + 8) * pick.length + 8, height: Math.round(w * H / W) + 40, deviceScaleFactor: 1 });
  await sheet.setContent(`<body style="margin:0;background:#3a3a3a;font:12px system-ui;color:#eee"><div style="padding:6px 8px 4px">${id} · ${way} · ${TAG}${t.landAt ? ` · landed ${Math.round(t.landAt - r.tAct)} ms after the ${way === 'swipe' ? 'finger came down' : 'tap'}` : ' · never landed'}</div><div style="display:flex;gap:8px;padding:0 8px">${pick.map((p) => `<div><img width="${w}" src="data:image/png;base64,${p.f ? p.f.data : ''}"><div style="opacity:.75">${p.ms} ms</div></div>`).join('')}</div></body>`);
  await sheet.screenshot({ path: join(FILM, `${id}-${way}-${TAG}.png`), fullPage: true });
  await sheet.close();
}

const nextCard = async () => {
  const at = await find('.', '.bottom-nav-card.next') || await find('^ (Next|Proceed to:)', '.ans-row');   // Answers ends its pages in rows of its own
  if (!at) throw new Error('no Next card at the end of the page');
  await sleep(500);
  return page.evaluate(() => { const at = document.elementFromPoint(innerWidth / 2, innerHeight * 0.4).closest('.screen-scroll'); const b = [...at.querySelectorAll('.bottom-nav-card.next')].pop() || [...at.querySelectorAll('.ans-row')].find((r) => /^(Next|Proceed to:)/.test(r.textContent)); const q = b.getBoundingClientRect(); return { x: q.left + q.width / 2, y: q.top + q.height / 2 }; });
};

function report(id, way, x) {
  out.cases[id] = { ...(out.cases[id] || {}), [way]: { ...x.res, bad: x.bad } };
  line(`${x.bad.length ? 'FAIL' : 'ok  '} ${id.padEnd(22)} ${way.padEnd(9)} slide ${String(x.res.steps).padStart(2)} places, landed ${x.res.landMs === null ? '-' : x.res.landMs + ' ms'}${x.res.mid ? `, on its way ${x.res.mid.pct}% off (${x.res.mid.of} frames)` : ''}${x.res.tasks && x.res.tasks.length ? ', long tasks ' + x.res.tasks.join('/') : ''}`);
  for (const b of x.bad) { line('       ' + b); fails.push(`${id} ${way}: ${b}`); }
  for (const w of x.res.lateWhy || []) line('         late: ' + w);
}

/* ── every kind of neighbour ── */
for (const c of CASES) {
  if (ONLY && !ONLY.test(c.id)) continue;
  const toKey = nextPlace(placeOfKey(c.from)); const to = headingRe(placeKey(toKey));
  const finals = {};
  try {
    if (c.marks) await setMarks(placeKey(toKey));
    for (const way of ['swipe', 'Next']) {
      await openAt(c.from, c);
      let x;
      if (way === 'swipe') x = await turn(c.id, way, () => finger(swipePath('next')), to);
      else {
        const garden = c.from.startsWith('garden:');
        const at = garden ? await find('^next', 'button') : await nextCard();
        x = await turn(c.id, way, () => tapAt(at.x, at.y), to);
      }
      finals[way] = x.r.final;
      report(c.id, way, x);
    }
    if (finals.swipe && finals.Next) {
      const d = diff(finals.swipe, finals.Next, { x: 0, y: 0, w: W, h: H }, { tol: 12 });   // Chrome shades an icon's soft edge a hair differently from run to run
      out.cases[c.id].same = d.bad;
      if (d.bad && FILM) for (const w of ['swipe', 'Next']) writeFileSync(join(FILM, `${c.id}-end-${w}-${TAG}.png`), encodePng(finals[w]));
      if (d.bad) { fails.push(`${c.id}: swipe and Next end on two pictures: ${d.bad} pixels differ in ${JSON.stringify(d.box)}`); line(`FAIL ${c.id.padEnd(22)} the two ways end on two pictures: ${d.bad} pixels in ${JSON.stringify(d.box)}`); }
      else line(`ok   ${c.id.padEnd(22)} both ways end on the same picture`);
    }
  } catch (e) { fails.push(`${c.id}: ${String(e && e.message || e).slice(0, 300)}`); line(`FAIL ${c.id}: ${String(e && e.message || e).slice(0, 300)}`); }
}

/* ── the hand ── */
const wantExtra = (id) => EXTRAS.includes(id) && (!ONLY || ONLY.test(id));
const check = (id, ok, msg) => { out.cases[id] = { ...(out.cases[id] || {}), [msg]: ok }; line(`${ok ? 'ok  ' : 'FAIL'} ${id.padEnd(22)} ${msg}`); if (!ok) fails.push(`${id}: ${msg}`); };
const guard = async (id, fn) => { if (!wantExtra(id)) return; try { await fn(); } catch (e) { fails.push(`${id}: ${String(e && e.message || e).slice(0, 300)}`); line(`FAIL ${id}: ${String(e && e.message || e).slice(0, 300)}`); } finally { await size(412); await page.emulateMediaFeatures([]); } };

await guard('ten-taps', async () => {
  await openAt('genesis:1', { settings: { arrowLayout: 'nav' } });
  const at = await find('next', 'button.chapter-nav-sticky-arrow, button[aria-label*="Next"]');
  if (!at) throw new Error('no arrow to tap');
  const r = await record(async () => { for (let i = 0; i < 10; i++) { await tapAt(at.x, at.y); await sleep(70); } }, { after: 1500 });
  const live = r.pages.find((p) => p.live);
  check('ten-taps', !!live && /Genesis 11$/.test(live.name), `ten quick taps from Genesis 1 land on Genesis 11 (on "${live && live.name}")`);
  const blank = r.rec.samples.filter((s) => s.t > r.tAct && !s.p.some((p) => Math.abs(p.x) < W)).length;
  check('ten-taps', blank === 0, `a page is on the glass in every frame (${blank} without)`);
});

await guard('take-over', async () => {
  await openAt('genesis:1');
  const r = await record(async () => { await finger(flickPath('next')); await sleep(70); await finger(flickPath('next')); }, { after: 1500 });
  const live = r.pages.find((p) => p.live);
  check('take-over', !!live && /Genesis 3$/.test(live.name), `a second flick during the slide turns the next page too (on "${live && live.name}")`);
  // the glass never jumps: from one frame to the next, a page moves less than a third of the width
  let jump = 0; const last = new Map();
  for (const s of r.rec.samples) { for (const p of s.p) { const q = last.get(p.n); if (q && s.t - q.t < 40 && Math.abs(q.x) < W && Math.abs(p.x) < W) jump = Math.max(jump, Math.abs(p.x - q.x)); last.set(p.n, { x: p.x, t: s.t }); } }
  check('take-over', jump < W / 3, `no page jumps between two frames (largest step ${Math.round(jump)} px)`);
});

await guard('let-go', async () => {
  await openAt('genesis:1');
  const first = decodePng(Buffer.from(await page.screenshot({ encoding: 'binary', type: 'png' })));
  const x0 = W * 0.7; const path = Array.from({ length: 12 }, (_, i) => /** @type {[number, number, number]} */ ([Math.round(x0 - i * 9), 470, i * 28]));
  const r = await record(() => finger(path), { after: 1500 });
  const live = r.pages.find((p) => p.live);
  const moved = Math.max(0, ...r.rec.samples.flatMap((s) => s.p.filter((p) => /Genesis 1$/.test(p.n)).map((p) => -p.x)));
  check('let-go', moved > 50, `the page follows the finger (${Math.round(moved)} px)`);
  check('let-go', !!live && /Genesis 1$/.test(live.name), `let go early, it goes back ("${live && live.name}")`);
  const d = diff(first, r.final, { x: 0, y: 0, w: W, h: H });
  check('let-go', d.bad === 0, `and is exactly what it was (${d.bad} pixels differ)`);
});

await guard('slant-and-places', async () => {
  await openAt('genesis:1');
  const slant = Array.from({ length: 14 }, (_, i) => /** @type {[number, number, number]} */ ([Math.round(300 - i * 9), Math.round(640 - i * 20), i * 16]));
  const r = await record(() => finger(slant), { after: 1200 });
  const live = r.pages.find((p) => p.live);
  const side = Math.max(0, ...r.rec.samples.flatMap((s) => s.p.filter((p) => /Genesis 1$/.test(p.n)).map((p) => Math.abs(p.x))));
  check('slant-and-places', !!live && /Genesis 1$/.test(live.name) && live.top > 60 && side < 1, `a slanted downward drag scrolls (${live && live.top} px) and never moves the page sideways (${Math.round(side)} px)`);
  const kept = live ? live.top : 0;
  await turnTo('next', /Genesis 2$/); await turnTo('prev', /Genesis 1$/);
  const back = await page.evaluate(() => window.__pt.live());
  check('slant-and-places', Math.abs(back.top - kept) <= 1, `the page keeps its own place there and back (${kept} -> ${back.top})`);
});
async function turnTo(way, to) { await finger(swipePath(way)); await page.waitForFunction((s) => new RegExp(s).test((window.__pt.live() || {}).name || ''), { timeout: 6000 }, to.source); await sleep(700); }

await guard('keys', async () => {
  await openAt('genesis:1', { settings: { arrowLayout: 'nav' } });
  const x = await turn('keys', 'ArrowRight', () => page.keyboard.press('ArrowRight'), /Genesis 2$/);
  report('keys', 'ArrowRight', x);
});

await guard('autoscroll', async () => {
  // Psalm 117 is two verses: the autoscroll has nowhere to go, waits until they can have been read, and turns the page itself
  await openAt('psalms:117', { settings: { autoScroll: true, autoScrollNext: true, autoScrollEndMs: 1500 } });
  const at = await find('auto-?scroll|play', '.autoscroll-fab, .as-fab, button');
  if (!at) throw new Error('no autoscroll button');
  const x = await turn('autoscroll', 'autoscroll', async () => {
    await tapAt(at.x, at.y);
    const over = [];
    for (let i = 0; i < 40 && !/118$/.test(await page.evaluate(() => (window.__pt.live() || {}).name || '')); i++) over.push(...(await watch(500)).over);
    return { over };
  }, /Psalms? 118$/, { goesOn: true });
  report('autoscroll', 'autoscroll', x);
});

await guard('narrow-360', async () => {
  await size(360);
  await openAt('volume-one:chosen-by-god');
  report('narrow-360', 'swipe', await turn('narrow-360', 'swipe', () => finger(swipePath('next')), headingRe('volume-one:honor-not-the-day-of-the-dead-honor-god')));
});

await guard('reduced-motion', async () => {
  await page.emulateMediaFeatures([{ name: 'prefers-reduced-motion', value: 'reduce' }]);
  await openAt('genesis:1');
  const at = await nextCard();
  report('reduced-motion', 'Next', await turn('reduced-motion', 'Next', () => tapAt(at.x, at.y), /Genesis 2$/, { slides: false }));
});

await guard('player', async () => {
  await openAt('genesis:1');
  const at = await find('listen', 'button');
  if (!at) throw new Error('no Listen button');
  await tapAt(at.x, at.y); await sleep(1500);
  await page.evaluate(() => { const s = document.elementFromPoint(innerWidth / 2, innerHeight * 0.4).closest('.screen-scroll'); s.scrollTop = 0; });
  await sleep(500);
  report('player', 'swipe', await turn('player', 'swipe', () => finger(swipePath('next')), /Genesis 2$/, { mask: true }));
});

/* Next pressed from the keyboard: the page it stood on is gone, so the new page's heading has the focus, and the arrows go on from it. */
await guard('focus', async () => {
  await openAt('psalms:117');
  const on = () => page.evaluate(() => { const a = document.activeElement; const p = a && a.closest('.pager-page'); const v = document.querySelector('.pager-viewport'); return { tag: a.tagName, text: (a.textContent || '').trim().slice(0, 40), live: !!p && p.classList.contains('is-active'), ring: a.matches(':focus-visible') && getComputedStyle(a).outlineStyle, side: v.scrollLeft }; });
  await page.keyboard.press('Tab');
  await page.evaluate(() => document.querySelector('.pager-page.is-active .bottom-nav-card.next').focus({ preventScroll: true })); await sleep(300);
  report('focus', 'Enter', await turn('focus', 'Enter', () => page.keyboard.press('Enter'), /Psalms? 118$/));
  const a = await on(); line('       ' + JSON.stringify(a));
  check('focus', a.tag === 'H1' && /118/.test(a.text) && a.live && a.side === 0 && a.ring !== 'solid', 'the new page\'s heading has the focus, with no ring, and the strip has not been scrolled');
  report('focus', 'ArrowRight', await turn('focus', 'ArrowRight', () => page.keyboard.press('ArrowRight'), /Psalms? 119$/));
  const b = await on(); check('focus', b.tag === 'H1' && /119/.test(b.text) && b.live, 'and the next page\'s after an arrow');
  await page.keyboard.press('Tab'); await sleep(100);
  const c = await on(); check('focus', c.live && c.tag !== 'H1' && c.ring === 'solid', 'Tab goes on from there, onto ' + c.tag.toLowerCase() + ' "' + c.text + '"');
});

/* The voice reads on into the next page, and the page turns with it: the same slide, onto the same nodes, with the sound going on. */
for (const [id, from] of [['listening', 'psalms:117'], ['listening-letter', 'volume-one:chosen-by-god']]) await guard(id, async () => {
  await openAt(from, { settings: { audioTurnPage: true } });
  const at = await find('^listen', 'button');
  if (!at) throw new Error('no Listen button');
  await tapAt(at.x, at.y);
  const snd = () => page.evaluate(() => { const s = window.AudioPlayer.getState(); return { qi: s.qi, on: s.playing, time: s.time, long: s.duration, title: (s.queue[s.qi] || {}).title, status: s.status }; });
  for (let i = 0; i < 80 && !((await snd()).time > 0.5); i++) await sleep(250);
  const s0 = await snd();
  if (!(s0.time > 0.5)) { line(`--   ${id.padEnd(22)} no sound came (${JSON.stringify(s0)}): not walked`); return; }
  await page.evaluate((t) => window.AudioPlayer.seek(t), s0.long - 5); await sleep(1500);
  const x = await turn(id, 'the voice', () => watch(9000), headingRe(placeKey(nextPlace(placeOfKey(from)))), { goesOn: true });
  report(id, 'the voice', x);
  const s1 = await snd(); line('       ' + JSON.stringify(s0) + ' -> ' + JSON.stringify(s1));
  check(id, s1.time > 0.3 && s1.title !== s0.title, 'and the sound goes on with the next one');
});

out.errors = errors; out.fails = fails;
if (errors.length) { line('page errors: ' + errors.slice(0, 5).join(' | ')); fails.push(`${errors.length} page errors: ${errors[0]}`); }
if (opt('--json')) writeFileSync(resolve(opt('--json')), JSON.stringify(out, null, 1));
await browser.close(); server.close();
line(fails.length ? `\n${fails.length} FAILED` : '\nPASS: every turn is one slide of the page it lands on');
process.exit(fails.length && !MEASURE ? 1 : 0);
