// every prophecy pair of the web whose passage runs over a chapter's end, as the web's own data gives them
import { reader, check, note, done, sleep, webUp } from './webb/kit.mjs';
const r = await reader({ engine: 'chromium', build: 'fix' });
await r.go('?p=bible:isaiah:7:14', 1500);
const x = await r.page.evaluate(async () => { const out = { keys: Object.keys(window).filter((k) => /web|proph|cross/i.test(k)).slice(0, 40) }; return out; }); note(JSON.stringify(x));
await done();
