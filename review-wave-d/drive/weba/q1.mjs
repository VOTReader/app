/* the system's high contrast (forced colours), black and white ground */
import { reader, note, done, sleep, openWeb, goReal, goRow, slid, settled, KEEP } from './w.mjs';
for (const a of process.argv.slice(2)) {
  const [build, w, h, scheme] = a.split(':'); const r = await reader({ build, w: +w, h: +h, theme: scheme, settings: { swGuideSeen: true, swTurnSeen: true }, init: KEEP, extra: { forcedColors: 'active', colorScheme: scheme } });
  await openWeb(r); await r.shot('weba-hc-web');
  await r.press(/^Filters/, { after: 500, quiet: true }); await slid(r); await r.press(/^Nearby$/, { within: '.sw-filter-sheet', after: 300, quiet: true }); await r.press(/^Cited in the Volumes/, { within: '.sw-filter-sheet', after: 300, quiet: true, soft: true }); await r.press(/^(All|Distance)/, { within: '.nothing', soft: true, wait: 50, after: 0 }); await r.shot('weba-hc-filters');
  await r.press(/^Close the filters/, { after: 500, quiet: true }); await slid(r); await goReal(r, 'John 3:16'); await goRow(r, 0); await slid(r); await r.shot('weba-hc-card');
  note(a, r.errors); await r.close();
}
await done();
