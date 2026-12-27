// The topic is kept folded and its details come late, by every way in. The line he has at 300 px before they come: is it still drawn after, and where? args engine build scale waits ways
import { reader, check, note, done, sleep, setFold, settle, holdMeta, metaIn, lineAt, plant, toAnswers } from './kit.mjs';
const [engine = 'chromium', build = 'next', scale = '1', waits = '1500,6000', ways = 'share,saved,yours,hand,back'] = process.argv.slice(2);
const T = 'regarding-what-is-an-abomination-to-the-lord';
const spot = (r, l) => r.page.evaluate(({ key, at }) => {
  const p = [...document.querySelectorAll('.pager-page.is-active [data-hl-key="' + key + '"]:not([role=button])')][0]; if (!p) return { gone: true };
  const w = document.createTreeWalker(p, 4); let left = at, n; for (n = w.nextNode(); n && left >= n.data.length; n = w.nextNode()) left -= n.data.length;
  const R = document.createRange(); let y = null; if (n) { R.setStart(n, left); R.setEnd(n, left + 1); y = Math.round(R.getBoundingClientRect().top); }
  return { y, hidden: !!p.closest('[hidden]'), open: [...document.querySelectorAll('.pager-page.is-active .ans-fold')].map((f, i) => (f.hasAttribute('hidden') ? '' : i)).filter((x) => x !== '').join(',') };
}, l);
/** The passage he was led to: on his screen, drawn, clear of the head? */
const landed = (r, n) => r.page.evaluate((k) => { const p = [...document.querySelectorAll('.pager-page.is-active [data-hl-key="' + k + '"]:not([role=button])')][0]; if (!p) return { gone: true }; const b = p.getBoundingClientRect(), rh = document.querySelector('.ans-runhead:not(.is-hidden)'); return { top: Math.round(b.top), bottom: Math.round(b.bottom), hidden: !!p.closest('[hidden]'), head: rh ? Math.round(rh.getBoundingClientRect().bottom) : 66, line: p.hasAttribute('data-led-to'), h: innerHeight }; }, 'wtlb:' + T + ':' + n);
async function late(r, h, wait, what, n = '') {
  await sleep(wait); const was = await lineAt(r, 300); h.let('ok'); await metaIn(r).catch(() => note('no details')); await sleep(1800); await settle(r); await sleep(300);
  if (n) { const p = await landed(r, n); check(!p.gone && !p.hidden && p.top < p.h - 60 && p.bottom > p.head + 20, [engine, scale, what, 'details +' + wait, 'the passage itself'].join(' '), JSON.stringify(p)); if (!was) return; }
  const now = was && await spot(r, was); check(now && !now.hidden && !now.gone && Math.abs(now.y - was.y) <= 40, [engine, scale, what, 'details +' + wait].join(' '), [was && was.key.split(':').pop(), was && was.y, '>', now && now.y, now && now.hidden ? 'FOLDED AWAY' : '', 'open: ' + (now && now.open)].join(' '));
}
for (const wait of waits.split(',').map(Number)) {
  if (ways.includes('share')) for (const n of ['1', '2', '37', '100', '170']) { const r = await reader({ engine, build, scale: +scale }); await setFold(r, T, []); const h = await holdMeta(r); await r.go('?p=wtlb:' + T + ':' + n, 0); await late(r, h, wait, 'shared passage ' + n, n); await r.close(); }
  if (ways.includes('saved')) {
    const r = await reader({ engine, build, scale: +scale }); await r.go('?p=wtlb:' + T + ':100', 1500);
    note(await plant(r, [{ key: 'wtlb:' + T + ':100', words: await r.page.evaluate((k) => document.querySelector('.pager-page.is-active [data-hl-key="' + k + '"]').textContent.slice(4, 40), 'wtlb:' + T + ':100') }])); await sleep(800);
    await setFold(r, T, []); const h = await holdMeta(r); await r.go('', 1200);
    await toAnswers(r, /^Saved answers/); await sleep(700); if (!await r.tapEl('.ans-saved-row .ans-hit', { after: 0, soft: true })) note('no saved row', (await r.names()).slice(0, 12).join(' | ')); await late(r, h, wait, 'saved answer', '100'); await r.close();
  }
  if (ways.includes('yours')) {
    const r = await reader({ engine, build, scale: +scale }); await r.go('?p=wtlb:' + T + ':100', 1500);
    await plant(r, [{ key: 'wtlb:' + T + ':100', words: await r.page.evaluate((k) => document.querySelector('.pager-page.is-active [data-hl-key="' + k + '"]').textContent.slice(4, 40), 'wtlb:' + T + ':100') }]); await sleep(800);
    await setFold(r, T, []); const h = await holdMeta(r); await r.go('', 1200); await r.press('Home', { soft: true, wait: 3000 }); await sleep(400);
    await r.press(/^Yours/, { soft: true, after: 800 }); await r.press(/^Highlights/, { soft: true, after: 900 });
    const row = await r.page.evaluate((w) => { const e = [...document.querySelectorAll('button, a, [role=button]')].filter((x) => x.getClientRects().length && !x.closest('[inert]') && x.textContent.includes(w)).pop(); if (!e) return null; e.click(); return e.textContent.trim().slice(0, 50); }, 'What is an Abomination');
    if (!row) note('no row of Yours', (await r.names()).slice(0, 20).join(' | ')); await late(r, h, wait, 'a row of Yours', '100'); await r.close();
  }
  if (ways.includes('hand')) {
    const r = await reader({ engine, build, scale: +scale }); await setFold(r, T, []); const h = await holdMeta(r); await r.go('?p=wtlb:' + T + ':0', 1300);
    for (let i = 0; i < 6; i++) { await r.page.evaluate(() => { const c = document.querySelector('.pager-page.is-active .screen-scroll'); c.dispatchEvent(new Event('pointerdown', { bubbles: true })); c.scrollTop += 700; }); await sleep(120); }
    await late(r, h, wait, 'scrolled by hand while waiting'); await r.close();
  }
  if (ways.includes('back')) {
    const r = await reader({ engine, build, scale: +scale }); await setFold(r, T, [4]); await r.go('?p=wtlb:' + T + ':0', 1500);
    await r.page.evaluate(() => { const c = document.querySelector('.pager-page.is-active .screen-scroll'); const f = document.querySelectorAll('.pager-page.is-active .ans-fold')[4]; c.scrollTop += f.getBoundingClientRect().top + 200; }); await sleep(900);
    const at = await lineAt(r, 300); const h = await holdMeta(r); await r.go('', 300); await late(r, h, wait, 'the app opened again where he was (' + (at && at.key.split(':').pop()) + ')'); await r.close();
  }
}
await done();
