// [ and ] after a row was opened with the mouse whose other verse is nearer the middle of the web; and on a chapter's card
import { reader, check, note, done, sleep, card, line, openWeb, cardUp, rows, openRow } from './kit.mjs';
const [, , engine = 'chromium', build = 'd'] = process.argv;
const r = await reader({ engine, build, w: 1280, h: 800 });
await openWeb(r, '?p=bible:john:3:16&web=verse', { ms: 700 });
const open = async () => (await card(r)).open;
const all = await rows(r); const i = all.findIndex((x) => /^(Isaiah|Jeremiah|Psalm|Hosea|Genesis)/.test(x)); note('rows', all.slice(0, 12).join(' | '));
await openRow(r, i); await sleep(500); const first = JSON.stringify(await open()); note(build, 'opened with the mouse', first);
const seen = [first];
for (const k of [']', ']', '[']) { await r.page.keyboard.press(k); await sleep(700); const c = await card(r); seen.push(JSON.stringify(c.open)); note(build, 'key ' + k, '→ open', c.open, '| said:', c.live); }
check(new Set(seen).size > 1, build + ' ' + engine + ': ] goes on from the row opened with the mouse');
await r.close();
const s = await reader({ engine, build, w: 1280, h: 800 });
await openWeb(s, '?p=bible:3john:1&web=chapter', { ms: 700 }).catch(() => {});
let c = await card(s); note(build, 'chapter', line(c));
for (const k of [']', ']']) { await s.page.keyboard.press(k); await sleep(700); c = await card(s); note(build, 'key ' + k, '→ open', c.open, '| said:', c.live); }
await done();
