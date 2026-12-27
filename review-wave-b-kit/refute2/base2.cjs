// my own base over the engineer's kit (read only); everything it writes goes into refute2
const KIT = '/tmp/claude-0/s/011848073382/scratchpad/kit/';
const FILES = '/tmp/claude-0/s/011848073382/scratchpad/files/';
const HERE = '/tmp/claude-0/s/011848073382/scratchpad/refute2/';
const k = require(KIT + 'kit.cjs'), L = require(KIT + 'lib.cjs'), A = require(KIT + 'acts.cjs'), { pick, result } = require(KIT + 'b2.cjs');
// nothing leaves this machine: every address but 127.0.0.1 is refused
{ const was = k.open; k.open = async (o) => { const s = await was(o); await s.ctx.route(/^https?:\/\/(?!127\.0\.0\.1)/, (r) => r.abort()); return s; }; }
const fs = require('fs'), path = require('path'); const { execSync } = require('child_process');
const DORA = FILES + 'old-dora.votbak', ANNA = FILES + 'old-anna.votbak', BEN = FILES + 'new-ben.votbak';
fs.mkdirSync(HERE + 'shots', { recursive: true });
const shot = (page, name) => page.screenshot({ path: HERE + 'shots/' + name + '.png' }).catch(() => {});
const profile = (name, V) => { const dir = fs.mkdtempSync(HERE + 'prof-' + name + '-'); fs.cpSync(FILES + 'prof-ben' + (V && V !== 'new' ? '-' + V : ''), dir, { recursive: true }); return dir; };
const emptyDir = (name) => fs.mkdtempSync(HERE + 'prof-' + name + '-');
const PARTS = ['vot-annotations', 'vot-notes', 'vot-bookmarks', 'vot-links', 'vot-notebooks', 'vot-journal', 'vot-journal-notebooks', 'vot-reading-plans'];
const canon = (v) => Array.isArray(v) ? '[' + v.map(canon).join(',') + ']' : v && typeof v === 'object' ? '{' + Object.keys(v).sort().map((x) => JSON.stringify(x) + ':' + canon(v[x])).join(',') + '}' : JSON.stringify(v);
function flat(lib) {
  const m = new Map();
  for (const n of PARTS) { const v = lib[n]; if (!v) continue;
    if (n === 'vot-annotations') { for (const [key, list] of Object.entries(v)) for (const a of list) m.set(n + ' ' + key + ' ' + a.id, a); }
    else if (n === 'vot-notes') { for (const [g, r] of Object.entries(v)) m.set(n + ' ' + g, r); }
    else for (const r of Array.isArray(v) ? v : v.list || []) m.set(n + ' ' + r.id, r); }
  for (const [id, h] of Object.entries(lib.__media || {})) m.set('photo ' + id, String(h).replace(/:unlinked$/, ''));
  return m;
}
/** what differs record by record between two flat libraries */
function cmp(want, got) {
  const lost = [...want.keys()].filter((n) => !got.has(n)), extra = [...got.keys()].filter((n) => !want.has(n)), changed = [...want].filter(([n, r]) => got.has(n) && canon(got.get(n)) !== canon(r)).map((x) => x[0]);
  return { ok: !(lost.length || extra.length || changed.length), lost, extra, changed, s: (lost.length || extra.length || changed.length ? 'DIFFERS' : 'SAME') + ` | records ${got.size} | lost ${JSON.stringify(lost.slice(0, 8))} | too many ${JSON.stringify(extra.slice(0, 8))} | changed ${JSON.stringify(changed.slice(0, 8))}` };
}
const missing = (lib) => { const out = []; for (const e of ((lib['vot-journal'] || {}).list || [])) for (const b of e.blocks) if ((b.type === 'image' || b.type === 'audio') && !lib.__media[b.mediaId]) out.push(e.id + ':' + b.mediaId); return out; };
const br = (l) => { const b = JSON.parse(L.brief(l)); return `journal ${b.journal.length} notes ${b.notes.length} hl ${b.hl} bkm ${b.bkm.length} media ${b.media} without photo ${missing(l).length}`; };
const sheet = async (p) => (await k.text(p, '#merge-result-sheet') || await k.text(p, '.merge-result') || '(no sheet)').replace(/\n+/g, ' / ').slice(0, 420);
const say = async (p) => p.evaluate(() => [...document.querySelectorAll('.vot-toast, .sh-banner, [role=alert], [role=status]')].map((e) => e.innerText.trim().replace(/\n+/g, ' ')).filter(Boolean).join(' || ').slice(0, 400));
const slow = (p, ms, only) => p.evaluate(({ ms, only }) => {
  const w = (o, f) => { const was = o[f]; if (typeof was === 'function') o[f] = async function (...a) { await new Promise((r) => setTimeout(r, ms)); return was.apply(this, a); }; };
  const J = window.JournalMediaStore, I = window.IDBAdapter;
  if (!only || only === 'media') { w(J, 'delete'); if (!only) { w(J, 'stageImportRecord'); w(J, 'commitImportReplace'); w(J, 'commitImportMerge'); } }
  if (!only || only === 'idb') { w(I, 'put'); w(I, 'delete'); }
}, { ms, only });
async function choose(p, m) {
  if (m === 'add') await k.press(p, /^Add what is missing/, { after: 0, quiet: true });
  else if (m === 'restore') await k.press(p, /^Restore$/, { after: 0, quiet: true });
  else { await k.press(p, /^Replace/, { quiet: true }); await k.sleep(400); await k.press(p, /^Replace what is here/, { after: 0, quiet: true }); }
}
const records = (p) => p.evaluate(() => new Promise((ok) => { const r = indexedDB.open('vot-merge-undo'); r.onerror = () => ok('no db'); r.onsuccess = () => { const db = r.result; if (!db.objectStoreNames.contains('v')) { db.close(); ok([]); return; } const out = []; const q = db.transaction('v').objectStore('v').openCursor(); q.onsuccess = () => { const c = q.result; if (!c) { db.close(); ok(out); return; } const key = String(c.key); if (!key.includes('#')) out.push(['head', key.slice(-8), c.value && c.value.status, c.value && c.value.kind]); else if (/#st$/.test(key)) out.push(['st', key.slice(-11), c.value && c.value.status, 'tries ' + (c.value && c.value.tries)]); c.continue(); }; }; }));
const ls = (p) => p.evaluate(() => ({ note: (localStorage.getItem('vot-merge-result') || '').slice(0, 160), marker: localStorage.getItem('vot-restore-inflight'), undone: localStorage.getItem('vot-merge-undone'), skip: localStorage.getItem('vot-health-skip'), draft: (localStorage.getItem('vot-journal-draft') || '').slice(0, 300) }));
const has = (l, w) => JSON.stringify(l['vot-journal'] || {}).split(w).length - 1;
const entry = (l, id) => ((l['vot-journal'] || {}).list || []).find((e) => e.id === id || e.title === id);
const txt = (e) => e ? JSON.stringify([e.title, ...e.blocks.map((b) => b.text != null ? b.text : '<' + b.type + '>')]) : '(none)';
async function toJournal(p) { for (let i = 0; i < 4; i++) { const n = await k.names(p); if (n.some((x) => /^Entry options/.test(x) || /^(New entry|Write your first entry)/.test(x)) && !n.includes('Back to Journal')) return; if (n.includes('Yours')) break; await k.press(p, /^Back/, { optional: true, ms: 1200, quiet: true }); await k.sleep(400); } await k.press(p, 'Yours', { optional: true, ms: 2500, quiet: true }); await k.press(p, /^Journal/, { optional: true, ms: 2500, quiet: true }); await k.sleep(300); }
/** open an entry in its editor by its title */
async function edit(p, title) { await toJournal(p); const row = p.getByRole('button', { name: 'Entry options: ' + title, exact: true }).first(); await row.scrollIntoViewIfNeeded({ timeout: 5000 }); await row.click(); await k.press(p, 'Edit', { exact: true, quiet: true }); await k.sleep(600); }
async function newEntry(p, words, done = true) {
  await toJournal(p); await k.press(p, /^(New entry|Write your first entry)/, { quiet: true }); await k.sleep(500);
  await A.area(p, 0).focus(); await p.keyboard.type(words); await k.sleep(400);
  if (done) { await k.press(p, 'Done', { exact: true, quiet: true }); await k.sleep(1500); }
}
async function delEntry(p, title) {
  await toJournal(p); const row = p.getByRole('button', { name: 'Entry options: ' + title, exact: true }).first(); await row.scrollIntoViewIfNeeded({ timeout: 5000 }); await row.click();
  await k.press(p, 'Delete entry', { quiet: true }); await k.press(p, 'Continue', { quiet: true }); await k.press(p, 'Continue', { quiet: true }); await k.press(p, 'Delete entry', { quiet: true, after: 0 });
}
async function undoNow(p, o = {}) { const nav = p.waitForNavigation({ timeout: 30000 }).then(() => true).catch(() => false); await k.press(p, 'Undo', { exact: true, after: 0 }); const r = await nav; if (!r && !o.quiet) k.log('   (no reload)'); await k.up(p); await k.sleep(o.wait || 1800); return r; }
async function rendererOf(p, dir) {
  const pids = () => execSync(`pgrep -f -- '${dir}' || true`).toString().trim().split('\n').filter(Boolean).filter((x) => { try { return /--type=renderer/.test(fs.readFileSync('/proc/' + x + '/cmdline', 'utf8')); } catch (_e) { return false; } });
  const cpu = (x) => { try { const f = fs.readFileSync('/proc/' + x + '/stat', 'utf8').split(') ')[1].split(' '); return +f[11] + +f[12]; } catch (_e) { return 0; } };
  let all = pids(); if (!all.length) all = execSync(`pgrep -f -- '--type=renderer' || true`).toString().trim().split('\n').filter(Boolean);
  const was = Object.fromEntries(all.map((x) => [x, cpu(x)]));
  await p.evaluate(() => { const t = Date.now(); while (Date.now() - t < 700) { /* work */ } });
  return all.map((x) => [x, cpu(x) - was[x]]).sort((a, b) => b[1] - a[1])[0];
}
const stop = (pid) => process.kill(+pid, 'SIGSTOP'), cont = (pid) => process.kill(+pid, 'SIGCONT');
/** wait until the page has been up for 7 s (the app's own tidying at 4 and 6 s holds the backup lock) */
const settled = (p) => p.waitForFunction(() => performance.now() > 7200, null, { timeout: 15000 });
/** the saved .votbak container's manifest is made by the app itself: export the page's library to a file */
async function exportTo(p, file) {
  const dl = p.waitForEvent('download', { timeout: 30000 }); await A.yourData(p); await k.press(p, /^(Back up now|Export|Save a backup|Make a backup)/, { quiet: true }); const d = await dl; await d.saveAs(file); return file;
}
/** to Your data from anywhere */
async function data(p) { for (let i = 0; i < 4; i++) { const n = await k.names(p); if (n.includes('Quick settings') || n.includes('Read')) break; await k.press(p, /^Back/, { optional: true, ms: 1200, quiet: true }); await k.sleep(300); } await A.yourData(p); }
const done = async (s, dir) => { await s.close(); if (dir) fs.rmSync(dir, { recursive: true, force: true }); };
module.exports = { k, L, A, pick, result, fs, path, DORA, ANNA, BEN, FILES, HERE, shot, profile, emptyDir, PARTS, canon, flat, cmp, missing, br, sheet, say, slow, choose, records, ls, has, entry, txt, toJournal, edit, newEntry, delEntry, undoNow, rendererOf, stop, cont, settled, exportTo, data, done };
