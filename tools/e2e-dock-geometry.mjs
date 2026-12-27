/**
 * tools/e2e-dock-geometry.mjs — no two floating bottom controls overlap, in any combination that can show
 * at once (zones cz1, 2026-10-05).
 *
 * WHY. Fifteen floating controls were kept apart by eleven pairwise lifts (+58, +72, +130, 7.5rem), each
 * written for one pair. Everything no lift named collided: the Study Notes toggle sat on the auto-scroll
 * pill at every width and on the mini player's buttons, toasts sat on the player, the tour prompt hid the
 * whole player, the pill sat on the player's pull tab under the APK's insets (hub overlay audit,
 * D:/Swarm/lanes/hub/out/overhaul-2026-10-05/reports/audit-overlays.md). app.css now stacks them as one
 * bottom dock (--dock-sys / -floor / -player / -transport / -context, and the --dock-message lane).
 *
 * WHAT. The SHIPPED stylesheet (dist/app.min.css) and the journal's injected sheet are loaded into a blank
 * page that holds one stand-in per control, carrying the control's real class and its measured size
 * (412x915, ceb02901 + cz1; the size is set on an inner box, so the control's own padding and the inset
 * terms in its CSS still apply). Centred controls are drawn as wide as their CSS lets them get, so only the
 * stack can keep them apart. For every combination that can be on screen together (CASES), at 412x915,
 * 360x740 and 915x412, each without insets and with the APK's: --inset-top/--inset-bottom 68/24 in portrait (the Pixel),
 * (28, 24) in landscape, where the top inset is the status bar alone (MainActivity reserves systemBars +
 * displayCutout, and a landscape cutout sits on a side edge). 915x412 under a 68px top inset is a nav 135px
 * tall: 277px cannot hold the player, the open dwell row, find and a toast, whatever the stack does.
 * It asserts:
 *   G1  no two visible controls' rects intersect (a control nested in another is one control);
 *   G2  every visible control lies inside the viewport, below the top bar (inset-top + --bar-h, 56 px since the UI pass) and above
 *       the gesture inset (the player's own padding is the one thing allowed under it);
 *   G4  scrolled to its end, the reading text's last line rests clear above every control that stays up (the
 *       scroller's end padding is the dock's live height; toasts come and go);
 *   G3  every control the case expects is visible (a stopped auto-scroll pill and the tour prompt step aside
 *       while find is open). The Study Notes toggle and the prophecy Expand FAB left the dock (POL1/POL2, 2026-11-11):
 *       both are in the page now;
 *   G5  on the narrowest phones the auto-scroll pill holds its own buttons and words;
 *   G6  the page arrows beside the words (Settings, "Previous and next arrows") lie over neither the way back ("Back to
 *       Matthew 5": a tap on its first word turned the page) nor the name of the study at the head of its page.
 * It cannot see a control whose size grows past its stand-in: the sizes are the measured ones, and a
 * redesign that changes them must change them here.
 *
 * Run: npm run e2e:dock (no server, ~5 s). Exit 0 all pass, 1 any failure (each one printed).
 */
import puppeteer from 'puppeteer';
import { readFileSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { fixLine, installFailureReport } from './e2e-walk-lib.mjs';

installFailureReport('e2e-dock');
/* One fix per kind of finding (hub 11-20). */
const DOCK_FIXES = {
  G1: (f) => `two docked parts overlap (${f}): the dock stack in app.css must lift the upper part by the lower one's height (--audio-bar-h and the pill heights)`,
  G2: (f) => `a docked part sits off screen (${f}): its bottom must sit above the system inset (--inset-bottom) and below the top bar`,
  G3: (f) => `a docked part is shown or hidden against the rule (${f}): check its display rule for that combination in app.css; if a part was renamed, update PARTS in tools/e2e-dock-geometry.mjs`,
  G4: (f) => `a docked part covers the reading's last line (${f}): the scroller's bottom padding must add that part's height`,
  G5: (f) => `the auto-scroll pill is too narrow for its row (${f}): its words must break into two lines (.ascroll-readout in app.css)`,
  G6: (f) => `a page arrow lies over the words at the page's top (${f}): --by-l and --by-r in app.css must clear the arrows' width, the head's padding their height`,
};

const HERE = dirname(fileURLToPath(import.meta.url));
const ASSETS = resolve(HERE, '..', 'app', 'src', 'main', 'assets');
const CSS = readFileSync(resolve(ASSETS, 'dist', 'app.min.css'), 'utf8');
const JOURNAL = readFileSync(resolve(ASSETS, 'src', 'styles', 'journal-styles.js'), 'utf8');
// The root-exit toast styles itself inline; take its declarations from the source so the check follows them.
const ROOT_EXIT = (() => {
  const src = readFileSync(resolve(ASSETS, 'src', 'utils', 'root-exit-toast.js'), 'utf8');
  const arr = src.slice(src.indexOf('el.style.cssText = ['), src.indexOf("].join(';')"));
  return [...arr.matchAll(/^\s*(['"])(.*)\1,/gm)].map((m) => m[2]).join(';');
})();

// Stand-ins: [class(es), inner height px, inner width ('max' = as wide as the CSS allows), where it mounts].
const PARTS = {
  // The mini bar of the player brief (pl-l0 L1): 48 px controls in 8 px padding, no pull tab; the real one also writes its
  // measured height to --audio-bar-h, which the mount below mirrors.
  player:     '<div class="audio-bar"><div style="height:48px;flex:1"></div></div>',
  // A01.4 (0606ef9c4): while find is open a STOPPED pill steps aside and a running one stays to be paused, so the
  // running pill is the one that shares the dock with find; 'stopped' checks that it does step aside.
  autoscroll: '<div class="ascroll-pill is-running"><div style="height:44px;width:100vw"></div></div>',
  stopped:    '<div class="ascroll-pill"><div style="height:44px;width:100vw"></div></div>',
  expanded:   '<div class="ascroll-pill is-running is-expanded"><div style="height:44px;width:100vw"></div><div class="ascroll-row ascroll-dwell-row" style="height:44px"></div></div>',
  find:       '<div class="find-pill"><div style="height:44px;width:100vw"></div></div>',
  voice:      '<button class="voice-pill"><span style="width:100vw">Back to the voice</span></button>',   // ReadAlongHighlight.jsx: over the player, a stopped auto-scroll pill and find
  toast:      '<div class="vot-toast show"><div style="height:38px;width:100vw"></div></div>',          // two lines: 68px
  rootexit:   `<div id="vot-root-exit-toast" style="${ROOT_EXIT};opacity:1"><div style="height:20px;width:200px"></div></div>`,
  fab:        '<button class="jrn-fab jrn-fab-newentry"></button>',
};
// What can be on screen at once. (The first-run annotation hint no longer floats: W2d made it the first row of the
// reader's More menu, AnnotationHint.jsx, and its .ann-hint-pill rules are gone. The tour offer is an inline card in
// the Read tab since W1, so it is not on the dock either.) Journal: the FAB.
const CASES = [];
for (const player of [0, 1]) for (const as of ['', 'autoscroll', 'expanded', 'stopped']) for (const find of [0, 1])
  for (const msg of ['', 'toast', 'rootexit']) {
    const c = [player && 'player', as, find && 'find', msg].filter(Boolean);
    CASES.push(c);
  }
for (const player of [0, 1]) for (const msg of ['', 'toast', 'rootexit']) {
  CASES.push(['fab', player && 'player', msg].filter(Boolean));
}
for (const as of ['', 'stopped']) for (const find of [0, 1]) CASES.push(['player', as, find && 'find', 'voice'].filter(Boolean));
const VIEWPORTS = [[412, 915], [360, 740], [915, 412]];
const insetsFor = (w, h) => [null, w > h ? [28, 24] : [68, 24]];

const browser = await puppeteer.launch({ headless: true, args: ['--no-sandbox', '--disable-setuid-sandbox', '--disable-dev-shm-usage'] });
const fails = [];
let checked = 0;
try {
  const page = await browser.newPage();
  const blank = async (/** @type {number} */ w, /** @type {number} */ h) => {
    await page.setViewport({ width: w, height: h, deviceScaleFactor: 1, isMobile: w < 700, hasTouch: true });
    // The viewport tag as index.html has it: without one a phone's page is laid out 980 px wide.
    await page.setContent('<!doctype html><html><head><meta name="viewport" content="width=device-width, initial-scale=1"></head><body class="history-in-nav"></body></html>');
    await page.addStyleTag({ content: CSS });
    // Docked things slide in as they enter; measure where they rest.
    await page.addStyleTag({ content: '*, *::before, *::after { animation: none !important; transition: none !important; }' });
  };
  for (const [w, h] of VIEWPORTS) {
    for (const ins of insetsFor(w, h)) {
      await blank(w, h);
      await page.addScriptTag({ content: JOURNAL });
      if (ins) await page.evaluate(([t, b]) => {
        document.documentElement.style.setProperty('--inset-top', t + 'px');
        document.documentElement.style.setProperty('--inset-bottom', b + 'px');
      }, ins);
      for (const c of CASES) {
        const r = await page.evaluate((parts, c) => {
          document.body.innerHTML = '<div class="screen-scroll" style="position:fixed;inset:0"><div style="height:3000px"></div><p id="dock-last" style="margin:0;height:28px">the last line</p></div>'
            + c.map((k) => parts[k]).join('');
          document.body.classList.toggle('audio-bar-open', c.includes('player'));
          document.body.classList.toggle('autoscroll-on', c.includes('autoscroll') || c.includes('expanded') || c.includes('stopped'));
          // As AudioPlayerBar measures itself: its height less the system inset's share of its bottom padding.
          const bar = document.querySelector('.audio-bar');
          document.documentElement.style.removeProperty('--audio-bar-h');
          if (bar) {
            const bs = getComputedStyle(bar);
            const share = Math.max(0, (parseFloat(bs.paddingBottom) || 0) - (parseFloat(bs.paddingTop) || 0));
            document.documentElement.style.setProperty('--audio-bar-h', Math.round(bar.getBoundingClientRect().height - share) + 'px');
          }
          const sys = parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--inset-bottom')) || 0;
          const navBottom = (parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--inset-top')) || 0) + (parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--bar-h')) || 67.4);
          const els = [...document.body.querySelectorAll('.audio-bar, .audio-bar-pull, .ascroll-pill, .find-pill, .voice-pill, .vot-toast, #vot-root-exit-toast, .jrn-fab')];
          const vis = els.map((el) => ({ el, k: el.className || el.id, cs: getComputedStyle(el), q: el.getBoundingClientRect() }))
            .filter((o) => o.cs.display !== 'none' && o.q.width && o.q.height);
          const out = { hits: [], off: [], missing: [], shown: [], text: [] };
          const scroller = document.querySelector('.screen-scroll');
          scroller.scrollTop = 1e6;
          const last = document.getElementById('dock-last').getBoundingClientRect();
          for (const o of vis) {
            if (o.el.closest('.vot-toast, #vot-root-exit-toast, .voice-pill')) continue;
            if (o.q.top < last.bottom - 0.5) out.text.push(`${o.k} top ${Math.round(o.q.top)} < last line ${Math.round(last.bottom)}`);
          }
          for (let i = 0; i < vis.length; i++) for (let j = i + 1; j < vis.length; j++) {
            const A = vis[i], B = vis[j];
            if (A.el.contains(B.el) || B.el.contains(A.el)) continue;
            const ix = Math.min(A.q.right, B.q.right) - Math.max(A.q.left, B.q.left);
            const iy = Math.min(A.q.bottom, B.q.bottom) - Math.max(A.q.top, B.q.top);
            if (ix > 0.5 && iy > 0.5) out.hits.push(`${A.k} x ${B.k} (${Math.round(ix)}x${Math.round(iy)})`);
          }
          for (const o of vis) {
            const floor = o.el.classList.contains('audio-bar') ? innerHeight : innerHeight - sys;
            if (o.q.left < -0.5 || o.q.top < navBottom - 0.5 || o.q.right > innerWidth + 0.5 || o.q.bottom > floor + 0.5)
              out.off.push(`${o.k} [${[o.q.left, o.q.top, o.q.right, o.q.bottom].map(Math.round)}]`);
          }
          const want = { player: '.audio-bar', autoscroll: '.ascroll-pill', expanded: '.ascroll-pill', stopped: '.ascroll-pill', find: '.find-pill',
            voice: '.voice-pill',
            toast: '.vot-toast', rootexit: '#vot-root-exit-toast', fab: '.jrn-fab' };
          for (const k of c) {
            const el = document.querySelector(want[k]);
            const shown = vis.some((o) => o.el === el);
            const expect = !(k === 'stopped' && c.includes('find'));
            if (shown !== expect) out.missing.push(`${k} ${shown ? 'shown' : 'hidden'}`);
          }
          return out;
        }, PARTS, c);
        checked++;
        const tag = `${w}x${h}${ins ? ` insets ${ins.join('/')}` : ''} [${c.join(' + ') || 'empty'}]`;
        for (const x of r.hits) fails.push(`G1 ${tag}: ${x}`);
        for (const x of r.off) fails.push(`G2 ${tag}: off screen ${x}`);
        for (const x of r.missing) fails.push(`G3 ${tag}: ${x}`);
        for (const x of r.text) fails.push(`G4 ${tag}: ${x}`);
      }
    }
  }
  for (const w of [320, 344, 355]) {
    await blank(w, 640);
    const out = await page.evaluate(() => {
      document.body.innerHTML = '<div class="ascroll-pill"><div class="ascroll-row">' + ['step', 'toggle', 'step', 'step'].map((k) => `<button class="ascroll-btn ascroll-${k}"></button>`).join('')
        + '<span class="ascroll-readout">About 113 words a minute</span></div></div>';
      const pill = document.querySelector('.ascroll-pill').getBoundingClientRect();
      return [...document.querySelectorAll('.ascroll-row > *')].filter((el) => { const q = el.getBoundingClientRect(); return q.left < pill.left || q.right > pill.right || q.top < pill.top || q.bottom > pill.bottom; }).map((el) => el.className);
    });
    checked++;
    for (const x of out) fails.push(`G5 ${w}x640: ${x} stands out of the pill`);
  }
  for (const rem of [16, 28.8]) for (const at of ['', 'arrows-left', 'arrows-right']) {
    await blank(360, 740);
    const out = await page.evaluate((rem, at) => {
      document.documentElement.style.fontSize = rem + 'px';
      if (at) document.body.classList.add(at);
      const under = (/** @type {string} */ top, /** @type {string} */ words) => {
        document.body.innerHTML = `<div class="screen-layout reader"><div class="screen-scroll" style="position:fixed;inset:var(--dock-nav-bottom) 0 0">${top}<div class="page-wrapper"><div class="letter-body">Words</div></div></div>`
          + '<div class="chapter-nav-sticky"><button class="chapter-nav-sticky-arrow"></button><button class="chapter-nav-sticky-arrow"></button></div></div>';
        const el = document.querySelector(words), r = document.createRange(); r.selectNodeContents(el);
        return [...(el.matches('button') ? el : r).getClientRects()].some((q) => [...document.querySelectorAll('.chapter-nav-sticky-arrow')].some((el) => { const a = el.getBoundingClientRect(); return a.width && q.left < a.right && q.right > a.left && q.top < a.bottom && q.bottom > a.top; }));
      };
      return [under('<div class="back-hint-row"><button class="back-hint-pill"><span class="back-hint-lead">‹ Back to</span> <span class="back-hint-title">Matthew 5</span></button></div>', '.back-hint-pill') && 'the way back',
        under('<div class="hero"><div class="hero-eyebrow">Grace and The Law, and the study\'s whole name over two lines</div></div>', '.hero-eyebrow') && 'the study\'s name'].filter(Boolean);
    }, rem, at);
    checked++;
    for (const x of out) fails.push(`G6 360x740 1rem=${rem} ${at || 'one on each side'}: ${x}`);
  }
} finally {
  await browser.close();
}
if (!checked) { console.error('e2e-dock-geometry: NOTHING CHECKED'); process.exit(1); }
for (const f of fails) console.error(f);
for (const k of Object.keys(DOCK_FIXES)) { const f = fails.find((x) => x.startsWith(k + ' ')); if (f) console.error(fixLine(DOCK_FIXES[k](f.slice(0, 120)))); }
console.log(`e2e-dock-geometry: ${checked} layouts (${CASES.length} combinations x ${VIEWPORTS.length} viewports x with/without insets, the auto-scroll pill at 320, 344 and 355, the page arrows in three places), ${fails.length} failures`);
process.exit(fails.length ? 1 : 0);
