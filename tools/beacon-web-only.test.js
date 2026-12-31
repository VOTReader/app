// @ts-nocheck
/* bc1 (Corbin via hub 2026-10-05): Cloudflare Web Analytics counts visits to the WEBSITE only. The phone
   app loads the same index.html from https://appassets.androidplatform.net, so the beacon is injected by a
   host check instead of a static <script src>: the app, the review preview and a local server send nothing.
   cf-noagent (hub 2026-10-24: ~85 % of 30 days' counts were our own): nor an automated browser
   (navigator.webdriver) or a browser marked vot-no-stats, which ?nostats=1 sets (the S22 keeper's Chrome). */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HTML = fs.readFileSync(path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../app/src/main/assets/index.html'), 'utf8');
const LOADER = HTML.split('<script>').slice(1).map((s) => s.split('</script>')[0]).find((s) => s.includes('cloudflareinsights'));

/** A localStorage stand-in (null = storage that throws, as a blocked one does). */
const store = (init = {}) => {
  const m = new Map(Object.entries(init));
  return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => { m.set(k, String(v)); }, m };
};
const blocked = { getItem() { throw new Error('denied'); }, setItem() { throw new Error('denied'); } };
const beacons = () => [...document.querySelectorAll('script[src*="cloudflareinsights"]')];
const files = () => [...document.querySelectorAll('link[rel="preload"][href*="cloudflareinsights"]')];
let onLoad = [];
/** Run the page's own loader as if the page were served from `host` (a real browser by default). */
const runOn = (host, { search = '', webdriver = false, ls = store() } = {}) => {
  const add = vi.spyOn(window, 'addEventListener').mockImplementation((type, fn) => { if (type === 'load') onLoad.push(fn); });
  new Function('location', 'navigator', 'localStorage', LOADER)({ hostname: host, search, get pathname() { return location.pathname; }, get href() { return location.href; } }, { webdriver }, ls);
  add.mockRestore();
};
/** The page has loaded, and the beacon's file is here. */
const loaded = () => { for (const fn of onLoad.splice(0)) fn(); for (const l of files()) { l.onload(); l.remove(); } };
const real = location.pathname;

let preloads;
beforeEach(() => {
  for (const s of [...beacons(), ...files()]) s.remove();
  onLoad = []; delete window.__votHush; window.__cfBeacon = undefined;
  preloads = vi.spyOn(DOMTokenList.prototype, 'supports').mockReturnValue(true);   // jsdom says no
});
afterEach(() => { preloads.mockRestore(); history.replaceState(null, '', real); });

describe('the Cloudflare beacon loads on the website only (bc1)', () => {
  it('no static beacon tag: every load goes through the host check', () => {
    expect(HTML).not.toMatch(/<script[^>]+src="https:\/\/static\.cloudflareinsights\.com/);
    expect(LOADER).toBeTruthy();
  });

  it('the website gets one beacon, with its token and spa off', () => {
    runOn('votreader.github.io');
    expect(beacons(), 'not before the page has loaded').toHaveLength(0);
    loaded();
    expect(beacons()).toHaveLength(1);
    expect(JSON.parse(beacons()[0].getAttribute('data-cf-beacon'))).toEqual({ token: '4daaa3064b7d4d93851405bf00114c92', spa: false });
  });

  it('the phone app, the preview and a local server get none', () => {
    for (const host of ['appassets.androidplatform.net', 'votreader-preview.pages.dev', 'localhost', '127.0.0.1']) runOn(host);
    loaded();
    expect(beacons()).toHaveLength(0);
    expect(window.__votHush).toBeUndefined();
  });
});

describe('our own opens load no beacon (cf-noagent)', () => {
  it('an automated browser (headless walks, check:live) gets none', () => {
    runOn('votreader.github.io', { webdriver: true });
    loaded();
    expect(beacons()).toHaveLength(0);
  });

  it('a browser marked vot-no-stats gets none', () => {
    runOn('votreader.github.io', { ls: store({ 'vot-no-stats': '1' }) });
    loaded();
    expect(beacons()).toHaveLength(0);
  });

  it('?nostats=1 marks the browser and skips this open and every later one', () => {
    const ls = store();
    runOn('votreader.github.io', { search: '?nostats=1', ls });
    expect(ls.m.get('vot-no-stats')).toBe('1');
    runOn('votreader.github.io', { ls });
    loaded();
    expect(beacons()).toHaveLength(0);
  });

  it('a look-alike query does not mark it; blocked storage still counts the visit', () => {
    const ls = store();
    runOn('votreader.github.io', { search: '?nostats=10', ls });
    expect(ls.m.has('vot-no-stats')).toBe(false);
    runOn('votreader.github.io', { ls: blocked });
    loaded();
    expect(beacons()).toHaveLength(2);
  });
});

/* Every page has its own address (12-31, src/hooks/use-page-address.js). The beacon sends the address it finds: with its one page view, and
   again, with its timings, when the reader leaves, as long as __cfBeacon is there. */
describe('Cloudflare hears of a visit, never of a page', () => {
  const ticks = async (n) => { for (let i = 0; i < n; i++) await new Promise((r) => setTimeout(r)); };
  const at = () => location.pathname + location.search + location.hash;
  it.each(['onload', 'onerror'])('while it runs the address is the app’s own, and then the page’s again (%s)', async (end) => {
    const heard = [];
    window.addEventListener('vot:names', () => heard.push(at()), { once: true });
    history.replaceState({ n: 2 }, '', '/app/john-3?x=1#16');
    runOn('votreader.github.io');
    expect(at()).toBe('/app/john-3?x=1#16');
    loaded();
    window.__cfBeacon = { load: 'single' };
    expect([at(), history.state, window.__votHush]).toEqual(['/app/', { n: 2 }, true]);
    beacons()[0][end]();
    expect(at(), 'its sending is a task of its own').toBe('/app/');
    await ticks(3);
    expect([at(), history.state, window.__votHush, window.__cfBeacon]).toEqual(['/app/john-3?x=1#16', { n: 2 }, false, null]);
    expect(heard).toEqual(['/app/john-3?x=1#16']);
  });
  it('he came by a link: where from is what its small file heard, once', () => {
    runOn('votreader.github.io');
    loaded();
    expect(Object.hasOwn(document, 'referrer')).toBe(false);
    sessionStorage.setItem('vot-from', 'https://l.facebook.com/');
    runOn('votreader.github.io');
    loaded();
    expect([document.referrer, sessionStorage.getItem('vot-from')]).toEqual(['https://l.facebook.com/', null]);
    delete document.referrer;
  });
  it('its file is blocked: nothing is counted, and the address never changed', () => {
    history.replaceState(null, '', '/app/john-3');
    runOn('votreader.github.io');
    for (const fn of onLoad.splice(0)) fn();
    expect(files()).toHaveLength(1);
    files()[0].dispatchEvent(new Event('error'));
    expect([at(), beacons().length, window.__votHush]).toEqual(['/app/john-3', 0, undefined]);
  });
  it('a browser that knows no preload counts as soon as the page has loaded', () => {
    preloads.mockReturnValue(false);
    runOn('votreader.github.io');
    for (const fn of onLoad.splice(0)) fn();
    expect([files().length, beacons().length]).toEqual([0, 1]);
  });
  it('he has gone on to another page meanwhile: that one keeps its address', async () => {
    history.replaceState({ n: 0 }, '', '/app/john-3');
    runOn('votreader.github.io');
    loaded();
    history.pushState({ n: 1 }, '');
    beacons()[0].onload();
    await ticks(3);
    expect([at(), window.__votHush]).toEqual(['/app/', false]);   // use-page-address.js, told by vot:names, puts its own name there
  });
});
