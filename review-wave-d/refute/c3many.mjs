// prophecies looked up by their names: does the page open at the card of that name
import { reader, check, note, done, sleep, search } from './kit.mjs';
const [, , engine = 'chromium', build = 'fix', ...names] = process.argv; const list = names.length ? names.join(' ').split('|') : ['YahuShua Is a Descendant of Isaac', 'YahuShua Is a Descendant of Judah', 'YahuShua Is a Descendant of Shem', 'YahuShua Is a Descendant of Jesse', 'YahuShua Is a Descendant of David', 'YahuShua Was Born of a Virgin'];
const r = await reader({ engine, build }); await r.go('', 1200);
for (const q of list) {
  await search(r, q); await r.press(/^Volumes ?[\d,+]+/, { soft: true, after: 900, wait: 2500 }); await r.press(/^Studies ?\d+/, { soft: true, after: 900, wait: 2500 });
  const i = await r.page.evaluate((q) => [...document.querySelectorAll('.srch-card')].findIndex((e) => e.textContent.toLowerCase().includes(q.toLowerCase())), q); if (i < 0) { note(q, 'no row says it'); await r.go('', 900); continue; }
  await r.tapEl('.srch-card', { nth: i, soft: true, after: 3300 });
  const s = await r.page.evaluate((q) => { const c = document.querySelector('.pager-page.is-active .screen-scroll'); const cr = c.getBoundingClientRect(); const E = [...c.querySelectorAll('*')].filter((e) => e.children.length === 0 || e.childNodes.length === 1).filter((e) => e.textContent.trim().toLowerCase() === q.toLowerCase()); const at = E.map((e) => Math.round(e.getBoundingClientRect().top - cr.top)); const cur = []; if (CSS.highlights) for (const [k, h] of CSS.highlights) if (/current/.test(k)) for (const g of h) { const b = g.getBoundingClientRect(); if (b.width) cur.push(String(g).slice(0, 12) + '@' + Math.round(b.top - cr.top)); } return { title: document.title.slice(0, 30), top: Math.round(c.scrollTop), card: at, cur: cur.slice(0, 3) }; }, q);
  check(s.card.some((y) => y > 60 && y < 640), build + ' ' + engine + ' "' + q + '"', JSON.stringify(s)); await r.go('', 900);
}
await done();
