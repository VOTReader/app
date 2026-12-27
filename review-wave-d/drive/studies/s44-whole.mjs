// a whole study note taken by "Whole paragraph": highlight, note, copy, share words, the lists
import { reader, check, note, done, sleep } from './kit.mjs';
const [engine = 'chromium', build = 'd'] = process.argv.slice(2);
const r = await reader({ engine, build, w: 390, h: 780, init: () => { window.__copied = []; const w = (t) => { window.__copied.push(t); return Promise.resolve(); }; try { Object.defineProperty(navigator, 'clipboard', { value: { writeText: w, write: (i) => { window.__copied.push('write'); return Promise.resolve(); } }, configurable: true }); } catch (_e) { /* none */ } navigator.share = (o) => { window.__copied.push('share ' + JSON.stringify(o)); return Promise.resolve(); }; } }); const p = r.page;
await r.go('?p=study:matthew-24:1', 1500);
note('chosen', (await r.choose('study:matthew-24:panel-s9', '')).slice(0, 80));
await r.press(/^Copy/, { after: 700 }); note('copied', await p.evaluate(() => window.__copied));
await r.choose('study:matthew-24:panel-s9', ''); await r.press(/^Note$/, { after: 900 }); await p.keyboard.type('my own words'); await r.press(/^Save/, { after: 900 });
note('kept', (await r.kept()).notes, (await r.kept()).marks.map((m) => m.text.slice(0, 60)));
await p.evaluate(() => { const m = document.querySelector('.pager-page.is-active mark[data-group-id]'); m.scrollIntoView({ block: 'center' }); }); await sleep(400); await r.shot('studies-44-page');
await r.press(/^Home$/, { after: 900 }); await r.press(/^Yours$/, { after: 900 }); await r.press(/^Notes/, { after: 1200 }); await r.shot('studies-44-notes');
await done();
