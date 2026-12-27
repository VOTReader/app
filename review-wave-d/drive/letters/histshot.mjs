// what Home, the contents and the History show after a letter read, one part-read, one looked at from it, one marked and undone
import { reader, check, note, done, sleep, st, goHome, contents, readDown, readCount, mark, undo } from './kit.mjs';
const [engine = 'chromium', build = 'd', theme = 'dark', w = '390', scale = '1'] = process.argv.slice(2);
const r = await reader({ engine, build, theme, w: +w, scale: +scale });
const V = /^Volume Two/;
await r.go('', 1200); await contents(r, V, 'As God Is Three Aspects'); await r.press(/As God Is Three Aspects/); await sleep(1200);
await readDown(r, { until: async () => (await readCount(r, 'v1:volume-two:three-aspects')) > 0, max: 60000 }); note(await st(r, 'v1:volume-two:three-aspects'));
await goHome(r); await contents(r, V, 'The True Baptism'); await r.press(/The True Baptism/); await sleep(1200); await mark(r); await undo(r);
await goHome(r); await contents(r, V, 'It Is Time'); await r.press(/It Is Time/); await sleep(1200); await readDown(r, { ms: 3000, stopAt: 0.25 }); await sleep(5500);
await r.tapEl('.pager-page.is-active .fn-ref', { nth: 4, into: 'center', after: 1200 }); note('pressed', await r.press(/^Read chapter/)); await sleep(3500);
note(await st(r, 'v1:volume-two:it-is-time')); note('home', await goHome(r)); await r.shot('letters-h-home');
note(await contents(r, V, 'It Is Time')); await r.shot('letters-h-contents');
await goHome(r); await r.press(/^Yours/); await sleep(700); await r.press(/^See all history/); await sleep(1200); await r.shot('letters-h-history');
note(await r.page.evaluate(() => [...document.querySelectorAll('.history-entry-card')].filter((e) => e.getClientRects().length).map((e) => e.textContent.trim().replace(/\s+/g, ' ').slice(0, 120))));
note('errors', r.errors.filter((e) => !/404|ResizeObserver/.test(e)));
await done();
