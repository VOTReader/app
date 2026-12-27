// Deep in a long study note, the notes switched off from the page's menu: where does he stand? args engine build w scale chapter fractions
import { reader } from '../lib.mjs';
const sleep = (m) => new Promise((q) => setTimeout(q, m));
const [engine = 'chromium', build = 'next', w = '390', scale = '1', ch = '16', fr = '0.7,0.31', to = 'Off'] = process.argv.slice(2);
for (const f of fr.split(',').map(Number)) {
  const r = await reader({ engine, build, w: +w, h: +w > 1000 ? 800 : 780, scale: +scale }); await r.go('?p=study:matthew-' + ch + ':1', 2500);
  const st = () => r.page.evaluate(() => { const c = document.querySelector('.pager-page.is-active .screen-scroll') || [...document.querySelectorAll('.screen-scroll')].find((x) => !x.closest('[inert]')), t = c.getBoundingClientRect().top, vs = [...c.querySelectorAll('[data-hl-key]:not([role=button])')].map((e) => [e.getAttribute('data-hl-key').split(':').pop(), Math.round(e.getBoundingClientRect().top - t), Math.round(e.getBoundingClientRect().height)]).filter((x) => x[2] > 0); const above = vs.filter((x) => x[1] + x[2] <= 0).pop(), on = vs.filter((x) => x[1] + x[2] > 0 && x[1] < c.clientHeight); const el = document.elementFromPoint(innerWidth / 2, 300); return { top: Math.round(c.scrollTop), of: c.scrollHeight, verseAbove: above && above[0], on: on.map((x) => x[0] + '@' + x[1]).join(' '), at300: (el && el.textContent.trim().replace(/\s+/g, ' ').slice(0, 60)) }; });
  await r.press(/^More/, { after: 600 }); await r.press(/^Study notes/, { after: 700 }); await r.press(/^In the text/, { within: '[role=dialog]', after: 1000 });
  await r.page.evaluate((f) => { const c = document.querySelector('.pager-page.is-active .screen-scroll') || [...document.querySelectorAll('.screen-scroll')].find((x) => !x.closest('[inert]')); c.scrollTop = Math.round(c.scrollHeight * f); }, f); await sleep(700);
  const was = await st(); await r.shot('studies-s72-a-' + build + '-' + f);
  await r.press(/^More/, { after: 600 }); await r.press(/^Study notes/, { after: 700 }); await r.press(new RegExp('^' + to), { within: '[role=dialog]', after: 1000 });
  const now = await st(); await r.shot('studies-s72-b-' + build + '-' + f);
  console.log(engine, build, w, scale, 'Matthew', ch, 'at', f, '| notes in the text:', JSON.stringify(was), '|', to + ':', JSON.stringify(now)); await r.close();
}
process.exit(0);
