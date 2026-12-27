// "Scriptures it quotes" over many pages, in the running app: the row's own question against the web's file
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import { reader, check, note, done, sleep } from './kit.mjs';
const [, , engine = 'chromium', build = 'd', from = '0', step = '3', max = '300'] = process.argv;
const A = '/home/user/app/app/src/main/assets/src/data/';
const file = runInNewContext(readFileSync(A + 'verse-cites.js', 'utf8') + ';(typeof VERSE_CITES!=="undefined"?VERSE_CITES:window.VERSE_CITES)', { window: {} });
const has = new Set(file.votCites.map((r) => (r.c === 'studies' ? 'study:' + r.sid + '/' + r.id : r.c + '/' + r.id)));
const r = await reader({ engine, build });
await r.go('?p=letter:the-wide-path:1', 1500);
await r.page.waitForFunction(() => window.VERSE_CITES || (window.__openScriptureWeb('this-letter', { check: true }), false), null, { timeout: 15000, polling: 300 }).catch(() => note('no file'));
const pages = await r.page.evaluate(() => { const out = []; for (const c of COLLECTIONS) { let d = null; try { d = (0, eval)('typeof ' + c.globalName + ' !== "undefined" ? ' + c.globalName + ' : null'); } catch (_e) { /* none */ } const list = Array.isArray(d) ? d : d && (d.letters || d.entries); for (const e of list || []) if (e && e.id) out.push([c.volKey, e.id, c.letterScreen]); } return out; });
note(pages.length, 'pages of', new Set(pages.map((p) => p[0])).size, 'collections');
const mine = pages.filter((_, i) => i % +step === +from).slice(0, +max);
let wrong = 0, yes = 0, no = 0; const t = Date.now();
const res = await r.page.evaluate(async (mine) => {
  const out = []; const wait = (ms) => new Promise((go) => setTimeout(go, ms));
  for (const [vol, id, screen] of mine) {
    const key = (/^(wtlb|blessed|answers)/.test(vol) || (vol === 'holydays' && !(window.HOLY_DAYS || []).length) ? 'wtlb:' : 'letter:') + id + ':1';
    window.__votOpenSharedPassage(key);
    let t = 0; while (t < 1500) { await wait(60); t += 60; if (document.querySelector('.pager-page.is-active [data-hl-key^="letter:' + id + ':"], .pager-page.is-active [data-hl-key^="wtlb:' + id + ':"]')) break; }
    await wait(30);
    out.push([vol, id, window.__openScriptureWeb('this-letter', { check: true }), document.title, t]);
  }
  return out;
}, mine);
const vols = {}; for (const [v, id] of pages) (vols[id] = vols[id] || []).push(v);
for (const [vol, id, row, title, ms] of res) {
  const any = vols[id].map((v) => has.has(v + '/' + id));
  const want = has.has(vol + '/' + id);
  if (row) yes++; else no++;
  if (row !== want && (any.every(Boolean) !== any.some(Boolean) ? false : true)) { wrong++; note('DIFFERS', vol, id, 'row', row, 'file', want, vols[id], title, ms); }
}
check(!wrong, `${build} ${engine}: ${res.length} pages, the row stands on ${yes}, not on ${no}`, Math.round((Date.now() - t) / 1000) + ' s');
note('errors', r.errors.slice(0, 3));
await done();
