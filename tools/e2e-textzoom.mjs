/**
 * e2e-textzoom — does the layout hold at a large text size with the chrome px-pinned?
 * (a11y-ux-6, the visible half.) Android's Display > Font size now reaches the app
 * through --font-scale only, so the top of Android's slider is --font-scale 2.0 and
 * the Orchestrator's bar is "readable at 180 percent".
 *
 *   node tools/e2e-textzoom.mjs                 # serves its own tree on an ephemeral port
 *   node tools/e2e-textzoom.mjs --shots DIR     # a screenshot per screen and scale
 *   --android SERIAL | --fonts-dir DIR|android  # the phone's own faces (tools/e2e-faces.mjs, lw-engine-12)
 *   --widths 360,device,427 --scales 1,1.3,3   # other phone widths ('device' = an emulator's own) and sizes
 *   --cuts FILE                                 # every cut / clipped / broken-word text per stop, as JSON lines
 *   --cuts-ledger --baseline FILE               # those cuts join the ledger below (CI's Android-face leg keeps its own
 *                                               # file: a new cut fails, a fixed one is named as cleared)
 *   --screens core,more                         # 'more' (lw-engine-13): the sheets and screens past the first 14 - a
 *                                               # letter's More menu, a footnote, the selection and note sheets, a
 *                                               # bookmark, open tabs, a Bible verse's menu, Quick settings, Studies and
 *                                               # a study, Answers, Search results, Scripture Web and its menu, Settings'
 *                                               # Appearance / Reading font / Your data, Library rows' More menus,
 *                                               # Listen, the mini player, the player and its speed sheet (nav from
 *                                               # e2e-contrast). A stop that does not open FAILS: it measured nothing.
 *   --theme dark|light                          # the reader's theme (vot-state, as e2e-contrast sets it); default dark
 *   --widths 800x360,1024x768                   # WxH (lw-ui-17): a phone on its side or a tablet; a bare width is 800 high
 * Two more findings join the ledger at every stop (lw-ui-17):
 *   unreach  a control in a fixed layer (a sheet, a bar, the player) that no scroll can bring 24 px of on screen: on a
 *            phone on its side a sheet taller than 360 px hid its Save. The page's own rows scroll, so they pass.
 *   measure  a paragraph wider than a readable line (over 95 characters a line), the widest one per stop; a tablet's
 *            reading column. A sheet as wide as a screen 720 px or wider while the app is a narrower column (>=768) is 'wide-sheet'.
 *
 * At 360x800, for --font-scale 1, 1.8 and 2.0, on the screens a reader meets first
 * (About, Home, Volumes, a volume index, a letter, Gospels, a Bible chapter, Library,
 * My Notes, My Journal, Settings with two groups open, Search), it asserts:
 *   - nothing interactive sits past the right edge (a two-column grid that did not
 *     fold clips its right column under overflow:hidden — unreadable, not scrollable);
 *   - the document does not scroll sideways;
 *   - the top nav is the same height it was at 1.0 (within 8 px — the tabs pill and
 *     the reading dot are rem, and grow a little by design); the Search bar's field
 *     is content chrome and is allowed to grow;
 *   - no two visible controls overlap (a control drawn wholly on another and hit at its own centre, a card's × or a field's clear button, is layered, not overlapping);
 *   - no page errors.
 * Labels that shorten a little are REPORTED against a committed baseline
 * (tools/e2e-textzoom.baseline.json): a report the baseline does not know FAILS, a known one
 * passes, and a baseline entry that no longer appears is printed so the ledger can shrink.
 * Re-baselining is deliberate: `--write-baseline`, reviewed in the same commit. A label that
 * loses more than a third of its width or height is FAILED outright, whatever its selector.
 */
import http from 'node:http';
import { resolve, dirname, normalize, extname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { mkdirSync, readFileSync, writeFileSync, existsSync, statSync } from 'node:fs';
import puppeteer from 'puppeteer';
import { throughFirstRun } from './first-run.mjs';   // About → Begin Reading → the first letter → Home, in one place
import { installFailureReport, ROW_MENU } from './e2e-walk-lib.mjs';
import { faceArgs, serveAndroidFaces, connectAndroid, phoneViewport, textCuts, unreachable } from './e2e-faces.mjs';

installFailureReport('e2e-textzoom');

const argv = process.argv.slice(2);
const shotsDir = argv.includes('--shots') ? argv[argv.indexOf('--shots') + 1] : null;
const FACE = faceArgs(argv);
const androidFaces = FACE.fontsDir ? serveAndroidFaces(FACE.fontsDir) : null;
const cutsFile = argv.includes('--cuts') ? resolve(argv[argv.indexOf('--cuts') + 1]) : null;
// --shoot FILE: [{width, scale, screen, text}] -> one picture of the row holding that text at that stop, in --shots
// (the same rows in two faces make a before/after pair, cut or not).
const shootList = argv.includes('--shoot') ? JSON.parse(readFileSync(resolve(argv[argv.indexOf('--shoot') + 1]), 'utf8')) : [];
const SCREENS = new Set((argv.includes('--screens') ? argv[argv.indexOf('--screens') + 1] : 'core').split(','));
const THEME = argv.includes('--theme') ? argv[argv.indexOf('--theme') + 1] : 'dark';
const listArg = (k, d) => (argv.includes(k) ? argv[argv.indexOf(k) + 1].split(',').map((x) => (/^[\d.]+$/.test(x) ? Number(x) : x)) : d);

/* The harness serves its own tree on an ephemeral port. A shared fixed port (8097) let
   several preview servers bind at once with allow_reuse_address, and a green here could be
   about another worktree's build — proven on e2e:read, 2026-09-04. Nothing needs starting. */
const HERE = dirname(fileURLToPath(import.meta.url));
const ASSETS = resolve(HERE, '..', 'app', 'src', 'main', 'assets');
const MIME = { '.html': 'text/html', '.js': 'application/javascript', '.css': 'text/css', '.json': 'application/json', '.woff2': 'font/woff2', '.woff': 'font/woff', '.jpg': 'image/jpeg', '.png': 'image/png', '.svg': 'image/svg+xml', '.ico': 'image/x-icon', '.webmanifest': 'application/manifest+json' };
function startServer() {
  const server = http.createServer((req, res) => {
    let urlPath = decodeURIComponent((req.url || '/').split('?')[0]);
    if (urlPath === '/' || urlPath === '') urlPath = '/index.html';
    if (androidFaces && androidFaces.font(urlPath, res)) return;
    const filePath = normalize(resolve(ASSETS, '.' + urlPath));
    if (!filePath.startsWith(ASSETS) || !existsSync(filePath) || !statSync(filePath).isFile()) { res.writeHead(404); res.end('not found'); return; }
    res.writeHead(200, { 'Content-Type': MIME[extname(filePath).toLowerCase()] || 'application/octet-stream', 'Cache-Control': 'no-store' });
    res.end(androidFaces ? androidFaces.body(readFileSync(filePath), extname(filePath).toLowerCase()) : readFileSync(filePath));
  });
  return new Promise((r) => server.listen(0, '127.0.0.1', () => r(server)));
}
const server = await startServer();
const BASE = `http://127.0.0.1:${server.address().port}/index.html`;
if (shotsDir) mkdirSync(shotsDir, { recursive: true });
const SCALES = listArg('--scales', [1, 1.8, 2.0]);
const WIDTHS = listArg('--widths', [360]);
const RUNS = WIDTHS.flatMap((w) => SCALES.map((s) => ({ w, s })));
if (cutsFile) writeFileSync(cutsFile, '');
const NAV_TOLERANCE = 8;
const BASELINE = argv.includes('--baseline') ? resolve(argv[argv.indexOf('--baseline') + 1]) : resolve(HERE, 'e2e-textzoom.baseline.json');
const cutsLedger = argv.includes('--cuts-ledger');
const writeBaseline = argv.includes('--write-baseline');
const known = existsSync(BASELINE) ? new Set(JSON.parse(readFileSync(BASELINE, 'utf8'))) : new Set();
const reported = new Set();

const failures = [];
const fail = (m) => { failures.push(m); console.log('FAIL ' + m); };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const android = FACE.android ? await connectAndroid(puppeteer, FACE.android) : null;
// Scripture Web draws in WebGL: the 'more' screens run on SwiftShader (as e2e-contrast does) so the web and its menu open.
const launchArgs = SCREENS.has('more') ? ['--no-sandbox', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] : ['--no-sandbox', '--disable-gpu'];
const browser = android ? android.browser : await puppeteer.launch({ headless: true, args: launchArgs, protocolTimeout: 240000 });
const navAt1 = {};
let moreMode = false;
try {
  for (const { w: width, s: scale } of RUNS) {
    // A fresh profile per run: a browser context here, a fresh origin (new device port) on Android.
    const ctx = android ? null : await browser.createBrowserContext();
    const page = android ? await browser.newPage() : await ctx.newPage();
    const runBase = android ? android.urlFor(server.address().port) : BASE;
    const key = (name) => `${width}:${name}`;
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await phoneViewport(page, width, !!android);
    await page.evaluateOnNewDocument((theme) => { try { if (!localStorage.getItem('vot-state')) localStorage.setItem('vot-state', JSON.stringify({ theme })); } catch (_e) { /* fresh partition */ } }, THEME);
    await page.setRequestInterception(true);
    page.on('request', (r) => { if (/github\.com\/VOTReader\/votreader-assets|\.mp3(\?|$)/.test(r.url())) r.respond({ status: 404, body: '' }); else r.continue(); });
    await page.goto(runBase, { waitUntil: 'load' });
    await page.waitForFunction(() => document.querySelector('#root') && document.querySelector('#root').children.length > 0, { timeout: 30000 });
    await sleep(700);
    // The app sets the root class vot-large-text with the scale, from 1.8 up or sooner on a narrow phone (use-settings largeTextFrom); so does the walk.
    const setScale = () => page.evaluate((s) => { document.documentElement.style.setProperty('--font-scale', String(s)); document.documentElement.classList.toggle('vot-large-text', s >= Math.min(1.8, Math.min(screen.width, screen.height) / 240)); }, scale);
    await setScale();
    // A control that is not there fails: a click that missed kept the walk on the page before, measured twice under two names.
    const click = async (l) => { const hit = await page.evaluate((l) => { const b = [...document.querySelectorAll('button,[role=button]')].find((b) => (b.getAttribute('aria-label') || b.textContent.trim().replace(/\s+/g, ' ')).startsWith(l) && b.getBoundingClientRect().width > 0); if (b) b.click(); return !!b; }, l); if (!hit) fail(`${scale} ${width}: nothing to press is named "${l}"`); await sleep(600); await setScale(); await sleep(150); };
    // The three-tab layout (Read, Listen, Yours; Settings is the gear): a tab by its label, else the reader's Home.
    const tab = async (l) => { const hit = await page.evaluate((l) => { const t = [...document.querySelectorAll('.tabbar-tab')].find((b) => b.textContent.trim() === l); if (t) t.click(); return !!t; }, l); if (!hit && l === 'Read') await click('Home'); else { await sleep(600); await setScale(); await sleep(150); } };
    const libTile = async (id) => { await page.evaluate((id) => { const t = [...document.querySelectorAll('.lib-row')].find((r) => r.querySelector('.ui-row-title').textContent.toLowerCase() === id); t && t.click(); }, id); await sleep(700); await setScale(); };
    const measure = (name) => page.evaluate((name, more) => {
      const vw = window.innerWidth;
      const nav = document.querySelector('.top-nav');
      const vis = (el) => { const r = el.getBoundingClientRect(); return r.width > 0 && r.height > 0 && r.right > 0 && r.left < vw && r.bottom > 0 && r.top < window.innerHeight; };
      const label = (e) => (e.getAttribute('aria-label') || e.textContent.trim().replace(/\s+/g, ' ')).slice(0, 26);
      // On the 'more' stops a sheet or a player lies over the page: a control covered at its own centre by something that is
      // not part of it is under that layer, not beside it, and only what a reader can touch is compared (lw-engine-13).
      const onTop = (e) => { const r = e.getBoundingClientRect(); const t = document.elementFromPoint((r.left + r.right) / 2, (r.top + r.bottom) / 2); return !!t && (e === t || e.contains(t) || t.contains(e)); };
      // A control kept for a screen reader or the keyboard alone lies in a box of one pixel until it has the focus (the selection
      // toolbar's paragraph steps, a tab's "Move, pin or name"): nobody sees it, so it covers nothing.
      const unseen = (e) => { for (let p = e; p && p !== document.body; p = p.parentElement) if (p.offsetWidth <= 1 && p.offsetHeight <= 1 && getComputedStyle(p).overflow !== 'visible') return true; return false; };
      const els = [...document.querySelectorAll('button,[role=button],a,input,select,textarea')].filter((e) => vis(e) && !unseen(e)).filter((e) => !more || onTop(e));
      // A control inside a sideways strip (a book's chapter-number strip) passes the edge by design: it scrolls into view.
      // A strip is a box laid out as one line (flex without wrap, or nowrap text) that scrolls sideways and not
      // down. overflow-x alone is not enough: a box with only overflow-y: auto computes overflow-x to auto too
      // (27 sheets, panels and lists), and those stay checked. The six strips in app.css are all one-line boxes.
      const inScroller = (e) => { for (let p = e.parentElement; p; p = p.parentElement) { const cs = getComputedStyle(p); if (!/auto|scroll/.test(cs.overflowX)) continue; const oneLine = (/flex/.test(cs.display) && cs.flexWrap === 'nowrap') || cs.whiteSpace === 'nowrap'; if (oneLine && p.scrollWidth > p.clientWidth + 1 && p.scrollHeight <= p.clientHeight + 1) return true; } return false; };
      // A box that clips it (overflow not visible) and ends left of it hides it: a pager's next page beside a 760 px column
      // on a screen 915 px wide starts inside the screen but is clipped by the column (lw-ui-17).
      const clippedAway = (e) => { const r = e.getBoundingClientRect(); for (let p = e.parentElement; p; p = p.parentElement) { if (getComputedStyle(p).overflowX === 'visible') continue; const q = p.getBoundingClientRect(); if (q.right <= r.left + 1 || q.left >= r.right - 1) return true; } return false; };
      const offRight = els.filter((e) => e.getBoundingClientRect().right > vw + 1 && !inScroller(e) && !clippedAway(e)).map((e) => `${label(e)} right=${Math.round(e.getBoundingClientRect().right)}`);
      // Any leaf that shortens its text (ellipsis or a line clamp), or a box whose children are all inline (a row's
      // meta line holding a minutes chip: '2% read · ~3 min l…' at 2.0 hid there, 11-15): reported when it loses a little,
      // FAILED when it loses more than a third of its width or height — that is a label that stopped
      // doing its job, whatever the selector ("Matthew" rendering as "M a…" at 1.8 was one).
      const inlineOnly = (e) => [...e.children].every((c) => getComputedStyle(c).display.startsWith('inline'));
      // lw-ui-19: a line clamp hides whole lines, so it has cut only when more than half a line is past the box; less is
      // the face's ascent and descent spilling past a tight line-height (the player's title at 180 %: 45 of 47 px, one
      // line, nothing hidden).
      const clipped = [...document.querySelectorAll('*')].filter((e) => { if (!vis(e) || (e.children.length && !inlineOnly(e))) return false; const cs = getComputedStyle(e); return (cs.textOverflow === 'ellipsis' && e.scrollWidth > e.clientWidth + 1) || (cs.webkitLineClamp && cs.webkitLineClamp !== 'none' && e.scrollHeight > e.clientHeight + Math.max(1, (cs.lineHeight === 'normal' ? 1.2 * parseFloat(cs.fontSize) : parseFloat(cs.lineHeight)) / 2)); });
      const ellipsed = clipped.map((e) => e.textContent.trim().slice(0, 30));
      // Width: a label that cannot show two thirds of itself has stopped doing its job. Height: a
      // line clamp is a design choice for long titles, so it fails only when the column is under
      // 4em — narrower than a word — which is the crush, not the clamp.
      const crushed = clipped.filter((e) => e.scrollWidth > e.clientWidth * 1.5 || (e.scrollHeight > e.clientHeight * 1.5 && e.clientWidth < 4 * parseFloat(getComputedStyle(e).fontSize))).map((e) => `${e.textContent.trim().slice(0, 24)} ${e.clientWidth}x${e.clientHeight} of ${e.scrollWidth}x${e.scrollHeight}`);
      // Only the part of a control that shows can lie on another: what a scrolling box holds ends at that box's edge (the note
      // window's Notebook row, half scrolled under the line over Cancel and Save, was listed as lying on both, 2026-12-26).
      const shown = (e) => {
        let { left, top, right, bottom } = e.getBoundingClientRect();
        for (let n = e; n && n !== document.body; n = n.parentElement) {
          const cs = getComputedStyle(n);
          if (n !== e && (cs.overflowX !== 'visible' || cs.overflowY !== 'visible')) { const q = n.getBoundingClientRect(); left = Math.max(left, q.left); top = Math.max(top, q.top); right = Math.min(right, q.right); bottom = Math.min(bottom, q.bottom); }
          if (cs.position === 'fixed') break;
        }
        return { left, top, right, bottom, width: Math.max(0, right - left), height: Math.max(0, bottom - top) };
      };
      const boxes = els.map((e) => ({ e, r: shown(e) }));
      const overlaps = [];
      // lw-ui-18: a control drawn ON another on purpose is not two controls colliding: a card's own ⋯ and × above
      // its full-card Switch button (TabsOverview), a field's search / clear button inside the field (Answers,
      // Search). Layered = the small box lies wholly inside the big one AND is what a tap at its own centre hits.
      // A small control covered by the big one (unreachable), or two boxes crossing at an edge, still count; so does a
      // fixed bar's button over a page row (the mini-player's Play over a list row): layered controls are one
      // component's, so the small one's parent or grandparent holds the big one.
      const layered = (a, b) => {
        const [s, g] = a.r.width * a.r.height <= b.r.width * b.r.height ? [a, b] : [b, a];
        const near = s.e.parentElement && (s.e.parentElement.contains(g.e) || (s.e.parentElement.parentElement && s.e.parentElement.parentElement.contains(g.e)));
        if (!near) return false;
        // lw-ui-19: 'inside' allows an overhang (12 px since 2026-12-23: a tab's × is a 44 px target whose mark stands at the tile's edge): Search's clear button is the 48 x 48 target e2e-phone-fit's T1 asks for,
        // centred on a 44 px pill whose field is 42 px inside its border, so it overhangs the field by 3 px top and bottom and
        // was listed as overlapping it at every width and scale (28 ledger lines) though it is the case this rule names.
        const OVER = 12;
        if (s.r.left < g.r.left - OVER || s.r.top < g.r.top - OVER || s.r.right > g.r.right + OVER || s.r.bottom > g.r.bottom + OVER) return false;
        const hit = document.elementFromPoint((s.r.left + s.r.right) / 2, (s.r.top + s.r.bottom) / 2);
        return !!hit && (hit === s.e || s.e.contains(hit));
      };
      for (let i = 0; i < boxes.length; i++) for (let j = i + 1; j < boxes.length; j++) {
        const a = boxes[i], b = boxes[j];
        if (a.e.contains(b.e) || b.e.contains(a.e)) continue;
        // The tab bar is fixed over the page's foot and the page scrolls under it (its end padding lets the last row
        // clear it), so a row passing beneath the bar is not two controls overlapping. Everything else still counts.
        // The top bar is the same at the head (POL3: volume-index at 1.8 opens scrolled to the reader's letter, and Play
        // All sits half under the bar): a page control counts against a bar control only where the page one shows, so
        // what is covered at the middle of the overlap must not be the bar.
        // At the tab bar only a row of the scrolling page passes: a fixed control (the audio bar, a FAB, a toast, the
        // find pill) over or under a tab is two controls overlapping wherever it is drawn.
        // lw-ui-19: the mini player is a foot bar too: the page's end padding holds its measured height (--dock-player =
        // --audio-bar-h while body.audio-bar-open, app.css), so a page row passing under it scrolls clear as one under the
        // tab bar does ("Continue: Genesis 1" under Play on a phone on its side; the Answers card at 180 %). A fixed
        // control under it, or the bar up without that padding, still counts.
        const footBar = (e) => e.closest('.tabbar') || (document.body.classList.contains('audio-bar-open') ? e.closest('.audio-bar') : null);
        const barOf = (e) => footBar(e) || e.closest('.top-nav');
        if (!!barOf(a.e) !== !!barOf(b.e)) {
          const bar = barOf(a.e) || barOf(b.e);
          const other = bar.contains(a.e) ? b.e : a.e;
          if (footBar(bar) && !other.closest('.screen-scroll')) {
            const ix0 = Math.min(a.r.right, b.r.right) - Math.max(a.r.left, b.r.left), iy0 = Math.min(a.r.bottom, b.r.bottom) - Math.max(a.r.top, b.r.top);
            if (ix0 > 6 && iy0 > 6) overlaps.push(`${label(a.e)} × ${label(b.e)}`);
            continue;
          }
          const top = document.elementFromPoint((Math.max(a.r.left, b.r.left) + Math.min(a.r.right, b.r.right)) / 2, (Math.max(a.r.top, b.r.top) + Math.min(a.r.bottom, b.r.bottom)) / 2);
          if (top && bar.contains(top)) continue;
        }
        const ix = Math.min(a.r.right, b.r.right) - Math.max(a.r.left, b.r.left), iy = Math.min(a.r.bottom, b.r.bottom) - Math.max(a.r.top, b.r.top);
        if (ix > 6 && iy > 6 && !layered(a, b)) overlaps.push(`${label(a.e)} × ${label(b.e)}`);
      }
      // measure (lw-ui-17): characters a line in the widest long paragraph; a sheet as wide as a big screen.
      let measure = null;
      for (const p of document.querySelectorAll('p, .letter-para, [data-hl-key], li')) {
        const t = p.textContent.replace(/\s+/g, ' ').trim(); if (t.length < 200 || !vis(p)) continue;
        const rg = document.createRange(); rg.selectNodeContents(p); const tops = new Set([...rg.getClientRects()].map((q) => Math.round(q.top))); const lines = tops.size;
        if (lines < 2) continue;
        const cpl = Math.round(t.length / lines);
        if (cpl > 95 && (!measure || cpl > measure.cpl)) measure = { cpl, w: Math.round(p.getBoundingClientRect().width), text: t.slice(0, 24), sel: (p.className && typeof p.className === 'string' ? p.tagName.toLowerCase() + '.' + p.className.split(' ')[0] : p.tagName.toLowerCase()) };
      }
      // wide-sheet skips scrims, the full-screen player and the Tabs page (screens, not sheets)
      const H = window.innerHeight;
      // lw-ui-18: wide means wider than the reading COLUMN while the app is one: below 768 px the app is the whole
      // screen (app.css W4.1), so a sheet as wide as the screen is as wide as the column, as .rd-sheet is by design.
      const colEl = document.querySelector('.screen-layout');
      const colW = colEl ? colEl.getBoundingClientRect().width : vw;
      const wideSheet = vw >= 720 && colW < vw - 2 ? [...document.querySelectorAll('[role=dialog], [role=menu], [class*="sheet"]')].filter((e) => { if (/backdrop|overlay|scrim|-layer\b|now-playing|tab-switcher/.test(String(e.className))) return false; const r = e.getBoundingClientRect(); return r.width >= vw - 2 && r.height > 80 && r.top < H && r.bottom > 0 && getComputedStyle(e).visibility !== 'hidden' && getComputedStyle(e).position === 'fixed'; }).map((e) => e.getAttribute('aria-label') || String(e.className).split(' ')[0]) : [];
      return { measure, wideSheet, screen: name, title: document.title, nav: nav ? Math.round(nav.getBoundingClientRect().height * 10) / 10 : null, overflowX: document.documentElement.scrollWidth - vw, offRight, ellipsed, crushed, overlaps };
    }, name, moreMode);
    const stop = async (name) => {
      await setScale(); await sleep(200);
      const m = await measure(name);
      m.unreach = await page.evaluate(unreachable);
      // lw-ui-19: a status note (role=status) is news the screen opens on, so it must be in view where the screen opens
      // (each scrolling box at its top: a sheet opened from a tile the reader scrolled down to is not the opening view),
      // not past the fold of its scrolling box ("No signal. Your place is kept. Retry" sat wholly below the player's body
      // at 360 px / 180 %: the taller tile row took its room and the body scrolled it away).
      m.statusHidden = await page.evaluate(() => [...document.querySelectorAll('[role=status]')].filter((e) => {
        const r = e.getBoundingClientRect(); if (r.width < 1 || r.height < 1 || !(e.textContent || '').trim()) return false;
        let top = 0, bottom = window.innerHeight, y0 = r.top, y1 = r.bottom;
        for (let p = e.parentElement; p; p = p.parentElement) {
          const o = getComputedStyle(p).overflowY; if (o !== 'auto' && o !== 'scroll' && o !== 'hidden') continue;
          const q = p.getBoundingClientRect(); top = Math.max(top, q.top); bottom = Math.min(bottom, q.bottom);
          y0 += p.scrollTop; y1 += p.scrollTop;   // as the box opens, at its top
        }
        return y0 < top - 2 || y1 > bottom + 2;
      }).map((e) => e.textContent.trim().replace(/\s+/g, ' ').slice(0, 40)));
      if (cutsFile || cutsLedger) {
        const cuts = await page.evaluate(textCuts);
        // 2 px and under is rasterising (Noto's line box differs by a pixel or two between Windows, Linux and Android)
        for (const c of cuts) if (c.kind === 'broke' || c.px > 2) reported.add(`cut|${width}|${scale}|${name}|${c.kind}|${c.text}${c.word ? ' [' + c.word + ']' : ''}`);
      }
      if (cutsFile) {
        const cuts = await page.evaluate(textCuts);
        const vw = await page.evaluate(() => window.innerWidth);
        writeFileSync(cutsFile, JSON.stringify({ face: FACE.label, width, vw, scale, screen: name, cuts }) + '\n', { flag: 'a' });
      }
      for (const [i, t] of shootList.entries()) {
        if (String(t.width) !== String(width) || Number(t.scale) !== scale || t.screen !== name || !shotsDir) continue;
        const found = await page.evaluate((txt) => {
          const el = [...document.body.querySelectorAll('*')].find((e) => [...e.childNodes].some((c) => c.nodeType === 3 && c.nodeValue.trim().replace(/\s+/g, ' ').startsWith(txt)) && e.getClientRects().length);
          if (!el) return false;
          const row = el.closest('.ui-row, .root-tile, .top-nav, li, button, header, p') || el;
          row.scrollIntoView({ block: 'center' }); row.setAttribute('data-vot-shoot', '1'); return true;
        }, t.text);
        if (!found) { console.log(`SHOOT-MISS ${width} ${scale} ${name} "${t.text}"`); continue; }
        await sleep(250);
        const el = await page.$('[data-vot-shoot]');
        await el.screenshot({ path: resolve(shotsDir, `shoot-${String(i).padStart(2, '0')}-${FACE.label.replace(/[^a-z0-9-]/gi, '_')}.png`) });
        await page.evaluate(() => document.querySelector('[data-vot-shoot]').removeAttribute('data-vot-shoot'));
      }
      name = key(name);
      console.log(`${String(scale).padEnd(4)} ${name.padEnd(13)} nav=${m.nav} offRight=${m.offRight.length} overflowX=${m.overflowX} ellipsed=${m.ellipsed.length} overlaps=${m.overlaps.length}${m.ellipsed.length ? '  (' + m.ellipsed.slice(0, 3).join(' | ') + ')' : ''}${m.overlaps.length ? '  [' + m.overlaps.slice(0, 3).join(' | ') + ']' : ''}`);
      if (scale === 1) navAt1[name] = m.nav;
      else if (m.nav != null && navAt1[name] != null && !/(^|:)search/.test(name) && Math.abs(m.nav - navAt1[name]) > NAV_TOLERANCE) fail(`${scale} ${name}: the nav moved ${navAt1[name]} → ${m.nav} px`);
      if (moreMode) {
        // The 'more' stops are sheets and players over a page: their geometry findings join the ledger one by one (known
        // ones pass, a new one fails, a fixed one is named), so the first walk of 30 new screens is a list to work down,
        // not a red wall. The 14 first screens keep failing outright, as before.
        for (const t of m.offRight) reported.add(`${scale}|${name}|offright|${t.replace(/ right=\d+$/, '')}`);
        if (m.overflowX > 0) reported.add(`${scale}|${name}|sideways`);
        for (const t of m.overlaps) reported.add(`${scale}|${name}|overlap|${t}`);
        for (const t of m.crushed) reported.add(`${scale}|${name}|crushed|${t.replace(/ \d+x\d+ of \d+x\d+$/, '')}`);
      } else {
      if (m.offRight.length) fail(`${scale} ${name}: past the right edge: ${m.offRight.join(', ')}`);
      if (m.overflowX > 0) fail(`${scale} ${name}: the page scrolls sideways by ${m.overflowX} px`);
      if (m.overlaps.length) fail(`${scale} ${name}: overlapping controls: ${m.overlaps.join(', ')}`);
      if (m.crushed.length) fail(`${scale} ${name}: text crushed past a third: ${m.crushed.join(', ')}`);
      }
      for (const t of m.ellipsed) reported.add(`${scale}|${name}|${t}`);
      // lw-ui-17: ledger findings in both modes (a phone held upright has none, so the old ledgers do not move)
      for (const t of m.unreach) reported.add(`${scale}|${name}|unreach|${t}`);
      for (const t of m.statusHidden) reported.add(`${scale}|${name}|status-hidden|${t}`);
      if (m.statusHidden.length) console.log(`     ${name} status-hidden=[${m.statusHidden.join(' | ')}]`);
      if (m.measure) reported.add(`${scale}|${name}|measure|${m.measure.sel}`);
      for (const t of m.wideSheet) reported.add(`${scale}|${name}|wide-sheet|${t}`);
      if (m.unreach.length || m.measure || m.wideSheet.length) console.log(`     ${name} unreach=[${m.unreach.slice(0, 6).join(' | ')}] measure=${m.measure ? m.measure.cpl + 'cpl ' + m.measure.w + 'px ' + m.measure.sel : '-'} wide=[${m.wideSheet.join(' | ')}]`);
      if (shotsDir) await page.screenshot({ path: resolve(shotsDir, `${THEME === 'dark' ? '' : THEME + '-'}${WIDTHS.length > 1 ? width + '-' : ''}${String(scale).replace('.', '_')}-${name.replace(/:/g, '-')}.png`) });
    };

    await stop('about');
    await throughFirstRun(page);
    if (SCREENS.has('core')) {
    await stop('home');
    await click('Prophetic Letters'); await stop('volumes');
    await click('Volume One'); await stop('volume-index');
    await page.evaluate(() => { const b = [...document.querySelectorAll('.ui-group .sty-row')][1]; b && b.click(); }); await sleep(900); await setScale();
    await stop('letter');
    await tab('Read'); await click('Holy Scripture'); await stop('scriptures');
    await click('New Testament'); await stop('gospels');
    await page.evaluate(() => { const b = document.querySelector('.book-cell'); b && b.click(); }); await sleep(600); await setScale();
    await page.evaluate(() => { const b = [...document.querySelectorAll('.ui-group .sty-row')][0]; b && b.click(); }); await sleep(900); await setScale();
    await stop('bible-chapter');
    // Back to the book's contents with a chapter part read, so its Next card ('Continue', 'Chapter 1 · N% read · ~M min
    // left', the longest meta a contents row carries) is measured too: at 2.0 on 360 it was cut, 11-15.
    // The progress is seeded through the app's own store under the chapter's own track key (the live tracker's dwell
    // timing made it land at some scales and not others): 3 of 10 parts read, the state that prints that meta.
    await page.evaluate(() => { const m = window.__readTrackerMeta; if (m && m.key && typeof ReadingStatsStore !== 'undefined') ReadingStatsStore.recordProgress(m.key, 10, [0, 1, 2]); }); await sleep(300);
    await page.evaluate(() => { const b = [...document.querySelectorAll('[aria-label^="Back to"]')].filter((x) => x.checkVisibility()).pop(); b && b.click(); }); await sleep(900); await setScale();
    await page.evaluate(() => { const e = [...document.querySelectorAll('.screen-scroll')].filter((x) => x.checkVisibility()).pop(); if (e) e.scrollTop = 0; }); await sleep(300);
    const nextCard = await page.evaluate(() => { const n = document.querySelector('.sty-next'); return n ? n.textContent : ''; });
    if (!/% read/.test(nextCard)) fail(`${scale} bible-next: no Next card with progress after reading part of a chapter (${nextCard || 'none'})`);
    await stop('bible-next');
    await tab('Read'); await tab('Yours'); await stop('library');
    await libTile('notes');
    await stop('notes-index');
    await click('Back'); await libTile('journal');
    await stop('journal');
    await tab('Read'); await click('Quick settings'); await click('Settings'); await sleep(300);   // GEAR1: the gear opens Quick settings
    await page.evaluate(() => { for (const h of document.querySelectorAll('.settings-group-head')) if (/Appearance|Your data/i.test(h.textContent)) h.click(); }); await sleep(500); await setScale();
    await stop('settings');
    await tab('Read'); await tab('Read'); await click('Search'); await stop('search');   // Settings has no search of its own
    }
    moreMode = true;
    if (SCREENS.has('more')) await walkMore(page, { scale, setScale, stop, key });
    moreMode = false;
    if (errors.length) fail(`${scale}: page errors: ${errors.slice(0, 3).join(' | ')}`);
    if (ctx) await ctx.close(); else await page.close();
  }
} finally { if (android) await android.close(); else await browser.close(); server.close(); }
// The soft set is a ledger, not a scroll-away: new entries fail, cleared entries are named.
// One ledger holds every width and size, and a run may walk only some of them: it speaks for its own.
const walked = (k) => { const [a, b, c] = String(k).split('|'), [w, s] = a === 'cut' ? [b, c] : [b.split(':')[0], a]; return RUNS.some((r) => String(r.w) === w && String(r.s) === s); };
const fresh = [...reported].filter((k) => !known.has(k)).sort();
const cleared = [...known].filter((k) => walked(k) && !reported.has(k)).sort();
if (writeBaseline) { writeFileSync(BASELINE, JSON.stringify([...known].filter((k) => !walked(k)).concat([...reported]).sort(), null, 2) + '\n'); console.log(`baseline written: ${reported.size} known reports -> ${BASELINE}`); }
else {
  if (cleared.length) console.log(`cleared since the baseline (remove them from ${BASELINE}):\n  ` + cleared.join('\n  '));
  if (fresh.length) fail(`${fresh.length} shortened label(s) the baseline does not know (review, then --write-baseline in the same commit):\n  ` + fresh.join('\n  '));
}
if (failures.length) { console.log(`\n${failures.length} FAILED`); process.exit(1); }
console.log('\ne2e-textzoom PASS');

/* ── --screens more (lw-engine-13): the sheets and screens past the first 14 ──────────────────────────────────────
   The routes are e2e-contrast's (kept green in CI on both themes); each family is a step, and a step that cannot reach
   its screen FAILS with what it could not find, so a renamed label shows up here instead of a quietly empty stop. */
async function walkMore(page, { scale, setScale, stop, key }) {
  const ev = (fn, ...a) => page.evaluate(fn, ...a);
  const settle = async (ms = 900) => { await sleep(ms); await setScale(); await sleep(150); };
  const esc = async (n = 1) => { for (let i = 0; i < n; i++) { await page.keyboard.press('Escape'); await sleep(350); } };
  const top = () => ev(() => { const s = [...document.querySelectorAll('.screen-scroll')].filter((e) => e.getBoundingClientRect().width > 0).pop(); if (s) s.scrollTop = 0; });
  const tap = async (src, root = '') => {
    const r = await ev((src, root) => {
      const re = new RegExp(src, 'i');
      const els = [...document.querySelectorAll(`${root} :is(button,[role="button"],[role="menuitem"],a,.ui-row,.ui-row-press,.tabbar-tab,[role="tab"],[role="switch"])`)].filter((e) => { const q = e.getBoundingClientRect(); return q.width > 0 && q.height > 0; });
      const lab = (e) => (e.textContent || '').replace(/\s+/g, ' ').trim();
      const el = els.find((e) => re.test(lab(e))) || els.find((e) => re.test(e.getAttribute('aria-label') || ''));
      if (!el) return 'no ' + src + ' among: ' + els.slice(0, 24).map((e) => (e.getAttribute('aria-label') || lab(e)).slice(0, 22)).join(' | ');
      el.scrollIntoView({ block: 'center' }); el.click(); return null;
    }, src, root);
    if (r) throw new Error(r);
    await settle();
  };
  const tab = async (l) => {
    await esc(2);
    for (let i = 0; i < 4 && !(await ev(() => [...document.querySelectorAll('.tabbar-tab')].some((b) => b.getBoundingClientRect().width > 0))); i++) {
      await ev(() => { const b = [...document.querySelectorAll('button')].find((x) => /^(go back|back)/i.test((x.getAttribute('aria-label') || '').trim()) && x.getBoundingClientRect().width > 0); if (b) b.click(); else history.back(); }); await sleep(900);
    }
    for (let i = 0; i < 2; i++) { await ev((l) => { const b = [...document.querySelectorAll('.tabbar-tab')].find((x) => x.textContent.trim().startsWith(l)); if (b) b.click(); }, l); await sleep(800); }
    await top(); await settle(200);
  };
  const shown = (sel) => ev((sel) => [...document.querySelectorAll(sel)].some((e) => { const r = e.getBoundingClientRect(); return r.width > 0 && r.height > 0; }), sel);
  const must = async (sel, what) => { if (!(await shown(sel))) throw new Error(`${what} did not open (${sel})`); };
  const clickSel = (sel, t, nth = 0) => ev((sel, t, nth) => {
    const els = [...document.querySelectorAll(sel)].filter((x) => x.getBoundingClientRect().width > 0 && (!t || new RegExp(t, 'i').test((x.getAttribute('aria-label') || x.textContent).replace(/\s+/g, ' ').trim())));
    const b = els[nth]; if (!b) return false; b.scrollIntoView({ block: 'center' }); b.click(); return true;
  }, sel, t, nth);
  // a text selection the way a finger makes one (range + pointerup), in the k-th long paragraph / verse block
  const select = (blockSel, i, n) => ev((blockSel, i, n) => {
    const p = [...document.querySelectorAll(blockSel)].filter((q) => q.offsetParent && q.textContent.trim().length > 40)[i]; if (!p) return false;
    const w = document.createTreeWalker(p, NodeFilter.SHOW_TEXT); let tn = w.nextNode(); while (tn && tn.textContent.trim().length < 20) tn = w.nextNode(); if (!tn) return false;
    const r = document.createRange(); const lead = tn.textContent.length - tn.textContent.trimStart().length; r.setStart(tn, lead); r.setEnd(tn, Math.min(lead + n, tn.length));
    tn.parentElement.scrollIntoView({ block: 'center' }); const s = getSelection(); s.removeAllRanges(); s.addRange(r); document.dispatchEvent(new Event('selectionchange'));
    const b = r.getBoundingClientRect(); const o = { bubbles: true, cancelable: true, clientX: b.x + 20, clientY: b.y + 8 };
    p.dispatchEvent(new PointerEvent('pointerup', { pointerId: 1, pointerType: 'touch', isPrimary: true, ...o })); p.dispatchEvent(new MouseEvent('mouseup', o)); return true;
  }, blockSel, i, n);
  const unselect = () => ev(() => { if (window.__hideSelectionToolbar) window.__hideSelectionToolbar(); getSelection().removeAllRanges(); });
  const step = async (name, fn) => {
    try { await fn(); } catch (e) { fail(`${scale} ${key(name)}: UNREACHED ${String(e.message || e).split('\n')[0].slice(0, 300)}`); await esc(3); await unselect().catch(() => {}); }
  };

  // a letter: its More menu, a footnote, the selection sheet, the note sheet, a bookmark, open tabs
  await step('letter-sheets', async () => {
    await tab('Read'); await tap('volumes of truth'); await tap('^volume two'); await tap('the seventh day'); await settle(1200); await top();
    await tap('^more$'); await must('.more-menu', 'the letter\'s More menu'); await stop('letter-more'); await esc();
    if (!(await clickSel('.fn-ref'))) throw new Error('no footnote marker (.fn-ref) in the letter');
    await settle(); await must('.note-card.open', 'the footnote card'); await stop('footnote'); await esc();   // one Escape: with nothing open, Escape is Back
    if (!(await select('p.letter-para', 0, 40))) throw new Error('no paragraph to select');
    await settle(1200); await stop('sel-sheet');
    await tap('^yellow highlight'); await unselect();
    const noToast = () => ev(() => document.querySelectorAll('.vot-toast').forEach((t) => t.remove()));
    await noToast();   // 'Highlighted · Undo' would lie over the note sheet, 'Bookmarked · Undo' over a tab's card (on CI)
    if (!(await select('p.letter-para', 1, 72))) throw new Error('no second paragraph to select');
    await settle(1200); await tap('^note$'); await settle(); await must('textarea', 'the note sheet'); await stop('note-sheet');
    await ev(() => { const t = document.querySelector('textarea'); if (t) t.focus(); }); await page.keyboard.type('Be steadfast. He strengthens the weak.', { delay: 5 });
    await tap('^save$'); await unselect();
    await tap('^bookmark$'); await settle();
    const opened = await ev(() => { const B = window.BookmarkStore; const all = B && B.all ? B.all() : []; const b = all[all.length - 1]; if (!b || !window.__openBookmarkPopover) return false; window.__openBookmarkPopover(b.id); return true; });
    if (!opened) throw new Error('no bookmark saved, or no __openBookmarkPopover');
    await settle(); await stop('bookmark'); await esc();
    await noToast(); await tap('^open tabs'); await stop('tabs-sheet'); await esc();
  });
  // a Bible verse's menu: a finger's selection inside a verse
  await step('verse-menu', async () => {
    await tab('Read'); await tap('^(the )?(holy scripture|holy bible|bible|scriptures)'); await tap('^old testament'); await tap('^genesis'); await settle(600);
    if (!(await ev(() => { const b = [...document.querySelectorAll('.screen-scroll button, .screen-scroll [role="button"]')].find((x) => /^(chapter )?1(?!\d)/i.test((x.getAttribute('aria-label') || x.textContent).trim())); if (b) b.click(); return !!b; }))) throw new Error('no chapter 1');
    await settle(1500); await top();
    if (!(await select('[data-hl-key]', 2, 30))) throw new Error('no verse to select');
    await settle(1200); await stop('verse-menu'); await unselect();
  });
  await step('quick-settings', async () => { await tab('Read'); await tap('^quick settings$'); await stop('quick-settings'); await esc(); });
  await step('studies', async () => { await tab('Read'); await tap('^(bible )?stud(y|ies)'); await stop('studies'); await ev(() => { const r = [...document.querySelectorAll('.ui-row-press, .ui-row')].filter((x) => x.getBoundingClientRect().width > 0); if (r[0]) r[0].click(); }); await settle(1500); await top(); await stop('study'); });
  await step('answers', async () => { await tab('Read'); await tap('^topics & doctrines'); await settle(1500); await stop('answers'); await ev(() => { const s = [...document.querySelectorAll('.screen-scroll')].filter((e) => e.getBoundingClientRect().width > 0).pop(); if (s) s.scrollTop = 1250; }); await settle(300); await stop('answers-2'); });
  await step('search-results', async () => {
    await tab('Read'); await tap('^search'); await ev(() => { const e = [...document.querySelectorAll('input')].find((x) => x.getBoundingClientRect().width > 0); if (e) e.focus(); });
    await page.keyboard.type('faith', { delay: 20 }); await page.keyboard.press('Enter'); await settle(1800); await stop('search-results');
  });
  await step('web', async () => {
    await tab('Read'); await ev(() => window.__openScriptureWeb({ book: 'genesis' })); await settle(3000); await stop('web-guide');
    await ev(() => { const e = [...document.querySelectorAll('.sw-guide-close')].find((b) => /^got it$/i.test(b.textContent.trim())); if (e) e.click(); }); await sleep(800);
    await ev(() => { const e = [...document.querySelectorAll('.sw-whole')].find((b) => /^whole web$/i.test(b.textContent.trim())); if (e) e.click(); }); await settle(1500); await stop('web-main');
    // lw-ui-19: My Web draws its own key (Timothy's notes, your links, the credit) in the same bar; lw-ui-18 measured the
    // canon's only. Then back to the canon, whose menu the next stop reads.
    if (!(await clickSel('button', '^my web$'))) throw new Error('no My Web in Scripture Web');
    await settle(1500); await stop('web-mine');
    if (!(await clickSel('button', '^scripture web$'))) throw new Error('no way back from My Web'); await settle(1500);
    if (!(await clickSel('button', '^more controls$'))) throw new Error('no More controls in Scripture Web');
    await settle(); await stop('web-menu'); await esc(2);
    await ev(() => window.__screenBack && window.__screenBack()); await sleep(800);
  });
  await step('settings-pages', async () => {
    await tab('Read'); await tap('^quick settings$'); await tap('^settings$');
    await tap('^appearance'); await stop('settings-look'); await tap('^reading font'); await stop('settings-font'); await esc(); await tap('^back to settings'); await top();
    await tap('^your data'); await stop('settings-data'); await tap('^back to settings'); await top();
    await tap('^send feedback'); await stop('feedback');
  });
  // Library rows' More menus (the highlight and the bookmark seeded above)
  for (const [id, re] of [['highlights', '^highlights'], ['bookmarks', '^bookmarks']]) {
    await step(`lib-${id}`, async () => {
      await tab('Yours'); await tap(re); await top(); await stop(`lib-${id}`);
      if (!(await clickSel(ROW_MENU))) throw new Error(`no row More menu in ${id}`);
      await settle(); await stop(`lib-${id}-menu`); await esc();
    });
  }
  await step('listen', async () => {
    await tab('Listen'); await stop('listen-root');
    await tap('^the volumes of truth'); await tap('^volume two'); await stop('listen-volume');
    await ev(() => { const b = document.querySelector('.ui-row-lead.is-play'); if (b) b.click(); }); await sleep(2500);
    await tab('Read'); await must('.audio-bar-summary', 'the mini player'); await stop('mini-player');
    await ev(() => { const b = document.querySelector('.audio-bar-summary'); if (b) b.click(); }); await settle(1500); await stop('player');
    if (!(await clickSel('.np-tool', 'speed'))) throw new Error('no Speed tool in the player');
    await settle(); await stop('player-speed'); await esc(3);
  });
}
