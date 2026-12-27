/* the live line against the card's count when the verse one came from is outside the filter; Show all with Strength taken off and on */
import { reader, check, note, done, sleep, openWeb, goReal, filtersOn, state, rowsOf, slid, goRow } from './w.mjs';
const r = await reader({ engine: process.argv[2] || 'chromium', w: 1280, h: 800, settings: { swGuideSeen: true, swTurnSeen: true } });
const S = async (what) => { const s = await state(r); note(what + ':', s.title, '|', s.vlist, '|', s.more.join(), '| rows', s.rows, '| pill', s.filterPill, '| live', s.live); return s; };
await openWeb(r); await goReal(r, 'John 3:16'); await S('John 3:16');
await filtersOn(r, [/^Nearby$/, /^Old to New$/]); await S('Nearby, Old to New'); await r.press(/^Show all$/, { after: 500, soft: true, wait: 900, quiet: true }); await S('Show all'); await goRow(r, 0); await slid(r); await S('on to the first'); note((await rowsOf(r)).slice(0, 4));
await r.press(/^Clear the filters/, { after: 500, quiet: true }); await S('cleared');
// Strength alone
await goReal(r, 'Isaiah 53:5'); await filtersOn(r, [/^Strong$/]); await S('Strong'); await r.press(/^Show all$/, { after: 500, soft: true, wait: 900, quiet: true }); await S('Show all'); await filtersOn(r, [/^All$/]); await S('first All pressed'); await r.shot('weba-strength');
note(r.errors); await r.close(); await done();
