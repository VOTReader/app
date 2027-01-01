// @ts-nocheck
/* Which recording a page has: every address, edition and voice the app ships, and what goes on after it. */
import { describe, it, expect, beforeAll, beforeEach, afterEach, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { runInNewContext } from 'node:vm';
import * as AT from './audio-track.js';
import { AUDIO_RELEASE_PREFIX, AUDIO_BIBLE_RELEASE_PREFIX, audioAssetUrl, bibleAudioAssetUrl, isVotAudioUrl, normalizeAudioTrack, resolveBibleAudio, bibleReleaseTagFor, BIBLE_AUDIO_EDITIONS, bibleSyncEditionFor } from './audio-track.js';
import { textForRecording, recordingTranslationFor } from './audio-text-edition.js';
import { COVERAGE_READ_ALONG, bibleEditionCoverage, studyCoverage, studyCoverageDetail } from './audio-coverage.js';
import { lengthOf, bytesOf, secondsOf, lengthsLoaded, lengthsSettled } from './audio-lengths.js';
import { listenFromTarget } from './listen-from.js';
import { relabelOrNull } from './section-labels.js';

describe('the recordings', () => {
  /* The shipped manifest, run rather than restated (classic var + IIFE), and
     held in a LOCAL. It used to be published on globalThis, where the
     resolveBibleAudio block's afterEach deletes it — so the invariant below
     passed when run alone and failed in file order, which is the worst way for
     a gate to be wrong. A gate owns its data; it does not inherit it from
     another block's setup. */
  const SHIPPED_MANIFEST = (() => {
    const HERE = dirname(fileURLToPath(import.meta.url));
    const SRC = readFileSync(join(HERE, '..', 'data', 'bible-audio-manifest.js'), 'utf8');
    const box = {};
    new Function('g', SRC + ';g.out = BIBLE_AUDIO_MANIFEST;')(box);
    return box.out;
  })();

  describe('audio-track — release URL policy', () => {
    it('builds letter and Bible asset URLs on their own release tags', () => {
      expect(audioAssetUrl('abc123')).toBe(AUDIO_RELEASE_PREFIX + 'abc123.mp3');
      expect(bibleAudioAssetUrl('brm-kjv_genesis')).toBe(AUDIO_BIBLE_RELEASE_PREFIX + 'brm-kjv_genesis.mp3');
    });

    it('accepts exactly the frozen release prefixes, nothing else', () => {
      expect(isVotAudioUrl(AUDIO_RELEASE_PREFIX + 'idA1.mp3')).toBe(true);
      expect(isVotAudioUrl(AUDIO_BIBLE_RELEASE_PREFIX + 'brm-kjv_genesis.mp3')).toBe(true);
      expect(isVotAudioUrl('https://github.com/VOTReader/votreader-assets/releases/download/audio-v2/x.mp3')).toBe(false);
      expect(isVotAudioUrl('https://evil.example/audio-v1/x.mp3')).toBe(false);
      expect(isVotAudioUrl(AUDIO_BIBLE_RELEASE_PREFIX + '../escape.mp3')).toBe(false);
      expect(isVotAudioUrl(AUDIO_BIBLE_RELEASE_PREFIX + 'x.ogg')).toBe(false);
      expect(isVotAudioUrl(AUDIO_BIBLE_RELEASE_PREFIX)).toBe(false);
    });
  });

  /* BRM KJV moved from 66 whole-book tracks to 1,189 per-chapter files on
     2026-08-09. Both shapes must resolve forever: the new asset ids stream from
     the brm tag pair, and the ids already sitting in saved recordings + resume
     snapshots keep pointing at audio-bible-v1, which is append-only for good. */
  describe('audio-track — BRM per-chapter routing beside the permanent legacy tag', () => {
    it('a saved whole-book recording still normalizes after the switch', () => {
      // The Listening Library holds these URLs; the migration must never be the
      // reason a saved recording stops being playable.
      const t = normalizeAudioTrack({
        key: 'bible-brm-kjv:genesis',
        title: 'Genesis',
        sub: 'KJV · Biblical Restoration Ministries',
        url: AUDIO_BIBLE_RELEASE_PREFIX + 'brm-kjv_genesis.mp3',
        readerCode: '',
      });
      expect(t).not.toBe(null);
      expect(t.url).toBe(AUDIO_BIBLE_RELEASE_PREFIX + 'brm-kjv_genesis.mp3');
    });
  });

  /* resolveBibleAudio — one function, two outputs, computed from DIFFERENT
     inputs, and neither is ever used for the other (Architect, §6).

       offer = the edition this BOOK is offered in. Falls back, because that is
               its whole job: a partial edition must not blank 65 books. Has to
               resolve with NOTHING playing — the Listen pill renders before any
               audio exists.
       paint = the edition of the recording CURRENTLY PLAYING, read from the
               asset-name stamp. NEVER falls back. A fallback here is §5.1 in a
               new costume and it fires on exactly the case the fallback exists
               for: a reader on a book the selected edition lacks, playing a
               library track from a third edition.
  */
  describe('resolveBibleAudio — what is offered and what is painted', () => {
    const MANIFEST = {
      'bible-brm-kjv:john': [['brm2_john_001', '', 'Chapter 1']],
      'bible-brm-kjv:genesis': [['brm1_genesis_001', '', 'Chapter 1']],
      'bible-web:john': [['web2_john_001', '', 'Chapter 1']],
      'bible-wop-nkjv:john': [['wop2_john_001', '', 'Chapter 1']],
      'bible-wop-nkjv:genesis': [['wop1_genesis_001', '', 'Chapter 1']],
      // An edition whose assets are opaque archive ids and carry no stamp. This
      // is the shape TSOT Matthew ships (1wwN1I2tBRsfi5b0fepRT865uZ1Q40cUQ and
      // 27 more, five-char prefixes all different, none of them a stamp) — the
      // reason paint cannot be a property of the asset NAME. Registered here
      // under an edition that exists, because a fixture no release could produce
      // asserts about a world that does not exist.
      'bible-web:mark': [['1wwN1I2tBRsfi5b0fepRT865uZ1Q40cUQ', '', 'Chapter 1']],
      // deliberately NO 'bible-web:genesis' — a partial edition
    };
    // A track as the player builds it: `key` is `volKey + ':' + letterId`
    // (audio-player.js:859 and :1059), which is why the edition is already on
    // the object every caller passes.
    const trackFor = (asset, key) => ({
      key: key || null, url: 'https://example.test/' + asset + '.mp3',
    });

    beforeEach(() => { globalThis.BIBLE_AUDIO_MANIFEST = MANIFEST; });
    afterEach(() => { delete globalThis.BIBLE_AUDIO_MANIFEST; });

    it('offers the default edition for a book the selected one does not carry', () => {
      const r = resolveBibleAudio({ settings: { bibleAudio: 'web-ebible' }, bookId: 'genesis' });
      expect(r.offer && r.offer.volKey).toBe('bible-brm-kjv');
    });

    it('paints from the asset stamp of the track that is playing', () => {
      const r = resolveBibleAudio({
        settings: { bibleAudio: 'web-ebible' },
        bookId: 'john',
        track: trackFor('brm2_john_001', 'bible-brm-kjv:john'),
      });
      expect(r.paint && r.paint.volKey).toBe('bible-brm-kjv');
      expect(r.offer && r.offer.volKey).toBe('bible-web');
    });
  });

  /* releaseTag — an edition says where its bytes live, instead of the asset name
     secretly encoding it (Architect §11).
     ─────────────────────────────────────────────────────────────────────
     Matthew's manifest ids are Drive ids, not the <prefix><testament>_<book>_<NNN>
     scheme, so there is no stamp to route on. The edition declares its release
     tag and the files stay where they are — no re-upload, no permanent duplicate
     on an append-only tag.

     AND THE FALLBACK GOES, which is the half that fixes a defect rather than
     adding a feature. Routing an unrecognised name to audio-bible-v1 turned "I
     do not know this edition" into a confident URL, so an undeclared Matthew
     would have 404'd on all 28 chapters instead of failing once, visibly, where
     it was built.

     THE FALLBACK WAS NOT PROTECTING SAVED TRACKS, which is what its comment
     implied and what made deleting it look risky. Measured: a saved library row
     is identified by its `url` (audio-library-store's `_identity`), and
     bibleAudioAssetUrl's only live callers build from MANIFEST ids
     (audio-player `_assetUrlFor`). Nothing ever asks it to reproduce a legacy
     URL — the row already holds one. The boundary still ACCEPTS those URLs, and
     the control below is what says so.
  */
  describe('audio-track — a declared release tag', () => {
    it('every edition\u2019s every chapter builds a URL inside the boundary', () => {
      // The Verifier's offline invariant (Architect §11): for every edition,
      // every declared book, every chapter, the URL built from the manifest id
      // and the edition's route passes isVotAudioUrl. This is the half that
      // catches a declaration drifting from where the bytes actually are.
      const m = SHIPPED_MANIFEST;
      expect(m, 'manifest not loaded \u2014 this gate would be vacuous').toBeTruthy();
      let checked = 0;
      for (const key of Object.keys(m)) {
        const volKey = key.slice(0, key.lastIndexOf(':'));
        const tag = bibleReleaseTagFor(volKey);
        for (const part of m[key]) {
          const url = bibleAudioAssetUrl(part[0], tag);
          expect(url, key + ' \u2192 ' + part[0]).not.toBe('');
          expect(isVotAudioUrl(url), key + ' \u2192 ' + url).toBe(true);
          checked++;
        }
      }
      expect(checked, 'no chapters examined').toBeGreaterThan(1000);
    });
  });
});

describe('the editions read along', () => {
  const HERE = dirname(fileURLToPath(import.meta.url));
  const ROOT = join(HERE, '..', '..', '..', '..', '..', '..');
  const BATCH_SRC = readFileSync(join(ROOT, 'tools', 'batch-align-bible.py'), 'utf8');

  /* The manifest is a classic script (var + IIFE), not a module. Run the REAL
     generator rather than restating its output: the two gates at the foot of this
     file are about what actually ships, and a hand-written copy of the data would
     agree with itself and with nothing else. `var` inside a Function body is
     function-scoped, so the trailing line is what publishes it. */
  beforeAll(() => {
    const MANIFEST_SRC = readFileSync(
      join(ROOT, 'app', 'src', 'main', 'assets', 'src', 'data', 'bible-audio-manifest.js'), 'utf8');
    new Function('g', MANIFEST_SRC + ';g.BIBLE_AUDIO_MANIFEST = BIBLE_AUDIO_MANIFEST;')(globalThis);
  });

  /**
   * Slice between two unique markers, failing loudly (rather than returning
   * '') when the shape has moved — a silent miss would make every assertion
   * below vacuously true.
   * @param {string} src
   * @param {string} file
   * @param {string} start
   * @param {string} end
   * @returns {string}
   */
  function sliceBetween(src, file, start, end) {
    const a = src.indexOf(start);
    if (a === -1) {
      throw new Error(`audio-track.editions: cannot find "${start}" in ${file}. Update this test's extractor.`);
    }
    const b = src.indexOf(end, a + start.length);
    if (b === -1) {
      throw new Error(`audio-track.editions: found "${start}" in ${file} but not its closing "${end}". Update this test's extractor.`);
    }
    return src.slice(a + start.length, b);
  }

  const EDITIONS_SRC = sliceBetween(BATCH_SRC, 'tools/batch-align-bible.py', 'EDITIONS = {', '\nMIN_PROVEN');

  /** Each `"<id>": { ... }` entry's id and "family" value, in file order. */
  const PARSED = [];
  {
    const entryRe = /"([a-z0-9-]+)":\s*\{([^}]*)\}/g;
    let m;
    while ((m = entryRe.exec(EDITIONS_SRC))) {
      const famM = m[2].match(/"family":\s*"([^"]+)"/);
      PARSED.push({ id: m[1], family: famM ? famM[1] : null });
    }
  }

  /* Two properties of the SHIPPED manifest that the read-along selector now
     depends on, derived from the data rather than listed by hand. */
  describe('BIBLE_AUDIO_MANIFEST — what the sync selector relies on', () => {
    const manifest = () => {
      // The manifest is a classic script that assigns a global.
      if (typeof globalThis.BIBLE_AUDIO_MANIFEST === 'undefined') {
        throw new Error('BIBLE_AUDIO_MANIFEST is not loaded — this gate would be vacuous');
      }
      return globalThis.BIBLE_AUDIO_MANIFEST;
    };

    it('every shipped asset paints as the edition its own manifest key names', () => {
      // Every shipped asset must paint as SOME edition, and as the one its own key names, through the path the
      // app takes (the key, proved against the manifest row it names).
      //
      // THIS CASE AND THE CONTROL BELOW COVER DISJOINT FAILURES, AND NEITHER
      // SURVIVES ALONE. Measured, three bites (Verifier):
      //
      //   revert paint to the asset-name stamp   -> only the CONTROL reddens
      //   drop the manifest containment check    -> only the CONTROL reddens
      //   drop the volKey->edition translation   -> only THIS LOOP reddens, all 3,567
      //
      // This loop cannot catch either identity bite, because every one of today's
      // 3,567 shipped assets carries a registered stamp, so both routes agree on
      // all of them; it becomes discriminating the day an edition ships opaque
      // ids (c48's TSOT Matthew, whose 28 Drive ids carry no stamp and would
      // paint null under the old route). And the CONTROL cannot catch the
      // translation bite, because a resolver that paints null for EVERYTHING
      // satisfies "a lying key must paint null" perfectly.
      //
      // So each is the other's guard against passing vacuously. DO NOT DROP
      // EITHER: this loop is the only thing in this file that catches a broken
      // bibleSyncEditionFor, which is the single step where the two names
      // diverge (bible-web -> web-ebible).
      //
      // The floor below says "more than 1,000". It actually examines 3,567 — the
      // whole row count, 198 keys, derived independently from the manifest — and
      // a loop-based gate with a floor is one dead filter away from checking
      // twelve rows and printing a pass.
      const m = manifest();
      const keys = Object.keys(m);
      expect(keys.length, 'manifest is empty').toBeGreaterThan(100);
      let checked = 0;
      for (const key of keys) {
        const volKey = key.slice(0, key.lastIndexOf(':'));
        const editionId = bibleSyncEditionFor(volKey);
        expect(editionId, 'no edition claims volKey ' + volKey).toBeTruthy();
        for (const part of m[key]) {
          const track = { key, url: 'https://example.test/' + part[0] + '.mp3' };
          const paint = resolveBibleAudio({ settings: { bibleAudio: 'off' }, track }).paint;
          expect(paint && paint.volKey, key + ' → ' + part[0]).toBe(volKey);
          checked++;
        }
      }
      // A loop that ran zero times passes every assertion inside it.
      expect(checked, 'no assets examined').toBeGreaterThan(1000);
    });
  });

  /* ── every edition declares its books, and ships exactly those ────────────
     BIBLE_AUDIO_EDITIONS[id].books is the single declaration: 'all' for a
     whole-Bible edition, or an explicit list of app book ids for a partial one
     (the TSOT Matthew reading is 28 chapters of ONE book; the Gospel of John
     film is 21 chapters of another). tools/gen-bible-audio-manifest.mjs drives
     its per-chapter expansion off this same object, so the two cannot restate
     each other — they used to be two hand-kept lists.

     Held BOTH WAYS on purpose. Declared-but-not-shipped is a book whose pill
     the reader can never reach; shipped-but-not-declared is audio nobody
     checked, and it is the direction a one-way assertion misses. Either alone
     passes on an edition that ships nothing at all. */
  // SUPERSEDES the 66-books alarm ("every edition carries every book"), retired in
  // c48 by the Architect's ruling. That alarm demanded per-book wiring; the wiring
  // LANDED as 9bdd517c (resolve the Bible-audio offer PER BOOK at all four call
  // sites), pinned by the behaviour red 6347eaa6, which stays. The alarm could not
  // self-lift because it was a manifest-SHAPE assertion, not a behaviour one -- an
  // expect(...).toEqual([]) whose message said "Check that is intended here" but
  // which could only block, never announce. For books: 'all' the pair below is the
  // same assertion plus the reverse direction; tsot-matthew is the first partial
  // edition and the reason this became reachable.
  describe('audio-track editions — an edition ships exactly the books it declares', () => {
    const MANIFEST_SRC = readFileSync(
      join(ROOT, 'app', 'src', 'main', 'assets', 'src', 'data', 'bible-audio-manifest.js'), 'utf8');
    /** The generated file is a script, not a module — evaluate it for its globals. */
    const manifestCtx = {};
    new Function('ctx', `with (ctx) { ${MANIFEST_SRC}; ctx.M = BIBLE_AUDIO_MANIFEST; ctx.B = BIBLE_AUDIO_BOOKS; }`)(manifestCtx);
    const ALL_BOOK_IDS = manifestCtx.B.map(([id]) => id);

    it('ships exactly the declared books — no book missing, no book unannounced', () => {
      for (const [id, e] of Object.entries(BIBLE_AUDIO_EDITIONS)) {
        const want = e.books === 'all' ? ALL_BOOK_IDS : e.books;
        const got = Object.keys(manifestCtx.M)
          .filter((k) => k.startsWith(e.volKey + ':'))
          .map((k) => k.slice(e.volKey.length + 1));
        expect([...want].sort(), `${id}: declared but not shipped`).toEqual([...got].sort());
      }
    });
  });
});

describe('editions put away', () => {
  const { BIBLE_AUDIO_EDITIONS, resolveBibleAudio } = AT;

  const HERE = dirname(fileURLToPath(import.meta.url));
  /* The manifest is a classic script (var + IIFE), not a module: evaluate the
     REAL generated file into a local, never a hand copy of its rows. */
  const MANIFEST_SRC = readFileSync(join(HERE, '..', 'data', 'bible-audio-manifest.js'), 'utf8');
  const manifestCtx = {};
  new Function('ctx', `with (ctx) { ${MANIFEST_SRC}; ctx.M = BIBLE_AUDIO_MANIFEST; }`)(manifestCtx);
  const MANIFEST = manifestCtx.M;

  describe('resolveBibleAudio — the Listen pill offers the edition the reader chose again', () => {
    afterEach(() => { delete globalThis.BIBLE_AUDIO_MANIFEST; });

    it('on matthew, a reader who chose tsot-matthew is offered tsot-matthew — not the default it stood in for', () => {
      // Same fixture as the hide's case, inverted: the real manifest carries
      // Matthew for tsot, so only the flag could take the offer away, and the
      // flag is gone. A reader whose persisted choice rode out the hide as
      // 'tsot-matthew' hears it again without touching Settings.
      globalThis.BIBLE_AUDIO_MANIFEST = MANIFEST;
      expect(MANIFEST['bible-tsot-matthew:matthew'], 'fixture: the row exists').toBeTruthy();
      const { offer } = resolveBibleAudio({ settings: { bibleAudio: 'tsot-matthew' }, bookId: 'matthew' });
      expect(offer).toBe(BIBLE_AUDIO_EDITIONS['tsot-matthew']);
    });

    it('the Study Bible is heard in its own recording, whichever Bible voice is chosen, and in no other (Timothy, 2026-12-24)', () => {
      const study = (/** @type {string} */ bibleAudio) => resolveBibleAudio({ settings: { bibleAudio }, bookId: 'matthew' }).offer;
      globalThis.BIBLE_AUDIO_MANIFEST = MANIFEST;
      for (const voice of ['brm-kjv', 'wop-nkjv', 'web-ebible', 'tsot-matthew']) expect(study(voice), voice).toBe(BIBLE_AUDIO_EDITIONS['tsot-matthew']);
      globalThis.BIBLE_AUDIO_MANIFEST = { 'bible-brm-kjv:matthew': MANIFEST['bible-brm-kjv:matthew'] };
      expect(study('brm-kjv'), 'an audiobook reads another text: none rather than that').toBeNull();
    });

    it("the Bible's own Matthew is offered the Bible's recordings of it, and the default for a reader who chose the Study Bible's", () => {
      globalThis.BIBLE_AUDIO_MANIFEST = MANIFEST;
      const offered = (/** @type {string} */ bibleAudio) => resolveBibleAudio({ settings: { bibleAudio }, bookId: 'matthew-plain' }).offer;
      expect(offered('wop-nkjv')).toBe(BIBLE_AUDIO_EDITIONS['wop-nkjv']);
      expect(offered('tsot-matthew')).toBe(BIBLE_AUDIO_EDITIONS['brm-kjv']);
      expect(offered('off')).toBeNull();
    });
  });
});

describe('the translation a recording reads', () => {
  const OPTIONS = [
    { id: 'nkjv' }, { id: 'rnkjv', base: 'nkjv' }, { id: 'web' }, { id: 'kjv' }, { id: 'rkjv', base: 'kjv' },
  ];

  describe('textForRecording: the words on screen match the voice', () => {
    beforeEach(() => { /** @type {any} */ (globalThis).TRANSLATION_OPTIONS = OPTIONS; });
    afterEach(() => { delete (/** @type {any} */ (globalThis)).TRANSLATION_OPTIONS; });

    it('shows KJV under the default KJV recording (NKJV stays the reading default)', () => {
      expect(textForRecording('nkjv', 'kjv')).toBe('kjv');
      expect(textForRecording(undefined, 'kjv')).toBe('kjv');
    });
    it('a restored-Name reader keeps restored names in the recording\'s family', () => {
      expect(textForRecording('rnkjv', 'nkjv')).toBe('rnkjv');
      expect(textForRecording('rkjv', 'kjv')).toBe('rkjv');
      expect(textForRecording('rnkjv', 'kjv')).toBe('rkjv');
      expect(textForRecording('rkjv', 'nkjv')).toBe('rnkjv');
      expect(textForRecording('rnkjv', 'web')).toBe('web');
    });
  });

  describe('recordingTranslationFor', () => {
    const g = /** @type {any} */ (globalThis);
    beforeEach(() => {
      g.BIBLE_AUDIO_MANIFEST = { 'bible-brm-kjv:john': [['brm2_john_001'], ['brm2_john_002']] };
    });
    afterEach(() => { delete g.BIBLE_AUDIO_MANIFEST; });
    const url = 'https://github.com/VOTReader/votreader-assets/releases/download/audio-brm-v2/brm2_john_001.mp3';
    const player = (status, track) => ({ getState: () => ({ status, qi: 0, queue: track ? [track] : [] }) });

    it('names the playing recording\'s translation for its own book', () => {
      expect(recordingTranslationFor(player('playing', { key: 'bible-brm-kjv:john', url }), 'john')).toBe('kjv');
    });
  });
});

describe('what is recorded', () => {
  afterEach(() => {
    delete globalThis.BIBLE_AUDIO_MANIFEST;
    delete globalThis.AUDIO_MANIFEST;
    delete globalThis.BIBLE_SYNC_PARTIAL;
    delete globalThis.BIBLE_AUDIO_BOOKS;
  });

  describe('bibleEditionCoverage -- an edition is read-along unless it says otherwise', () => {
    it('reads a timed edition as read-along', () => {
      globalThis.BIBLE_AUDIO_MANIFEST = { 'bible-brm-kjv:genesis': [['g', '']] };
      expect(bibleEditionCoverage('bible-brm-kjv')).toBe(COVERAGE_READ_ALONG);
    });
  });

  describe('studyCoverage -- counted, not guessed', () => {
    const lambShaped = {
      id: 'lamb-of-god',
      prefaceId: 'lamb-of-god-ch0',
      parts: [{ num: 1, chapterIds: ['lamb-of-god-ch1', 'lamb-of-god-ch2'] }],
    };

    it('counts the recorded chapters of a partly recorded study', () => {
      globalThis.AUDIO_MANIFEST = {
        'study:lamb-of-god-ch1': [['a', 'V']],
        'study:lamb-of-god-ch2': [['b', 'V']],
      };
      const cov = studyCoverage(lambShaped);
      expect(cov).toEqual({ state: COVERAGE_READ_ALONG, recorded: 2, total: 3 });
      expect(studyCoverageDetail(cov)).toBe('2 of 3 parts');
    });
  });
});

describe('lengths and sizes', () => {
  const g = /** @type {any} */ (globalThis);
  const U = (asset, tag = 'audio-v1') => 'https://github.com/VOTReader/votreader-assets/releases/download/' + tag + '/' + asset + '.mp3';

  afterEach(() => { delete g.AUDIO_LENGTHS; });

  describe('audio-lengths', () => {
    it('answers a recording by the asset its URL names, on any tag', () => {
      g.AUDIO_LENGTHS = { 'abc-B': [6_000_000, 375], brm1_ruth_001: [4_000_000, 250] };
      expect(lengthOf(U('abc-B'))).toEqual({ bytes: 6_000_000, seconds: 375 });
      expect(bytesOf(U('brm1_ruth_001', 'audio-brm-v1'))).toBe(4_000_000);
      expect(secondsOf(U('brm1_ruth_001', 'audio-brm-v1'))).toBe(250);
      expect(lengthsLoaded()).toBe(true);
    });

    it('null for what it does not know: another file, not an mp3, a prototype name, no URL', () => {
      g.AUDIO_LENGTHS = { 'abc-B': [6_000_000, 375] };
      expect(lengthOf(U('other'))).toBeNull();
      expect(lengthOf('https://example.org/abc-B.ogg')).toBeNull();
      expect(lengthOf(U('constructor'))).toBeNull();
      expect(lengthOf(null)).toBeNull();
    });

    it('before the table lands it answers null and asks for it once', () => {
      const load = vi.fn(() => new Promise(() => {}));
      g.__makeLazyLoader = vi.fn(() => ({ corpus: { loaded: false, error: false, subscribe: () => () => {}, getVersion: () => 0 }, load }));
      try {
        expect(lengthOf(U('abc-B'))).toBeNull();
        expect(lengthsSettled()).toBe(false);
        expect(g.__makeLazyLoader).toHaveBeenCalledWith('audio-lengths', 'src/data/audio-lengths.js', null);
        expect(load).toHaveBeenCalled();
      } finally {
        delete g.__makeLazyLoader;
      }
    });
  });
});

describe('the run after a restart', () => {
  class FakeAudio extends EventTarget {
    constructor() {
      super();
      FakeAudio.all.push(this);
      this._src = '';
      this.srcHistory = [];
      this.currentTime = 0;
      this.readyState = 0;
      this.duration = 0;
      this.paused = true;
      this.preload = '';
      this.error = null;
      this.defaultPlaybackRate = 1;
      this.playbackRate = 1;
      this.buffered = { length: 0, end: () => 0 };
    }
    get src() { return this._src; }
    set src(v) { this._src = v; this.srcHistory.push(v); this.currentTime = 0; this.readyState = 0; }
    play() { this.paused = false; return Promise.resolve(); }
    pause() { if (!this.paused) { this.paused = true; this.dispatchEvent(new Event('pause')); } }
    load() {}
    removeAttribute(name) { if (name === 'src') this._src = ''; }
  }
  FakeAudio.all = [];

  const MANIFEST = {
    'vol1:letter-a': [['idA1', 'B', 'Part 1'], ['idA2', 'B', 'Part 2']],
    'vol1:letter-c': [['idC', 'T']],
    'vol2:solo': [['idSolo', 'M']],
    'vol3:last': [['idLast', 'B']],
    'hm:secret': [['idSecret', 'B']],
  };
  const ITEMS = {
    vol1: [{ id: 'letter-a', title: 'Letter A' }, { id: 'letter-b', title: 'Letter B (no audio)' }, { id: 'letter-c', title: 'Letter C' }],
    vol2: [{ id: 'solo', title: 'Solo' }],
    silent: [{ id: 'mute', title: 'Mute (no audio)' }],
    vol3: [{ id: 'last', title: 'Last' }],
    hm: [{ id: 'secret', title: 'Secret' }],
  };
  // Site order: vol1 → vol2 → silent (carded, no recordings: skipped) → vol3 → hm (no card: never entered).
  const COLLECTIONS = [
    { volKey: 'vol1', cardId: 'v1', label: 'Volume One' },
    { volKey: 'vol2', cardId: 'v2', label: 'Volume Two' },
    { volKey: 'silent', cardId: 'vs', label: 'Silent Volume' },
    { volKey: 'vol3', cardId: 'v3', label: 'Volume Three' },
    { volKey: 'hm', cardId: null, label: 'Hidden Manna' },
  ];
  const URL_OF = (id) => 'https://github.com/VOTReader/votreader-assets/releases/download/audio-v1/' + id + '.mp3';

  let AudioPlayer;
  const el = () => FakeAudio.all[0];          // the player's singleton is the first element constructed
  const warmer = () => FakeAudio.all[1];      // the detached warmer, if the player made one

  beforeEach(async () => {
    FakeAudio.all = [];
    globalThis.Audio = FakeAudio;
    globalThis.AUDIO_MANIFEST = MANIFEST;
    globalThis.COLLECTIONS = COLLECTIONS;
    globalThis.COL_BY_KEY = new Map(COLLECTIONS.map((c) => [c.volKey, c]));
    globalThis.colPreface = () => null;
    globalThis.colLetterArr = (col) => ITEMS[col.volKey] || [];
    localStorage.removeItem('vot-audio-pos');
    Object.defineProperty(window.navigator, 'onLine', { configurable: true, get: () => true });
    Object.defineProperty(window.navigator, 'vendor', { configurable: true, value: 'Google Inc.' });   // jsdom calls itself Apple's, where an element needs a tap first
    window.AndroidBridge = { setAudioActive: vi.fn(), setAudioNowPlaying: vi.fn() };
    vi.resetModules();
    AudioPlayer = (await import('./audio-player.js')).AudioPlayer;
  });

  afterEach(() => {
    const arbiter = globalThis.__votAudioArbiter;
    if (typeof arbiter === 'function') document.removeEventListener('play', arbiter, true);
    for (const k of ['AUDIO_MANIFEST', 'COLLECTIONS', 'COL_BY_KEY', 'colPreface', 'colLetterArr', '__votAudioArbiter', 'Audio']) delete globalThis[k];
    delete window.AndroidBridge;
    delete window.navigator.vendor;
  });

  const urls = () => AudioPlayer.getState().queue.map((t) => t.url);
  const ended = () => el().dispatchEvent(new Event('ended'));
  /** Make the current track "fully buffered" and tick, the way _maybePrefetchNext is reached in the app. */
  function tickBuffered() {
    const e = el();
    e.duration = 100;
    e.buffered = { length: 1, end: () => 100 };
    e.currentTime = 6;   // past the 5-s persist floor, so the tick also writes the boot snapshot
    e.dispatchEvent(new Event('timeupdate'));
  }

  describe('w-audio-continue — the queue is the site order, one unit ahead', () => {
    it('when a collection\'s LAST track starts, the next carded collection is already in the queue and the warmer points at its first track', () => {
      AudioPlayer.playCollection({ volKey: 'vol1', items: ITEMS.vol1, collectionLabel: 'Volume One', startId: 'letter-c' });
      // Letter C is vol1's last recording, so this start IS the last track's start.
      expect(urls()).toEqual([URL_OF('idC'), URL_OF('idSolo')]);
      tickBuffered();
      expect(warmer() && warmer().src, 'the pre-warm window sees across the boundary').toBe(URL_OF('idSolo'));
      // During the last track the desk still describes Volume One.
      expect(AudioPlayer.getState().sourceMode).toBe('collection');
      expect(JSON.parse(localStorage.getItem('vot-audio-pos')).volKey).toBe('vol1');
    });

    it('ended on the last track starts the next collection\'s first track inside the same task, on the same element, and the source moves', () => {
      AudioPlayer.playCollection({ volKey: 'vol1', items: ITEMS.vol1, collectionLabel: 'Volume One', startId: 'letter-c' });
      const e = el();
      ended();
      expect(e.src, 'src assigned synchronously in the ended handler').toBe(URL_OF('idSolo'));
      expect(FakeAudio.all.filter((a) => a.srcHistory.some((u) => u === URL_OF('idSolo') && a === e)).length).toBe(1);
      expect(e.paused).toBe(false);
      const s = AudioPlayer.getState();
      expect(s.status).not.toBe('idle');
      expect(s.qi).toBe(1);
      // The crossing moved the descriptor: a restart now rebuilds VOLUME TWO around the saved track.
      const snap = JSON.parse(localStorage.getItem('vot-audio-pos'));
      expect(snap.volKey).toBe('vol2');
      expect(snap.key).toBe('vol2:solo');
      expect(snap.startKey).toBeFalsy();
      expect(s.queue[s.qi].sub).toBe('Volume Two');
    });

    it('a range-compilation run (WTLB Part N) extends into the next carded collection when its LAST part starts (2026-09-20)', () => {
      globalThis.AUDIO_SECTIONS = { vol1: [['Part 1 · Intro–19', 'idPart1', 'V'], ['Part 2 · 20–39', 'idPart2', 'V']] };
      try {
        AudioPlayer.playSection('vol1', 1, 'Volume One');       // Part 2 is the last part: this start IS the last track's start
        expect(urls()).toEqual([URL_OF('idPart2'), URL_OF('idSolo')]);
        expect(AudioPlayer.getState().queue[0].key).toBe(null);  // the section keeps its one-file identity
        ended();
        expect(el().src).toBe(URL_OF('idSolo'));                 // site order: Volume Two's first recording
      } finally { delete globalThis.AUDIO_SECTIONS; }
    });

    /** Restart the app on the saved snapshot (a fresh module graph reads it), tap Play, and let the rebuild run. */
    async function restartAndPlay() {
      FakeAudio.all = [];
      vi.resetModules();
      AudioPlayer = (await import('./audio-player.js')).AudioPlayer;
      AudioPlayer.toggle();
      await new Promise((r) => setTimeout(r, 20));
    }

    for (const [how, back] of [
      ['Prev', () => AudioPlayer.prev()],
      ['a queue tap', () => AudioPlayer.playAt(1)],
    ]) {
      it(`a compilation run that crossed into the next collection and came back by ${how} resumes THAT part after a restart (sweep v7 follow-up)`, async () => {
        globalThis.AUDIO_SECTIONS = { vol1: [['Part 1 · Intro–19', 'idPart1', 'V'], ['Part 2 · 20–39', 'idPart2', 'V']] };
        try {
          AudioPlayer.playSection('vol1', 0, 'Volume One');
          ended();                                                // → Part 2, the last part: Volume Two is appended
          ended();                                                // → Volume Two's Solo: the run crossed
          expect(el().src).toBe(URL_OF('idSolo'));
          expect(AudioPlayer.getState().sourceMode).toBe('collection');
          back();                                                 // back across the seam to Part 2
          expect(el().src).toBe(URL_OF('idPart2'));
          const modeBack = AudioPlayer.getState().sourceMode;
          tickBuffered();                                         // 0:06 into Part 2, snapshot written
          const snap = JSON.parse(localStorage.getItem('vot-audio-pos'));
          await restartAndPlay();
          expect(el().src, 'Play resumes the part the bar shows').toBe(URL_OF('idPart2'));
          expect(AudioPlayer.getState().time).toBe(6);
          // Part 2 belongs to the compilation run again, so the descriptor named the section, not Volume Two.
          expect(modeBack).toBe('section');
          expect(snap).toMatchObject({ mode: 'section', volKey: 'vol1', qi: 1, track: { url: URL_OF('idPart2') } });
        } finally { delete globalThis.AUDIO_SECTIONS; }
      });
    }
  });

  /* s31.1 (idea sweep 2026-10-22): removing or moving one upcoming track turned the run into a custom queue, which
     the site order refused, so listen-through stopped at the edited collection's end. An edited run now keeps the
     collection it belongs to and goes on into the next one; only Clear upcoming ends it. */
  describe('s31.1 — an up-next edit keeps the site order', () => {
    it('a collection run with one upcoming track removed still goes on into the next collection', () => {
      AudioPlayer.playCollection({ volKey: 'vol1', items: ITEMS.vol1, collectionLabel: 'Volume One' });
      expect(urls()).toEqual([URL_OF('idA1'), URL_OF('idA2'), URL_OF('idC')]);
      expect(AudioPlayer.removeUpcoming(1)).toBe(true);           // Letter A, Part 2
      expect(AudioPlayer.getState().sourceMode).toBe('custom');   // still the fact a voice switch warns about
      ended();                                                     // Letter C, the edited run's last track
      expect(el().src).toBe(URL_OF('idC'));
      expect(urls()).toEqual([URL_OF('idA1'), URL_OF('idC'), URL_OF('idSolo')]);
      ended();
      expect(el().src).toBe(URL_OF('idSolo'));
      const s = AudioPlayer.getState();
      expect(s.status).not.toBe('idle');
      expect(s.sourceMode).toBe('collection');                    // the crossing hands the run to Volume Two
      expect(JSON.parse(localStorage.getItem('vot-audio-pos')).volKey).toBe('vol2');
    });

    it('a letter of his own dragged to the end: after it the run goes on where it would have, under its own name', () => {
      const own = AudioPlayer.playbackTracks('vol3', ITEMS.vol3[0], 'Volume Three')[0];
      AudioPlayer.playCollection({ volKey: 'vol1', items: ITEMS.vol1, collectionLabel: 'Volume One' });
      AudioPlayer.addToQueue(own);                                // behind Letter A's two parts
      AudioPlayer.moveUpcoming(2, 3);
      AudioPlayer.playAt(3);
      expect(urls().slice(3)).toEqual([URL_OF('idLast'), URL_OF('idSolo')]);   // Volume Two, and not what follows his letter
      expect(AudioPlayer.getState().queue[4].sub).toBe('Volume Two');
    });
  });
});

describe('Listen from these words', () => {
  let body;
  const selectAt = (node, offset) => {
    const sel = document.getSelection();
    sel.removeAllRanges();
    const r = document.createRange();
    r.setStart(node, offset);
    r.setEnd(node, Math.min(node.length || 0, offset + 4));
    sel.addRange(r);
    return sel;
  };

  beforeEach(() => {
    body = document.createElement('div');
    body.innerHTML = '<p data-hl-key="letter:x:0">First block.</p><p data-hl-key="letter:x:1">Second <em>block</em> text here.</p><p>No key.</p>';
    document.body.appendChild(body);
    globalThis.__votListenFrom = { has: vi.fn((k) => k.startsWith('letter:x:')), start: vi.fn(() => true) };
  });
  afterEach(() => {
    body.remove();
    delete globalThis.__votListenFrom;
    document.getSelection().removeAllRanges();
  });

  describe('listenFromTarget / startListenFrom', () => {
    it('names the block and the offset of the selection start in its text', () => {
      const em = body.querySelector('em').firstChild;              // "block" inside block 1, after "Second "
      const t = listenFromTarget(selectAt(em, 2));
      expect(t).toEqual({ hlKey: 'letter:x:1', offset: 'Second '.length + 2 });
    });

    it('a selection begun on words with no voice listens from the first covered block that has one', () => {
      globalThis.__votListenFrom.has = vi.fn((k) => k === 'letter:x:1');
      const r = document.createRange();
      r.setStart(body.querySelector('p').firstChild, 3);           // in block 0, which the pane does not time
      r.setEnd(body.querySelector('em').firstChild, 2);
      expect(listenFromTarget(r)).toEqual({ hlKey: 'letter:x:1', offset: 0 });
    });
  });
});

describe("a compilation's sections", () => {
  const DATA = resolve(dirname(fileURLToPath(import.meta.url)), '..', 'data');
  const load = (file, expr) => { const ctx = {}; runInNewContext(readFileSync(resolve(DATA, file), 'utf8') + ';this.X=' + expr + ';', ctx); return ctx.X; };
  const SECTIONS = load('audio-manifest.js', 'AUDIO_SECTIONS');
  const SYNC = load('audio-sync-sections.js', 'AUDIO_SYNC_SECTIONS');
  const ENTRIES = { wtlb1: load('wtlb-one.js', 'WTLB_ONE'), wtlb2: load('wtlb-two.js', 'WTLB_TWO') };
  const entriesOf = (vk) => ENTRIES[vk] || null;
  const labels = (secs) => secs.map((s) => s[0]);

  describe('relabelOrNull — a compilation names the entries its file reads', () => {
    it('Part Two: each section is labelled from its synced rows, contiguous to the last entry', () => {
      const out = relabelOrNull(SECTIONS.wtlb2, SYNC, entriesOf);
      expect(labels(out)).toEqual([
        'Section 1 · Intro–30', 'Section 2 · 31–58', 'Section 3 · 59–86', 'Section 4 · 87–114',
        'Section 5 · 115–142', 'Section 6 · 143–172', 'Section 7 · 173–' + ENTRIES.wtlb2[ENTRIES.wtlb2.length - 1].num,
      ]);
      // The file ids and readers are untouched: only the words change.
      expect(out.map((s) => s.slice(1))).toEqual(SECTIONS.wtlb2.map((s) => s.slice(1)));
    });
  });
});
