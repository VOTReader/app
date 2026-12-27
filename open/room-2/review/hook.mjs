/* node --import .../hook.mjs tools/e2e-x.mjs : the project's own walks, with everything the page shows written down.
   Every element that ever stood on a page that had come to rest (its parent, its tag, its attributes, its own words), everything a live
   region said, every place the focus was, every title and address, goes into a set: seen/<tool>-<copy>.json. Nothing goes outside. */
import { writeFileSync, appendFileSync, mkdirSync } from 'node:fs';
const OUT = '/tmp/claude-0/s/624242455109/scratchpad/review/';
const copy = process.cwd().split('/').pop(), tool = process.env.REC || (process.argv[1] || 'x').split('/').pop().replace(/^e2e-|\.mjs$/g, '');
const { default: puppeteer } = await import('/home/user/app/node_modules/puppeteer/lib/puppeteer/puppeteer.js');
const seen = new Map(); const ran = { b: new Set(), c: new Set(), d: new Set() };
const save = () => { try { mkdirSync(OUT + 'seen', { recursive: true }); writeFileSync(OUT + 'seen/' + tool + '-' + copy + '.json', JSON.stringify([...seen])); } catch (_e) { /* */ } };
let coverSaved = false;
const saveCover = () => { if (coverSaved || copy !== 'wt-lane') return; coverSaved = true; try { appendFileSync(OUT + 'cover/ran.jsonl', JSON.stringify({ walk: 'e2e ' + tool, at: new Date().toISOString(), b: [...ran.b], c: [...ran.c], d: [...ran.d] }) + '\n'); } catch (_e) { /* */ } };
process.on('exit', () => { save(); saveCover(); });
for (const s of ['SIGTERM', 'SIGINT']) process.on(s, () => { save(); saveCover(); process.exit(143); });
const recorder = () => {
  if (window !== window.top || window.__recOn) return; window.__recOn = true;
  const told = new Set(); let out = [];
  const add = (l) => { if (told.has(l)) return; told.add(l); out.push(l); };
  const num = (v) => v.replace(/-?\d+(\.\d+)?(e-?\d+)?/g, 'N');
  const short = (el) => { const c = typeof el.className === 'string' ? el.className.trim().split(/\s+/).slice(0, 2).join('.') : ''; return el.tagName.toLowerCase() + (c ? '.' + c : ''); };
  const SKIP = { SCRIPT: 1, STYLE: 1, NOSCRIPT: 1, LINK: 1, META: 1 };
  const line = (el) => {
    const at = []; for (const a of el.attributes) at.push(a.name + '="' + (a.name === 'style' || a.name === 'transform' ? num(a.value) : a.value) + '"'); at.sort();
    let t = ''; for (const c of el.childNodes) if (c.nodeType === 3) t += c.data;
    if ('value' in el && typeof el.value === 'string' && el.value && el.tagName !== 'BUTTON' && el.tagName !== 'LI') at.push('.value=' + JSON.stringify(el.value.slice(0, 80)));
    return (el.parentElement ? short(el.parentElement) : '') + ' > ' + el.tagName.toLowerCase() + ' ' + at.join(' ') + (t.trim() ? ' ' + JSON.stringify(t.replace(/\s+/g, ' ').trim()) : '');
  };
  const dump = () => {
    const root = document.body; if (!root) return;
    const w = document.createTreeWalker(root, NodeFilter.SHOW_ELEMENT, { acceptNode: (n) => (SKIP[n.tagName] ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT) });
    let n = root; while (n) { add(line(n)); n = w.nextNode(); }
    add('HTML ' + [...document.documentElement.attributes].map((a) => a.name + '="' + (a.name === 'style' ? num(a.value) : a.value) + '"').sort().join(' '));
    add('TITLE ' + document.title); add('ADDRESS ' + location.pathname + location.search + location.hash);
    send();
  };
  const send = () => { if (!out.length || typeof window.__rec !== 'function') return; const o = out; out = []; try { window.__rec(JSON.stringify(o)); } catch (_e) { /* */ } };
  let rest = 0, first = 0;
  const later = () => { const now = performance.now(); if (!first) first = now; clearTimeout(rest); rest = setTimeout(() => { first = 0; dump(); }, now - first > 1500 ? 0 : 140); };
  const live = (node) => { const el = node.nodeType === 1 ? node : node.parentElement; const l = el && el.closest && el.closest('[aria-live],[role=status],[role=alert],[role=log]'); if (l) { const t = l.textContent.replace(/\s+/g, ' ').trim(); if (t) add('SAID ' + (l.getAttribute('role') || '') + '/' + (l.getAttribute('aria-live') || '') + ' ' + JSON.stringify(t.slice(0, 200))); } };
  const begin = () => {
    new MutationObserver((ms) => { for (const m of ms) { live(m.target); for (const a of m.addedNodes) live(a); } later(); }).observe(document, { subtree: true, childList: true, characterData: true, attributes: true });
    addEventListener('focusin', (e) => { const a = e.target; if (a && a.tagName) { add('FOCUS ' + short(a) + ' ' + JSON.stringify((a.getAttribute('aria-label') || a.textContent || '').replace(/\s+/g, ' ').trim().slice(0, 60))); later(); } }, true);
    addEventListener('focusout', () => setTimeout(() => { if (!document.activeElement || document.activeElement === document.body) { add('FOCUS nowhere'); later(); } }, 60), true);
    addEventListener('pagehide', dump); later();
  };
  if (document.documentElement) begin(); else document.addEventListener('readystatechange', begin, { once: true });
};
const hooked = new WeakSet();
async function hook(page) {
  if (!page || hooked.has(page)) return page; hooked.add(page);
  try {
    await page.exposeFunction('__rec', (s) => { try { for (const l of JSON.parse(s)) seen.set(l, (seen.get(l) || 0) + 1); } catch (_e) { /* */ } });
    await page.evaluateOnNewDocument(recorder);
    const c = await page.createCDPSession(); await c.send('Profiler.enable'); await c.send('Profiler.startPreciseCoverage', { callCount: false, detailed: false });
    let busy = false; const take = async () => { if (busy) return; busy = true; try { const { result } = await c.send('Profiler.takePreciseCoverage'); for (const s of result) { const m = /dist\/bundle-([bcd])\.js/.exec(s.url); if (m) for (const f of s.functions) if (f.ranges[0].count > 0) ran[m[1]].add(f.ranges[0].startOffset + '-' + f.ranges[0].endOffset); } } catch (_e) { clearInterval(t); } busy = false; };
    const t = setInterval(take, 2500); t.unref(); page.on('close', () => clearInterval(t));
  } catch (e) { console.log('  (hook: ' + String(e.message).slice(0, 120) + ')'); }
  return page;
}
const wrapContext = (c) => { if (!c || c.__hooked) return c; c.__hooked = true; const np = c.newPage.bind(c); c.newPage = async (...a) => hook(await np(...a)); const ps = c.pages.bind(c); c.pages = async (...a) => { const l = await ps(...a); for (const p of l) await hook(p); return l; }; return c; };
const launch = puppeteer.launch.bind(puppeteer);
puppeteer.launch = async (o = {}) => {
  const b = await launch({ ...o, args: [...(o.args || []), '--host-resolver-rules=MAP * ~NOTFOUND , EXCLUDE 127.0.0.1 , EXCLUDE localhost'] });
  const np = b.newPage.bind(b); b.newPage = async (...a) => hook(await np(...a));
  const ps = b.pages.bind(b); b.pages = async (...a) => { const l = await ps(...a); for (const p of l) await hook(p); return l; };
  const cc = b.createBrowserContext.bind(b); b.createBrowserContext = async (...a) => wrapContext(await cc(...a));
  const dc = b.defaultBrowserContext.bind(b); b.defaultBrowserContext = () => wrapContext(dc());
  b.on('disconnected', save);
  return b;
};
