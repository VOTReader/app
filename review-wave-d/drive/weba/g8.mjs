/* the same link into the web opened twice in one profile */
import { reader, note, done, sleep } from './w.mjs';
for (const a of process.argv.slice(2)) { const [engine, build, tr] = a.split(':');
  const r = await reader({ engine, build, settings: { swGuideSeen: true, swTurnSeen: true, ...(tr ? { translation: tr } : {}) } });
  for (let i = 0; i < 4; i++) { await r.page.goto('/index.html?p=bible:luke:2:10&web=verse', { waitUntil: 'load' }); await r.up(); let s; for (const t of [1500, 4000]) { await sleep(t); s = await r.page.evaluate(() => ({ web: !!document.querySelector('.sw-root'), load: !!document.querySelector('.sw-loading'), card: (document.querySelector('.sw-panel-title') || {}).textContent, left: (document.querySelector('.sw-left-off') || {}).textContent, title: document.title, url: location.search, spot: localStorage.getItem('vot-sw-spot') })); note(a, 'load', i + 1, s); } if (!s.card) await r.shot('weba-link-again'); }
  note(r.errors); await r.close(); }
await done();
