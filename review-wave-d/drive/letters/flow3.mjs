// short pages, Bible chapters (Next, then back), a study chapter, quick Next and Back, a page marked by hand and read on
import { reader, check, note, done, sleep, st, goHome, homeSays, contents, readDown, readCount, mark, undo, pressContinue, together, rowOf } from './kit.mjs';
const [engine = 'chromium', build = 'd', which = '9,12,13,17'] = process.argv.slice(2);
const L = { path: '?p=letter:three-aspects:0', key: 'v1:volume-two:three-aspects', title: 'As God Is Three Aspects', vol: /^Volume Two/ };
const B = { path: '?p=letter:it-is-time:0', key: 'v1:volume-two:it-is-time', title: 'It Is Time', vol: /^Volume Two/ };
const openFromContents = async (r, X) => { await r.go('', 1200); const c = await contents(r, X.vol, X.title); await r.press(new RegExp(X.title)); await sleep(1200); return c; };
const err = (r) => 'errors ' + JSON.stringify(r.errors.filter((e) => !/404|ResizeObserver/.test(e)));
const bible = async (r) => { await r.press(/^Holy Scripture/); await sleep(500); return r.page.evaluate(() => { const e = [...document.querySelectorAll('.sty-next')].find((x) => x.getClientRects().length && !x.closest('[inert]')); return e ? e.textContent.trim().replace(/\s+/g, ' ').slice(0, 110) : null; }); };
const S = {
  9: async () => { const o = ['# 9 a chapter that fits the screen (Psalm 117), read; opened again for 6 s by Continue-less way']; const r = await reader({ engine, build }); const K = 'v1:psalms:117';
    await r.go('?p=bible:psalms:117:1', 1000); await sleep(4000); o.push('4 s ' + JSON.stringify(await st(r, K))); for (let i = 0; i < 12 && !(await readCount(r, K)); i++) await sleep(1000); o.push('read ' + JSON.stringify(await st(r, K)));
    o.push('home: ' + await goHome(r)); o.push('Bible page: ' + await bible(r));
    await r.go('?p=bible:psalms:117:1', 6500); o.push('opened again by the link 6 s ' + JSON.stringify(await st(r, K))); o.push('home: ' + await goHome(r)); o.push('Bible page: ' + await bible(r)); o.push(err(r)); await r.close(); return o; },
  12: async () => { const o = ['# 12 Psalm 131 read to its end, Next (2 s), Previous (10 s), home; Next again and home']; const r = await reader({ engine, build }); const K = 'v1:psalms:131';
    await r.go('?p=bible:psalms:131:1', 1000); await readDown(r, { until: async () => (await readCount(r, K)) > 0, max: 30000 }); o.push('read ' + JSON.stringify(await st(r, K)));
    o.push('pressed ' + await r.press(/^Next( chapter)?/, { soft: true })); await sleep(2000); o.push('next ' + JSON.stringify(await st(r, K)));
    o.push('pressed ' + await r.press(/^Previous/, { soft: true })); await sleep(10000); o.push('back ' + JSON.stringify(await st(r, K)));
    o.push('home: ' + await goHome(r)); o.push('Bible page: ' + await bible(r)); o.push(err(r)); await r.close(); return o; },
  13: async () => { const o = ['# 13 a study chapter read a part, then marked, then undone']; const r = await reader({ engine, build }); const K = 'v1:bible-study-purity:purity-ch1';
    await r.go('?p=letter:purity-ch1:0', 1500); await readDown(r, { ms: 2200, stopAt: 0.25 }); await sleep(5000); o.push('read a part ' + JSON.stringify(await st(r, K))); o.push('home: ' + await goHome(r));
    await pressContinue(r); o.push('Continue ' + JSON.stringify(await st(r, K))); await mark(r); o.push('marked ' + JSON.stringify(await st(r, K))); o.push('home: ' + await goHome(r));
    await r.press(/^Study Editions/, { soft: true }); await sleep(500); o.push('Studies page: ' + await r.page.evaluate(() => { const e = [...document.querySelectorAll('.sty-next')].find((x) => x.getClientRects().length && !x.closest('[inert]')); return e ? e.textContent.trim().replace(/\s+/g, ' ').slice(0, 110) : 'none'; }));
    o.push(err(r)); await r.close(); return o; },
  17: async () => { const o = ['# 17 read to its end, at once Next letter and at once back; 12 s at its end; home']; const r = await reader({ engine, build });
    await openFromContents(r, L);
    await readDown(r, { ms: 700 }); await r.page.evaluate(() => document.querySelector('.pager-page.is-active .read-on-btn').scrollIntoView({ block: 'center' })); await sleep(300);
    const at = await r.page.evaluate(() => { const b = document.querySelector('.pager-page.is-active .read-on-btn').getBoundingClientRect(); return { x: b.left + b.width / 2, y: b.top + b.height / 2 }; });
    for (let i = 0; i < 400; i++) { if (await r.page.evaluate(() => !!document.querySelector('.pager-page.is-active .mark-read-undo'))) break; await sleep(60); }
    const t0 = Date.now(); await r.page.touchscreen.tap(at.x, at.y); await r.page.waitForFunction(() => /My People/.test(document.title)); 
    await r.page.goBack().catch(() => {}); await r.page.waitForFunction(() => /Three Aspects/.test(document.title), null, { timeout: 5000 }).catch(() => {}); o.push('there and back in ' + (Date.now() - t0) + ' ms ' + JSON.stringify(await st(r, L.key)));
    await sleep(12000); o.push('12 s later ' + JSON.stringify(await st(r, L.key)));
    o.push('home: ' + await goHome(r)); o.push('contents: ' + JSON.stringify(await contents(r, L.vol, L.title))); o.push(err(r)); await r.close(); return o; },
};
note('=====', engine, build);
await together(which.split(',').map((k) => S[k]));
await done();
