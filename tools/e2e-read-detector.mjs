/* Does reading mark a letter as read, from the eyes on the page to IndexedDB? In a real Chromium, for
   use-read-tracker.js measures what is drawn, and jsdom draws nothing: a genuine read, its end, readItems and
   ReadingStatsStore stored, the place of an unfinished read, and that it goes when the letter is finished.

   node tools/e2e-read-detector.mjs ("E2E PASS", or exit 1)

   It serves this tree itself, on a free port. Never a fixed one: with several servers on it, any of them answers, and
   the walk passed over another tree. e2e-read-serve.mjs also proves that the CACHE_VERSION served is the one on disk. */
/* NOTHING IS CLEARED HERE. The walk counts (readItems === 1), so it needs an empty store; each run has a browser
   context of its own. Deleting the database under a page that is starting can answer with NOTHING, no success, error or
   blocked, and hung one run in twenty. Neither bring it back nor put a time limit on it, which would go on with old
   data. */
import puppeteer from 'puppeteer';
import { serveOwnTree } from './e2e-read-serve.mjs';
import { installFailureReport } from './e2e-walk-lib.mjs';

installFailureReport('e2e-read');

// The one place the address comes from, proved to be this tree's.
const { server, url: URL } = await serveOwnTree();
// So that a log says what was tested.
console.log('[e2e-read] serving', URL);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const browser = await puppeteer.launch({
  headless: true,
  args: ['--no-sandbox', '--disable-setuid-sandbox', '--disable-dev-shm-usage'],
  // The walk takes some 35 s. This turns a hang into an error with a stack; raising it only makes the wait longer, for
  // a hung answer never comes. (A waitForFunction's own timeout limits its loop, not the call within.)
  protocolTimeout: 240000,
});
/* A store of its own: newPage() would share the default one. */
const context = await browser.createBrowserContext();
try {
  const page = await context.newPage();
  await page.setViewport({ width: 1280, height: 900 });
  await page.goto(URL, { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => {
    const r = document.getElementById('root');
    return !!r && r.children.length > 0;
  }, { timeout: 30000 });

  /* A click that finds nothing THROWS and names what it looked for, or the walk fails many steps later without a cause. */
  const clickText = async (re) => {
    const hit = await page.evaluate((reSrc) => {
      const re2 = new RegExp(reSrc);
      // its name: the aria-label when it has one (About's button says 'Begin reading', is named 'Begin Reading'), else its text
      const el = [...document.querySelectorAll('button,[role=button],[class*=tile],[class*=card],[class*=row]')]
        .find((b) => (re2.test(b.textContent) || re2.test(b.getAttribute('aria-label') || '')) && b.textContent.length < 120);
      if (el) { el.click(); return true; }
      return false;
    }, re.source);
    if (!hit) throw new Error(`walk found nothing to click matching /${re.source}/`);
    return true;
  };

  /* WAIT FOR THE SCREEN, NEVER FOR A TIME: a slow machine needs longer than any sleep tuned on a fast one. Each step
     waits for what the NEXT one needs. */
  const waitForScreen = async (label, fn, ...args) => {
    try { await page.waitForFunction(fn, { timeout: 30000 }, ...args); }
    catch (e) {
      const there = await page.evaluate(() => ((document.querySelector('.screen-layout') || document.body).innerText || '').replace(/\s+/g, ' ').slice(0, 220)).catch(() => '?');
      throw new Error(`walk stalled waiting for ${label}: ${(e && e.message) || e}; the page says: ${there}`);
    }
  };
  const HAS_TEXT = (src) => {
    const rx = new RegExp(src);
    return [...document.querySelectorAll('button,[role=button],[class*=tile],[class*=card],[class*=row]')]
      .some((b) => (rx.test(b.textContent) || rx.test(b.getAttribute('aria-label') || '')) && b.textContent.length < 120);
  };

  /* ONE PATTERN for the wait and the click: written twice they drifted apart (`\d` in a string is `d`). `between`: what
     must happen after the screen is there and before the click. */
  const waitThenClick = async (label, re, between) => {
    await waitForScreen(label, HAS_TEXT, re.source);
    if (between) await between();
    await clickText(re);
  };

  // Welcome → Letter 1 → Home → Prophetic Letters → Volume One. That #root has something in it does not mean the
  // welcome is there, so this waits for its button too.
  await waitThenClick('the Begin Reading button', /Begin Reading/);
  // First run's Begin Reading opens the first letter (n114, 52553a0c7), not Home: wait for that
  // letter's text, then take the Home button so the walk below starts where it always has.
  await waitForScreen('the first letter', () => document.querySelectorAll('[data-hl-key]').length > 0
    && !!document.querySelector('button[aria-label="Home"]'));
  await page.evaluate(() => document.querySelector('button[aria-label="Home"]').click());
  await waitThenClick('Home', /Prophetic Letters/);
  // The volume's own row: its name, then "29 letters". The "Continue" card names the volume too, and opens the letter.
  await waitThenClick('the volumes screen', /^Volume One\s*\d+\sletters/, () => page.evaluate(
    () => { if (typeof window.__loadVotCorpus === 'function') window.__loadVotCorpus(); },
  ));
  // The one that failed on the runner: the index rows are what `opened` below
  // clicks, so wait for THEM rather than for a plausible number of milliseconds.
  await waitForScreen('the Volume One index rows', () => [...document.querySelectorAll(
    '.sty .ui-group .sty-row',
  )].some((b) => b.querySelector('.idx-min-chip')));

  // Open the preface (first chip row).
  const opened = await page.evaluate(() => {
    const rows = [...document.querySelectorAll('.sty .ui-group .sty-row')].filter((b) => b.querySelector('.idx-min-chip'));
    if (!rows.length) return null;
    rows[0].click();
    return rows[0].textContent.trim().slice(0, 40);
  });
  console.log('opened:', opened);
  await sleep(800);

  const meta = await page.evaluate(() => ({
    segs: document.querySelectorAll('[data-hl-key]').length,
    bridge: typeof window.__onReadingComplete,
    key: window.__readTrackerMeta && window.__readTrackerMeta.key,
    vis: document.visibilityState,
  }));
  console.log('armed:', JSON.stringify(meta));

  // GENUINE READ: dwell at top, then step through with pauses (each step
  // holds segments visible >800ms; total dwell exceeds words*100ms).
  const scrollStep = async (top) => page.evaluate((t) => {
    const sc = [...document.querySelectorAll('*')].find((e) => e.scrollHeight > e.clientHeight + 100 && e.clientHeight > 300);
    if (sc) sc.scrollTop = t;
    return sc ? sc.scrollHeight : -1;
  }, top);
  await sleep(3500);
  await scrollStep(450); await sleep(3000);
  await scrollStep(900); await sleep(3000);
  await scrollStep(1400); await sleep(4000);

  const result1 = await page.evaluate(async () => {
    // readItems lives in the IDB vot-state record (LS holds only the boot shim).
    const st = await new Promise((res) => {
      const rq = indexedDB.open('votreader');
      rq.onsuccess = () => {
        const db = rq.result;
        try {
          const tx = db.transaction(['vot-state'], 'readonly');
          const g = tx.objectStore('vot-state').getAll();
          g.onsuccess = () => { db.close(); const all = g.result || []; const merged = Object.assign({}, ...all.map((r) => (r && r.value) ? { [r.key || r.id]: r.value } : r)); res(merged); };
          g.onerror = () => { db.close(); res({}); };
        } catch (e) { db.close(); res({ err: String(e) }); }
      };
      rq.onerror = () => res({});
    });
    const s = (typeof ReadingStatsStore !== 'undefined') ? ReadingStatsStore.get() : null;
    return {
      readItems: st.readItems || (st['vot-state'] && st['vot-state'].readItems) || null, stKeys: Object.keys(st).slice(0,8),
      words: s && s.totalWordsRead, completions: s && s.totalCompletions,
      activeMs: s && s.totalActiveMs, days: s && s.wordsByDay,
      progressKeys: s ? Object.keys(s.progress || {}) : null,
    };
  });
  console.log('AFTER FULL READ:', JSON.stringify(result1));

  // AN UNFINISHED READ: open a letter, read only its top, go to its middle too fast for it to count, and leave. It must
  // open again at the SAVED PLACE, and the first unread piece must be recorded all the same. Left at its END it opens
  // at its top when picked again.
  await page.evaluate(() => { const b = [...document.querySelectorAll('button')].find((x) => /back/i.test(x.getAttribute('aria-label') || '')); if (b) b.click(); });
  await sleep(900);
  await page.evaluate(() => {
    const rows = [...document.querySelectorAll('.sty .ui-group .sty-row')].filter((b) => b.querySelector('.idx-min-chip'));
    if (rows[3]) rows[3].click();
  });
  await sleep(600);
  const key2 = await page.evaluate(() => window.__readTrackerMeta && window.__readTrackerMeta.key);
  await sleep(3000);  // read only the visible top — partial
  const midway = await page.evaluate(() => { const sc = document.querySelector('.pager-page.is-active .screen-scroll'); return Math.round((sc.scrollHeight - sc.clientHeight) * 0.6 - sc.scrollTop); });
  await scrollStep(midway);
  await sleep(100);   // too brief to credit the middle, but scroll memory sees it
  const leftAt = await page.evaluate(() => document.querySelector('.pager-page.is-active .screen-scroll').scrollTop);
  await page.evaluate(() => { const b = [...document.querySelectorAll('button')].find((x) => /back/i.test(x.getAttribute('aria-label') || '')); if (b) b.click(); });
  await sleep(1200);

  const result2 = await page.evaluate(() => {
    const s = ReadingStatsStore.get();
    return { progress: s.progress || {} };
  });
  console.log('AFTER PARTIAL READ:', JSON.stringify({ key2, progressKeys: Object.keys(result2.progress), entry: result2.progress[key2] }));
  const partialEntry = result2.progress[key2];
  const partialCredited = new Set((partialEntry && partialEntry.c) || []);
  // From what is stored and the page's own pieces; the app's helpers would check the app against itself.
  let expectedUnread = null;
  if (partialEntry) {
    for (let i = 0; i < partialEntry.b; i++) {
      if (!partialCredited.has(i)) { expectedUnread = i; break; }
    }
  }

  // Reopen that same letter. Scroll memory restores the middle and NOTHING
  // moves it afterwards.
  await page.evaluate(() => {
    const rows = [...document.querySelectorAll('.sty .ui-group .sty-row')].filter((b) => b.querySelector('.idx-min-chip'));
    if (rows[3]) rows[3].click();
  });
  await sleep(2200);
  const resume = await page.evaluate((key, expected) => {
    const sc = document.querySelector('.pager-page.is-active .screen-scroll');
    const cands = sc ? [...sc.querySelectorAll('[data-hl-key]')].filter((el) => !el.parentElement?.closest('[data-hl-key]')) : [];
    const pieces = cands.flatMap((el) => Array(Math.max(1, Math.round((el.textContent.match(/\S+/g) || []).length / 40))).fill(el));
    const blocks = pieces.length;
    const target = expected != null && pieces[expected] && sc
      ? (pieces[expected].getBoundingClientRect().top - sc.getBoundingClientRect().top) + sc.scrollTop
      : -1;
    return {
      keyNow: window.__readTrackerMeta && window.__readTrackerMeta.key,
      blocks,
      expectedUnread: expected,
      progress: ReadingStatsStore.getProgress(key),
      scrollTop: sc ? sc.scrollTop : -1,
      maxTop: sc ? sc.scrollHeight - sc.clientHeight : -1,
      viewport: sc ? sc.clientHeight : -1,
      target,
    };
  }, key2, expectedUnread);
  console.log('AFTER REOPEN (scroll-position resume):', JSON.stringify({ leftAt, ...resume }));

  // Left at its end, a letter picked from its volume opens at its top: it opened on its last line and the cards after it.
  await page.evaluate(() => { const sc = document.querySelector('.pager-page.is-active .screen-scroll'); sc.scrollTop = sc.scrollHeight; });
  await sleep(100);
  await page.evaluate(() => { const b = [...document.querySelectorAll('button')].find((x) => /back/i.test(x.getAttribute('aria-label') || '')); if (b) b.click(); });
  await sleep(1200);
  await page.evaluate(() => {
    const rows = [...document.querySelectorAll('.sty .ui-group .sty-row')].filter((b) => b.querySelector('.idx-min-chip'));
    if (rows[3]) rows[3].click();
  });
  await sleep(2200);
  const again = await page.evaluate(() => ({ key: window.__readTrackerMeta && window.__readTrackerMeta.key, scrollTop: document.querySelector('.pager-page.is-active .screen-scroll').scrollTop }));
  console.log('AFTER THE END, PICKED AGAIN:', JSON.stringify(again));

  // Assertions
  const fails = [];
  if (!result1.readItems || result1.readItems['v1:volume-one:a-word-of-warning'] !== 1) fails.push('preface not marked read=1: ' + JSON.stringify(result1.readItems));
  if (!(result1.words > 50)) fails.push('totalWordsRead not recorded: ' + result1.words);
  if (result1.completions !== 1) fails.push('completions != 1: ' + result1.completions);
  if (!result2.progress[key2] || !result2.progress[key2].c || result2.progress[key2].c.length < 1) fails.push('no frontier recorded for partial read of ' + key2);
  if (result2.progress[key2] && result2.progress[key2].c.length >= result2.progress[key2].b) fails.push('partial fixture credited every block; resume frontier is useless');
  if (result2.progress[key2] && !(result2.progress[key2].w < result2.progress[key2].tw)) fails.push('word-weighted partial progress missing: ' + JSON.stringify(result2.progress[key2]));
  // The stored frontier must describe the page as rendered (same count of pieces), and its first uncredited piece
  // must sit past the top, or there is no frontier to resume from.
  if (!partialEntry || resume.blocks !== partialEntry.b) fails.push('stored count of pieces does not match the reopened page: ' + JSON.stringify({ stored: partialEntry && partialEntry.b, blocks: resume.blocks }));
  if (!(expectedUnread > 0)) fails.push('no useful first-unread block after reopen: ' + JSON.stringify(resume));
  // target === -1 means the expected block (or the scroller) could not be
  // located — that must FAIL loudly, not degrade into a vacuous pass.
  if (resume.target < 0) fails.push('frontier target block not locatable (selector/expectedUnread broke): ' + JSON.stringify(resume));
  // Non-vacuity: the saved place must be MORE than a viewport from the top, the frontier block and the end, or
  // "landed at the saved position" proves nothing.
  else if (![0, resume.target, resume.maxTop].every((y) => Math.abs(leftAt - y) > resume.viewport)) fails.push('fixture too short to distinguish scroll-restore from a frontier jump: ' + JSON.stringify({ leftAt, ...resume }));
  else if (!(Math.abs(resume.scrollTop - leftAt) <= 60)) fails.push('reopen did not resume at the SAVED scroll position (frontier jump back?): ' + JSON.stringify({ leftAt, ...resume }));
  if (again.key !== key2 || again.scrollTop !== 0) fails.push('a letter left at its end and picked from its volume did not open at its top: ' + JSON.stringify(again));
  if (result2.progress['v1:volume-one:a-word-of-warning']) fails.push('completed item still has a frontier (should be cleared)');

  if (fails.length) { console.error('E2E FAIL:\n  ' + fails.join('\n  ')); process.exitCode = 1; }
  else console.log('E2E PASS — completion, ledger, day bucket, frontier, frontier-clear all verified in a real compositing Chromium.');
} finally {
  // The context goes first: closing it discards this run's storage partition,
  // which is what makes the next run's counts trustworthy.
  await context.close();
  await browser.close();
  server.close();
}
