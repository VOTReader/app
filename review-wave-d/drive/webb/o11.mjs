// 69's other doors: "Open in reader" from a stop of the path and from a letter's cited passage; a study opened where it cites; what the live region says
import { reader, check, note, done, sleep, card, line, rows, openRow, rowAct, cardUp, webUp, fromHome, goTo, lit } from './kit.mjs';
const [, , engine = 'chromium', build = 'd'] = process.argv;
const r = await reader({ engine, build });
await fromHome(r); await goTo(r, 'Isaiah 7:14'); await cardUp(r, 400);
{ const all = await rows(r); await openRow(r, all.findIndex((x) => /^Matthew 1:22.*prophecy/.test(x))); await rowAct(r); } note('live:', (await card(r)).live);
await goTo(r, 'Romans 5:8'); await cardUp(r, 400); note('live:', (await card(r)).live);
await r.tapEl('.sw-pbar-path', { after: 800 });
{ const st = await r.page.evaluate(() => [...document.querySelectorAll('.sw-stops .sw-vr')].map((e) => e.querySelector('.sw-vr-ref').textContent.trim())); const i = st.findIndex((x) => /^Matthew 1:22/.test(x)); await r.tapEl('.sw-stops .sw-vr .sw-vr-head', { nth: i, after: 700 }); await r.press(/^Open in reader/, { within: '.sw-stops .sw-vr.is-open', after: 2000 }); const l = await lit(r); note('from the path’s stop', st[i], '→', l.title, l.marked); }
await r.press(/^Back to The Scripture Web/, { after: 900 }); await webUp(r, 200); await sleep(1200); note('back', line(await card(r)));
// a letter whose passage is several verses
await r.page.evaluate(() => window.handleAndroidBack()); await sleep(600);
for (let i = 0; i < 6 && (await card(r)).screen === 'web'; i++) { await r.press('Back', { within: '.sw-topbar', soft: true, wait: 600, after: 900 }); }
note('letter door', await r.page.evaluate(() => window.__openScriptureWeb({ letterKey: 'study:messiah/' + 'x' }, { check: true })));
const key = await r.page.evaluate(() => null); void key;
import('./model.mjs').then(() => 0);
const { g } = await import('./model.mjs'); const by = new Map(); for (const e of g.votEdges) by.set(e.key, (by.get(e.key) || 0) + 1);
const pick = [...by.entries()].filter(([k, n]) => /^two\//.test(k) && n >= 6)[0]; note('letter', pick);
await r.page.evaluate((k) => window.__openScriptureWeb({ letterKey: k }), pick[0]); await webUp(r, 300); await cardUp(r, 700); note(line(await card(r)));
{ const all = await rows(r); const i = all.findIndex((x) => /\d+:\d+-\d+/.test(x)); note('its passages', all.slice(0, 12)); if (i >= 0) { await openRow(r, i); await r.press(/^Open in reader/, { within: '.sw-panel .sw-vr.is-open', after: 2000 }); const l = await lit(r); note('from the letter’s', all[i], '→', l.title, l.marked); await r.shot('webb-o11-letter'); } }
if (r.errors.length) note('errors', r.errors.slice(0, 3));
await done();
