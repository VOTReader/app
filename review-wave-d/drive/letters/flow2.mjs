// more of the same: percentage after Undo; Undo beside the page's own mark; back to the end of a read page; short pages; the app opened again
import { reader, check, note, done, sleep, st, goHome, homeSays, contents, readDown, readCount, mark, undo, pressContinue, together, rowOf } from './kit.mjs';
const [engine = 'chromium', build = 'd', which = '4,6,7,8'] = process.argv.slice(2);
const L = { path: '?p=letter:three-aspects:0', key: 'v1:volume-two:three-aspects', title: 'As God Is Three Aspects', vol: /^Volume Two/ };
const B = { path: '?p=letter:it-is-time:0', key: 'v1:volume-two:it-is-time', title: 'It Is Time', vol: /^Volume Two/ };
const openFromContents = async (r, X) => { await r.go('', 1200); const c = await contents(r, X.vol, X.title); await r.press(new RegExp(X.title)); await sleep(1200); return c; };
const err = (r) => 'errors ' + JSON.stringify(r.errors.filter((e) => !/404|ResizeObserver/.test(e)));
const readOn = async (r) => { await r.tapEl('.pager-page.is-active .read-on-btn', { into: 'center', after: 1300 }); };
const S = {
  // a letter of two paragraphs: the first is read for long; Mark as read, Undo, back to the same lines: the percentage?
  4: async () => { const o = ['# 4 first paragraph read (all of it credited), Mark as read, Undo, back to the same lines for 8 s, home']; const r = await reader({ engine, build });
    await openFromContents(r, L); await sleep(9000); o.push('read a part ' + JSON.stringify(await st(r, L.key)));
    await mark(r); await undo(r); await r.scroll(0); o.push('marked and undone ' + JSON.stringify(await st(r, L.key))); await sleep(8000); o.push('8 s later at the top ' + JSON.stringify(await st(r, L.key)));
    o.push('home: ' + await goHome(r)); o.push('contents: ' + JSON.stringify(await contents(r, L.vol, L.title)) + JSON.stringify(await st(r, L.key))); o.push(err(r)); await r.close(); return o; },
  // read whole, marked by hand just before the page would mark itself; Undo at once; does the page mark itself again?
  6: async () => { const o = ['# 6 read whole, marked by hand just before the page would, Undo at once: does it stay not read?']; const r = await reader({ engine, build });
    await openFromContents(r, L); await readDown(r, { ms: 2500 }); const t = Date.now(); o.push('at the end ' + JSON.stringify(await st(r, L.key)));
    if (!(await readCount(r, L.key))) { await mark(r); o.push('marked ' + JSON.stringify(await st(r, L.key))); await undo(r); o.push('undone ' + JSON.stringify(await st(r, L.key))); for (let i = 0; i < 20; i++) { await sleep(1000); if (await readCount(r, L.key)) { o.push('READ AGAIN by itself ' + (i + 1) + ' s after Undo'); break; } } }
    o.push('end ' + JSON.stringify(await st(r, L.key))); o.push('home: ' + await goHome(r)); o.push(err(r)); await r.close(); return o; },
  // read to its end, Next letter, Back to it (at its end) for 12 s, home
  7: async () => { const o = ['# 7 read to its end, Next letter for 2 s, Back to it for 12 s, home']; const r = await reader({ engine, build });
    await openFromContents(r, L); await readDown(r, { until: async () => (await readCount(r, L.key)) > 0, max: 45000 }); await readOn(r); o.push('next ' + JSON.stringify(await st(r, L.key))); await sleep(1500);
    const n = await r.press(/^Previous letter/, { soft: true }); o.push('pressed ' + n); await sleep(12000); o.push('back 12 s ' + JSON.stringify(await st(r, L.key)));
    o.push('home: ' + await goHome(r)); o.push('contents: ' + JSON.stringify(await contents(r, L.vol, L.title)) + JSON.stringify(await st(r, L.key))); o.push(err(r)); await r.close(); return o; },
  // read to its end, the app closed and opened on it again for 12 s, home
  8: async () => { const o = ['# 8 read to its end, the app opened again on it for 12 s, home']; const r = await reader({ engine, build });
    await openFromContents(r, L); await readDown(r, { until: async () => (await readCount(r, L.key)) > 0, max: 45000 }); await sleep(1500); await r.go('', 12000); o.push('opened again ' + JSON.stringify(await st(r, L.key)));
    o.push('home: ' + await goHome(r)); o.push('contents: ' + JSON.stringify(await contents(r, L.vol, L.title)) + JSON.stringify(await st(r, L.key))); o.push(err(r)); await r.close(); return o; },
};
note('=====', engine, build);
await together(which.split(',').map((k) => S[k]));
await done();
