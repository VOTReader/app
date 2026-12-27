/* A driver for trying the app in Chrome's and Safari's engines. Scratch, never in the repo. */
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const pw = require('playwright');
export const PORTS = { d: 8101, main: 8102, b: 8103, fix: 8104, joined: 8105, web: 8106, answers: 8107, studies: 8108, letter2: 8109, way: 8110, lmain: 8111, next: 8112, cure: 8119 };
export const SHOTS = '/tmp/claude-0/s/119878012434/scratchpad/refute/shots/';
export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const running = {};
export async function browserOf(engine) {
  if (!running[engine]) {
    running[engine] = engine === 'webkit'
      ? await pw.webkit.launch({ env: { ...process.env, MESA_SHADER_CACHE_DISABLE: 'true' } })
      : await pw.chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  }
  return running[engine];
}
export async function closeAll() { for (const k of Object.keys(running)) { await running[k].close().catch(() => {}); delete running[k]; } }

/** One reader: a fresh profile in one engine. */
export async function reader({ engine = 'chromium', build = 'd', w = 390, h = 780, theme = 'dark', scale = 1, settings = {}, touch = w < 1000, dpr = 1,
  sw = 'block', state = {}, extra = {}, init = null } = {}) {
  const b = await browserOf(engine);
  const ctx = await b.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: dpr, hasTouch: touch, isMobile: touch, serviceWorkers: sw,
    baseURL: `http://127.0.0.1:${PORTS[build]}/`, ...extra });
  await ctx.addInitScript(({ theme, scale, settings, state }) => {
    try {
      if (!localStorage.getItem('vot-about-seen')) {
        localStorage.setItem('vot-about-seen', '1'); localStorage.setItem('vot-tour-done', '1'); localStorage.setItem('vot-welcomed', '1');
        localStorage.setItem('vot-state', JSON.stringify({ theme, hasSeenWelcome: true, settings: { fontScale: String(scale), ...settings }, ...state }));
      }
    } catch (_e) { /* none */ }
  }, { theme, scale, settings, state });
  if (init) await ctx.addInitScript(init);
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
  page.on('console', (m) => { if (m.type() === 'error') errors.push('console: ' + m.text().slice(0, 300)); });
  const name = `${build}-${engine}-${w}${theme === 'light' ? '-light' : ''}${scale !== 1 ? '-' + Math.round(scale * 100) : ''}`;
  const R = { ctx, page, errors, engine, build, w, h, name };
  R.go = async (path, ms = 900) => { await page.goto('/index.html' + (path || ''), { waitUntil: 'load' }); await R.up(); await sleep(ms); };
  R.up = () => page.waitForFunction(() => { const r = document.getElementById('root'); return r && r.children.length && document.querySelector('.screen-scroll, .sw-root, .home-root'); }, null, { timeout: 45000 });
  R.shot = async (n, o = {}) => { const p = SHOTS + n + '--' + name + '.png'; await page.screenshot({ path: p, ...o }); return p; };
  R.close = () => ctx.close();
  /** The column on show. */
  R.top = () => page.evaluate(() => { const c = document.querySelector('.pager-page.is-active .screen-scroll') || [...document.querySelectorAll('.screen-scroll')].find((x) => !x.closest('[inert]') && x.getClientRects().length); return c ? Math.round(c.scrollTop) : null; });
  R.scroll = (y) => page.evaluate((y) => { const c = document.querySelector('.pager-page.is-active .screen-scroll') || [...document.querySelectorAll('.screen-scroll')].find((x) => !x.closest('[inert]') && x.getClientRects().length); c.scrollTop = y; return c.scrollTop; }, y);
  /** Tap by a visible control's name or text (a RegExp source or a string that begins it). */
  R.press = async (what, o = {}) => {
    const src = what instanceof RegExp ? { s: what.source, f: what.flags } : { s: '^' + what.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), f: '' };
    const until = Date.now() + (o.wait || 4000);
    for (;;) {
      const at = await page.evaluate(async ({ src, within, nth }) => {
        const frames = () => new Promise((go) => requestAnimationFrame(() => requestAnimationFrame(go)));
        const re = new RegExp(src.s, src.f);
        const roots = within ? [...document.querySelectorAll(within)] : [document];
        const all = roots.flatMap((r) => [...r.querySelectorAll('button,a,[role=button],[role=menuitem],[role=tab],[role=switch],[role=radio],[role=option],summary,input,label')]);
        const hits = all.filter((b) => re.test((b.getAttribute('aria-label') || b.textContent || b.value || '').trim().replace(/\s+/g, ' ')) && b.getBoundingClientRect().width > 0 && !b.closest('[inert]') && getComputedStyle(b).visibility !== 'hidden');
        const b = hits[nth || 0];
        if (!b) return null;
        b.scrollIntoView({ block: 'nearest', behavior: 'instant' });
        let r, x, y, top;
        const look = () => { r = b.getBoundingClientRect(); x = r.left + r.width / 2; y = r.top + Math.min(r.height / 2, 40); top = document.elementFromPoint(x, y); return top && (b === top || b.contains(top) || top.contains(b)); };
        await frames();
        if (!look()) { b.scrollIntoView({ block: 'center', behavior: 'instant' }); await frames(); look(); }   // it had come to rest under the bottom bar
        return { x, y, covered: !(top && (b === top || b.contains(top) || top.contains(b))), name: (b.getAttribute('aria-label') || b.textContent || '').trim().replace(/\s+/g, ' ').slice(0, 80), by: top ? top.className && String(top.className).slice(0, 60) : null };
      }, { src, within: o.within, nth: o.nth });
      if (at) {
        if (at.covered && !o.quiet) console.log(`   [covered] ${at.name} under .${at.by}`);
        if (touch && !o.mouse) await page.touchscreen.tap(at.x, at.y); else await page.mouse.click(at.x, at.y);
        await sleep(o.after ?? 500);
        return at.name;
      }
      if (Date.now() > until) { if (o.soft) return null; throw new Error('no control ' + src.s + ' on ' + R.name + '; there are: ' + (await R.names()).slice(0, 40).join(' | ')); }
      await sleep(100);
    }
  };
  R.names = () => page.evaluate(() => [...document.querySelectorAll('button,a,[role=button],[role=menuitem],[role=tab],[role=switch],[role=radio]')].filter((b) => b.getBoundingClientRect().width > 0 && !b.closest('[inert]')).map((b) => (b.getAttribute('aria-label') || b.textContent || '').trim().replace(/\s+/g, ' ').slice(0, 60)).filter(Boolean));
  R.tapEl = async (sel, o = {}) => {
    const at = await page.evaluate(({ sel, nth, into }) => {
      const all = [...document.querySelectorAll(sel)].filter((e) => e.getClientRects().length && !e.closest('[inert]'));
      const e = all[nth || 0]; if (!e) return null;
      if (into !== false) e.scrollIntoView({ block: into || 'nearest', behavior: 'instant' });
      const r = e.getClientRects()[0]; return { x: r.left + r.width / 2, y: r.top + r.height / 2, t: e.textContent.trim().slice(0, 60) };
    }, { sel, nth: o.nth, into: o.into });
    if (!at) { if (o.soft) return null; throw new Error('no element ' + sel + ' on ' + R.name); }
    if (touch && !o.mouse) await page.touchscreen.tap(at.x, at.y); else await page.mouse.click(at.x, at.y);
    await sleep(o.after ?? 500);
    return at.t;
  };
  R.text = (sel) => page.evaluate((s) => { const e = [...document.querySelectorAll(s)].find((x) => x.getClientRects().length && !x.closest('[inert]')); return e ? e.textContent.trim().replace(/\s+/g, ' ') : null; }, sel);
  R.where = () => page.evaluate(() => { const t = document.querySelector('.pager-page.is-active .letter-title, .pager-page.is-active .chapter-title, .mini-title'); return { title: document.title, h: [...document.querySelectorAll('h1,h2')].filter((e) => e.getClientRects().length && !e.closest('[inert]')).map((e) => e.textContent.trim().slice(0, 60)).slice(0, 4), mini: t ? t.textContent.trim().slice(0, 80) : null }; });
  /** A real finger drag in Chromium; in WebKit the same TouchEvents made by hand. */
  R.drag = async (x0, y0, x1, y1, { steps = 12, ms = 160, hold = 0 } = {}) => {
    if (engine === 'chromium') {
      const cdp = await ctx.newCDPSession(page);
      const pt = (x, y) => [{ x: Math.round(x), y: Math.round(y) }];
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: pt(x0, y0) });
      for (let i = 1; i <= steps; i++) { await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: pt(x0 + (x1 - x0) * i / steps, y0 + (y1 - y0) * i / steps) }); await sleep(ms / steps); }
      if (hold) await sleep(hold);
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
      await cdp.detach().catch(() => {});
    } else {
      await page.evaluate(async ({ x0, y0, x1, y1, steps, ms, hold }) => {
        const el = document.elementFromPoint(x0, y0);
        const mk = (type, x, y) => {
          const t = new Touch({ identifier: 7, target: el, clientX: x, clientY: y, pageX: x, pageY: y, screenX: x, screenY: y });
          const live = type === 'touchend' ? [] : [t];
          el.dispatchEvent(new TouchEvent(type, { bubbles: true, cancelable: true, composed: true, touches: live, targetTouches: live, changedTouches: [t] }));
          const p = { touchstart: 'pointerdown', touchmove: 'pointermove', touchend: 'pointerup' }[type];
          el.dispatchEvent(new PointerEvent(p, { bubbles: true, cancelable: true, composed: true, clientX: x, clientY: y, pointerType: 'touch', pointerId: 7, isPrimary: true }));
        };
        const wait = (m) => new Promise((r) => setTimeout(r, m));
        mk('touchstart', x0, y0);
        for (let i = 1; i <= steps; i++) { await wait(ms / steps); mk('touchmove', x0 + (x1 - x0) * i / steps, y0 + (y1 - y0) * i / steps); }
        if (hold) await wait(hold);
        mk('touchend', x1, y1);
      }, { x0, y0, x1, y1, steps, ms, hold });
    }
  };
  return R;
}

let bad = 0;
export function check(ok, what, more) { if (!ok) bad++; console.log((ok ? 'ok   ' : 'BAD  ') + what + (more !== undefined ? '  ' + (typeof more === 'string' ? more : JSON.stringify(more)) : '')); return ok; }
export function note(...a) { console.log('     ' + a.map((x) => (typeof x === 'string' ? x : JSON.stringify(x))).join(' ')); }
export async function done() { await closeAll(); console.log(bad ? `== ${bad} BAD` : '== all ok'); process.exit(0); }
