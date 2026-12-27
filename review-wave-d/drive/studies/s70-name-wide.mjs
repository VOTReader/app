// a prophecy card looked up by its own name, and opened from the results: which card does the page open at?
import { reader, check, note, done, sleep } from './kit.mjs';
const [engine = 'chromium', build = 'd', q = 'YahuShua is a descendant of Zerubbabel'] = process.argv.slice(2);
const r = await reader({ engine, build, w: +(process.env.W || 390), h: +(process.env.H || 780) });
const p = r.page;
await r.go('', 1200);
await r.press(/^Search/, { after: 1000 });
await p.locator('input[type=search], input').first().fill(q); await p.keyboard.press('Enter'); await sleep(2500);
await r.press(/^Volumes ?[\d,+]+/, { soft: true, after: 1200 });
await r.press(/^Studies ?\d+/, { soft: true, after: 1000 });
await r.shot('studies-19-results');
note('row', (await r.names()).filter((n) => /Study/.test(n)).slice(0, 4), await p.evaluate(() => [...document.querySelectorAll('button')].filter((b) => /Lineage of/.test(b.textContent) && b.getClientRects().length).map((b) => b.innerText.replace(/\s+/g, ' ').slice(0, 260))));
await r.press(/^The Lineage of YahuShua/, { after: 3000 });
await r.shot('studies-19-opened');
const v = await p.evaluate(() => { const c = document.querySelector('.pager-page.is-active .screen-scroll'); const cr = c.getBoundingClientRect(); const seen = [...c.querySelectorAll('h2,h3,h4,.prophecy-group-label,[class*=group-label],[class*=prophecy-label]')].filter((e) => { const b = e.getBoundingClientRect(); return b.height && b.bottom > cr.top + 60 && b.top < cr.bottom - 80; }).map((e) => e.textContent.trim().slice(0, 60)); const marked = []; if (CSS.highlights) for (const [n, h] of CSS.highlights) for (const g of h) marked.push(n + ': ' + g.toString().slice(0, 60) + ' y ' + Math.round(g.getBoundingClientRect().top)); return { top: Math.round(c.scrollTop), seen, marked: marked.slice(0, 8), pill: document.querySelector('.find-pill')?.innerText.replace(/\s+/g, ' ') }; });
note(build, engine, v);
await done();
