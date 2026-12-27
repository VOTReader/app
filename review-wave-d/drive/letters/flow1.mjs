// Continue, contents and History after: read to the end; Mark as read at the top; Undo; back for a moment; read again
import { reader, check, note, done, sleep, st, goHome, contents, readDown, readCount, mark, undo, pressContinue, together, rowOf } from './kit.mjs';
const [engine = 'chromium', build = 'd', which = '1,2,3'] = process.argv.slice(2);
const L = { path: '?p=letter:three-aspects:0', key: 'v1:volume-two:three-aspects', title: 'As God Is Three Aspects', vol: /^Volume Two/ };
const B = { path: '?p=letter:it-is-time:0', key: 'v1:volume-two:it-is-time', title: 'It Is Time', vol: /^Volume Two/ };
const openFromContents = async (r, X) => { await r.go('', 1200); const c = await contents(r, X.vol, X.title); await r.press(new RegExp(X.title)); await sleep(1200); return c; };
const S = {
  1: async () => { const o = ['# 1 a short letter opened from the contents and read to its end by scrolling']; const r = await reader({ engine, build });
    await openFromContents(r, L); o.push('opened ' + JSON.stringify(await st(r, L.key)));
    const ok = await readDown(r, { until: async () => (await readCount(r, L.key)) > 0, max: 45000 }); o.push((ok ? 'marked itself read ' : 'NOT READ ') + JSON.stringify(await st(r, L.key)));
    await sleep(1500);
    o.push('home: ' + await goHome(r)); o.push('contents: ' + JSON.stringify(await contents(r, L.vol, L.title)));
    // back for a moment
    await r.press(new RegExp(L.title)); await sleep(7000); o.push('opened again for 7 s ' + JSON.stringify(await st(r, L.key)));
    o.push('home: ' + await goHome(r)); o.push('contents: ' + JSON.stringify(await contents(r, L.vol, L.title)) + JSON.stringify(await st(r, L.key)));
    o.push('errors ' + JSON.stringify(r.errors.filter((e) => !/404/.test(e)))); await r.close(); return o; },
  2: async () => { const o = ['# 2 Mark as read at once, then home; back, Undo, home']; const r = await reader({ engine, build });
    await openFromContents(r, B); await sleep(2500); await mark(r); o.push('marked ' + JSON.stringify(await st(r, B.key)));
    o.push('home: ' + await goHome(r)); o.push('contents: ' + JSON.stringify(await contents(r, B.vol, B.title)));
    await r.press(new RegExp(B.title)); await sleep(1200); o.push('opened again ' + JSON.stringify(await st(r, B.key))); await undo(r); o.push('undone ' + JSON.stringify(await st(r, B.key)));
    o.push('home: ' + await goHome(r)); o.push('contents: ' + JSON.stringify(await contents(r, B.vol, B.title)));
    o.push('errors ' + JSON.stringify(r.errors.filter((e) => !/404/.test(e)))); await r.close(); return o; },
  3: async () => { const o = ['# 3 read a third, Mark as read, Undo, leave (nothing new read)']; const r = await reader({ engine, build });
    await openFromContents(r, B); await readDown(r, { ms: 2600, stopAt: 0.3 }); await sleep(4000); o.push('read a part ' + JSON.stringify(await st(r, B.key)));
    const top = await r.top(); await mark(r); await undo(r); o.push('marked and undone ' + JSON.stringify(await st(r, B.key))); await r.scroll(top); await sleep(6500); o.push('6 s later on the same lines ' + JSON.stringify(await st(r, B.key)));
    o.push('home: ' + await goHome(r)); o.push('contents: ' + JSON.stringify(await contents(r, B.vol, B.title)) + JSON.stringify(await st(r, B.key)));
    o.push('errors ' + JSON.stringify(r.errors.filter((e) => !/404/.test(e)))); await r.close(); return o; },
};
note('=====', engine, build);
await together(which.split(',').map((k) => S[k]));
await done();
