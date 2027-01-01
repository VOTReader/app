// @ts-nocheck
/* The big texts load after the app has opened (index.html's loader, run here as the page runs it). One that did not come, or came
   broken, offers Try again, and the signal coming back brings it; a file of a new version never goes into an old version's page.
   jsdom fetches no script, so a test plays the browser's part: it lets the bundle's files define what they declare, then fires `load`. */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { registerServiceWorker } from './src/utils/sw-register.js';
import { beforeLazyReload, flushBeforeLazyReload, _resetForTests as resetHolds } from './src/utils/update-hold.js';

const ASSETS = dirname(fileURLToPath(import.meta.url));
const read = (...at) => readFileSync(resolve(ASSETS, ...at), 'utf8');
const INDEX = read('index.html'), BUILD = read('..', '..', '..', '..', 'tools', 'build.py');

/** The files build.py puts into a bundle. */
const files = (list) => [...new RegExp(`^${list} = \\[([\\s\\S]*?)^\\]`, 'm').exec(BUILD)[1].replace(/#.*/g, '').matchAll(/'([^']+)'/g)].map((x) => x[1]);
const BIBLE = { path: 'dist/bundle-a-bible.js', files: files('A_BIBLE'), corpus: '__bibleCorpus', load: '__loadBibleCorpus', finish: '__finishBibleInit' };
const MATTHEW = { path: 'dist/bundle-a-matthew.js', files: files('A_MATTHEW'), corpus: '__matthewCorpus', load: '__loadMatthewCorpus', finish: '__finishMatthewInit' };
const VOT = { path: 'dist/bundle-a-vot.js', files: files('A_VOT'), corpus: '__votCorpus', load: '__loadVotCorpus', finish: '__finishVotInit' };
const ALL = [BIBLE, MATTHEW, VOT];

const names = new Map(), defined = new Set(), listening = [];
/** These files running: what each declares lands on the window. */
function run(list) {
  for (const f of list) {
    if (!names.has(f)) names.set(f, [...read(f).matchAll(/^var\s+([A-Za-z_$][\w$]*)/gm)].map((x) => x[1]));
    for (const g of names.get(f)) { window[g] = {}; defined.add(g); }
  }
}
function install() {
  const code = /<script>\s*(window\.__makeLazyLoader = function[\s\S]*?)<\/script>/.exec(INDEX)[1];
  const add = window.addEventListener.bind(window);
  const spy = vi.spyOn(window, 'addEventListener').mockImplementation((t, fn, o) => { if (t === 'online') listening.push(fn); return add(t, fn, o); });
  try { new Function(code)(); } finally { spy.mockRestore(); }
}
const asked = (c) => [...document.head.querySelectorAll('script[src]')].filter((s) => s.getAttribute('src') === c.path);
const last = (c, event) => asked(c).at(-1).dispatchEvent(new Event(event));
const flush = () => new Promise((r) => { setTimeout(r, 0); });
/** A load whose script comes: what runs meanwhile, then how the ask ends. */
async function comes(c, meanwhile) {
  const ends = window[c.load]().then(() => 'loaded', () => 'failed');
  if (meanwhile) await meanwhile();
  last(c, 'load');
  return ends;
}
const state = (c) => ({ loaded: window[c.corpus].loaded, error: window[c.corpus].error });

function clean() {
  for (const c of ALL) { delete window[c.corpus]; delete window[c.load]; delete window[c.finish]; }
  for (const k of ['__makeLazyLoader', '__votSwTookOver', '__votOtherCorpus', 'flushBeforeLazyReload', ...defined]) delete window[k];
  defined.clear();
  for (const fn of listening.splice(0)) window.removeEventListener('online', fn);
  document.head.innerHTML = '';
  vi.useRealTimers();
}
afterEach(clean);

describe('a text that came', () => {
  it.each(ALL)('$path: it is there, once every file in it has run', async (c) => {
    install();
    const finish = vi.fn();
    window[c.finish] = finish;
    run(c.files);
    expect(await comes(c)).toBe('loaded');
    expect(state(c)).toEqual({ loaded: true, error: false });
    expect(finish).toHaveBeenCalledTimes(1);
  });

  it('came broken, or any one of its files did: Try again, which fetches it again', async () => {
    for (const c of ALL) {
      for (const broken of [c.files, ...c.files.map((f) => [f])]) {
        clean();
        install();
        run(c.files.filter((f) => !broken.includes(f)));
        expect(await comes(c), broken.join()).toBe('failed');
        expect(state(c)).toEqual({ loaded: false, error: true });
      }
      window[c.load](true).catch(() => {});
      expect(asked(c)).toHaveLength(2);
    }
  });

  /* With no signal the worker answers with the version before's file, which may lack one this version names; the line it adds to
     its end says that it ran to the end. */
  it('the version before\'s copy counts when it ran to its end, and only its own line says so', async () => {
    const mark = new Function(`return (${/^async function otherBuildCopy\([\s\S]*?^\}$/m.exec(read('service-worker.js'))[0]});`)();
    const ranToEnd = async (c) => new Function(await (await mark(new Response(''), './' + c.path)).text())();
    install();
    expect(await comes(VOT, () => { run(VOT.files.slice(0, -1)); return ranToEnd(VOT); })).toBe('loaded');
    clean();
    window.__votOtherCorpus = ['./' + VOT.path];   // of an earlier load
    install();
    expect(await comes(VOT, () => ranToEnd(BIBLE))).toBe('failed');
  });
});

describe('a text that did not come', () => {
  it('a line that stalls: Try again after 45 s, and a copy that lands later still counts', async () => {
    vi.useFakeTimers();
    install();
    const ends = window[BIBLE.load]().then(() => 'loaded', () => 'failed');
    vi.advanceTimersByTime(44000);
    expect(state(BIBLE).error).toBe(false);
    vi.advanceTimersByTime(2000);
    expect(await ends).toBe('failed');
    expect(state(BIBLE).error).toBe(true);
    run(BIBLE.files);
    last(BIBLE, 'load');
    expect(state(BIBLE)).toEqual({ loaded: true, error: false });
  });

  it('a screen that asks at every render does not loop on the failure', async () => {
    install();
    window.__votCorpus.subscribe(() => { window.__loadVotCorpus().catch(() => {}); });
    window.__loadVotCorpus().catch(() => {});
    for (let round = 0; round < 10; round++) { last(VOT, 'error'); await flush(); }
    expect(asked(VOT)).toHaveLength(1);
    expect(state(VOT).error).toBe(true);
  });

  it('Try again fetches it at once, and so does an ask some time later', () => {
    vi.useFakeTimers({ toFake: ['Date', 'setTimeout', 'clearTimeout'] });
    install();
    const ask = (again) => { window.__loadVotCorpus(again).catch(() => {}); return asked(VOT).length; };
    ask();
    last(VOT, 'error');
    expect(ask()).toBe(1);
    expect(ask(true)).toBe(2);
    last(VOT, 'error');
    vi.advanceTimersByTime(10000);
    expect(ask()).toBe(3);
  });

  it('the signal coming back brings what failed, and nothing nobody asked for or that is there', async () => {
    install();
    window.dispatchEvent(new Event('online'));
    expect(ALL.flatMap(asked)).toEqual([]);
    window.__loadVotCorpus().catch(() => {});
    last(VOT, 'error');
    await flush();
    window.dispatchEvent(new Event('online'));
    expect(asked(VOT)).toHaveLength(2);
    run(VOT.files);
    last(VOT, 'load');
    window.dispatchEvent(new Event('online'));
    expect(state(VOT).loaded).toBe(true);
    expect(ALL.flatMap(asked)).toHaveLength(2);
  });
});

/* A new worker has claimed the page and holds only the new version's files. */
describe('a new version took over while the page was open', () => {
  let reload, back, took;
  beforeEach(() => {
    vi.useFakeTimers();
    reload = vi.fn();
    const keep = (on, key, value) => { const was = Object.getOwnPropertyDescriptor(on, key); Object.defineProperty(on, key, { configurable: true, value }); return () => (was ? Object.defineProperty(on, key, was) : delete on[key]); };
    const controller = (cacheVersion) => ({ postMessage: (msg, ports) => { if (msg.type === 'GET_VERSION') ports[0].postMessage({ type: 'VERSION', cacheVersion, corpusVersion: 'c42' }); } });
    const sw = { controller: controller('v1.0.2-OLD'), removeEventListener() {}, addEventListener: (type, fn) => { if (type === 'controllerchange') took = () => { sw.controller = controller('v1.0.2-NEW'); fn(); }; },
      register: () => Promise.resolve({ waiting: null, installing: null, addEventListener() {}, update() {} }) };
    back = [keep(navigator, 'serviceWorker', sw), keep(window, 'location', { reload, href: 'http://localhost/index.html' })];
  });
  afterEach(() => { resetHolds(); for (const f of back) f(); });
  const ms = (n) => vi.advanceTimersByTimeAsync(n);

  it('the page reloads at once, and a text asked for in that moment is not put into the old page', async () => {
    install();
    registerServiceWorker();
    await ms(13000);
    took();
    await ms(0);
    expect(reload).toHaveBeenCalledTimes(1);
    window.__loadVotCorpus().catch(() => {});
    await ms(4000);
    expect(asked(VOT)).toEqual([]);
  });

  it('the signal coming back does not ask either: the reload brings the new version', () => {
    install();
    window.__loadVotCorpus().catch(() => {});
    window.__votSwTookOver = true;
    last(VOT, 'error');
    window.dispatchEvent(new Event('online'));
    expect(asked(VOT)).toHaveLength(1);
    expect(reload).not.toHaveBeenCalled();
  });

  it('a voice note being recorded is written down first, for 1.5 s at most', async () => {
    const ask = (write) => { clean(); vi.useFakeTimers(); resetHolds(); reload.mockClear(); install(); window.flushBeforeLazyReload = flushBeforeLazyReload; window.__votSwTookOver = true; beforeLazyReload(write); window.__loadVotCorpus(); };
    ask(() => new Promise((r) => { setTimeout(r, 300); }));
    await ms(299);
    expect(reload).not.toHaveBeenCalled();
    await ms(1);
    expect(reload).toHaveBeenCalledTimes(1);
    ask(() => new Promise(() => {}));
    await ms(1499);
    expect(reload).not.toHaveBeenCalled();
    await ms(1);
    expect(reload).toHaveBeenCalledTimes(1);
    ask(() => { throw new Error('boom'); });
    await ms(0);
    expect(reload).toHaveBeenCalledTimes(1);
  });
});
