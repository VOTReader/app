/* "on your path" / "you came from here": this path's verses only; with a filter that hides them */
import { reader, check, note, done, sleep, openWeb, goReal, state, slid, rowsOf, filtersOn } from './w.mjs';
const on = async (r, ref) => { const i = await r.page.evaluate((ref) => [...document.querySelectorAll('.sw-vrs > .sw-vr .sw-vr-ref')].findIndex((e) => e.textContent === ref), ref); if (i < 0) throw new Error('no row ' + ref); await r.tapEl('.sw-vrs > .sw-vr .sw-vr-head', { nth: i, into: 'center', after: 600 }); await r.tapEl('.sw-vr.is-open .sw-vr-go', { into: 'center', after: 900 }); await slid(r); };
for (const a of process.argv.slice(2)) { const [engine, build] = a.split(':'); const r = await reader({ engine, build, settings: { swGuideSeen: true, swTurnSeen: true } });
  const marks = async (w) => { const x = (await rowsOf(r)).filter((q) => /path|came/.test(q)); note(a, w, (await state(r)).title, (await state(r)).vlist, x); return x; };
  await openWeb(r); await goReal(r, 'John 3:16'); await on(r, 'Romans 5:8'); await on(r, '1 John 4:9'); await marks('third stop:');
  await filtersOn(r, [/^Nearby$/]); await marks('Nearby on:'); await r.press(/^Clear the filters/, { after: 500, quiet: true }); await slid(r);
  await r.press(/^Your path/, { after: 600, quiet: true }); await slid(r); await r.press(/^Start a new path/, { after: 800, quiet: true }); await slid(r); await goReal(r, 'Romans 5:8'); const m = await marks('a new path:'); check(!m.length, a + ' a new path: no verse of the old one is said to be on it', m); note(r.errors); await r.close(); }
await done();
