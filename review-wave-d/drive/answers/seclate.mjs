// a letter's link to a section of a topic, the topic's details held back and let go at a chosen time after the tap: does the page stand at the section's heading?
import { reader, check, note, done, sleep, setFold } from './kit.mjs';
const [, , engine = 'chromium', build = 'fix', times = '0,300,700,1500', slow = '', fold = ''] = process.argv;
const CASES = JSON.parse((await import('node:fs')).readFileSync(new URL('./seclate.json', import.meta.url), 'utf8'));
for (const ms of times.split(',').map(Number)) {
  const r = await reader({ engine, build }); if (fold) await setFold(r, fold, []);
  let go = () => {}; let gate = Promise.resolve();
  await r.page.route('**/answers-meta*.js*', async (route) => { await gate; await route.continue(); });
  for (const c of CASES) { if (fold && c.topic !== fold) continue;
    gate = new Promise((ok) => { go = ok; });
    await r.go('?p=letter:' + c.letter + ':1', 600); await r.up(); await sleep(400);
    const row = await r.page.evaluate((label) => { const q = [...document.querySelectorAll('button, a')].filter((b) => b.textContent.replace(/\s+/g, ' ').trim().startsWith(label)); const b = q[q.length - 1]; if (!b) return null; b.scrollIntoView({ block: 'center' }); return b.textContent.trim().slice(0, 60); }, c.label);
    if (!row) { note('no row', c.letter, c.label); go(); continue; }
    await sleep(700);
    await r.page.evaluate((label) => { const q = [...document.querySelectorAll('button, a')].filter((b) => b.textContent.replace(/\s+/g, ' ').trim().startsWith(label)); q[q.length - 1].click(); }, c.label);
    await sleep(ms); go(); await sleep(2600);
    const o = await r.page.evaluate((at) => { const t = document.querySelector('.ans-topic'); if (!t) return null; const sc = t.closest('.screen-scroll'); const el = t.querySelector('[data-hl-key="' + at + '"]') || t.querySelector('[data-hl-key^="' + at + '"]'); const head = document.querySelector('.ans-runhead'); const p = el && el.previousElementSibling && el.previousElementSibling.matches('h2.ans-sh:not([data-hl-key])') ? el.previousElementSibling : el; return { top: p && Math.round(p.getBoundingClientRect().top), head: head && Math.round(head.getBoundingClientRect().bottom), y: Math.round(sc.scrollTop), words: p && p.textContent.trim().slice(0, 40), meta: !!window.ANSWERS_META, end: Math.round(sc.scrollHeight - sc.clientHeight - sc.scrollTop) }; }, c.key);
    const ok = o && o.top != null && ((o.top >= 40 && o.top <= 220) || o.end < 5);
    check(ok, [engine, build, 'details after', ms, 'ms:', c.letter, '>', c.label.slice(0, 40)].join(' '), JSON.stringify(o));
  }
  await r.close();
}
await done();
