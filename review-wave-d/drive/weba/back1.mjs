/* mine: go to a row's verse, then the bar's Back: what the card says 0.1 .. 3 s later */
import { reader, check, note, done, sleep, openWeb, goReal, filtersOn, state, slid } from './w.mjs';
const [engine, build, n = '4'] = process.argv.slice(2);
for (let i = 0; i < +n; i++) {
  const r = await reader({ engine, build, w: 390, h: 740, settings: { swGuideSeen: true, swTurnSeen: true } });
  await openWeb(r); await filtersOn(r, [/^Nearby$/]); await goReal(r, 'John 3:16');
  if (build !== 'main') await r.press(/^Show all$/, { after: 500, quiet: true });
  const k = await r.page.evaluate(() => [...document.querySelectorAll('.sw-vrs > .sw-vr .sw-vr-ref')].findIndex((e) => e.textContent === 'Romans 5:8'));
  await r.tapEl('.sw-vrs > .sw-vr .sw-vr-head', { nth: k, into: 'center', after: 800 });
  await r.press(/^Go to this verse: Romans 5:8/, { after: 500, quiet: true }); await slid(r);
  const say = async () => { const s = await state(r); return s.title + ' / ' + s.vlist + ' / ' + s.bar; };
  const was = await say(); const seen = [];
  await r.page.evaluate(() => document.querySelector('.sw-pbar-back').click());
  for (const ms of [50, 150, 300, 500, 1000, 1500]) { await sleep(ms); seen.push(await say()); }
  check(/^John 3:16/.test(seen[seen.length - 1]), `${engine} ${build} #${i} from ${was}`, [...new Set(seen)]);
  await r.close();
}
await done();
