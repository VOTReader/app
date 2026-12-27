// Saved answers with marks in two topics, a picture whole
import { reader, check, note, done, sleep, open, choose, colour, toAnswers } from './kit.mjs';
const [engine = 'chromium', build = 'fix', w = '390', scale = '1', theme = 'dark'] = process.argv.slice(2);
const r = await reader({ engine, build, w: +w, scale: +scale, theme });
await open(r, 'regarding-pride', 22, 900); await choose(r, 'wtlb:regarding-pride:22', 0, 60); await colour(r); await sleep(300);
await open(r, 'regarding-pride', 54, 900); await choose(r, 'wtlb:regarding-pride:54', 0, 50); await colour(r); await sleep(300);
await open(r, 'regarding-obedience', 3, 900); await choose(r, 'wtlb:regarding-obedience:3', 0, 40); await colour(r); await sleep(300);
await toAnswers(r); await r.press(/^Saved/, { quiet: true, after: 1200 });
const lines = await r.page.evaluate(() => [...document.querySelectorAll('.ans-saved .ans-card, .ans-saved-card, [class*="saved"] [class*="card"], [class*="saved"] li')].map((e) => { const c = getComputedStyle(e); return e.className + ' | ' + ['Top', 'Right', 'Bottom', 'Left'].map((s) => c['border' + s + 'Width'] + ' ' + c['border' + s + 'Style']).join(', '); }));
note(await r.where(), lines.slice(0, 8)); await r.shot('b12-saved' + (theme === 'dark' ? '' : '-light')); await done();
