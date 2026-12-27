// half-way down: "Listen from here" (the chapter turns to the recording's edition), stop; the parts of a letter; a swipe begun on a poem
import { reader, check, note, done, sleep, st, drag } from './kit.mjs';
const [engine = 'chromium', build = 'd', which = 'listen,poem,versions'] = process.argv.slice(2);
const at = (r) => r.page.evaluate(() => { const c = document.querySelector('.pager-page.is-active .screen-scroll'); const top = c.getBoundingClientRect().top; const e = [...c.querySelectorAll('[data-hl-key]')].find((x) => x.getBoundingClientRect().bottom > top + 40 && x.getClientRects().length); const b = e.getBoundingClientRect(); const t = c.querySelector('[data-translation]'); return { t: document.title.slice(0, 22), v: e.getAttribute('data-hl-key').split(':').slice(-2).join(':'), off: Math.round(b.top - top), top: Math.round(c.scrollTop), tr: t && t.getAttribute('data-translation') }; });
const line = (r, sel) => r.page.evaluate((sel) => { const e = document.querySelector('.pager-page.is-active ' + sel); return e ? Math.round(e.getBoundingClientRect().top) : null; }, sel);
if (which.includes('listen')) {
  const r = await reader({ engine, build, settings: { translation: 'web' } });
  await r.go('?p=bible:john:3:1', 1800); await r.page.evaluate(() => { const c = document.querySelector('.pager-page.is-active .screen-scroll'); const e = c.querySelector('#v-20'); c.scrollTop += e.getBoundingClientRect().top - 360; }); await sleep(900);
  note('John 3 before', await at(r), 'v20 at', await line(r, '#v-20'));
  await r.tapEl('#v-20', { into: false, after: 1200 }); note(await r.press(/^Listen from here/)); await sleep(3500);
  note('listening', await at(r), 'v20 at', await line(r, '#v-20'), (await r.names()).filter((n) => /^Now playing|^Pause|^Stop/.test(n))); await r.shot('letters-listen');
  const s = await r.press(/^Stop and close player/, { soft: true }); await sleep(1500); note('stopped', s, await at(r), 'v20 at', await line(r, '#v-20')); await r.close();
}
if (which.includes('poem')) {
  const r = await reader({ engine, build }); await r.go('?p=letter:remember-the-sabbath-and-your-god-and-he-shall-remember-you:0', 1800);
  await r.page.evaluate(() => { const c = document.querySelector('.pager-page.is-active .screen-scroll'); const e = c.querySelectorAll('.letter-poetry')[2]; c.scrollTop += e.getBoundingClientRect().top - 250; }); await sleep(700);
  const a = await at(r); const y = await r.page.evaluate(() => { const e = document.querySelector('.pager-page.is-active').querySelectorAll('.letter-poetry')[2]; const b = e.getBoundingClientRect(); return b.top + 40; });
  await drag(r, 310, y, 40, y + 4, { ms: 140 }); await sleep(1300); const b = await at(r); await drag(r, 80, 400, 340, 404, { ms: 140 }); await sleep(1300); const c = await at(r);
  check(a.t !== b.t && c.t === a.t && Math.abs(c.top - a.top) <= 2, 'a swipe begun on a poem turns the page, and back it is as it was', { a, b, c }); await r.close();
}
if (which.includes('versions')) {
  const r = await reader({ engine, build }); await r.go('', 1500);
  const list = await r.page.evaluate(async () => { await window.__loadVotCorpus(); const o = []; for (const k of ['wtlb1', 'wtlb2', 'blessed']) for (const e of colLetterArr(COL_BY_KEY.get(k)) || []) if (e.versions) o.push([k, e.id, JSON.stringify(e.versions).slice(0, 160)]); return o; }); note(list);
  const [k, id, v] = list[1]; const ref = Object.entries(JSON.parse(v))[0] || []; await r.go('?p=' + (k === 'blessed' ? 'blessed' : 'wtlb') + ':' + id + ':0', 1800); note(await r.page.title());
  const n = await r.page.evaluate((ref) => { const e = [...document.querySelectorAll('.pager-page.is-active .inline-scrip-ref')].find((x) => x.textContent.includes(ref)); if (!e) return [...document.querySelectorAll('.pager-page.is-active .inline-scrip-ref')].map((x) => x.textContent); e.id = 'my-cite'; return e.textContent; }, ref[0]); note('cite', n, ref);
  if (typeof n === 'string') { await r.tapEl('#my-cite', { into: 'center', after: 1500 }); note(await r.page.evaluate(() => { const c = document.querySelector('.note-card.open'); return c ? c.textContent.trim().replace(/\s+/g, ' ').slice(0, 300) : 'no card'; })); await r.shot('letters-version'); } await r.close();
}
await done();
