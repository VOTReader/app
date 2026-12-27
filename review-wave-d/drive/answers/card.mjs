import { reader, note, done, sleep, choose, colour } from './kit.mjs';
const T = 'regarding-what-is-an-abomination-to-the-lord';
for (const [engine, build, dpr] of [['chromium', 'd', 1], ['chromium', 'main', 1], ['chromium', 'd', 2.625], ['webkit', 'd', 1], ['webkit', 'd', 3]]) {
  const r = await reader({ engine, build, dpr });
  await r.go('?p=wtlb:' + T + ':66', 2000);
  await choose(r, 'wtlb:' + T + ':66', 5, 60); await colour(r);
  await r.press('Home'); await sleep(300);
  await r.press(/Answers Only God Can Give/); await sleep(700); await r.scroll(100000); await sleep(200);
  await r.press(/Saved answers|Saved/, {}); await sleep(900);
  note(engine, build, dpr, await r.page.evaluate(() => { const c = [...document.querySelectorAll('.screen-scroll')].find((x) => !x.closest('[inert]') && x.getClientRects().length); let e = [...c.querySelectorAll('button')].find((b) => /your ways/.test(b.textContent)); const out = []; while (e && e !== c) { const s = getComputedStyle(e), b = e.getBoundingClientRect(); out.push([e.className, s.overflow, s.borderBottom, s.borderRadius, +b.top.toFixed(2), +b.bottom.toFixed(2), s.maxHeight, s.contentVisibility].join(' | ')); e = e.parentElement; } return out; }));
  await r.page.screenshot({ path: '/tmp/claude-0/s/119878012434/scratchpad/shots/answers-card-' + build + '-' + engine + '-' + dpr + '.png', clip: { x: 0, y: 160, width: 390, height: 230 } });
  await r.close();
}
await done();
