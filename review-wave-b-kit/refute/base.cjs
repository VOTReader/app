// shared steps for the refuter's own runs (uses the engineer's kit read-only)
const KIT = '/tmp/claude-0/s/011848073382/scratchpad/kit/';
const FILES = '/tmp/claude-0/s/011848073382/scratchpad/files/';
const HERE = '/tmp/claude-0/s/011848073382/scratchpad/refute/';
const k = require(KIT + 'kit.cjs'), L = require(KIT + 'lib.cjs'), A = require(KIT + 'acts.cjs'), { pick, result } = require(KIT + 'b2.cjs');
const fs = require('fs'), path = require('path');
const DORA = FILES + 'old-dora.votbak';
const ANNA = FILES + 'old-anna.votbak';
const BEN = FILES + 'new-ben.votbak';
const missing = (lib) => { let m = 0; for (const e of ((lib['vot-journal'] || {}).list || [])) for (const b of e.blocks) if ((b.type === 'image' || b.type === 'audio') && !lib.__media[b.mediaId]) m++; return m; };
const br = (l) => { const b = JSON.parse(L.brief(l)); return `journal ${b.journal.length} (ben ${b.journal.filter((x) => /ben/.test(x)).length}, dora ${b.journal.filter((x) => /dora/.test(x)).length}, others ${b.journal.filter((x) => !/ben|dora/.test(x)).length}) notes ${b.notes.length} hl ${b.hl} bkm ${b.bkm.length} media ${b.media} without photo ${missing(l)}`; };
const sheet = async (p) => (await k.text(p, '#merge-result-sheet') || await k.text(p, '.merge-result') || '(no sheet)').replace(/\n+/g, ' / ').slice(0, 420);
const say = async (p) => p.evaluate(() => [...document.querySelectorAll('.vot-toast, .sh-banner, [role=alert], [role=status]')].map((e) => e.innerText.trim()).filter(Boolean).join(' || ').slice(0, 400));
/** each write or deletion takes ms more */
const slow = (p, ms, only) => p.evaluate(({ ms, only }) => {
  const w = (o, f) => { const was = o[f]; if (typeof was === 'function') o[f] = async function (...a) { await new Promise((r) => setTimeout(r, ms)); return was.apply(this, a); }; };
  const J = window.JournalMediaStore, I = window.IDBAdapter;
  if (!only || only === 'media') { w(J, 'delete'); if (!only) { w(J, 'stageImportRecord'); w(J, 'commitImportReplace'); w(J, 'commitImportMerge'); } }
  if (!only || only === 'idb') { w(I, 'put'); w(I, 'delete'); }
}, { ms, only });
async function choose(p, m) {
  if (m === 'add') await k.press(p, /^Add what is missing/, { after: 0, quiet: true });
  else { await k.press(p, /^Replace/, { quiet: true }); await k.sleep(400); await k.press(p, /^Replace what is here/, { after: 0, quiet: true }); }
}
/** a copy of a ready profile */
const profile = (name, V) => { const dir = fs.mkdtempSync(HERE + 'prof-' + name + '-'); fs.cpSync(FILES + 'prof-ben' + (V && V !== 'new' ? '-' + V : ''), dir, { recursive: true }); return dir; };
const records = (p) => p.evaluate(() => new Promise((ok) => { const r = indexedDB.open('vot-merge-undo'); r.onerror = () => ok('no db'); r.onsuccess = () => { const db = r.result; if (!db.objectStoreNames.contains('v')) { db.close(); ok([]); return; } const out = []; const q = db.transaction('v').objectStore('v').openCursor(); q.onsuccess = () => { const c = q.result; if (!c) { db.close(); ok(out); return; } const key = String(c.key); if (!key.includes('#')) out.push(['head', key.slice(-8), c.value && c.value.status, c.value && c.value.kind]); else if (/#st$/.test(key)) out.push(['st', key.slice(-11), c.value && c.value.status, 'tries ' + (c.value && c.value.tries)]); c.continue(); }; }; }));
const ls = (p) => p.evaluate(() => ({ note: (localStorage.getItem('vot-merge-result') || '').slice(0, 160), marker: localStorage.getItem('vot-restore-inflight'), draft: (localStorage.getItem('vot-journal-draft') || '').slice(0, 120) }));
const has = (l, w) => JSON.stringify(l['vot-journal'] || {}).split(w).length - 1;
/** write a new journal entry on this page; back to the list */
async function writeEntry(p, words, base) {
  if (base) { await p.goto(base); await k.up(p); }
  await k.press(p, 'Yours', { optional: true, ms: 2500, quiet: true }); await k.press(p, /^Journal/, { quiet: true }); await k.press(p, /^(New entry|Write your first entry)/, { quiet: true }); await k.sleep(500);
  await A.area(p, 0).focus(); await p.keyboard.type(words); await k.sleep(500);
  await k.press(p, 'Done', { exact: true }); await k.sleep(1500);
}
async function undoNow(p, o = {}) { const nav = p.waitForNavigation({ timeout: 30000 }).then(() => true).catch(() => false); await k.press(p, 'Undo', { exact: true, after: 0 }); const r = await nav; if (!r && !o.quiet) k.log('   (no reload)'); await k.up(p); await k.sleep(o.wait || 1800); return r; }
module.exports = { k, L, A, pick, result, fs, path, DORA, ANNA, BEN, missing, br, sheet, say, slow, choose, profile, records, ls, has, writeEntry, undoNow, FILES, HERE };
/** the process that draws this page (a browser with this profile folder): the one that works when the page is made to work */
const { execSync } = require('child_process');
async function rendererOf(p, dir) {
  const pids = () => execSync(`pgrep -f -- '${dir}' || true`).toString().trim().split('\n').filter(Boolean).filter((x) => { try { return /--type=renderer/.test(fs.readFileSync('/proc/' + x + '/cmdline', 'utf8')); } catch (_e) { return false; } });
  const cpu = (x) => { try { const f = fs.readFileSync('/proc/' + x + '/stat', 'utf8').split(') ')[1].split(' '); return +f[11] + +f[12]; } catch (_e) { return 0; } };
  let all = pids();
  if (!all.length) all = execSync(`pgrep -f -- '--type=renderer' || true`).toString().trim().split('\n').filter(Boolean);
  const was = Object.fromEntries(all.map((x) => [x, cpu(x)]));
  await p.evaluate(() => { const t = Date.now(); while (Date.now() - t < 700) { /* work */ } });
  return all.map((x) => [x, cpu(x) - was[x]]).sort((a, b) => b[1] - a[1])[0];
}
const stop = (pid) => process.kill(+pid, 'SIGSTOP'), cont = (pid) => process.kill(+pid, 'SIGCONT');
Object.assign(module.exports, { rendererOf, stop, cont });

// TREE=<assets folder>: the pages of 8106 come from that folder instead (same origin, so the ready profiles fit)
if (process.env.TREE) { const was = k.open; const T = process.env.TREE; k.open = async (o) => { const s = await was(o); await s.ctx.route(/^http:\/\/127\.0\.0\.1:8106\//, (r) => { const u = decodeURIComponent(new URL(r.request().url()).pathname); const f = path.join(T, u === '/' ? 'index.html' : u); if (!f.startsWith(T) || !fs.existsSync(f) || !fs.statSync(f).isFile()) return r.fulfill({ status: 404, body: 'no' }); return r.fulfill({ path: f, headers: { 'Cache-Control': 'no-store', 'Content-Type': ({ '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json', '.woff2': 'font/woff2', '.png': 'image/png', '.svg': 'image/svg+xml', '.webp': 'image/webp', '.jpg': 'image/jpeg' })[path.extname(f)] || 'application/octet-stream' } }); }); return s; }; }
