// Go to: what is typed, the rows, the card Enter opens
import { reader, check, note, done, sleep, fromHome, goTo, goRows, card, line, cardUp } from './kit.mjs';
const [, , engine = 'chromium', build = 'd', part = '0', w = '390', h = '780'] = process.argv;
const qs = [['gen 1:28-40', 'jude 1:20-30', 'ps 119:170-180', 'obadiah 5', 'obadiah 1:5-6', 'John 3', 'john 3:16-18', 'John 3:35-4:2', 'jude 5'],
  ['love', 'zzzz', '3:16', 'john 3:99', 'gen 60', 'philemon 6-9', 'psalm 23', 'matt 28:18-30', 'sermon on the mount'],
  ['3 john 5-20', 'rev 22:20-25', 'John 3-4', 'gen 1:0', 'john 3:18-16', '1 cor 13', 'song 2:4', 'acts 7:55-8:1', 'mat 1:22,23']][+part];
const r = await reader({ engine, build, w: +w, h: +h });
await fromHome(r);
for (const q of qs) {
  await goTo(r, q, { pick: false }); await sleep(250); const g = await goRows(r);
  await r.page.keyboard.press('Enter'); await sleep(1100);
  const open = await r.page.evaluate(() => !!document.querySelector('.sw-goto-input')); const c = await card(r);
  note(q.padEnd(20), '→', c.title || '-', '|', c.v || '', open ? '| the box is still open, hint: ' + g.hint : '', '| rows:', g.rows.map((x) => x.slice(0, 44)));
  if (open) { await r.shot('webb-g1-' + q.replace(/\W+/g, '-')); await r.page.keyboard.press('Escape'); await sleep(400); }
  await r.press('Close', { within: '.sw-panel', soft: true, wait: 300, after: 500 });
}
note('errors', r.errors);
await done();
