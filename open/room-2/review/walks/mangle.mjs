/* a kept library with odd records (a field gone, empty, of another kind, far too big, twice): the pages that read it, in both built copies at once
   node walks/mangle.mjs <from-to seeds> [store re] ; SHOWM=1 prints every mutation */
import { start, launch, sleep, clean, lineDiff } from '../h.mjs';
import { kit } from '../kit.mjs';
import { openWith } from '../fx/load.mjs';
import { P } from './pages.mjs';
import { readFileSync } from 'node:fs';
const [range = '0-60', re = '.'] = process.argv.slice(2); const [from, to] = range.split('-').map(Number);
const full = JSON.parse(readFileSync(new URL('../fx/library.json', import.meta.url), 'utf8'));
{ // the stores my own library has empty: from the backup of a build that had songs and plans, and a few by hand in the shapes the stores write
  const b = readFileSync('/tmp/claude-0/s/624242455109/scratchpad/wt-lane/tools/fixtures/backups/v3-97bda7084-songs.votbak'), i = b.indexOf('{'); let d = 0, q = false, e = false, j = i; for (; j < b.length; j++) { const c = b[j]; if (q) { if (e) e = false; else if (c === 92) e = true; else if (c === 34) q = false; } else if (c === 34) q = true; else if (c === 123) d++; else if (c === 125 && !--d) break; }
  const st = JSON.parse(b.subarray(i, j + 1).toString('utf8')).stores, S = full.idb.votreader.stores;
  for (const k of ['vot-reading-plans', 'vot-reading-streak', 'vot-journal-stats', 'vot-prophecy-cards', 'vot-home-order', 'vot-library-order', 'vot-garden-pos', 'vot-note-default', 'vot-recent-nav', 'vot-audio-library']) S[k].rows = [['v', st[k]]];
  S['vot-reading-stats'].rows[0][1] = { ...S['vot-reading-stats'].rows[0][1], ...st['vot-reading-stats'], progress: { ...S['vot-reading-stats'].rows[0][1].progress, ...st['vot-reading-stats'].progress } };
  S['vot-reading-plans'].rows[0][1].push({ ...st['vot-reading-plans'][0], id: 'run_x', status: 'active', finished: undefined, start: '2026-12-10', created: 1797000000000, updated: 1797000000000, tracks: [{ items: [23, 24, 25, 26, 27, 28, 29, 30].map((n) => ({ k: 'v1:psalms:' + n })) }], ticks: { 'v1:psalms:23': '2026-12-18' } });
  const url = 'https://github.com/VOTReader/votreader-assets/releases/download/audio-letters-v1/', tr = (n, at) => ({ key: 'two:the-seventh-day', title: 'Recording ' + n, sub: 'Volume Two', url: url + 'rec-' + n + '.mp3', readerCode: 'tim', partLabel: null, savedAt: at, playedAt: at });
  Object.assign(S['vot-audio-library'].rows[0][1], { saved: [tr(1, 1797700000000), tr(2, 1797600000000)], recent: [tr(3, 1797780000000), tr(1, 1797770000000)] });
  S['vot-audio-positions'].rows = [['v', { v: 1, positions: { [url + 'rec-3.mp3']: { t: 40, d: 300, at: 1797780000000 } } }]];
}
const PAGES = { 'vot-annotations': ['letter marks', 'highlights', 'library', 'bible ch', 'letter card'], 'vot-notes': ['notes', 'letter marks', 'library', 'letter card', 'journal entry'], 'vot-notebooks': ['notes', 'library', 'letter card'], 'vot-bookmarks': ['bookmarks', 'library', 'letter marks', 'bible ch', 'home'], 'vot-links': ['links', 'library', 'bible ch', 'home'],
  'vot-journal': ['journal', 'journal entry', 'journal editor', 'library', 'bible ch'], 'vot-journal-notebooks': ['journal', 'journal entry', 'notes'], 'vot-journal-index': ['journal', 'journal entry', 'letter marks'], 'vot-journal-stats': ['journal', 'progress'], 'vot-history': ['history', 'home', 'library', 'progress'], 'vot-state': ['home', 'settings', 'bible ch', 'letter marks', 'letter tabs'],
  'vot-reading-stats': ['progress', 'home', 'bible idx', 'vol2'], 'vot-reading-streak': ['progress', 'home', 'plans'], 'vot-reading-plans': ['plans', 'home', 'progress'], 'vot-audio-library': ['listen', 'listen saved', 'listen volumes', 'songs', 'progress'], 'vot-audio-positions': ['listen', 'listen saved', 'home'], 'vot-prophecy-cards': ['matthew ch', 'progress'], 'vot-home-order': ['home', 'order'], 'vot-library-order': ['library', 'home'], 'vot-garden-pos': ['garden door', 'home'], 'vot-note-default': ['letter note', 'letter bar'], 'vot-recent-nav': ['home', 'bible picker', 'search'] };
const names = Object.keys(PAGES).filter((s) => new RegExp(re).test(s)); const page = (n) => P.find((p) => p[0] === n);
const odd = [null, '', 'x', -1, 0, 1e18, true, false, [], {}, '1797786006267', 'x'.repeat(300), [null], { a: 1 }, '<b>a</b> & "b"', 'letter:the-seventh-day:0', 'bible:john:3:16'];
const make = (seed) => { let q = (seed * 7919 + 13) % 2147483647 || 1; for (let i = 0; i < 5; i++) q = (q * 48271) % 2147483647; const rnd = () => (q = (q * 48271) % 2147483647) / 2147483647, pick = (l) => l[Math.floor(rnd() * l.length)];
  const lib = JSON.parse(JSON.stringify(full)), store = names[seed % names.length], rows = lib.idb.votreader.stores[store].rows, did = []; const n = 1 + Math.floor(rnd() * 3);
  for (let m = 0; m < n; m++) { const nodes = []; const go = (o, k, path) => { nodes.push([o, k, path]); const v = o[k]; if (v && typeof v === 'object') for (const x of Object.keys(v)) go(v, x, path + '/' + x); }; go(rows[0], 1, ''); const leafy = rnd() < 0.04 ? nodes : nodes.slice(1); if (!leafy.length) continue; const [o, k, path] = pick(leafy);
    const op = rnd(); if (op < 0.25 && path) { if (Array.isArray(o)) o.splice(+k, 1); else delete o[k]; did.push('gone ' + path); } else if (op < 0.33 && Array.isArray(o)) { o.push(JSON.parse(JSON.stringify(o[k]))); did.push('twice ' + path); } else if (op < 0.4 && typeof o[k] === 'number') { o[k] = String(o[k]); did.push('as text ' + path); } else { const v = pick(odd); o[k] = v; did.push(path + ' = ' + JSON.stringify(v).slice(0, 40)); } }
  return { lib, store, did }; };
const view = { width: 412, height: 915, deviceScaleFactor: 1, isMobile: true, hasTouch: true };
const browser = await launch([]); const pair = await Promise.all((process.env.PAIR || 'wt-base,' + (process.env.LANE || 'wt-now')).split(',').map((c) => start(c, { browser, view, before: [() => { window.open = () => null; }], sound: 40 }))), K = pair.map((c) => kit(c, () => {})), each = (f) => Promise.all(pair.map(f));
const settle = async (c, most = 4000) => { let last = await c.dump(); const end = Date.now() + most; for (;;) { await sleep(200); const d = await c.dump(); if (d === last || Date.now() > end) return d; last = d; } };
const kept = (c) => c.page.evaluate(async () => { const db = await new Promise((ok, no) => { const r = indexedDB.open('votreader'); r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); }); const out = {}; for (const s of [...db.objectStoreNames].sort()) { if (/meta/.test(s)) continue; const t = db.transaction(s, 'readonly').objectStore(s); const [k, v] = await Promise.all(['getAllKeys', 'getAll'].map((m) => new Promise((ok) => { const r = t[m](); r.onsuccess = () => ok(r.result); r.onerror = () => ok(['cannot read']); }))); out[s] = JSON.stringify([k, v]); } db.close(); return out; });
const calm = (s) => clean(s).replace(/--sel-sheet-h:[^;"]*;?/g, '').replace(/width: [\d.]+%/g, 'width: N%').replace(/calc\(\d+px \+ 12px\)/g, 'calc(Npx + 12px)').replace(/"(at|ts|t|updated|created|when)":1[78]\d{11}/g, '"$1":T').replace(/\b1797786[012]\d{5}\b/g, 'T').replace(/"y":\d+(\.\d+)?/g, '"y":Y').replace(/"(pct|frac|off|ms|totalActiveMs)":[\d.]+/g, '"$1":N');
let bad = 0, opened = 0, broke = 0; const t0 = Date.now();
for (let seed = from; seed < to; seed++) {
  const { lib, store, did } = make(seed); if (process.env.SHOWM) console.log(seed, store, did.join(' ; '));
  for (const pn of PAGES[store]) {
    const p = page(pn); if (!p) { console.log('no page', pn); continue; } let r = null, words = '';
    for (let go = 0; go < 3; go++) {
      try {
        const got = await each(async (c, i) => { c.errors.length = 0; let act = ''; await openWith(c, 'library', (l) => { l.idb = JSON.parse(JSON.stringify(lib.idb)); const st = l.idb.votreader.stores['vot-state'].rows[0][1]; if (st && typeof st === 'object' && Array.isArray(st.tabs)) { const t0 = st.tabs[0] && typeof st.tabs[0] === 'object' ? st.tabs[0] : {}; const t = { ...t0, bookId: null, chapterNum: null, letterId: null, ...p[1], title: pn, subtitle: '' }; if (t.journalEntryId === '@0') t.journalEntryId = 'j_1797786027726_ffjc'; st.tabs[0] = t; if (store !== 'vot-state') { st.tabs = [t]; st.activeTabIdx = 0; } } }).catch((e) => { act = 'does not open: ' + String(e.message).slice(0, 80); }); await sleep(300); if (p[2] && !act) await p[2](c, K[i]).catch((e) => { act = 'act: ' + String(e.message).slice(0, 60); }); const page = await settle(c); return { page: calm(page), act, errors: [...new Set(c.errors)].map(clean).filter((x) => !/status of 404|ERR_FAILED|ERR_ABORTED/.test(x)).sort().join(' ; ').slice(0, 600), stores: await kept(c), words: await c.page.evaluate(() => document.body.innerText.replace(/\s+/g, ' ').slice(0, 160)) }; });
        const [a, b] = got, o = []; words = a.words; if (a.page !== b.page) { const d = []; lineDiff(a.page, b.page, 6, (l) => d.push(l.trim().slice(0, 260))); o.push('page: ' + d.join('\n             ')); } if (a.act !== b.act) o.push('act: ' + a.act + ' / ' + b.act); if (a.errors !== b.errors) o.push('errors: ' + a.errors.slice(0, 300) + ' / ' + b.errors.slice(0, 300)); for (const s of new Set([...Object.keys(a.stores), ...Object.keys(b.stores)])) { const x = calm(a.stores[s] || '-'), y = calm(b.stores[s] || '-'); if (x !== y) { let i = 0; while (x[i] === y[i]) i++; o.push('kept ' + s + ' at ' + i + ': ' + x.slice(Math.max(0, i - 60), i + 90) + ' / ' + y.slice(Math.max(0, i - 60), i + 90)); } } r = o;
      } catch (e) { r = ['thrown: ' + String(e.message).slice(0, 200)]; }
      if (!r.length) break;
    }
    opened++; if (/Something went wrong|couldn.t open/.test(words)) broke++; if (r.length) { bad++; console.log('!! seed ' + seed + ' ' + store + ' [' + did.join(' ; ') + '] on ' + pn + ' (three times)\n      ' + r.slice(0, 5).join('\n      ')); }
  }
}
console.log('### odd records ' + range + ' ' + re + ': ' + (bad ? 'DIFFERENT at ' + bad : 'SAME') + ', ' + opened + ' pages opened in each copy, ' + broke + ' of them do not open on BASE either, ' + Math.round((Date.now() - t0) / 1000) + ' s');
await each((c) => c.close().catch(() => {})); await browser.close(); process.exit(0);
