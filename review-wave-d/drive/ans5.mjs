// Fold on, one section opened by hand; "Find in this topic" steps through places in several sections, Done, reload: which sections stand open?
import { reader, check, note, done, sleep } from './lib.mjs';
const [engine, build, theme = 'dark', id = 'regarding-what-is-an-abomination-to-the-lord', word = 'abomination'] = process.argv.slice(2);
const r = await reader({ engine, build, w: 390, h: 780, theme });
const open = () => r.page.evaluate(() => { const p = document.querySelector('.pager-page.is-active') || document; return [...p.querySelectorAll('.ans-fold')].flatMap((f, k) => (f.hasAttribute('hidden') ? [] : [k])); });
const cur = () => r.page.evaluate(() => { const h = CSS.highlights && CSS.highlights.get('vot-find-current'); const g = h && [...h][0]; const b = g && g.getBoundingClientRect(); return { y: b ? Math.round(b.top) : null, n: (document.querySelector('.find-pill-count') || {}).textContent }; });
await r.go('?p=wtlb:' + id + ':1', 2500);
await r.page.evaluate(() => { const s = [...document.querySelectorAll('input[role="switch"], [role="switch"]')].find((x) => /fold/i.test((x.closest('label') || x).textContent || x.getAttribute('aria-label') || '')); if (s) s.click(); });
await sleep(700);
let o = await open();
if (!(await r.page.evaluate(() => document.querySelectorAll('.ans-fold').length))) { await r.press(/Contents/, { after: 900, soft: true }); await r.press(/^Fold/, { soft: true, after: 900 }); await r.press(/^(Close|Done)/, { soft: true, wait: 700, after: 600 }); o = await open(); }
note('folded:', await r.page.evaluate(() => document.querySelectorAll('.ans-fold').length), 'open', o);
await r.press(/^Show \d+ passage/, { nth: 1, after: 700 }); const own = await open(); note('opened by hand', own);
await r.press(/^(More|Menu|Quick settings)/, { after: 600 }); await r.press(/^Find in this topic/, { after: 600 });
await r.page.locator('.find-pill-input').fill(word); await sleep(900);
const been = new Set(); let worst = 0, off = 0; const seen = [];
for (let i = 0; i < 60 && been.size < 5; i++) {
  await r.press(/^Next place/, { after: 420 });
  const now = await open(), c = await cur(); worst = Math.max(worst, now.filter((k) => !own.includes(k)).length);
  if (c.y == null || c.y < 60 || c.y > 700) off++;
  now.filter((k) => !own.includes(k)).forEach((k) => been.add(k)); if (seen[seen.length - 1] !== String(now)) seen.push(String(now));
}
note('open while stepping', seen, 'places out of sight', off);
await r.shot('ans5-step');
await r.press(/^Done$/, { after: 800 });
const end = await open(); await r.shot('ans5-done');
check(worst <= 1, `${r.name}: never more than one section open beside his own`, worst);
check(end.length <= own.length + 1 && own.every((k) => end.includes(k)), 'after Done: his own and the one he ended at', end);
await r.page.reload(); await r.up(); await sleep(1500);
check(String(await open()) === String(end), 'the same after a reload', await open());
note([...new Set(r.errors)].filter((x) => !/404|access control/.test(x)));
await done();
