// the network cut after the web's first opening: a letter, a study, another version, a share, an address
import { reader, check, note, done, sleep, fromHome, goTo, card, line, rows, cardUp, webUp } from './kit.mjs';
const [, , engine = 'chromium', build = 'd', sw = 'block', tr = 'nkjv'] = process.argv;
const r = await reader({ engine, build, sw, settings: { translation: tr } });
await fromHome(r); await goTo(r, 'John 3:16'); await cardUp(r, 1200);
note(line(await card(r)), '| words:', (await r.text('.sw-verse-text')).slice(0, 80));
if (sw === 'allow') note('worker', await r.page.evaluate(async () => { const t = Date.now(); const g = await Promise.race([navigator.serviceWorker.ready.then((x) => x.active && x.active.state), new Promise((q) => setTimeout(() => q('not in 8 s'), 8000))]); return [g, Date.now() - t]; }));
await r.ctx.setOffline(true); note('— the network is cut');
await goTo(r, 'Isaiah 53:5'); await cardUp(r, 600); note(line(await card(r)), '| words:', (await r.text('.sw-verse-text') || '').slice(0, 80)); await r.shot('webb-o2-card');
await r.press(/^(Cited )?[Ii]n the Volumes/, { within: '.sw-panel', after: 600 });
note('cited', await r.page.evaluate(() => [...document.querySelectorAll('.sw-cite')].slice(0, 4).map((e) => e.innerText.replace(/\s+/g, ' ').slice(0, 160)))); await r.shot('webb-o2-cited');
const told = () => r.page.evaluate(() => ({ title: document.title, toast: [...document.querySelectorAll('.vot-toast, [id^="vot-toast"]')].filter((e) => e.getClientRects().length).map((e) => e.textContent.trim()), body: ((document.querySelector('.pager-page.is-active') || document.querySelector('.route-fallback') || { innerText: '' }).innerText || '').replace(/\s+/g, ' ').slice(0, 160), fallback: (document.querySelector('.route-fallback') || { innerText: '' }).innerText.replace(/\s+/g, ' ').slice(0, 200) }));
for (const what of [/^Open study|^Open .* where it cites/]) {
  const p = await r.press(what, { within: '.sw-panel', soft: true, after: 2500, wait: 1500 }); note('pressed', p, await told()); await r.shot('webb-o2-study');
  if (p) { await r.press(/^Back/, { soft: true, after: 1200 }); await webUp(r, 300).catch(() => note('no web')); note('back', line(await card(r))); }
}
await goTo(r, 'John 14:6'); await cardUp(r, 500); await r.press(/^(Cited )?[Ii]n the Volumes/, { within: '.sw-panel', soft: true, after: 600 });
const letters = await r.page.evaluate(() => [...document.querySelectorAll('.sw-cite button')].map((b) => b.getAttribute('aria-label') || b.textContent.trim()).filter((x) => /^Open/.test(x))); note('letters', letters.slice(0, 5));
{ const p = await r.press(/^Open .* where it cites|^Open letter/, { within: '.sw-panel', soft: true, nth: 0, after: 2500 }); note('pressed', p, await told()); await r.shot('webb-o2-letter'); if (p) { await r.press(/^Back/, { soft: true, after: 1200 }); note('back', line(await card(r))); } }
{ const p = await r.press(/^Open in reader/, { within: '.sw-panel', soft: true, after: 1800 }); note('reader', p, await told()); }
note('errors', r.errors.length, [...new Set(r.errors)].slice(0, 5));
await done();
