// the same lists, scrolled to rows with long names; a picture of the longest-named rows
import { reader, check, note, done, sleep } from './kit.mjs';
const [engine = 'chromium', build = 'd', sc = '1.8', w = '360'] = process.argv.slice(2);
const r = await reader({ engine, build, w: Number(w), h: 780, scale: Number(sc) });
const p = r.page;
const visit = async (name, steps, find) => {
  await r.press(/^(Home)$/, { soft: true, after: 500 }); await r.press(/^Read$/, { soft: true, after: 600 }); await r.press(/^Read$/, { soft: true, after: 600 });
  for (const s of steps) { const ok = await r.press(s, { soft: true, after: 900 }); if (!ok) { note(name, 'no step', String(s), (await r.names()).slice(0, 14)); return; } }
  note(name, await p.evaluate((find) => { const all = [...document.querySelectorAll('.ui-row-text.has-num')].filter((e) => e.getClientRects().length && !e.closest('[inert]')); const t = find ? all.find((e) => new RegExp(find).test(e.textContent)) : all[0]; if (!t) return 'none'; t.scrollIntoView({ block: 'start', behavior: 'instant' }); const n = t.querySelector('.ui-row-num').getBoundingClientRect(), b = t.getBoundingClientRect(); const c = getComputedStyle(t.querySelector('.ui-row-num')); return { text: t.textContent.slice(0, 60), num: [Math.round(n.left), Math.round(n.top - b.top), Math.round(n.width), Math.round(n.height)], float: c.float, height: c.height, row: [Math.round(b.width), Math.round(b.height)] }; }, find));
  await p.evaluate(() => { const s = document.querySelector('.screen-scroll'); s.scrollTop -= 90; }); await sleep(400);
  await r.shot('studies-28-' + name);
};
await r.go('', 1200);
await visit('volume1', [/Volumes of Truth/, /^Volume One/], 'Regeneration|Righteousness|Transgression|Abominations|Come Out');
await visit('lamb', [/Studies/, /The Lamb of God/], '^.{0,6}10|Saturday');
await visit('grace', [/Studies/, /Grace AND/], '.');
await visit('matthew', [/Studies/, /New Testament Study Bible|Matthew/], 'Matthew 1|Chapter 1');
await visit('wtlb', [/Volumes of Truth/, /Words To Live By/], '.');
await done();
