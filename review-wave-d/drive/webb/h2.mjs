// after the filters' sheet is closed: when does the web stand whole again?
import { reader, check, note, done, sleep, fromHome } from './kit.mjs';
const [, , engine = 'webkit', build = 'd', w = '390', h = '780', scale = '1'] = process.argv;
const r = await reader({ engine, build, w: +w, h: +h, scale: +scale });
await fromHome(r);
await r.press(/^Filters/, { after: 700 });
await r.page.locator('select[aria-label="From book"]').selectOption({ label: 'Song of Solomon' }); await r.page.locator('select[aria-label="To book"]').selectOption({ label: '1 Thessalonians' }); await sleep(300);
const box = () => r.page.evaluate(() => { const q = (s) => { const e = document.querySelector(s); if (!e || !e.getClientRects().length) return null; const b = e.getBoundingClientRect(); return [b.left, b.top, b.right, b.bottom].map(Math.round).join(','); }; const R = document.querySelector('.sw-root'); return { area: q('.sw-area'), cls: R.className.replace(/sw-root|sw-rotated/g, '').trim(), legend: q('.sw-legend'), line: q('.sw-legend-line'), wbot: q('.sw-wbot'), filters: q('.sw-wfilters'), panel: q('.sw-panel') }; });
const t0 = Date.now(); await r.press('Close the filters', { after: 0 });
let last = ''; for (let i = 0; i < 60; i++) { const b = JSON.stringify(await box()); if (b !== last) { note(Date.now() - t0, 'ms', b); last = b; } await sleep(80); }
await r.shot('webb-h2-end');
note('errors', r.errors);
await done();
