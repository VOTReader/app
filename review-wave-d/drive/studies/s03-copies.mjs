// Matthew 5's remark on 5:22, 29, 30: four copies on one page; recolour, remove, undo, note from another copy
import { reader, check, note, done, sleep } from './kit.mjs';
const [engine = 'chromium', build = 'd'] = process.argv.slice(2);
const r = await reader({ engine, build, w: 390, h: 780 });
const p = r.page;
await r.go('?p=study:matthew-5:1', 1500);
const keys = await p.evaluate(() => { const e = document.querySelector('.pager-page.is-active [data-hl-key="study:matthew-5:panel-s15"]'); return { t: e.textContent, also: e.getAttribute('data-hl-also') }; });
note(keys);
const say = async (w) => note(w, (await r.painted()).map((x) => x.key.replace('study:matthew-5:', '') + ' ' + (x.sign ? 'SIGN' + (x.shown ? '' : ' (hidden)') : x.cls + ' "' + x.text + '"')));
await r.choose('study:matthew-5:panel-s15', 'Gei-Hinnom');
await r.press(/^Yellow/i, { within: '[aria-label$="Text selection actions"]' });
await say('made at the end');
for (const v of [22, 29, 30]) { await r.tapEl(`.pager-page.is-active #v-${v} .verse-notes-mark`, { into: 'center' }); }
await say('verses 22, 29, 30 open');
note(await p.evaluate(() => [...document.querySelectorAll('.pager-page.is-active [data-hl-also]')].map((e) => e.getAttribute('data-hl-key') + ' | ' + e.getAttribute('data-hl-also'))));
// tap the mark at verse 29's copy
const at = await p.evaluate(() => { const e = [...document.querySelectorAll('.pager-page.is-active [data-hl-key^="study:matthew-5:29-"] mark')][0]; e.scrollIntoView({ block: 'center' }); const b = e.getBoundingClientRect(); return [b.x + b.width / 2, b.y + b.height / 2]; });
await p.touchscreen.tap(...at); await sleep(700);
await r.shot('studies-03-chip');
note('chip', await p.evaluate(() => { const c = document.querySelector('.ann-chip'); return c ? { words: c.querySelector('.rd-quote')?.textContent, label: c.getAttribute('aria-label') } : null; }));
await r.press(/^green$/i, { within: '.ann-chip' });
await say('green from verse 29'); note('toast', await r.toast());
await r.press(/^Undo/, { within: '.vot-toast, [id^=vot-toast]' }); await say('undo');
// remove from verse 30's copy
const tapMark = async (sel) => { const at = await p.evaluate((s) => { const e = document.querySelector('.pager-page.is-active ' + s + ' mark'); if (!e) return null; e.scrollIntoView({ block: 'center', behavior: 'instant' }); const b = e.getBoundingClientRect(); return [b.x + b.width / 2, b.y + b.height / 2]; }, sel); if (!at) return false; await sleep(200); await p.touchscreen.tap(...at); await sleep(700); return true; };
await tapMark('[data-hl-key^="study:matthew-5:30-"]');
await r.press(/^Remove/, { within: '.ann-chip' }); await r.press(/^Yes, remove/, { within: '.ann-chip' });
await say('removed at verse 30'); note('toast', await r.toast());
await r.press(/^Undo/, { within: '.vot-toast, [id^=vot-toast]' }); await say('undo');
// a note from the copy at verse 22
await tapMark('[data-hl-key^="study:matthew-5:22-"]');
await r.press(/^Add note/, { within: '.ann-chip', after: 900 });
await r.shot('studies-03-notesheet');
note('field', await p.evaluate(() => { const a = document.activeElement; return a && a.tagName + '.' + a.className; }));
await p.keyboard.type('Mine on Gehenna'); await sleep(300);
note(await r.names().then((n) => n.slice(-14)));
await r.press(/^(Save|Done)/, { within: '[role=dialog]', soft: true, after: 900 });
await say('noted'); note('toast', await r.toast());
note('kept', await r.kept());
await r.shot('studies-03-noted');
note('errors', r.errors);
await done();
