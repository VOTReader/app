// A footnote's three doors and the way back: is its card open again, and does the page stand where it stood?
import { reader, check, note, done, sleep } from '../lib.mjs';
const [engine, build] = process.argv.slice(2);
const r = await reader({ engine, build, w: 390, h: 780 });
const card = () => r.page.evaluate(() => { const d = document.querySelector('.note-card.open, .note-card.is-open, .note-card:not([inert])'); return d && d.getClientRects().length && d.getAttribute('aria-hidden') !== 'true' ? (d.getAttribute('aria-label') || '') + ' · ' + (d.querySelector('.note-card-ref,h2,h3') || d).textContent.trim().slice(0, 40) : null; });
await r.go('?p=letter:the-wide-path:1', 1500);
for (const door of [/^Read chapter/, /^Compare/, /Scripture Web/]) {
  await r.tapEl('.pager-page.is-active .fn-ref', { into: 'center', after: 900 });
  const was = [await card(), await r.top()];
  const d = await r.press(door, { soft: true, wait: 1500, after: 2000 });
  if (!d) { note(String(door), 'no such door', (await r.names()).slice(-8)); await r.press('Close', { soft: true, wait: 300 }); continue; }
  const there = (await r.where()).title;
  await r.press(/^Back|^Close/, { after: 1500 });
  const now = [await card(), await r.top()];
  note(r.name, d, '→', there, '| was', was, '| back', now, (await r.where()).title);
  await r.press('Close', { soft: true, wait: 300, after: 500 });
  if (!/Wide Path/.test((await r.where()).title)) await r.go('?p=letter:the-wide-path:1', 1500);
}
await done();
