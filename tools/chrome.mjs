/* A headless Chrome driven over its own protocol, with no package in between: the job that publishes the site runs no code
   but GitHub's and this repository's. Only what tools/publish.mjs needs. */
import { spawn } from 'node:child_process';
import { existsSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const PLACES = [process.env.CHROME || '', '/usr/bin/google-chrome', '/usr/bin/chromium', '/usr/bin/chromium-browser', '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'];

/** @typedef {{ open: (url: string) => Promise<void>, run: (fn: Function | string, ...args: any[]) => Promise<any>, send: (method: string, params?: any) => Promise<any> }} Tab */

/** @param {{ args?: string[] }} [o] @returns {Promise<{ tab: (size?: { width: number, height: number }) => Promise<Tab>, faults: string[], close: () => Promise<void> }>} */
export async function chrome({ args = [] } = {}) {
  let at = PLACES.find((p) => p && existsSync(p));
  if (!at) at = await import('puppeteer').then((p) => p.default.executablePath());   // on a machine that has the packages
  const home = mkdtempSync(join(tmpdir(), 'vot-chrome-'));
  const p = spawn(at, ['--headless=new', '--remote-debugging-port=0', '--user-data-dir=' + home, '--no-sandbox', '--disable-dev-shm-usage', '--no-first-run', '--no-default-browser-check',
    '--disable-extensions', '--disable-background-networking', '--disable-component-update', '--disable-background-timer-throttling', '--disable-backgrounding-occluded-windows',
    '--disable-renderer-backgrounding', '--hide-scrollbars', '--mute-audio', ...args, 'about:blank'], { stdio: ['ignore', 'ignore', 'pipe'] });
  const address = await new Promise((/** @type {(v: string) => void} */ yes, no) => {
    let said = '';
    const late = setTimeout(() => no(new Error('Chrome did not start in 30 s:\n' + said.slice(-2000))), 30000);
    p.stderr.on('data', (d) => { said += d; const m = /DevTools listening on (ws:\S+)/.exec(said); if (m) { clearTimeout(late); yes(m[1]); } });
    p.on('exit', (code) => { clearTimeout(late); no(new Error('Chrome ended (' + code + '):\n' + said.slice(-2000))); });
  });
  const ws = new WebSocket(address);
  await new Promise((yes, no) => { ws.onopen = yes; ws.onerror = () => no(new Error('no answer from Chrome')); });
  let n = 0;
  /** @type {Map<number, { yes: (v: any) => void, no: (e: Error) => void }>} */ const open = new Map();
  /** @type {Map<string, () => void>} */ const loaded = new Map();
  const faults = /** @type {string[]} */ ([]);
  ws.onmessage = (e) => {
    const m = JSON.parse(String(e.data));
    if (m.id) { const w = open.get(m.id); open.delete(m.id); if (w) { if (m.error) w.no(new Error(m.error.message)); else w.yes(m.result); } return; }
    if (m.method === 'Page.loadEventFired') loaded.get(m.sessionId)?.();
    if (m.method === 'Runtime.exceptionThrown') faults.push(m.params.exceptionDetails.exception?.description || m.params.exceptionDetails.text);
    if (m.method === 'Inspector.targetCrashed') { for (const w of open.values()) w.no(new Error('the tab crashed')); open.clear(); }
  };
  ws.onclose = () => { for (const w of open.values()) w.no(new Error('Chrome is gone')); open.clear(); };
  const ask = (/** @type {string} */ method, /** @type {any} */ params = {}, /** @type {string} */ sessionId = '') => new Promise((/** @type {(v: any) => void} */ yes, no) => {
    const id = ++n;
    open.set(id, { yes, no });
    ws.send(JSON.stringify({ id, method, params, ...(sessionId ? { sessionId } : {}) }));
  });
  return {
    faults,
    async tab(size = { width: 412, height: 915 }) {
      const { browserContextId } = await ask('Target.createBrowserContext');
      const { targetId } = await ask('Target.createTarget', { url: 'about:blank', browserContextId, newWindow: true });
      const { sessionId } = await ask('Target.attachToTarget', { targetId, flatten: true });
      await Promise.all([ask('Page.enable', {}, sessionId), ask('Runtime.enable', {}, sessionId), ask('Inspector.enable', {}, sessionId),
        ask('Emulation.setDeviceMetricsOverride', { ...size, deviceScaleFactor: 1, mobile: true }, sessionId), ask('Emulation.setTouchEmulationEnabled', { enabled: true }, sessionId)]);
      return {
        async open(url) { const there = new Promise((/** @type {(v?: any) => void} */ yes) => loaded.set(sessionId, yes)); await ask('Page.navigate', { url }, sessionId); await there; },
        async run(fn, ...a) {
          const { result, exceptionDetails: bad } = await ask('Runtime.evaluate', { expression: typeof fn === 'string' ? fn : '(' + fn + ')(...' + JSON.stringify(a) + ')', awaitPromise: true, returnByValue: true }, sessionId);
          if (bad) throw new Error(bad.exception?.description || bad.text);
          return result.value;
        },
        send: (method, params) => ask(method, params, sessionId),
      };
    },
    async close() {
      p.removeAllListeners('exit');
      const gone = new Promise((r) => p.once('exit', r)), late = (/** @type {number} */ ms) => new Promise((r) => { setTimeout(r, ms).unref(); });
      ask('Browser.close').catch(() => {});
      await Promise.race([gone, late(1500)]);
      if (p.exitCode === null) p.kill('SIGKILL');
      ws.close(); p.stderr.destroy(); p.unref();
      try { rmSync(home, { recursive: true, force: true, maxRetries: 3, retryDelay: 100 }); } catch (_e) { /* Windows still holds it */ }
    },
  };
}
