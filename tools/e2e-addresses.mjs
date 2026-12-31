#!/usr/bin/env node
/* e2e-addresses: every page has its own address (src/utils/page-names.js), and an address opens its page.
 *
 *   npm run build && node tools/e2e-addresses.mjs
 *
 * A reader opens a letter at a passage by its address, reads on, turns to the address bar, goes to other pages and back,
 * loads the page again with another window open on another page, changes the "#" by hand, comes by a name no page has,
 * and has no signal. The address and the page must agree each time.
 *
 * Serves the built tree with the real service worker, which is what answers to a name here. What GitHub answers on a
 * first visit is a file of tools/link-pages.mjs (its test), and what Cloudflare hears is tools/beacon-web-only.test.js. */
import puppeteer from 'puppeteer';
import { serveOwnTree } from './e2e-read-serve.mjs';
import { installFailureReport } from './e2e-walk-lib.mjs';

installFailureReport('e2e-addresses');

const { server, base } = await serveOwnTree();
const browser = await puppeteer.launch({ headless: true, args: ['--no-sandbox'] });
let failures = 0;
const check = (/** @type {boolean} */ good, /** @type {string} */ what) => { console.log((good ? 'ok   ' : 'FAIL ') + what); if (!good) failures++; };
const sleep = (/** @type {number} */ ms) => new Promise((r) => setTimeout(r, ms));

/** @typedef {{ at: string, title: string, top: number, led: string[], screen: string }} Seen */
/** What the reader sees: the address without its host, the title, how far down he is, the passage a link's line stands beside.
 *  @param {import('puppeteer').Page} page @returns {Promise<Seen>} */
const see = (page) => page.evaluate(() => {
  const sc = document.querySelector('#root .pager-page.is-active .screen-scroll') || document.querySelector('#root .screen-scroll');
  return {
    at: location.pathname + location.search + location.hash, title: document.title.replace(' — VOTReader', ''), top: sc ? Math.round(sc.scrollTop) : -1,
    led: [...(sc ? sc.querySelectorAll('[data-led-to]') : [])].map((e) => (e.closest('[data-hl-key]') || e.querySelector('[data-hl-key]') || e).getAttribute('data-hl-key') || ''),
    screen: (document.getElementById('opening') || document.body).innerText.replace(/\s+/g, ' ').slice(0, 200),
  };
});
/** Wait until the page says what is wanted, and say what it said. @param {import('puppeteer').Page} page @param {(s: Seen) => boolean} ok @param {string} what */
async function until(page, ok, what) {
  let s = /** @type {Seen | null} */ (null);
  for (let i = 0; i < 100; i++) {
    s = await see(page).catch(() => null);   // a page on its way to another document
    if (s && ok(s)) break;
    await sleep(100);
  }
  check(!!s && ok(s), `${what} (${s ? `${s.at} "${s.title}" top ${s.top}${s.led.length ? ' line at ' + s.led : ''}` : 'no page'})`);
  return /** @type {Seen} */ (s);
}
const opened = (/** @type {import('puppeteer').Page} */ page) => page.waitForFunction(() => !document.getElementById('opening') && !!document.querySelector('#root .screen-layout, #root .screen-scroll'), { timeout: 30000 });
const go = async (/** @type {import('puppeteer').Page} */ page, /** @type {string} */ at) => { await page.goto(base + at, { waitUntil: 'load' }); await opened(page); };
const roll = (/** @type {import('puppeteer').Page} */ page, /** @type {number} */ y) => page.evaluate((to) => { const sc = document.querySelector('#root .pager-page.is-active .screen-scroll'); if (sc) sc.scrollTop = to; }, y);
const toBrowser = (/** @type {import('puppeteer').Page} */ page) => page.evaluate(() => { window.dispatchEvent(new Event('blur')); });

try {
  const ctx = await browser.createBrowserContext();
  const tab = async () => {
    const page = await ctx.newPage();
    await page.setViewport({ width: 412, height: 860, deviceScaleFactor: 1, isMobile: true, hasTouch: true });
    page.on('pageerror', (e) => check(false, 'the page threw ' + /** @type {Error} */ (e).message));
    await page.evaluateOnNewDocument(() => { if (!localStorage.getItem('vot-state')) { localStorage.setItem('vot-state', JSON.stringify({ theme: 'dark', hasSeenWelcome: true, settings: {} })); localStorage.setItem('vot-onboarded', '1'); } });
    return page;
  };
  const one = await tab();
  await go(one, '/');
  await one.waitForFunction(() => !!navigator.serviceWorker.controller, { timeout: 60000 });

  await go(one, '/the-wide-path#3');
  const there = await until(one, (s) => s.at === '/the-wide-path#3' && s.title === 'The Wide Path' && s.led[0] === 'letter:the-wide-path:3' && s.top > 100, 'a letter’s address opens it at the passage it names');
  await one.reload({ waitUntil: 'load' }); await opened(one);
  await until(one, (s) => s.at === '/the-wide-path#3' && !s.led.length && Math.abs(s.top - there.top) < 60, 'loaded again: the same place, and no line as if a link had led there');

  await roll(one, 100000);
  await until(one, (s) => s.at === '/the-wide-path', 'read on: the passage goes from the address, and none follows him');
  await toBrowser(one);
  await until(one, (s) => /^\/the-wide-path#\d+$/.test(s.at) && s.at !== '/the-wide-path#3', 'he turns to the address bar: it names the passage he is at');

  await one.evaluate(() => { /** @type {any} */ (window).__openPage('settings'); });
  await until(one, (s) => s.at === '/settings' && s.title === 'Settings', 'another page has its own');
  await one.goBack(); await until(one, (s) => /^\/the-wide-path/.test(s.at) && s.title === 'The Wide Path', 'and Back is the letter’s again');
  await one.evaluate(() => { /** @type {any} */ (window).__openPage('john'); });
  await until(one, (s) => s.at === '/john' && s.title === 'John', 'a book of the Bible');
  const names = await one.evaluate(() => {
    const all = [...document.querySelectorAll('#root button, #root [role="button"]')].filter((b) => b.getClientRects().length), name = (/** @type {Element} */ b) => (b.getAttribute('aria-label') || b.textContent || '').trim();
    const third = /** @type {HTMLElement | undefined} */ (all.find((b) => /^(John |Chapter )?3(\D|$)/.test(name(b))));
    if (third) third.click();
    return third ? '' : all.map(name).join(' | ').slice(0, 400);
  });
  check(!names, 'a tap on its chapter 3' + (names && ': none among ' + names));
  await until(one, (s) => s.at === '/john-3' && s.title === 'John 3', 'and so has a chapter');
  await one.goBack(); await until(one, (s) => s.at === '/john' && s.title === 'John', 'Back from it');
  await go(one, '/the-wide-path');

  const two = await tab();
  await go(two, '/purity-ch1');
  await until(two, (s) => s.at === '/purity-ch1' && /Purity/.test(s.title) && !s.led.length, 'a study’s chapter in a second window, with no line beside a passage nobody named');
  await one.bringToFront();
  await one.reload({ waitUntil: 'load' }); await opened(one);
  await until(one, (s) => /^\/the-wide-path/.test(s.at) && s.title === 'The Wide Path', 'the first window loaded again is still its own page, not the second’s');

  await one.evaluate(() => { location.hash = '#1'; });
  await until(one, (s) => s.at === '/the-wide-path#1' && s.led[0] === 'letter:the-wide-path:1', 'the place changed by hand is gone to');
  const heard = await one.evaluate(() => document.referrer);
  check(heard === base + '/', 'the page it comes from is not named to it: ' + heard);

  await two.bringToFront();
  await two.goto(base + '/no-such-page', { waitUntil: 'load' });
  await until(two, (s) => /find what this link points to/.test(s.screen), 'a name no page has says so');
  await two.click('#opening button'); await opened(two);
  await until(two, (s) => s.at !== '/no-such-page' && !/find what this link/.test(s.screen), 'and its button opens the app');

  await one.bringToFront();
  await one.setOfflineMode(true);
  await go(one, '/settings');
  await until(one, (s) => s.at === '/settings' && s.title === 'Settings', 'with no signal an address opens its page');
  await go(one, '/the-wide-path#2');
  await until(one, (s) => s.at === '/the-wide-path#2' && s.led[0] === 'letter:the-wide-path:2', 'and its passage');
} finally {
  await browser.close();
  server.close();
}
console.log(failures ? `\ne2e-addresses: ${failures} FAILED` : '\ne2e-addresses PASS');
process.exit(failures ? 1 : 0);
