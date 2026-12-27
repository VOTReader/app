// where the keyboard is after the web was opened by a link with a card
import { reader, check, note, done, sleep, card, line, openWeb } from './kit.mjs';
const [, , engine = 'webkit', build = 'd', q = '?p=bible:john:3:16&web=verse', w = '1280', h = '800'] = process.argv;
const r = await reader({ engine, build, w: +w, h: +h });
await r.page.addInitScript(() => { window.__f = []; const t0 = performance.now(); const say = (k) => (e) => { const t = e.target; window.__f.push(Math.round(performance.now() - t0) + ' ' + k + ' ' + (t && t.tagName ? t.tagName + '.' + String(t.className).slice(0, 24) : t === document ? 'document' : 'window')); }; for (const k of ['focusin', 'focusout']) document.addEventListener(k, say(k), true); });
await openWeb(r, q, { ms: 700 });
const focus = () => r.page.evaluate(() => { const a = document.activeElement; return (a ? a.tagName + '.' + String(a.className).slice(0, 40) : null) + ' hasFocus ' + document.hasFocus(); });
note(build, engine, 'focus', await focus()); await sleep(2500); note(build, engine, 'focus later', await focus());
note(await r.page.evaluate(() => window.__f.join(' | ')));
await r.page.keyboard.press(']'); await sleep(800); note('key ] → open', (await card(r)).open);
await done();
