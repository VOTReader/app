// a page marked read, opened again at its end, Undo, then read on from its middle: is what he reads kept?
import { reader, check, note, done, sleep, st, goHome, contents, readDown, readCount, mark, undo } from './kit.mjs';
const [engine = 'chromium', build = 'd'] = process.argv.slice(2);
const V = /^Volume Two/, T = 'It Is Time', K = 'v1:volume-two:it-is-time';
const one = async (how) => { const o = ['# ' + how]; try {
  const r = await reader({ engine, build });
  await r.go('', 1200); await contents(r, V, T); await r.press(/It Is Time/); await sleep(1200); await r.scroll(1e6); await sleep(700); await mark(r); o.push('marked ' + JSON.stringify(await st(r, K))); await sleep(1500);
  if (how === 'the app opened again') await r.go('', 2500);
  else if (how === 'Next letter and Previous letter') { await r.press(/^Next letter/, { nth: 1, soft: true }) || await r.press(/^Next letter/); await sleep(1500); await r.press(/^Previous letter/); await sleep(1500); }
  else if (how === 'the same visit') { /* stays */ }
  o.push('back on it ' + JSON.stringify(await st(r, K))); await undo(r); o.push('undone ' + JSON.stringify(await st(r, K)));
  const h = await r.page.evaluate(() => { const c = document.querySelector('.pager-page.is-active .screen-scroll'); return [c.scrollHeight, c.clientHeight]; });
  await r.scroll(1500); await sleep(9000); await r.scroll(2300); await sleep(9000); o.push('read 18 s from the middle ' + JSON.stringify(await st(r, K)));
  o.push('home: ' + await goHome(r)); o.push('contents: ' + JSON.stringify((await contents(r, V, T)).row) + ' ' + JSON.stringify(await st(r, K))); await r.close(); } catch (e) { o.push('THREW ' + e.message.slice(0, 300)); } return o; };
note('=====', engine, build);
const outs = await Promise.all(['the app opened again', 'Next letter and Previous letter', 'the same visit'].map(one)); for (const o of outs) for (const l of o) note(l);
await done();
