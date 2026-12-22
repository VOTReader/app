/**
 * tools/e2e-myweb.mjs — the My Web browser walk (design-perf, 2026-09-10).
 *
 * WHY. `e2e-scriptureweb.mjs` (scripture-web-walk-r2, not on main) never
 * enters My Web. The visual system in
 * sessions/2026-09-10-orchestrator/myweb-visual-design.md makes five claims
 * about PIXELS and one about TIME, and a unit test over the ink law cannot see
 * either: the law can be right and the screen can still draw one path (R1's
 * defect on main) or cover the web with a panel (R3). This walk reaches My Web
 * the way a reader does (Home -> Explore's Scripture Web -> My
 * web), makes five links THROUGH THE REAL UI (words selected in Genesis 1,
 * Link, a reference typed into the picker, Enter), and reads the 2D canvas.
 *
 * ARMS (each reported with its numbers whichever way it lands):
 *   R1a  context has structure: 0 links, context ON, overview — the context
 *        ink's p95 / p50 >= STRUCTURE (main: 10 / 10 = 1.0, a flat stain)
 *   R1b  zoom rewards: p50 at three zoom steps >= ZOOM_REWARD x p50 at
 *        overview, on the landscape and desktop frames (426x952 is printed:
 *        it is the portrait frame the screen tells the reader to turn, and its
 *        band at 5.8x is mostly corridor — 1.9 measured on the prototype)
 *   R2   a user link is unmistakable: 5 links, same frame, overview — the
 *        links-only ink (context toggled OFF, the control arm) has p95 >=
 *        LINK_CORE and the context-only ink (0 links) has p50 <= CONTEXT_P50
 *   R3   the empty panel leaves the web visible: at 800x360 the `.sw-mine-line`
 *        rect covers no more than PANEL_COVER of the band's rows (main: the
 *        panel spans the band)
 *   R5   frame time (rAF intervals over a 1.5 s pan, two runs, min-of-two
 *        p50) at overview and at three zoom steps <= the ceiling for the
 *        frame, TIMED BEFORE ANY PIXEL READ (a read-back canvas is demoted to
 *        software raster), with the ui canvas's clears/frame beside it (the
 *        draw clears before it paints, on every tree) so a ceiling cannot be
 *        met by not drawing; strokes/frame is printed as information (main
 *        strokes the context as ONE path, the branch per edge). Ceilings are
 *        registered per renderer string by the Verifier (three identical runs
 *        at the landing tip, zero margin); an unregistered renderer FAILS.
 *   C    control: with 0 links and context OFF the band is empty (coverage <=
 *        CONTROL_MAX); a reading off a canvas that draws something else is
 *        not a reading of the context
 *   G    (--glow, information) the cost of the soft glow under Timothy's
 *        threads (w4 review, minor 7): the draw's own time over about 30
 *        frames held live by zero-delta wheels (the glow is drawn live since
 *        the review) and over hover moves at rest, at the overview, with the
 *        glow and without it (the walk's knob __swContextGlow = false), in
 *        ABAB order, p50 of each; the ratio is printed against GLOW_COST
 *        (1.3: past it the glow should be cached)
 *
 * EXIT: 0 pass, 1 fail, 2 nothing-to-check (the screen never drew), 3 harness.
 * A named defect outranks nothing-to-check, decided at the exit and nowhere
 * else (the Verifier's rule from the scripture-web walk).
 *
 * ZOOM: the real "+" button when the tree has one; after sw-chrome-trim the
 * wheel over the canvas, three notches of -280 (gestures.js: exp(-dY·0.0021)
 * = 1.8 per notch, the button's factor).
 *
 * Run from the repo root on a clean tree:
 *   node tools/e2e-myweb.mjs [--frames phoneLand,phone,desktop] [--out DIR] [--perf]
 *   node tools/e2e-myweb.mjs --glow --frames phoneLand,pixelLand   (the G arm alone)
 */
import puppeteer from 'puppeteer';
import { execSync } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { serveOwnTree } from './e2e-read-serve.mjs';
import { throughFirstRun } from './first-run.mjs';   // About → Begin Reading → Letter 1 → Home, in one place
import { noControl, failureReport, installFailureReport } from './e2e-walk-lib.mjs';

installFailureReport('e2e-myweb');
let harnessErr = null;

const arg = (k, d) => { const i = process.argv.indexOf('--' + k); return i > 0 ? process.argv[i + 1] : d; };
const has = (k) => process.argv.includes('--' + k);
const num = (k, d) => { const v = process.env[k]; return v === undefined ? d : Number(v); };
const OUT = arg('out', null);
const PERF = has('perf');
const GLOW = has('glow');
const FRAMES = {
  phoneLand: { w: 800, h: 360, dpr: 2, mobile: true, rewardArm: true },
  pixelLand: { w: 891, h: 411, dpr: 2.6, mobile: true, rewardArm: true },
  phone: { w: 426, h: 952, dpr: 2, mobile: true, rewardArm: false },
  desktop: { w: 1920, h: 1080, dpr: 2, mobile: false, rewardArm: true },
};
const WANT = arg('frames', 'phoneLand,phone,desktop').split(',');
const NAV_MS = 30000;
const NLINKS = 5;

/* THRESHOLDS. Every one has main's measured value beside it (baf0f9ea,
   headless Chrome @2, Radeon 890M, probe dp-myweb-visual.mjs v6). */
const STRUCTURE = num('MYWEB_STRUCTURE', 3);        // main 1.0; prototype 3.6-4.8
const ZOOM_REWARD = num('MYWEB_ZOOM_REWARD', 1.8);  // main 1.0; half-res prototype 2.03 (800x360), 2.7 (desktop): deviation from 2, note 3b
const LINK_CORE = num('MYWEB_LINK_CORE', 210);      // main 197-205 on the three frames; prototype 221-225
const CONTEXT_P50 = num('MYWEB_CONTEXT_P50', 60);   // main 10; prototype 16-49 (the arm is the PAIR with LINK_CORE)
const PANEL_COVER = num('MYWEB_PANEL_COVER', 0.45); // fraction of band rows; main ~1.0 at 800x360
const CONTROL_MAX = num('MYWEB_CONTROL_MAX', 0.04); // main 0.0036 (426x952), 0.0296 (800x360: rail ticks)
const GLOW_COST = num('MYWEB_GLOW_COST', 1.3);      // G: the glow's draw-time ratio past which it should be cached (w4 review)
/* R5 ceilings: min-of-two p50 rAF ms during a 1.5 s pan, per frame and state,
   measured with NO getImageData before the timing (a read-back canvas is
   demoted to software raster and times the demotion). REGISTERED PER RENDERER
   STRING, the way the 2d floors are: the Verifier records them from three
   identical runs of its own instrument at the landing tip, zero margin. A
   renderer with no entry FAILS the arm; a number from another GPU is not this
   number (Charter, 2026-09-10), so nothing is compared against nothing. The
   Radeon 890M readings that chose the layer are in the note, not here.
   Key: a substring of UNMASKED_RENDERER_WEBGL. Value: { overview, phoneLand,
   phone, desktop } in ms (overview shared by every frame; the rest at three
   zoom steps). THE TREE CARRIES ITS OWN REGISTRATION: the Verifier's values go
   into this object as a tools-only commit, so a checkout at the landing SHA
   passes on that GPU with no environment. MYWEB_R5_CEILINGS (JSON) is for
   trial runs only and is announced loudly in the log. */
const R5_CEILINGS = process.env.MYWEB_R5_CEILINGS ? JSON.parse(process.env.MYWEB_R5_CEILINGS) : {
  // Registered 2026-09-11 (design-perf) for the full-resolution, batched, live-capped My Web at the
  // sw-myweb-r2-rb tip, from THREE runs of this tool (--perf, no env var) on the RTX 5080 D3D11
  // with the GPU state printed in the log (sessions/2026-09-11-orchestrator/myweb-r2/r5-draw-{1,2,3}/).
  // The quantity is the personal DRAW's own main-thread time (ui clearRect to its last paint call,
  // per frame, min-of-two p50 of a 1.5 s live pan), a continuous number; the rAF interval p50 is
  // printed as information because the 240 Hz vsync quantises it to 4.2 / 8.3 ms and flips
  // between them when the draw sits near one frame (the Verifier's 36 readings at b5d66afd).
  // Ceiling = the highest of the three runs + the larger of the observed spread (max - min) or
  // 10 %, so a fourth identical run cannot flake on its own tip (a continuous quantity has spread;
  // the quantised floor at 41e727eb had none, which is why zero margin was right there):
  //   overview: min-of-two draw p50 over the three runs [4.4, 5.0, 4.8, 4.5, 5.0, 4.9, 4.9, 4.6, 4.6] -> ceiling 5.6
  //   phoneLand: min-of-two draw p50 over the three runs [6.0, 5.9, 5.8] -> ceiling 6.6
  //   phone: min-of-two draw p50 over the three runs [5.3, 4.9, 5.5] -> ceiling 6.1
  //   desktop: min-of-two draw p50 over the three runs [5.5, 5.4, 4.8] -> ceiling 6.2
  // overview is shared by every frame; phoneLand/phone/desktop are the three zoom steps.
  // A different renderer string is NOT this number: register it, do not reuse.
  'NVIDIA GeForce RTX 5080': {"overview": 5.6, "phoneLand": 6.6, "phone": 6.1, "desktop": 6.2},
};
let R5 = null;  // the registered entry for this run's renderer, or null
const R5_MIN_CLEARS = num('MYWEB_R5_MIN_CLEARS', 0.8);   // ui-canvas clearRect per opportunity (min(moves, frames)); main and the branch read ~1.0

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const fails = [], notes = [];
let nothingToCheck = null;
const note = (s) => { notes.push(s); console.log('  ' + s); };

const dirty = execSync('git status --porcelain').toString().trim();
if (dirty) { console.error('[e2e-myweb] REFUSING: dirty tree\n' + dirty); process.exit(3); }
const HEAD = execSync('git rev-parse --short HEAD').toString().trim();

const finder = (l, r) => {
  const m = r ? new RegExp(r) : null;
  const t = (b) => (b.getAttribute('aria-label') || b.textContent.trim());
  return [...document.querySelectorAll('button,[role=button],a')]
    .find((b) => (m ? m.test(t(b)) : t(b).startsWith(l)) && b.getBoundingClientRect().width > 0);
};
async function clickLabel(page, label, ms = NAV_MS) {
  const re = label instanceof RegExp ? label.source : null;
  const src = finder.toString();
  try {
    await page.waitForFunction((l, r, s) => !!(new Function('return ' + s)())(l, r), { timeout: ms }, String(label), re, src);
  } catch (_e) {
    const clicked = await page.evaluate((l, r, s) => { const b = (new Function('return ' + s)())(l, r); if (!b) return false; b.click(); return true; }, String(label), re, src);
    if (clicked) return;
    const seen = await page.evaluate(() => [...document.querySelectorAll('button,[role=button],a')]
      .filter((b) => b.getBoundingClientRect().width > 0).map((b) => (b.getAttribute('aria-label') || b.textContent.trim()).slice(0, 40)));
    throw noControl({ wording: String(label), seen });
  }
  await page.evaluate((l, r, s) => (new Function('return ' + s)())(l, r).click(), String(label), re, src);
}
const clickIfPresent = (page, label) => page.evaluate((l) => {
  const b = [...document.querySelectorAll('button,[role=button],a')]
    .find((x) => (x.getAttribute('aria-label') || x.textContent.trim()).startsWith(l) && x.getBoundingClientRect().width > 0);
  if (!b) return false; b.click(); return true;
}, label);

/** A top control as a reader reaches it (w4): on a frame whose controls collapse to the
 *  "More controls" menu (spec section 3's collapse rule: a canvas under 1000 px, so the phone
 *  frames), through that menu; the walk's own labels are unchanged. need: as clickLabel, wait
 *  for it (or the menu) and throw when neither carries it. label: a prefix, or a RegExp. */
async function control(page, label, need) {
  const re = label instanceof RegExp ? label.source : null;
  const src = finder.toString();
  const click = (l) => page.evaluate((x, r, f) => { const b = (new Function('return ' + f)())(x, r); if (!b) return false; b.click(); return true; }, String(l), l === label ? re : null, src);
  if (need) {
    await page.waitForFunction((x, r, f) => { const g = new Function('return ' + f)(); return !!g(x, r) || !!g('More controls', null); },
      { timeout: NAV_MS }, String(label), re, src);
  }
  if (await click(label)) { await sleep(150); await closeMenu(page); return true; }
  if (await click('More controls')) {
    await sleep(250);
    const ok = await click(label);
    await sleep(150);
    await closeMenu(page);
    if (ok) return true;
  }
  if (need) throw noControl({ wording: String(label) + ' (on screen or in the More controls menu)' });
  return false;
}
async function closeMenu(page) {
  const open = await page.evaluate(() => { const b = document.querySelector('[aria-label="More controls"]'); return !!b && b.getAttribute('aria-expanded') === 'true'; });
  if (open) { await clickIfPresent(page, 'More controls'); await sleep(200); }
}

async function boot(page, url) {
  await page.goto(url, { waitUntil: 'domcontentloaded', timeout: NAV_MS });
  await page.waitForFunction(() => { const r = document.getElementById('root'); return !!r && r.children.length > 0; }, { timeout: NAV_MS });
  await throughFirstRun(page);
  await sleep(500);
  await clickIfPresent(page, 'Maybe later');
  await sleep(200);
}
async function goHome(page) {
  await page.evaluate(() => { location.hash = ''; });
  for (let i = 0; i < 6; i++) { if (await clickIfPresent(page, 'Back')) { await sleep(250); continue; } break; }
  // The three-tab layout: Home is the Read tab's root; a full-screen reader has its own Home button instead.
  const tab = await page.evaluate(() => { const t = [...document.querySelectorAll('.tabbar-tab')].find((b) => b.textContent.trim() === 'Read'); if (t) t.click(); return !!t; });
  if (!tab) await clickIfPresent(page, 'Home');
  await sleep(300);
}
async function toMyWeb(page) {
  // Scripture Web is the Read tab's Explore button (three-tab layout; it was a Personal Study row).
  await clickLabel(page, 'Scripture Web');
  await page.waitForFunction(() => !!document.querySelector('.sw-root') || !!document.querySelector('.sw-fallback'), { timeout: NAV_MS });
  if (await page.$('.sw-fallback')) return false;
  await page.waitForFunction(() => !document.querySelector('.sw-loading'), { timeout: NAV_MS });
  // the first-run guide ("How to read this web") opens on a fresh context and covers the band; its
  // button is "Got it" ('Close this line' is the x of the line a web with no links shows)
  await clickIfPresent(page, 'Got it'); await sleep(300);
  await control(page, 'My Web', true);
  await sleep(600);
  await clickIfPresent(page, 'Got it'); await sleep(300);
  await control(page, 'Reset the view');
  await sleep(900);
  return true;
}
const ZOOM_TARGET = Math.pow(1.8, 3);   // three of the old button's steps
const readPpv = (page) => page.evaluate(() => Number((document.querySelector('.sw-root') || { getAttribute: () => 'NaN' }).getAttribute('data-ppv-css')));
/** Three 1.8x steps, ASSERTED: the button where the tree has one, else wheel
    notches until the published ppv reads the target (the wheel's delta is
    scaled by the browser; a notch is not a step until the screen says so). */
async function zoom3(page, tag) {
  const p0 = await readPpv(page);
  if (!(p0 > 0)) { fails.push(`${tag} the screen publishes no data-ppv-css, so no zoom can be asserted`); return 0; }
  const hasBtn = await page.evaluate(() => !!document.querySelector('button[aria-label="Zoom in"]'));
  let ratio = 1;
  // WA5: the v2 bar's + is the keyboard's step (x1.6); four presses reach the old button's three (x1.8 each)
  if (hasBtn) { for (let i = 0; i < 4; i++) { await clickLabel(page, 'Zoom in'); await sleep(450); } ratio = (await readPpv(page)) / p0; }
  else {
    // the Bible rail's half of the band: camFor splits the two cameras at the drawn rails' midline (fix-review #7),
    // which sits 15 CSS px BELOW the canvas's centre at 1920x1080 (rails at 150 and 961), so a wheel at the centre
    // drove the Volumes camera and data-ppv-css (the Bible's) never moved (the w3 tree, before #7, failed the
    // same way; the base did not). The point is the first in that half,
    // from the middle of the screen out, with a canvas under it (the empty notice is chrome: the wheel ignores it)
    const c = await page.evaluate(() => {
      const b = document.querySelector('.sw-canvas-ui').getBoundingClientRect(), root = document.querySelector('.sw-root');
      const r = JSON.parse((root && root.getAttribute('data-rails')) || 'null'), top = root ? root.getBoundingClientRect().top : b.top;
      if (!r) return { x: b.left + b.width / 2, y: b.top + b.height / 2 };
      const mid = top + (r.topY + r.bottomY) / 2, low = top + r.bottomY;
      for (const fy of [0.5, 0.3, 0.7, 0.15, 0.85]) for (const fx of [0.5, 0.35, 0.65, 0.2, 0.8]) {
        const x = b.left + b.width * fx, y = mid + (low - mid) * fy, el = document.elementFromPoint(x, y);
        if (el && el.tagName === 'CANVAS') return { x, y };
      }
      return { x: b.left + b.width / 2, y: mid + (low - mid) / 2 };
    });
    await page.mouse.move(c.x, c.y);
    for (let i = 0; i < 24 && ratio < ZOOM_TARGET * 0.97; i++) { await page.mouse.wheel({ deltaY: -280 }); await sleep(250); ratio = (await readPpv(page)) / p0; }
  }
  await sleep(700);
  if (ratio < ZOOM_TARGET * 0.9) fails.push(`${tag} the zoom did not take: ppv ${p0} -> ${(p0 * ratio).toFixed(2)} = ${ratio.toFixed(2)}x, wanted ${ZOOM_TARGET.toFixed(2)}x`);
  return ratio;
}

/** Pixel statistics of the 2D canvas in the central band (rails and labels excluded). */
const MEASURE = () => {
  const c = document.querySelector('.sw-canvas-ui');
  const ctx = c.getContext('2d');
  const W = c.width, H = c.height;
  const y0 = Math.floor(H * 0.22), y1 = Math.floor(H * 0.80);
  const d = ctx.getImageData(0, y0, W, y1 - y0).data;
  const hist = new Array(256).fill(0);
  let n = 0, ink = 0, max = 0;
  for (let i = 0; i < d.length; i += 4) {
    const a = d[i + 3];
    const v = a ? Math.round(Math.max(d[i], d[i + 1], d[i + 2]) * a / 255) : 0;
    n++; hist[v]++;
    if (v >= 3) { ink++; if (v > max) max = v; }
  }
  const pct = (p) => { let acc = 0; const target = ink * p; for (let v = 3; v < 256; v++) { acc += hist[v]; if (acc >= target) return v; } return 0; };
  const panel = document.querySelector('.sw-mine-line');
  const pr = panel ? panel.getBoundingClientRect() : null;
  const dpr = window.devicePixelRatio || 1;
  const bandCss = [y0 / dpr, y1 / dpr];
  const cover = pr ? Math.max(0, Math.min(pr.bottom, bandCss[1]) - Math.max(pr.top, bandCss[0])) / (bandCss[1] - bandCss[0]) : 0;
  return {
    hist, pixels: n,
    coverage: +(ink / n).toFixed(4), p50: pct(0.5), p95: pct(0.95), max,
    title: (document.querySelector('.sw-title p') || {}).textContent || '',
    panelCover: +cover.toFixed(3),
    contextOn: (document.querySelector('.sw-toggle') || { getAttribute: () => null }).getAttribute('aria-pressed'),
  };
};
/** Statistics of what ON draws and OFF does not: the histogram difference, so the
    rails' ticks and the reader's links (both present in OFF) never count as context. */
function diffStats(on, off) {
  let ink = 0, max = 0; const h = new Array(256).fill(0);
  for (let v = 3; v < 256; v++) { h[v] = Math.max(0, on.hist[v] - off.hist[v]); ink += h[v]; if (h[v]) max = v; }
  const pct = (p) => { let acc = 0; const target = ink * p; for (let v = 3; v < 256; v++) { acc += h[v]; if (acc >= target) return v; } return 0; };
  return { coverage: +(ink / on.pixels).toFixed(4), p50: pct(0.5), p95: pct(0.95), max };
}
async function readBoth(page) {
  const on = await page.evaluate(MEASURE);
  await control(page, /^Timothy’s notes/, true); await sleep(500);
  const off = await page.evaluate(MEASURE);
  await control(page, /^Timothy’s notes/, true); await sleep(500);
  return { on, off, ctx: diffStats(on, off) };
}
const COUNTERS = () => {
  window.__sw2d = { stroke: 0, clear: 0, draws: [], t0: 0, tLast: 0 };
  const P = window.CanvasRenderingContext2D && window.CanvasRenderingContext2D.prototype;
  if (!P) return;
  const isUi = (ctx) => ctx.canvas && ctx.canvas.classList && ctx.canvas.classList.contains('sw-canvas-ui');
  // the draw's OWN time: from the ui canvas's clearRect to its last paint
  // call before the next clear, on the main thread. A continuous quantity,
  // unlike the rAF interval, which a 240 Hz vsync quantises to 4.2 / 8.3 ms
  // and flips between when the draw sits near one frame (the Verifier's
  // three runs at b5d66afd: 35 of 36 readings on one of the two).
  const mark = function () { const c = window.__sw2d; if (c.t0) c.tLast = performance.now(); };
  for (const m of ['stroke', 'fill', 'fillText', 'drawImage', 'fillRect']) {
    const o = P[m];
    P[m] = function () { if (m === 'stroke') window.__sw2d.stroke++; if (isUi(this)) mark(); return o.apply(this, arguments); };
  }
  // the draw's witness on EVERY tree: the personal draw clears the ui canvas
  // before it paints, so clears/frame ~ 1 means the draw ran each frame
  const oc = P.clearRect; P.clearRect = function () {
    if (isUi(this)) {
      const c = window.__sw2d;
      if (c.t0 && c.tLast > c.t0) c.draws.push(c.tLast - c.t0);
      c.clear++; c.t0 = performance.now(); c.tLast = 0;
    }
    return oc.apply(this, arguments);
  };
};
async function frameTime(page, panMs) {
  await page.evaluate((ms) => {
    const w = window;
    // counters start clean at the pass: the pass before it (zoom notches,
    // the release fade) must not be counted into this pass's strokes
    if (w.__sw2d) { w.__sw2d.stroke = 0; w.__sw2d.clear = 0; w.__sw2d.draws = []; w.__sw2d.t0 = 0; w.__sw2d.tLast = 0; }
    w.__swFrames = []; w.__swCap = []; let last = 0; const stop = performance.now() + ms;
    const root = document.querySelector('.sw-root');
    const tick = (t) => {
      if (last) { w.__swFrames.push(t - last); w.__swCap.push(root ? Number(root.getAttribute('data-cap-fraction')) : NaN); }
      last = t; if (t < stop) requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  }, panMs);
  const box = await page.evaluate(() => { const b = document.querySelector('.sw-canvas-ui').getBoundingClientRect(); return { x: b.left + b.width / 2, y: b.top + b.height / 2, w: b.width, h: b.height }; });
  const amp = Math.max(20, Math.min(box.w, box.h) / 4);
  await page.mouse.move(box.x, box.y); await page.mouse.down();
  const t0 = Date.now(); let k = 0;
  while (Date.now() - t0 < panMs) { k++; await page.mouse.move(box.x + Math.sin(k / 5) * amp, box.y + Math.cos(k / 7) * amp / 2); }
  await page.mouse.up();
  const d = await page.evaluate(() => window.__swFrames.slice().sort((a, b) => a - b));
  const cap = await page.evaluate(() => { const c = window.__swCap || []; const n = c.filter((x) => Number.isFinite(x)).length; return { n, live: c.filter((x) => x === 0).length, fading: c.filter((x) => x > 0 && x < 1).length, full: c.filter((x) => x === 1).length }; });
  const c = await page.evaluate(() => { const c = window.__sw2d ? { stroke: window.__sw2d.stroke, clear: window.__sw2d.clear, draws: window.__sw2d.draws.slice().sort((a, b) => a - b) } : {}; return c; });
  if (!d.length) return null;
  const q = (p) => +d[Math.min(d.length - 1, Math.floor(d.length * p))].toFixed(1);
  const dr = c.draws || [];
  const qd = (p) => dr.length ? +dr[Math.min(dr.length - 1, Math.floor(dr.length * p))].toFixed(2) : NaN;
  const capState = cap.n ? `${cap.live}/${cap.fading}/${cap.full} of ${cap.n} ticks live/fading/full` : 'no data-cap-fraction (pre-r2 tree)';
  // a draw is scheduled per pointer move, so on a fast tree rAF ticks outnumber
  // moves and clears/frame reads below 1 for a draw that ran on every chance it had:
  // the witness is clears per OPPORTUNITY, min(moves, frames)
  return { n: d.length, p50: q(0.5), p95: q(0.95), moves: k, strokesPerFrame: Math.round((c.stroke || 0) / Math.max(1, c.clear || d.length)), clearsPerFrame: +((c.clear || 0) / d.length).toFixed(2), clearsPerOpportunity: +((c.clear || 0) / Math.min(k, d.length)).toFixed(2), drawN: dr.length, drawP50: qd(0.5), drawP95: qd(0.95), capState, under45: +(d.filter((x) => x <= 4.5).length / d.length).toFixed(2) };
}
/** Two passes; the gate is the DRAW's own time (min-of-two p50, a continuous
    quantity); the rAF interval p50 is printed as information with the share
    of intervals under 4.5 ms; clears/opportunity must show the draw ran. */
async function perfArm(page, tag, state, ceiling) {
  const a = await frameTime(page, 1500); await sleep(300);
  const b = await frameTime(page, 1500); await sleep(300);
  if (!a || !b) { fails.push(`${tag} R5 ${state}: no rAF frames recorded during the pan`); return; }
  const min = Math.min(a.drawP50, b.drawP50);
  note(`${tag} R5 ${state} draw p50 ${a.drawP50}/${b.drawP50} ms (p95 ${a.drawP95}/${b.drawP95}, draws ${a.drawN}/${b.drawN}); rAF p50 ${a.p50}/${b.p50} ms (n ${a.n}/${b.n}, p95 ${a.p95}/${b.p95}, share <= 4.5 ms ${a.under45}/${b.under45}, moves ${a.moves}/${b.moves}, clears/opportunity ${a.clearsPerOpportunity}/${b.clearsPerOpportunity}, strokes/draw ${a.strokesPerFrame}/${b.strokesPerFrame}); cap ${a.capState} | ${b.capState}; ceiling ${ceiling == null ? 'UNREGISTERED' : ceiling + ' ms of draw'}`);
  if (Math.min(a.clearsPerOpportunity, b.clearsPerOpportunity) < R5_MIN_CLEARS) fails.push(`${tag} R5 ${state}: ${Math.min(a.clearsPerOpportunity, b.clearsPerOpportunity)} ui-canvas clears per opportunity < ${R5_MIN_CLEARS}: the draw did not run when it could, so the frame time is not the draw's`);
  if (!(a.drawN > 20 && b.drawN > 20)) { fails.push(`${tag} R5 ${state}: too few timed draws (${a.drawN}/${b.drawN}) to read a p50`); return; }
  if (ceiling == null) { fails.push(`${tag} R5 ${state}: min-of-two draw p50 ${min} ms against NO ceiling: this renderer is not registered in R5_CEILINGS (the Verifier registers it from three runs at the landing tip)`); return; }
  if (min > ceiling) fails.push(`${tag} R5 ${state}: min-of-two draw p50 ${min} ms > ceiling ${ceiling} ms`);
}
/** G: the draw's own time over `n` draws, glow on or off. 'live': zero-delta wheels over the
    canvas, a frame apart (each holds the gesture live, so the glow is timed where the review
    turned it on); 'hover': pointer moves with no button across the band at rest. */
async function glowPass(page, off, kind, n) {
  await page.evaluate((o) => { /** @type {any} */ (globalThis).__swContextGlow = o ? false : undefined; }, off);
  await sleep(900);   // past any live hold and its fade
  await page.evaluate(() => { const c = window.__sw2d; if (c) { c.stroke = 0; c.clear = 0; c.draws = []; c.t0 = 0; c.tLast = 0; } });
  const box = await page.evaluate(() => { const b = document.querySelector('.sw-canvas-ui').getBoundingClientRect(); return { x: b.left, y: b.top, w: b.width, h: b.height }; });
  if (kind === 'live') {
    await page.evaluate(async (count, bx) => {
      const el = document.querySelector('.sw-canvas-ui');
      const two = () => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
      for (let i = 0; i < count; i++) {
        el.dispatchEvent(new WheelEvent('wheel', { deltaY: 0, deltaX: 0, clientX: bx.x + bx.w / 2, clientY: bx.y + bx.h / 2, bubbles: true, cancelable: true }));
        await two();
      }
    }, n, box);
  } else {
    for (let i = 0; i < n; i++) {
      // a sweep along the middle of the band, where the threads are densest
      await page.mouse.move(box.x + box.w * (0.08 + (0.84 * (i % 30)) / 30), box.y + box.h * (0.45 + 0.1 * Math.sin(i)));
      await sleep(34);
    }
  }
  await sleep(200);
  const d = await page.evaluate(() => (window.__sw2d ? window.__sw2d.draws.slice().sort((a, b) => a - b) : []));
  const q = (p) => (d.length ? +d[Math.min(d.length - 1, Math.floor(d.length * p))].toFixed(2) : NaN);
  return { n: d.length, p50: q(0.5), p95: q(0.95) };
}
async function glowArm(page, tag) {
  for (const kind of ['live', 'hover']) {
    const on = [], off = [];
    // ABAB, so a drift over the arm falls on both sides
    for (let r = 0; r < 2; r++) { on.push(await glowPass(page, false, kind, 30)); off.push(await glowPass(page, true, kind, 30)); }
    const p50 = (xs) => { const v = xs.map((x) => x.p50).filter(Number.isFinite).sort((a, b) => a - b); return v.length ? v[0] : NaN; };
    const a = p50(on), b = p50(off), ratio = b > 0 ? a / b : NaN;
    note(`${tag} G glow ${kind} at the overview: draw p50 with the glow ${on.map((x) => x.p50).join('/')} ms (n ${on.map((x) => x.n).join('/')}, p95 ${on.map((x) => x.p95).join('/')}), without ${off.map((x) => x.p50).join('/')} ms (n ${off.map((x) => x.n).join('/')}, p95 ${off.map((x) => x.p95).join('/')}); min-of-two ${a} / ${b} = ${Number.isFinite(ratio) ? ratio.toFixed(2) : 'n/a'}x (cache the glow past ${GLOW_COST}x)`);
  }
  await page.evaluate(() => { /** @type {any} */ (globalThis).__swContextGlow = undefined; });
}
async function makeLink(page, route, verseIdx, ref) {
  await goHome(page);
  for (const step of route) { await clickLabel(page, step); await sleep(450); }
  await page.waitForFunction(() => document.querySelectorAll('[data-hl-key]').length > 3, { timeout: NAV_MS });
  await sleep(400);
  const picked = await page.evaluate((idx) => {
    const els = [...document.querySelectorAll('[data-hl-key]')].filter((e) => e.getBoundingClientRect().height > 0);
    const el = els[idx % els.length];
    el.scrollIntoView({ block: 'center' });
    const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
    let t; while ((t = walker.nextNode())) { if (t.textContent.trim().length > 20) break; }
    if (!t) return null;
    const s = t.textContent; const a = s.search(/\S/); let b = a;
    for (let w = 0; w < 3 && b < s.length; w++) { b = s.indexOf(' ', b + 1); if (b < 0) { b = s.length; break; } }
    const r = document.createRange(); r.setStart(t, a); r.setEnd(t, b);
    const sel = window.getSelection(); sel.removeAllRanges(); sel.addRange(r);
    return { key: el.getAttribute('data-hl-key'), text: s.slice(a, b) };
  }, verseIdx);
  if (!picked) throw new Error('no verse text to select');
  await page.waitForSelector('.sel-action-btn[title="Link"]', { visible: true, timeout: 8000 });
  await page.click('.sel-action-btn[title="Link"]');
  const input = await page.waitForSelector('.navpick input, input[placeholder*="earch"], .sheet input[type="search"], .sheet input[type="text"]', { visible: true, timeout: 8000 });
  await input.click({ clickCount: 3 });
  await input.type(ref, { delay: 20 });
  await sleep(700);
  // MERGE3: the picker lists its matches and a person taps one (Enter on the field picks nothing); the first
  // row under "Titles and places" is the reference typed.
  const row = await page.waitForSelector('.navpick-sheet .navpick-row', { visible: true, timeout: 8000 });
  await row.click();
  await sleep(900);
  await clickIfPresent(page, 'Done'); await clickIfPresent(page, 'Close');
  await sleep(300);
  return picked.key + ' -> ' + ref;
}
const LINK_PLAN = [
  [['Holy Scripture', /^Old Testament$/, /^Genesis/, /^The Creation\b.*Chapter 1\b/], 0, 'Eph 6:5'],
  [['Holy Scripture', /^Old Testament$/, /^Genesis/, /^The Creation\b.*Chapter 1\b/], 5, 'Rom 8:28'],
  [['Holy Scripture', /^Old Testament$/, /^Genesis/, /^The Creation\b.*Chapter 1\b/], 12, 'Ps 23:1'],
  [['Holy Scripture', /^Old Testament$/, /^Genesis/, /^The Creation\b.*Chapter 1\b/], 20, 'John 3:16'],
  [['Holy Scripture', /^Old Testament$/, /^Genesis/, /^The Creation\b.*Chapter 1\b/], 26, 'Isa 53:5'],
];
async function shot(page, name) { if (!OUT) return; await page.screenshot({ path: resolve(OUT, name + '.png') }); }

async function walk(page, url, fname) {
  const f = FRAMES[fname];
  const tag = `[${fname} ${f.w}x${f.h}]`;
  await page.setViewport({ width: f.w, height: f.h, deviceScaleFactor: f.dpr, isMobile: f.mobile, hasTouch: f.mobile });
  if (PERF || GLOW) await page.evaluateOnNewDocument(COUNTERS);
  await boot(page, url);
  if (!(await toMyWeb(page))) {
    nothingToCheck = `${tag} the web could not be drawn (.sw-fallback); no canvas to read`;
    return;
  }
  if (GLOW) {
    // the G arm alone: timing before any pixel read, as R5 does
    await clickIfPresent(page, 'Close this line'); await sleep(300);
    await glowArm(page, tag);
    return;
  }
  if (PERF) {
    // TIMING FIRST, PIXELS AFTER: getImageData demotes the canvas (note 3b).
    await perfArm(page, tag, 'overview', R5 ? R5.overview : null);
    await control(page, 'Reset the view'); await sleep(500);
    await zoom3(page, tag);
    await perfArm(page, tag, 'three zoom steps', R5 && R5[fname] != null ? R5[fname] : null);
    await control(page, 'Reset the view'); await sleep(700);
  }
  await shot(page, `${fname}-0links-overview`);
  const zero = await readBoth(page);
  note(`${tag} 0 links overview: context (ON minus OFF) p50 ${zero.ctx.p50} p95 ${zero.ctx.p95} coverage ${zero.ctx.coverage}; control (OFF) coverage ${zero.off.coverage}; panel covers ${zero.on.panelCover} of the band; subtitle ${JSON.stringify(zero.on.title)}`);
  if (zero.off.coverage > CONTROL_MAX) fails.push(`${tag} C the control arm is not empty: coverage ${zero.off.coverage} > ${CONTROL_MAX} with context OFF and 0 links — the band is reading something other than context`);
  const structure = zero.ctx.p50 ? zero.ctx.p95 / zero.ctx.p50 : 0;
  if (structure < STRUCTURE) fails.push(`${tag} R1a the context has no structure: p95/p50 = ${zero.ctx.p95}/${zero.ctx.p50} = ${structure.toFixed(2)} < ${STRUCTURE} (a flat stain)`);
  if (fname === 'phoneLand' && zero.on.panelCover > PANEL_COVER) fails.push(`${tag} R3 the empty panel covers ${zero.on.panelCover} of the band's rows > ${PANEL_COVER}: the invitation hides the web it invites the reader into`);
  await clickIfPresent(page, 'Close this line'); await sleep(300);
  const z3 = await zoom3(page, tag);
  await shot(page, `${fname}-0links-zoom3`);
  const zeroZoom = await readBoth(page);
  const reward = zero.ctx.p50 ? zeroZoom.ctx.p50 / zero.ctx.p50 : 0;
  note(`${tag} 0 links at three steps (zoom ${z3.toFixed(2)}x): context p50 ${zeroZoom.ctx.p50} p95 ${zeroZoom.ctx.p95}; reward ${reward.toFixed(2)}x${f.rewardArm ? '' : ' (printed, not asserted on the portrait frame)'}`);
  if (f.rewardArm && reward < ZOOM_REWARD) fails.push(`${tag} R1b zoom does not reward: p50 ${zeroZoom.ctx.p50} at three steps vs ${zero.ctx.p50} at overview = ${reward.toFixed(2)}x < ${ZOOM_REWARD}x`);
  // five links through the real UI
  const made = [];
  for (const [route, idx, ref] of LINK_PLAN.slice(0, NLINKS)) made.push(await makeLink(page, route, idx, ref));
  await goHome(page);
  await toMyWeb(page);
  await shot(page, `${fname}-5links-overview`);
  const five = await readBoth(page);
  note(`${tag} ${made.length} links (${made.join('; ')}) overview: links-only p95 ${five.off.p95} max ${five.off.max}; context p50 ${zero.ctx.p50}; subtitle ${JSON.stringify(five.on.title)}`);
  if (!/5 links/.test(five.on.title)) fails.push(`${tag} the five links did not all land through the UI: subtitle reads ${JSON.stringify(five.on.title)}`);
  if (five.off.p95 < LINK_CORE || zero.ctx.p50 > CONTEXT_P50) fails.push(`${tag} R2 a reader's link is not unmistakable: link p95 ${five.off.p95} (>= ${LINK_CORE}) against context p50 ${zero.ctx.p50} (<= ${CONTEXT_P50})`);
  await zoom3(page, tag);
  await shot(page, `${fname}-5links-zoom3`);
  const fiveZoom = await readBoth(page);
  note(`${tag} ${made.length} links at three steps: links-only p95 ${fiveZoom.off.p95}; context p50 ${fiveZoom.ctx.p50}`);
}

let browser = null, server = null, harnessFault = null;
try {
  if (OUT) mkdirSync(OUT, { recursive: true });
  const own = await serveOwnTree();
  server = own.server;
  console.log(`[e2e-myweb] tree ${HEAD} serving ${own.url}`);
  // MYWEB_CHROME_ARGS: extra Chrome flags, e.g. "--use-gl=angle --use-angle=swiftshader" for the
  // software-raster proxy of a weak phone (its own renderer string, never compared across; information only)
  const extra = process.env.MYWEB_CHROME_ARGS ? process.env.MYWEB_CHROME_ARGS.split(/\s+/).filter(Boolean) : [];
  browser = await puppeteer.launch({ headless: true, args: ['--no-sandbox', '--disable-setuid-sandbox', '--disable-dev-shm-usage', ...extra], protocolTimeout: 240000 });
  const probe = await browser.newPage();
  const renderer = await probe.evaluate(() => { const gl = document.createElement('canvas').getContext('webgl2'); const d = gl && gl.getExtension('WEBGL_debug_renderer_info'); return d ? String(gl.getParameter(d.UNMASKED_RENDERER_WEBGL)) : null; });
  await probe.close();
  console.log('[e2e-myweb] renderer ' + JSON.stringify(renderer));
  const r5key = Object.keys(R5_CEILINGS).find((k) => renderer && String(renderer).includes(k));
  R5 = r5key ? R5_CEILINGS[r5key] : null;
  if (PERF) console.log('[e2e-myweb] R5 ceilings: ' + (R5 ? 'registered for ' + JSON.stringify(r5key) + ' ' + JSON.stringify(R5) : 'NONE registered for this renderer; every R5 arm FAILS until the Verifier registers it'));
  if (PERF && process.env.MYWEB_R5_CEILINGS) console.log('[e2e-myweb] !!! R5 OVERRIDE IN FORCE: MYWEB_R5_CEILINGS came from the environment, not the tree. A PASS in this log is a TRIAL, not the landing proof; the registered values must be committed into R5_CEILINGS.');
  for (const fname of WANT) {
    const ctx = await browser.createBrowserContext();
    const page = await ctx.newPage();
    try { await walk(page, own.url, fname); }
    finally { await ctx.close().catch(() => {}); }
  }
} catch (e) {
  harnessFault = e && e.stack ? e.stack : String(e);
  harnessErr = e;
} finally {
  if (browser) await browser.close().catch(() => {});
  if (server) server.close();
}
if (OUT) writeFileSync(resolve(OUT, 'e2e-myweb.json'), JSON.stringify({ HEAD, notes, fails, nothingToCheck, harnessFault }, null, 2));
if (harnessFault) {
  console.error('[e2e-myweb] HARNESS FAULT: ' + (harnessErr ? failureReport(harnessErr, 'e2e-myweb') + '\n' + harnessFault : harnessFault));
  console.error('[e2e-myweb] RESULT HARNESS-FAULT — nothing was measured');
  process.exit(3);
}
if (fails.length) {
  if (nothingToCheck) console.error('[e2e-myweb] ALSO INCOMPLETE: ' + nothingToCheck);
  console.error('[e2e-myweb] ' + fails.length + ' FAILED:\n  ' + fails.join('\n  '));
  console.error('[e2e-myweb] RESULT FAIL (' + fails.length + ') tree ' + HEAD);
  process.exit(1);
}
if (nothingToCheck) {
  console.error('[e2e-myweb] ' + nothingToCheck);
  console.error('[e2e-myweb] RESULT NOTHING-TO-CHECK — incomplete, not a pass');
  process.exit(2);
}
console.log('[e2e-myweb] RESULT PASS tree ' + HEAD);
process.exit(0);
