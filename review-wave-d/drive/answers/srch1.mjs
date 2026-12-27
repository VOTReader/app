// is it the held file, or time? let go after 8 s
import { reader, note, done, sleep, holdMeta } from './kit.mjs';
const [build = 'd', engine = 'chromium'] = process.argv.slice(2);
const r = await reader({ engine, build }); const m = await holdMeta(r);
await r.go('?p=wtlb:regarding-pride:1', 1200);
await r.press('Home'); await sleep(300); await r.press('Search'); await sleep(400);
await r.page.fill('input[type=search], .search-input, input[type=text]', 'pride goes before a fall'); await r.page.keyboard.press('Enter');
const st = () => r.page.evaluate(() => ({ scripts: [...document.scripts].map((s) => s.src.split('/').pop().split('?')[0]).filter(Boolean).slice(-9), engine: !!window.VotSearchMini, bible: typeof BOOKS !== 'undefined' && !!BOOKS, ans: typeof ANSWERS !== 'undefined', studies: !!window.BIBLE_STUDIES, vot: typeof VOLUME_ONE !== 'undefined' }));
for (let i = 0; i < 14; i++) { await sleep(700); const n = await r.names(); note(build, i * 0.7, n.length, JSON.stringify(await st())); if (n.length > 14) break; if (i === 9) { m.let(); note('-- let go'); } }
await r.close(); await done();
