// the note card's door: a note on several verses, on several passages
import { reader, check, note, done, sleep, card, line, webUp, cardUp, leaveWeb } from './kit.mjs';
const [, , engine = 'chromium', build = 'd', which = 'a,b,c'] = process.argv;
const cases = { a: ['?p=letter:a-word-of-warning:1', '1', null, 'Revelation 22:18-19'], b: ['?p=letter:to-whom-does-the-kingdom-of-heaven-belong:1', '3', 'Ezekiel 18:20', 'Ezekiel 18:20'],
  c: ['?p=letter:remember-the-sabbath-and-your-god-and-he-shall-remember-you:1', '16', '1 John 3:22-24', '1 John 3:22-24'] };
for (const c of which.split(',')) {
  const [q, n, pickOf, want] = cases[c];
  const r = await reader({ engine, build });
  await r.go(q, 1600);
  const at = await r.page.evaluate((n) => { const e = [...(document.querySelector('.pager-page.is-active') || document).querySelectorAll('.fn-ref, [data-fn], sup button, button.fn')].find((x) => x.textContent.trim().replace(/\D/g, '') === n); if (!e) return null; e.scrollIntoView({ block: 'center', behavior: 'instant' }); const b = e.getBoundingClientRect(); return { x: b.left + b.width / 2, y: b.top + b.height / 2 }; }, n);
  if (!at) { note(c, 'no note', n, await r.page.evaluate(() => [...document.querySelectorAll('sup')].slice(0, 6).map((e) => e.outerHTML.slice(0, 120)))); await r.close(); continue; }
  const top0 = await r.top();
  await r.page.touchscreen.tap(at.x, at.y); await sleep(900);
  note(c, 'the card:', (await r.names()).slice(-10)); await r.shot('webb-d10-' + c);
  await r.press(/^Scripture Web/, { after: 500 });
  if (pickOf) { note('   picks', (await r.names()).slice(-10)); await r.press(pickOf, { within: '.note-card-picks', after: 300 }); }
  await webUp(r, 200); await cardUp(r, 500);
  const k = await card(r); check(k.title === want, `${build} ${engine} ${want}`, line(k));
  const b = await leaveWeb(r); await sleep(600);
  note('   Back x' + b, (await r.where()).title, 'page', top0, '→', await r.top(), '| note card open again:', await r.page.evaluate(() => { const e = document.querySelector('.note-card'); return !!e && !!e.getClientRects().length; })); await r.shot('webb-d10-back-' + c);
  if (r.errors.length) note('errors', r.errors.slice(0, 2));
  await r.close();
}
await done();
