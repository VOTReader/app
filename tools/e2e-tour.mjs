/* e2e-tour: "Show me around" and every task of "What you can do", by a clumsy hand, on a small phone with large text and on its side.

   At every stop the rings are around what the card speaks of, the card stands whole beside them and can be read (walk-look.js), and
   a tap anywhere else does nothing, to the tour or to the page behind. However it is left (to its end, Skip, Back, Escape, a reload),
   it is as if it had not been: no shade, ring or card, and his page, his place, his tabs, History and marks as they were. A task's
   ring is open: a finger on the thing does it. And from the welcome page the tour ends on a clean Home. */
import { end, openApp, PATIENCE } from './walk-kit.mjs';
import { holdWord } from './select-driver.mjs';
import { TOUR_STEPS, TOUR_TASKS } from '../app/src/main/assets/src/utils/tour-steps.js';
import { escapeRe } from '../app/src/main/assets/src/utils/escape-re.js';

const SMALL = { width: 360, height: 640, scale: 1.8 }, SIDE = { width: 800, height: 360, scale: 1.8 };

const TWICE = 450;   // two touches within this are one to the tour (TourOverlay.jsx TWICE_MS): a hand that means the second one waits

/** What must be the same afterwards: the page, his place on it and everything kept. */
const kept = (/** @type {any} */ app) => app.page.evaluate(() => {
  const w = /** @type {any} */ (window); w.__flushPersistState?.((/** @type {any} */ u) => u);   // his place is written down a moment after the scroll: now, for both readings
  const st = w.StateStore.get(), place = (/** @type {any} */ [page, at]) => [page, Math.round(at.y), at.anchorKey, Math.round(at.anchorOff)];
  return {
    page: document.querySelector('h1')?.textContent, place: Math.round(document.querySelector('.screen-scroll')?.scrollTop || 0), body: [...document.body.classList].filter((c) => !/scroll-restoring|keyboard-nav/.test(c)).sort().join(' '),
    tabs: JSON.stringify(st.tabs, (k, v) => (k === 'scrollPositions' ? Object.entries(v).filter(([, at]) => at.y).map(place) : k === 'leftAt' && v ? place(v) : k === 'views' ? Object.entries(v).filter(([, at]) => at.find || (at.open || []).length) : v)), tab: st.activeTabIdx,
    read: JSON.stringify([st.lastReadChapters, st.readItems]), history: JSON.stringify(w.HistoryStore._cache || null), marks: JSON.stringify(w.AnnotationStore._cache || null), playing: w.AudioPlayer.getState().status,
  };
});
const clean = (/** @type {any} */ app) => app.until(() => !document.querySelector('.tour-shade, .tour-ring, .tour-card, .tour-mark, [style*="scroll-margin"]'), 'nothing of the tour is left');
/** @param {any} app @param {any} before */
async function gone(app, before) {
  await clean(app); await app.rest();
  let now = await kept(app);   // the page is put back at his place a moment after it is drawn
  for (const end = Date.now() + PATIENCE / 4; Object.keys(before).some((k) => before[k] !== now[k]) && Date.now() < end;) { await app.rest(); now = await kept(app); }
  for (const k of Object.keys(before)) if (before[k] !== now[k]) { let i = 0; const a = String(before[k]), b = String(now[k]); while (a[i] === b[i]) i++; app.fault(`${k} changed: ${a.slice(Math.max(0, i - 40), i + 60)} => ${b.slice(Math.max(0, i - 40), i + 60)}`); }
}

/** The stop as it is drawn: gives a point in its ring, and points that are neither ring nor card. @param {any} app @param {any} step @param {boolean} [look] */
async function stop(app, step, look = true) {
  await app.until((/** @type {string} */ t) => document.querySelector('.tour-card .tour-title')?.textContent === t && !!document.querySelector('.tour-ring'), `the card “${step.title}” and its ring`, step.title);
  await new Promise((r) => setTimeout(r, TWICE)); await app.rest();
  const s = await app.page.evaluate((/** @type {any[][]} */ parts) => {
    const box = (/** @type {Element} */ e) => { const r = e.getBoundingClientRect(); return { l: r.left, t: r.top, r: r.right, b: r.bottom }; }, W = innerWidth, H = innerHeight;
    const c = /** @type {Element} */ (document.querySelector('.tour-card')), card = box(c), rings = [...document.querySelectorAll('.tour-ring')].map(box), bad = [];
    const things = parts.flatMap(([sel, text]) => [...document.querySelectorAll(sel)].filter((e) => {
      const b = e.getBoundingClientRect();
      return (!text || (e.textContent || '').includes(text)) && b.width > 0 && document.elementsFromPoint(b.left + b.width / 2, b.top + b.height / 2).some((q) => e.contains(q) || (q.contains(e) && q !== document.documentElement && q !== document.body));
    })).map(box);
    const all = { l: Math.min(...things.map((b) => b.l)), t: Math.min(...things.map((b) => b.t)), r: Math.max(...things.map((b) => b.r)), b: Math.max(...things.map((b) => b.b)) };
    const round = (/** @type {any} */ r, /** @type {any} */ b) => Math.abs(r.l + r.r - b.l - b.r) < 16 && Math.abs(r.t + r.b - b.t - b.b) < 16 && r.r - r.l >= Math.min(b.r - b.l, W - 8) - 1 && r.b - r.t >= Math.min(b.b - b.t, H - 8) - 1;
    const out = (/** @type {any} */ b) => b.l < 0 || b.t < 0 || b.r > W || b.b > H, over = (/** @type {any} */ a, /** @type {any} */ b) => a.l < b.r && a.r > b.l && a.t < b.b && a.b > b.t;
    if (!rings.every((r) => [...things, all].some((b) => round(r, b)))) bad.push('a ring is not around what the card speaks of');
    if (rings.some(out)) bad.push('a ring leaves the screen');
    if (out(card)) bad.push('the card leaves the screen');
    if (rings.some((r) => over(r, card))) bad.push('the card covers what it speaks of');
    if (!c.contains(document.activeElement)) bad.push('the keyboard is not in the card');
    const last = rings[rings.length - 1], free = [[8, H / 2], [W / 2, 8], [W - 8, H - 8], [W * 0.7, H * 0.8], [40, 30]].filter(([x, y]) => ![card, ...rings].some((b) => x >= b.l - 1 && x <= b.r + 1 && y >= b.t - 1 && y <= b.b + 1));
    return { bad, ring: [(last.l + last.r) / 2, (last.t + last.b) / 2], free };
  }, step.parts.map((/** @type {any} */ p) => [p.selector, p.text || '']));
  for (const b of s.bad) app.fault(b);
  if (look) await app.look();
  return s;
}
/** Taps beside the ring, which are to do nothing. @param {any} app @param {number[][]} free */
async function clumsy(app, free) {
  const under = () => app.page.evaluate(() => [document.querySelector('.screen-scroll')?.scrollTop, location.pathname, document.querySelector('.tour-title')?.textContent, document.querySelectorAll('[role=dialog]').length].join(' · '));
  const was = await under();
  for (const [x, y] of free) await app.page.touchscreen.tap(x, y);
  await app.rest();
  const is = await under(); if (is !== was) app.fault(`a tap beside the ring did something: ${was} => ${is}`);
}

/** A reader in the middle of a letter, who has opened Settings. @param {any} size */
async function reader(size) {
  const app = await openApp(size);
  await app.visit('/the-wide-path');
  await app.page.evaluate(() => { /** @type {any} */ (document.querySelector('.pager-page.is-active .screen-scroll')).scrollTop = 600; }); await app.rest();
  await app.go('settings');
  await app.page.evaluate(() => [...document.querySelectorAll('button')].find((b) => /^Show me around/.test(b.textContent || ''))?.scrollIntoView({ block: 'center' }));
  await app.until(() => { const s = /** @type {any} */ (window).StateStore.get(), at = s.tabs[s.activeTabIdx || 0].scrollPositions.settings; return at && Math.abs(at.y - /** @type {any} */ (document.querySelector('.screen-scroll')).scrollTop) < 2; }, 'the app has his place on the page');
  return app;
}
const start = (/** @type {any} */ app) => app.tap({ name: /^Show me around/ }, { rest: false });

const LEAVE = /** @type {Record<string, (app: any) => Promise<any>>} */ ({
  Skip: (app) => app.tap({ name: /^Skip/ }), Back: (app) => app.page.goBack({ timeout: 2000 }).catch(() => null), Escape: (app) => app.page.keyboard.press('Escape'),
  'a reload': async (app) => { await app.page.reload({ waitUntil: 'domcontentloaded', timeout: 2 * PATIENCE }); await app.up(); },
});
/** What a finger on each task's thing does. @type {Record<string, () => boolean>} */
const DOES = {
  larger: () => /Text size/.test(document.body.innerText), continue: () => /The Wide Path/.test(document.querySelector('h1')?.textContent || '') && !!document.querySelector('.letter-para'),
  find: () => !!document.querySelector('input[type="search"], .search-input'), translation: () => /Bible translation/.test(document.querySelector('[role="dialog"]')?.textContent || ''), bookmark: () => !!document.querySelector('.nav-bookmark-btn-active'),
  plan: () => !!document.querySelector('.plans-screen'), hear: () => /** @type {any} */ (window).AudioPlayer.getState().status !== 'idle', voice: () => /** @type {any} */ (window).AudioPlayer.getState().status !== 'idle',
  offline: () => /Downloads/.test(document.querySelector('h1')?.textContent || ''), songs: () => /Songs/.test(document.querySelector('h1')?.textContent || ''), highlight: () => !!document.querySelector('.sel-toolbar'),
  journal: () => !!document.querySelector('[contenteditable="true"], textarea'), backup: () => true,   // with nothing written there is nothing to save
};
const list = async (/** @type {any} */ app) => { await app.tap({ name: /^What you can do/ }); };
const row = (/** @type {any} */ t) => ({ name: new RegExp('^' + escapeRe(t.title)) });

/** @type {(() => Promise<void>)[]} */
const todo = [
  ...[['small', SMALL], ['on its side', SIDE]].map(([name, size]) => async () => {
    const app = await reader(size), before = await kept(app); await start(app);
    for (const [i, step] of TOUR_STEPS.entries()) {
      app.at(`${name}, stop ${i + 1}, ${step.title}`);
      const s = await stop(app, step); await clumsy(app, s.free);
      await app.touch(...s.ring);   // the ring is the next step
    }
    app.at(`${name}, at its end`); await gone(app, before);
  }),
  async () => {
    const app = await reader(SMALL), before = await kept(app);
    for (const [k, [way, leave]] of Object.entries(LEAVE).entries()) {
      const at = Math.min(k + 1, TOUR_STEPS.length - 1);
      await start(app); app.at(`${way} at stop ${at + 1}`);
      for (let i = 0; i < at; i++) { await stop(app, TOUR_STEPS[i], false); await app.tap({ name: /^Next/ }); }
      await stop(app, TOUR_STEPS[at], false); await leave(app); await gone(app, before);
    }
  },
  async () => {
    const app = await reader(SMALL); await list(app);
    for (const [i, t] of TOUR_TASKS.entries()) {
      app.at(t.title); await app.tap(row(t), { rest: false });
      const s = await stop(app, t); await clumsy(app, s.free);
      const way = ['Back', 'Escape', 'Done'][i % 3]; app.at(`${t.title}, ${way}`);
      if (way === 'Done') await app.tap({ name: /^Done/ }); else await LEAVE[way](app);
      await clean(app); await app.until(() => /What you can do/.test(document.querySelector('h1')?.textContent || ''), 'the list again'); await app.rest();
    }
  },
  ...TOUR_TASKS.map((t) => async () => {
    const app = await reader({ width: 412, height: 860 }); await list(app); app.at('the thing itself: ' + t.title);
    await app.tap(row(t), { rest: false });
    const s = await stop(app, t, false);
    await app.until(() => !!document.querySelector('.tour-shade.is-live'), 'the ring is open');
    if (t.mark) await app.page.evaluate(holdWord, { x: s.ring[0], y: s.ring[1] });   // a Chrome without a phone chooses no word at a hold
    else await app.touch(...s.ring);
    await app.until(DOES[t.id], 'a finger on it does it'); await clean(app);
  }),
  async () => {
    const app = await openApp({ ...SMALL, state: null }); app.at('from the welcome page');
    await start(app);
    for (const step of TOUR_STEPS) { const s = await stop(app, step, false); await app.touch(...s.ring); }
    await clean(app); await app.until(() => !!document.querySelector('.home-tile'), 'Home');
    if (await app.page.evaluate(() => /** @type {any} */ (window).HistoryStore._cache?.length)) app.fault('History holds the pages of the tour');
  },
];
await Promise.all(Array.from({ length: 8 }, async () => { for (let walk = todo.shift(); walk; walk = todo.shift()) await walk(); }));
end(`${TOUR_STEPS.length} stops and ${TOUR_TASKS.length} tasks, and nothing of them is left behind`);
