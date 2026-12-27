// a mark on a study note's first words: does the verse's number come along
import { reader, check, note, done, sleep } from './kit.mjs';
const [engine = 'chromium', build = 'd'] = process.argv.slice(2);
const r = await reader({ engine, build, w: 390, h: 780 }); const p = r.page;
await r.ctx.grantPermissions(['clipboard-read', 'clipboard-write']).catch(() => {});
await r.go('?p=study:matthew-16:1', 1500);
note('chosen', await r.choose('study:matthew-16:panel-s0', 'The word "church" is a translation')); note(await r.toolbar());
await r.press(/yellow highlight/i, { after: 900 });
note('painted', await r.painted()); note('kept', (await r.kept()).marks);
await p.evaluate(() => { const m = document.querySelector('.pager-page.is-active mark[data-group-id]'); m.scrollIntoView({ block: 'center' }); }); await sleep(400); await r.shot('studies-42-mark');
await r.press(/^Home$/, { after: 900 }); await r.press(/^Yours$/, { after: 900 }); await r.press(/^Highlights/, { after: 1200 });
note((await r.names()).filter((n) => /Matthew/.test(n))); await r.shot('studies-42-list');
await done();
