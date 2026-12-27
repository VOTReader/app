// parchment: the reader's page the web opened, the selection's sheet with its door, the letter's row; text at 180 % at 360
import { reader, note, done, sleep, card, line, cardUp, webUp, fromHome, goTo, lit, toolbar, pickHere } from './kit.mjs';
const [, , engine = 'chromium', build = 'd', w = '390', h = '780', scale = '1', theme = 'light'] = process.argv;
const r = await reader({ engine, build, w: +w, h: +h, scale: +scale, theme });
await fromHome(r); await goTo(r, 'John 3:16-18'); await cardUp(r, 500);
await r.press(/^Open in reader/, { within: '.sw-panel', after: 2000 }); note((await lit(r)).marked); await r.shot('webb-v2-reader');
note(await pickHere(r, 'bible:john:3:17', 'bible:john:3:18')); note((await toolbar(r) || []).slice(0, 12)); await sleep(500); await r.shot('webb-v2-sheet');
await r.press(/^Related verses/, { soft: true, wait: 1500, after: 1200 }); note((await r.names()).filter((x) => /Web|Related|Close/.test(x)).slice(0, 6)); await r.shot('webb-v2-related');
await r.press(/^See it in the Scripture Web/, { soft: true, wait: 1500, after: 300 }); await webUp(r, 300); await cardUp(r, 500); note(line(await card(r))); await r.shot('webb-v2-web');
if (r.errors.length) note('errors', r.errors.slice(0, 3));
await done();
