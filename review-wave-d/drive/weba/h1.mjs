/* the keyboard's focus around Filters */
import { reader, check, note, done, sleep, openWeb, goReal, state, slid, cam, toGlass } from './w.mjs';
const runs = process.argv.slice(2).map((x) => x.split(':'));
const Q = (r) => r.page.evaluate(() => { const a = document.activeElement; const p = document.querySelector('.sw-panel'); const vis = (e) => e ? getComputedStyle(e).visibility : null; return { focus: !a || a === document.body ? 'BODY' : a.classList.contains('sw-root') ? 'root' : (a.getAttribute('aria-label') || a.textContent.trim()).slice(0, 34) + ' .' + a.className.toString().split(' ').slice(-1), hiddenFocus: a && a !== document.body ? vis(a) : null, sheet: !!document.querySelector('.sw-filter-sheet'), card: p ? p.getAttribute('aria-label') + ' ' + vis(p) : null }; });
for (const [engine, build, w, h] of runs) {
  const r = await reader({ engine, build, w: +w, h: +h, settings: { swGuideSeen: true, swTurnSeen: true } }); const tag = engine + ' ' + build + ' ' + w + 'x' + h;
  const out = async (what, want) => { const q = await Q(r); if (want) check(want(q), tag + ' ' + what, q); else note(tag, what, q); return q; };
  const open = async (how) => { if (how === 'key') { await r.page.evaluate(() => document.querySelector('.sw-wfilters').focus()); await r.page.keyboard.press('Enter'); await sleep(500); } else if (how === 'pill') await r.tapEl('.sw-filter-pill-body', { after: 500 }); else await r.tapEl('.sw-wfilters', { after: 500 }); await slid(r); };
  const ok = (q) => q.focus !== 'BODY' && q.hiddenFocus !== 'hidden' && !q.sheet && !(q.card && /hidden/.test(q.card));
  await openWeb(r);
  for (const [by, close] of [['tap', 'x'], ['tap', 'Escape'], ['tap', 'Back'], ['key', 'x'], ['key', 'Escape']]) {
    await open(by); await out(`${by}: open, nothing under it`, (q) => /sw-filter-sheet/.test(q.focus));
    if (close === 'x') await r.tapEl('.sw-filter-close', { after: 600 }); else if (close === 'Escape') { await r.page.keyboard.press('Escape'); await sleep(600); } else { await r.tapEl('[data-sw-goto-back]', { after: 600 }); }
    await slid(r); await out(`${by}: closed by ${close}`, ok);
  }
  await goReal(r, 'John 3:16'); await out('a card open');
  for (const [by, close] of [['tap', 'x'], ['tap', 'Escape'], ['tap', 'Back'], ['key', 'Escape']]) {
    await open(by); await out(`${by}: open over a card`, (q) => /sw-filter-sheet/.test(q.focus) && /hidden/.test(q.card));
    if (close === 'x') await r.tapEl('.sw-filter-close', { after: 600 }); else if (close === 'Escape') { await r.page.keyboard.press('Escape'); await sleep(600); } else { await r.tapEl('[data-sw-goto-back]', { after: 600 }); }
    await slid(r); await out(`${by}: closed by ${close}, the card under it back`, (q) => ok(q) && /Verse/.test(q.card || ''));
  }
  // by the pill
  await open('tap'); await r.press(/^Far$/, { within: '.sw-filter-sheet', after: 300, quiet: true }); await r.tapEl('.sw-filter-close', { after: 500 }); await slid(r); await out('a filter set, closed');
  await open('pill'); await out('by the pill: open', (q) => /sw-filter-sheet/.test(q.focus)); await r.tapEl('.sw-filter-close', { after: 600 }); await slid(r); await out('by the pill: closed by x', ok);
  // List and a card taking its place
  await open('tap'); await r.tapEl('.sw-wlist', { after: 600 }); await slid(r); await out('List pressed with Filters open', (q) => !q.sheet && /view/.test(q.card || '') && /sw-list|sw-panel|sw-wlist/.test(q.focus));
  await open('tap'); await goReal(r, 'Romans 5:8'); await out('Go to a verse with Filters open', (q) => !q.sheet && /Verse/.test(q.card || '') && q.focus !== 'BODY');
  note('errors', r.errors); await r.close();
}
await done();
