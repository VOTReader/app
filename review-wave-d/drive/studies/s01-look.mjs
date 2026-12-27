import { reader, check, note, done, sleep } from '../lib.mjs';
for (const engine of ['chromium', 'webkit']) {
  const r = await reader({ engine, w: 390, h: 780 });
  await r.go('?p=study:matthew-16:1', 1500);
  note(engine, await r.where(), 'top', await r.top());
  note(await r.names());
  await r.shot('studies-m16-end-top');
  await r.scroll(100000); await sleep(400);
  await r.shot('studies-m16-end-bottom');
  note('panel keys', await r.page.evaluate(() => [...document.querySelectorAll('.pager-page.is-active [data-hl-also]')].map((e) => e.getAttribute('data-hl-key') + ' also ' + e.getAttribute('data-hl-also') + ' :: ' + e.textContent.slice(0, 60))));
  note('errors', r.errors);
  await r.close();
}
await done();
