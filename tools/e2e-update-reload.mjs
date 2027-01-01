/* A new version takes over while the reader is in the middle of something, and he is where he was with all he had.
 *
 *   npm run build && node tools/e2e-update-reload.mjs
 *
 * Four phones side by side, each with the real service worker; on each a release goes out and takes over by itself:
 *   reading     down a letter, at a larger text size: the same letter, the same line, the same size
 *   listening   the recording stands at the second it had, and one tap on the message goes on with it (a phone lets nothing sound
 *               by itself after a reload). Then the window is closed, and then the app is killed, while it plays: the bar is back
 *               within a second of the place, silent
 *   writing     a note is open: the page is not reloaded under it; when it has to be (a part of the old version is asked for), right
 *               after the last key, every word is in the note again
 *   recording   a voice memo is being recorded into an entry: the same, and the take is offered back, whole, and goes into its entry */
import { PATIENCE, cameUp, claim, controlled, done, highlight, letter, openBrowser, phone, press, release, serveApp, until, up, writeNote } from './save-kit.mjs';

const { reader } = await openBrowser({ args: ['--autoplay-policy=user-gesture-required', '--mute-audio', '--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream'] });
/** @typedef {import('puppeteer').Page} Page */
/** The release has the worker, he goes on with what he does, and his page has not begun to reload. @param {Page} page @param {() => Promise<any>} goesOn */
async function heldThrough(page, goesOn) {
  const same = () => page.evaluate(() => !!(/** @type {any} */ (window).__same)).catch(() => false);
  await until(page, 'the release takes over', () => /** @type {any} */ (window).__votSwTookOver || !(/** @type {any} */ (window).__same));
  return await same() && (await goesOn(), same());
}
/* A page that is held reloads at the first part of the app it asks for. They are all there within seconds, so one is kept back. */
const keepsMatthewBack = () => {
  const w = /** @type {any} */ (window); /** @type {any} */ let real = null;
  Object.defineProperty(w, '__loadMatthewCorpus', { configurable: true, set: (f) => { real = f; }, get: () => (w.__ask && real ? real : () => new Promise(() => {})) });
};
const asksForMatthew = (/** @type {Page} */ page) => page.evaluate(() => { const w = /** @type {any} */ (window); w.__ask = true; w.__loadMatthewCorpus().catch(() => {}); }).catch(() => {});

const SCROLLER = '.pager-page.is-active .screen-scroll, .screen-layout > .screen-scroll';
async function reading() {
  const app = await serveApp(), page = await phone(reader, app, { worker: true });
  await until(page, 'Settings', () => /** @type {any} */ (window).__openPage('settings'));
  await press(page, /^Appearance/);
  await until(page, 'the text size', () => {
    const e = /** @type {HTMLInputElement | null} */ (document.querySelector('input[type=range][aria-label="Text size"]'));
    if (!e) return false;
    /** @type {any} */ (Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')).set.call(e, '1.3');
    for (const t of ['input', 'change']) e.dispatchEvent(new Event(t, { bubbles: true }));
    return true;
  });
  const size = () => page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue('--font-scale').trim());
  await until(page, 'the size is set', () => getComputedStyle(document.documentElement).getPropertyValue('--font-scale').trim() === '1.3');
  await page.evaluate(() => { const w = /** @type {any} */ (window); w.__flushPersistState(); return w.StateStore.whenSaved(); });
  await page.goto(app.origin + letter('christmas:1')); await up(page); await controlled(page);
  const at = () => page.evaluate((s) => { const e = document.querySelector(s); return { title: e?.querySelector('.hero-title')?.textContent, y: Math.round(e?.scrollTop || 0) }; }, SCROLLER);
  // The address names a paragraph: the letter goes there once it is drawn, and he reads on from it.
  await until(page, 'the letter is at its paragraph', (/** @type {string} */ s) => { const e = document.querySelector(s); return !!e?.querySelector('.hero-title') && e.scrollTop > 0 && !document.body.classList.contains('scroll-restoring'); }, SCROLLER);
  await page.evaluate(async (s) => { /** @type {Element} */ (document.querySelector(s)).scrollTop = 1500; for (let i = 0; i < 2; i++) await new Promise((r) => requestAnimationFrame(r)); }, SCROLLER);
  const was = await at();
  await release(page, app); await cameUp(page, 1);
  // It is put there once the letter is drawn, and stays there when the page has come to rest.
  await until(page, 'the letter is where he was in it', (/** @type {any} */ was, /** @type {string} */ s) => {
    const e = document.querySelector(s);
    return !!e && e.querySelector('.hero-title')?.textContent === was.title && Math.abs(e.scrollTop - was.y) <= 2 && !document.body.classList.contains('scroll-restoring');
  }, was, SCROLLER).catch(() => {});
  await page.evaluate(async () => { await document.fonts.ready; for (let i = 0; i < 30; i++) await new Promise((r) => requestAnimationFrame(r)); });
  const now = await at();
  claim('reading: the same letter, at the same line', was.y > 1000 && now.title === was.title && Math.abs(now.y - was.y) <= 2, { was, now });
  claim('reading: and the text is as large as he set it', await size() === '1.3', await size());
}

/* Five minutes of silence for every recording, in the pieces a player asks for. (With less than 20 s of it ahead a recording counts as
   on its way, and the download of a release waits for it.) */
const SILENCE = Buffer.alloc(44 + 300 * 4000, 128);
SILENCE.write('RIFF', 0); SILENCE.writeUInt32LE(36 + 300 * 4000, 4); SILENCE.write('WAVEfmt ', 8); SILENCE.writeUInt32LE(16, 16); SILENCE.writeUInt16LE(1, 20); SILENCE.writeUInt16LE(1, 22);
SILENCE.writeUInt32LE(4000, 24); SILENCE.writeUInt32LE(4000, 28); SILENCE.writeUInt16LE(1, 32); SILENCE.writeUInt16LE(8, 34); SILENCE.write('data', 36); SILENCE.writeUInt32LE(300 * 4000, 40);
async function listening() {
  const app = await serveApp();
  const first = async (/** @type {Page} */ page) => {
    const cdp = await page.createCDPSession();
    // All of the world outside answers, for a request that fails means "no network", and then the app offers no recording.
    cdp.on('Fetch.requestPaused', ({ requestId, request }) => {
      if (!/\.mp3(\?|$)/.test(request.url)) return void cdp.send('Fetch.fulfillRequest', { requestId, responseCode: 404, responseHeaders: [{ name: 'Access-Control-Allow-Origin', value: '*' }] }).catch(() => {});
      const m = /bytes=(\d+)-(\d*)/.exec(request.headers.Range || request.headers.range || ''), from = m ? +m[1] : 0, to = m && m[2] ? Math.min(+m[2], SILENCE.length - 1) : SILENCE.length - 1;
      void cdp.send('Fetch.fulfillRequest', { requestId, responseCode: m ? 206 : 200, body: SILENCE.subarray(from, to + 1).toString('base64'),
        responseHeaders: Object.entries({ 'Content-Type': 'audio/wav', 'Access-Control-Allow-Origin': '*', 'Accept-Ranges': 'bytes', ...(m && { 'Content-Range': `bytes ${from}-${to}/${SILENCE.length}` }) }).map(([name, value]) => ({ name, value })) }).catch(() => {});
    });
    await cdp.send('Fetch.enable', { patterns: [{ urlPattern: 'https://*' }] });
  };
  const hears = () => {
    const w = /** @type {any} */ (window), note = () => { if (!w.__noted) localStorage.setItem('walk-clock', String(w.AudioPlayer.getPreciseTime())); w.__noted = true; };
    for (const e of ['vot:before-update-reload', 'pagehide']) window.addEventListener(e, note, { capture: true });
    // Said on the console: to look into a page counts as a hand on it, and with a hand on it the recording may sound.
    new MutationObserver((_, o) => { if (/Tap to continue listening/.test(document.querySelector('#vot-toast-updated.show')?.textContent || '')) { o.disconnect(); console.debug('walk: offered'); } })
      .observe(document, { subtree: true, childList: true, attributes: true, attributeFilter: ['class'] });
  };
  const plays = (/** @type {Page} */ page, /** @type {number} */ from) => until(page, 'the recording plays', (/** @type {number} */ from) => { const P = /** @type {any} */ (window).AudioPlayer; return P.getState().status === 'playing' && P.getPreciseTime() > from && P.getPreciseTime(); }, from);
  const bar = (/** @type {Page} */ page) => until(page, 'the bar is back', () => { const s = /** @type {any} */ (window).AudioPlayer?.getState(); return s && s.queue[s.qi] && { key: s.queue[s.qi].key, status: s.status, time: s.time, clock: Number(localStorage.getItem('walk-clock')) }; });
  const page = await phone(reader, app, { at: letter('christmas:1'), worker: true, before: hears, first });
  await controlled(page);
  await until(page, 'Listen', () => { const b = /** @type {HTMLElement | null} */ (document.querySelector('.hero-play-pill')); b?.click(); return !!b; });
  await plays(page, 0.2);
  await page.evaluate(() => /** @type {any} */ (window).AudioPlayer.seek(40));
  await plays(page, 40.5);
  const { key } = await bar(page);
  const offered = new Promise((ok, no) => { page.on('console', (m) => { if (m.text() === 'walk: offered') ok(true); }); setTimeout(() => no(new Error('no message offered to go on with the recording')), PATIENCE); });
  await release(page, app); await offered;
  await cameUp(page, 1);
  const back = await bar(page);
  claim('listening: after the update the recording stands at the second it had', back.key === key && back.status !== 'playing' && back.clock > 40 && Math.abs(back.time - back.clock) < 0.1, back);
  await page.evaluate(() => /** @type {HTMLElement} */ (document.querySelector('#vot-toast-updated')).click());
  claim('listening: and a tap on the message goes on from there', await plays(page, back.clock + 0.3) < back.clock + 10);

  await page.close();
  const two = await phone(reader, app, { worker: true, before: hears, first }), closed = await bar(two);
  claim('listening: the window closed while it plays: the bar is back at its place, silent', closed.key === key && closed.status !== 'playing' && Math.abs(closed.time - closed.clock) < 1, closed);

  await until(two, 'Play on the bar', () => { const b = /** @type {HTMLElement | null} */ (document.querySelector('.audio-bar-play')); b?.click(); return !!b; });
  const t = await plays(two, closed.time + 3);
  // Killed: no event in the page, and what localStorage had not yet written to the disk is lost.
  void (await two.createCDPSession()).send('Page.crash').catch(() => {});
  await new Promise((r) => two.once('error', r));
  const three = await phone(reader, app, { worker: true, first, before: () => localStorage.removeItem('vot-audio-pos') }), killed = await bar(three);
  claim('listening: the app killed while it plays: the same', killed.key === key && killed.status !== 'playing' && Math.abs(killed.time - t) < 1.5, { killed, t });
}

async function writing() {
  const A = 'walk-note typed before the update, ', B = 'and these words right before the ask.';
  const app = await serveApp(), page = await phone(reader, app, { at: letter('christmas:1'), worker: true, before: keepsMatthewBack });
  await controlled(page);
  const mark = await highlight(page);
  await writeNote(page, mark.id, A);
  await release(page, app);
  claim('writing: the update does not reload a page with a note open', await heldThrough(page, () => page.type('.note-sheet textarea', B)));
  await asksForMatthew(page);
  await cameUp(page, 1);
  // Back to it as a reader goes: a tap on the marked words.
  const words = await until(page, 'a tap on the words opens the note', (/** @type {string} */ id) => {
    const t = /** @type {HTMLTextAreaElement | null} */ (document.querySelector('.note-sheet textarea')), w = /** @type {any} */ (window);
    if (t) return t.value || ' ';
    const m = [...document.querySelectorAll(`[data-group-id="${id}"]`)].find((x) => !x.closest('[inert]'));
    if (!m || performance.now() - (w.__tapped || -1e9) < 2000) return false;
    w.__tapped = performance.now(); m.scrollIntoView({ block: 'center' });
    const r = m.getBoundingClientRect(), o = { bubbles: true, cancelable: true, clientX: r.left + 3, clientY: r.top + r.height / 2, pointerId: 1, isPrimary: true };
    m.dispatchEvent(new PointerEvent('pointerdown', o)); m.dispatchEvent(new PointerEvent('pointerup', o)); /** @type {HTMLElement} */ (m).click();
    return false;
  }, mark.id);
  claim('writing: reloaded right after the last key, the note has every word', words === A + B, words);
}

async function recording() {
  const LINE = 'walk-entry, a line before the voice memo';
  const app = await serveApp(), page = await phone(reader, app, { worker: true, before: keepsMatthewBack });
  await controlled(page);
  await until(page, 'the Journal', () => /** @type {any} */ (window).__openPage('journal'));
  await press(page, /New entry|Write your first entry/);
  await until(page, 'the empty entry', () => !!document.querySelector('textarea.jrn-block-textarea'));
  await page.type('textarea.jrn-block-textarea', LINE);
  await press(page, /^Voice$/, '.jrn-ebar button');
  const clock = (/** @type {number} */ least) => until(page, `${least} s are recorded`, (/** @type {number} */ least) => { const m = /(\d+):(\d+)/.exec(document.querySelector('.jrn-rec-time')?.textContent || ''), s = m ? +m[1] * 60 + +m[2] : 0; return s >= least && s; }, least);
  await clock(1);
  await release(page, app);
  let secs = 0;
  claim('recording: the update does not reload a page that records', await heldThrough(page, async () => { secs = await clock(2); }));
  await asksForMatthew(page);
  await cameUp(page, 1);
  const take = await until(page, 'the take is kept', async () => {
    const w = /** @type {any} */ (window), [row] = await w.JournalMediaStore.unclaimed(w.JournalStore.collectAllMediaIds());
    if (!row) return false;
    const { blob } = await w.JournalMediaStore.get(row.id);
    return { id: row.id, entry: row.draftFor, secs: (await new OfflineAudioContext(1, 1, 48000).decodeAudioData(await blob.arrayBuffer())).duration };
  });
  claim('recording: what was recorded is kept, and plays whole', take.secs >= secs - 1, { take, secs });
  await until(page, 'the entry offers it back', () => /is still here/.test(document.querySelector('.jrn-kept-memo .jrn-unclaimed-when')?.textContent || ''));
  await press(page, /^Add it$/, '.jrn-kept-memo button');
  const entry = await until(page, 'the take is in its entry', (/** @type {any} */ take) => {
    const e = /** @type {any} */ (window).JournalStore.get(take.entry);
    return !!e && e.blocks.some((/** @type {any} */ b) => b.type === 'audio' && b.mediaId === take.id) && e.blocks.map((/** @type {any} */ b) => b.text || '').join('');
  }, take);
  claim('recording: the entry offers it back and takes it in, and its line is whole', entry === LINE, entry);
}

await Promise.all([reading(), listening(), writing(), recording()]);
done();
