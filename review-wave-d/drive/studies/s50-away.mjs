// one look: the first study found opened; where stand the lit words of its row; then "Next place"
import { reader, check, note, done, sleep } from './kit.mjs';
const [engine = 'chromium', build = 'd', q = 'light to the Gentiles', tag = 'gentiles'] = process.argv.slice(2);
const r = await reader({ engine, build, w: 390, h: 780 }); const p = r.page;
await r.go('', 1200); await r.press(/^Search/, { after: 800 });
await p.locator('input[type=search], input').first().fill(q); await p.keyboard.press('Enter');
await p.waitForFunction(() => [...document.querySelectorAll('button')].some((b) => /^Volumes ?[\d,+]+/.test(b.textContent.trim())), null, { timeout: 15000 }).catch(() => {}); await sleep(700);
await r.press(/^Volumes ?[\d,+]+/, { soft: true, after: 900 }); await r.press(/^Studies ?\d+/, { soft: true, after: 900 });
await r.shot('studies-50-row-' + tag);
const row = await p.evaluate(() => { const b = [...document.querySelectorAll('button')].filter((b) => b.getClientRects().length && !b.closest('[inert]') && b.querySelector('mark, b, em, strong, [class*=hit]') && b.innerText.length > 60)[0]; b.setAttribute('data-row', '1'); return [b.innerText.replace(/\s+/g, ' '), [...b.querySelectorAll('mark, b, em, strong, [class*=hit]')].map((e) => e.className + ':' + e.textContent)]; });
note('row', row); await r.tapEl('[data-row="1"]', { after: 3000 });
const v = () => p.evaluate(() => { const pg = document.querySelector('.pager-page.is-active'), c = pg.querySelector('.screen-scroll'), cr = c.getBoundingClientRect(); const hl = [...(CSS.highlights || new Map())].map(([k, h]) => [k, [...h].map((g) => Math.round(g.getBoundingClientRect().top)).slice(0, 16)]); const pill = document.querySelector('.find-pill'); return { top: Math.round(c.scrollTop), h: Math.round(cr.height), pill: pill && pill.innerText.replace(/\s+/g, ' '), hl }; });
note('landed', await v()); await r.shot('studies-50-open-' + tag);
await r.press(/^Next place/, { soft: true, after: 1200 }); note('next place', await v()); await r.shot('studies-50-next-' + tag);
await done();
