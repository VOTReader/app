/* One page of one copy (wt-base or wt-lane) in a real browser; nothing from outside is fetched. */
import { pathToFileURL } from 'node:url';
import { createRequire } from 'node:module';
import { cover } from './cover.mjs';
const S = '/tmp/claude-0/s/624242455109/scratchpad/';
/** which state of the lane is compared: its newest (my own build of 0000c67fe, in review/wt-now), or LANE=wt-lane (a51dab369) */
export const LANE = process.env.LANE || 'wt-now';
export const at = (copy) => (copy === 'wt-now' || copy === 'wt-tip' ? 'review/' : '') + copy;
const puppeteer = createRequire(S + 'wt-lane/package.json')('puppeteer');
const WK = process.env.ENGINE === 'webkit' ? await import('./wk.mjs') : null;
export const launch = (args = []) => WK ? WK.wkLaunch() : puppeteer.launch({ headless: true, protocolTimeout: 120000, args: ['--no-sandbox', '--disable-dev-shm-usage', '--autoplay-policy=no-user-gesture-required', '--disable-background-timer-throttling', '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows', ...args] });
export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const wavs = new Map();
/** n seconds of near silence, 8 kHz mono, for every recording asked of the outside */
export function wav(n) { if (wavs.has(n)) return wavs.get(n); const len = n * 8000, b = Buffer.alloc(44 + len, 128); b.write('RIFF', 0); b.writeUInt32LE(36 + len, 4); b.write('WAVEfmt ', 8); b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(1, 22); b.writeUInt32LE(8000, 24); b.writeUInt32LE(8000, 28); b.writeUInt16LE(1, 32); b.writeUInt16LE(8, 34); b.write('data', 36); b.writeUInt32LE(len, 40); wavs.set(n, b); return b; }
export async function start(copy, o = {}) {
  const tools = S + at(copy) + '/tools/';
  const { serveOwnTree } = await import(pathToFileURL(tools + 'e2e-read-serve.mjs').href);
  const { throughFirstRun, declineTourOffer } = await import(pathToFileURL(tools + 'first-run.mjs').href);
  const { server, url, base } = o.serve ? await o.serve(copy) : await serveOwnTree();
  const own = !o.browser;
  const browser = o.browser || (WK ? await WK.wkLaunch() : await puppeteer.launch({ headless: true, protocolTimeout: 120000, args: ['--no-sandbox', '--disable-dev-shm-usage', '--autoplay-policy=no-user-gesture-required', ...(o.args || [])] }));
  const context = own ? null : await browser.createBrowserContext();
  const page = WK ? await WK.wkPage(browser.raw, o.view || { width: 390, height: 844, deviceScaleFactor: 1, isMobile: true, hasTouch: true }, !!o.sw) : own ? (await browser.pages())[0] || await browser.newPage() : await context.newPage();
  if (!own) { const c = await page.createCDPSession(); await c.send('Emulation.setFocusEmulationEnabled', { enabled: true }); }
  page.setDefaultTimeout(45000);
  await page.setViewport(o.view || (WK ? { width: 390, height: 844, deviceScaleFactor: 1, isMobile: true, hasTouch: true } : { width: 412, height: 915, deviceScaleFactor: 1, isMobile: true, hasTouch: true }));
  const errors = [], outside = [], failed = new Set(o.fail || []);
  page.on('pageerror', (e) => errors.push('PAGEERROR ' + String((e && e.message) || e).slice(0, 300)));
  page.on('console', (m) => { if (m.type() === 'error' || (o.warn && m.type() === 'warn')) errors.push(m.type() + ' ' + m.text().slice(0, 300)); });
  await page.setRequestInterception(true);
  const block = { re: o.block || null }, hold = { re: o.hold || null, held: [] };
  const answer = (r) => {
    const u = r.url();
    if (hold.re && hold.re.test(u)) { hold.held.push(r); return; }
    if (block.re && block.re.test(u)) { r.abort('failed').catch(() => {}); return; }
    if (u.startsWith(base) || u.startsWith('data:') || u.startsWith('blob:')) { r.continue().catch(() => {}); return; }
    outside.push(u.slice(0, 120));
    if (o.give) { const g = o.give(u, r); if (g) { r.respond({ status: 200, headers: { 'Access-Control-Allow-Origin': '*' }, ...g }).catch(() => {}); return; } }
    if (o.sound && /\.(mp3|m4a|ogg)(\?|$)/.test(u)) { const w = wav(o.sound), rg = /bytes=(\d+)-(\d*)/.exec(r.headers().range || ''); if (rg) { const a = Number(rg[1]), b = rg[2] ? Math.min(Number(rg[2]), w.length - 1) : w.length - 1; r.respond({ status: 206, contentType: 'audio/wav', headers: { 'Access-Control-Allow-Origin': '*', 'Accept-Ranges': 'bytes', 'Content-Range': `bytes ${a}-${b}/${w.length}` }, body: w.subarray(a, b + 1) }).catch(() => {}); } else r.respond({ status: 200, contentType: 'audio/wav', headers: { 'Access-Control-Allow-Origin': '*', 'Accept-Ranges': 'bytes' }, body: w }).catch(() => {}); return; }
    r.respond({ status: 404, contentType: 'text/plain', headers: { 'Access-Control-Allow-Origin': '*' }, body: 'not here' }).catch(() => {});
  };
  page.on('request', answer);
  if (!o.sw) await page.evaluateOnNewDocument(() => { try { delete Navigator.prototype.serviceWorker; } catch (_e) { /* */ } });
  if (o.fixed !== false) await page.evaluateOnNewDocument((at) => {
    const D = Date, t0 = D.now(), p0 = performance.now();
    const key = '__t0'; let start = at; try { const k = sessionStorage.getItem(key); if (k) start = Number(k) + 0; else sessionStorage.setItem(key, String(at)); } catch (_e) { /* */ }
    let shift = 0; try { shift = Number(sessionStorage.getItem('__shift') || 0); } catch (_e) { /* */ }
    // the clock goes on from the fixed start; a reload goes on where the page before left off
    try { const seen = Number(sessionStorage.getItem('__seen') || 0); if (seen > start) start = seen; } catch (_e) { /* */ }
    const now = () => { const n = Math.floor(start + shift + (performance.now() - p0)); return n; };
    addEventListener('pagehide', () => { try { sessionStorage.setItem('__seen', String(now() - shift)); } catch (_e) { /* */ } });
    class F extends D { constructor(...a) { if (a.length) super(...a); else super(now()); } static now() { return now(); } }
    window.Date = F; window.__skip = (ms) => { shift += ms; try { sessionStorage.setItem('__shift', String(shift)); } catch (_e) { /* */ } };
    let s = 12345; window.__reseed = (n) => { s = n; }; Math.random = () => { s = (s * 1103515245 + 12345) & 0x7fffffff; return s / 0x7fffffff; };
    try { Crypto.prototype.getRandomValues = function (a) { let q = s; for (let i = 0; i < a.length; i++) { q = (q * 1103515245 + 12345) & 0x7fffffff; a[i] = q; } return a; }; } catch (_e) { /* */ }
    void t0;
  }, o.at || Date.UTC(2026, 11, 20, 17, 0, 0));
  for (const f of o.before || []) await page.evaluateOnNewDocument(...(Array.isArray(f) ? f : [f]));
  const ctx = { copy, page, browser, server, url, base, errors, outside, block, hold, release: (n = 1e9) => { const l = hold.held.splice(0, n), re = hold.re; hold.re = null; l.forEach(answer); hold.re = re; return l.length; }, throughFirstRun, declineTourOffer };
  ctx.close = async () => { await (own ? browser : WK ? page : context).close().catch(() => {}); server.close(); };
  ctx.server.closeAllConnections && 0;
  ctx.go = async (u = url) => { await page.goto(u, { waitUntil: 'domcontentloaded' }); };
  /** press the first visible control whose name starts with / matches */
  ctx.press = async (want, opt = {}) => {
    const src = want instanceof RegExp ? { re: want.source, fl: want.flags } : { s: want };
    const until = Date.now() + (opt.wait || 8000);
    for (;;) {
      const hit = await page.evaluate((src, sel, nth) => {
        const re = src.re ? new RegExp(src.re, src.fl) : null;
        const all = [...document.querySelectorAll(sel)].filter((x) => { const r = x.getBoundingClientRect(); return r.width > 0 && r.height > 0 && !x.closest('[inert]') && getComputedStyle(x).visibility !== 'hidden'; });
        const name = (x) => (x.getAttribute('aria-label') || x.textContent || '').trim().replace(/\s+/g, ' ');
        const hits = all.filter((x) => (re ? re.test(name(x)) : name(x).startsWith(src.s)));
        const b = hits[nth || 0];
        if (!b) return null;
        b.scrollIntoView({ block: 'nearest' });
        const n = name(b); b.click(); return n;
      }, src, opt.sel || 'button,[role=button],[role=menuitem],[role=tab],a,[role=option],[role=radio],[role=switch],[role=checkbox],summary', opt.nth || 0);
      if (hit !== null) { await sleep(opt.after === undefined ? 450 : opt.after); return hit; }
      if (Date.now() > until) { const seen = await ctx.controls(); throw new Error('no control ' + want + ' on screen: ' + seen.slice(0, 40).join(' | ')); }
      await sleep(150);
    }
  };
  ctx.controls = () => page.evaluate(() => [...document.querySelectorAll('button,[role=button],[role=menuitem],[role=tab],a,[role=switch]')].filter((x) => { const r = x.getBoundingClientRect(); return r.width > 0 && r.height > 0 && !x.closest('[inert]'); }).map((x) => (x.getAttribute('aria-label') || x.textContent || '').trim().replace(/\s+/g, ' ').slice(0, 60)));
  ctx.focus = () => page.evaluate(() => { const a = document.activeElement; if (!a) return 'none'; return a.tagName.toLowerCase() + (a.id ? '#' + a.id : '') + (typeof a.className === 'string' && a.className ? '.' + a.className.trim().split(/\s+/).slice(0, 2).join('.') : '') + ' "' + (a.getAttribute('aria-label') || a.textContent || '').trim().replace(/\s+/g, ' ').slice(0, 50) + '"'; });
  ctx.text = (sel) => page.evaluate((sel) => { const e = document.querySelector(sel); return e ? e.innerText.replace(/\s+/g, ' ').trim() : null; }, sel);
  ctx.wait = (fn, ...a) => page.waitForFunction(fn, { timeout: 30000, polling: 100 }, ...a);
  ctx.dump = (sel = 'body') => page.evaluate((sel) => {
    const out = [];
    const walk = (el, d) => {
      const tag = el.tagName.toLowerCase(); if (['script', 'style', 'noscript', 'link', 'meta'].includes(tag)) return;
      const at = [...el.attributes].map((a) => [a.name, a.value]).sort((x, y) => (x[0] < y[0] ? -1 : 1));
      if (el === document.activeElement) at.push(['.focus', '1']);
      out.push(' '.repeat(d) + '<' + tag + at.map(([k, v]) => ` ${k}="${v}"`).join('') + '>');
      let text = '';
      const say = () => { if (text.trim()) out.push(' '.repeat(d + 1) + JSON.stringify(text)); text = ''; };
      for (const c of el.childNodes) { if (c.nodeType === 3) text += c.data; else if (c.nodeType === 1) { say(); walk(c, d + 1); } }
      say();
    };
    const root = document.querySelector(sel); if (root) walk(root, 0); return out.join('\n');
  }, sel);
  ctx.snaps = new Map();
  ctx.settled = async (sel = 'body', most = 4000) => { let last = await ctx.dump(sel); const until = Date.now() + most; for (;;) { await sleep(250); const d = await ctx.dump(sel); if (d === last || Date.now() > until) return d; last = d; } };
  ctx.snap = async (label, sel = 'body', most) => { const d0 = clean(await ctx.settled(sel, most)), d = o.even ? o.even(d0) : d0; ctx.snaps.set(label, d); return d; };
  if (process.env.COVER !== '0' && !WK) await cover(ctx);
  return ctx;
}
export const clean = (d) => { const ids = new Map(), rs = new Map(); return d.replace(/:r[0-9a-z]{1,4}:/g, (m) => { if (!rs.has(m)) rs.set(m, ':R' + rs.size + ':'); return rs.get(m); }).replace(/127\.0\.0\.1:\d+/g, 'own').replace(/blob:http:\/\/own\/[0-9a-f-]+/g, 'blob:x')
  .replace(/\b[a-z]{1,8}[-_](?:17\d{11}|m[a-z0-9]{7})[-_a-z0-9]*/g, (m) => { if (!ids.has(m)) ids.set(m, 'ID' + ids.size); return ids.get(m); })
  .replace(/\b17\d{11}\b/g, 'T')
  .replace(/v\d+\.\d+\.\d+-[0-9a-f]{10}(-new)?/g, 'BUILD')
  .replace(/"t(m[a-z0-9]{7})[a-z0-9]{3,6}"/g, '"TAB"')
  .replace(/(<svg) aria-hidden="true"/g, '$1').replace(/--sel-sheet-h: \d+px/g, '--sel-sheet-h: X').replace(/data-thread-labels="\d+"/g, 'data-thread-labels="N"'); };
/** Run a walk on both copies and tell where what it says differs. */
export async function both(name, walk, o = {}) {
  const said = {}, snaps = {};
  for (const copy of process.env.COPIES ? process.env.COPIES.split(',') : o.copies || ['wt-base', LANE]) {
    const id = said[copy] ? copy + '#2' : copy;
    const lines = said[id] = [];
    const say = (...a) => { const t = a.map((x) => (typeof x === 'string' ? x : JSON.stringify(x))).join(' '); lines.push(t); };
    const ctx = await start(copy, typeof o.start === 'function' ? o.start(copy) : o.start || {});
    const t0 = Date.now();
    try { await walk(ctx, say); } catch (e) { say('THROWN ' + String((e && e.message) || e).slice(0, 900)); if (process.env.TRACE) console.log(e); }
    snaps[id] = ctx.snaps;
    say('errors: ' + JSON.stringify([...new Set(ctx.errors.map((e) => e.replace(/127\.0\.0\.1:\d+/g, 'own')))].filter((e) => !/status of 404/.test(e))));
    if (process.env.TIME) console.log(copy, Date.now() - t0, 'ms');
    await ctx.close();
  }
  const [a, b] = Object.values(said);
  if (process.env.SHOW || !b) console.log((a || []).join('\n'));
  if (!b) return said;
  const same = a.join('\n') === b.join('\n');
  for (const [id, x] of Object.entries(said)) for (const l of x) if (/^THROWN/.test(l)) console.log('  (' + id + ' ' + l.slice(0, 700) + ')');
  console.log('### ' + name + ': ' + (same ? 'SAME (' + a.length + ' lines)' : 'DIFFERENT'));
  if (!same) { const n = Math.max(a.length, b.length); let shown = 0; for (let i = 0; i < n && shown < (o.max || 40); i++) if (a[i] !== b[i]) { shown++; console.log('  BASE ' + (a[i] || '-').slice(0, 1500)); console.log('  LANE ' + (b[i] || '-').slice(0, 1500)); } }
  const [sa, sb] = Object.values(snaps);
  let n = 0, bad = 0;
  for (const [k, va] of sa) {
    n++;
    const vb = sb.get(k);
    if (vb === undefined) { console.log('  no snapshot in LANE: ' + k); bad++; continue; }
    if (va === vb) continue;
    bad++; console.log('  >> page differs at "' + k + '"'); lineDiff(va, vb, o.lines || 14);
  }
  for (const k of sb.keys()) if (!sa.has(k)) console.log('  no snapshot in BASE: ' + k);
  if (n) console.log('  ' + n + ' pages compared, ' + bad + ' differ');
  return said;
}
export function lineDiff(a, b, most = 14, out = console.log) {
  const A = a.split('\n'), B = b.split('\n');
  const count = (x) => { const m = new Map(); for (const l of x) m.set(l, (m.get(l) || 0) + 1); return m; };
  const ca = count(A), cb = count(B), oa = [], ob = [];
  for (const [l, n] of ca) { const d = n - (cb.get(l) || 0); if (d > 0) oa.push([l.trim(), d]); }
  for (const [l, n] of cb) { const d = n - (ca.get(l) || 0); if (d > 0) ob.push([l.trim(), d]); }
  const pre = (x, y) => { let q = 0; while (q < x.length && x[q] === y[q]) q++; return q; };
  let shown = 0; const used = new Set();
  for (const [l, d] of oa) {
    if (shown++ >= most) break;
    let at = -1, best = 24; ob.forEach(([m], k) => { if (!used.has(k)) { const q = pre(l, m); if (q > best) { best = q; at = k; } } });
    if (at >= 0 && l.length > 200) { used.add(at); const m = ob[at][0]; out('     ' + l.slice(0, 70) + ' ... at ' + best + ':'); out('       BASE ...' + l.slice(Math.max(0, best - 60), best + 260)); out('       LANE ...' + m.slice(Math.max(0, best - 60), best + 260)); }
    else out('     BASE' + (d > 1 ? ' x' + d : '') + ' ' + l.slice(0, 420));
  }
  shown = 0;
  ob.forEach(([l, d], k) => { if (!used.has(k) && shown++ < most) out('     LANE' + (d > 1 ? ' x' + d : '') + ' ' + l.slice(0, 420)); });
  if (!oa.length && !ob.length) { let k = 0; while (A[k] === B[k]) k++; out('     the same lines in another order, first at ' + k + ': ' + (A[k] || '').trim().slice(0, 160) + '  |  ' + (B[k] || '').trim().slice(0, 160)); }
}
export const boot = async (ctx) => { await ctx.go(); const l = await ctx.throughFirstRun(ctx.page); await sleep(600); await ctx.declineTourOffer(ctx.page); await sleep(300); return l; };
