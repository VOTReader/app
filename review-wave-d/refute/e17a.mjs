// leave a page while it still glides to where a search / link put it, by one tap (the Read tab), and Back: does it still land?
import { reader, check, note, done, sleep } from './lib.mjs';
const [, , engine = 'chromium', build = 'd', waits = '150,300,500,800'] = process.argv;
const at = (r) => r.page.evaluate(() => { const c = document.querySelector('.pager-page.is-active .screen-scroll') || [...document.querySelectorAll('.screen-scroll')].find((x) => !x.closest('[inert]') && x.clientHeight > 200); return { top: Math.round(c.scrollTop), max: c.scrollHeight - c.clientHeight, title: document.title.slice(0, 30) }; });
const r = await reader({ engine, build });
await r.go('', 900);
for (const q of ['John 3:36', 'narrow is the way few find']) for (const w of waits.split(',')) {
  await r.page.evaluate(() => { localStorage.setItem('x', '1'); });
  await r.go('', 700);
  await r.press(/^(Home|Read)$/, { soft: true, quiet: true, wait: 700 });
  await r.press(/^Search/, { after: 700 });
  await r.page.keyboard.press('Control+A'); await r.page.keyboard.press('Delete');
  await r.page.keyboard.type(q, { delay: 15 }); await sleep(500); await r.page.keyboard.press('Enter'); await sleep(2600);
  const before = Date.now();
  await r.tapEl('.srch-card', { soft: true, after: 0 });
  await sleep(+w);
  const mid = await at(r);
  await r.press(/^(Home|Read)$/, { soft: true, wait: 800, after: 900, quiet: true });
  const room = await at(r);
  const back = await r.press(/^(Back|Go back|Continue)/, { soft: true, wait: 900, after: 2600 });
  const end = await at(r);
  note(build, engine, q, 'left after', w, JSON.stringify(mid), 'room', room.title, 'by', back, '→', JSON.stringify(end));
}
await r.close(); await done();
