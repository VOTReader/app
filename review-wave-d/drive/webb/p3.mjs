// prophecies as whole passages: from a line of the first, a middle and the last verse, then Back: same card, same place, same name?
import { reader, check, note, done, sleep, fromHome, goTo, card, line, rows, openRow, rowAct, cardUp, allRows } from './kit.mjs';
const [, , engine = 'chromium', build = 'd', from = 'Psalm 118:26', to = '^Matthew 21:6', how = 'arrow'] = process.argv;
const r = await reader({ engine, build });
await fromHome(r); await goTo(r, from); await cardUp(r, 300);
{ const all = await rows(r); const i = all.findIndex((x) => new RegExp(to).test(x) && /prophecy/.test(x)); if (i < 0) { note('no such row; the prophecies here:', all.filter((x) => /prophecy/.test(x))); process.exit(1); } await openRow(r, i); await rowAct(r); }
const a = await card(r); note(build, engine, 'at', line(a));
await allRows(r);
const all = await rows(r); const vs = [...new Set(all.map((x) => (/from (\d+:\d+)/.exec(x) || [])[1]).filter(Boolean))].sort((x, y) => x.split(':')[1] - y.split(':')[1]); note('its lines leave from', vs.join(', '), '|', all.length, 'rows');
const back = () => (how === 'arrow' ? r.press('Back', { within: '.sw-topbar', after: 0 }) : how === 'phone' ? r.page.evaluate(() => window.handleAndroidBack()) : how === 'browser' ? r.page.evaluate(() => history.back()) : how === 'key' ? r.page.keyboard.press('Backspace') : r.tapEl('.sw-pbar-back', { after: 0 }));
const placeOf = (i) => r.page.evaluate((i) => { const b = document.querySelector('.sw-panel-body'), e = document.querySelectorAll('.sw-panel .sw-vr')[i]; const R = document.querySelector('.sw-rotated'); const p = b.getBoundingClientRect(), q = e.getBoundingClientRect(); return { y: Math.round(b.scrollTop), at: Math.round(R ? p.right - q.right : q.top - p.top) }; }, i);
for (const v of [vs[0], vs[Math.floor(vs.length / 2)], vs[vs.length - 1]].filter((x, i, l) => l.indexOf(x) === i)) {
  const now = await rows(r); const cand = now.map((x, i) => [x, i]).filter(([x]) => x.includes('from ' + v) && !/you came/.test(x)); if (!cand.length) { note('only the way he came leaves from', v); continue; } const [name, i] = cand[cand.length - 1];
  await openRow(r, i); const p0 = await placeOf(i); await rowAct(r); const there = await card(r);
  await back(); const t = Date.now(); while (Date.now() - t < 8000 && (await card(r)).title !== a.title) await sleep(50); await sleep(500);
  const c = await card(r); const n2 = await rows(r); const p1 = n2[i] !== undefined ? await placeOf(i) : null;
  check(c.title === a.title && c.v === a.v && n2.length === now.length && !!n2[i] && n2[i].split(' [')[0] === name.split(' [')[0], `${build} ${engine} ${how}: ${a.title}, line of ${v} (${name}) → ${there.title} → Back`, `${c.title} ${c.v}; rows ${now.length}→${n2.length}; the row stood at ${JSON.stringify(p0)}, now ${JSON.stringify(p1)}; says ${n2[i]}; back says "${c.back}"`);
}
note('errors', r.errors);
await done();
