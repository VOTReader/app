/* the lane's app built so that each question its build answers for good ("is there a X? yes") is asked at run time too; every page and a few
   acts in several kinds of browser: says where the real answer is another than the one built in, and which questions were never come to */
import { readFileSync } from 'node:fs';
import { start, sleep, boot } from '../h.mjs';
import { kit } from '../kit.mjs';
import { openWith } from '../fx/load.mjs';
import { shell, oldShell, iphone } from '../fx/shell.mjs';
const C = 'review/wt-asked', wide = { width: 1280, height: 860, deviceScaleFactor: 1 };
const L = readFileSync(new URL('./looks.mjs', import.meta.url), 'utf8'), src = L.slice(L.indexOf('const P = ['), L.indexOf('\nconst digest'));
const T = (screen, more = {}) => ({ screen, ...more }); const P = new Function('T', 'sleep', src + '; return P;')(T, sleep);
const bad = new Map(), seen = new Set();
const ask = () => { window.__ask = (n, kind, eq, said, at, f) => { let t; try { t = f(); } catch (e) { t = 'THROWS ' + e.message; } const q = n + ' ' + kind + ' ' + at; const S = window.__askSeen = window.__askSeen || new Set(); if (!S.has(q)) { S.add(q); if (window.__askSaw) window.__askSaw(q); }
  if ((t === kind) === eq !== said) { const m = q + ' is ' + t + ', built in ' + said; const B = window.__askBad0 = window.__askBad0 || new Set(); if (!B.has(m)) { B.add(m); (window.__askEarly = window.__askEarly || []).push(m); if (window.__askBad) window.__askBad(m + ' [' + document.readyState + ']'); } } return said; }; };
const KINDS = { plain: {}, wide: { view: wide }, android: { before: [shell] }, oldshell: { before: [oldShell] }, iphone: { before: [iphone] }, first: {}, nosync: { block: /src\/data\/(audio|bible-sync|words|verse)/ }, nocorpus: { block: /bundle-a-(vot|bible|matthew)|bible-studies|answers/ }, nodb: { before: [() => { Object.defineProperty(window, 'indexedDB', { get() { return undefined; } }); }] } };
for (const kind of (process.argv[2] || Object.keys(KINDS).join(',')).split(',')) {
  const o = KINDS[kind], ctx = await start(C, { ...o, before: [ask, ...(o.before || [])], sound: 60 }), k = kit(ctx, () => {});
  await ctx.page.exposeFunction('__askSaw', (q) => { seen.add(q); }); await ctx.page.exposeFunction('__askBad', (m) => { if (!bad.has(m)) bad.set(m, kind); });
  let n = 0, err = 0; const list = kind === 'first' || kind === 'nodb' ? [['start']] : process.argv[3] ? P.slice(...process.argv[3].split('-').map(Number)) : P;
  for (const [name, tab, act] of list) {
    try {
      if (!tab) { if (kind === 'nodb') { await ctx.go(); await sleep(4000); for (const t of ['Read', 'Listen', 'Yours']) await k.tab(t).catch(() => {}); } else { await boot(ctx); for (const t of ['Read', 'Listen', 'Yours']) { await k.tab(t); await sleep(500); } } n++; continue; }
      await openWith(ctx, 'library', (lib) => { const st = lib.idb.votreader.stores['vot-state'].rows[0][1]; const t = { ...st.tabs[0], bookId: null, chapterNum: null, letterId: null, ...tab, scrollPositions: {}, title: name, subtitle: '' }; if (t.journalEntryId === '@0') { const J = lib.idb.votreader.stores['vot-journal'].rows.map((r) => r[1]).find((v) => v && (v.list || Array.isArray(v))); t.journalEntryId = ((J && (J.list || J)) || [{}])[0].id; } st.tabs = [t]; st.activeTabIdx = 0; });
      await sleep(500); if (act) await act(ctx, k); await sleep(700); n++;
    } catch (e) { err++; if (process.env.TRACE) console.log(kind, name, String(e.message).slice(0, 160)); }
    for (const m of await ctx.page.evaluate(() => window.__askEarly || []).catch(() => [])) if (!bad.has(m)) bad.set(m, kind + ' ' + name);
  }
  console.log(kind + ': ' + n + ' pages, ' + err + ' acts not done, questions come to so far ' + seen.size + ', other answers ' + bad.size, [...new Set(ctx.errors)].filter((e) => !/status of 404|ERR_FAILED/.test(e)).slice(0, 5));
  await ctx.close();
}
for (const [m, w] of bad) console.log('OTHER ANSWER ' + m + ' (' + w + ')');
const all = new Set(); for (const b of ['b', 'd']) for (const m of readFileSync('/tmp/claude-0/s/624242455109/scratchpad/' + C + '/app/src/main/assets/dist/bundle-' + b + '.js', 'utf8').matchAll(/__ask\("([^"]+)","([^"]+)",[^,]+,[^,]+,"([^"]+)"/g)) all.add(m[1] + ' ' + m[2] + ' ' + m[3]);
const never = [...all].filter((q) => !seen.has(q)); console.log('questions in the bundles ' + all.size + ', never come to ' + never.length); console.log(never.join('\n'));
process.exit(0);
