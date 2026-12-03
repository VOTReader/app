/* e2e-home-tiles (lw-ui-12, lw-check-14): Home's Read tiles never cut a title, at any phone width or text size.
   Serves the committed tree, goes through the first run to Home, then for widths 320-412 css px and text sizes
   1.0-1.8 (--font-scale, and the large-text class from 1.8) prints the columns, the tile height, the eyebrow's and
   title's lines and any title cut: clipped by a line clamp, a word broken across two lines, or running out of its tile
   (after the Collaborator's Home fix 6e6532a76 no clamp is left, so the broken word is the cut to watch).
   Each cell runs in three faces: this machine's own serif (System Serif, the default look), Noto Serif (the Pixel's
   System Serif) and Libre Baskerville (the widest reading face); the app bundles both, so CI's Linux and a Windows
   laptop measure them alike.
   Exit 0 = no title cut anywhere; 1 = a cut; 2 = not drivable.
   --shots <dir> writes the tiles at 320/360/412 x 1.0/1.3/1.8; --tag <name> prefixes lines and pictures.
   --fonts-dir android (tools/e2e-faces.mjs): the 'device' pass paints System Serif in Android's own static Noto Serif
   (400/700 only, as the phone has it) instead of this machine's serif. */
import http from 'node:http';
import { resolve, dirname, normalize, extname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { mkdirSync, readFileSync, existsSync, statSync } from 'node:fs';
import puppeteer from 'puppeteer';
import { throughFirstRun, declineTourOffer } from './first-run.mjs';
import { faceArgs, serveAndroidFaces } from './e2e-faces.mjs';

const argv = process.argv.slice(2);
const shotsDir = argv.includes('--shots') ? argv[argv.indexOf('--shots') + 1] : null;
const tag = argv.includes('--tag') ? argv[argv.indexOf('--tag') + 1] : 'x';
const FACE = faceArgs(argv);
if (FACE.android) throw new Error('e2e-home-tiles: --android is not wired here; use e2e-textzoom --android, or --fonts-dir android');
const androidFaces = FACE.fontsDir ? serveAndroidFaces(FACE.fontsDir) : null;
const HERE = dirname(fileURLToPath(import.meta.url));
const ASSETS = resolve(HERE, '..', 'app', 'src', 'main', 'assets');
const MIME = { '.html': 'text/html', '.js': 'application/javascript', '.css': 'text/css', '.json': 'application/json', '.woff2': 'font/woff2', '.png': 'image/png', '.svg': 'image/svg+xml', '.webmanifest': 'application/manifest+json' };
const server = http.createServer((req, res) => {
  let p = decodeURIComponent((req.url || '/').split('?')[0]); if (p === '/') p = '/index.html';
  if (androidFaces && androidFaces.font(p, res)) return;
  const f = normalize(resolve(ASSETS, '.' + p));
  if (!f.startsWith(ASSETS) || !existsSync(f) || !statSync(f).isFile()) { res.writeHead(404); res.end(); return; }
  res.writeHead(200, { 'Content-Type': MIME[extname(f)] || 'application/octet-stream', 'Cache-Control': 'no-store' }); res.end(androidFaces ? androidFaces.body(readFileSync(f), extname(f)) : readFileSync(f));
});
await new Promise((r) => server.listen(0, '127.0.0.1', r));
if (shotsDir) mkdirSync(shotsDir, { recursive: true });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const browser = await puppeteer.launch({ headless: true, args: ['--no-sandbox'] });
let bad = 0;
try {
  const page = await browser.newPage();
  await page.setViewport({ width: 412, height: 900 });
  await page.goto(`http://127.0.0.1:${server.address().port}/index.html`, { waitUntil: 'load' });
  await page.waitForFunction(() => document.querySelector('#root') && document.querySelector('#root').children.length > 0, { timeout: 30000 });
  await throughFirstRun(page); await sleep(800); await declineTourOffer(page); await sleep(400);
  for (const face of ['device', 'Noto Serif', 'Libre Baskerville']) {
  for (const scale of [1, 1.15, 1.3, 1.5, 1.65, 1.8]) {
    for (const w of [320, 340, 360, 375, 393, 412]) {
      await page.setViewport({ width: w, height: 900 });
      const r = await page.evaluate(async (scale, face) => {
        const cf = document.getElementById('custom-fonts');
        // the Latin face itself must load before measuring (fonts.check says true when no face matches at all)
        let faceLoaded = true;
        if (face !== 'device') {
          if (cf) cf.disabled = false; document.documentElement.style.setProperty('--font-body', `'${face}', serif`);
          faceLoaded = (await document.fonts.load(`500 16px '${face}'`, 'Scriptures')).some((x) => x.status === 'loaded' && !/^U\+2017/i.test(x.unicodeRange));
        }
        document.documentElement.style.setProperty('--font-scale', String(scale));
        document.documentElement.classList.toggle('vot-large-text', scale >= 1.8);
        await document.fonts.ready; await new Promise((x) => setTimeout(x, 150));
        const tiles = [...document.querySelectorAll('.root-tile')];
        const cols = new Set(tiles.map((t) => Math.round(t.getBoundingClientRect().left))).size;
        // a word drawn on two lines: its own range has client rects on more than one line
        const brokenWord = (el) => {
          const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT); let n;
          while ((n = walker.nextNode())) {
            for (const m of n.data.matchAll(/\S+/g)) {
              const rg = document.createRange(); rg.setStart(n, m.index); rg.setEnd(n, m.index + m[0].length);
              const tops = new Set([...rg.getClientRects()].filter((q) => q.width > 0).map((q) => Math.round(q.top)));
              if (tops.size > 1) return m[0];
            }
          }
          return null;
        };
        const cut = tiles.map((t) => t.querySelector('.root-tile-title')).filter(Boolean).map((t) => {
          if (t.scrollHeight > t.clientHeight + 1) return t.textContent.trim() + ' (clipped)';
          if (t.scrollWidth > t.clientWidth + 1) return t.textContent.trim() + ' (runs out)';
          const w = brokenWord(t); return w ? t.textContent.trim() + ' (broke ' + w + ')' : null;
        }).filter(Boolean);
        const eyeBroken = tiles.map((t) => t.querySelector('.root-tile-eyebrow')).filter(Boolean).map(brokenWord).filter(Boolean);
        const lh = (el) => { const cs = getComputedStyle(el); return Math.round(el.getBoundingClientRect().height / parseFloat(cs.lineHeight)); };
        const eyeLines = Math.max(0, ...tiles.map((t) => t.querySelector('.root-tile-eyebrow')).filter(Boolean).map(lh));
        const titleLines = Math.max(0, ...tiles.map((t) => t.querySelector('.root-tile-title')).filter(Boolean).map(lh));
        const h = Math.max(0, ...tiles.map((t) => Math.round(t.getBoundingClientRect().height)));
        const doc = document.documentElement; const overflowX = doc.scrollWidth > doc.clientWidth;
        const painted = (() => { const t = document.querySelector('.root-tile-title'); return t ? getComputedStyle(t).fontFamily : ''; })();
        return { cols, cut, eyeLines, titleLines, h, overflowX, n: tiles.length, eyeBroken, painted, faceLoaded };
      }, scale, face);
      if (!r.faceLoaded) throw new Error(`${face} did not load: its pass would measure a fallback face`);
      // lw-engine-17b (review 12-03): no tile found measured nothing and passed; Home draws at least four.
      if (r.n < 4) throw new Error(`${tag} scale ${scale} w ${w}: ${r.n} .root-tile on Home (at least 4 expected): the walk measured nothing`);
      if (r.cut.length || r.eyeBroken.length || r.overflowX) bad++;
      console.log(`${tag} ${face.replace(/ /g, '-')} scale ${scale} w ${w}: cols ${r.cols} tiles ${r.n} h ${r.h} eyebrow-lines ${r.eyeLines} title-lines ${r.titleLines} cut ${JSON.stringify(r.cut)}${r.eyeBroken.length ? ' eyebrow-broke ' + JSON.stringify(r.eyeBroken) : ''}${r.overflowX ? ' OVERFLOW-X' : ''}`);
      if (shotsDir && [320, 360, 412].includes(w) && [1, 1.3, 1.8].includes(scale)) {
        const el = await page.$('.root-tiles');
        if (el) { await el.evaluate((e) => e.scrollIntoView({ block: 'start' })); await sleep(100); await el.screenshot({ path: resolve(shotsDir, `${tag}-${face.replace(/ /g, '-')}-s${scale}-w${w}.png`) }); }
      }
    }
  }
  }
} catch (e) { console.log('ERR ' + (e && e.stack ? e.stack : e)); await browser.close(); server.close(); process.exit(2); } finally { await browser.close().catch(() => {}); server.close(); }
console.log(`${tag}: ${bad} cut cells`);
process.exit(bad ? 1 : 0);
