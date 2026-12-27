// every source door against its letter, by both builds' own landing code on the letter as the app draws it
import fs from 'node:fs';
import { reader, note, done, sleep, open } from './kit.mjs';
const [from = '0', to = '40', w = '390', scale = '1', engine = 'chromium'] = process.argv.slice(2);
const doors = JSON.parse(fs.readFileSync('mt.json')), dest = JSON.parse(fs.readFileSync('mtdest.json'));
const HL = fs.readFileSync('hl-d.js', 'utf8') + ';' + fs.readFileSync('hl-main.js', 'utf8') + ';window.HL_d=HL_d;window.HL_main=HL_main;';
const r = await reader({ engine, build: 'd', w: +w, scale: +scale }); await open(r, 'regarding-pride', 1, 800);
await r.page.evaluate(() => window.__loadVotCorpus && window.__loadVotCorpus()); await sleep(600); await r.page.evaluate(HL);
const out = []; const t0 = Date.now();
for (const [k, d] of dest.slice(+from, +to)) { if (!d) continue;
  const kind = /^wtlb/.test(d.screen) ? 'wtlb' : /^blessed/.test(d.screen) ? 'blessed' : 'letter';
  await r.page.evaluate((key) => window.__votOpenSharedPassage(key), kind + ':' + d.id + ':0');
  const okk = await r.page.waitForFunction((id) => { const b = (document.querySelector('.pager-page.is-active') || document).querySelector('.letter-body[data-mark-entry]'); return b && b.getAttribute('data-mark-entry').includes(':' + id + ':') && b.querySelector('p') && b.closest('.screen-scroll'); }, d.id, { timeout: 6000 }).then(() => true, () => false);
  if (!okk) { note('did not open', k, d); continue; }
  await sleep(120);
  const mine = doors.map((x, i) => ({ ...x, i })).filter((x) => x.col + '|' + x.title === k);
  const got = await r.page.evaluate((list) => {
    const body = (document.querySelector('.pager-page.is-active') || document).querySelector('.letter-body[data-mark-entry]'); const sc = body.closest('.screen-scroll'); const cr = sc.getBoundingClientRect();
    const norm = (s) => String(s || '').replace(/[‘’]/g, "'").replace(/[“”]/g, '"').replace(/[–—]/g, '-').replace(/\n/g, ' ').toLowerCase(); const tok = (s) => norm(s).match(/[a-z0-9']+/g) || [];
    const stream = [], at = []; // tokens with their first and last characters in the page
    for (const p of body.querySelectorAll('p, div.letter-poetry, div.letter-closing, div.letter-closing-fn')) { const tw = document.createTreeWalker(p, 5, { acceptNode: (n) => (n.nodeType === 1 ? (n.matches('.fn-ref') ? 2 : n.tagName === 'BR' ? 1 : 3) : 1) }); let flat = '', map = []; for (let n; (n = tw.nextNode());) { if (n.nodeType === 1) { flat += ' '; map.push(null); continue; } for (let i = 0; i < n.data.length; i++) { flat += norm(n.data[i]) || ' '; map.push([n, i]); } } for (const m of flat.matchAll(/[a-z0-9']+/g)) { stream.push(m[0]); at.push([map[m.index], map[m.index + m[0].length - 1], p]); } }
    const mini = (document.querySelector('.pager-page.is-active') || document).querySelector('.mini-title'); const band = cr.top + (mini ? mini.offsetHeight : 0);
    const yOf = (i) => { const [a, b] = at[i]; const R = document.createRange(); R.setStart(a[0], a[1]); R.setEnd(b[0], b[1] + 1); return Math.round(R.getBoundingClientRect().top); };
    return list.map(({ i, excerpt }) => {
      const ex = tok(excerpt); let best = { run: 0, o: 0, at: -1 };
      for (let o = 0; o <= Math.min(12, ex.length - 1); o++) for (let s = 0; s < stream.length; s++) { if (stream[s] !== ex[o]) continue; let n = 1; while (n < 40 && o + n < ex.length && s + n < stream.length && stream[s + n] === ex[o + n]) n++; if (n > best.run) best = { run: n, o, at: s }; }
      const res = { i, n: ex.length, run: best.run, o: best.o };
      for (const v of ['main', 'd']) { sc.scrollTop = 0; try { const els = window['HL_' + v].highlightExcerptInDom(body, excerpt); const y = best.at < 0 ? null : yOf(best.at); res[v] = { y, top: Math.round(sc.scrollTop), n: els.length, ok: y != null && y >= band - 2 && y < cr.bottom - 40, len: els[0] ? Math.round(els[0].getBoundingClientRect().height) : 0 }; } catch (e) { res[v] = { threw: String(e) }; } }
      res.band = Math.round(band); res.H = Math.round(sc.scrollHeight); return res;
    });
  }, mine);
  out.push(...got);
}
const f = `mt-${w}-${scale}-${engine}-${from}.json`; fs.writeFileSync(f, JSON.stringify(out));
note(out.length, 'doors', Math.round((Date.now() - t0) / 1000) + ' s', 'd ok', out.filter((x) => x.d.ok).length, 'main ok', out.filter((x) => x.main.ok).length, 'threw', out.filter((x) => x.d.threw).length);
for (const x of out.filter((x) => !x.d.ok).slice(0, 30)) note(JSON.stringify([x.i, doors[x.i].topic, doors[x.i].pi, doors[x.i].title.slice(0, 40), 'run', x.run + '@' + x.o, 'd', x.d, 'main', x.main, 'band', x.band]));
await done();
