/* Both copies in one browser, side by side, on the same library: the same press, key, swipe or words in both, then every node
   and attribute of the page, the focus, what a screen reader was told and the stores, compared.
   node monkey.mjs <seed> <minutes> [--light] [--wide] [--empty] [--only a|b] */
import { start, launch, sleep, clean, lineDiff } from './h.mjs';
import { kit } from './kit.mjs';
import { openWith } from './fx/load.mjs';
import { shell, oldShell, iphone, fullDisk } from './fx/shell.mjs';
import { appendFileSync } from 'node:fs';
const seed = Number(process.argv[2] || 1), minutes = Number(process.argv[3] || 5), has = (f) => process.argv.includes('--' + f);
const val = (f, d) => { const i = process.argv.indexOf('--' + f); return i > 0 ? process.argv[i + 1] : d; };
const LOG = new URL('./logs/monkey-' + seed + (has('light') ? '-light' : '') + (has('wide') ? '-wide' : '') + (val('pair', '') ? '-self' : '') + ['android', 'oldshell', 'iphone', 'full', 'flaky', 'empty'].filter(has).map((x) => '-' + x).join('') + '.log', import.meta.url);
const print = console.log.bind(console);
const log = (...a) => { const s = a.map((x) => (typeof x === 'string' ? x : JSON.stringify(x))).join(' '); print(s); appendFileSync(LOG, s + '\n'); };
let s0 = (seed * 7919 + 13) >>> 0;
const rnd = () => { s0 = (Math.imul(s0, 1664525) + 1013904223) >>> 0; return s0 / 4294967296; };
const pick = (a) => a[Math.floor(rnd() * a.length)];
const view = has('wide') ? { width: 1280, height: 860, deviceScaleFactor: 1 } : { width: 412, height: 915, deviceScaleFactor: 1, isMobile: true, hasTouch: true };
const hear = () => {
  window.__said = []; window.open = () => null;
  const live = (n) => { const e = n.nodeType === 1 ? n : n.parentElement; return e && e.closest('[aria-live],[role=status],[role=alert],[role=log]'); };
  const go = () => new MutationObserver((ms) => { for (const m of ms) { const r = live(m.target); if (r && r.textContent.trim()) window.__said.push((r.getAttribute('aria-live') || r.getAttribute('role')) + ': ' + r.textContent.trim().slice(0, 200)); } }).observe(document, { subtree: true, childList: true, characterData: true });
  go();
};
const browser = await launch(has('wide') ? [] : []);
const [cA, cB] = val('pair', 'wt-base,' + (process.env.LANE || 'wt-now')).split(',');
const before = [hear]; if (has('android')) before.push(shell); if (has('oldshell')) before.push(oldShell); if (has('iphone')) before.push(iphone); if (has('full')) before.push(fullDisk);
const opts = { browser, view, before, sound: has('silent') ? 0 : 40 };
const A = await start(cA, opts), B = await start(cB, opts);
const FILES = [null, null, /src\/data\/bible-studies/, /bundle-a-vot/, /bundle-a-bible/, /bundle-a-matthew/, /src\/data\/answers(-meta)?\.js/, /audio-(manifest|lengths|sync)|bible-audio-manifest/, /src\/data\/bible-(kjv|asv|web|net|bsb|orig|ylt|lsv|hnv|gnv)/, /src\/data\/(strongs|words)-/, /src\/data\/verse-(cites|related)/, /src\/data\/scripture-web-data/, /src\/data\//, /\.js(\?|$)/];
const pair = [A, B], K = pair.map((c) => kit(c, log));
const each = (f) => Promise.all(pair.map(f));
const open = async () => { await each(async (c) => { if (has('empty')) { await c.go(); await c.wait(() => !!document.querySelector('#root button')); } else await openWith(c); }); if (has('light')) await each((c) => c.page.evaluate(() => { document.querySelector('[data-x]'); })); };
await open();
if (has('light')) for (const [i, c] of pair.entries()) { await K[i].tab('Read'); await c.press(/^Quick settings/); await c.press(/light/i); await c.page.keyboard.press('Escape'); await sleep(400); }
const seen = new Map(), told = new Map(), trail = [];
let steps = 0, pages = 0, diverged = 0;
const until = Date.now() + minutes * 60000;
const SEL = '[contenteditable="true"],button,[role=button],[role=menuitem],[role=menuitemradio],[role=menuitemcheckbox],[role=tab],[role=option],[role=radio],[role=switch],[role=checkbox],a[href],summary,input,textarea,select,[data-hl-key],[tabindex="0"]';
const list = (c) => c.page.evaluate((SEL, base) => {
  const out = []; let n = 0;
  for (const x of document.querySelectorAll(SEL)) {
    n++;
    const r = x.getBoundingClientRect(); if (!(r.width > 0 && r.height > 0) || x.closest('[inert]')) continue;
    const cs = getComputedStyle(x); if (cs.visibility === 'hidden' || cs.pointerEvents === 'none' || x.disabled) continue;
    if (x.tagName === 'A' && /^https?:/.test(x.href) && !x.href.startsWith(base)) continue;
    if (x.type === 'file') continue;
    const name = (x.getAttribute('aria-label') || x.textContent || x.getAttribute('placeholder') || '').trim().replace(/\s+/g, ' ').slice(0, 70);
    const text = x.matches('[data-hl-key]') && !x.matches('button,[role=button]');
    const mid = { x: r.x + r.width / 2, y: r.y + Math.min(r.height / 2, 200) };
    const on = mid.y > 0 && mid.y < innerHeight && mid.x > 0 && mid.x < innerWidth;
    const top = on ? document.elementFromPoint(mid.x, mid.y) : null;
    out.push({ n: n - 1, name, tag: x.tagName.toLowerCase(), role: x.getAttribute('role') || '', text, on: on && !!top && (x.contains(top) || top.contains(x)), field: x.isContentEditable || /^(INPUT|TEXTAREA)$/.test(x.tagName) && !/^(checkbox|radio|range|button)$/.test(x.type || '') });
  }
  return out;
}, SEL, c.base);
const point = (c, n, way) => c.page.evaluate((SEL, n, way) => {
  const x = document.querySelectorAll(SEL)[n]; if (!x) return null;
  if (way !== 'as it stands') x.scrollIntoView({ block: 'center' });
  if (way === 'click') { x.click(); return { x: 0, y: 0 }; }
  const r = [...x.getClientRects()].find((q) => q.width > 4 && q.height > 4) || x.getBoundingClientRect();
  return { x: r.x + Math.min(r.width / 2, 160), y: r.y + Math.min(r.height / 2, 200) };
}, SEL, n, way);
const settle = async (c, most = 5000) => { let last = await c.dump(); const end = Date.now() + most; for (;;) { await sleep(180); const d = await c.dump(); if (d === last || Date.now() > end) return d; last = d; } };
const same = (a, b) => a === b;
const tell = (what, key, more) => { const k = what + '|' + key; const n = (told.get(k) || 0) + 1; told.set(k, n); if (n > 2) return; log('\n!! ' + what + ' (step ' + steps + ') after: ' + trail.slice(-7).join('  >  ')); more(); };
const sig = (a, b) => { const A1 = new Set(a.split('\n')), B1 = new Set(b.split('\n')); return [...A1].filter((l) => !B1.has(l)).slice(0, 3).map((l) => l.trim().slice(0, 90)).join('|') + ' <> ' + [...B1].filter((l) => !A1.has(l)).slice(0, 3).map((l) => l.trim().slice(0, 90)).join('|'); };
const WORDS = ['faith', 'John 3:16', 'love one another', 'Steadfast', 'gen 1', 'zzzq', 'seventh day', 'mercy', 'A new line of words.'];
const AREAS = val('areas', '') ? val('areas', '').split(',') : ['Read', 'Read', 'Listen', 'Yours', 'Yours', 'settings', 'search', 'web', 'stay', 'stay'];
const goTo = async (area) => {
  if (area === 'stay') return;
  await each(async (c, i) => { try {
    if (['Read', 'Listen', 'Yours'].includes(area)) await K[i].tab(area);
    else if (area === 'settings') { await K[i].tab('Read'); await c.press(/^Quick settings/); await c.press(/^Settings$/); }
    else if (area === 'search') { await K[i].tab('Read'); await c.press(/^Search$/); }
    else if (area === 'web') { await K[i].tab('Read'); await c.press(/^Scripture Web/); await sleep(2500); }
  } catch (e) { log('  (could not go to ' + area + ' in ' + c.copy + ': ' + String(e.message).slice(0, 160) + ')'); } });
  trail.push('[' + area + ']');
};
const compare = async (deep) => {
  let [a, b] = await each((c) => settle(c)); a = clean(a); b = clean(b);
  for (let i = 0; i < 3 && !same(a, b); i++) { await sleep(700); [a, b] = await each((c) => settle(c, 2500)); a = clean(a); b = clean(b); }
  pages++;
  if (!same(a, b)) tell('THE PAGE DIFFERS', sig(a, b), () => lineDiff(a, b, 10, log));
  const [sa, sb] = await each((c) => c.page.evaluate(() => { const s = [...new Set(window.__said || [])]; window.__said = []; return s.sort().join('\n'); }).catch(() => ''));
  if (clean(sa) !== clean(sb)) tell('A SCREEN READER WAS TOLD SOMETHING ELSE', sig(sa, sb), () => { log('   BASE ' + sa.replace(/\n/g, ' // ').slice(0, 600)); log('   LANE ' + sb.replace(/\n/g, ' // ').slice(0, 600)); });
  if (deep) {
    const [x, y] = await each((c, i) => K[i].stores('AnnotationStore', 'NoteStore', 'NotebookStore', 'BookmarkStore', 'LinkStore', 'JournalStore', 'JournalNotebookStore', 'HistoryStore', 'ReadingPlanStore', 'AudioLibraryStore', 'ProphecyCardsStore', 'HomeOrderStore', 'LibraryOrderStore', 'NoteDefaultStore', 'GardenPosStore', 'RecentNavStore'));
    if (x !== y) tell('THE STORES DIFFER', sig(x, y), () => { const X = x.split('\n'), Y = y.split('\n'); X.forEach((l, i) => { if (l !== Y[i]) { let q = 0; while (l[q] === (Y[i] || '')[q]) q++; log('   BASE ' + l.slice(0, 20) + ' ... ' + l.slice(Math.max(0, q - 80), q + 160)); log('   LANE ' + (Y[i] || '').slice(0, 20) + ' ... ' + (Y[i] || '').slice(Math.max(0, q - 80), q + 160)); } }); });
  }
  if (has('android') || has('oldshell')) { const [na, nb] = await each((c) => c.page.evaluate(() => (window.__native || []).splice(0).join('\n')).catch(() => '')); const cn = (x) => clean(x).replace(/setKeepScreenOn\(\w+\)\n?/g, '').replace(/"startMs":\d+/g, '"startMs":N'); if (cn(na) !== cn(nb)) tell('THE SHELL WAS ASKED SOMETHING ELSE', sig(cn(na), cn(nb)), () => { log('   BASE ' + na.replace(/\n/g, ' // ').slice(0, 700)); log('   LANE ' + nb.replace(/\n/g, ' // ').slice(0, 700)); }); }
  const ea = [...new Set(A.errors.splice(0))], eb = [...new Set(B.errors.splice(0))];
  const cl = (e) => e.map(clean).filter((q) => !/status of 404|ERR_FAILED|ERR_ABORTED/.test(q)).sort().join('\n');
  if (cl(ea) !== cl(eb)) tell('ERRORS DIFFER', cl(ea) + cl(eb), () => { log('   BASE ' + cl(ea).slice(0, 700)); log('   LANE ' + cl(eb).slice(0, 700)); });
  else if (cl(ea)) tell('the same error in both', cl(ea), () => log('   ' + cl(ea).slice(0, 400)));
  return same(a, b);
};
let left = 0;
while (Date.now() < until) {
  if (left-- <= 0) { left = 14 + Math.floor(rnd() * 26);
    if (has('flaky')) { const re = pick(FILES); await each((c) => { c.block.re = re; }); trail.push('{no ' + re + '}'); if (rnd() < 0.5) { await each((c) => c.page.reload({ waitUntil: 'domcontentloaded' }).catch(() => 0)); await sleep(2500); } }
    if (has('full')) { const f = pick([false, true, 'webkit']); await each((c) => c.page.evaluate((f) => { window.__full = f; }, f)); trail.push('{disk full: ' + f + '}'); }
    await goTo(pick(AREAS)); await compare(true); }
  steps++;
  const [la, lb] = await each(list);
  const names = (l) => l.map((x) => x.tag + x.role + ':' + clean(x.name)).join('\n');
  if (names(la) !== names(lb)) {
    diverged++; tell('THE CONTROLS DIFFER', sig(names(la), names(lb)), () => lineDiff(names(la), names(lb), 8, log));
    if (diverged % 3 === 0) { log('  (both opened again on the kept library)'); await open(); } else { await each((c) => c.page.reload({ waitUntil: 'domcontentloaded' }).catch(() => 0)); await sleep(2500); }
    trail.push('[opened again]'); continue;
  }
  const w = rnd();
  await each((c) => c.page.evaluate((n) => { if (window.__reseed) window.__reseed(n); }, 1000 + steps * 77).catch(() => 0));
  try {
    if (w < 0.70 && la.length) {
      const can = la.map((x, i) => ({ ...x, i })).filter((x) => !/erase|delete all|clear all|wipe|^surprise me/i.test(x.name));
      const where = await A.page.title();
      const wt = can.map((x) => (x.on ? 3 : 1) * (x.text ? 0.12 : 1) * (x.name ? 1 : 0.4) / (1 + 4 * (seen.get(where + x.tag + x.name) || 0)));
      let r = rnd() * wt.reduce((p, q) => p + q, 0), j = 0; while (j < can.length - 1 && (r -= wt[j]) > 0) j++;
      const it = can[j]; if (!it) continue;
      seen.set(where + it.tag + it.name, (seen.get(where + it.tag + it.name) || 0) + 1);
      const way = it.on ? 'as it stands' : rnd() < 0.5 ? 'click' : 'into view';
      trail.push((way === 'click' ? 'click ' : 'tap ') + it.tag + (it.role ? '.' + it.role : '') + ' "' + it.name.slice(0, 40) + '"');
      const pts = await each((c) => point(c, it.n, way));
      if (way !== 'click') { if (way === 'into view') { await sleep(200); const p2 = await each((c) => point(c, it.n, 'as it stands')); pts[0] = p2[0]; pts[1] = p2[1]; }
        await each((c, i) => (pts[i] ? (has('wide') ? c.page.mouse.click(pts[i].x, pts[i].y) : c.page.touchscreen.tap(pts[i].x, pts[i].y)) : 0)); }
      if (it.field && rnd() < 0.75) { const t = pick(WORDS); trail.push('type "' + t + '"'); await each((c) => c.page.keyboard.type(t, { delay: 4 })); if (rnd() < 0.5) { trail.push('Enter'); await each((c) => c.page.keyboard.press('Enter')); } }
    } else if (w < 0.76) { trail.push('Escape'); await each((c) => c.page.keyboard.press('Escape')); }
    else if (w < 0.82) { trail.push('Back'); await each((c) => c.page.evaluate(() => { history.back(); })); }
    else if (w < 0.89) { const dy = pick([300, 700, 1500, -400, -2000]); trail.push('wheel ' + dy); await each(async (c) => { await c.page.mouse.move(view.width / 2, view.height / 2); await c.page.mouse.wheel({ deltaY: dy }); }); }
    else if (w < 0.94) { const i = Math.floor(rnd() * 6), n = 8 + Math.floor(rnd() * 60); trail.push('choose words ' + i + '/' + n); await each((c, j) => K[j].select(i, 0, n)); await sleep(900); }
    else { const key = pick(['Tab', 'Tab', 'Enter', 'ArrowDown', 'ArrowRight', 'ArrowUp', 'ArrowLeft', ' ', 'End', 'Home', '/', '?']); const n = key === 'Tab' ? 1 + Math.floor(rnd() * 5) : 1; trail.push(key + ' x' + n); await each(async (c) => { for (let q = 0; q < n; q++) await c.page.keyboard.press(key); }); }
  } catch (e) { log('  (step failed: ' + String(e.message).slice(0, 200) + ')'); }
  await sleep(160);
  for (const c of pair) if (!c.page.url().startsWith(c.base)) { log('  (left the app: ' + c.page.url() + ')'); await c.go(); await sleep(2000); }
  await compare(steps % 6 === 0);
  if (steps % 50 === 0) log('... ' + steps + ' steps, ' + pages + ' pages compared, ' + seen.size + ' different controls pressed, ' + told.size + ' kinds of difference');
}
log('END seed ' + seed + ': ' + steps + ' steps, ' + pages + ' pages compared, ' + seen.size + ' different controls pressed; kinds of difference: ' + told.size);
for (const [k, n] of told) log('  ' + n + 'x ' + k.slice(0, 260));
await A.close(); await B.close(); await browser.close();
process.exit(0);
