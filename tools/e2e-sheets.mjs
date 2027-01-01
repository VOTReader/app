/* e2e-sheets: on one page of every kind, one button of every kind is pressed, and what opens is looked at.

   Nothing here names a button or a page: the pages come from the app's own table (utils/page-names.js, utils/reading-order.js), the
   buttons from the page. So a new menu is walked the day it is there, and a reworded one asks for nothing.

   What has to hold:
     - a button that says it opens something (aria-haspopup) opens it;
     - nothing lies over a button;
     - what opens can be read and pressed on a small phone with large text, in both themes (walk-look.js);
     - none of it ends in an error.

   --part yours|read|listen|web   which of the app's pages (each part is a walk of its own)      -v   tells each press
   --only NAME,NAME               these pages alone */
import { end, MARKED, PATIENCE, share } from './walk-kit.mjs';
import { COLLECTIONS } from '../app/src/main/assets/src/data/scripture-resolution.js';
import { askOfPage, namedPages, pageName } from '../app/src/main/assets/src/utils/page-names.js';
import { navOfPlace, readingOrder } from '../app/src/main/assets/src/utils/reading-order.js';

const arg = (/** @type {string} */ k) => { const i = process.argv.indexOf('--' + k); return i < 0 ? '' : process.argv[i + 1]; };
const PART = arg('part'), ONLY = arg('only').split(',').filter(Boolean), TELL = process.argv.includes('-v');
const DEEP = 3, MANY = PART === 'read' ? 4 : 8;   // so many presses from a page; of more buttons of one kind than this, the first

const partOf = (/** @type {string} */ screen) => (screen === 'scripture-web' ? 'web' : /^audio-/.test(screen) ? 'listen'
  : /^(library|journal|notes|highlights|bookmarks|links|my-progress|history|reading-plans|search|settings|about|write)/.test(screen) ? 'yours' : 'read');
/** The collections show their pages in the same few ways: one of each. */
const ALIKE = new Map(COLLECTIONS.flatMap((c) => [[c.indexScreen, 'index'], [c.letterScreen, c.letterScreen.replace(/^(?!answers).*-/, '')]]));
/** One page of each kind, by its name. */
const kinds = new Map([['letter', MARKED]]);
for (const [screen, name] of [...[...namedPages()].map(([name, nav]) => [nav.screen, name]), ...readingOrder().flatMap((p) => { const nav = navOfPlace(p); return nav ? [[nav.screen, pageName(nav)]] : []; })]) {
  const kind = ALIKE.get(screen) || screen; if (!kinds.has(kind)) kinds.set(kind, name);
}
const starts = [...kinds].filter(([kind, name]) => (ONLY.length ? ONLY.includes(name) : partOf(kind) === PART)).map(([, name]) => name);

const t0 = Date.now(), tell = (/** @type {string} */ s) => { if (TELL) console.log(((Date.now() - t0) / 1000).toFixed(1).padStart(6) + ' ' + s); };
const NAMED = namedPages(), hasName = (/** @type {string} */ name) => NAMED.has(name) || !!askOfPage(name);

/** In the page: where the reader is, what he can press, and where to put the finger. */
function installDoors() {
  const w = /** @type {any} */ (window), L = w.__look; let turn = false;
  const nameOf = (/** @type {any} */ e) => (e.getAttribute('aria-label') || e.textContent).trim().replace(/\s+/g, ' ').slice(0, 60);
  const sigOf = (/** @type {any} */ e) => [e.tagName.toLowerCase() + (e.getAttribute('class') || '').split(/\s+/).filter((/** @type {string} */ c) => c && !/^(is|has)-/.test(c)).sort().map((/** @type {string} */ c) => '.' + c).join(''), e.hasAttribute('aria-haspopup') ? 'opens' : e.hasAttribute('aria-expanded') ? 'unfolds' : ''].join(' ').trim();
  /** What leads somewhere. Not: a switch or a choice, what takes something away, the tab bar, a way out of the app. */
  const all = () => [...L.root().querySelectorAll('button,[role=button],[role=tab],[role=menuitem],a[href]')].filter((e) => {
    if (e.disabled || e.closest('.tabbar') || e.matches('.is-danger,[role=switch],[role=radio],[role=menuitemradio],[role=checkbox],[aria-selected=true]')) return false;
    if (e.matches('a[href]') && (e.target === '_blank' || e.origin !== location.origin)) return false;
    if (!L.drawn(e) || L.unseen(e)) return false;
    const r = L.shown(e); return r.width > 2 && r.right > 2 && r.left < innerWidth - 2;
  });
  w.__doors = {
    where() {
      const open = L.layers(), top = open[open.length - 1], t = top && document.getElementById(top.getAttribute('aria-labelledby'));
      const head = [...document.querySelectorAll('h1')].find((e) => L.drawn(e) && L.onGlass({ ...e.getBoundingClientRect().toJSON(), top: 2, bottom: 9 }));
      return { page: location.pathname.slice(1), head: head ? nameOf(head) : '', open: open.length, layer: top ? `${L.kindOf(top)} “${top.getAttribute('aria-label') || (t ? nameOf(t) : '')}”` : '' };
    },
    list(/** @type {number} */ many) {
      const by = new Map();
      for (const e of all()) { const k = sigOf(e); if (!by.has(k)) by.set(k, { names: new Set(), bar: !!e.closest('.top-nav,.audio-bar') || e.matches('.tabs-nav-btn') }); by.get(k).names.add(nameOf(e)); }
      return [...by].flatMap(([sig, { names, bar }]) => [...names].slice(0, names.size > many ? 1 : many).map((name) => ({ sig, name, bar, any: names.size > many })));
    },
    /** @param {any} d */
    spot(d) {
      const same = all().filter((e) => sigOf(e) === d.sig), e = same.find((x) => nameOf(x) === d.name) || (d.any ? same[0] : null);
      if (!e) return null;
      e.scrollIntoView({ block: 'center', behavior: 'instant' });
      const on = (turn = !turn) && [...function* () { for (let p = e.parentElement; p; p = p.parentElement) yield p; }()].find((p) => /auto|scroll/.test(getComputedStyle(p).overflowY) && p.scrollHeight > p.clientHeight);
      if (on) on.scrollBy({ top: 80, behavior: 'instant' });   // two in one place are a double tap
      const q = e.getClientRects()[0] || e.getBoundingClientRect(), x = Math.max(1, Math.min(innerWidth - 2, q.left + q.width / 2)), y = q.top + q.height / 2, h = document.elementFromPoint(x, y);
      return { x, y, under: !h ? 'nothing' : h === e || e.contains(h) || h.contains(e) ? '' : L.kindOf(h) };
    },
  };
}
const same = (/** @type {any} */ a, /** @type {any} */ b) => !!a && a.page === b.page && a.head === b.head && a.open === b.open && a.layer === b.layer;
const said = (/** @type {any[]} */ path) => path.map((p) => (typeof p === 'string' ? p : `“${p.name.slice(0, 24)}”`)).join(' > ');
/** One reader's hands. @param {any} app */
function hands(app) {
  const { page } = app;
  const where = async () => {
    const w = await page.evaluate(async (/** @type {number} */ ms) => { const w = /** @type {any} */ (window), why = await w.__rest.rest(ms); return { ...w.__doors.where(), why }; }, PATIENCE / 2);
    if (w.why) app.fault(`it does not come to rest: ${w.why}`);
    return w;
  };
  const back = async () => { await page.keyboard.press('Escape'); return where(); };
  /** Presses it if it is there, once what lies over it in passing (a message, the title that slides in) is gone. @param {any} d */
  const press = async (d) => {
    const ask = () => page.evaluate((/** @type {any} */ d) => /** @type {any} */ (window).__doors.spot(d), d);
    let s = await ask();
    for (const end = Date.now() + PATIENCE / 3; s && s.under && Date.now() < end;) { await where(); s = await ask(); }
    if (!s || s.under) return s;
    await app.touch(s.x, s.y);
    return s;
  };
  /** Goes to a place by the way it was found, and if that does not lead there, from the page loaded afresh; null when a step of the
   *  way is gone. @param {any[]} path @param {any} [here] what is to stand there */
  const go = async (path, here) => {
    for (const afresh of [false, true]) {
      let w = await where();
      for (let i = 0; i < 4 && w.open && !afresh; i++) w = await back();
      if (afresh || w.open || !NAMED.has(path[0])) await app.visit('/' + path[0]);
      else {   // by way of another page: one that is open already would stay as it is, with what was opened on it
        if (w.page === path[0]) { await page.evaluate(() => /** @type {any} */ (window).__goHome()); await where(); }
        await page.evaluate((/** @type {string} */ n) => /** @type {any} */ (window).__openPage(n), path[0]);
      }
      w = await where();
      // a button may say something else by now (Play, Pause): then the first of its kind
      for (const d of path.slice(1)) { const s = w && await press({ ...d, any: true }); if (!s || s.under) tell(`    (${afresh ? 'afresh: ' : ''}“${d.name}” ${s ? 'is under ' + s.under : 'is gone'})`); w = s && !s.under ? await where() : null; }
      if (w && here && !same(w, here)) tell(`    (${afresh ? 'afresh: ' : ''}${JSON.stringify(w)} instead of ${JSON.stringify(here)})`);
      if (w && (!here || same(w, here))) return w;
    }
    return null;
  };
  return { where, back, press, go };
}

const pressed = new Set(), seen = new Set(); let presses = 0;
/** One place, which has been looked at: each kind of button there is pressed that has not been yet, and where it leads is a place of its
 *  own. @param {any} app @param {any[]} path how the reader came there @param {any} here what stands there */
async function explore(app, path, here) {
  const { page } = app, { where, back, press, go } = app.hands, at = said(path), pad = '  '.repeat(path.length);
  const kind = here.layer || `${path[0]} ${here.head}`, doors = await page.evaluate((/** @type {number} */ n) => /** @type {any} */ (window).__doors.list(n), MANY);
  let now = here;
  for (const d of doors) {
    const key = d.bar ? 'bar ' + d.sig : `${kind} ${d.sig} ${d.any ? '' : d.name}`;
    if (pressed.has(key) || (d.bar && PART && PART !== 'read')) continue;   // the bars are the same on every page: one part presses theirs
    pressed.add(key);
    if (!same(now, here)) { now = await go(path, here) || await go(path); if (!now) { tell(`${pad}LOST: no way back to ${at}`); return; } here = now; }
    const s = await press(d), to = said([...path, d]);
    if (!s) { tell(`${pad}gone: ${d.sig} “${d.name}”`); continue; }
    app.at(at);
    if (s.under) { app.fault(`${s.under} lies over the button “${d.name}” (${d.sig})`); continue; }
    presses++; app.at(to);
    now = await where(); if (await app.keepSize()) now = await where();   // asked once it is at rest: a busy machine draws the other size late
    const opens = / opens$/.test(d.sig), unfolds = / unfolds$/.test(d.sig);
    for (const end = Date.now() + PATIENCE / 3; opens && same(now, here) && Date.now() < end;) now = await where();
    if (same(now, here)) { if (opens) app.fault(`nothing opens (${d.sig})`); else if (unfolds) await app.look(); tell(`${pad}stays: ${d.sig} “${d.name}”`); continue; }
    const what = now.layer || `${now.page}|${now.head}`, fresh = !seen.has(what) && (now.open > here.open || now.page === here.page || !hasName(now.page));   // (a page with a name is a start of its own, or its kind is)
    tell(`${pad}${d.sig} “${d.name}” => ${what}${fresh ? ', new' : ''}`);
    if (fresh) {
      seen.add(what); await app.look();
      // of two that are made alike (the cards of two verses) both are looked at, and the buttons of one are pressed
      const make = now.layer.split(' ')[0] + ' ' + (await page.evaluate((/** @type {number} */ n) => /** @type {any} */ (window).__doors.list(n).map((/** @type {any} */ x) => x.sig), MANY)).sort().join(' ');
      if (path.length < DEEP && !(now.layer && seen.has(make))) { seen.add(make); await explore(app, [...path, d], now); }
    }
    now = await back();
  }
}

await share(PART === 'web' ? 1 : PART === 'read' ? 7 : 4, { scale: Number(arg('scale')) || 1.8, android: true, drawn3d: PART === 'web' }, [...starts], async (app, name) => {
  app.at(name);
  const here = await app.hands.go([name]); seen.add(here.page + '|' + here.head);
  tell(name); await app.look();
  await explore(app, [name], here);
}, async (app) => {
  await app.page.evaluateOnNewDocument(installDoors);
  await app.settleIn();
  app.hands = hands(app);
});
end(`${presses} buttons pressed from ${starts.length} pages, ${[...seen].filter((s) => /[|“]/.test(s)).length} places seen`);
