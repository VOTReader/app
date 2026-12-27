// a page of each kind left on its last screen: Home's Continue, the kind's own card, the bar's button: each opens where he left it?
import { reader, check, note, done, sleep, at } from './kit.mjs';
const [, , engine = 'chromium', build = 'fix', part = 'a'] = process.argv;
const qs = part === 'a' ? ['?p=wtlb:envy:0', '?p=wtlb:regarding-pride:1', '?p=letter:purity-ch1:0'] : ['?p=study:matthew-5:1', '?p=bible:genesis:3:1', '?p=letter:three-aspects:0'];
for (const q of qs) {
  const r = await reader({ engine, build, settings: { showReadingDot: true } }); await r.go(q, 2500); const m = await at(r); await r.scroll(m.max - 25); await sleep(1500); const l = await at(r); const home = async () => { await r.press(/^(Home|Read)$/, { soft: true, wait: 1500, after: 1000, quiet: true }); };
  await home(); const says = await r.page.evaluate(() => (document.querySelector('.home-half.home-now') || {}).textContent); await r.tapEl('.home-half.home-now', { soft: true, after: 2000 }); const a = await at(r);
  await home(); await r.press(/^(Prophetic Letters|Holy Scripture)/, { after: 1200 }); const c = await r.page.evaluate(() => { const e = [...document.querySelectorAll('.sty-next')].find((x) => x.getClientRects().length); return e && e.textContent.trim().slice(0, 40); }); let b = {}; const btn = await r.page.evaluate(() => [...document.querySelectorAll('.reading-dot-nav')].filter((x) => x.getClientRects().length && !x.closest('[inert]')).map((x) => x.getAttribute('aria-label'))[0]); await r.tapEl('.reading-dot-nav', { soft: true, after: 2000 }); b = await at(r);
  check(Math.abs(a.top - l.top) < 30 && Math.abs(b.top - l.top) < 30, `${build} ${engine} ${q}`, JSON.stringify({ left: l.top + ' of ' + l.max, home: [says, a.title, a.top], button: [btn, b.title, b.top] })); await r.close();
}
await done();
