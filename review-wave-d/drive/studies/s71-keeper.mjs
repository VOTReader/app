// The notes switch from many places of a chapter: what stands at the top before and after. args engine build chapter scale  (prints one row a try; two builds are then compared row by row)
import { reader } from '../lib.mjs';
const sleep = (m) => new Promise((q) => setTimeout(q, m));
const [engine = 'chromium', build = 'next', ch = '16', scale = '1'] = process.argv.slice(2);
const r = await reader({ engine, build, scale: +scale }); await r.go('?p=study:matthew-' + ch + ':1', 2500);
const n = await r.page.evaluate(async () => {
  const wait = (m) => new Promise((q) => setTimeout(q, m)); const out = [];
  const col = () => document.querySelector('.pager-page.is-active .screen-scroll') || [...document.querySelectorAll('.screen-scroll')].find((x) => !x.closest('[inert]'));
  const btn = (w) => [...col().querySelectorAll('.rd-study-switch button, .rd-study-switch [role=radio], .rd-study-switch input')].find((b) => (b.textContent.trim() || b.getAttribute('aria-label') || (b.closest('label') || {}).textContent || '').startsWith(w));
  const at = () => { const c = col(), t = c.getBoundingClientRect().top; for (const e of c.querySelectorAll('[data-hl-key]:not([role=button])')) { const b = e.getBoundingClientRect(); if (b.height > 0 && b.bottom > t + 1 && !e.closest('[hidden]')) return e.getAttribute('data-hl-key').split(':').slice(1).join(':') + '@' + Math.round(b.top - t); } return 'none'; };
  if (!btn('Off')) return ['no switch: ' + [...col().querySelectorAll('.rd-study-switch *')].map((x) => x.tagName + ' ' + x.textContent.trim().slice(0, 12)).join(' | ')];
  btn('In the text').click(); await wait(500);
  const H = col().scrollHeight;
  for (const f of [0.04, 0.1, 0.17, 0.24, 0.31, 0.4, 0.5, 0.6, 0.7, 0.8, 0.9]) {
    col().scrollTop = Math.round(H * f); await wait(200); const row = [f, 'inline ' + at()];
    for (const to of ['Off', 'In the text', 'At the end', 'In the text', 'At the end', 'Off', 'In the text']) { btn(to).click(); await wait(180); row.push(to + ' ' + at()); }
    out.push(row.join(' | ')); btn('In the text').click(); await wait(100);
  }
  return out;
});
for (const l of n) console.log(l); await r.close(); process.exit(0);
