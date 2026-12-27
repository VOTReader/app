import { reader, check, note, done, sleep } from './lib.mjs';
const T = 'regarding-what-is-an-abomination-to-the-lord';
for (const [engine, build] of [['chromium', 'd'], ['webkit', 'd'], ['chromium', 'main'], ['chromium', 'b']]) {
  const r = await reader({ engine, build, w: 390, h: 780 });
  await r.go('?p=wtlb:' + T + ':1', 2500);
  note('---', r.name, await r.where());
  if (engine === 'chromium' && build === 'd') { note(await r.names()); await r.shot('ans-ab-top'); }
  const open = () => r.page.evaluate((T) => { const f = JSON.parse(localStorage.getItem('vot-answers-fold') || '{}'); return { kept: f[T], openOnPage: [...document.querySelectorAll('.pager-page.is-active .ans-fold, .ans-topic .ans-fold')].filter((e) => !e.hasAttribute('hidden')).length, folds: document.querySelectorAll('.ans-topic .ans-fold').length }; }, T);
  // Contents, the fold switch
  await r.scroll(0);
  await r.press(/Contents/, { within: '.ans-hero' });
  await r.press(/[Ff]old/, { within: '.ans-sheet, .ui-sheet, [role=dialog]' });
  await r.shot('ans-ab-contents');
  await r.page.keyboard.press('Escape'); await sleep(600);
  note('folded', await open(), 'top', await r.top());
  await r.shot('ans-ab-folded');
  await r.press('More');
  await r.press(/Find in this topic/);
  await r.page.waitForSelector('.find-pill-input');
  const seen = [];
  for (const q of ['w', 'wi', 'wic', 'wick', 'wicked', 'wickedn', 'wickedness']) {
    await r.page.fill('.find-pill-input', q); await sleep(700);
    seen.push(q + ':' + (await r.text('.find-pill-count')) + ' ' + JSON.stringify(await open()));
  }
  for (const s of seen) note(s);
  await r.shot('ans-ab-find');
  for (let i = 0; i < 6; i++) { await r.page.keyboard.press('Enter'); await sleep(500); }
  note('after six steps', await open());
  await r.press('Done');
  await sleep(500);
  note('after Done', await open(), 'errors', r.errors);
  await r.close();
}
await done();
