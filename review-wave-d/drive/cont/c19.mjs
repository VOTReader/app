// An entry of Words To Live By and its line; the page while a study's file is still coming; two tabs with a page each; the switch off again.
import { reader, check, note, done, sleep } from '../lib.mjs';
const [engine, build] = process.argv.slice(2);
const r = await reader({ engine, build, w: 390, h: 780, settings: { showReadingDot: true, tabsEnabled: true } });
const title = async () => (await r.where()).title.replace(/ — VOTReader$/, '');
const home = () => r.press(/^(Home|Read|Back to Read)$/, { after: 500 });
const bar = (o) => r.press(/^Continue reading/, { within: '.top-nav', soft: true, wait: 1500, after: 1200, ...o });
await r.go('', 500);
await r.press(/^Prophetic Letters/, { after: 700 }); await r.press(/^Words To Live By: Part One/, { after: 900 }); await r.press(/^Entry 9/, { after: 1200 });
await r.scroll(420); await sleep(900); const at = await title(), y = await r.top();
await home(); await r.press(/^Study Editions/, { after: 700 });
{ const n = await bar(); check((await title()) === at && Math.abs((await r.top()) - y) < 30, 'an entry of Words To Live By, at its line', [at, y, n, await title(), await r.top()]); }
// a study's part, its file held back
await home(); await r.press(/^Study Editions/, { after: 700 }); await r.press(/^Purity/, { after: 900 }); await r.press(/^Part One/, { after: 1200 });
await home(); await r.press(/^Topics & Doctrines/, { after: 700 });
let hold = true;
await r.ctx.route(/bible-studies|studies.*\.js/, async (route) => { while (hold) await sleep(100); await route.continue(); });
await r.page.reload(); await r.up();
{ const n = await bar({ after: 900 }); const t = await r.page.evaluate(() => { const c = [...document.querySelectorAll('.screen-scroll')].find((x) => !x.closest('[inert]') && x.getClientRects().length); return (c || document.body).innerText.trim().slice(0, 120); }); note('while it comes:', n, JSON.stringify(t)); await r.shot('cont19-wait'); hold = false; await sleep(2500); check(/Purity is Important/.test(await title()), 'the study’s part opens when its file is in', await title()); }
// a second tab
await r.press(/^Open tabs/, { after: 900 }); const nt = await r.press(/^New tab/i, { soft: true, after: 1200 }); note('new tab', nt, await title());
await r.press(/^Holy Scripture/, { after: 700, soft: true });
{ const n = await bar(); check(/Purity is Important/.test(await title()), 'in a new tab the button opens the page read last, there', [n, await title(), (await r.names()).find((x) => /^Open tabs/.test(x))]); }
await r.press(/^Back/, { after: 700 }); note('Back', await title());
// the switch off again
await r.page.evaluate(() => window.__goSettings ? window.__goSettings() : null).catch(() => {});
await r.press(/^(Home|Read|Back to Read)$/, { soft: true, wait: 500 });
await r.press(/^Settings/, { after: 800, soft: true });
note((await r.names()).filter((x) => /Reading|Continue|place/i.test(x)).slice(0, 8));
await r.press(/^Reading/, { after: 700, soft: true, wait: 800 });
const sw = await r.press(/^Continue button/, { soft: true, after: 500, wait: 1500 });
await r.shot('cont19-switch');
note('switch', sw, await r.page.evaluate(() => { try { return JSON.parse(localStorage.getItem('vot-state')).settings.showReadingDot; } catch (e) { return String(e); } }));
await r.go('', 700); await r.press(/^Holy Scripture/, { after: 700 });
check(!(await bar({ wait: 500 })), 'switched off, the button is gone');
note([...new Set(r.errors)].filter((x) => !/404|access control/.test(x)));
await done();
