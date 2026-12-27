// A topic opened from Search: what does its Back say, before and after "Done", with Fold on and off, and where does it go?
import { reader, check, note, done, sleep } from './lib.mjs';
const [engine, build, fold = 'fold'] = process.argv.slice(2);
const T = 'regarding-what-is-an-abomination-to-the-lord';
const r = await reader({ engine, build, w: 390, h: 780 });
const back = async () => (await r.names()).filter((n) => /^Back/.test(n)).slice(0, 3);
if (fold === 'fold') {
  await r.go('?p=wtlb:' + T + ':1', 2500); await r.scroll(0);
  await r.press(/Contents/, { within: '.ans-hero' }); await r.press(/[Ff]old/, { within: '[role=dialog]' }); await r.page.keyboard.press('Escape'); await sleep(500);
} else if (fold === 'home') await r.go('', 700);
else { await r.go('?p=letter:the-wide-path:1', 1200); }
await r.press('Search'); await sleep(600);
await r.page.locator('input[type=search], .search-input, input').first().fill('homosexuality abomination'); await r.page.keyboard.press('Enter'); await sleep(2200);
note('results', (await r.where()).title, 'back', await back());
await r.press(/^Regarding What is an Abomination/, { after: 2500, wait: 25000, within: '.screen-scroll' });
note('topic', (await r.where()).title, 'back', await back());
const d = await r.press(/^Done$/, { soft: true, wait: 1200, after: 900 });
note('after', d, 'back', await back());
const b = await r.press(/^Back/, { after: 1000 });
note('pressed', b, '→', (await r.where()).title, 'back', await back());
await done();
