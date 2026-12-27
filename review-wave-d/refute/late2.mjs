// the app opened again (a reload) on the letter he was in, the letters' file late: where does it stand?
import { reader, check, note, done, sleep, at } from './kit.mjs';
const [, , engine = 'chromium', build = 'fix', waits = '300,3000', q = '?p=letter:the-wide-path:1'] = process.argv;
for (const w of waits.split(',').map(Number)) {
  const r = await reader({ engine, build });
  await r.go(q, 2500); await sleep(2500); await r.scroll(900); await sleep(2500); const l = await at(r);
  let let_go; const gate = new Promise((k) => { let_go = k; }); let held = 0;
  await r.page.route(/bundle-a-vot|bible-studies/i, async (x) => { held++; await gate; await x.continue().catch(() => {}); });
  await r.page.reload({ waitUntil: 'commit' }); await r.page.waitForSelector('.screen-scroll', { timeout: 20000 }).catch(() => {}); await sleep(w); const t0 = await at(r).catch(() => ({})); let_go(); await sleep(4500); const t1 = await at(r);
  check(Math.abs(t1.top - l.top) < 40, `${build} ${engine} opened again, the file ${w} ms after the page's first frame`, JSON.stringify({ left: [l.title, l.top], held: [held, t0.title, t0.top], opened: [t1.title, t1.top] }));
  await r.close();
}
await done();
