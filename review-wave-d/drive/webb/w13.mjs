// "Open in reader" for a passage over a chapter's end; the next page turned to; Back: to the web's same card?
import { reader, check, note, done, sleep, card, line, cardUp, webUp, fromHome, goTo, lit } from './kit.mjs';
const [, , engine = 'chromium', build = 'd', how = 'arrow'] = process.argv;
const r = await reader({ engine, build });
await fromHome(r); await goTo(r, 'Romans 5:8'); await cardUp(r, 300); await goTo(r, 'John 3:35-4:2'); await cardUp(r, 500); const a = line(await card(r)); note(a);
const back = async () => { if (how === 'phone') await r.page.evaluate(() => window.handleAndroidBack()); else if (how === 'browser') await r.page.evaluate(() => history.back()); else await r.press(/^Back/, { after: 0 }); await sleep(1700); };
await r.press(/^Open in reader/, { within: '.sw-panel', after: 2000 }); { const l = await lit(r); note('reader', l.title, l.marked); }
const nx = await r.press(/^Next chapter/, { soft: true, wait: 800, after: 1800 }); { const l = await lit(r); note('next', nx, '→', l.title, l.marked, l.pill); } await r.shot('webb-w13-next');
for (let i = 0; i < 5; i++) { await back(); const c = await card(r); const l = await lit(r); note(how, 'Back', i + 1, '→', c.screen === 'web' ? line(c) : l.title, c.screen === 'web' ? '' : l.pill); if (c.screen === 'web' && c.title) { check(line(c) === a, 'the same card', ''); break; } if (l.title === 'VOTReader') break; }
if (r.errors.length) note('errors', r.errors.slice(0, 3));
await done();
