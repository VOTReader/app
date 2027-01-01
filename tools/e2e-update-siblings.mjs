/* What a release tells the reader, with the app open in two windows.
 *
 *   npm run build && node tools/e2e-update-siblings.mjs
 *
 * A reader who is new is told of no update. A release that brings nothing to tell takes over in both windows, each reloading once, and
 * says nothing; that one waits until the page lets it in, as a release does that a window of the version before finds ready. The next
 * one brings something: one of the two windows says so, a tap opens the list with what is new and only that, and it is not said again. */
import { cameUp, claim, controlled, done, openBrowser, phone, release, serveApp, told, until, up } from './save-kit.mjs';

const OLD = { t: 1_700_000_000_000, text: 'walk-news of the release before' }, NEW = { t: OLD.t + 5000, text: 'walk-news of this release' };
/** @typedef {import('puppeteer').Page} Page */
const { reader } = await openBrowser(), app = await serveApp();
const one = await phone(reader, app, { worker: true }); await controlled(one);
const two = await phone(reader, app, { worker: true }), both = [one, two]; await controlled(two);
/** @type {Map<Page, number>} */ const loads = new Map();
for (const p of both) p.on('domcontentloaded', () => loads.set(p, (loads.get(p) || 0) + 1));
/** What the app said of an update, once it has made up its mind: it read the news, and had its turn with what the reader knows. @param {Page} page */
async function said(page) {
  await until(page, 'the news is read', () => performance.getEntriesByType('resource').some((e) => e.name.endsWith('/whats-new.json') && /** @type {PerformanceResourceTiming} */ (e).responseEnd > 0));
  await page.evaluate(async () => { await (await fetch('whats-new.json')).json(); await navigator.locks.request('vot-whats-new', () => {}); await new Promise((r) => requestAnimationFrame(r)); });
  return (await told(page)).filter((/** @type {string} */ t) => /^Updated/.test(t));
}
/** @param {number} build @param {any} what */
async function goesOut(build, what) {
  loads.clear();
  await release(one, app, what);
  await Promise.all(both.map((p) => cameUp(p, build)));
  const heard = await Promise.all(both.map(said));
  return { heard, loads: both.map((p) => loads.get(p)) };
}

await until(two, 'the app has noted its version', () => !!localStorage.getItem('vot-last-seen-build'));
const first = await Promise.all(both.map(told));
claim('a new reader is told of no update', !first.flat().length, first);

const quiet = await goesOut(1, { waiting: true, brings: { since: OLD.t, items: [OLD] } });
claim('a release with nothing to tell: each window reloads once, and nothing is said', quiet.loads.join() === '1,1' && !quiet.heard.flat().length, quiet);

const news = await goesOut(2, { brings: { since: OLD.t, items: [NEW, OLD] } });
claim('a release with something to tell: each window reloads once, and one of them says it', news.loads.join() === '1,1' && news.heard.flat().join() === 'Updated · See what’s new', news);

const at = news.heard[0].length ? one : two;
await at.evaluate(() => /** @type {HTMLElement | null} */ (document.querySelector('#vot-toast-updated'))?.click());
const list = await until(at, 'the list of what is new', () => [...document.querySelectorAll('[role="dialog"]')].map((d) => d.textContent || '').find((t) => t.includes('walk-news')));
claim('a tap on it opens what this release brings, and only that', list.includes(NEW.text) && !list.includes(OLD.text), list);

await at.reload({ waitUntil: 'domcontentloaded' }); await up(at);
// The app asks its worker which version it is, and then knows; this asks after it.
await at.evaluate(() => new Promise((r) => { const c = new MessageChannel(); c.port1.onmessage = r; navigator.serviceWorker.controller?.postMessage({ type: 'GET_VERSION' }, [c.port2]); }));
const again = (await told(at)).filter((/** @type {string} */ t) => /^Updated/.test(t));
claim('and it is not said a second time', !again.length, again);
done();
