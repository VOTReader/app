/**
 * tools/e2e-plans.mjs - living with a reading plan, for weeks, on a phone (12-22).
 *
 * WHY. Corbin asked for a plan to be "a self-contained container while they are reading", with it plain whether his other
 * reading counts. So every case here begins with a reader who has reading of his own under way (Psalm 23, a little way
 * down), then lives in a plan: with touches, the phone's Back, and the app closed and opened again on another day. After
 * every case his own reading has not moved: History, Continue reading and every page's place are what they were.
 *
 *   list         seven plans under Reading now, Paused and Ended: paused, gone on with, deleted, each undone; a finger that
 *                taps twice; the way back from each page, and from a plan opened on Home
 *   start        a new plan of the Volumes by a reader who has read in them: where it begins, and that it begins there
 *   first        a plan of a book and letters made on the start page, two days of it: by swipe, by the Next card, Done,
 *                Home, the next morning
 *   missed       four days missed, in a plan of so much a day and in one with a finish date, caught up both ways
 *   pace         the amount changed, then a weekday off: the finish moves, the days read stay
 *   eight        a day of eight short readings, its list opened in the middle; and one of twenty and more
 *   stop         paused and stopped on its own page, which says so, gone on with two weeks later
 *   finished     the last reading of a plan, "You finished it", deleted and brought back, and started again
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
 * Run (after npm run build; ~11 min):  node tools/e2e-plans.mjs [--only RE] [--shots DIR]
 *   --shots  a picture of each page looked at, DIR/<case>-<page>.png
 */
import { oldRun, openReader, sleep } from './e2e-plans-lib.mjs';
import { newRun, dayItems, tickItem } from '../app/src/main/assets/src/data/plan-engine.js';
import { itemId, picksTracks, wholeItems } from '../app/src/main/assets/src/data/plan-builder.js';

const argv = process.argv.slice(2);
const opt = (/** @type {string} */ k) => { const i = argv.indexOf(k); return i >= 0 ? argv[i + 1] : ''; };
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
const go = async () => { await d.tap('', '.pl-today .ui-btn.is-go'); await sleep(500); };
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
const today = () => d.text('.pl-today');
const line = () => d.text('.pl-line, .pl-head-line, .pl-head p');
const page = () => d.text('.screen-scroll');
const toast = () => d.text('.vot-toast.show');
/** The list as it stands: each heading, and under it the name and the button of each card. */
const listed = () => d.page.evaluate(() => [...document.querySelectorAll('.plans-screen .ui-label')].map((l) => l.textContent + ': ' + [.../** @type {any} */ (l.nextElementSibling).querySelectorAll('.pl-card')].map((c) => c.querySelector('.ui-row-title').textContent + ' (' + c.querySelector('.ui-btn').textContent + ')').join(', ')).join(' | '));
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
    if (!e.children.length && s.textOverflow !== 'ellipsis' && /hidden|clip/.test(s.overflowX) && (e.scrollWidth > e.clientWidth + 1 || e.scrollHeight > e.clientHeight + 3)) bad.push('cut "' + e.textContent.slice(0, 40) + '"');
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
    const all = 'Reading now: Ruth (Pause), Jonah (Pause), Read today (Pause) | Paused: Waits (Continue) | Ended: Read through (Delete), Over (Delete)';
    check(await listed() === all, 'the list says how each plan stands, with its one button', await listed()); await shot('list');
    check(/Read today Day 7 of 30 · done for today Tomorrow: Psalms 36-40/.test(await page()), 'one done for today says what comes tomorrow', (await page()).slice(0, 400));
    await d.tap('Pause Ruth', '.pl-card > .ui-btn'); check(/^Ruth paused/.test(await toast()) && /Paused: Ruth \(Continue\), Waits/.test(await listed()), 'Pause pauses at once and says so', [await toast(), await listed()]); await shot('paused');
    await d.tap('Undo', '.vot-undo-btn'); check(await listed() === all, 'and Undo takes it back', await listed());
    await d.tap('Continue Waits', '.pl-card > .ui-btn'); check(/^Waits continued/.test(await toast()) && !/Paused:/.test(await listed()), 'Continue goes on with it', [await toast(), await listed()]);
    await d.tap('Undo', '.vot-undo-btn'); check(await listed() === all, 'and Undo takes that back too', await listed());
    await twice('Pause Ruth', '.pl-card > .ui-btn');
    check((await d.runs()).filter((/** @type {any} */ r) => r.paused).length === 2, 'a finger that taps twice pauses one plan, not the one that came to stand there', await listed()); await d.tap('Undo', '.vot-undo-btn');
    await d.tap('Delete Over', '.pl-card > .ui-btn'); check((await d.runs()).length === 6 && /Delete this plan\?/.test(await d.text('[role="dialog"]')), 'Delete asks first', await d.text('[role="dialog"]')); await shot('ask');
    await d.tap('Cancel'); check((await d.runs()).length === 6, 'Cancel keeps it');
    await d.tap('Delete Over', '.pl-card > .ui-btn'); await d.tap('Delete', '[role="dialog"] .ui-btn'); check((await d.runs()).length === 5, 'Delete deletes it'); await d.tap('Undo', '.vot-undo-btn'); check((await d.runs()).length === 6, 'and Undo brings it back');
    for (const [name, into] of [['Ruth', 'All 4 days'], ['Ruth', 'How much a day'], ['Ruth', 'What you read'], ['Over', 'All 30 days']]) {
      await d.tap(name, '.pl-card > .ui-row-main'); const own1 = (await d.where()).h1; await d.tap(into); const at = (await d.where()).h1; await d.back(); const up = (await d.where()).h1; await d.back();
      check(own1 === name && at === into && up === name && (await d.where()).h1 === 'Reading plans', 'Back from "' + into + '" is the plan, then the list', [own1, at, up, (await d.where()).h1]);
    }
    await d.tap('Ruth', '.pl-card > .ui-row-main'); await d.page.evaluate(() => { const c = /** @type {any} */ (document.querySelector('.screen-scroll')); c.scrollTop = c.scrollHeight; }); await sleep(500);
    check(await d.text('.bar-title.is-on') === 'Ruth', 'down at Stop and Delete the bar still says which plan', await d.text('.top-nav')); await shot('foot'); await d.back();
    await d.back(); check((await d.where()).screen === 'library', 'and then where Reading plans was opened', await d.where());
    await d.root('Read'); await d.tap('Reading plan'); await sleep(400); check((await d.where()).h1 === 'Ruth', 'Home\'s own row opens the plan it names', await d.where());
    await d.back(); check((await d.where()).screen === 'home', 'and Back from there is Home', await d.where());
    await ownStays('the list');
  },

  async start() {
    const read = wholeItems({ t: 'l', id: 'one' }).slice(0, 9).map((it) => it.k);
    await reader(); await d.page.evaluate(async (/** @type {string[]} */ ks) => { const x = /** @type {any} */ (window), st = x.StateStore.get(); x.__freezePersistState(true); x.StateStore.set({ ...st, readItems: Object.fromEntries(ks.map((k) => ['v1:' + k, 1])) }); await x.StateStore.whenSaved(); }, read);
    await d.open(); await d.plans(); check(/^A reading plan What will you read\?/.test(await page()) && !(await d.has('Start', '.pl-foot button')), 'first it asks what to read, and only that', (await page()).slice(0, 200));
    await d.tap('The Volumes of Truth'); const p = await page();
    check(/Where it begins At the first letter A Word of Warning Where I am .+, without the 9 before it What counts Only what I read in this plan Everything I read, from today on How much a day/i.test(p), 'then where it begins, what counts and how much a day', p.slice(0, 500)); await shot('begin');
    check(/^Begins with A Word of Warning Finishes/.test(await d.text('.pl-foot-text')), 'and the foot says with what it begins', await d.text('.pl-foot-text'));
    await d.back(); check((await d.where()).h1 === 'A reading plan', 'Back is the question before'); await d.tap('The Volumes of Truth');
    await d.tap('Start', '.pl-foot button'); await sleep(500); await go(); await on('with nothing touched it begins at the first letter, though that was read before', { bar: /Day 1 · 1 of/, h1: 'A Word of Warning' });
    await d.tap('Leave the plan'); await sleep(400); await d.back(); check(/^Reading now: The Volumes of Truth \(Pause\)/.test(await listed()), 'Back from its page is the list, with the new plan on it', await listed());
    await d.tap('Start a new plan'); await d.tap('The Volumes of Truth'); await d.tap('Start', '.pl-foot button'); await sleep(500); await d.back();
    await twice('Pause The Volumes of Truth', '.pl-card > .ui-btn'); check(await listed() === 'Reading now: The Volumes of Truth (Pause) | Paused: The Volumes of Truth (Continue)', 'begun a second time, and Pause tapped twice: only one of the two is paused', await listed());
    await ownStays('a new plan');
  },

  async first() {
    await reader();
    await d.plans(); await on('with no plan, Reading plans is the start page', { plan: false, h1: 'A reading plan' }); await shot('start');
    await d.tap('Choose for yourself'); await d.tap('Open Old Testament'); await d.tap('Ruth'); await d.tap('Letters from Timothy'); await d.tap('Use these');
    await d.amount(/letter|minutes|chapter/); await d.tap('Start', '.pl-foot button'); await sleep(500);
    const run = (await d.runs())[0], n = dayItems(run, 0).length;
    check(run && run.countAnywhere === false && run.tracks.length === 2, 'a book and letters make one plan, and only its own reading counts', run && [run.countAnywhere, run.tracks.length]);
    check(/What counts Only what you read in this plan/.test(await page()), 'and its page says so', await page()); await shot('plan');
    await go(); await on('the first reading opens in the plan', { bar: /Day 1/, h1: 'Ruth 1' }); await shot('reading');
    for (let i = 0; i < n; i++) await readOn(i % 2 ? 'card' : 'swipe');
    await on('swipes and the Next card go through the day to its own page', { screen: 'plan-end', h1: 'Day 1 is done', parts: Array(n).fill('done').join(' ') }); await shot('done');
    await d.tap('Done'); await sleep(500); await on('Done leaves the plan', { plan: false });
    await d.root('Read'); const home = await page();
    check(/Psalm 23/.test(home), 'Home still goes on with his own Psalm 23', home.slice(0, 260)); await shot('home');
    await ownStays('a day read');
    await d.open('2026-12-23T07:10'); await d.root('Read'); check(/day 2/i.test(await page()), 'the next morning Home says day 2', (await page()).slice(0, 260));
    await intoPlan(); await on('and it opens on day 2', { bar: /Day 2/ });
    const n2 = dayItems((await d.runs())[0], 1).length;
    for (let i = 0; i < n2; i++) await readOn();
    await on('day 2 is done', { h1: 'Day 2 is done' });
    await d.tap('Keep reading'); await sleep(500); await on('Keep reading goes on into day 3', { bar: /Day 3/ });
    await ownStays('two days read and a third begun');
  },

  async missed() {
    // So much a day: the finish moves, and the other way is to keep the date.
    await reader({ runs: [planOf([{ t: 'b', id: 'psalms', some: null }], { mode: 'days', n: 30 }, { name: 'Psalms' })] });
    await intoPlan(); for (let i = (await d.where()).parts.split(' ').length; i > 0; i--) await readOn();
    await on('day 1 is read', { h1: 'Day 1 is done' });
    await d.open('2026-12-27T08:00'); await d.plan();
    const says = await today(), at = await line();
    check(/You missed 4 days, so it finishes 4 days later\./.test(says), 'four days missed: it finishes four days later, said once', says); await shot('amount');
    check(/^Day 2 of 30/.test(at), 'and day 2 is still what is next', at);
    await d.tap('Finish '); await sleep(400);
    check(/To finish by .+ it is \d+ minutes a day now\./.test(await today()), 'the other way: the date stays and the days are longer', await today()); await shot('amount-other');
    await d.tap('Stay at '); await sleep(400);
    check(/finishes 4 days later/.test(await today()), 'and back again', await today());
    await go(); const w = await on('it goes on with day 2', { bar: /Day 2/ });
    for (let i = 0; i < w.parts.split(' ').length; i++) await readOn();
    await on('day 2 is read', { h1: 'Day 2 is done' }); await d.tap('Done'); await d.plan();
    check(!/missed/i.test(await page()), 'read again, nothing says missed any more', (await page()).slice(0, 300));
    await ownStays('so much a day');
    // A finish date: the days are longer, and the other way is to stay at the amount.
    await reader({ runs: [old('byDateMissed')] }); await d.plan();
    check(/You missed 4 days\. To finish by .+ it is \d+ minutes a day now\./.test(await today()), 'with a finish date set, it holds and the days are longer', await today()); await shot('date');
    await d.tap('Stay at '); await sleep(400);
    check(/You missed 4 days, so it finishes 4 days later\./.test(await today()), 'the other way: the amount stays and it finishes later', await today()); await shot('date-other');
    await d.tap('Finish '); await sleep(400); await go(); await on('and it reads on', { bar: /^Luke and Acts|Day / });
    await readOn(); await on('to the next page of the plan', {});
    await ownStays('a finish date');
  },

  async pace() {
    await reader({ runs: [old('ontrack')] });
    await d.plan(); const was = await line(), read = Object.keys((await d.runs())[0].ticks).length;
    await d.tap('How much a day'); await d.amount(/^2\d minutes/); await shot('change'); await d.back();
    const more = await line(); check(more !== was && /^Day 6 of \d+/.test(more), 'more a day finishes sooner, and today is still day 6', { was, more }); await shot('after');
    check(/How much a day 2\d minutes, every day/.test(await page()), 'and the row says how much it is now', (await page()).slice(0, 500));
    await d.tap('How much a day'); await d.tap('Sunday'); await sleep(300); await d.back();
    const off = await line(); check(off !== more && /^Day 6 of/.test(off) && /minutes?, 6 days a week/.test(await page()), 'Sundays off finishes later', { more, off });
    check(Object.keys((await d.runs())[0].ticks).length === read, 'what was read stays read');
    await go(); await on('the changed day opens', { bar: /Day 6/ }); await d.read();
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
    await d.plan(); const btn = await d.find('', '.pl-today .ui-btn.is-go');
    check(btn && btn.y < 860, 'with ' + many + ' readings the button is still on screen', btn); await shot('many'); await go();
    await on('and the bar says which one', { bar: 'My plan Day 1 · 1 of ' + many }); await d.tap('', '.pm-day'); await d.tap('All ' + many + ' readings'); await shot('many-list');
    check(/Introduction/.test(await d.text('.pm-sheet')), 'its list opens whole'); await d.back(); await on('Back closes the list', { bar: 'My plan Day 1 · 1 of ' + many });
    await ownStays(many + ' readings');
  },

  async stop() {
    await reader({ runs: [old('ontrack')] });
    await intoPlan(); await d.read(); await d.tap('Leave the plan'); await sleep(400);
    await d.tap('Pause this plan'); check(/^Paused December 22 · day 6 of 365/.test(await line()) && !(await d.has('Pause this plan')), 'paused on its own page, which says so', await line()); await shot('paused');
    await d.tap('Undo', '.vot-undo-btn'); check(/^Day 6 of 365/.test(await line()), 'and Undo takes it back', await line());
    await d.tap('Stop this plan'); await sleep(500);
    check(/^Stopped December 22 · day 6 of 365/.test(await line()) && !/Change this plan/i.test(await page()), 'a stopped plan shows its own page', (await page()).slice(0, 300)); await shot('stopped');
    await d.open('2027-01-05T07:30'); await d.plans(); check(/^Ended: Bible in a Year \(Delete\)$/.test(await listed()), 'two weeks later it stands under Ended', await listed()); await d.tap('Bible in a Year', '.pl-card > .ui-row-main'); await sleep(300);
    await d.tap('Continue', '.pl-today .ui-btn.is-primary'); await sleep(700); await on('two weeks later it goes on where it was', { bar: /Day 6/, h1: 'Genesis 18' });
    await readOn(); await on('and reads on', { bar: /Day 6/, h1: 'Genesis 19' });
    await d.tap('Leave the plan'); await d.plan(); check(!/missed/i.test(await page()), 'the days it was stopped are not missed days', (await page()).slice(0, 300)); await shot('on');
    await ownStays();
  },

  async finished() {
    const { finished: _f, seen: _s, ...run } = /** @type {any} */ (oldRun('finished')), ticks = { ...run.ticks };
    delete ticks[/** @type {string} */ (Object.keys(ticks).pop())];
    await reader({ runs: [{ ...run, status: 'running', countAnywhere: false, ticks }] });
    await intoPlan(); await readOn(); await on('the last reading ends the plan', { screen: 'plan-end', h1: 'You finished it' }); await shot('end');
    await d.swipe('next'); await on('and nothing comes after it', { h1: 'You finished it' });
    await d.tap('Done'); await sleep(500); check(/finished/i.test(await page()), 'Done shows the finished plan', (await page()).slice(0, 300)); await shot('plan');
    await d.tap('Delete this plan'); await d.tap('Delete', '[role="dialog"] .ui-btn'); await sleep(500); check(!(await d.runs()).length && /^A reading plan/m.test(await page()), 'a plan that is over can be deleted', (await page()).slice(0, 200));
    await d.tap('Undo'); await sleep(500); check((await d.runs()).length === 1 && /^Ended: /.test(await listed()), 'and Undo brings it back, into the list', await listed()); await d.tap('', '.pl-card > .ui-row-main'); await sleep(500);
    await d.tap('Start again from day 1'); await sleep(500); const again = (await d.runs()).find((/** @type {any} */ r) => r.status === 'running');
    check(again && !Object.keys(again.ticks).length && /^Day 1 of/.test(await line()), 'it starts again from day 1, with nothing read', again && again.ticks);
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
    for (const one of ids) {
      const was = oldRun(one);
      await d.page.evaluate(async (/** @type {any} */ r) => { const s = /** @type {any} */ (window).ReadingPlanStore; s.replaceAll([r]); await s.whenSaved(); }, was);
      await d.open(); await d.plan();
      const kept = (await d.runs()).find((/** @type {any} */ r) => Object.keys(was.ticks).every((k) => k in r.ticks)), read = await d.has('', '.pl-today .ui-btn.is-go');
      let to = ''; if (read) { await go(); const a = await d.where(); await readOn(); const b = await d.where(); to = a.plan && b.plan ? 'opened ' + (a.h1 || a.screen) + ', on to ' + (b.h1 || b.screen) : 'NOT IN THE PLAN'; await d.root('Yours'); }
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
    for (const [tag, o] of /** @type {[string, any][]} */ ([['dark-360', { w: 360, h: 760 }], ['light-412', { theme: 'light' }], ['large-360', { w: 360, h: 760, scale: '1.8' }], ['light-large-412', { theme: 'light', scale: '1.8' }], ['wide', { w: 1280, h: 800, desktop: true }]])) {
      await reader({ ...o, runs: [run] }); const f = (/** @type {string} */ n) => fits(tag + ' ' + n);
      await f('home'); await d.plans(); await f('plans'); await d.tap('', '.pl-card > .ui-row-main'); await f('plan'); await d.scrollTo(9999); await f('plan end');
      for (const row of ['All ', 'How much a day', 'What you read', 'What counts', 'Delete this plan']) { await d.tap(row, '.ui-row, .ui-btn'); await f(row.trim()); await d.back(); }
      await go(); await f('reading');
      await d.tap('', '.pm-day'); await f('list'); await d.back(); await d.read(); await f('end');
      for (let i = 0; i < 6 && (await d.where()).screen !== 'plan-end'; i++) { await d.read(300); if (o.desktop) { await d.page.keyboard.press('ArrowRight'); await sleep(900); } else await d.swipe('next'); }
      await f('day end'); await ownStays(tag);
      await reader({ ...o, runs: [planOf([{ t: 'b', id: 'deuteronomy', some: null }], { mode: 'items', n: 1 })] }); await d.plans(); await d.tap('', '.pl-card > .ui-row-main'); await go(); await d.tap('', '.pm-day'); await f('list of a long name');
      await reader({ ...o }); await d.plans(); await f('start'); await d.tap('The Volumes of Truth'); await f('begin'); await d.back(); await d.tap('Choose for yourself'); await f('choose');
    }
    // The longest names a day can have, at the sizes between normal and large text: beside the day's own column they ran out of the row.
    let long = planOf([...['deuteronomy', '1corinthians'].map((id2) => ({ t: 'b', id: id2, some: null })), { t: 'l', id: 'one', some: null }], { mode: 'days', n: 14 }, { name: 'Long names' });
    for (const it of [0, 1, 2].flatMap((n) => dayItems(long, n))) long = { ...tickItem(long, it.k, '2026-12-21', 1), created: 1 };
    for (const [tag, o] of /** @type {[string, any][]} */ ([['names-412-150', { scale: '1.5' }], ['names-360', { w: 360, h: 760 }], ['names-320-130', { w: 320, h: 640, scale: '1.3' }]])) {
      await reader({ ...o, runs: [long] }); await d.plans(); await d.tap('', '.pl-card > .ui-row-main'); await d.tap('All ', '.ui-row'); await d.tap('Days 1-3', '.pl-day-row');
      check(/Deuteronomy \d+-\d+ and \d+ letters/.test(await page()), tag + ' has them', (await page()).slice(0, 200)); await fits(tag);
      await d.back(); await d.tap('What you read', '.ui-row'); await fits(tag + ' what you read');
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
