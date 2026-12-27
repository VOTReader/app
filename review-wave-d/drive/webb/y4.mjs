// [ and ] on a chapter's card (Go to "Ruth 1"), with a filter on, and on a passage with "Show all"
import { reader, check, note, done, sleep, card, line, fromHome, goTo, cardUp, rows } from './kit.mjs';
const [, , engine = 'chromium', build = 'd', place = 'Ruth 1'] = process.argv;
const r = await reader({ engine, build, w: 1280, h: 800 });
await fromHome(r); await goTo(r, place); await cardUp(r, 700);
note(build, 'card', line(await card(r)));
const said = [];
const press = async (k) => { await r.page.keyboard.press(k); await sleep(800); const c = await card(r); note(build, 'key ' + k, '→ open', c.open, '| said:', c.live); said.push(c.open.join()); };
await press(']'); await press(']'); await press('[');
check(new Set(said.slice(0, 2)).size === 2 && said[0] === said[2] && said[0], build + ' ' + engine + ' ' + place + ': ] opens one row after another, [ the one before', JSON.stringify(said));
const first = await rows(r); note('rows', first.slice(0, 3).join(' | '));
await done();
