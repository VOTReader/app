// Search's door into the web for a passage
import { reader, check, note, done, sleep, card, line, webUp, cardUp, leaveWeb } from './kit.mjs';
const [, , engine = 'chromium', build = 'd', q = 'John 3:16-18'] = process.argv;
const r = await reader({ engine, build });
await r.go('', 1000);
await r.press('Search', { after: 800 });
const inp = r.page.locator('input[type=search], .search-input, input').first(); await inp.fill(q); await r.page.keyboard.press('Enter'); await sleep(1800);
note((await r.names()).slice(0, 40)); await r.shot('webb-d6-search');
const got = await r.press(/Scripture Web/, { soft: true, after: 300, wait: 3000 });
note('door', got);
if (got) { await webUp(r, 200); await cardUp(r, 500); note(build, engine, q, '→', line(await card(r))); await r.shot('webb-d6-web'); note('back', await leaveWeb(r)); note(await r.where()); }
note('errors', r.errors);
await done();
