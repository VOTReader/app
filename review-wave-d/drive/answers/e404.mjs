import { reader, note, done, open, settle, sleep } from './kit.mjs';
const [engine = 'chromium', build = 'next', T = 'regarding-the-holy-days-of-god', n = '198'] = process.argv.slice(2);
const r = await reader({ engine, build, w: 390, h: 780 }); r.page.on('response', (q) => { if (q.status() >= 400) note(q.status(), q.url(), 'from', q.request().resourceType()); });
await open(r, T, +n, 1200); await settle(r); await sleep(1500); await r.tapEl('.ans-topic .ans-fig[data-ans=fig]', { into: 'center', after: 900 }); await done();
