import { reader, note, done } from './kit.mjs';
const r = await reader({ engine: 'chromium', build: 'fix' });
for (const id of ['god-speaks-regarding-those-who-take-his-name-in-vain','woe-to-those-who','i-am-calling-you-out','regarding-what-is-an-abomination-to-the-lord','regarding-the-day-of-the-lord','regarding-the-churches-of-men','regarding-the-holidays-of-men','regarding-pride']) {
  await r.go('?p=wtlb:' + id + ':0', 1500);
  note(id, await r.page.evaluate(() => [document.querySelectorAll('.pager-page.is-active .ans-reading').length + ' texts', [...document.querySelectorAll('.pager-page.is-active [data-ans-sec]')].map((h) => h.textContent.trim().slice(0, 18)).slice(-2)]));
}
await done();
