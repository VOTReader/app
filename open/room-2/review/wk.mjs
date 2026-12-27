/* Playwright's WebKit behind the few of puppeteer's calls my walks use (ENGINE=webkit): Safari's engine, an iPhone's size and touch */
import { createRequire } from 'node:module';
import { mkdtempSync, rmSync } from 'node:fs';
const { webkit } = createRequire('/opt/node-tools/package.json')('playwright');
const UA = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_6 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.6 Mobile/15E148 Safari/604.1';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const ser = (a) => (a === undefined ? 'undefined' : a instanceof RegExp ? String(a) : JSON.stringify(a));
const call = (fn, args) => (typeof fn === 'string' ? fn : '(' + fn + ')(' + args.map(ser).join(',') + ')');
/* a window of its own with a real profile: WebKit's private windows, which Playwright's usual contexts are, refuse to keep a picture or a recording */
const open = new Set();
export const wkLaunch = async () => ({ raw: null, webkit: true, createBrowserContext: async () => ({ close: async () => {} }), pages: async () => [], close: async () => { for (const c of open) await c().catch(() => {}); }, version: () => 'webkit' });
export async function wkPage(browser, view = { width: 390, height: 844, isMobile: true, hasTouch: true, deviceScaleFactor: 1 }, sw = false) {
  const phone = !!view.isMobile;
  const dir = mkdtempSync('/tmp/claude-0/s/624242455109/scratchpad/review/wkprofile-');
  const opts = { viewport: { width: view.width, height: view.height }, isMobile: phone, hasTouch: !!view.hasTouch, deviceScaleFactor: view.deviceScaleFactor || 1, ...(phone ? { userAgent: UA } : {}), serviceWorkers: sw ? 'allow' : 'block' };
  // WKPRIVATE=1: a private window, as Safari's (nothing kept after it closes, no pictures or recordings in the database)
  const priv = process.env.WKPRIVATE ? await webkit.launch({ headless: true }) : null;
  const context = priv ? await priv.newContext(opts) : await webkit.launchPersistentContext(dir, { headless: true, ...opts });
  const raw = context.pages()[0] || await context.newPage(); let wants = false;
  const shut = async () => { open.delete(shut); await context.close(); if (priv) await priv.close(); rmSync(dir, { recursive: true, force: true }); }; open.add(shut);
  const page = {
    raw, context,
    evaluate: (fn, ...a) => raw.evaluate(call(fn, a)),
    evaluateOnNewDocument: (fn, ...a) => raw.addInitScript({ content: call(fn, a) }),
    goto: (u, o) => raw.goto(u, o), reload: (o) => raw.reload(o), close: shut, url: () => raw.url(), title: () => raw.title(), bringToFront: () => raw.bringToFront(),
    screenshot: (o) => raw.screenshot(o), addStyleTag: (o) => raw.addStyleTag(o), setOfflineMode: (b) => context.setOffline(b), setUserAgent: async (u) => raw.addInitScript({ content: 'Object.defineProperty(navigator, "userAgent", { get: () => ' + JSON.stringify(u) + ' })' }), exposeFunction: (n, f) => raw.exposeFunction(n, f), setDefaultTimeout: (n) => raw.setDefaultTimeout(n),
    setViewport: (v) => raw.setViewportSize({ width: v.width, height: v.height }), setRequestInterception: async () => { wants = true; },
    waitForFunction: async (fn, o = {}, ...a) => { const until = Date.now() + ((o && o.timeout) || 30000); for (;;) { const v = await raw.evaluate(call(fn, a)).catch((e) => { if (/closed|crashed/i.test(String(e.message))) throw e; return false; }); if (v) return v; if (Date.now() > until) throw new Error('waited too long for ' + String(fn).slice(0, 160)); await sleep(100); } },
    keyboard: raw.keyboard, touchscreen: raw.touchscreen,
    mouse: { move: (...a) => raw.mouse.move(...a), down: (...a) => raw.mouse.down(...a), up: (...a) => raw.mouse.up(...a), click: (x, y, o) => raw.mouse.click(x, y, o), wheel: ({ deltaX = 0, deltaY = 0 }) => raw.mouse.wheel(deltaX, deltaY) },
    createCDPSession: async () => ({ send: async () => ({}), on() {}, detach: async () => {} }), emulateMediaFeatures: async (l) => raw.emulateMedia({ colorScheme: (l.find((x) => x.name === 'prefers-color-scheme') || {}).value, reducedMotion: (l.find((x) => x.name === 'prefers-reduced-motion') || {}).value }),
    on: (what, f) => {
      if (what === 'request' && wants) { wants = false; context.route('**/*', (route) => f({ url: () => route.request().url(), method: () => route.request().method(), headers: () => route.request().headers(), continue: () => route.continue(), abort: (why) => route.abort(why), respond: ({ status, headers, contentType, body }) => route.fulfill({ status, headers: { ...headers }, contentType, body }) })); return page; }
      if (what === 'request') { raw.on('request', (r) => f({ url: () => r.url() })); return page; }
      raw.on(what, f); return page;
    },
  };
  return page;
}
