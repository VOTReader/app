// webkit.mjs ROOT OUT.json : a tour of the app in Safari's own engine as an iPhone; at each stop the words, the tree of tags and what a screen
// reader is told are written down, and every page error. One clock and one dice, so two builds can be held against each other.
import { createRequire } from 'node:module';
import { pathToFileURL } from 'node:url';
import { writeFileSync } from 'node:fs';
const [ROOT, OUT] = process.argv.slice(2);
const { webkit, devices } = createRequire('/opt/node-tools/node_modules/playwright/package.json')('playwright');
const { serveOwnTree } = await import(pathToFileURL(ROOT + '/tools/e2e-read-serve.mjs'));
const { throughFirstRun, declineTourOffer } = await import(pathToFileURL(ROOT + '/tools/first-run.mjs'));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const { server, url } = await serveOwnTree();
const browser = await webkit.launch();
const ctx = await browser.newContext({ ...devices['iPhone 14'], bypassCSP: true, serviceWorkers: 'block' });
const page = await ctx.newPage(); const errors = [], stops = {};
page.on('pageerror', (e) => errors.push(String((e && e.stack) || e).slice(0, 400)));
page.on('console', (m) => { if (m.type() === 'error' && !/404|Failed to load|ERR_|cloudflare/i.test(m.text())) errors.push('console: ' + m.text().slice(0, 300)); });
await page.route(/votreader-assets|audio\.votreader|\.mp3(\?|$)|cloudflareinsights/, (r) => r.fulfill({ status: 404, body: '' }));
await page.addInitScript(() => {
  let s = 7; Math.random = () => { s = (s * 16807) % 2147483647; return s / 2147483647; };
});
await page.goto(url, { waitUntil: 'load' });
await throughFirstRun(page); await declineTourOffer(page);
await sleep(2000);
const snap = async (name) => {
  stops[name] = await page.evaluate(() => {
    const out = []; const seen = (el) => el.getClientRects().length > 0;
    const walk = (el) => { for (const c of el.childNodes) {
      if (c.nodeType === 3) { const t = c.textContent.replace(/\s+/g, ' ').trim(); if (t) out.push('"' + t.slice(0, 160) + '"'); continue; }
      if (c.nodeType !== 1 || /^(SCRIPT|STYLE)$/.test(c.tagName) || !seen(c)) continue;
      out.push('<' + c.tagName.toLowerCase() + ['class', 'role', 'aria-label', 'aria-expanded', 'aria-checked', 'aria-selected', 'd'].map((a) => (c.getAttribute(a) ? ' ' + a + '=' + c.getAttribute(a) : '')).join('') + '>'); walk(c);
    } };
    walk(document.body); return out;
  });
};
const press = async (re, wait = 900) => {
  const r = await page.evaluate((src) => { const re = new RegExp(src, 'i'); const lab = (e) => (e.getAttribute('aria-label') || e.textContent || '').replace(/\s+/g, ' ').trim();
    const els = [...document.querySelectorAll('button,[role="button"],a,[role="tab"],[role="menuitem"],[role="radio"],[role="switch"]')].filter((e) => e.getClientRects().length && !e.closest('[inert]'));
    const el = els.reverse().find((e) => re.test(lab(e))); if (!el) return 'NOT FOUND ' + src + ': ' + els.slice(0, 30).map((e) => lab(e).slice(0, 22)).join(' | '); el.scrollIntoView({ block: 'center' }); el.click(); return null; }, re);
  await sleep(wait); if (r) throw new Error(r);
};
const at = async (p, wait = 2500) => { await page.goto(url + '?p=' + encodeURIComponent(p), { waitUntil: 'load' }); await sleep(wait); };
const step = async (name, fn) => { try { await fn(); await snap(name); } catch (e) { stops[name] = ['THROWN ' + String(e.message || e).slice(0, 300)]; } process.stdout.write(name + ' '); };
const choose = (key) => page.evaluate((key) => { const el = document.querySelector('.pager-page.is-active [data-hl-key="' + key + '"]') || document.querySelector('.pager-page.is-active [data-hl-key]'); if (!el) throw new Error('no block'); el.scrollIntoView({ block: 'center' });
  const w = document.createTreeWalker(el, NodeFilter.SHOW_TEXT); let n = w.nextNode(); while (n && n.data.trim().length < 12) n = w.nextNode(); const r = document.createRange(); r.setStart(n, 0); r.setEnd(n, Math.min(11, n.length)); const s = getSelection(); s.removeAllRanges(); s.addRange(r); document.dispatchEvent(new Event('selectionchange')); return el.dataset.hlKey; }, key);

const { beApple, putFinger, holdWord } = await import(pathToFileURL(ROOT + '/tools/select-driver.mjs'));
await page.addInitScript(`(${beApple})();`);
// a press as a finger makes it, on the button itself: pointer events and then the click
const tapOn = async (sel, re, wait = 1400) => { const r = await page.evaluate(([sel, re]) => { const x = new RegExp(re || '', 'i'); const lab = (e) => (e.getAttribute('aria-label') || '') + ' ' + (e.innerText || '').replace(/\s+/g, ' ').trim();
  const el = [...document.querySelectorAll(sel)].reverse().find((e) => e.getClientRects().length && x.test(lab(e).trim())); if (!el) return 'nothing: ' + [...document.querySelectorAll(sel)].map((e) => lab(e).slice(0, 26)).join(' | ').slice(0, 500);
  const b = el.getBoundingClientRect(), at = { bubbles: true, cancelable: true, composed: true, clientX: b.left + b.width / 2, clientY: b.top + b.height / 2, pointerType: 'touch', pointerId: 7, isPrimary: true };
  el.dispatchEvent(new PointerEvent('pointerdown', at)); el.dispatchEvent(new PointerEvent('pointerup', at)); el.click(); return null; }, [sel, re]); await sleep(wait); if (r) throw new Error(r); };
const hold = async (nth = 1) => { const at = await page.evaluate((nth) => { const el = [...document.querySelectorAll('.pager-page.is-active [data-hl-key]')].filter((e) => e.getClientRects().length && e.textContent.trim().length > 60)[nth]; el.scrollIntoView({ block: 'center' });
  const b = el.getBoundingClientRect(); return { x: b.left + b.width / 2, y: b.top + 14 }; }, nth); await sleep(500); return page.evaluate(holdWord, at); };
const marks = () => page.evaluate(() => JSON.stringify([Object.entries(AnnotationStore.all()).flatMap(([k, a]) => (Array.isArray(a) ? a : [a]).map((h) => [k, h.kind, h.color, h.start, h.end])), Object.values(NoteStore.all()).map((n) => [n.body, n.color, n.keys, n.fullText])]));
const t = async (n, fn) => { let more = ''; try { more = JSON.stringify(await fn()) || ''; } catch (e) { more = 'XX ' + String(e.message).slice(0, 500); } console.log(n, more, await marks(), '|', await page.evaluate(() => [...document.querySelectorAll('[class*="vot-toast"]')].filter((x) => x.getClientRects().length).map((x) => x.innerText.replace(/\s+/g, ' ')).join(' / '))); };
await at('letter:death-and-awakening:3', 4000); await page.evaluate(putFinger);
console.log(JSON.stringify(await hold(1)));
console.log(await page.evaluate(() => JSON.stringify({ sel: String(getSelection()), btns: [...document.querySelectorAll('.sel-toolbar button')].filter((x) => x.getClientRects().length).map((b) => (b.getAttribute('aria-label') || b.innerText).slice(0, 22) + (b.disabled ? '(off)' : '')), ready: AnnotationStore.isReady && AnnotationStore.isReady(), status: AnnotationStore._status })));
await page.evaluate(() => { const add = AnnotationStore.add; window.__calls = []; AnnotationStore.add = function (...a) { window.__calls.push(['add', JSON.stringify(a).slice(0, 300)]); return add.apply(this, a); }; });
const box = await page.evaluate(() => { const b = [...document.querySelectorAll('.sel-toolbar button')].find((x) => /^yellow/.test(x.getAttribute('aria-label') || '')); const r = b.getBoundingClientRect(); const at = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2); return { x: r.left + r.width / 2, y: r.top + r.height / 2, hit: at && at.outerHTML.slice(0, 120) }; });
console.log(JSON.stringify(box)); await page.evaluate(() => { for (const t of ['touchstart','touchend','pointerdown','pointerup','pointercancel','mousedown','click','selectionchange']) document.addEventListener(t, (e) => window.__calls.push([t, (e.target.getAttribute && e.target.getAttribute('aria-label')) || e.target.nodeName, String(getSelection())]), true); });
if (process.env.HOW === 'mouse') await page.mouse.click(box.x, box.y); else if (process.env.HOW === 'click') await page.evaluate(() => [...document.querySelectorAll('.sel-toolbar button')].find((x) => /^yellow/.test(x.getAttribute('aria-label') || '')).click()); else await page.touchscreen.tap(box.x, box.y);
for (const ms of [0, 500, 1500, 3000]) { await sleep(ms); console.log(ms, await page.evaluate(() => JSON.stringify({ calls: window.__calls, all: AnnotationStore.all(), bar: !!document.querySelector('.sel-toolbar') && getComputedStyle(document.querySelector('.sel-toolbar')).visibility, sel: String(getSelection()), toast: [...document.querySelectorAll('[class*="toast"]')].map((x) => x.className + ':' + x.innerText).join('/') })).then((x) => x.slice(0, 900))); }
await page.screenshot({ path: '/tmp/claude-0/s/624242455109/scratchpad/tmp/wkdbg.png' });
console.log(errors); await browser.close(); server.close(); process.exit(0);
