/**
 * e2e-looks-faces — in a look that ships its own reading face, does any text still paint in the phone's serif?
 * (lw-engine-13, 2026-12-03)
 *
 *   node tools/e2e-looks-faces.mjs [--width 411] [--scale 1.3] [--looks modern,lora] [--json FILE]
 *
 * Every look but System Serif routes body text through --font-body and keeps the bundled Cinzel chrome on (use-settings
 * enables #custom-fonts), so its titles and rows should never reach the OS serif. Where a stack still ends in the
 * generic `serif` and the faces before it are missing (or lack a glyph), the phone paints that text in Noto Serif:
 * the widest serif there is, and the face that broke words in lw-engine-12. This walk serves the app with the generic
 * serif swapped for the Android faces (e2e-faces --fonts-dir android: VOTAndroidSerif), sets each look the way
 * use-settings does, and asks Chrome (CSS.getPlatformFontsForNode) which faces really drew each text element on
 * Home, a letter, its footnote sheet, the Scriptures list and Settings. Any element drawn wholly or partly in
 * VOTAndroidSerif under a bundled look is printed with its selector, its computed stack and its glyph share.
 * Exit 1 when one is found: the census is the check.
 */
import http from 'node:http';
import { resolve, dirname, normalize, extname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { readFileSync, writeFileSync, existsSync, statSync } from 'node:fs';
import puppeteer from 'puppeteer';
import { throughFirstRun } from './first-run.mjs';
import { serveAndroidFaces, ANDROID_FONTS, ANDROID_SERIF, phoneViewport } from './e2e-faces.mjs';
import { READING_FONTS } from '../app/src/main/assets/src/utils/reading-fonts.js';

const argv = process.argv.slice(2);
const arg = (k, d) => (argv.includes(k) ? argv[argv.indexOf(k) + 1] : d);
const WIDTH = Number(arg('--width', 411));
const SCALE = Number(arg('--scale', 1.3));
const ONLY = argv.includes('--looks') ? new Set(arg('--looks').split(',')) : null;
const JSON_OUT = arg('--json', null);
const LOOKS = READING_FONTS.filter((f) => f.id !== 'classic' && (!ONLY || ONLY.has(f.id)));
// --control: a look whose face does not exist, so all its body text falls to the OS serif - proof the census bites
if (argv.includes('--control')) LOOKS.push({ id: 'control', css: "'No Such Face', serif" });

const HERE = dirname(fileURLToPath(import.meta.url));
const ASSETS = resolve(HERE, '..', 'app', 'src', 'main', 'assets');
const MIME = { '.html': 'text/html', '.js': 'application/javascript', '.css': 'text/css', '.json': 'application/json', '.woff2': 'font/woff2', '.woff': 'font/woff', '.jpg': 'image/jpeg', '.png': 'image/png', '.svg': 'image/svg+xml', '.webmanifest': 'application/manifest+json' };
const faces = serveAndroidFaces(ANDROID_FONTS);
const server = http.createServer((req, res) => {
  let p = decodeURIComponent((req.url || '/').split('?')[0]); if (p === '/' || p === '') p = '/index.html';
  if (faces.font(p, res)) return;
  const f = normalize(resolve(ASSETS, '.' + p));
  if (!f.startsWith(ASSETS) || !existsSync(f) || !statSync(f).isFile()) { res.writeHead(404); res.end(); return; }
  res.writeHead(200, { 'Content-Type': MIME[extname(f).toLowerCase()] || 'application/octet-stream', 'Cache-Control': 'no-store' });
  res.end(faces.body(readFileSync(f), extname(f).toLowerCase()));
});
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const BASE = `http://127.0.0.1:${server.address().port}/index.html`;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const browser = await puppeteer.launch({ headless: true, args: ['--no-sandbox', '--disable-gpu'], protocolTimeout: 240000 });
const found = [];
let measured = 0;
try {
  const page = await browser.newPage();
  await phoneViewport(page, WIDTH, false);
  await page.setRequestInterception(true);
  page.on('request', (r) => { if (/votreader-assets|\.mp3(\?|$)/.test(r.url())) r.respond({ status: 404, body: '' }); else r.continue(); });
  await page.goto(BASE, { waitUntil: 'load' });
  await page.waitForFunction(() => document.querySelector('#root') && document.querySelector('#root').children.length > 0, { timeout: 30000 });
  await sleep(700);
  await throughFirstRun(page);
  const cdp = await page.createCDPSession();
  await cdp.send('DOM.enable'); await cdp.send('CSS.enable');
  // the look as use-settings applies it: #custom-fonts on, --font-body the look's stack (served with the Android serif)
  const setLook = (css) => page.evaluate((css, s) => {
    const cf = document.getElementById('custom-fonts'); if (cf) cf.disabled = false;
    document.documentElement.style.setProperty('--font-body', css);
    document.documentElement.style.setProperty('--font-scale', String(s));
    document.documentElement.classList.toggle('vot-large-text', s >= Math.min(1.8, Math.min(screen.width, screen.height) / 240));   // use-settings largeTextFrom
  }, css, SCALE);
  const click = async (re) => { await page.evaluate((re) => { const b = [...document.querySelectorAll('button,[role=button],.ui-row,.tabbar-tab')].find((x) => x.getBoundingClientRect().width > 0 && new RegExp(re, 'i').test((x.getAttribute('aria-label') || x.textContent).replace(/\s+/g, ' ').trim())); if (b) b.click(); }, re); await sleep(900); };
  const home = async () => { for (let i = 0; i < 3; i++) { await page.keyboard.press('Escape'); await sleep(250); } await click('^Read$'); await click('^Home$'); };
  const census = async (look, screen) => {
    await sleep(400);
    await page.evaluate(async () => { await document.fonts.ready; });
    const n = await page.evaluate(() => {
      let k = 0; document.querySelectorAll('[data-lf]').forEach((e) => e.removeAttribute('data-lf'));
      for (const el of document.body.querySelectorAll('*')) {
        if (k >= 1200 || el.closest('svg, script, style, [aria-hidden="true"], .sr-only')) continue;
        if (![...el.childNodes].some((c) => c.nodeType === 3 && /\S/.test(c.nodeValue))) continue;
        const r = el.getBoundingClientRect(); if (!(r.width > 0 && r.height > 0)) continue;
        el.setAttribute('data-lf', String(k++));
      }
      return k;
    });
    const { root } = await cdp.send('DOM.getDocument', { depth: -1 });
    const { nodeIds } = await cdp.send('DOM.querySelectorAll', { nodeId: root.nodeId, selector: '[data-lf]' });
    for (const nodeId of nodeIds) {
      let fonts;
      try { ({ fonts } = await cdp.send('CSS.getPlatformFontsForNode', { nodeId })); } catch { continue; }
      measured++;
      // the served Android faces report their file's own name (Noto Serif); the 'noto-serif' look is the same family, so it is skipped
      const os = look.id === 'noto-serif' ? [] : fonts.filter((f) => f.familyName === ANDROID_SERIF || /^noto serif/i.test(f.familyName));
      if (!os.length) continue;
      const glyphs = fonts.reduce((a, f) => a + f.glyphCount, 0), osGlyphs = os.reduce((a, f) => a + f.glyphCount, 0);
      const info = await page.evaluate((i) => {
        const e = document.querySelector(`[data-lf="${i}"]`); if (!e) return null;
        const c = typeof e.className === 'string' ? e.className.trim().split(/\s+/).slice(0, 2).join('.') : '';
        const cs = getComputedStyle(e);
        return { el: e.tagName.toLowerCase() + (c ? '.' + c : ''), text: e.textContent.trim().replace(/\s+/g, ' ').slice(0, 40), stack: cs.fontFamily, weight: cs.fontWeight };
      }, String(nodeIds.indexOf(nodeId)));
      if (!info) continue;
      found.push({ look: look.id, screen, ...info, os: `${osGlyphs}/${glyphs}`, fonts: fonts.map((f) => `${f.familyName}${f.isCustomFont ? '' : '(system)'}:${f.glyphCount}`).join(', ') });
    }
    return n;
  };
  for (const look of LOOKS) {
    const css = look.css.replace(/(?<![-\w])serif(?![-\w])/g, ANDROID_SERIF);
    let count = 0; const per = [];
    await home(); await setLook(css); { const c = await census(look, 'home'); count += c; per.push(`home:${c}`); }
    await click('volumes of truth'); await click('^volume two'); await click('the seventh day'); await sleep(900); await setLook(css); { const c = await census(look, 'letter'); count += c; per.push(`letter:${c}`); }
    if (await page.evaluate(() => { const f = document.querySelector('.fn-ref'); if (f) f.click(); return !!f; })) { await sleep(900); await setLook(css); { const c = await census(look, 'footnote'); count += c; per.push(`footnote:${c}`); } await page.keyboard.press('Escape'); await sleep(400); }
    await home(); await click('^(the )?(holy scripture|holy bible|bible|scriptures)'); await setLook(css); { const c = await census(look, 'scriptures'); count += c; per.push(`scriptures:${c}`); }
    await home(); await click('^quick settings$'); await click('^settings$'); await setLook(css); { const c = await census(look, 'settings'); count += c; per.push(`settings:${c}`); }
    const mine = found.filter((f) => f.look === look.id);
    console.log(`${look.id.padEnd(22)} elements=${String(count).padStart(4)} [${per.join(' ')}] in-OS-serif=${mine.length}${mine.length ? '  (' + [...new Set(mine.map((f) => f.el))].slice(0, 4).join(' | ') + ')' : ''}`);
  }
} finally { await browser.close(); server.close(); }
if (JSON_OUT) writeFileSync(resolve(JSON_OUT), JSON.stringify(found, null, 1));
if (!measured) { console.log('FAIL nothing measured: CSS.getPlatformFontsForNode answered for no element'); process.exit(1); }
if (found.length) {
  const by = new Map();
  for (const f of found) { const k = `${f.el} | ${f.stack}`; if (!by.has(k)) by.set(k, { ...f, looks: new Set(), screens: new Set() }); by.get(k).looks.add(f.look); by.get(k).screens.add(f.screen); }
  console.log(`\nFAIL ${found.length} text element(s) in a bundled look still paint in the OS serif (${by.size} rule(s)):`);
  for (const [k, v] of by) console.log(`  ${k}\n     "${v.text}" weight ${v.weight}, OS glyphs ${v.os}; ${v.fonts}\n     looks: ${[...v.looks].join(',')}; screens: ${[...v.screens].join(',')}`);
  process.exit(1);
}
console.log(`\ne2e-looks-faces PASS: ${measured} text elements over ${LOOKS.length} looks, none in the OS serif`);
