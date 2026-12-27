// many looks: the first study in the results opened; are the words its row showed in view?
import { reader, check, note, done, sleep } from './kit.mjs';
const [engine = 'chromium', build = 'd', set = '0'] = process.argv.slice(2);
const Q = [['born of a virgin', 'born in Bethlehem', 'descendant of Jacob', 'seed of Abraham', 'betrayed for thirty pieces of silver', 'he shall be called Immanuel'],
  ['descendant of Judah', 'the Messiah would be a descendant of David', 'light to the Gentiles', 'the stone which the builders rejected', 'triumphal entry on a donkey', 'his hands and feet pierced']][Number(set)];
const r = await reader({ engine, build, w: 390, h: 780 }); const p = r.page;
await r.go('', 1200); let bad = 0, n = 0;
for (const q of Q) {
  await r.press(/^Search/, { after: 700, soft: true, wait: 1500 });
  const box = p.locator('input[type=search], input').first(); await box.fill(''); await box.fill(q); await p.keyboard.press('Enter');
  await p.waitForFunction(() => [...document.querySelectorAll('button')].some((b) => /^Volumes ?[\d,+]+/.test(b.textContent.trim())), null, { timeout: 15000 }).catch(() => {}); await sleep(700);
  await r.press(/^Volumes ?[\d,+]+/, { soft: true, after: 900, wait: 1500 }); const chip = await r.press(/^Studies ?\d+/, { soft: true, after: 900, wait: 2000 });
  if (!chip) { note(q, 'no studies'); await r.press(/^Back/, { soft: true, after: 600 }); continue; }
  const row = await p.evaluate(() => { const b = [...document.querySelectorAll('button')].filter((b) => b.getClientRects().length && !b.closest('[inert]') && b.querySelector('mark, b, em, strong, [class*=hit]') && b.innerText.length > 60)[0]; if (!b) return null; b.setAttribute('data-row', '1'); return b.innerText.split('\n').filter(Boolean); });
  if (!row) { note(q, 'no row'); continue; }
  await r.tapEl('[data-row="1"]', { after: 2800 });
  const v = await p.evaluate((ex) => {
    const pg = document.querySelector('.pager-page.is-active'); if (!pg) return { doc: document.title }; const c = pg.querySelector('.screen-scroll'), cr = c.getBoundingClientRect();
    const map = []; let flat = ''; const tw = document.createTreeWalker(c, NodeFilter.SHOW_TEXT); for (let t; (t = tw.nextNode());) { for (let i = 0; i < t.data.length; i++) if (/[\p{L}\p{N}]/u.test(t.data[i])) { flat += t.data[i].toLowerCase(); map.push([t, i]); } }
    const w = (ex.match(/[\p{L}\p{N}]+/gu) || []).join('').toLowerCase(); const at = flat.indexOf(w.slice(0, 44)); let y = null; if (at >= 0) { const g = document.createRange(); g.setStart(map[at][0], map[at][1]); g.setEnd(map[at][0], map[at][1] + 1); y = Math.round(g.getBoundingClientRect().top); }
    const pill = document.querySelector('.find-pill'); return { doc: document.title.slice(0, 40), top: Math.round(c.scrollTop), foundAt: y, inView: y != null && y > cr.top && y < cr.bottom, pill: pill && pill.innerText.replace(/\s+/g, ' ') };
  }, row[row.length - 1]);
  n++; if (!v.inView) bad++; note((v.inView ? 'ok  ' : 'AWAY'), q, '|', row[0], '|', row[row.length - 1].slice(0, 80), v);
  await r.press(/^Back/, { soft: true, after: 900 });
}
note(bad + ' of ' + n + ' away'); await done();
