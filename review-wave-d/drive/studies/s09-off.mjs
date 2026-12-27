// notes Off: a highlight on a note is opened (its words are not on the page); he reads on, then turns the notes on
import { reader, check, note, done, sleep } from './kit.mjs';
const [engine = 'chromium', build = 'd'] = process.argv.slice(2);
const r = await reader({ engine, build, w: 390, h: 780 });
const p = r.page;
const seen = () => p.evaluate(() => { const c = document.querySelector('.pager-page.is-active .screen-scroll'); const y = (s) => { const e = document.querySelector('.pager-page.is-active ' + s); return e ? Math.round(e.getBoundingClientRect().top) : null; }; return { top: Math.round(c.scrollTop), v1: y('#v-1'), v18: y('#v-18'), mark: y('mark') }; });
await r.go('?p=study:matthew-16:1', 1300);
await r.choose('study:matthew-16:panel-s0', 'ekklesia');
await r.press(/^yellow highlight/, { within: '[aria-label$="Text selection actions"]' });
await r.layout('Off');
await r.press(/^Home/); await r.press(/^Yours/); await r.press(/^Highlights/, { after: 700 });
await r.press(/ekklesia/, { after: 1800 });
note('opened with notes off', await seen(), await r.toast());
await r.shot('studies-09-a');
const vis = await p.evaluate(() => (document.querySelector('.toast-stack, .vot-toast')?.textContent || ''));
note('any word said', vis);
// he reads on to verse 8, by finger
for (let i = 0; i < 3; i++) await r.drag(200, 640, 200, 240); await sleep(1200);
note('read on', await seen());
await r.press(/^More/, { after: 600 });
note((await r.names()).slice(-24));
await r.shot('studies-09-menu');
await r.press(/^Study notes/, { after: 900 });
note((await r.names()).slice(-12)); await r.shot('studies-09-menu2');
await r.press(/^At the end/, { within: '[role=dialog]', soft: true, after: 1800 });
note('notes on', await seen());
await r.shot('studies-09-b');
await sleep(2500); note('later', await seen());
await done();
