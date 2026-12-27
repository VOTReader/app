import { reader, note, done, sleep } from './lib.mjs';
const [engine, build, w, theme, scale = '1'] = process.argv.slice(2);
const r = await reader({ engine, build, w: +w, h: +w > 1000 ? 800 : 780, theme, scale: +scale, settings: { showReadingDot: true, showStudyNotes: true } });
const pages = [['study', '?p=study:matthew-5:b3', 1500], ['letter', '?p=letter:the-wide-path:3', 1300], ['topic', '?p=wtlb:regarding-what-is-an-abomination-to-the-lord:12', 2000], ['psalm', '?p=bible:psalms:2:7', 1300], ['web', '?p=bible:psalms:23:1&web=verses:3', 4000]];
for (const [n, p, ms] of pages) { await r.go(p, 300); await r.page.waitForFunction(() => !document.getElementById('opening') && !document.querySelector('.boot-splash, #splash'), null, { timeout: 30000 }).catch(() => {}); await sleep(ms); await r.shot('look-' + n); const o = await r.page.evaluate(() => { const c = [...document.querySelectorAll('.screen-scroll')].find((x) => !x.closest('[inert]') && x.getClientRects().length); return [document.scrollingElement.scrollWidth - innerWidth, c ? c.scrollWidth - c.clientWidth : 0]; }); if (o[0] > 0 || o[1] > 0) note('SIDEWAYS', n, o); }
await r.go('', 900); if (/Scripture Web/.test((await r.where()).title) || (await r.names()).includes('My Web')) { await r.press(/^Back$/, { after: 900, soft: true }); await r.press(/^(Home|Read|Back to Read)$/, { after: 700, soft: true, wait: 900 }); }
await r.press(/^Topics & Doctrines/, { after: 900 }); await r.shot('look-answers');
await r.press(/^(Home|Read|Back to Read)$/, { after: 700 }); await r.press(/^Study Editions/, { after: 900 }); await r.shot('look-studies');
note(r.name, [...new Set(r.errors)].filter((x) => !/404|access control/.test(x)));
await done();
