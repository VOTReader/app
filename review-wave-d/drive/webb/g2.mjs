// more ways a reader writes a place into Go to
import { reader, check, note, done, sleep, card, cardUp, fromHome, goTo, goRows } from './kit.mjs';
const [, , engine = 'chromium', build = 'd', qs = 'john 3:35 - 4:2;John 3:16–18;jn 3.16;1cor 13:4-7;first john 4:9;ps 23;Psalm 3:0;matt 28:19,20;rev 22:21-25;mal 4:5-matt 1:2;philemon 6;3 john 14-20;john 3:18-16'] = process.argv;
const r = await reader({ engine, build });
await fromHome(r);
for (const q of qs.split(';')) {
  await goTo(r, q, { pick: false }); await sleep(250); const rows = await goRows(r);
  await r.page.keyboard.press('Enter'); await sleep(900); const c = await card(r);
  note(JSON.stringify(q).padEnd(24), 'rows', rows.rows.map((x) => x.slice(0, 40)).slice(0, 3), rows.hint ? '| ' + rows.hint.slice(0, 80) : '', '→', c.title, c.v);
  if (await r.page.evaluate(() => !!document.querySelector('.sw-goto-input'))) { await r.page.keyboard.press('Escape'); await sleep(400); }
}
if (r.errors.length) note('errors', r.errors.slice(0, 3));
await done();
