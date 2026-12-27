// a second number tapped while the first card is open; that one double-tapped; the same number again after half a second; mouse; Enter and Space
import { reader, check, note, done, sleep } from '../lib.mjs';
const [engine = 'chromium', build = 'd'] = process.argv.slice(2);
const id = 'it-is-time';
const label = (r) => r.page.evaluate(() => { const c = document.querySelector('.note-card.open'); return c ? c.getAttribute('aria-label') : null; });
const lit = (r) => r.page.evaluate(() => [...document.querySelectorAll('[data-note-open]')].map((e) => e.textContent.trim()).join(','));
const focus = (r) => r.page.evaluate(() => { const a = document.activeElement; return a === document.body ? 'body' : (a.getAttribute('aria-label') || a.textContent || a.tagName).trim().slice(0, 30) + (a.closest('.note-card') ? ' (in the card)' : ''); });
const pos = (r, n) => r.page.evaluate((n) => { const c = document.querySelector('.pager-page.is-active .screen-scroll'); const e = [...c.querySelectorAll('.fn-ref')].find((x) => x.textContent.trim() === String(n)); if (!e) return null; const b = e.getBoundingClientRect(); return { x: b.left + b.width / 2, y: b.top + b.height / 2 }; }, n);
const toY = (r, n, y) => r.page.evaluate(({ n, y }) => { const c = document.querySelector('.pager-page.is-active .screen-scroll'); const e = [...c.querySelectorAll('.fn-ref')].find((x) => x.textContent.trim() === String(n)); c.scrollTop += e.getBoundingClientRect().top - y; }, { n, y });
{ // touch
  const r = await reader({ engine, build, w: 390, h: 780 }); await r.go('?p=letter:' + id + ':0', 1500);
  // two numbers near each other
  const near = await r.page.evaluate(() => { const c = document.querySelector('.pager-page.is-active .screen-scroll'); const a = [...c.querySelectorAll('.fn-ref')].map((e) => ({ n: e.textContent.trim(), y: e.getBoundingClientRect().top + c.scrollTop })); let best = null; for (let i = 1; i < a.length; i++) { const d = a[i].y - a[i - 1].y; if (d > 60 && (!best || d < best.d)) best = { a: a[i - 1].n, b: a[i].n, d }; } return best; });
  note('near', near);
  await toY(r, near.a, 120); await sleep(400);
  const T = async (p) => r.page.touchscreen.tap(p.x, p.y);
  await T(await pos(r, near.a)); await sleep(900); note('first', await label(r), 'lit', await lit(r));
  let p = await pos(r, near.b); note('second stands at', p); if (p.y < 480) { await T(p); await sleep(900); check((await label(r)) === 'Footnote ' + near.b, 'second number shows its own', await label(r) + ' lit ' + await lit(r));
    await T(await pos(r, near.b)); await sleep(700); check((await label(r)) === null, 'the same number after 0.9 s closes', await label(r)); }
  await toY(r, near.a, 120); await sleep(300); await T(await pos(r, near.a)); await sleep(900); p = await pos(r, near.b); await T(p); await sleep(150); await T(p); await sleep(900); check((await label(r)) === 'Footnote ' + near.b, 'second number double-tapped over the first card', await label(r));
  await T(await pos(r, near.b)); await sleep(700); note('then once more', await label(r));
  for (const gap of [300, 520, 600, 800]) { await toY(r, near.a, 120); await sleep(300); p = await pos(r, near.a); await T(p); await sleep(gap); await T(p); await sleep(800); note('same number after ' + gap + ' ms:', await label(r)); if (await label(r)) { await T(p); await sleep(700); note('   and a third time', await label(r)); } }
  for (const g of [[150, 150], [250, 300], [300, 300]]) { p = await pos(r, near.a); await T(p); await sleep(g[0]); await T(p); await sleep(g[1]); await T(p); await sleep(800); note('triple ' + g, await label(r)); if (await label(r)) { await T(p); await sleep(700); } }
  await r.close();
}
{ // mouse and keyboard at 1280
  const r = await reader({ engine, build, w: 1280, h: 800, touch: false }); await r.go('?p=letter:' + id + ':0', 1500);
  await toY(r, 1, 300); await sleep(300); let p = await pos(r, 1);
  await r.page.mouse.dblclick(p.x, p.y); await sleep(900); check(await label(r) === 'Footnote 1', '1280 mouse double click', await label(r) + ' focus ' + await focus(r)); await r.shot('letters-rail-open');
  await r.page.mouse.click(p.x, p.y); await sleep(700); check(await label(r) === null, '1280 click again closes', await label(r) + ' focus ' + await focus(r));
  // keyboard
  await r.page.evaluate(() => { const c = document.querySelector('.pager-page.is-active .screen-scroll'); c.querySelector('.fn-ref').focus(); }); note('focus', await focus(r));
  await r.page.keyboard.press('Enter'); await sleep(900); note('Enter opens', await label(r), 'focus', await focus(r));
  await r.page.keyboard.press('Escape'); await sleep(700); note('Escape', await label(r), 'focus', await focus(r));
  await r.page.keyboard.press('Space'); await sleep(900); note('Space opens', await label(r), 'focus', await focus(r), 'top', await r.top());
  await r.page.keyboard.press('Escape'); await sleep(700); note('Escape', await label(r), 'focus', await focus(r));
  await r.page.keyboard.press('Enter'); await sleep(120); await r.page.keyboard.press('Enter'); await sleep(900); note('Enter twice quickly', await label(r), 'focus', await focus(r));
  await r.page.keyboard.press('Enter'); await sleep(900); note('Enter once more', await label(r), 'focus', await focus(r));
  await r.close();
}
{ // keyboard on a phone's width (a keyboard joined to a phone, or a narrow window)
  const r = await reader({ engine, build, w: 390, h: 780, touch: false }); await r.go('?p=letter:' + id + ':0', 1500);
  await r.page.evaluate(() => { const c = document.querySelector('.pager-page.is-active .screen-scroll'); const e = c.querySelector('.fn-ref'); e.scrollIntoView({ block: 'center' }); e.focus(); });
  await r.page.keyboard.press('Enter'); await sleep(900); note('390: Enter opens', await label(r), 'focus', await focus(r));
  const order = []; for (let i = 0; i < 7; i++) { await r.page.keyboard.press('Tab'); order.push(await focus(r)); } note('390: Tab goes', order);
  await r.page.keyboard.press('Escape'); await sleep(700); note('390: Escape', await label(r), 'focus', await focus(r));
  await r.page.keyboard.press('Enter'); await sleep(120); await r.page.keyboard.press('Enter'); await sleep(900); note('390: Enter twice quickly', await label(r), 'focus', await focus(r));
  await r.close();
}
await done();
