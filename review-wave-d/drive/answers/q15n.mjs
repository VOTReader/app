// Yours > Notes, and Yours > Highlights, rows into a topic with folded sections
import { reader, check, note, done, sleep, open, folds, setFold } from './kit.mjs';
const [engine = 'chromium', build = 'd', fold = '1', w = '390', scale = '1'] = process.argv.slice(2);
const T = 'regarding-what-is-an-abomination-to-the-lord', N = 229; const key = 'wtlb:' + T + ':' + N, words = 'sending them strong delusions';
const r = await reader({ engine, build, w: +w, scale: +scale }); if (+fold) await setFold(r, T, []); await open(r, T, 1, 1500);
await r.page.evaluate(([k, words]) => { AnnotationStore.add(k, { id: 'hl_1', groupId: 'hlg_1', kind: 'note', color: 'yellow', start: 39, end: 39 + words.length, text: words, created: Date.now() }); NoteStore.set('hlg_1', { body: 'Hear and fear', notebookIds: [], color: 'yellow', fullText: words, keys: [k] }); }, [key, words]);
const mark = () => r.page.evaluate(() => { const m = document.querySelector('.pager-page.is-active .ans-topic mark[data-group-id]'); const b = m && m.getBoundingClientRect(); const h = document.querySelector('.ans-runhead'); return b && { top: Math.round(b.top), h: Math.round(b.height), hid: !!m.closest('[hidden]'), head: h && !h.classList.contains('is-hidden') && h.classList.contains('is-under') ? Math.round(h.getBoundingClientRect().bottom) : null }; });
for (const [name, row] of [[/^Notes/, /^Regarding What is an Abomination/], [/^Notes/, /^Regarding What is an Abomination/]]) {
  await r.press('Home', { soft: true, wait: 4000 }); await sleep(500); await r.press('Yours'); await sleep(700); await r.press(name); await sleep(900); await r.press(row, { after: 0 }); await sleep(5500);
  const m = await mark(); check(m && !m.hid && m.h > 0 && m.top >= (m.head || 66) - 1 && m.top < 720, build + ' ' + engine + ' ' + name, JSON.stringify([m, await r.top(), (await folds(r, T)).open, await r.where()])); await r.shot('answers-q15n-' + fold);
}
await done();
