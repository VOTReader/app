/* filters set, then My Web, then away or left by Back: are they there the next time? and cleared ones gone? */
import { reader, check, note, done, sleep, openWeb, filtersOn, state, slid, spot, goReal } from './w.mjs';
const away = (r) => r.page.evaluate(() => { Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'hidden' }); document.dispatchEvent(new Event('visibilitychange')); Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'visible' }); document.dispatchEvent(new Event('visibilitychange')); });
for (const a of process.argv.slice(2)) { const [engine, build] = a.split(':');
  for (const how of ['put away', 'left by Back']) { const r = await reader({ engine, build, settings: { swGuideSeen: true, swTurnSeen: true } });
    await openWeb(r); await goReal(r, 'John 3:16'); await r.press(/^Close$/, { within: '.sw-panel', after: 500, quiet: true }); await slid(r); await filtersOn(r, [/^Nearby$/]); await r.press(/^My Web/, { after: 1200, quiet: true });
    if (how === 'put away') await away(r); else { for (let i = 0; i < 5 && (await r.page.evaluate(() => !!document.querySelector('.sw-root'))); i++) { await r.press(/^Back/, { after: 700, quiet: true }); } }
    const s = await spot(r); await openWeb(r); const st = await state(r); check(/Nearby/.test(st.filterPill || ''), `${a} ${how} from My Web: the filter is there the next time`, [s && s.filters && s.filters.distance, st.filterPill, st.pathPill]);
    await r.press(/^Clear the filters/, { after: 500, quiet: true, soft: true, wait: 700 }); await r.press(/^My Web/, { after: 1200, quiet: true }); await away(r); await openWeb(r); note(a, 'cleared, My Web, away: next time', (await state(r)).filterPill, JSON.stringify((await spot(r)) || null).slice(0, 160)); await r.close(); } }
await done();
