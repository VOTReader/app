import { reader, note, done, open, settle } from './kit.mjs';
const r = await reader({ engine: 'chromium', build: 'd' }); await open(r, 'regarding-pride', 1, 1500); await settle(r);
note(JSON.stringify(await r.page.evaluate(() => [...document.querySelectorAll('.ans-topic [data-hl-key^="wtlb:regarding-pride:"]')].map((e) => [+e.dataset.hlKey.split(':')[2], Math.round(e.getBoundingClientRect().height), e.textContent.slice(0, 40)]).filter((x) => x[1] > 620).slice(0, 14)))); await done();
