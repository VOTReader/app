// Copy and Share of a mark on a study note, with one copy of the note on the page and with two
import { reader, check, note, done, sleep } from './kit.mjs';
const [engine = 'chromium', build = 'd'] = process.argv.slice(2);
const r = await reader({ engine, build, w: 390, h: 780 });
const p = r.page;
await r.ctx.addInitScript(() => {
  window.__copied = [];
  const c = { writeText: (t) => { window.__copied.push(['text', t]); return Promise.resolve(); }, write: async (items) => { for (const it of items) for (const t of it.types) window.__copied.push([t, await (await it.getType(t)).text()]); }, readText: () => Promise.resolve('') };
  try { Object.defineProperty(navigator, 'clipboard', { value: c, configurable: true }); } catch (_e) { /* */ }
  try { Object.defineProperty(navigator, 'share', { value: (d) => { window.__copied.push(['share', JSON.stringify(d)]); return Promise.resolve(); }, configurable: true }); } catch (_e) { /* */ }
  const x = document.execCommand; document.execCommand = function (n, ...a) { if (n === 'copy') { const s = String(getSelection()) || (document.activeElement && document.activeElement.value); window.__copied.push(['exec', s]); return true; } return x.call(document, n, ...a); };
});
const got = async (w) => { const c = await p.evaluate(() => window.__copied.splice(0)); note(w, c.filter((x) => x[0] !== 'text/html')); return c; };
const tapMark = async (sel) => { const at = await p.evaluate((s) => { const e = document.querySelector('.pager-page.is-active ' + s + ' mark'); if (!e) return null; e.scrollIntoView({ block: 'center', behavior: 'instant' }); const b = e.getClientRects()[0]; return [b.x + b.width / 2, b.y + b.height / 2]; }, sel); if (!at) return false; await sleep(250); await p.touchscreen.tap(...at); await sleep(700); return true; };
await r.go('?p=study:matthew-11:1', 1500);
await r.layout('At the end');
const texts = await p.evaluate(() => ['study:matthew-11:panel-s4', 'study:matthew-11:panel-s5'].map((k) => document.querySelector(`[data-hl-key="${k}"]`).lastElementChild.textContent));
// (1) toolbar's own Copy, words over two notes
await r.choose('study:matthew-11:panel-s4', 'Baptist', 'study:matthew-11:panel-s5', 'Sheol');
await r.press(/^Copy$/, { within: '[aria-label$="Text selection actions"]' }); await got('toolbar copy over two notes');
await r.choose('study:matthew-11:panel-s4', 'Baptist', 'study:matthew-11:panel-s5', 'Sheol');
await r.press(/^green highlight/, { within: '[aria-label$="Text selection actions"]' });
await tapMark('[data-hl-key="study:matthew-11:panel-s5"]');
await r.press(/^Copy$/, { within: '.ann-chip' }); await got('chip copy, one copy of each');
await tapMark('[data-hl-key="study:matthew-11:panel-s5"]');
await r.press(/^Share$/, { within: '.ann-chip', soft: true, after: 900 }); await got('chip share, one copy of each');
note(await r.where());
await r.tapEl('.pager-page.is-active #v-14 .verse-notes-mark', { into: 'center' });
await tapMark('[data-hl-key="study:matthew-11:panel-s5"]');
await r.press(/^Copy$/, { within: '.ann-chip' }); await got('chip copy from the end, 14 open');
await tapMark('[data-hl-key="study:matthew-11:14-s1"]');
await r.press(/^Copy$/, { within: '.ann-chip' }); await got('chip copy from verse 14, 14 open');
await r.tapEl('.pager-page.is-active #v-23 .verse-notes-mark', { into: 'center' });
await tapMark('[data-hl-key="study:matthew-11:panel-s4"]');
await r.press(/^Copy$/, { within: '.ann-chip' }); await got('chip copy from the end, 14 and 23 open');
await r.layout('In the text');
await tapMark('[data-hl-key="study:matthew-11:14-s1"]');
await r.press(/^Copy$/, { within: '.ann-chip', soft: true }); await got('chip copy in the text');
note('errors', r.errors);
await done();
