// looks, stays, a friend's link into a letter being read, a page marked at the top and read on
import { reader, check, note, done, sleep, st, goHome, homeSays, contents, readDown, readCount, pressContinue, together, mark, undo } from './kit.mjs';
const [engine = 'chromium', build = 'd', which = '10b,11b,14,15,18'] = process.argv.slice(2);
const B = { key: 'v1:volume-two:it-is-time', title: 'It Is Time', vol: /^Volume Two/ };
const openFromContents = async (r, X) => { await r.go('', 1200); const c = await contents(r, X.vol, X.title); await r.press(new RegExp(X.title)); await sleep(1200); return c; };
const err = (r) => 'errors ' + JSON.stringify(r.errors.filter((e) => !/404|ResizeObserver/.test(e)));
const follow = async (r) => { await r.scroll(700); await sleep(1500); await r.tapEl('.pager-page.is-active .fn-ref', { nth: 0, into: 'center', after: 900 }); const n = await r.press(/^Read chapter/); await sleep(1500); return n; };
const C = 'v1:2corinthians:3';
const S = {
  '10b': async (o) => { o.push('# 10b a look at the chapter for 6 s, Back by the arrow, home'); const r = await reader({ engine, build });
    await openFromContents(r, B); await follow(r); await sleep(6000); const top = await r.top(); o.push('pressed ' + await r.press(/^Back to/)); await sleep(1500); o.push('back ' + JSON.stringify(await st(r, B.key)));
    o.push('home: ' + await goHome(r)); o.push(err(r)); await r.close(); },
  '11b': async (o) => { o.push('# 11b 3 min 12 s on the chapter, home, Continue, read from its top to its end, home'); const r = await reader({ engine, build });
    await openFromContents(r, B); await follow(r); await sleep(192000); o.push('192 s ' + JSON.stringify(await st(r, C))); o.push('home: ' + await goHome(r)); await pressContinue(r); await r.scroll(0);
    const ok = await readDown(r, { ms: 2600, until: async () => (await readCount(r, C)) > 0, max: 90000 }); o.push(ok + ' read ' + JSON.stringify(await st(r, C))); o.push('home: ' + await goHome(r)); await r.press(/^Holy Scripture/); await sleep(500); o.push('Bible page: ' + await r.text('.sty-next')); o.push(err(r)); await r.close(); },
  14: async (o) => { o.push('# 14 a letter at a third; the app closed; a friend\'s link to Psalm 131, read to its end; home'); const r = await reader({ engine, build });
    await openFromContents(r, B); await r.scroll(1200); await sleep(1500); await r.go('?p=bible:psalms:131:1', 1500); o.push('link ' + JSON.stringify(await st(r, 'v1:psalms:131'))); const ok = await readDown(r, { ms: 1500, until: async () => (await readCount(r, 'v1:psalms:131')) > 0, max: 30000 }); o.push(ok + ' read ' + JSON.stringify(await st(r, 'v1:psalms:131')));
    o.push('home: ' + await goHome(r)); await pressContinue(r); o.push('Continue opens ' + JSON.stringify(await st(r, B.key))); o.push(err(r)); await r.close(); },
  15: async (o) => { o.push('# 15 a look at the chapter, Next chapter, 8 s, home; Continue; Back'); const r = await reader({ engine, build });
    await openFromContents(r, B); await follow(r); await sleep(2000); o.push('pressed ' + await r.press(/^Next/)); await sleep(8000); o.push('next ' + JSON.stringify(await st(r, 'v1:2corinthians:4')));
    o.push('home: ' + await goHome(r)); await pressContinue(r); o.push('Continue opens ' + JSON.stringify(await st(r, 'v1:2corinthians:4'))); o.push(err(r)); await r.close(); },
  18: async (o) => { o.push('# 18 marked at the top, a third read on, home; opened again and a third read from the top, home'); const r = await reader({ engine, build });
    await openFromContents(r, B); await mark(r); await r.scroll(0); await readDown(r, { ms: 3000, stopAt: 0.25 }); await sleep(5500); o.push('read on ' + JSON.stringify(await st(r, B.key))); o.push('home: ' + await goHome(r)); o.push('contents: ' + JSON.stringify(await contents(r, B.vol, B.title)));
    await r.press(new RegExp(B.title)); await sleep(1200); o.push('opened at ' + JSON.stringify(await st(r, B.key))); await r.scroll(0); await readDown(r, { ms: 3000, stopAt: 0.25 }); await sleep(5500); o.push('read again ' + JSON.stringify(await st(r, B.key))); o.push('home: ' + await goHome(r)); o.push('contents: ' + JSON.stringify(await contents(r, B.vol, B.title))); o.push(err(r)); await r.close(); },
};
note('=====', engine, build);
const outs = await Promise.all(which.split(',').map(async (k) => { const o = []; try { await S[k](o); } catch (e) { o.push('THREW ' + e.message.slice(0, 400)); } return o; }));
for (const o of outs) for (const l of o) note(l);
await done();
