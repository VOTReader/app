import { reader, check, note, done, sleep, SHOTS } from './lib.mjs';
export { reader, check, note, done, sleep, SHOTS };
export const at = (r) => r.page.evaluate(() => { const c = document.querySelector('.pager-page.is-active .screen-scroll') || [...document.querySelectorAll('.screen-scroll')].find((x) => !x.closest('[inert]') && x.clientHeight > 200); if (!c) return { title: document.title };
  const b = c.getBoundingClientRect(); const e = [...c.querySelectorAll('[data-hl-key]')].find((x) => { const q = x.getBoundingClientRect(); return q.height && q.bottom > b.top + 60; });
  const pill = [...document.querySelectorAll('.fiu-pill, .find-pill, .find-bar')].filter((e) => e.getClientRects().length && !e.closest('[inert]')).map((e) => e.textContent.trim().replace(/\s+/g, ' ').slice(0, 50)).join('|');
  return { top: Math.round(c.scrollTop), max: c.scrollHeight - c.clientHeight, title: document.title.replace(' — VOTReader', '').slice(0, 40), key: e && e.getAttribute('data-hl-key'), off: e && Math.round(e.getBoundingClientRect().top - b.top), pill }; });
export const search = async (r, q, { wait = 20000 } = {}) => {
  await r.press(/^Search/, { after: 700 });
  await r.page.keyboard.type(q, { delay: 15 }); await sleep(300); await r.page.keyboard.press('Enter');
  const t = Date.now(); let n = 0, same = 0;
  while (Date.now() - t < wait) { const k = await r.page.evaluate(() => document.querySelectorAll('.srch-card').length); if (k && k === n) { if (++same > 3) break; } else same = 0; n = k; await sleep(300); }
  return r.page.evaluate(() => [...document.querySelectorAll('.srch-card')].map((e) => e.textContent.trim().replace(/\s+/g, ' ').slice(0, 70)).slice(0, 8));
};
export const room = async (r, name) => { await r.press(/^(More|Menu|More options|Options)/, { soft: true, wait: 1500, after: 600, quiet: true }); const m = await r.press(new RegExp('^' + name), { soft: true, wait: 1500, after: 1300, quiet: true }); return [m, await r.page.title()]; };
export const back = (r, after = 2400) => r.press(/^(Back|Go back)/, { soft: true, wait: 1500, after, quiet: true });
