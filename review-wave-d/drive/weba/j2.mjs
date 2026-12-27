import { reader, note, done, sleep, state } from './w.mjs';
const [engine, build] = (process.argv[2] || 'webkit:d').split(':');
const r = await reader({ engine, build, settings: { swGuideSeen: true, swTurnSeen: true } });
r.page.on('requestfailed', (q) => note('failed', q.url().slice(-60), q.failure() && q.failure().errorText));
await r.go('', 600);
if (process.argv[3] !== 'nolinks') note(await r.page.evaluate(async () => { const g = globalThis; const name = { genesis: 'Genesis', john: 'John' }; const e = (b, c, v) => ({ type: 'bible', key: `bible:${b}:${c}:${v}`, bookId: b, chapter: c, verse: v, label: `${name[b]} ${c}:${v}` }); g.persistLink(e('genesis', 1, 1), e('john', 1, 1)); await new Promise((k) => setTimeout(k, 300)); return g.LinkStore.all().length; }));
note('pressed', await r.press(/^(The )?Scripture Web/, { after: 200, wait: 15000 }));
for (let i = 0; i < 6; i++) { await sleep(1500); note(i, await r.page.evaluate(() => ({ sw: !!document.querySelector('.sw-root'), load: (document.querySelector('.sw-loading') || {}).textContent, fb: !!document.querySelector('.sw-fallback'), home: !!document.querySelector('.home-root'), toast: [...document.querySelectorAll('.vot-toast, [role=alert], [role=dialog]')].map((e) => e.textContent.slice(0, 80)) }))); }
await r.shot('weba-my-wk'); note(r.errors); await r.close(); await done();
