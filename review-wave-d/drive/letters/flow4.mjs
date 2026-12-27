// a chapter opened by a link from the middle of a letter: only looked at; stayed on for 3 minutes; read to its end. What does Continue offer?
import { reader, check, note, done, sleep, st, goHome, homeSays, contents, readDown, readCount, pressContinue, together } from './kit.mjs';
const [engine = 'chromium', build = 'd', which = '10,11'] = process.argv.slice(2);
const B = { key: 'v1:volume-two:it-is-time', title: 'It Is Time', vol: /^Volume Two/ };
const openFromContents = async (r, X) => { await r.go('', 1200); const c = await contents(r, X.vol, X.title); await r.press(new RegExp(X.title)); await sleep(1200); return c; };
const err = (r) => 'errors ' + JSON.stringify(r.errors.filter((e) => !/404|ResizeObserver/.test(e)));
const follow = async (r) => { await r.scroll(700); await sleep(1500); await r.tapEl('.pager-page.is-active .fn-ref', { nth: 0, into: 'center', after: 900 }); const n = await r.press(/^Read chapter/); await sleep(1500); return n; };
const S = {
  10: async () => { const o = ['# 10 letter at a third, "Read chapter" from a note, 6 s, home (no Back)']; const r = await reader({ engine, build });
    await openFromContents(r, B); await follow(r); await sleep(6000); o.push('looking ' + JSON.stringify(await st(r, 'v1:2corinthians:3')));
    o.push('home: ' + await goHome(r)); await r.press(/^Holy Scripture/); await sleep(500); o.push('Bible page: ' + await r.text('.sty-next')); await r.page.goBack(); await sleep(700);
    o.push('home: ' + await homeSays(r)); await pressContinue(r); o.push('Continue opens ' + JSON.stringify(await st(r, B.key))); o.push(err(r)); await r.close(); return o; },
  11: async () => { const o = ['# 11 the same, but 3 min 10 s on the chapter; home; then the chapter read to its end; home']; const r = await reader({ engine, build });
    await openFromContents(r, B); await follow(r);
    const t0 = Date.now(); await sleep(170000); o.push('170 s ' + JSON.stringify(await st(r, 'v1:2corinthians:3'))); await sleep(22000); o.push('192 s ' + JSON.stringify(await st(r, 'v1:2corinthians:3')));
    o.push('home: ' + await goHome(r)); await pressContinue(r); o.push('Continue opens ' + JSON.stringify(await st(r, 'v1:2corinthians:3')));
    await readDown(r, { ms: 1500, until: async () => (await readCount(r, 'v1:2corinthians:3')) > 0, max: 90000 }); o.push('read ' + JSON.stringify(await st(r, 'v1:2corinthians:3')));
    o.push('home: ' + await goHome(r)); await r.press(/^Holy Scripture/); await sleep(500); o.push('Bible page: ' + await r.text('.sty-next')); o.push(err(r)); await r.close(); return o; },
};
note('=====', engine, build);
await together(which.split(',').map((k) => S[k]));
await done();
