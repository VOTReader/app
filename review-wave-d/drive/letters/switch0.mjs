import { reader, note, done, sleep } from './kit.mjs';
const r = await reader({ engine: 'chromium', build: 'd', w: 390, h: 780 });
await r.go('?p=bible:john:3:1', 1800); note((await r.names()).join(' | ')); await r.shot('letters-sw-john');
await r.press(/^More$/); await sleep(500); note((await r.names()).join(' | ')); await r.shot('letters-sw-more'); await r.page.keyboard.press('Escape'); await sleep(500);
await r.go('?p=letter:obey-god:0', 1800); note((await r.names()).slice(0, 14).join(' | ')); await r.press(/^Listen/); await sleep(900); note((await r.names()).join(' | ')); await r.shot('letters-sw-listen');
await done();
