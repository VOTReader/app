// Today's reader (main) gets this version: what he had made and kept on main, looked at after the swap, on one and the same origin.
import http from 'node:http';
import { reader, check, note, done, sleep } from './studies/kit.mjs';
import { PORTS } from './lib.mjs';
const [engine = 'chromium', to = 'fix', from = 'main'] = process.argv.slice(2);
let target = PORTS[from];
const proxy = http.createServer((q, a) => { const up = http.request({ host: '127.0.0.1', port: target, path: q.url, method: q.method, headers: { ...q.headers, host: '127.0.0.1:' + target } }, (s) => { a.writeHead(s.statusCode, s.headers); s.pipe(a); }); up.on('error', () => { a.writeHead(502); a.end(); }); q.pipe(up); });
await new Promise((go) => proxy.listen(0, '127.0.0.1', go));
const r = await reader({ engine, build: from, w: 390, h: 780, extra: { baseURL: `http://127.0.0.1:${proxy.address().port}/` }, settings: { showReadingDot: true } });
r.name = `${from}→${to}-${engine}`;
const title = async () => (await r.where()).title.replace(/ — VOTReader$/, '');
const T = 'regarding-what-is-an-abomination-to-the-lord';
const continues = () => r.page.evaluate(() => { const b = [...document.querySelectorAll('button')].find((x) => /^Continue reading/.test(x.textContent.trim()) && x.getClientRects().length); return b && b.textContent.trim().slice(0, 70); });
const settle = () => r.page.waitForFunction(() => !document.getElementById('opening'), null, { timeout: 30000 }).catch(() => {});
const home = async () => { await r.go('', 900); for (let i = 0; i < 4 && !(await continues()); i++) { await r.press(/^(Home|Read|Back to Read)$/, { after: 700, soft: true, wait: 700 }) || await r.press(/^(Back|Close|Leave)/, { after: 700, soft: true, wait: 700 }); } };

/* ── on main ── */
// a mark and a note on Matthew's study notes, in the layout "At the end"
await r.go('?p=study:matthew-16:1', 1500);
note('chose', await r.choose('study:matthew-16:panel-s0', 'ekklesia')); await r.press(/^Yellow/i, { within: '[aria-label$="Text selection actions"]' });
await r.layout('In the text'); await sleep(300);
const inText = await r.page.evaluate(() => { const e = [...document.querySelectorAll('.pager-page.is-active [data-hl-key]')].map((x) => x.getAttribute('data-hl-key')).filter((k) => !/^study:matthew-16:\d+$/.test(k)); return e.slice(0, 6); });
note('keys in the text layout on ' + from, inText);
// a mark over two paragraphs of an answer
await r.go('?p=wtlb:' + T + ':1', 1500); await settle();
const ps = await r.page.evaluate(() => [...document.querySelectorAll('.ans-topic [data-hl-key]')].filter((e) => e.textContent.trim().length > 90).slice(2, 5).map((e) => [e.getAttribute('data-hl-key'), e.textContent.trim().slice(0, 200)]));
const first = ps[0][1].split(' ').slice(4, 8).join(' '), second = ps[1][1].split(' ').slice(2, 6).join(' ');
note('chose', (await r.choose(ps[0][0], first, ps[1][0], second)).slice(0, 60).replace(/\s+/g, ' ')); await r.press(/^(Green|Blue|Yellow)/i, { within: '[aria-label$="Text selection actions"]' });
// folded, one section opened by hand
await r.scroll(0); await r.press(/Contents/, { within: '.ans-hero' }); await r.press(/[Ff]old/, { within: '[role=dialog]' }); await r.page.keyboard.press('Escape'); await sleep(500);
await r.press(/^Show \d+ passage|^Show section/, { nth: 2 });
// a kept path on the web: a verse, then one of its rows
await r.go('?p=bible:john:3:16&web=verse', 4500);
await r.press(/^(Close|Put this away)/, { soft: true, wait: 900, after: 500 }); await r.press(/^Back$/, { soft: true, wait: 900, after: 900 });
// a letter left half way, and a chapter opened by a link in it and only looked at; a letter read to its end
await r.go('', 600); await home();
await r.press(/^Prophetic Letters/, { after: 700 }); await r.press(/^Volume Two/, { after: 700 }); await r.press(/Woe to the Church/, { after: 1300 });
await r.scroll(900); await sleep(1200); const at = await r.top();
await home();
const was = { cont: await continues(), kept: await r.kept(), hist: await r.page.evaluate(() => HistoryStore.list().slice(0, 6).map((v) => [v.letterTitle || (v.bookTitle || v.studyTitle || '') + ' ' + (v.chapterNum || ''), v.aside ?? null, v.done ?? null])), spot: await r.page.evaluate(() => (localStorage.getItem('vot-sw-spot') || '').length), fold: await r.page.evaluate(() => localStorage.getItem('vot-answers-fold')) };
note('on ' + from, was.cont, 'marks', was.kept.marks.map((m) => m.k + ' “' + m.text.slice(0, 24) + '”'), 'history', was.hist, 'path bytes', was.spot, 'fold', was.fold);
await sleep(700);

/* ── the new version, the same reader ── */
target = PORTS[to]; const errs = r.errors.length;
await home();
const now = { cont: await continues(), kept: await r.kept() };
check(now.cont === was.cont, `${r.name}: Home goes on with the same page`, [was.cont, now.cont]);
check(JSON.stringify(now.kept.marks) === JSON.stringify(was.kept.marks), `${r.name}: every mark is there as it was`, now.kept.marks.length + ' of ' + was.kept.marks.length);
await r.press(/^Continue reading/, { after: 1500 }); check(Math.abs(await r.top() - at) <= 40, `${r.name}: at the line he left`, [await title(), at, await r.top()]);
await r.go('?p=study:matthew-16:1', 1500); await settle();
const a = await r.painted(); note('Matthew 16, layout now', a.map((m) => m.key + ' ' + (m.text || m.sign)));
await r.layout('At the end'); const e = await r.painted(); await r.layout('In the text'); const t = await r.painted();
check(e.some((m) => /ekklesia/.test(m.text || '')) && t.some((m) => /ekklesia/.test(m.text || '')), `${r.name}: the mark made on ${from} shows in both layouts`, { end: e.length, text: t.length });
await r.go('?p=wtlb:' + T + ':1', 1500); await settle();
check((await r.page.evaluate(() => localStorage.getItem('vot-answers-fold'))) === was.fold, `${r.name}: folded as he left it`);
const ans = await r.page.evaluate(() => [...document.querySelectorAll('.ans-topic mark[data-group-id]')].map((m) => m.textContent.slice(0, 40)));
check(ans.length >= 2, `${r.name}: the mark over two paragraphs of an answer is painted`, ans);
await home(); await r.press(/^Scripture Web/, { soft: true, after: 4500 });
const left = (await r.names()).filter((n) => /Where you left off/.test(n)); check(left.length > 0, `${r.name}: the web still offers the path kept on ${from}`, left);
await r.shot('upgrade-web');
note('errors after the swap', [...new Set(r.errors.slice(errs))].filter((x) => !/404|access control|Failed to load/.test(x)));
proxy.close(); await done();
