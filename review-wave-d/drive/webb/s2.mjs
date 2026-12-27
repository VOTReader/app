// a whole path sent: names, versions, words
import { reader, check, note, done, sleep, fromHome, goTo, card, line, rows, cardUp, share, row } from './kit.mjs';
const [, , engine = 'chromium', build = 'd', trs = 'orig,rnkjv', w = '390', h = '780'] = process.argv;
for (const tr of trs.split(',')) {
  const r = await reader({ engine, build, w: +w, h: +h, settings: { translation: tr } });
  await fromHome(r);
  for (const q of ['John 3:16-18', 'John 3:35-4:2', 'Psalm 23:1-2', 'Genesis 1', 'Romans 16:25-26', 'Isaiah 7:14']) { await goTo(r, q, { after: 900 }); }
  await cardUp(r);
  await row(r, build === 'main' ? 'Matthew 1:22' : 'Matthew 1:22-23');
  note(tr, line(await card(r)));
  await r.press(/^Your path, /, { within: '.sw-panel', after: 700 });
  await r.shot('webb-s2-path-' + tr);
  note('stops', await r.page.evaluate(() => [...document.querySelectorAll('.sw-stops > .sw-vr')].map((e) => e.querySelector('.sw-vr-ref').textContent + ' · ' + (e.querySelector('.sw-vr-text') || { textContent: '' }).textContent.slice(0, 40))));
  await r.page.evaluate(() => { window.__shared = []; });
  await r.press('Share this path', { within: '.sw-panel', after: 500 });
  note('sent\n' + await r.page.evaluate(() => window.__shared.map((s) => s.text || JSON.stringify(s)).join('\n----\n')));
  note('errors', r.errors);
  await r.close();
}
await done();
