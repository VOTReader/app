import { reader, note, done, sleep } from './kit.mjs';
for (const engine of ['webkit']) for (const how of ['range', 'base']) {
  const r = await reader({ engine });
  await r.go('?p=wtlb:regarding-pride:6', 2500);
  const got = await r.page.evaluate((how) => { const p = document.querySelector('.pager-page.is-active [data-hl-key="wtlb:regarding-pride:6"]') || document.querySelector('[data-hl-key="wtlb:regarding-pride:6"]'); const w = document.createTreeWalker(p, 4); const ns = []; for (let n; (n = w.nextNode());) if (n.data.trim().length > 25) ns.push(n); const s = getSelection(); s.removeAllRanges();
    if (how === 'range') { const R = document.createRange(); R.setStart(ns[0], 6); R.setEnd(ns[0], 30); s.addRange(R); } else s.setBaseAndExtent(ns[0], 6, ns[0], 30);
    return { said: String(s), active: document.activeElement && document.activeElement.tagName, focus: document.hasFocus(), n: ns.length, pages: document.querySelectorAll('[data-hl-key="wtlb:regarding-pride:6"]').length }; }, how);
  for (let i = 0; i < 8; i++) { await sleep(500); const t = await r.page.evaluate(() => [...document.querySelectorAll('[aria-label$="Text selection actions"]')].filter((e) => e.getClientRects().length).length); note(how, i, t, await r.page.evaluate(() => String(getSelection()))); if (t) break; }
  note(got); await r.shot('answers-sel-' + how); await r.close();
}
await done();
