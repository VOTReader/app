/* e2e-pages: every page of the app is opened, as the reader with the hardest phone has it: 360 px wide, large text (180 %), the
   phone's own wide serif, and the oldest browser we serve (Chrome 108). At that one stop everything is asked of it (walk-look.js):
   nothing cut, broken, squeezed or out of reach, all of it to be read in the dark and the light, no error on the way.

   The pages come from the app's own table (utils/page-names.js), so a new one is walked the day it is there. Of the 2,150 pages for
   reading, which come in some twenty kinds, it is the one with the longest name of each kind, opened by its address as a link opens
   it. A reader's own pages are seen with nothing in them yet, upright and on its side, and with his marks, notes and places.
   And every letter and sign is drawn in a face the app ships.

   -v   tells each page and its time */
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { runInNewContext } from 'node:vm';
import { ASSETS } from './e2e-read-serve.mjs';
import { end, share, wrong } from './walk-kit.mjs';
import { namedPages, pageName } from '../app/src/main/assets/src/utils/page-names.js';
import { navOfPlace, placeName, readingOrder } from '../app/src/main/assets/src/utils/reading-order.js';

const TELL = process.argv.includes('-v');

/** @type {Map<string, { name: string, title: string }>} the longest of each kind */ const read = new Map();
for (const place of readingOrder()) {
  const nav = navOfPlace(place), { title } = placeName(place); if (!nav) continue;
  const had = read.get(nav.screen); if (!had || title.length > had.title.length) read.set(nav.screen, { name: pageName(nav), title });
}
const NAMED = namedPages(), OWN = ['yours', 'journal', 'notes', 'highlights', 'bookmarks', 'links', 'progress', 'history', 'plans'];
const letters = [...read.values()].map((r) => r.name).filter((name) => !NAMED.has(name));
// the Scripture Web has a walk of its own (e2e-sheets --part web): it is drawn by what the others do without
const named = [...NAMED.keys()].filter((name) => name !== 'scripture-web');

// The Answers pages whose own data holds the word "official": the one place where a page could come to say it of the app.
const data = /** @type {any} */ ({}), words = (/** @type {string} */ f) => readFileSync(resolve(ASSETS, f), 'utf8');
for (const f of ['answers.js', 'answers-meta.js']) runInNewContext(words('src/data/' + f).replace(/^const /gm, 'var '), data);
const SAYS = new Set(data.ANSWERS.filter((/** @type {any} */ e) => /\bofficial(ly)?\b/i.test(JSON.stringify([e, data.ANSWERS_META[e.id]]))).map((/** @type {any} */ e) => e.title));
const claims = [...new Set(readingOrder().filter((p) => SAYS.has(placeName(p).title)).map((p) => pageName(navOfPlace(p))))].filter((name) => name && !letters.includes(name) && !NAMED.has(name));

// What stands outside the app's pages: the head, the pages beside it, the manifest, Android's own words.
/** @param {string} file @param {string} said */
const never = (file, said) => { const m = /.{0,40}\bofficial(ly)?\b.{0,40}/i.exec(said); if (m) wrong(`it says “${m[0].trim()}”`, file); };
const plain = (/** @type {string} */ html) => html.replace(/<!--[\s\S]*?-->|<(style|script)[\s\S]*?<\/\1>/gi, ' ');
for (const f of readdirSync(ASSETS).filter((n) => n.endsWith('.html'))) never(f, f === 'index.html' ? plain(words(f).split('</head>')[0]) : plain(words(f)).replace(/<[^>]+>/g, ' '));
never('manifest.json', words('manifest.json'));
const res = resolve(ASSETS, '../res');
for (const d of readdirSync(res)) { const f = resolve(res, d, 'strings.xml'); if (existsSync(f)) never(`${d}/strings.xml`, plain(readFileSync(f, 'utf8')).replace(/<[^>]+>/g, ' ')); }

const at = process.argv.indexOf('--scale'), HARD = { scale: at < 0 ? 1.8 : Number(process.argv[at + 1]), android: true, floor: true, state: { settings: { fontStyle: 'classic' } } };
let n = 0;
/** Every letter and sign is drawn in a face the app ships: one that is not falls to whatever a phone has, or to an empty box. @param {any} app @param {string} at */
async function faces(app, at) {
  const ask = app.ask ||= await app.page.createCDPSession().then(async (/** @type {any} */ c) => { await c.send('DOM.enable'); await c.send('CSS.enable'); return c; });
  // (but Hebrew, which every phone has of its own) each kind of letter on the page once, in a box out of sight: asked of each paragraph it would take as long as the rest of the walk
  const kinds = await app.page.evaluate(async () => {
    const of = /** @type {Map<string, Set<string>>} */ (new Map()), all = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT); let t;
    const add = (/** @type {CSSStyleDeclaration} */ c, /** @type {string} */ said) => { const key = [c.fontFamily, c.fontWeight, c.fontStyle].join('|'), had = of.get(key) || new Set(); of.set(key, had); for (const ch of said) if (!/[\s\p{M}\p{C}\p{Script=Hebrew}]/u.test(ch)) had.add(ch); };
    while ((t = all.nextNode())) { const el = t.parentElement; if (el && t.nodeValue?.trim() && !/^(SCRIPT|STYLE|NOSCRIPT|OPTION)$/.test(el.tagName) && el.checkVisibility()) add(getComputedStyle(el), t.nodeValue); }
    for (const el of document.body.querySelectorAll('*')) for (const p of ['::before', '::after']) { const c = getComputedStyle(el, p), m = /^"(.+)"$/.exec(c.content); if (m && el.checkVisibility()) add(c, m[1]); }
    const box = document.body.appendChild(document.createElement('div')); box.id = 'faces'; box.style.cssText = 'position:fixed;left:-9999px;top:0';
    for (const [key, set] of of) { const s = box.appendChild(document.createElement('span')); [s.style.fontFamily, s.style.fontWeight, s.style.fontStyle] = key.split('|'); s.textContent = [...set].join(' '); }
    box.getBoundingClientRect(); await document.fonts.ready;
    return [...of.keys()];
  });
  const { root } = await ask.send('DOM.getDocument', { depth: 0 }), { nodeIds } = await ask.send('DOM.querySelectorAll', { nodeId: root.nodeId, selector: '#faces > span' });
  for (const [i, nodeId] of nodeIds.entries()) {
    const { fonts } = await ask.send('CSS.getPlatformFontsForNode', { nodeId });
    if (TELL) console.log('       ', kinds[i], '=>', fonts.map((/** @type {any} */ f) => `${f.familyName}${f.isCustomFont ? '' : ' (NOT OURS)'} ${f.glyphCount}`).join(', '));
    for (const f of fonts) if (!f.isCustomFont) {
      await app.page.evaluate((/** @type {number} */ k) => { const s = /** @type {Element} */ (document.querySelectorAll('#faces > span')[k]); for (const ch of (s.textContent || '').split(' ')) { const b = document.createElement('b'); b.style.font = 'inherit'; b.textContent = ch; s.append(b); } }, i);
      const { nodeIds: one } = await ask.send('DOM.querySelectorAll', { nodeId, selector: 'b' }), which = [];
      for (const id of one) if ((await ask.send('CSS.getPlatformFontsForNode', { nodeId: id })).fonts.some((/** @type {any} */ q) => q.familyName === f.familyName && !q.isCustomFont)) which.push((await ask.send('DOM.getOuterHTML', { nodeId: id })).outerHTML.replace(/<[^>]+>/g, ''));
      app.fault(`${which.join(' ')} in ${f.familyName}, a face the app does not ship (${kinds[i]})`, at);
    }
  }
  await app.page.evaluate(() => document.getElementById('faces')?.remove());
}
/** @param {any} app @param {string} name @param {string} [at] */
const see = async (app, name, at = name) => {
  const t = Date.now();
  if (NAMED.has(name)) await app.go(name); else await app.visit('/' + name);
  await app.look(at); await faces(app, at); n++;
  if (TELL) console.log(`${String(Date.now() - t).padStart(6)} ms  ${at}`);
};
await Promise.all([
  share(1, HARD, [...OWN], (app, name) => see(app, name, name + ', empty'), (app) => app.up()),
  share(1, { ...HARD, width: 640, height: 360 }, [...OWN, 'home', 'listen', 'the-seventh-day'], (app, name) => see(app, name, name + ', on its side'), (app) => app.up()),
  share(4, HARD, [...letters, ...claims, ...named], see, (app) => app.settleIn()),
]);
end(`${n} pages opened, each can be read and pressed`);
