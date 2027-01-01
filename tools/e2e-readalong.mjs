/**
 * Does the read-along color the right words, in a real browser, over a real recording?
 *
 * node tools/e2e-readalong.mjs # one letter per volume
 * node tools/e2e-readalong.mjs --keys five:mindful,one:christmas
 * node tools/e2e-readalong.mjs --all # every recording in the local cache
 * node tools/e2e-readalong.mjs --bible john:1 # a Bible chapter
 * node tools/e2e-readalong.mjs --keys study:purity-ch1 # a study's chapter
 * node tools/e2e-readalong.mjs --pixel-proof # and is the color really on the screen
 * node tools/e2e-readalong.mjs --synth --keys ... # without recordings (CI): silence of the right length
 * node tools/e2e-readalong.mjs --hold-hydration 2500 ... # the app mounts late (holdHydration)
 *
 * The check that counts is blockEl.textContent === segmentsDomText(block.segments): the text the timings count in
 * against the page's. That the painted text equals slice(cs,ce) is true by construction.
 *
 * The recording's address stays as it is, for the CSP and isVotAudioUrl() judge that; only the bytes come from here,
 * with Range, or seeking stalls. Each row is sought to and read while paused, a letter in seconds; `--live` also plays
 * a stretch.
 */
import { readFileSync, existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { resolve, dirname, extname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { runInNewContext } from 'node:vm';
import puppeteer from 'puppeteer';
import { failureReport } from './e2e-walk-lib.mjs';
import { ASSETS, startServer } from './e2e-read-serve.mjs';
import { sound } from './walk-world.mjs';

const HERE = dirname(fileURLToPath(import.meta.url));
const DATA = resolve(ASSETS, 'src', 'data');
const OUT = resolve(HERE, '_align-work', 'e2e');

const argv = process.argv.slice(2);
const flag = (name) => argv.includes('--' + name);
const opt = (name, dflt) => {
  const i = argv.indexOf('--' + name);
  return i >= 0 && argv[i + 1] ? argv[i + 1] : dflt;
};

// `--audio-dir`: a folder of recordings named <assetId>.mp3 that have no index.
const AUDIO_DIRS = [
  resolve(HERE, '_align-work', 'audio'),
  resolve(HERE, '_align-proof'),
  ...opt('audio-dir', '').split(',').map((d) => d.trim()).filter(Boolean),
];
const LEAD_S = 0.15;               // mirrors ReadAlongHighlight's one constant

/* ───────────────────────────────────────────────────────── local audio ── */
/**
 * The local copy of a recording, in any form the alignment left it: a WAV has the same times, and <audio> goes by the
 * content type and not by the name.
 */
/**
 * The Bible's recordings, in folders of their own: which file is which, from batch-align-bible.py --write-audio-index.
 */
const BIBLE_INDEX = (() => {
  const out = {};
  const dir = resolve(HERE, '_align-work', 'bible');
  if (!existsSync(dir)) return out;
  for (const ed of ['brm-kjv', 'wop-nkjv', 'web-ebible']) {
    const p = join(dir, ed, 'audio-index.json');
    if (existsSync(p)) Object.assign(out, JSON.parse(readFileSync(p, 'utf8')));
  }
  return out;
})();

const MIME_BY_EXT = { '.mp3': 'audio/mpeg', '.wav': 'audio/wav', '.opus': 'audio/ogg' };

/* `--synth`: nothing here depends on how a recording SOUNDS, so a silent WAV long enough for every row does (8 bits, 4
   kHz), served as a recording is. */
const SYNTH = flag('synth');
/** Longer than the latest timed position anywhere (a letter at 2,043 s, a Bible chapter at 1,223 s). */
const SYNTH_SECONDS = Number(opt('synth-seconds', '2100'));
function localAudio(assetId) {
  if (SYNTH) return { path: null, mime: 'audio/wav', synth: true };
  for (const dir of AUDIO_DIRS) {
    for (const [ext, mime] of Object.entries(MIME_BY_EXT)) {
      const p = join(dir, assetId + ext);
      if (existsSync(p)) return { path: p, mime };
    }
  }
  const bible = BIBLE_INDEX[assetId];
  if (bible && existsSync(bible)) return { path: bible, mime: MIME_BY_EXT[extname(bible).toLowerCase()] || 'audio/mpeg' };
  return null;
}

/**
 * @param {Map<string, number>} syncHits edition id -> requests for its
 *   src/data/bible-sync-<id>.js, counted HERE rather than by a spy in the page.
 *   loadBibleSync's untimed guard is a claim about a fetch that must not
 *   happen, and the server is the one observer outside the code under test:
 *   a spy on the module can be satisfied by the module, an unmade request
 *   cannot. A 404 still counts — the point is that the ask happened.
 */
const countSyncs = (syncHits) => (/** @type {string} */ path) => {
  const sync = /\/bible-sync-([a-z0-9-]+)\.js$/.exec(path);
  if (sync) syncHits.set(sync[1], (syncHits.get(sync[1]) || 0) + 1);
};

/**
 * `--hold-hydration <ms>`: IndexedDB answers that much later, as on a slow disk, so that App mounts after the texts are
 * loaded.
 */
function holdHydration(page, ms) {
  return page.evaluateOnNewDocument((hold) => {
    const open = IDBFactory.prototype.open;
    IDBFactory.prototype.open = function (...a) {
      const req = open.apply(this, a);
      let handler = null;
      req.addEventListener('success', (e) => { if (handler) setTimeout(() => handler.call(req, e), hold); });
      Object.defineProperty(req, 'onsuccess', { get: () => handler, set: (fn) => { handler = fn; } });
      return req;
    };
  }, ms);
}

/** Serve the release bytes from disk without changing the URL the page asked for. */
function interceptAudio(page, misses) {
  return page.setRequestInterception(true).then(() => {
    page.on('request', (req) => {
      const m = /\/releases\/download\/[a-z0-9-]+\/([A-Za-z0-9_-]+)\.mp3$/.exec(req.url());
      if (!m) { req.continue().catch(() => {}); return; }
      const file = localAudio(m[1]);
      if (!file) {
        misses.add(m[1]);
        // A recording that is not in the cache FAILS, and is not fetched from the internet; --allow-network lets it.
        if (flag('allow-network')) req.continue().catch(() => {});
        else req.respond({ status: 404, body: 'not cached' }).catch(() => {});
        return;
      }
      const body = file.synth ? sound(SYNTH_SECONDS) : readFileSync(file.path);
      const range = req.headers().range;
      // Chrome sends `Range: bytes=0-` for media. A plain 200 leaves the
      // element unable to seek, and every seek then silently collapses.
      if (range) {
        const rm = /bytes=(\d+)-(\d*)/.exec(range);
        const start = rm ? Number(rm[1]) : 0;
        const end = rm && rm[2] ? Number(rm[2]) : body.length - 1;
        req.respond({
          status: 206,
          headers: {
            'Content-Type': file.mime,
            'Accept-Ranges': 'bytes',
            'Content-Range': `bytes ${start}-${end}/${body.length}`,
          },
          body: body.subarray(start, end + 1),
        }).catch(() => {});
        return;
      }
      req.respond({
        status: 200,
        headers: { 'Content-Type': file.mime, 'Accept-Ranges': 'bytes' },
        body,
      }).catch(() => {});
    });
  });
}

/* ─────────────────────────────────────────────────────── work selection ── */
function readData() {
  const ctx = {};
  for (const f of ['audio-sync.js', 'audio-manifest.js']) {
    runInNewContext(readFileSync(resolve(DATA, f), 'utf8'), ctx, { filename: f });
  }
  return ctx;
}

function pickKeys(ctx) {
  const sync = ctx.AUDIO_SYNC || {};
  const manifest = ctx.AUDIO_MANIFEST || {};
  const cached = (key) => (manifest[key] || []).length
    && (manifest[key] || []).every((p) => localAudio(p[0]));
  const explicit = opt('keys', '');
  if (explicit) return explicit.split(',').map((k) => k.trim()).filter(Boolean);
  const all = Object.keys(sync).filter(cached);
  if (flag('all')) return all;
  // One representative per volume, so a default run crosses every alignment
  // generation rather than sampling one volume deeply.
  const seen = new Set();
  return all.filter((k) => {
    const v = k.split(':')[0];
    if (seen.has(v)) return false;
    seen.add(v);
    return true;
  });
}

/* ───────────────────────────────────────────────────────── page driving ── */
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/** Read what is painted right now, with the block it lives in. */
const READ_PAINT = `(() => {
  const H = CSS.highlights && CSS.highlights.get('vot-reading');
  if (!H) return { size: 0 };
  const ranges = [...H];
  const r = ranges[0];
  if (!r) return { size: H.size || ranges.length };
  const host = r.startContainer.nodeType === 3 ? r.startContainer.parentElement : r.startContainer;
  const block = host && host.closest ? host.closest('[data-hl-key]') : null;
  return {
    size: H.size != null ? H.size : ranges.length,
    key: block ? block.getAttribute('data-hl-key') : null,
    text: r.toString(),
    names: [...CSS.highlights.keys()],
  };
})()`;

/**
 * Starts the letter, then goes to the words being read by the app's own bridge (`__openAudioText`), as a listener does.
 */
/**
 * volKey -> the globals with its letters. By volume, for ids repeat between collections ("introduction" is in wtlb1 and
 * blessed).
 */
const CORPUS_GLOBALS = {
  one: ['LETTERS_V1_PREFACE', 'LETTERS_V1'],
  two: ['LETTERS'],
  three: ['LETTERS_V3_PREFACE', 'LETTERS_V3'],
  four: ['LETTERS_V4_PREFACE', 'LETTERS_V4'],
  five: ['LETTERS_V5_PREFACE', 'LETTERS_V5'],
  six: ['LETTERS_V6_PREFACE', 'LETTERS_V6'],
  seven: ['LETTERS_V7_PREFACE', 'LETTERS_V7'],
  timothy: ['LETTERS_TIMOTHY_PREFACE', 'LETTERS_TIMOTHY'],
  flock: ['LETTERS_FLOCK_PREFACE', 'LETTERS_FLOCK'],
  rebuke: ['LETTERS_REBUKE_PREFACE', 'LETTERS_REBUKE'],
  wtlb1: ['WTLB_ONE'],
  wtlb2: ['WTLB_TWO'],
  blessed: ['THE_BLESSED'],
  holydays: ['HOLY_DAYS'],
};

/**
 * App sets `__openAudioText` as it renders, which can be after a corpus has loaded; that #root has children says
 * nothing, for the splash is in it. Wait before anything plays.
 */
async function waitForAudioTextBridge(page) {
  const ms = 30000;
  try {
    await page.waitForFunction("typeof window.__openAudioText === 'function'", { timeout: ms });
    return { ok: true, reason: '' };
  } catch (_e) {
    return { ok: false, reason: '__openAudioText missing after ' + ms / 1000 + ' s (App never mounted)' };
  }
}

/** WTLB One/Two, The Blessed, and the paragraph-shaped Holy Days entries. */
const FORMAT_B_VOLS = new Set(['wtlb1', 'wtlb2', 'blessed']);

/**
 * Open a Format B entry with its audio playing. Same audio-to-text bridge as
 * the letters; only the corpus it looks in and the shape of its text differ.
 */
async function openEntry(page, volKey, entryId) {
  await page.evaluate(() => { window.__loadVotCorpus(); });
  await page.waitForFunction('window.__votCorpus && window.__votCorpus.loaded', { timeout: 30000 });
  const found = await page.evaluate((id, names) => {
    for (const name of names) {
      const v = window[name];
      if (!v) continue;
      for (const e of (Array.isArray(v) ? v : [v])) {
        if (e && e.id === id && e.paragraphs) { window.__votE2EEntry = e; return true; }
      }
    }
    return false;
  }, entryId, CORPUS_GLOBALS[volKey] || []);
  if (!found) return { ok: false, reason: 'entry not in corpus (or has no paragraphs)' };
  const bridge = await waitForAudioTextBridge(page);
  if (!bridge.ok) return bridge;
  const queued = await page.evaluate((vk) => {
    AudioPlayer.playLetter({ volKey: vk, letter: window.__votE2EEntry, collectionLabel: 'e2e' });
    const st = AudioPlayer.getState();
    return !!st.queue[st.qi];
  }, volKey);
  if (!queued) return { ok: false, reason: 'no track queued' };
  const opened = await page.evaluate(() => {
    if (typeof window.__openAudioText !== 'function') return false;
    const st = AudioPlayer.getState();
    window.__openAudioText(st.queue[st.qi]);
    return true;
  });
  if (!opened) return { ok: false, reason: '__openAudioText missing' };
  return { ok: true, reason: '' };
}

async function openLetter(page, volKey, letterId) {
  // Several small evaluates: a promise does not outlive the page's context being rebuilt.
  await page.evaluate(() => { window.__loadVotCorpus(); });
  await page.waitForFunction('window.__votCorpus && window.__votCorpus.loaded', { timeout: 30000 });
  const found = await page.evaluate((id, names) => {
    for (const name of names) {
      const v = window[name];
      if (!v) continue;
      for (const l of (Array.isArray(v) ? v : [v])) if (l && l.id === id) { window.__votE2ELetter = l; return true; }
    }
    return false;
  }, letterId, CORPUS_GLOBALS[volKey] || []);
  if (!found) return { ok: false, reason: 'letter not in corpus' };
  const bridge = await waitForAudioTextBridge(page);
  if (!bridge.ok) return bridge;
  // Start it, then go to the words by the app's own bridge.
  const queued = await page.evaluate((vk) => {
    AudioPlayer.playLetter({ volKey: vk, letter: window.__votE2ELetter, collectionLabel: 'e2e' });
    const st = AudioPlayer.getState();
    return !!st.queue[st.qi];
  }, volKey);
  if (!queued) return { ok: false, reason: 'no track queued' };
  const opened = await page.evaluate(() => {
    if (typeof window.__openAudioText !== 'function') return false;
    const st = AudioPlayer.getState();
    window.__openAudioText(st.queue[st.qi]);
    return true;
  });
  if (!opened) return { ok: false, reason: '__openAudioText missing' };
  return { ok: true, reason: '' };
}

/**
 * A study's chapter is drawn by LetterView, and so checked as a letter: keys `letter:<chapterId>:<bi>`. It needs the
 * letters' corpus (for AUDIO_MANIFEST) and bible-studies.js, which the app loads on the Studies screen.
 */
async function openStudyChapter(page, chapterId) {
  await page.evaluate(() => { window.__loadVotCorpus(); });
  await page.waitForFunction('window.__votCorpus && window.__votCorpus.loaded', { timeout: 30000 });
  await page.evaluate(() => new Promise((done) => {
    if (typeof window.BIBLE_STUDIES !== 'undefined') { done(true); return; }
    const s = document.createElement('script');
    s.src = 'src/data/bible-studies.js';
    s.onload = () => done(true);
    s.onerror = () => done(false);
    document.head.appendChild(s);
  }));
  const found = await page.evaluate((id) => {
    for (const st of (window.BIBLE_STUDIES || [])) {
      for (const c of (st.chapters || [])) {
        if (c && c.id === id && Array.isArray(c.blocks)) { window.__votE2ELetter = c; return true; }
      }
    }
    return false;
  }, chapterId);
  if (!found) return { ok: false, reason: 'chapter not in BIBLE_STUDIES (or renders no blocks)' };
  const bridge = await waitForAudioTextBridge(page);
  if (!bridge.ok) return bridge;
  const queued = await page.evaluate(() => {
    AudioPlayer.playLetter({ volKey: 'study', letter: window.__votE2ELetter, collectionLabel: 'e2e' });
    const st = AudioPlayer.getState();
    return !!st.queue[st.qi];
  });
  if (!queued) return { ok: false, reason: 'no track queued (study:' + chapterId + ' not in AUDIO_MANIFEST?)' };
  const opened = await page.evaluate(() => {
    if (typeof window.__openAudioText !== 'function') return false;
    const st = AudioPlayer.getState();
    window.__openAudioText(st.queue[st.qi]);
    return true;
  });
  if (!opened) return { ok: false, reason: '__openAudioText missing' };
  // It must really be on the screen, or there would be no block to compare and all would pass.
  try {
    await page.waitForFunction((id) => !!document.querySelector('[data-hl-key^="letter:' + id + ':"]'), { timeout: 30000 }, chapterId);
  } catch (_e) {
    return { ok: false, reason: 'study chapter never rendered — is the study audio surface on this tree?' };
  }
  return { ok: true, reason: '' };
}

/**
 * Open a Bible chapter with its audio playing. Same bridge as the letters, so
 * the harness and a real listener take the same route to the screen.
 */
async function openBibleChapter(page, edition, bookId, chapterNum) {
  await page.evaluate(() => { window.__loadBibleCorpus(); });
  await page.waitForFunction('window.__bibleCorpus && window.__bibleCorpus.loaded', { timeout: 30000 });
  const bridge = await waitForAudioTextBridge(page);
  if (!bridge.ok) return bridge;
  const ok = await page.evaluate((ed, id, ch) => {
    window.__setBibleAudioEdition && window.__setBibleAudioEdition(ed);
    // BOOKS is an object keyed by book id, not an array.
    const book = window.BOOKS && window.BOOKS[id];
    if (!book) return { ok: false, reason: 'book not in corpus' };
    const edition = window.BIBLE_AUDIO_EDITIONS && window.BIBLE_AUDIO_EDITIONS[ed];
    if (!edition) return { ok: false, reason: 'unknown edition ' + ed };
    AudioPlayer.playBibleBook({ volKey: edition.volKey, bookId: id, label: edition.label, chapterNum: ch });
    const st = AudioPlayer.getState();
    const track = st.queue[st.qi];
    if (!track) return { ok: false, reason: 'no track queued' };
    if (typeof window.__openAudioText !== 'function') return { ok: false, reason: '__openAudioText missing' };
    window.__openAudioText(track);
    return { ok: true, reason: '' };
  }, edition, bookId, chapterNum);
  return ok;
}

/**
 * @param {string} spec `[edition/]book:chapter`. The edition rides the SPEC and
 *   not a run-wide `--edition` flag because the untimed arm needs its positive
 *   control in the SAME run: "john-film paints nothing" is worth nothing beside
 *   a harness that painted nothing all night, and one flag cannot say
 *   `john-film/john:1` and `brm-kjv/psalms:3` at once. `--edition` remains the
 *   default for a bare spec.
 * @param {Map<string, number>} syncHits from countSyncs — see there.
 */
async function checkBible(page, spec, failures, report, ctx, syncHits) {
  const slash = spec.lastIndexOf('/');
  const edition = slash >= 0 ? spec.slice(0, slash) : opt('edition', 'brm-kjv');
  const [bookId, chStr] = spec.slice(slash + 1).split(':');
  const chapterNum = Number(chStr);
  const opened = await openBibleChapter(page, edition, bookId, chapterNum);
  if (!opened.ok) { failures.push({ key: spec, kind: 'NAV', detail: opened.reason }); return; }
  await sleep(900);
  try {
    await page.waitForFunction('AudioPlayer.getState().duration > 0', { timeout: 25000 });
  } catch (_e) {
    failures.push({ key: spec, kind: 'NO-DURATION', detail: 'metadata never arrived' });
    return;
  }
  /* An edition with `timed: false` has no timings and never will, and the claim is a measured ZERO: the chapter's
     verses are ON the screen, the probes go over the whole length as with a timed one, and bible-sync-<id>.js was asked
     for 0 times. A timed edition in the same run is the control. */
  const timed = await page.evaluate((ed) => {
    const e = window.BIBLE_AUDIO_EDITIONS && window.BIBLE_AUDIO_EDITIONS[ed];
    return !(e && e.timed === false);
  }, edition);
  if (!timed) {
    const probes = await page.evaluate(async (ed, id, ch, readSrc) => {
      const readPaint = new Function('return ' + readSrc);
      const frame = () => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
      const verses = document.querySelectorAll('[data-hl-key^="bible:' + id + ':' + ch + ':"]').length;
      const table = window['BIBLE_SYNC_' + ed.toUpperCase().replace(/-/g, '_')];
      const dur = AudioPlayer.getState().duration;
      const out = [];
      for (const f of [0.02, 0.1, 0.25, 0.5, 0.75, 0.95]) {
        AudioPlayer.seek(Math.max(0, dur * f));
        await frame();
        const p = readPaint();
        out.push({ at: +(dur * f).toFixed(2), size: p.size, key: p.key || null });
      }
      return { verses, dur, tableExists: !!table, probes: out };
    }, edition, bookId, chapterNum, READ_PAINT);

    const painted = probes.probes.filter((p) => p.size > 0).length;
    const hits = syncHits.get(edition) || 0;
    if (!probes.verses) failures.push({ key: spec, kind: 'NO-VERSES-RENDERED', detail: 'the chapter never painted its text, so a zero highlight count means nothing' });
    if (probes.tableExists) failures.push({ key: spec, kind: 'UNTIMED-HAS-TABLE', detail: `BIBLE_SYNC_${edition.toUpperCase().replace(/-/g, '_')} exists for an edition that declares timed:false` });
    if (hits) failures.push({ key: spec, kind: 'UNTIMED-SYNC-FETCHED', detail: `the page asked for bible-sync-${edition}.js ${hits} time(s); loadBibleSync's guard did not hold` });
    for (const p of probes.probes) {
      if (p.size > 0) failures.push({ key: spec, kind: 'UNTIMED-PAINTED', detail: `at ${p.at}s: ${p.size} range(s), key ${p.key}` });
    }
    report.push({ key: spec, rows: probes.verses, sampled: probes.probes.length, painted, untimed: true, syncRequests: hits, domainBad: 0 });
    console.log(`  ${spec.padEnd(58)} ${painted}/${probes.probes.length} probes painted` +
      `  (${probes.verses} verses rendered, ${probes.dur.toFixed(1)}s audio, bible-sync-${edition}.js requested ${hits}x)`);
    await page.evaluate(() => AudioPlayer.stop());
    return;
  }

  // The verse timings are their own lazy file; the component asks for it the
  // first time a Bible track plays, so give that fetch a moment to land.
  try {
    await page.waitForFunction(
      `(() => { const t = window['BIBLE_SYNC_' + ${JSON.stringify(edition)}.toUpperCase().replace(/-/g,'_')]; return !!(t && t[${JSON.stringify(bookId)}]); })()`,
      { timeout: 20000 });
  } catch (_e) {
    failures.push({ key: spec, kind: 'NO-VERSE-TIMINGS', detail: `bible-sync-${edition}.js never provided ${bookId}` });
    return;
  }
  await page.evaluate(() => AudioPlayer.toggle());
  const sampled = await page.evaluate(async (ed, id, ch, lead, readSrc) => {
    const readPaint = new Function('return ' + readSrc);
    const frame = () => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
    const table = window['BIBLE_SYNC_' + ed.toUpperCase().replace(/-/g, '_')];
    const arr = table[id][String(ch)] || [];
    const out = [];
    for (let i = 0; i < arr.length; i++) {
      if (!arr[i]) { out.push({ n: i + 1, skipped: true }); continue; }
      AudioPlayer.seek(Math.max(0, arr[i] / 100 - lead + 0.02));
      await frame();
      const p = readPaint();
      const el = document.querySelector('[data-hl-key="bible:' + id + ':' + ch + ':' + (i + 1) + '"]');
      out.push({ n: i + 1, want: el ? (el.textContent || '') : null, got: p.text == null ? null : p.text, key: p.key, size: p.size });
    }
    return out;
  }, edition, bookId, chapterNum, LEAD_S, READ_PAINT);

  let painted = 0;
  for (const s of sampled) {
    if (s.skipped) continue;
    const wantKey = `bible:${bookId}:${chapterNum}:${s.n}`;
    if (s.got == null) { failures.push({ key: spec, kind: 'NOTHING-PAINTED', detail: `verse ${s.n}` }); continue; }
    painted++;
    if (s.size !== 1) failures.push({ key: spec, kind: 'MULTI-RANGE', detail: `verse ${s.n}: ${s.size} ranges` });
    if (s.key !== wantKey) failures.push({ key: spec, kind: 'WRONG-VERSE', detail: `verse ${s.n}: painted ${s.key}` });
    // A verse row paints the WHOLE verse element, so the painted text must be
    // exactly the verse — no more, no less.
    if (s.want != null && s.got !== s.want) {
      failures.push({ key: spec, kind: 'PARTIAL-VERSE', detail: `verse ${s.n}
      painted:  ${JSON.stringify(s.got.slice(0, 60))}
      expected: ${JSON.stringify(s.want.slice(0, 60))}` });
    }
  }
  if (flag('pixel-proof') || flag('shot')) {
    const shotDir = flag('shot') ? OUT : null;
    if (shotDir) mkdirSync(shotDir, { recursive: true });
    const timed = sampled.filter((x) => !x.skipped);
    const at = timed[Math.min(timed.length - 1, Math.floor(timed.length / 3))];
    if (at) {
      await page.evaluate((ed, id, ch, n, lead) => {
        const table = window['BIBLE_SYNC_' + ed.toUpperCase().replace(/-/g, '_')];
        AudioPlayer.seek(Math.max(0, table[id][String(ch)][n - 1] / 100 - lead + 0.02));
      }, edition, bookId, chapterNum, at.n, LEAD_S);
      const proof = await proofSoon(page, spec.replace(/[:/]/g, '__'), shotDir);
      if (!proof.ok) failures.push({ key: spec, kind: 'NOT-VISIBLE', detail: proof.reason || 'wash registered but did not render' });
      else console.log(`    pixel proof: blue/red ${proof.delta.gold.toFixed(2)} on the words read, ${proof.delta.less.toFixed(2)} under the rest of the verse block`);
    }
  }
  // The control: if a timed edition's file is no longer fetched, the zero above would mean nothing.
  if (!(syncHits.get(edition) || 0)) {
    failures.push({ key: spec, kind: 'SYNC-NEVER-FETCHED', detail: `a TIMED edition painted without the page ever asking for bible-sync-${edition}.js — the request counter can no longer distinguish an untimed edition's guard from a counter that cannot move` });
  }
  report.push({ key: spec, rows: sampled.length, sampled: sampled.filter((x) => !x.skipped).length, painted, syncRequests: syncHits.get(edition) || 0, domainBad: 0 });
  console.log(`  ${spec.padEnd(58)} ${painted}/${sampled.filter((x) => !x.skipped).length} verses painted` +
    (sampled.some((x) => x.skipped) ? `  (${sampled.filter((x) => x.skipped).length} unproven, not painted)` : '') +
    `  (bible-sync-${edition}.js requested ${syncHits.get(edition) || 0}x)`);
  await page.evaluate(() => AudioPlayer.stop());
}

/** The page paints the seek when it gets to it, a busy PC later than an idle one: asked until it shows. */
async function proofSoon(...args) {
  for (let i = 0; ; i++) { await sleep(260); const proof = await pixelProof(...args); if (proof.ok || i === 9) return proof; }
}

/**
 * Is the color really DRAWN? Without ::highlight(vot-reading) in app.css every other check here still passes. The page
 * reads its own screenshot.
 */
async function pixelProof(page, label, shotDir) {
  // Wait until the page stands still, or the picture is taken beside the words. The scroller is the one they stand in,
  // for the pages beside are drawn too.
  await page.evaluate(async () => {
    const r = CSS.highlights && CSS.highlights.get('vot-reading') && [...CSS.highlights.get('vot-reading')][0];
    const at = r && (r.startContainer.nodeType === 3 ? r.startContainer.parentElement : r.startContainer);
    const sc = at && at.closest('.screen-scroll');
    if (!sc) return;
    let last = -1, still = 0;
    for (let i = 0; i < 40 && still < 3; i++) {
      await new Promise((r) => setTimeout(r, 50));
      const now = sc.scrollTop;
      still = now === last ? still + 1 : 0;
      last = now;
    }
  });
  const box = await page.evaluate(() => {
    const H = CSS.highlights && CSS.highlights.get('vot-reading');
    const r = H && [...H][0];
    if (!r) return null;
    const rect = r.getBoundingClientRect();
    const host = r.startContainer.nodeType === 3 ? r.startContainer.parentElement : r.startContainer;
    const block = host && host.closest ? host.closest('[data-hl-key]') : null;
    const b = block ? block.getBoundingClientRect() : rect;
    if (!rect.width || !rect.height) return null;
    return {
      wash: { x: rect.x, y: rect.y, w: rect.width, h: rect.height },
      block: { x: Math.max(0, b.x - 8), y: Math.max(0, b.y - 8), w: b.width + 16, h: b.height + 16 },
    };
  });
  if (!box) return { ok: false, reason: 'nothing painted' };

  const clip = { x: Math.round(box.block.x), y: Math.round(box.block.y), width: Math.round(box.block.w), height: Math.round(box.block.h) };
  if (clip.width < 4 || clip.height < 4) return { ok: false, reason: 'degenerate clip' };
  // Not beyond the viewport: that resizes the window for the picture, and the page keeps its line by scrolling, under the clip.
  const png = await page.screenshot({ clip, encoding: 'base64', captureBeyondViewport: false });
  if (shotDir) writeFileSync(resolve(shotDir, label + '.png'), Buffer.from(png, 'base64'));

  // In the dark the words being read turn gold among cream ones, so the INK is compared; in the light the ground behind
  // them is tinted, so the PAPER is.
  const delta = await page.evaluate(async (b64, cl, wash) => {
    // atob, not fetch('data:...'): the app's CSP connect-src does not allow
    // data: URLs, and this analysis has to run inside the page's own origin.
    const bin = atob(b64);
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    const bmp = await createImageBitmap(new Blob([bytes], { type: 'image/png' }));
    const cv = new OffscreenCanvas(bmp.width, bmp.height);
    const cx = cv.getContext('2d');
    cx.drawImage(bmp, 0, 0);
    const img = cx.getImageData(0, 0, bmp.width, bmp.height).data;
    const sx = bmp.width / cl.width, sy = bmp.height / cl.height;
    const inside = { x0: (wash.x - cl.x) * sx, x1: (wash.x + wash.w - cl.x) * sx, y0: (wash.y - cl.y) * sy, y1: (wash.y + wash.h - cl.y) * sy };
    const light = document.body.classList.contains('light');
    let inR = 0, inB = 0, inN = 0, outR = 0, outB = 0, outN = 0;
    for (let y = 0; y < bmp.height; y++) {
      for (let x = 0; x < bmp.width; x++) {
        const i = (y * bmp.width + x) * 4;
        const within = x >= inside.x0 && x < inside.x1 && y >= inside.y0 && y < inside.y1;
        if (Math.max(img[i], img[i + 1], img[i + 2]) < (light ? 170 : 130)) continue;   // dark: the page; light: the words
        if (within) { inR += img[i]; inB += img[i + 2]; inN++; } else { outR += img[i]; outB += img[i + 2]; outN++; }
      }
    }
    if (!inN) return null;
    // blue over red, inside; and how much lower than in the rest of the block (nothing else in it: against plain ink or paper)
    const inside_ = inB / inR, rest = outN ? outB / outR : 0.88;
    return { gold: inside_, less: rest - inside_, light };
  }, png, clip, box.wash);
  if (!delta) return { ok: false, reason: 'could not sample the image' };
  return { ok: delta.light ? delta.less > 0.03 : delta.gold < 0.68 && delta.less > 0.12, delta, clip };
}

async function run() {
  mkdirSync(OUT, { recursive: true });
  const ctx = readData();
  const keys = pickKeys(ctx);
  // A --bible run never touches the letter cache (the letters loop below is
  // skipped for it), so an empty letter cache is not its problem to report.
  if (!keys.length && !opt('bible', '')) {
    console.error('[e2e-readalong] no keys with locally cached audio — nothing to check.');
    console.error('  cache one with:  node tools/hone-sample.mjs <key> ... (it downloads)');
    process.exit(2);
  }

  /** @type {Map<string, number>} edition -> bible-sync-<id>.js requests */
  const syncHits = new Map();
  const server = await startServer(countSyncs(syncHits));
  const base = `http://127.0.0.1:${server.address().port}`;
  const browser = await puppeteer.launch({
    headless: true,
    args: ['--no-sandbox', '--disable-setuid-sandbox', '--disable-dev-shm-usage',
      '--autoplay-policy=no-user-gesture-required', '--mute-audio'],
    // So that a hang ends in minutes. Raising it only hides one.
    protocolTimeout: 240000,
  });

  const failures = [];
  const report = [];
  let listenProbed = false;
  try {
    const page = await browser.newPage();
    await page.setViewport({ width: 1280, height: 900 });
    const misses = new Set();
    await interceptAudio(page, misses);
    const holdMs = Number(opt('hold-hydration', '0'));
    if (holdMs > 0) await holdHydration(page, holdMs);
    page.on('pageerror', (e) => failures.push({ kind: 'PAGE-ERROR', detail: String(e).slice(0, 160) }));
    await page.goto(base + '/index.html', { waitUntil: 'domcontentloaded' });
    await page.waitForFunction('document.querySelector("#root") && document.querySelector("#root").children.length > 0', { timeout: 30000 });

    const bibleSpec = opt('bible', '');
    if (bibleSpec) {
      for (const spec of bibleSpec.split(',').map((x) => x.trim()).filter(Boolean)) {
        await checkBible(page, spec, failures, report, ctx, syncHits);
      }
    }

    for (const key of (bibleSpec && !opt('keys', '') ? [] : keys)) {
      const [volKey, letterId] = [key.slice(0, key.indexOf(':')), key.slice(key.indexOf(':') + 1)];
      const isB = FORMAT_B_VOLS.has(volKey);
      const opened = isB ? await openEntry(page, volKey, letterId)
        : volKey === 'study' ? await openStudyChapter(page, letterId)
          : await openLetter(page, volKey, letterId);
      if (!opened.ok) { failures.push({ key, kind: 'NAV', detail: opened.reason }); continue; }
      await sleep(700);

      /* ── ASSERTION A: the modelled domain IS the rendered domain ────── */
      const domCheck = await page.evaluate((id, formatB) => {
        if (formatB) {
          // The Format B analogue: the rendered text must equal what
          // formatBDomText projects, since that projection is what the paint
          // path trusts to place a corpus offset.
          const entry = window.__votE2EEntry;
          const proj = window.formatBDomText;
          if (typeof proj !== 'function') return { err: 'formatBDomText not on window' };
          // Which footnotesMode is on cannot be asked: one of the two must fit, and the SAME over the whole entry.
          const scan = (fm) => {
            const refNum = {};
            let n = 0;
            return (entry.paragraphs || []).map((p) => {
              const arr = [];
              const re = /\{\{ref:([^}]+)\}\}/g;
              let m;
              while ((m = re.exec(p.text)) !== null) {
                const ref = m[1].trim();
                const after = p.text.slice(m.index + m[0].length);
                const stripped = after.replace(/\{\{(?:ref|nav):[^}]+\}\}/g, '');
                const trailing = !/\w/.test(stripped) && !/\{\{(?:ref|nav):/.test(after);
                let num = null;
                if (fm && !trailing) { if (!(ref in refNum)) { n++; refNum[ref] = n; } num = refNum[ref]; }
                arr.push({ ref, trailing, num });
              }
              return arr;
            });
          };
          const results = [true, false].map((fm) => {
            const refs = scan(fm);
            const badB = [];
            (entry.paragraphs || []).forEach((p, pi) => {
              const el = document.querySelector('[data-hl-key="wtlb:' + id + ':' + (p.bid ?? pi) + '"]');
              if (!el) return;
              const got = el.textContent || '';
              const want = proj(p.text, { refs: refs[pi] || [], footnotesMode: fm });
              if (got !== want) badB.push({ bi: pi, wantLen: want.length, gotLen: got.length, want: want.slice(0, 70), got: got.slice(0, 70) });
            });
            return badB;
          });
          const win = results[0].length <= results[1].length ? 0 : 1;
          return { bad: results[win], blocks: (entry.paragraphs || []).length, fmMode: win === 0 };
        }
        const letter = window.__votE2ELetter;
        const seg = window.segmentsDomText;
        if (typeof seg !== 'function') return { err: 'segmentsDomText not on window' };
        const bad = [];
        (letter.blocks || []).forEach((b, bi) => {
          const el = document.querySelector('[data-hl-key="letter:' + id + ':' + (b.bid ?? bi) + '"]');
          if (!el) return;                       // headings etc. render no container
          let want = null;
          if (b.type === 'para' || b.type === 'intro' || b.type === 'closing-fn') want = seg(b.segments);
          else if (b.type === 'poetry') want = (b.lines || []).map((l) => seg(l)).join('');
          else if (b.type === 'closing') want = String(b.text || '');
          if (want === null) return;
          const got = el.textContent || '';
          if (got !== want) {
            bad.push({ bi, wantLen: want.length, gotLen: got.length, want: want.slice(0, 70), got: got.slice(0, 70) });
          }
        });
        return { bad, blocks: (letter.blocks || []).length };
      }, letterId, isB);
      if (domCheck.err) { failures.push({ key, kind: 'HARNESS', detail: domCheck.err }); continue; }
      for (const b of domCheck.bad) {
        failures.push({
          key, kind: 'DOMAIN-MISMATCH',
          detail: `block ${b.bi}: rendered ${b.gotLen} chars, model says ${b.wantLen}\n      rendered: ${JSON.stringify(b.got)}\n      modelled: ${JSON.stringify(b.want)}`,
        });
      }

      /* ── wait for a real duration ───────────────────────────────────── */
      // seek() clamps to duration, so EVERY seek collapses to 0 until metadata
      // has landed. This wait is what makes the whole seek-and-sample mode work.
      try {
        await page.waitForFunction('AudioPlayer.getState().duration > 0', { timeout: 20000 });
      } catch (_e) {
        failures.push({ key, kind: 'NO-DURATION', detail: misses.size ? `audio not cached: ${[...misses].join(', ')}` : 'metadata never arrived' });
        continue;
      }
      // The timings are a file of their own, fetched now.
      try {
        await page.waitForFunction((k) => !!(window.AUDIO_SYNC && window.AUDIO_SYNC[k]), { timeout: 20000 }, key);
      } catch (_e) {
        failures.push({ key, kind: 'NO-LETTER-TIMINGS', detail: 'audio-sync.js never provided ' + key });
        continue;
      }
      await page.evaluate(() => AudioPlayer.toggle());          // pause: sampling, not listening

      /* ── ASSERTION B: seek to each row, read what painted ───────────── */
      const rows = (ctx.AUDIO_SYNC[key] || []).filter((r) => (r[4] || 0) === 0);
      const limit = opt('rows', '') === 'all' ? rows.length : Math.min(rows.length, Number(opt('rows', 40)));
      const sampled = await page.evaluate(async (rowsIn, lead, readSrc, id, formatB, fmMode) => {
        const readPaint = new Function('return ' + readSrc);
        const maps = {};
        if (formatB) {
          const entry = window.__votE2EEntry;
          const refNum = {};
          let n = 0;
          (entry.paragraphs || []).forEach((p, pi) => {
            const arr = [];
            const re = /\{\{ref:([^}]+)\}\}/g;
            let m;
            while ((m = re.exec(p.text)) !== null) {
              const ref = m[1].trim();
              const after = p.text.slice(m.index + m[0].length);
              const stripped = after.replace(/\{\{(?:ref|nav):[^}]+\}\}/g, '');
              const trailing = !/\w/.test(stripped) && !/\{\{(?:ref|nav):/.test(after);
              let num = null;
              if (fmMode && !trailing) { if (!(ref in refNum)) { n++; refNum[ref] = n; } num = refNum[ref]; }
              arr.push({ ref, trailing, num });
            }
            maps[pi] = window.formatBOffsetMap(p.text, { refs: arr, footnotesMode: fmMode });
          });
        }
        const frame = () => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
        const out = [];
        for (let i = 0; i < rowsIn.length; i++) {
          const t = rowsIn[i][0];
          // Land just INSIDE this row: fragmentAt(time + LEAD_S) must pick i.
          AudioPlayer.seek(Math.max(0, t - lead + 0.02));
          await frame();
          const p = readPaint();
          // A row names a block by its place, the page by its id (utils/hl-keys.js blockId): they differ where a block was taken out.
          const block = (formatB ? window.__votE2EEntry.paragraphs : window.__votE2ELetter.blocks)[rowsIn[i][1]];
          const wantKey = (formatB ? 'wtlb:' : 'letter:') + id + ':' + (block?.bid ?? rowsIn[i][1]);
          const el = document.querySelector('[data-hl-key="' + wantKey + '"]');
          // FORMAT B: the offsets count in the corpus's text, and are projected first, as the painting does.
          let cs = rowsIn[i][2];
          let ce = rowsIn[i][3];
          let lineJoins = null;
          if (formatB && maps[rowsIn[i][1]]) {
            const mp = maps[rowsIn[i][1]];
            cs = mp.toDom(rowsIn[i][2]);
            ce = mp.toDom(rowsIn[i][3], true);
            lineJoins = mp.lineBounds;
          }
          // Offsets must fall at a word's edge in the LIVE text: never between two letters, but where two lines of a poem meet.
          let edgeOk = true;
          if (el) {
            const full = el.textContent || '';
            const joins = {};
            let acc = 0;
            const plines = el.querySelectorAll('.poetry-line');
            for (let k = 0; k < plines.length; k++) { acc += (plines[k].textContent || '').length; joins[acc] = 1; }
            const okAt = (off) => off <= 0 || off >= full.length || joins[off]
              || (lineJoins && lineJoins.has(off))
              || !/[\p{L}\p{N}]/u.test(full.charAt(off - 1)) || !/[\p{L}\p{N}]/u.test(full.charAt(off));
            edgeOk = okAt(cs) && okAt(ce);
          }
          out.push({
            i,
            want: el ? (el.textContent || '').slice(cs, ce) : null,
            got: p.text == null ? null : p.text,
            key: p.key || null,
            size: p.size,
            names: p.names || [],
            edgeOk,
            wantKey,
          });
        }
        return out;
      }, rows.slice(0, limit), LEAD_S, READ_PAINT, letterId, isB, domCheck.fmMode !== false);

      let painted = 0;
      for (const s of sampled) {
        const row = rows[s.i];
        if (s.got == null) { failures.push({ key, kind: 'NOTHING-PAINTED', detail: `row ${s.i} at t=${row[0]}` }); continue; }
        painted++;
        if (s.size !== 1) failures.push({ key, kind: 'MULTI-RANGE', detail: `row ${s.i}: ${s.size} ranges registered` });
        if (s.names.length !== 1 || s.names[0] !== 'vot-reading') {
          failures.push({ key, kind: 'HIGHLIGHT-NAME', detail: `registered: ${JSON.stringify(s.names)}` });
        }
        if (s.key !== s.wantKey) failures.push({ key, kind: 'WRONG-BLOCK', detail: `row ${s.i}: painted ${s.key}, expected ${s.wantKey}` });
        if (s.want != null && s.got !== s.want) {
          failures.push({ key, kind: 'WRONG-TEXT', detail: `row ${s.i}\n      painted:  ${JSON.stringify(s.got.slice(0, 70))}\n      expected: ${JSON.stringify(s.want.slice(0, 70))}` });
        }
        // The owner's symptom, stated as an assertion: the wash must cover
        // whole words. Edge whitespace or a mid-word boundary is the drift.
        if (s.got !== s.got.trim()) failures.push({ key, kind: 'EDGE-WHITESPACE', detail: `row ${s.i}: ${JSON.stringify(s.got.slice(0, 40))}` });
        else if (!s.edgeOk) failures.push({ key, kind: 'MID-WORD', detail: `row ${s.i}: ${JSON.stringify(s.got.slice(0, 46))}` });
      }
      if (flag('pixel-proof') || flag('shot')) {
        const shotDir = flag('shot') ? OUT : null;
        if (shotDir) mkdirSync(shotDir, { recursive: true });
        // --shot-row picks a specific clause, for capturing one named defect
        // rather than whatever a third of the way in happens to be.
        const want = opt('shot-row', '');
        const at = want ? rows[Math.min(rows.length - 1, Number(want))]
          : rows[Math.min(rows.length - 1, Math.floor(rows.length / 3))];
        await page.evaluate((t, lead) => AudioPlayer.seek(Math.max(0, t - lead + 0.02)), at[0], LEAD_S);
        const proof = await proofSoon(page, key.replace(/[:/]/g, '__'), shotDir);
        if (!proof.ok) failures.push({ key, kind: 'NOT-VISIBLE', detail: proof.reason || `wash registered but did not render (blue/red ${proof.delta && proof.delta.gold.toFixed(2)}, ${proof.delta && proof.delta.less.toFixed(2)} under the rest)` });
        else console.log(`    pixel proof: blue/red ${proof.delta.gold.toFixed(2)} on the words read, ${proof.delta.less.toFixed(2)} under the rest of the block`);
      }
      report.push({ key, rows: rows.length, sampled: sampled.length, painted, domainBad: domCheck.bad.length });
      if (!listenProbed && !isB && volKey !== 'study') {
        // LISTEN FROM HERE, in the real page with the real toolbar: a word chosen far down in a silent letter must
        // offer it, and the tap must start the recording at the clause with that word.
        listenProbed = true;
        const pick = await page.evaluate(() => {
          AudioPlayer.stop();
          const blocks = [...document.querySelectorAll('[data-hl-key]')]
            .filter((b) => !b.closest('[inert]') && (b.textContent || '').trim().split(/\s+/).length > 25);
          const b = blocks[Math.min(6, blocks.length - 1)];
          if (!b) return { err: 'no long paragraph to select in' };
          const tw = document.createTreeWalker(b, NodeFilter.SHOW_TEXT);
          let n; let seen = 0; let hit = null;
          while (!hit && (n = tw.nextNode())) {
            const re = /[A-Za-z]{5,}/g; let m;
            while ((m = re.exec(n.textContent))) { if (++seen >= 9) { hit = { n, i: m.index, len: m[0].length }; break; } }
          }
          if (!hit) return { err: 'no word to select' };
          const up = document.createRange(); up.setStart(b, 0); up.setEnd(hit.n, hit.i);
          hit.n.parentElement.scrollIntoView({ block: 'center' });
          const r = document.createRange(); r.setStart(hit.n, hit.i); r.setEnd(hit.n, hit.i + hit.len);
          const sel = getSelection(); sel.removeAllRanges(); sel.addRange(r);
          return { hlKey: b.getAttribute('data-hl-key'), offset: up.toString().length, word: r.toString() };
        });
        const offered = pick.err ? false : await page.waitForSelector('.sel-listen-btn', { timeout: 8000 }).then(() => true, () => false);
        if (pick.err || !offered) {
          failures.push({ key, kind: 'LISTEN-FROM-HERE', detail: pick.err || `selecting "${pick.word}" raised no Listen from here` });
        } else {
          await page.evaluate(() => document.querySelector('.sel-listen-btn').click());
          const playing = await page.waitForFunction('AudioPlayer.getState().status === "playing"', { timeout: 30000 }).then(() => true, () => false);
          await sleep(500);
          const lit = await page.evaluate(() => {
            const H = CSS.highlights && CSS.highlights.get('vot-reading'); const r = H && [...H][0];
            const blk = r ? (r.startContainer.nodeType === 3 ? r.startContainer.parentElement : r.startContainer).closest('[data-hl-key]') : null;
            if (!r || !blk) return null;
            const up = document.createRange(); up.setStart(blk, 0); up.setEnd(r.startContainer, r.startOffset);
            return { hlKey: blk.getAttribute('data-hl-key'), start: up.toString().length, end: up.toString().length + r.toString().length };
          });
          const ok = playing && lit && lit.hlKey === pick.hlKey && lit.start <= pick.offset && pick.offset < lit.end;
          if (!ok) failures.push({ key, kind: 'LISTEN-FROM-HERE', detail: `"${pick.word}" @${pick.offset} in ${pick.hlKey}: ${playing ? 'lit ' + JSON.stringify(lit) : 'never played'}` });
          else console.log(`    listen from here: "${pick.word}" -> the voice starts on its clause [${lit.start}, ${lit.end})`);
        }
      }
      console.log(`  ${key.padEnd(58)} ${painted}/${sampled.length} painted` +
        (domCheck.bad.length ? `  DOMAIN-MISMATCH x${domCheck.bad.length}` : ''));
      await page.evaluate(() => AudioPlayer.stop());
    }

    if (misses.size) {
      console.log(`\n[e2e-readalong] ${misses.size} asset(s) not cached locally — those keys could not be checked.`);
    }
  } finally {
    await browser.close();
    server.close();
  }

  writeFileSync(resolve(OUT, 'report.json'), JSON.stringify({ report, failures }, null, 2));
  // A run that checked nothing proved nothing: in CI that is exactly the green
  // this step exists to stop reading as a pass.
  if (!report.length) failures.push({ kind: 'NOTHING-CHECKED', detail: 'no key or chapter reached its rows' });
  if (!failures.length) {
    console.log(`\n[e2e-readalong] OK — ${report.length} key(s), the rendered domain matches the model and every sampled row painted its own words.`);
    process.exit(0);
  }
  console.error(`\n[e2e-readalong] FAIL — ${failures.length} problem(s):`);
  const byKind = new Map();
  for (const f of failures) byKind.set(f.kind, (byKind.get(f.kind) || 0) + 1);
  for (const [k, n] of [...byKind].sort((a, b) => b[1] - a[1])) console.error(`    ${k.padEnd(20)} ${n}`);
  for (const f of failures.slice(0, 12)) console.error(`\n  ${f.key || ''} [${f.kind}]\n      ${f.detail}`);
  process.exit(1);
}

run().catch((e) => { console.error(failureReport(e, 'e2e-readalong')); console.error(e); process.exit(1); });
