// Copy of a mark over one whole study note: one copy of the note on the page, then two
import { reader, check, note, done, sleep } from './kit.mjs';
const [engine = 'chromium', build = 'd', words = ''] = process.argv.slice(2);
const r = await reader({ engine, build, w: 390, h: 780 }); const p = r.page;
await r.ctx.addInitScript(() => {
  window.__copied = [];
  const c = { writeText: (t) => { window.__copied.push(['text', t]); return Promise.resolve(); }, write: async (items) => { for (const it of items) for (const t of it.types) window.__copied.push([t, await (await it.getType(t)).text()]); }, readText: () => Promise.resolve('') };
  try { Object.defineProperty(navigator, 'clipboard', { value: c, configurable: true }); } catch (_e) { /* */ }
});
const got = async (w) => { const c = await p.evaluate(() => window.__copied.splice(0)); note(w, c.filter((x) => x[0] === 'text' || x[0] === 'text/plain').map((x) => x[1].slice(0, 90))); };
const tapMark = async (sel) => { const at = await p.evaluate((s) => { const e = document.querySelector('.pager-page.is-active ' + s + ' .scripture-ref-text mark'); if (!e) return null; e.scrollIntoView({ block: 'center', behavior: 'instant' }); const b = e.getClientRects()[0]; return [b.x + b.width / 2, b.y + b.height / 2]; }, sel); if (!at) return note('no mark in ' + sel); await sleep(300); await p.touchscreen.tap(at[0], at[1]); await sleep(700); };
await r.go('?p=study:matthew-16:1', 1500);
await r.choose('study:matthew-16:panel-s0', words); await r.press(/^Copy$/, { within: '[aria-label$="Text selection actions"]' }); await got('toolbar copy');
await r.choose('study:matthew-16:panel-s0', words); await r.press(/^green highlight/, { within: '[aria-label$="Text selection actions"]' });
await tapMark('[data-hl-key="study:matthew-16:panel-s0"]'); await r.press(/^Copy$/, { within: '.ann-chip' }); await got('chip copy, one copy on the page');
const cop = (w) => p.evaluate((w) => [w, ...[...document.querySelectorAll('.pager-page.is-active [data-hl-key$="-s0"]')].filter((e) => e.getClientRects().length).map((e) => e.dataset.hlKey + ' also ' + (e.dataset.hlAlso || '-') + ' marks ' + e.querySelectorAll('mark').length + ' text-part marks ' + e.querySelectorAll('.scripture-ref-text mark').length)], w).then((x) => note(x));
await r.tapEl('.pager-page.is-active #v-18 .verse-notes-mark', { into: 'center' }); await cop('opened'); await r.shot('studies-45-opened');
await tapMark('[data-hl-key="study:matthew-16:panel-s0"]'); await r.press(/^Copy$/, { within: '.ann-chip' }); await got('chip copy, two copies on the page'); await cop('after'); await r.shot('studies-45-after');
await tapMark('[data-hl-key="study:matthew-16:18-s0"]'); await r.press(/^Copy$/, { within: '.ann-chip', soft: true }); await got('chip copy at the verse, two copies');
await done();
