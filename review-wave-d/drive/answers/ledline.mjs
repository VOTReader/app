// The thin gold line beside a passage somebody was sent: is it still there once the topic's details have come in late? args engine build waits fold
import { reader, note, done, sleep, setFold, settle, holdMeta, metaIn } from './kit.mjs';
const [engine = 'chromium', build = 'next', waits = '0,1500', fold = 'off'] = process.argv.slice(2);
const T = 'regarding-what-is-an-abomination-to-the-lord';
const led = (r) => r.page.evaluate(() => [...document.querySelectorAll('.pager-page.is-active [data-led-to]')].map((e) => (e.getAttribute('data-hl-key') || e.tagName).split(':').pop() + (e.closest('[hidden]') ? ' folded' : '') + ' at ' + Math.round(e.getBoundingClientRect().top)).join(', ') || 'none');
for (const wait of waits.split(',').map(Number)) for (const n of ['1', '100']) {
  const r = await reader({ engine, build }); if (fold === 'on') await setFold(r, T, []); const h = wait ? await holdMeta(r) : null; await r.go('?p=wtlb:' + T + ':' + n, wait ? wait : 1800); await settle(r);
  const was = await led(r); if (h) { h.let('ok'); await metaIn(r).catch(() => note('no details')); await sleep(1500); } const now = await led(r);
  note(engine, build, 'fold ' + fold, 'passage ' + n, 'details +' + wait, '| line before:', was, '| after:', now, '| top', await r.top()); await r.shot('answers-ledline-' + build + '-' + n + '-' + wait); await r.close();
}
await done();
