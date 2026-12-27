// lists at 180 % (or plain) at 360: numbered rows and others; what is cut, what overlaps
import { reader, check, note, done, sleep } from './kit.mjs';
const [engine = 'chromium', build = 'd', sc = '1.8', theme = 'dark'] = process.argv.slice(2);
const scale = Number(sc);
const r = await reader({ engine, build, w: 360, h: 780, scale, theme });
const p = r.page;
const measure = () => p.evaluate(() => {
  const out = { rows: 0, num: 0, cut: [], over: [] };
  const vis = (e) => e.getClientRects().length && !e.closest('[inert]');
  for (const row of document.querySelectorAll('.ui-row, .ui-card-row, [class*="ui-row "], .ui-row-text')) { if (!vis(row)) continue; out.rows++; }
  for (const t of document.querySelectorAll('.ui-row-text.has-num')) {
    if (!vis(t)) continue; out.num++;
    const n = t.querySelector('.ui-row-num'); if (!n) continue;
    const nb = n.getBoundingClientRect(); const tw = document.createTreeWalker(t, NodeFilter.SHOW_TEXT);
    for (let x; (x = tw.nextNode());) { if (n.contains(x) || !x.data.trim()) continue; const g = document.createRange(); g.selectNodeContents(x); for (const b of g.getClientRects()) if (b.left < nb.right - 1 && b.right > nb.left + 1 && b.top < nb.bottom - 6 && b.bottom > nb.top + 6) out.over.push(n.textContent + ' | ' + x.data.slice(0, 30)); }
  }
  for (const e of document.querySelectorAll('.ui-row-text, .ui-row-title, .ui-row-sub, .ui-row-meta, .ui-row-text *')) { if (!vis(e)) continue; const s = getComputedStyle(e); if ((s.overflowX !== 'visible' && e.scrollWidth > e.clientWidth + 1) || (s.overflowY !== 'visible' && e.scrollHeight > e.clientHeight + 2)) out.cut.push(e.className + ' "' + e.textContent.trim().slice(0, 40) + '"'); }
  out.cut = [...new Set(out.cut)].slice(0, 6); out.over = [...new Set(out.over)].slice(0, 6); out.wide = document.documentElement.scrollWidth > innerWidth;
  return out;
});
const visit = async (name, steps) => {
  await r.press(/^(Home)$/, { soft: true, after: 500 }); await r.press(/^Read$/, { soft: true, after: 600 }); await r.press(/^Read$/, { soft: true, after: 600 });
  for (const s of steps) { const ok = await r.press(s, { soft: true, after: 900 }); if (!ok) { note(name, 'no step', String(s), (await r.names()).slice(0, 14)); return; } }
  note(name, await measure()); await r.shot('studies-27-' + name);
};
await r.go('', 1200);
await visit('volumes', [/Volumes of Truth/]);
await visit('volume1', [/Volumes of Truth/, /^Volume One/]);
await visit('studies', [/Studies/]);
await visit('lamb', [/Studies/, /The Lamb of God/]);
await visit('more', [/Studies/, /More Than a Man/]);
await visit('matthew', [/Studies/, /Matthew|New Testament Study Bible/]);
await visit('bible', [/The Bible/]);
note('errors', r.errors.filter((e) => !/404/.test(e)));
await done();
