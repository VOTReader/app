// A long page left on its last screen, before its last line: which "Continue" goes back to the line?
import { reader, check, note, done, sleep } from '../lib.mjs';
const [engine, build] = process.argv.slice(2);
const r = await reader({ engine, build, w: 390, h: 780, settings: { showReadingDot: true } });
const line = () => r.page.evaluate(() => { const c = document.querySelector('.pager-page.is-active .screen-scroll') || [...document.querySelectorAll('.screen-scroll')].find((x) => !x.closest('[inert]') && x.getClientRects().length); const b = c.getBoundingClientRect(); const e = c.querySelector('.reading-end'); const out = { top: Math.round(c.scrollTop), end: e ? Math.round(e.getBoundingClientRect().top - b.top) : null, view: Math.round(b.height) }; for (let y = b.top + 220; y < b.bottom; y += 10) { const e = document.elementFromPoint(b.left + b.width / 2, y); const p = e && e.closest('[data-hl-key]'); if (p) { out.line = p.getAttribute('data-hl-key'); break; } } return out; });
const lastScreen = async (path) => { await r.go(path, 1800); await r.page.evaluate(() => { const c = document.querySelector('.pager-page.is-active .screen-scroll') || document.querySelector('.screen-scroll'); const e = c.querySelector('.reading-end'); c.scrollTop += e.getBoundingClientRect().top - c.getBoundingClientRect().top - c.clientHeight + 90; }); await sleep(1100); return line(); };
for (const [what, path, home] of [['Genesis 3', '?p=bible:genesis:3:1', /^Holy Scripture/], ['a long letter', '?p=letter:rebellion-recompense-reformation:1', /^Prophetic Letters/]]) {
  for (const [how, go] of [['Home card', null], ['its place’s Continue card', home], ['the bar’s button on a contents page', 'bar']]) {
    if (go === 'bar' && build === 'main') continue;
    const was = await lastScreen(path);
    await r.press('Home', { after: 500 });
    let got;
    if (go === null) got = await r.press(/^Continue reading/, { soft: true, after: 1300 });
    else if (go === 'bar') { await r.press(/^Topics & Doctrines/, { after: 500 }); got = await r.press(/^Continue reading/, { within: '.top-nav', soft: true, after: 1300 }); }
    else { await r.press(go, { after: 500 }); got = await r.press(/^Continue/, { within: '.screen-scroll', soft: true, after: 1300 }); }
    const now = await line();
    check(now.line === was.line, `${what}, ${how} (${got})`, [was, now]);
  }
}
note([...new Set(r.errors)].filter((e) => !/404/.test(e)));
await done();
