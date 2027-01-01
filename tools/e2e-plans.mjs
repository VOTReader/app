/**
 * tools/e2e-plans.mjs - living with a reading plan, for weeks, on a phone (12-22).
 *
 * WHY. Corbin asked for a plan to be "a self-contained container while they are reading", with it plain whether his other
 * reading counts. So every case here begins with a reader who has reading of his own under way (Psalm 23, a little way
 * down), then lives in a plan: with touches, the phone's Back, and the app closed and opened again on another day. After
 * every case his own reading has not moved: History, Continue reading and every page's place are what they were.
 *
 *   list         six plans under Active, Inactive and Finished: paused, started, started over and deleted, each undone; a finger
 *                that taps twice; the way back from each page, and from a plan opened on Home
 *   start        a new plan of the Volumes by a reader who has read in them: it begins at the first letter, or where he is
 *   first        a plan of several shelves, two days of it: by swipe, by the Next card (which checks off what was only glanced
 *                at), Done, Home, the next morning
 *   missed       three days missed, caught up each of the four ways, in a plan by amount, by minutes and by an end date
 *   change       a plan under way: another part, the pace, an end date, weekdays, a break, the place, its name; not saved, saved
 *                and undone; what was read stays
 *   days         the calendar: a date with more, with less, skipped, put back, read today, a break begun there
 *   eight        a day of eight short readings, its list opened in the middle; and one of twenty and more
 *   wait         paused on its own page, and gone on with two weeks later; one kept for later, and started
 *   finished     the last reading of a plan, "You finished it", deleted and brought back, and started over
 *   two          two plans: the end of one's day opens the other's, and the way out is then the other's page
 *   old          all 36 plans as the app before the overhaul stored them: opened, and read in
 *   listen       the voice turns the day's pages and ends on the day's page: letters (one with no recording is passed
 *                over), and Matthew
 *   side         a footnote's chapter, a related letter, the study notes: each comes back to the plan
 *   away         Settings, History, Search and Reading plans from the menu, another tab, the app closed in the middle of a
 *                page and on a side trip
 *   screen       full screen and auto-scroll
 *   fits         every page of a plan at 360 px, at 180% text and on a wide screen, dark and light, with a long name:
 *                nothing runs off, nothing is under something else
 *
 * Run (after npm run build; ~11 min):  node tools/e2e-plans.mjs [--only RE] [--shard I/N] [--shots DIR]
 *   --shard 2/4  the second quarter of a long case (missed, old, fits), to run its parts beside each other
 *   --shots  a picture of each page looked at, DIR/<case>-<page>.png
 */
import { oldRun, openReader, sleep } from './e2e-plans-lib.mjs';
import { newRun, dayItems } from '../app/src/main/assets/src/data/plan-engine.js';
import { itemId, picksTracks, wholeItems } from '../app/src/main/assets/src/data/plan-builder.js';
import { newSet, planOfSet } from '../app/src/main/assets/src/utils/plan-set.js';

const argv = process.argv.slice(2);
const opt = (/** @type {string} */ k) => { const i = argv.indexOf(k); return i >= 0 ? argv[i + 1] : ''; };
/** A long case in parts, run beside each other: `--shard 2/4` is the second quarter of it. @template T @param {T[]} all @returns {T[]} */
const mine = (all) => { const [i, n] = (opt('--shard') || '1/1').split('/').map(Number); return all.filter((_x, k) => k % n === i - 1); };
const ONLY = opt('--only') ? new RegExp(opt('--only')) : null, SHOTS = opt('--shots');
const NOW = '2026-12-22T09:30';

/** @type {string[]} */ const fails = [];
let id = '';
/** @param {any} ok @param {string} what @param {any} [saw] */
function check(ok, what, saw) {
  console.log((ok ? 'ok   ' : 'BAD  ') + id.padEnd(9) + what + (ok || saw === undefined ? '' : '\n              saw: ' + JSON.stringify(saw).slice(0, 700)));
  if (!ok) fails.push(id + ': ' + what);
}

/** A plan made by the app's own builder, counting only its own reading. @param {any[]} picks @param {any} pace @param {any} [over] */
const planOf = (picks, pace, over = {}) => ({ ...newRun(/** @type {any} */ ({ plan: 'custom', name: 'My plan', tracks: picksTracks(picks), share: 'side', pace }), new Date(2026, 11, 22, 9)), countAnywhere: false, ...over });
/** Only its own reading counts: what a new plan is. @param {string} name @param {any} [over] */
const old = (name, over) => oldRun(name, { countAnywhere: false, ...over });

/** @type {any} */ let d = null;
let own = '';
/** A reader with a chapter of his own open, and these plans. @param {any} [o] */
async function reader(o = {}) {
  if (d) await d.close();
  d = await openReader({ at: NOW, nav: { screen: 'bible-ch', bookId: 'psalms', chapterNum: 23 }, out: SHOTS, ...o });
  await d.scrollTo(200); await sleep(700);
  await d.root('Read');
  own = await d.outside();
  if (!/ch:psalms:23/.test(own)) throw new Error('the reader has no reading of his own: ' + own);
}
/** What must be true at the end of every case. @param {string} [when] */
async function ownStays(when = '') {
  const now = await d.outside();
  check(now === own, 'his own reading has not moved' + (when && ': ' + when), { was: own, is: now });
}
const NEXT = '.pl-read:not(.is-done) > .pl-read-open';
const go = async () => { await d.tap('', NEXT); await sleep(500); };
const intoPlan = async () => { await d.plan(); await go(); };
const menu = async (/** @type {string} */ row) => { await d.tap('More', '.pm-bar .nav-more-btn'); await d.tap(row, 'button'); await sleep(500); };
const shot = (/** @type {string} */ name) => d.shot(id + '-' + name);
/** The page on screen is this one, in the plan. @param {string} what @param {{ h1?: string | RegExp, bar?: string | RegExp, parts?: string | RegExp, lit?: string, plan?: boolean, side?: boolean, screen?: string }} want */
async function on(what, want) {
  const w = await d.where(), is = (/** @type {any} */ v, /** @type {any} */ x) => x === undefined || (x instanceof RegExp ? x.test(v) : typeof x === 'string' ? v === x : v === x);
  check(is(w.h1, want.h1) && is(w.bar, want.bar) && is(w.parts, want.parts) && is(w.lit, want.lit) && is(w.screen, want.screen) && w.plan === (want.plan !== false) && w.side === !!want.side, what, w);
  return w;
}
/** Read the page to its end and go on, by swipe or by the card at its end. @param {'swipe' | 'card'} [by] */
async function readOn(by = 'swipe') {
  await d.read();
  if (by === 'card') { await d.tap('Next', '.pager-page.is-active .bottom-nav-card'); await sleep(600); } else await d.swipe('next');
}
/** The plan's page: how far and when it ends; and today's readings by name. */
const line = () => d.text('.pl-top');
const day = () => d.page.evaluate(() => [...document.querySelectorAll('.pl-day .pl-read')].map((r) => (r.classList.contains('is-done') ? '+' : '') + /** @type {any} */ (r.querySelector('.pl-read-name')).textContent).join(', '));
const late = () => d.text('.pl-late > b');
const ends = () => d.text('.pl-foot-text');
const page = () => d.text('.screen-scroll');
const toast = () => d.text('.vot-toast.show');
/** The list as it stands: each heading, and under it the name and the button of each card. */
const listed = () => d.page.evaluate(() => [...document.querySelectorAll('.plans-screen .ui-label')].map((l) => l.textContent + ': ' + ([.../** @type {any} */ ((l.closest('.ui-label-row') || l).nextElementSibling).querySelectorAll('.pl-card')].map((c) => c.querySelector('.pl-card-name').textContent + ' (' + c.querySelector('.ui-btn').textContent + ')').join(', ') || 'none')).join(' | '));
/** A date typed into a field. @param {string} label @param {string} value */
const typeDate = async (label, value) => { await d.page.evaluate((/** @type {string} */ l, /** @type {string} */ v) => { const box = [...document.querySelectorAll('.pl-date')].find((x) => /** @type {any} */ (x).innerText.trim().startsWith(l)), i = /** @type {any} */ (box && box.querySelector('input')); Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set?.call(i, v); i.dispatchEvent(new Event('input', { bubbles: true })); i.dispatchEvent(new Event('focusout', { bubbles: true })); }, label, value); await sleep(400); };
/** A finger that taps the same place twice. @param {string} t @param {string} sel */
const twice = async (t, sel) => { const p = await d.find(t, sel); for (let i = 0; i < 2; i++) { await d.page.touchscreen.tap(p.x, p.y); await sleep(120); } await sleep(700); };

/** What runs off the screen, lies cut in a box that hides it, or (in a sheet, on a button, on the plans' own pages) is a word broken in two. Runs in the page. */
function cuts() {
  const w = innerWidth, bad = [];
  for (const e of /** @type {any} */ (document.querySelectorAll('.screen-layout *, [role=dialog] *'))) {
    const r = e.getBoundingClientRect();
    if (r.width < 3 || e.closest('svg, [inert], .pager-page:not(.is-active)') || e.classList.contains('pager-strip') || getComputedStyle(e).visibility === 'hidden') continue;
    const s = getComputedStyle(e);
    if (r.right > w + 1 || r.left < -1) bad.push('off ' + (typeof e.className === 'string' ? e.className : e.tagName) + ' ' + Math.round(r.left) + ' to ' + Math.round(r.right));
    if (e.classList.contains('ui-nowrap') && r.right > /** @type {any} */ (e.parentElement).getBoundingClientRect().right + 1.5) bad.push('out of its row "' + e.textContent + '"');
    if (!e.children.length && e.tagName !== 'INPUT' && s.textOverflow !== 'ellipsis' && /hidden|clip/.test(s.overflowX) && (e.scrollWidth > e.clientWidth + 1 || e.scrollHeight > e.clientHeight + 3)) bad.push('cut "' + e.textContent.slice(0, 40) + '"');
    if (e.closest('[role=dialog], button, .plans-screen')) for (const t of e.childNodes) if (t.nodeType === 3) for (const m of t.data.matchAll(/[\p{L}\p{N}]+/gu)) {
      const g = document.createRange(); g.setStart(t, m.index); g.setEnd(t, m.index + m[0].length);
      if (new Set([...g.getClientRects()].map((q) => Math.round(q.top))).size > 1) bad.push('broken "' + m[0] + '"');
    }
  }
  if (document.documentElement.scrollWidth > w) bad.push('the page is wider than the screen');
  return [...new Set(bad)].slice(0, 5);
}
/** @param {string} name */
async function fits(name) { await shot(name); const bad = await d.page.evaluate(cuts); check(!bad.length, name + ' fits', bad); }

/** @type {Record<string, () => Promise<void>>} */
const CASES = {
  async list() {
    const ruth = (/** @type {any} */ over) => planOf([{ t: 'b', id: 'ruth', some: null }], { mode: 'days', n: 4 }, over);
    const runs = [ruth({ id: 'one', name: 'Ruth' }), planOf([{ t: 'b', id: 'jonah', some: null }], { mode: 'days', n: 4 }, { id: 'two', name: 'Jonah', created: 1 }), old('donetoday', { name: 'Read today' }), old('paused', { name: 'Waits' }), old('stopped', { name: 'Over' }), old('finished', { name: 'Read through' })];
    await reader({ runs }); await d.plans();
    const all = 'Active: Ruth (Pause), Jonah (Pause), Read today (Pause) | Inactive: Waits (Start), Over (Start) | Finished: Read through (Start over)';
    check(await listed() === all, 'the list says how each plan stands, with its one button', await listed()); await shot('list');
    check(/Read today Done today/.test(await page()), 'one done for today says so', (await page()).slice(0, 400));
    await d.tap('Pause Ruth', '.pl-card .ui-btn'); check(/^Paused/.test(await toast()) && /Inactive: Ruth \(Start\), Waits/.test(await listed()), 'Pause pauses at once and says so', [await toast(), await listed()]); await shot('paused');
    await d.tap('Undo', '.vot-undo-btn'); check(await listed() === all, 'and Undo takes it back', await listed());
    await d.tap('Start Waits', '.pl-card .ui-btn'); check(/^Started/.test(await toast()) && /Active: .*Waits \(Pause\)/.test(await listed()), 'Start goes on with it', [await toast(), await listed()]);
    await d.tap('Undo', '.vot-undo-btn'); check(await listed() === all, 'and Undo takes that back too', await listed());
    await twice('Pause Ruth', '.pl-card .ui-btn');
    check((await d.runs()).filter((/** @type {any} */ r) => r.paused).length === 2, 'a finger that taps twice pauses one plan, not the one that came to stand there', await listed()); await d.tap('Undo', '.vot-undo-btn');
    await d.tap('More for Over'); await shot('dots'); await d.tap('Delete', '[role="dialog"] button'); check((await d.runs()).length === 5, 'Delete, under its dots, deletes it'); await d.tap('Undo', '.vot-undo-btn'); check((await d.runs()).length === 6 && await listed() === all, 'and Undo brings it back', await listed());
    await d.tap('More for Read today'); await d.tap('Start over', '[role="dialog"] button'); const again = (await d.runs()).find((/** @type {any} */ r) => r.name === 'Read today'); check(again && !Object.keys(again.ticks).length && again.start === '2026-12-22', 'Start over begins it again today', again && [again.start, again.ticks]); await d.tap('Undo', '.vot-undo-btn'); check(await listed() === all, 'and Undo has the old one back', await listed());
    for (const [name, into, title] of [['Ruth', 'All days', 'Ruth'], ['Ruth', 'Change', 'Change plan'], ['Over', 'All days', 'Over']]) {
      await d.tap(name, '.pl-card-open'); const own1 = (await d.where()).h1; await d.tap(into); const at = (await d.where()).h1; await d.back(); const up = (await d.where()).h1; await d.back();
      check(own1 === name && at === title && up === name && (await d.where()).h1 === 'Reading plans', 'Back from "' + into + '" is the plan, then the list', [own1, at, up, (await d.where()).h1]);
    }
    await d.back(); check((await d.where()).screen === 'library', 'and then where Reading plans was opened', await d.where());
    await d.root('Read'); await d.tap('Reading plan'); await sleep(400); check((await d.where()).h1 === 'Ruth', 'Home\'s own row opens the plan it names', await d.where());
    await d.back(); check((await d.where()).screen === 'home', 'and Back from there is Home', await d.where());
    await ownStays('the list');
  },

  async start() {
    const read = wholeItems({ t: 'l', id: 'one' }).slice(0, 9).map((it) => it.k);
    await reader(); await d.page.evaluate(async (/** @type {string[]} */ ks) => { const x = /** @type {any} */ (window), st = x.StateStore.get(); x.__freezePersistState(true); x.StateStore.set({ ...st, readItems: Object.fromEntries(ks.map((k) => ['v1:' + k, 1])) }); await x.StateStore.whenSaved(); }, read);
    await d.open(); await d.plans(); check(/No plans yet/.test(await page()) && await listed() === '', 'no plan yet: the page says so, with New in its middle', await page()); await shot('none');
    await d.tap('New plan', '.ui-empty button'); await d.tap('The Volumes of Truth', '.pl-pick-box'); await shot('new'); await d.tap('Add', '.pl-foot button');
    check(/Where you are A Word of Warning Schedule Pace 1 letter a day/i.test(await page()), 'its settings: at the first letter, one a day', (await page()).slice(0, 300)); await shot('settings');
    await d.tap('Start', '.pl-foot button'); await sleep(500); check(/^Active: .+ \(Pause\) \| Inactive: none$/.test(await listed()), 'Start: it is in the list', await listed());
    await d.tap('', '.pl-card-open'); await go(); await on('with nothing touched it begins at the first letter, though that was read before', { bar: /Day 1 · 1 of/, h1: 'A Word of Warning' });
    await d.tap('Leave the plan'); await sleep(400); await d.back();
    await d.tap('New', '.pl-new'); await d.tap('The Volumes of Truth', '.pl-pick-box'); await d.tap('Add', '.pl-foot button'); await d.tap('Where you are', '.pl-set'); await d.tap('From where I am'); await d.tap('Done'); await d.tap('Start', '.pl-foot button'); await sleep(500);
    const two = (await d.runs()).pop(); check(two && Object.keys(two.ticks).length === 9 && Object.values(two.ticks).every((v) => v === ''), 'From where I am begins after the nine he has read', two && two.ticks);
    await twice('Pause ', '.pl-card .ui-btn'); check((await d.runs()).filter((/** @type {any} */ r) => r.paused).length === 1, 'two of one name, and Pause tapped twice: only one of them is paused', await listed());
    await ownStays('a new plan');
  },

  async first() {
    await reader();
    await d.plans(); await on('with no plan, Reading plans is the empty list', { plan: false, h1: 'Reading plans' }); await d.tap('New plan', '.ui-empty button');
    await d.tap('The Bible', '.pl-pick-main'); await d.tap('Ruth', '.pl-pick-box'); await d.back(); await d.tap('Collections', '.pl-pick-main'); await d.tap('Letters from Timothy', '.pl-pick-box'); await d.back(); await d.tap('A Return to The Garden', '.pl-pick-main'); await d.tap('Page 1', '.pl-num'); await d.tap('Page 2', '.pl-num'); await shot('garden'); await d.tap('Add', '.pl-foot button');
    check((await d.where()).h1 === 'What to read' && /Side by side One by one Parts Ruth 4 chapters left Letters from Timothy 15 letters left A Return to The Garden 2 pages left/i.test(await page()), 'three shelves are three parts, side by side', (await page()).slice(0, 300)); await shot('parts');
    await d.tap('Done'); await d.tap('Pace', '.pl-set'); await d.tap('Less, Ruth'); await d.tap('Less, Ruth'); await shot('pace'); await d.tap('Done'); await d.tap('Start', '.pl-foot button'); await sleep(500);
    const run = (await d.runs())[0], n = dayItems(run, 0).length;
    check(run && run.countAnywhere === false && run.tracks.length === 3 && n === 4, 'they make one plan, and only its own reading counts', run && [run.countAnywhere, run.tracks.length, n]);
    await d.tap('', '.pl-card-open'); check(await day() === 'Ruth 1, ' + /** @type {any} */ (dayItems(run, 0)[1]).t + ', Page 1, Page 2', 'its page has today\'s four', await day()); await shot('plan');
    await go(); await on('the first reading opens in the plan', { bar: /Day 1/, h1: 'Ruth 1' }); await shot('reading');
    await readOn(); await d.scrollTo(99999); await d.tap('Next', '.pager-page.is-active .bottom-nav-card', 1200); await on('Next, pressed at once, checks a letter off and goes on', { bar: /3 of 4/, parts: /^done done / }); await shot('garden-page');
    await d.swipe('next'); await d.swipe('next'); await sleep(300); const swiped = await d.where();
    if (swiped.screen === 'plan-end' && !/is done/.test(swiped.h1)) { await d.back(); }
    await d.plan(); for (let i = 0; i < 4 && /(^|, )[^+]/.test(await day()); i++) { await go(); await readOn(); if ((await d.where()).screen !== 'plan-end') await d.tap('Leave the plan'); else await d.tap('', '.pm-page .ui-btn'); await sleep(500); }
    check((await day()).split(', ').every((x) => x.startsWith('+')), 'the day is read, the Garden\'s pages too', await day()); await shot('read');
    await d.root('Read'); const home = await page();
    check(/Psalm 23/.test(home), 'Home still goes on with his own Psalm 23', home.slice(0, 260)); await shot('home');
    await ownStays('a day read');
    await d.open('2026-12-23T07:10'); await d.root('Read'); check(/day 2/i.test(await page()), 'the next morning Home says day 2', (await page()).slice(0, 260));
    await intoPlan(); await on('and it opens on day 2', { bar: /Day 2/ });
    const n2 = dayItems((await d.runs())[0], 1).length;
    for (let i = 0; i < n2; i++) await readOn(i % 2 ? 'card' : 'swipe');
    await on('day 2 is done, by swipe and by the Next card', { h1: 'Day 2 is done' });
    await d.tap('Keep reading'); await sleep(500); await on('Keep reading goes on into day 3', { bar: /Day 3/ });
    await ownStays('two days read and a third begun');
  },

  async missed() {
    const psalms = { t: 'b', id: 'psalms', some: null }, set = (/** @type {any} */ pace) => ({ ...newSet(), name: 'Psalms', parts: [{ name: 'Psalms', picks: [psalms], n: 5, at: null }], pace });
    for (const [tag, pace] of /** @type {[string, any][]} */ (mine([['by amount', { mode: 'items', n: 5, date: '' }], ['by minutes', { mode: 'minutes', n: 12, date: '' }], ['by an end date', { mode: 'by', n: 0, date: '2027-01-20' }]]))) {
      const run = /** @type {any} */ (planOfSet(set(pace), new Date(2026, 11, 22, 9)));
      await reader({ runs: [{ ...run, id: 'late' }] }); await intoPlan(); for (let i = (await d.where()).parts.split(' ').length; i > 0; i--) await readOn();
      await d.open('2026-12-26T08:00'); await d.plan(); const was = await line(), behind = (await d.runs())[0];
      if (tag === 'by an end date') {
        check(await late() === '' && /Ends Jan 20, 2027/.test(was) && dayItems(behind, 1).length > dayItems(run, 1).length, tag + ': three days missed, the date holds and each day has a little more', [await late(), was, dayItems(run, 1).length, dayItems(behind, 1).length]); await ownStays(tag); continue;
      }
      check(await late() === '3 days behind', tag + ': three days missed, and it says so', await late()); if (tag === 'by amount') await shot('late');
      for (const way of ['A little more each day', 'Finish later', 'Read it all today', 'Skip what I missed']) {
        await d.tap('Catch up'); if (tag === 'by amount' && way.startsWith('A')) await shot('ways'); await d.tap(way, '[role="dialog"] button'); await sleep(300);
        const now = (await d.runs())[0]; check(await late() === '' && /^Caught up/.test(await toast()) && Object.keys(behind.ticks).every((k) => now.ticks[k] === behind.ticks[k]), tag + ', ' + way + ': not behind any more, and what was read stays', [await late(), await toast(), await line()]);
        if (way.startsWith('Read it all')) check((await day()).split(', ').length * Number((await d.page.evaluate(() => (/All (\d+) readings/.exec(document.body.innerText) || [])[1])) || 1) > 15, tag + ': the missed days are today\'s', await day());
        await d.tap('Undo', '.vot-undo-btn'); check(await late() === '3 days behind' && await line() === was, 'and Undo is as before', [await late(), await line()]);
      }
      await d.tap('Catch up'); await d.tap('Finish later', '[role="dialog"] button'); await sleep(300); await go(); const w = await on('it goes on with day 2', { bar: /Day 2/ });
      for (let i = 0; i < w.parts.split(' ').length; i++) await readOn();
      await on('day 2 is read', { h1: 'Day 2 is done' }); await d.open('2026-12-27T08:00'); await d.plan(); check(await late() === '', 'and the next day nothing is behind', await late());
      await ownStays(tag);
    }
  },

  async change() {
    await reader({ runs: [old('mixedSide', { name: 'Two at once' })] }); await d.plan(); const was = await d.runs(), read = Object.keys(was[0].ticks), before = await line();
    await d.tap('Change'); check(/^Ends /.test(await ends()) && !(await d.has('Save', '.pl-foot button')), 'nothing changed: nothing to save', await ends()); await shot('change');
    await d.tap('What to read', '.pl-set'); await d.tap('Add'); await d.tap('Studies', '.pl-pick-main'); await d.tap('Purity', '.pl-pick-box'); await d.tap('Add', '.pl-foot button'); check(/Purity 6 parts left/.test(await page()), 'a study put in is a part of it', await page()); await shot('what'); await d.tap('Move Purity up'); await d.tap('Done');
    await d.tap('Pace', '.pl-set'); await d.tap('Amount a day', '.ui-seg-item'); await d.tap('More, Purity'); await shot('pace'); await d.tap('Done');
    await d.tap('Week', '.pl-set'); for (let i = 0; i < 9 && await d.has('Less, Saturday'); i++) await d.tap('Less, Saturday', 'button', 150); await d.tap('More, Sunday'); await shot('week'); await d.tap('Done');
    await d.tap('Breaks', '.pl-set'); await typeDate('From', '2026-12-30'); await typeDate('To', '2027-01-02'); await d.tap('Add break'); await shot('breaks'); await d.tap('Done');
    check(/2 chapters|chapter/.test(await page()) && /Sun to Fri|Week/.test(await page()) && /Dec 30 to Jan 2/.test(await page()), 'each row says what is set now', (await page()).slice(0, 400)); check(/was /.test(await ends()), 'and the foot when it ended and when it ends', await ends()); await shot('changed');
    await d.back(); check(/Save the changes\?/.test(await d.text('[role="dialog"]')), 'Back asks', await d.text('[role="dialog"]')); await d.tap('Don', '[role="dialog"] .ui-btn'); check(JSON.stringify(await d.runs()) === JSON.stringify(was) && await line() === before, 'Don\'t save: the plan is as it was', await line());
    await d.tap('Change'); await d.tap('What to read', '.pl-set'); await d.tap('Add'); await d.tap('Studies', '.pl-pick-main'); await d.tap('Purity', '.pl-pick-box'); await d.tap('Add', '.pl-foot button'); await d.tap('Done'); await d.tap('Pace', '.pl-set'); await d.tap('End date', '.ui-seg-item'); await typeDate('', '2027-01-10'); await d.tap('Done'); await d.tap('Save', '.pl-foot button'); await sleep(300);
    const now = (await d.runs())[0]; check(/Ends Jan (9|10), 2027/.test(await line()) && read.every((k) => now.ticks[k] === was[0].ticks[k]) && /purity/.test(JSON.stringify(now.tracks.map((/** @type {any} */ t) => t.items[0].k))), 'saved: it ends by the date, the study is in it, and what was read stays', [await line(), now.pace]); await shot('saved');
    await d.open('2026-12-22T21:00'); await d.plan(); check(/Ends Jan (9|10), 2027/.test(await line()), 'the app closed and opened: the same', await line());
    await d.tap('Change'); await d.tap('Where you are', '.pl-set'); const at = await d.text('.pl-num[aria-current], .pl-title[aria-current]'); await d.tap(String(Number(at) + 2), '.pl-num'); await shot('place'); await d.tap('Done'); await d.tap('Save', '.pl-foot button'); await sleep(300);
    check(new RegExp(' ' + (Number(at) + 2) + '(,|$)').test(await day()), 'the place moved on by two: today begins there', [at, await day()]);
    await d.tap('Undo', '.vot-undo-btn'); await go(); await on('and Undo has the reading back, which opens', { bar: /Day / }); await d.read();
    await ownStays();
  },

  async days() {
    const run = /** @type {any} */ (planOfSet({ ...newSet(), name: 'Psalms', parts: [{ name: 'Psalms', picks: [{ t: 'b', id: 'psalms', some: null }], n: 5, at: null }] }, new Date(2026, 11, 22, 9)));
    await reader({ runs: [{ ...run, id: 'p' }] }); await d.plan(); await d.tap('All days'); const cell = (/** @type {string} */ name) => d.page.evaluate((/** @type {string} */ n) => /** @type {any} */ ([...document.querySelectorAll('.pl-cell')].find((x) => (x.getAttribute('aria-label') || '').startsWith(n))).innerText.replace(/\s+/g, ' '), name), end = () => d.text('.pl-key > span');
    const was = await end(); check(await cell('Thursday, December 24') === '24 5', 'a date says how much it holds', await cell('Thursday, December 24')); await shot('month');
    await d.tap('Thursday, December 24', '.pl-cell'); await d.tap('More, Thursday'); await d.tap('More, Thursday'); await shot('more'); await d.back(); check(await cell('Thursday, December 24') === '24 7', 'two more on it', await cell('Thursday, December 24'));
    await d.tap('Friday, December 25', '.pl-cell'); await d.tap('Skip this day', '[role="dialog"] button'); check(await cell('Friday, December 25') === '25 \u2013' && await end() !== was, 'a day skipped has none, and the end moves', [await cell('Friday, December 25'), await end()]);
    await d.tap('Friday, December 25', '.pl-cell'); await d.tap('As planned', '[role="dialog"] button'); await d.back(); check(await cell('Friday, December 25') === '25 5', 'and as planned again', await cell('Friday, December 25'));
    await d.tap('Wednesday, December 23', '.pl-cell'); await d.tap('Read it today', '[role="dialog"] button'); check(await cell('Tuesday, December 22') === '22 10', 'tomorrow\'s brought here', await cell('Tuesday, December 22'));
    await d.tap('Monday, December 28', '.pl-cell'); await d.tap('Start a break here', '[role="dialog"] button'); check((await d.where()).h1 === 'Breaks', 'a break begins there', await d.where()); await d.tap('Add break'); await d.tap('Done'); await d.tap('Save', '.pl-foot button'); await sleep(300);
    if ((await d.where()).h1 === 'Psalms' && !(await d.has('Monday, December 28', '.pl-cell'))) await d.tap('All days'); check(/28 \u2013/.test(await cell('Monday, December 28')), 'and is on the calendar', await cell('Monday, December 28')); await shot('break');
    await ownStays();
  },

  async eight() {
    await reader({ runs: [planOf([{ t: 'l', id: 'wtlb1', some: wholeItems({ t: 'l', id: 'wtlb1' }).map(itemId).slice(0, 30) }], { mode: 'minutes', n: 4 })] });
    await d.plan(); await shot('plan'); await go(); await on('a day of eight', { bar: /1 of 8/, h1: 'Introduction' });
    const row = async (/** @type {string} */ name) => { await d.tap('', '.pm-day'); await d.tap(name, '.pl-read-open'); await sleep(600); };
    await readOn(); await on('on to the second', { bar: /2 of 8/, parts: /^done here -/, lit: 'Come, Love Awaits You' });
    await d.swipe('prev'); await on('back on one already read, its name is the lit one', { bar: /1 of 8/, h1: 'Introduction', parts: /^done - -/, lit: 'Introduction' }); await shot('back');
    await d.tap('Come, Love Awaits You', '.pm-strip > button'); await sleep(600); await on('a tap on a name goes there', { bar: /2 of 8/, h1: 'Come, Love Awaits You', lit: 'Come, Love Awaits You' });
    await d.tap('', '.pm-day'); const list = await d.text('.pm-sheet'); check((list.match(/Entry \d/g) || []).length === 8, 'its list holds all eight', list); await shot('list');
    await d.tap('Serving Others in Love', '.pl-read-open'); await sleep(600); await on('a tap in the list goes there, in the plan', { bar: /8 of 8/, h1: 'Serving Others in Love' });
    await readOn(); await on('the end of the day says it is not done', { screen: 'plan-end', h1: 'The end of day 1' }); await shot('end');
    await d.tap('Come, Love Awaits You', '.pl-read-open'); await sleep(600); await on('and opens what was left out', { bar: /2 of 8/, h1: 'Come, Love Awaits You' });
    for (let i = 0; i < 7; i++) await readOn(i % 2 ? 'card' : 'swipe');
    await on('once they are read, by swipe and by the Next card, the day is done', { screen: 'plan-end', h1: 'Day 1 is done' });
    await row('Crowning Glory'); await on('a reading already read opens again from the end of the day', { bar: /3 of 8/, h1: 'Crowning Glory' });
    await ownStays('eight readings');
    await reader({ runs: [planOf([{ t: 'l', id: 'wtlb1', some: null }], { mode: 'items', n: 25 })] }); const many = dayItems((await d.runs())[0], 0).length;
    await d.plan(); check(await d.has('All ' + many + ' readings'), 'a day of ' + many + ' is folded to a few', await day()); await shot('many'); await go();
    await on('and the bar says which one', { bar: 'My plan Day 1 · 1 of ' + many }); await d.tap('', '.pm-day'); await d.tap('All ' + many + ' readings'); await shot('many-list');
    check(/Introduction/.test(await d.text('.pm-sheet')), 'its list opens whole'); await d.back(); await on('Back closes the list', { bar: 'My plan Day 1 · 1 of ' + many });
    await ownStays(many + ' readings');
  },

  async wait() {
    await reader({ runs: [old('ontrack')] });
    await intoPlan(); await d.read(); await d.tap('Leave the plan'); await sleep(400); const was = await line();
    await d.tap('Pause', '.pl-two button'); check(/Inactive$/.test(await line()) && !(await d.has('Read ahead')), 'paused on its own page, which says so', await line()); await shot('paused');
    await d.tap('Undo', '.vot-undo-btn'); check(await line() === was, 'and Undo takes it back', await line());
    await d.tap('Pause', '.pl-two button'); await sleep(500);
    await d.open('2027-01-05T07:30'); await d.plans(); check(await listed() === 'Active: none | Inactive: Bible in a Year (Start)', 'two weeks later it stands under Inactive', await listed()); await d.tap('Bible in a Year', '.pl-card-open');
    await d.tap('Start', '.pl-two button'); await sleep(500); check(await late() === '', 'started: the days it waited are not missed days', await late()); await shot('on');
    await go(); await on('it goes on where it was', { bar: /Day 6/, h1: 'Genesis 18' }); await readOn(); await on('and reads on', { bar: /Day 6/, h1: 'Genesis 19' });
    await d.tap('Leave the plan'); await sleep(400);
    await d.plans(); await d.tap('New', '.pl-new'); await d.tap('Studies', '.pl-pick-box'); await d.tap('Add', '.pl-foot button'); await d.tap('Done'); await d.scrollTo(99999); await d.tap('Keep for later'); await sleep(400);
    check(/Inactive: .+ \(Start\)$/.test(await listed()), 'one kept for later is Inactive', await listed()); await d.open('2027-01-09T07:30'); await d.plans(); await d.tap('Start ', '.pl-card .ui-btn'); await sleep(400);
    const kept = (await d.runs()).pop(); check(kept.status === 'running' && !kept.paused && !/behind/.test(await d.text('.pl-card[data-place="' + kept.id + '"]')), 'and begins the day it is started', [kept.status, await page()]);
    await ownStays();
  },

  async finished() {
    const { finished: _f, seen: _s, ...run } = /** @type {any} */ (oldRun('finished')), ticks = { ...run.ticks };
    delete ticks[/** @type {string} */ (Object.keys(ticks).pop())];
    await reader({ runs: [{ ...run, status: 'running', countAnywhere: false, ticks }] });
    await intoPlan(); await readOn(); await on('the last reading ends the plan', { screen: 'plan-end', h1: 'You finished it' }); await shot('end');
    await d.swipe('next'); await on('and nothing comes after it', { h1: 'You finished it' });
    await d.tap('Done'); await sleep(500); check(/^100% Finished Dec 22, 2026/.test(await line()), 'Done shows the finished plan', await line()); await shot('plan');
    await d.tap('More', '.bar-menu'); await d.tap('Delete', '[role="dialog"] button'); await sleep(500); check(!(await d.runs()).length && await listed() === '', 'a plan that is over can be deleted', await listed());
    await d.tap('Undo'); await sleep(500); check((await d.runs()).length === 1 && /Finished: /.test(await listed()), 'and Undo brings it back, into the list', await listed()); await d.tap('', '.pl-card-open'); await sleep(500);
    await d.tap('Start over'); await sleep(500); const again = (await d.runs()).find((/** @type {any} */ r) => r.status === 'running');
    check(again && !Object.keys(again.ticks).length && (await d.runs()).length === 2 && /^0%/.test(await line()), 'it starts over, with nothing read, and the one he finished stays', again && again.ticks);
    await ownStays();
  },

  async two() {
    await reader({ runs: [planOf([{ t: 'b', id: 'ruth', some: null }], { mode: 'days', n: 4 }, { id: 'one', name: 'Ruth' }), planOf([{ t: 'b', id: 'jonah', some: null }], { mode: 'days', n: 4 }, { id: 'two', name: 'Jonah', created: 1 })] });
    await d.plan('Ruth'); await go(); await on('one of the two opens', { bar: /^Ruth Day 1/ }); await readOn();
    await on('its day ends', { screen: 'plan-end', h1: 'Day 1 is done' }); check(/Also today\s+Jonah 1\s+Jonah/i.test(await page()), 'and names the other, still waiting', (await page()).slice(0, 400)); await shot('end');
    await d.tap('Jonah 1', '.pm-page .ui-row'); await sleep(500); await on('a tap reads on in the other plan', { bar: /^Jonah Day 1/, h1: 'Jonah 1' });
    await readOn(); await on('whose day ends too', { h1: 'Day 1 is done' }); check(!/Also today/i.test(await page()), 'and nothing waits any more');
    await d.tap('Done'); await sleep(500); await on('Done leaves the plan', { plan: false });
    await ownStays();
  },

  async old() {
    const ids = ['ontrack', 'donetoday', 'partway', 'missed1', 'missed3', 'lateButReading', 'weekdaysOnly', 'byDateMissed', 'byDatePassed', 'paused', 'resumed', 'notstarted', 'neverRead', 'finished', 'finishedLongAgo', 'stopped', 'stoppedPaused', 'mixedSide',
      'mixedSerial', 'someLetters', 'credited', 'spread', 'spreadBehind', 'paceChanged', 'spreadThenDays', 'caughtUp', 'spreadOut', 'anywhereOff', 'blessed', 'timothy', 'holyDays', 'matthewStudy', 'collection', 'volumes', 'fromWhereIAm', 'rp1'];
    await reader();
    for (const one of mine(ids)) {
      const was = oldRun(one);
      await d.page.evaluate(async (/** @type {any} */ r) => { const s = /** @type {any} */ (window).ReadingPlanStore; s.replaceAll([r]); await s.whenSaved(); }, was);
      await d.open(); await d.plan();
      const kept = (await d.runs()).find((/** @type {any} */ r) => Object.keys(was.ticks).every((k) => k in r.ticks)), read = !/Finished|^$/.test(await line()) && await d.has('', NEXT);
      let to = ''; if (read) { await go(); const a = await d.where(); await readOn(); const b = await d.where(); to = a.plan && b.plan ? 'opened ' + (a.h1 || a.screen) + ', on to ' + (b.h1 || b.screen) : 'NOT IN THE PLAN'; await d.root('Yours'); }
      await d.plan(); for (const at of ['All days', 'Change']) if (await d.has(at)) { await d.tap(at, undefined, 250); if (/undefined|NaN|null/.test(await page())) to = 'NOT RIGHT on ' + at; await d.back(); }
      check(kept && !/^NOT/.test(to) && !/undefined|NaN|null/.test(await page()), one + (to ? ': ' + to : ': shows its page'), { to, page: (await page()).slice(0, 200) });
    }
    // rp1 was a plan kept as a saved place of the first version: it moves over, so it is checked by its page alone.
    await ownStays('all of them read in');
  },

  async listen() {
    const flock = wholeItems({ t: 'l', id: 'flock' }).map(itemId), timothy = wholeItems({ t: 'l', id: 'timothy' }).map(itemId);
    const three = planOf([{ t: 'l', id: 'flock', some: [flock[flock.length - 5], 'a-division-in-spirit'] }, { t: 'l', id: 'timothy', some: [timothy[0]] }], { mode: 'days', n: 1 });
    /** Press Listen and stay with the voice until it stops. @param {string} last what the last page's bar reads */
    const heard = async (last) => {
      await d.tap('Listen', '.pager-page.is-active button'); const seen = [];
      for (let i = 0; i < 40; i++) { const w = await d.where(), p = w.h1; if (seen[seen.length - 1] !== p) seen.push(p); if (w.screen === 'plan-end') break; await sleep(400); }
      const w = await d.where(); check(w.screen === 'plan-end' && last === w.h1, 'the voice goes through the day and ends on its page', seen);
      return seen;
    };
    await reader({ runs: [three], sound: 2 }); await intoPlan();
    // Every letter has its recording since 12-25, so this one's is taken away.
    await d.page.evaluate(() => { delete /** @type {any} */ (window).AUDIO_MANIFEST['flock:a-division-in-spirit']; });
    const seen = await heard('The end of day 1'); await shot('letters');
    check(seen.length === 3 && !seen.includes('A Division in Spirit'), 'a letter with no recording is passed over', seen);
    const w = await d.where(); check(w.parts === 'done - done', 'and is not checked off; the ones heard are', w.parts);
    check(await d.page.evaluate(() => /** @type {any} */ (window).AudioPlayer.getState().status) !== 'playing', 'nothing plays on past the day');
    await ownStays('letters heard');
    const ticks = Object.fromEntries(Object.entries(oldRun('partway').ticks).slice(0, 8));
    await reader({ runs: [old('partway', { ticks })], sound: 2 }); await intoPlan(); await on('Matthew has its Listen', { h1: 'Matthew 9' });
    await heard('Day 5 is done'); await shot('matthew'); await ownStays('Matthew heard');
    await reader({ runs: [old('partway', { ticks })], sound: 2 }); await intoPlan(); await menu('Listen from here'); await sleep(900);
    check(await d.page.evaluate(() => /** @type {any} */ (window).AudioPlayer.getState().status) !== 'idle', 'the menu\'s Listen plays too');
    await ownStays('from the menu');
  },

  async side() {
    await reader({ runs: [old('volumes')] }); await intoPlan(); const home = (await d.where()).h1, had = Object.keys((await d.runs())[0].ticks);
    const checked = async () => Object.keys((await d.runs())[0].ticks).filter((k) => !had.includes(k));
    await d.tap('Footnote 3'); await d.tap('Read chapter'); await sleep(800); const away = await on('a footnote\'s chapter opens beside the plan', { side: true }); await shot('chapter');
    check(/^Back to /.test(await d.text('.pm-bar') || '') || await d.has('Back to'), 'with one way back in the bar', away.bar);
    await d.read(); await ownStays('a chapter read on a side trip');
    await d.tap('Back to'); await sleep(600); await on('back to the letter, in the plan', { h1: home });
    await d.tap('Regarding the Second', '.related-link'); await sleep(900); await on('a related letter opens beside it', { side: true });
    await d.read(1500); const beside = await checked(); check(!beside.length, 'nothing read beside the plan is checked off in it', beside);
    await d.back(); await sleep(300); await on('the phone\'s Back returns', { h1: home });
    // The link stands under the letter's end, so Back lands there: a moment later the letter itself is read, and only it.
    await sleep(1500); const own2 = await checked(); check(own2.length === 1 && own2[0] === (await d.where()).listAt, 'the letter whose end he came back to is, and only it', own2);
    await ownStays('side trips');
    await reader({ runs: [old('partway')] }); await intoPlan(); await d.tap('Read with study notes'); await sleep(1000); await on('the study notes are a side trip', { side: true, screen: 'matthew-ch' }); await shot('notes');
    await d.back(); await sleep(300); await on('and Back returns', { bar: /Day 5/, h1: 'Matthew 10' }); await ownStays('the study notes');
  },

  async away() {
    await reader({ runs: [old('volumes')] }); await intoPlan(); await d.scrollTo(900); await sleep(500);
    const at = await d.where(), same = async (/** @type {string} */ what) => { const w = await d.where(); check(w.plan && !w.side && w.h1 === at.h1 && w.bar === at.bar && Math.abs(w.top - at.top) < 60, what, { h1: w.h1, bar: w.bar, top: w.top, was: at.top }); };
    for (const row of ['Settings', 'History', 'Search', 'Reading plans']) { await menu(row); const at2 = await d.where(); await d.back(); await sleep(300); check(!at2.plan && (row !== 'Reading plans' || at2.h1 === row), row + ' opens from the menu', at2); await same('and Back returns to the same line'); }
    await d.open('2026-12-22T21:15'); await same('closed and opened again: the same letter, the same line');
    await d.secondTab({ screen: 'bible-ch', bookId: 'genesis', chapterNum: 5 }); own = await d.outside(); await same('a second tab beside it changes nothing');
    await menu('History'); await d.tap('Open tabs'); await sleep(900); await d.tap('Genesis', '.tab-tile-open'); await sleep(800); await on('the other tab is ordinary reading', { plan: false, h1: /Genesis 5/ });
    await d.tap('Open tabs'); await sleep(900); await d.tap('History', '.tab-tile-open'); await sleep(700); await d.back(); await sleep(400); await same('back in the first tab: the plan as it was left');
    await d.tap('Footnote 3'); at.top = (await d.where()).top; await d.tap('Read chapter'); await sleep(700); const side = await d.where();
    await d.open('2026-12-22T21:40'); await on('closed on a side trip, it opens on it', { side: true, h1: side.h1 }); await d.back(); await sleep(500); await same('and Back is still the plan');
    const note = () => d.page.evaluate(() => !!document.querySelector('.note-card.open')); check(await note(), 'with the note it was opened from');
    await d.back(); await sleep(400); check(!(await note()) && (await d.where()).plan, 'the next Back closes the note');
    await d.back(); await sleep(400); check(!(await d.where()).plan, 'Back again leaves the plan'); await d.root('Read'); check(/Psalm 23|Genesis 5/.test(await page()), 'and Home still has his own reading', (await page()).slice(0, 200));
  },

  async screen() {
    await reader({ runs: [old('volumes')] }); await intoPlan(); await d.scrollTo(600); const at = await d.where();
    await menu('Full screen'); await sleep(500); await shot('full'); check((await d.where()).plan, 'full screen stays in the plan');
    await d.swipe('next'); await on('and the page turns in it', {}); await d.swipe('prev');
    await menu('Full screen'); await sleep(400); await on('and out of it again, on the same letter', { h1: at.h1 });
    await d.scrollTo(0); await menu('Auto-scroll'); await d.tap('Start auto-scroll'); await sleep(4000); const w = await d.where(); check(w.plan && w.top > 20 && w.h1 === at.h1, 'auto-scroll moves the page of the plan', w); await shot('auto');
    await ownStays();
  },

  async fits() {
    const run = old('mixedSide', { name: 'Genesis 1-11, Volume One and what I still have to read of Volume Two' });
    for (const [tag, o] of /** @type {[string, any][]} */ (mine([['dark-360', { w: 360, h: 760 }], ['light-412', { theme: 'light' }], ['large-360', { w: 360, h: 760, scale: '1.8' }], ['light-large-412', { theme: 'light', scale: '1.8' }], ['wide', { w: 1280, h: 800, desktop: true }]]))) {
      await reader({ ...o, runs: [run, old('paused'), old('missed3', { name: 'Late' })] }); const f = (/** @type {string} */ n) => fits(tag + ' ' + n);
      await f('home'); await d.plans(); await f('plans'); await d.tap('More for Late'); await f('dots'); await d.back(); await d.tap('Late', '.pl-card-open'); await f('late'); await d.tap('Catch up'); await f('ways'); await d.back(); await d.back();
      await d.tap('Genesis', '.pl-card-open'); await f('plan'); await d.scrollTo(9999); await f('plan end');
      await d.tap('All days'); await f('days'); await d.tap('', '.pl-cell[aria-current]'); await f('a day'); await d.back(); await d.back();
      await d.tap('Change'); await f('change'); await d.scrollTo(9999); await f('change end');
      for (const row of ['What to read', 'Where you are', 'Pace', 'Week', 'Breaks']) { await d.tap(row, '.pl-set'); await f(row); await d.back(); }
      await d.back(); await go(); await f('reading');
      await d.tap('', '.pm-day'); await f('list'); await d.back(); await d.read(); await f('end');
      for (let i = 0; i < 6 && (await d.where()).screen !== 'plan-end'; i++) { await d.read(300); if (o.desktop) { await d.page.keyboard.press('ArrowRight'); await sleep(900); } else await d.swipe('next'); }
      await f('day end'); await ownStays(tag);
      await reader({ ...o, runs: [planOf([{ t: 'b', id: 'deuteronomy', some: null }], { mode: 'items', n: 1 })] }); await d.plans(); await d.tap('', '.pl-card-open'); await go(); await d.tap('', '.pm-day'); await f('list of a long name');
      await reader({ ...o }); await d.plans(); await f('no plans'); await d.tap('New plan', '.ui-empty button'); await f('new'); for (const s of ['The Bible', 'The Volumes of Truth', 'Collections', 'Studies']) { await d.tap(s, '.pl-pick-main'); await f('new ' + s); await d.back(); }
      await d.tap('Everything', '.pl-pick-main'); await d.tap('Add', '.pl-foot button'); await f('everything'); await d.tap('Done'); await f('settings');
    }
    // The longest names a day can have, at the sizes between normal and large text.
    const names = planOf([...['deuteronomy', '1corinthians'].map((id2) => ({ t: 'b', id: id2, some: null })), { t: 'l', id: 'one', some: null }], { mode: 'days', n: 14 }, { name: 'Long names' });
    for (const [tag, o] of /** @type {[string, any][]} */ (mine([['names-412-150', { scale: '1.5' }], ['names-360', { w: 360, h: 760 }], ['names-320-130', { w: 320, h: 640, scale: '1.3' }]]))) {
      await reader({ ...o, runs: [names] }); await d.plans(); await fits(tag + ' list'); await d.tap('', '.pl-card-open');
      check(/Deuteronomy \d+-\d+/.test(await page()), tag + ' has them', (await page()).slice(0, 200)); await fits(tag); await d.scrollTo(9999); await fits(tag + ' end');
      await d.tap('Change'); await d.tap('What to read', '.pl-set'); await fits(tag + ' what to read'); await d.back(); await d.tap('Pace', '.pl-set'); await d.tap('End date', '.ui-seg-item'); await fits(tag + ' pace');
    }
  },
};

for (const [name, walk] of Object.entries(CASES)) {
  if (ONLY && !ONLY.test(name)) continue;
  id = name;
  try { await walk(); } catch (e) { if (d) await shot('FAIL').catch(() => {}); check(false, 'the walk stopped: ' + String(/** @type {any} */ (e).message).slice(0, 300)); }
  if (d) { check(!d.errors.length, 'no errors', d.errors.slice(0, 3)); await d.close(); d = null; }
}
console.log(fails.length ? '\n' + fails.length + ' FAILED\n  ' + fails.join('\n  ') : '\nPASS: a plan holds, day after day, and his own reading never moved');
process.exit(fails.length ? 1 : 0);
