// old addresses, addresses at the edge, junk: what opens
import { reader, check, note, done, sleep, card, line, rows } from './kit.mjs';
const [, , engine = 'chromium', build = 'd', part = '0'] = process.argv;
const all = [
  '?p=bible:john:3:16&web=verse', '?p=bible:john:3:16&web=chapter', '?p=bible:john:3:16&web=verses:1', '?p=bible:john:3:16&web=verses:0',
  '?p=bible:john:3:99&web=verse', '?p=bible:john:3:99&web=verses:3', '?p=bible:john:3:36&web=verses:3', '?p=bible:revelation:22:21&web=verses:9',
  '?p=bible%3Ajohn%3A3%3A16&web=verse', '?p=bible%3Ajohn%3A3%3A16&web=verses%3A3', '?p=bible:john:3:16&web=verses:', '?p=bible:john:3:16&web=nothing',
  '?p=bible:matthew:1:22&web=verses:2', '?p=bible:matthew-plain:1:22&web=verses:2', '?p=bible:john:99:1&web=verse', '?p=letter:the-wide-path:1&web=verse',
  '?web=verse', '?p=bible:john:3:16&web=verses:999',
];
const n = 6, p = +part;
for (const q of all.slice(p * n, p * n + n)) {
  const r = await reader({ engine, build });
  const t = Date.now();
  await r.page.goto('/index.html' + q, { waitUntil: 'load' });
  await r.page.waitForFunction(() => { const s = document.getElementById('root'); return s && !s.inert && !document.getElementById('opening') && (document.querySelector('.sw-panel .sw-panel-title') || document.querySelector('.pager-page.is-active .screen-scroll')); }, null, { timeout: 15000 }).catch(() => {});
  await sleep(700);
  const c = await card(r);
  const w = await r.page.evaluate(() => ({ title: document.title, opening: !!document.getElementById('opening'), said: (document.getElementById('opening') || { innerText: '' }).innerText.replace(/\s+/g, ' ').slice(0, 160), led: (document.querySelector('[data-led-to]') || { getAttribute() { return null; } }).getAttribute('data-hl-key') }));
  note(q.padEnd(50), '→', c.screen === 'web' ? line(c) : 'PAGE ' + w.title, w.opening ? 'OPENING STILL UP: ' + w.said : '', w.led ? 'lit ' + w.led : '', (Date.now() - t) + ' ms', r.errors.length ? r.errors.slice(0, 2) : '');
  await r.close();
}
await done();
