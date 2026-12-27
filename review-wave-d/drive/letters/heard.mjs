// a recording ending while a page is read: another letter's, this one's, the same letter's other copy
import { reader, check, note, done, sleep, st, goHome, homeSays, contents, rowOf, readDown, readCount, pressContinue, mark, undo } from './kit.mjs';
const [engine = 'chromium', build = 'd', which = 'a,b,c,t'] = process.argv.slice(2);
const B = { key: 'v1:volume-two:it-is-time', title: 'It Is Time', vol: /^Volume Two/ };
const openFromContents = async (r, X) => { await r.go('', 1200); const c = await contents(r, X.vol, X.title); await r.press(new RegExp(X.title)); await sleep(1200); return c; };
const heard = (r, v, id, n) => r.page.evaluate(([v, id, n]) => { window.__votAudioListened(v, id, n); return { claimed: window.__readClaimed || null, meta: window.__readTrackerMeta }; }, [v, id, n]);
const err = (r) => 'errors ' + JSON.stringify(r.errors.filter((e) => !/404|ResizeObserver/.test(e)));
const S = {
  a: async (o) => { o.push('# a marked by hand at the top, read on; the recording of ANOTHER letter ends; read on; leave'); const r = await reader({ engine, build });
    await openFromContents(r, B); await mark(r); await r.scroll(0); await sleep(3000); o.push('other ends ' + JSON.stringify(await heard(r, 'two', 'the-wide-path'))); await readDown(r, { ms: 3000, stopAt: 0.25 }); await sleep(5500);
    o.push('leaving ' + JSON.stringify(await st(r, B.key))); o.push('home: ' + await goHome(r)); o.push('contents: ' + JSON.stringify(await contents(r, B.vol, B.title)) + JSON.stringify(await st(r, B.key))); o.push(err(r)); await r.close(); },
  b: async (o) => { o.push('# b not marked, a part read; the recording of ANOTHER letter ends; read on; leave: the part stays kept'); const r = await reader({ engine, build });
    await openFromContents(r, B); await readDown(r, { ms: 2500, stopAt: 0.2 }); await sleep(4000); o.push('part ' + JSON.stringify(await st(r, B.key))); o.push('other ends ' + JSON.stringify(await heard(r, 'two', 'the-wide-path'))); await readDown(r, { ms: 3000, stopAt: 0.35 }); await sleep(6000);
    o.push('leaving ' + JSON.stringify(await st(r, B.key))); o.push('home: ' + await goHome(r)); o.push('contents: ' + JSON.stringify(await contents(r, B.vol, B.title)) + JSON.stringify(await st(r, B.key))); o.push(err(r)); await r.close(); },
  c: async (o) => { o.push('# c a part read; THIS letter\'s recording ends; read on; the queue goes on (page stays); leave'); const r = await reader({ engine, build });
    await openFromContents(r, B); await readDown(r, { ms: 2500, stopAt: 0.2 }); await sleep(4000); o.push('part ' + JSON.stringify(await st(r, B.key))); o.push('this ends ' + JSON.stringify(await heard(r, 'two', 'it-is-time'))); await sleep(600); o.push('after ' + JSON.stringify(await st(r, B.key)) + ' row: ' + await r.text('.pager-page.is-active .mark-read-row')); await readDown(r, { ms: 3000, stopAt: 0.35 }); await sleep(5500);
    o.push('leaving ' + JSON.stringify(await st(r, B.key))); o.push('home: ' + await goHome(r)); o.push('contents: ' + JSON.stringify(await contents(r, B.vol, B.title)) + JSON.stringify(await st(r, B.key))); o.push(err(r)); await r.close(); },
  t: async (o) => { o.push('# t the Holy Days copy of a letter is read a part; the recording of the Volume copy ends; read on; leave'); const r = await reader({ engine, build }); const H = 'v1:holy-days:keep-the-passover', V = 'v1:volume-three:keep-the-passover';
    await r.go('', 1200); await contents(r, /^Regarding The Holy Days/, 'Keep The Passover').then((c) => o.push('contents ' + JSON.stringify(c))); await r.press(/Keep The Passover/); await sleep(1500); o.push('open ' + JSON.stringify(await st(r, H)) + JSON.stringify(await r.page.evaluate(() => window.__readTrackerMeta)));
    await readDown(r, { ms: 2500, stopAt: 0.25 }); await sleep(4500); o.push('part ' + JSON.stringify(await st(r, H))); o.push('heard ' + JSON.stringify(await heard(r, 'three', 'keep-the-passover'))); await sleep(600); o.push('after ' + JSON.stringify(await st(r, H)) + ' volume copy ' + await readCount(r, V) + ' row: ' + await r.text('.pager-page.is-active .mark-read-row')); await readDown(r, { ms: 3000, stopAt: 0.45 }); await sleep(5500);
    o.push('leaving ' + JSON.stringify(await st(r, H))); o.push('home: ' + await goHome(r)); o.push('contents: ' + JSON.stringify(await contents(r, /^Regarding The Holy Days/, 'Keep The Passover')) + JSON.stringify(await st(r, H))); o.push(err(r)); await r.close(); },
};
note('=====', engine, build);
const outs = await Promise.all(which.split(',').map(async (k) => { const o = []; try { await S[k](o); } catch (e) { o.push('THREW ' + e.message.slice(0, 500)); } return o; }));
for (const o of outs) for (const l of o) note(l);
await done();
