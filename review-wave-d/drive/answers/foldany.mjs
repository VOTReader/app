// Fold switched on in section k with its heading `under` px under the bar (negative: read on in it): does the section's name stand under the head? args engine build w scale sections unders topic
import { reader, check, note, done, sleep, settle } from './kit.mjs';
const [engine = 'chromium', build = 'next', w = '390', scale = '1', ks = '0,5,16', unders = '-600,30,70,150', T = 'regarding-what-is-an-abomination-to-the-lord'] = process.argv.slice(2);
for (const k of ks.split(',').map(Number)) for (const under of unders.split(',').map(Number)) {
  const r = await reader({ engine, build, w: +w, h: +w > 1000 ? 800 : 780, scale: +scale }); await r.go('?p=wtlb:' + T + ':0', 1800);
  const was = await r.page.evaluate(async ({ k, under }) => {
    const h = document.querySelector('.pager-page.is-active [data-ans-sec="' + k + '"]'), c = h.closest('.screen-scroll'), to = c.scrollTop + h.getBoundingClientRect().top - c.getBoundingClientRect().top - under, wait = (m) => new Promise((q) => setTimeout(q, m));
    c.scrollTop = to + 700; await wait(300); for (let i = 9; i >= 0; i--) { c.scrollTop = to + i * 70; await wait(60); } return [h.textContent.trim().slice(0, 24), Math.round(c.scrollTop)]; }, { k, under }); await sleep(500);
  let sw = 'rail';
  if (+w > 1000) await r.page.locator('.ans-rail [role=switch], .ans-rail input[role=switch]').first().click({ force: true });
  else { sw = await r.press(/^Contents:/, { soft: true, wait: 1500, after: 900 }); sw = sw && await r.press(/[Ff]old/, { within: '[role=dialog]', soft: true, wait: 2500, after: 900 }); if (await r.page.evaluate(() => !!document.querySelector('[role=dialog]'))) await r.page.keyboard.press('Escape'); }
  await sleep(900); await settle(r);
  const now = await r.page.evaluate((k) => { const c = document.querySelector('.pager-page.is-active .screen-scroll') || [...document.querySelectorAll('.screen-scroll')].find((x) => !x.closest('[inert]') && x.getClientRects().length), h = c.querySelector('[data-ans-sec="' + k + '"]'); return h ? { top: Math.round(c.scrollTop), max: c.scrollHeight - c.clientHeight, name: Math.round(h.getBoundingClientRect().top - c.getBoundingClientRect().top), folds: c.querySelectorAll('.ans-fold').length } : { gone: document.title }; }, k);
  check(now.folds > 0 && ((now.name >= 0 && now.name <= 200) || now.top >= now.max - 2), [engine, build, w, scale, 'section', k, 'name', under, 'under the bar'].join(' '), JSON.stringify(was) + ' ' + JSON.stringify(now) + ' ' + sw); await r.close();
}
await done();
