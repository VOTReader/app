// Matthew 11: a note over two remarks in a row; both layouts, the page beside, a reload; recolour from the text
import { reader, check, note, done, sleep } from './kit.mjs';
const [engine = 'chromium', build = 'd'] = process.argv.slice(2);
const r = await reader({ engine, build, w: 390, h: 780 });
const p = r.page;
await r.go('?p=study:matthew-11:1', 1500);
const say = async (w, all) => note(w, (await r.painted(all)).map((x) => x.key.replace('study:', '') + (x.sign ? ' SIGN' + (x.shown ? '' : '(hidden)') : ' ' + x.cls.replace('.hl-dom', '') + ' "' + x.text.slice(0, 40) + '…' + x.text.slice(-12) + '"')));
note(await p.evaluate(() => [...document.querySelectorAll('.pager-page.is-active [data-hl-also]')].map((e) => e.getAttribute('data-hl-key') + ' | ' + e.getAttribute('data-hl-also') + ' | ' + e.textContent)));
const texts = await p.evaluate(() => ['study:matthew-11:panel-s4', 'study:matthew-11:panel-s5'].map((k) => document.querySelector(`[data-hl-key="${k}"]`).lastElementChild.textContent));
note(await r.choose('study:matthew-11:panel-s4', texts[0].slice(-30), 'study:matthew-11:panel-s5', texts[1].slice(0, 30)));
note(await r.toolbar());
await r.shot('studies-06-chosen');
await r.press(/^Note$/, { within: '[aria-label$="Text selection actions"]', after: 900 });
await p.keyboard.type('Over two'); await r.press(/^Save/, { within: '[role=dialog]', after: 900 });
await say('at the end');
await p.evaluate(() => document.querySelector('.pager-page.is-active mark').scrollIntoView({ block: 'center' })); await sleep(300);
await r.shot('studies-06-end');
await r.tapEl('.pager-page.is-active #v-14 .verse-notes-mark', { into: 'center' }); await say('v14 open');
await r.tapEl('.pager-page.is-active #v-23 .verse-notes-mark', { into: 'center' }); await say('v14 and v23 open');
await r.layout('In the text'); await say('in the text');
await p.evaluate(() => [...document.querySelectorAll('.pager-page.is-active mark')].pop().scrollIntoView({ block: 'center' })); await sleep(300);
await r.shot('studies-06-text');
// the sign opens the note
await r.tapEl('.pager-page.is-active .hl-note-icon', { into: 'center', after: 900 });
note('sheet', await p.evaluate(() => [...document.querySelectorAll('[role=dialog]')].filter((e) => e.getClientRects().length).map((e) => e.innerText.replace(/\s+/g, ' ').slice(0, 300))));
await r.shot('studies-06-sheet');
await p.keyboard.press('Escape'); await sleep(500);
await p.reload(); await r.up(); await sleep(1800);
note('reloaded', await r.where()); await say('after a reload, all pages in the DOM', true);
// the next page, then swipe back
await r.go('?p=study:matthew-10:42', 1800);
await say('on 10: every page in the DOM', true);
note('pages', await p.evaluate(() => [...document.querySelectorAll('.pager-page')].map((e) => (e.classList.contains('is-active') ? '*' : '') + (e.querySelector('.chapter-body')?.getAttribute('data-copy-key') || '-'))));
await r.drag(340, 400, 40, 400, { ms: 200 }); await sleep(1200);
note(await r.where()); await say('swiped to 11');
note('errors', r.errors);
await done();
