// Is a page ever counted as one block of its own (use-read-tracker.js '__root') before, or while, its own blocks stand there?
import { reader, note, done, sleep } from '../lib.mjs';
const [engine = 'chromium', build = 'd', cpu = '4'] = process.argv.slice(2);
const seen = () => { window.__found = []; const q = Element.prototype.querySelectorAll; Element.prototype.querySelectorAll = function (s) { const o = q.call(this, s); if (s === '[data-hl-key],[data-read-seg]' && window.__found.length < 200) window.__found.push([!!this.closest('[inert]'), [...o].filter((e) => !e.closest('[inert]')).length, o.length, this.textContent.trim().split(/\s+/).filter(Boolean).length, document.title.slice(0, 24)].join(' ')); return o; }; };
const PAGES = ['letter:three-aspects:0', 'bible:psalms:117:1', 'bible:john:3:16', 'study:matthew-5:3', 'letter:purity-ch1:0', 'wtlb:who-do-you-serve:0'];
for (let i = 0; i < PAGES.length; i += 3) await Promise.all(PAGES.slice(i, i + 3).map(async (p) => {
  const r = await reader({ engine, build }); await r.ctx.addInitScript(seen);
  if (+cpu > 1 && engine === 'chromium') { const c = await r.ctx.newCDPSession(r.page); await c.send('Emulation.setCPUThrottlingRate', { rate: +cpu }); }
  await r.go('?p=' + p, 6000); const a = await r.page.evaluate(() => window.__found.splice(0));
  // and by the way on: Next, Home and back in
  await r.press(/^Next/, { soft: true }).catch(() => {}); await sleep(3000); const b = await r.page.evaluate(() => window.__found.splice(0));
  const uniq = (l) => l.filter((x, i) => x !== l[i - 1]);
  note(engine, build, p, 'opened:', uniq(a).join(' | '), ' NEXT:', uniq(b).join(' | ')); await r.close();
}));
note('each: [inert page?] [blocks that count] [blocks] [words in it] title');
await done();
