/* e2e-tabs: a finger turns the page, and the tabs are the pages he left open.

     - the page that slides in under the finger IS the next one: the same elements, words, heights and place down the page before the
       finger lifts as after the turn, so nothing flashes, jumps or comes in late. Both ways, on a page of every kind, over the edge of
       a book and of a volume;
     - the arrow at the foot goes to the same page as the finger;
     - what is being read aloud reads on while the page turns;
     - every open tab has a card with its page drawn on it; a card opens its page where he was on it; a closed tab is gone; and all of
       it is there again when the app is opened anew. */
import { end, openApp, share } from './walk-kit.mjs';
import { pageName } from '../app/src/main/assets/src/utils/page-names.js';
import { navOfPlace, readingOrder } from '../app/src/main/assets/src/utils/reading-order.js';

/** In the page: the page on the glass and the one beside it, as the eye has them. */
function installPages() {
  const w = /** @type {any} */ (window), on = () => document.querySelector('.pager-page.is-active');
  const beside = (/** @type {number} */ way) => {
    const a = on(); if (!a) return null;
    const r = a.getBoundingClientRect();
    return [...document.querySelectorAll('.pager-page')].find((p) => Math.round((p.getBoundingClientRect().left - r.left) / r.width) === way) || null;
  };
  /** Every element of a page: what it is, how high, whether it shows, its words; and how far down the page stands. @param {Element | null} p */
  const drawn = (p) => {
    const col = p && p.querySelector('.screen-scroll'); if (!col) return null;
    return [`stands at ${Math.round(col.scrollTop)}`, ...[...col.querySelectorAll('*')].flatMap((e) => {
      if (!e.checkVisibility()) return [];
      return `${e.tagName.toLowerCase()}.${[...e.classList].sort().join('.')} ${getComputedStyle(e).visibility === 'hidden' ? 'hidden' : Math.round(e.getBoundingClientRect().height)} ${e.children.length ? '' : (e.textContent || '').trim().slice(0, 40)}`;
    })];
  };
  w.__pages = { on: () => drawn(on()), beside: (/** @type {number} */ way) => drawn(beside(way)), mark: (/** @type {number} */ way) => { w.__next = beside(way); return !!w.__next; }, turned: () => on() === w.__next };
}

/** A finger draws the page over and lifts. @param {any} app @param {1 | -1} way 1 the next page, -1 the one before */
async function turn(app, way) {
  const { page } = app, hand = (app.hand ??= await page.createCDPSession()), y = 420, from = way === 1 ? 310 : 50;
  const touch = (/** @type {string} */ type, x = 0) => hand.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x, y, id: 1 }] });
  await app.until((/** @type {number} */ n) => !!(/** @type {any} */ (window).__pages.beside(n)), 'the page beside is drawn', way);
  await touch('touchStart', from);
  for (let i = 1; i <= 12; i++) await touch('touchMove', from - way * i * 20);
  await page.evaluate(() => /** @type {any} */ (window).__rest.frame());
  const was = await page.evaluate((/** @type {number} */ n) => { const p = /** @type {any} */ (window).__pages; p.mark(n); return p.beside(n); }, way);
  await touch('touchEnd');
  await app.until(() => /** @type {any} */ (window).__pages.turned(), 'the page that slid in is the page');
  await app.rest();
  const is = await page.evaluate(() => /** @type {any} */ (window).__pages.on());
  const k = was && is ? Array.from({ length: Math.max(was.length, is.length) }, (_, i) => i).find((i) => was[i] !== is[i]) : -1;
  if (k !== undefined) app.fault(k < 0 ? 'there was no page beside' : `the page changes once it is turned: “${was[k] || 'nothing'}” before, “${is[k] || 'nothing'}” after`);
  return page.evaluate(() => location.pathname);
}

/** From here to the next page and back: inside a book, over the edge of one, and wherever one kind of page or one volume ends and the
 *  next begins. @type {[string, string][]} */
const TURNS = [['john-3', 'john-4'], ['genesis-50', 'exodus-1'], ['the-seventh-day', '']];
const order = readingOrder().map(navOfPlace), names = order.map((nav) => nav && pageName(nav));
order.forEach((nav, i) => {   // (a letter that stands in two collections has one name, and opens in the first)
  const next = order[i + 1]; if (nav && next && nav.screen !== next.screen && names.indexOf(names[i]) === i) TURNS.push([names[i], names[i + 1]]);
});
const some = async (/** @type {any} */ app) => { await app.up(); };
const turns = share(3, { at: '/john-3', before: installPages }, [...TURNS], async (app, [from, to]) => {
  await app.visit('/' + from);
  const next = await turn(app, 1);
  if (to ? next !== '/' + to : next === '/' + from) app.fault(`the next page is ${next}`);
  const back = await turn(app, -1);
  if (back !== '/' + from) app.fault(`the way back leads to ${back}`);
  await app.tap({ name: /^Next/ });
  const arrow = await app.page.evaluate(() => location.pathname);
  if (arrow !== next) app.fault(`the arrow goes to ${arrow}, the finger to ${next}`);
}, some);

const tabs = (async () => {
  const app = await openApp({ at: '/john-3', before: installPages }), { page } = app; await app.up(); await app.rest();
  const cards = () => app.until(() => { const c = [...document.querySelectorAll('.tab-switcher .tab-tile')]; return c.length && c.every((t) => t.querySelector('.page-picture')?.shadowRoot?.childElementCount) && c.map((t) => (t.querySelector('.tab-tile-open')?.getAttribute('aria-label') || '').replace(/\. Tab.*/, '')); }, 'a page is drawn on every card');
  const place = () => page.evaluate(() => Math.round(/** @type {any} */ (document.querySelector('.pager-page.is-active .screen-scroll')).scrollTop));
  // the voice reads on
  app.at('read aloud');
  await page.evaluate(() => { const w = /** @type {any} */ (window); w.AudioPlayer.playBibleBook({ volKey: w.BIBLE_AUDIO_EDITIONS['brm-kjv'].volKey, bookId: 'john', label: 'KJV', chapterNum: 3 }); });
  const heard = () => page.evaluate(() => { const s = /** @type {any} */ (window).AudioPlayer.getState(); return { t: s.time, on: s.status === 'playing', key: (s.queue[s.qi] || {}).key }; });
  await app.until(() => { const s = /** @type {any} */ (window).AudioPlayer.getState(); return s.status === 'playing' && s.time > 0.3; }, 'it reads');
  const a = await heard(); await turn(app, 1); const b = await heard();
  if (!b.on || b.key !== a.key || b.t < a.t) app.fault(`the reading does not go on while the page turns: ${JSON.stringify([a, b])}`);
  await page.evaluate(() => /** @type {any} */ (window).AudioPlayer.stop());
  // three tabs
  app.at('tabs');
  await app.visit('/the-seventh-day');
  await page.evaluate(() => { /** @type {any} */ (document.querySelector('.pager-page.is-active .screen-scroll')).scrollTop = 900; }); await app.rest();
  const stood = await place();
  for (const name of ['psalms', 'answers']) {
    await app.tap('.tabs-nav-btn'); await app.tap('.tab-switcher-new'); await app.go(name); app.at('tabs');
  }
  await app.tap('.tabs-nav-btn');
  let now = await cards();
  if (now.length !== 3) app.fault(`three tabs are open, ${now.length} cards are there: ${now.join(', ')}`);
  await app.tap({ name: /^The Seventh Day/ });
  if (Math.abs(await place() - stood) > 2) app.fault(`he was at ${stood} in the letter, its card opens it at ${await place()}`);
  await app.tap('.tabs-nav-btn'); await app.tap({ name: /^Close Psalm/ }); now = await cards();
  if (now.length !== 2) app.fault(`one tab was closed, ${now.length} cards are left: ${now.join(', ')}`);
  app.at('opened anew');
  await app.visit('/'); await app.tap('.tabs-nav-btn');
  const again = await cards();
  if (again.join() !== now.join()) app.fault(`the tabs were ${now.join(', ')} and are ${again.join(', ')}`);
})();
await Promise.all([turns, tabs]);
end(`${TURNS.length} pages turned there, back and by the arrow; the tabs are kept`);
