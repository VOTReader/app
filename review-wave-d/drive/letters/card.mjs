import { reader, check, note, done, sleep, st } from './kit.mjs';
const [engine = 'chromium', build = 'd', W = '390', H = '780', scale = '1', theme = 'dark', id = 'it-is-time', N = '0'] = process.argv.slice(2);
const r = await reader({ engine, build, w: +W, h: +H, scale: +scale, theme });
await r.go('?p=letter:' + id + ':0', 1800);
const n = await r.page.evaluate(() => document.querySelectorAll('.pager-page.is-active .fn-ref').length); note('numbers', n);
await r.tapEl('.pager-page.is-active .fn-ref', { nth: +N, into: 'center', after: 900 });
note(await r.page.evaluate(() => { const c = document.querySelector('.note-card.open'); return c ? { label: c.getAttribute('aria-label'), text: c.textContent.slice(0, 300), keys: [...c.querySelectorAll('button,a')].map((b) => (b.getAttribute('aria-label') || b.textContent).trim()), rect: (({ top, height, left, width }) => ({ top, height, left, width }))(c.getBoundingClientRect()) } : null; }));
await r.shot('letters-card-' + N);
await done();
