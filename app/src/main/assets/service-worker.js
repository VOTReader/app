/**
 * VOTReader Service Worker
 *
 * Cache strategy:
 *   CORE_CACHE (versioned) — critical-path assets cached on install.
 *     Cleared and rebuilt on every version bump.
 *   CORPUS_CACHE (stable) — lazy-loaded corpus bundles cached on first fetch.
 *     NOT cleared on version bump (corpus data rarely changes).
 *     Only cleared when CORPUS_VERSION changes.
 *   SONGS_CACHE (unversioned) — the Songs of the Letters catalog, covers and
 *     lyrics, stale-while-revalidate. The song mp3 shards are never cached here.
 *   OFFLINE_AUDIO_CACHE (unversioned, the reader's own) — recordings saved for
 *     offline on the web (cf1). Written by the page (utils/offline-audio-web.js),
 *     only read here; no deploy ever deletes it.
 *
 * Update lifecycle (fully automatic):
 *   A new SW installs and takes over at once (Corbin 2026-11-20: nothing makes
 *   an update wait; takeOver below). activate claims every open page,
 *   'controllerchange' fires in sw-register.js, and each page reloads onto the
 *   new build; only that reload waits, while a note, voice memo or backup is
 *   open (update-hold.js). If skipWaiting fails, the build waits and a page
 *   asks with SKIP_WAITING. From 2026-10-23 to 11-20 (up1) a new build waited.
 *
 * STALE-CACHE RESILIENCE — two layers, because a fresh cache KEY does not prove
 * fresh BYTES:
 *
 *   1. Every precache fetch goes out as `cache: 'reload'` (see freshReq). A plain
 *      cache.add() may satisfy itself from the browser's HTTP cache, so a
 *      brand-new vot-core-<newhash> bucket could be filled with the PREVIOUS
 *      deploy's bytes and pinned there — nothing invalidates that bucket until the
 *      NEXT version bump, and coreFirst never revalidates. Asset URLs here are
 *      unhashed (./dist/bundle-a.js) and GitHub Pages serves them with a max-age,
 *      so this is a real failure mode, not a theoretical one.
 *
 *   2. `cache: 'reload'` only governs the LOCAL HTTP cache; it has no authority
 *      over the shared CDN in front of Pages (measured: Fastly serves X-Cache HIT
 *      even when the request carries Cache-Control: no-cache, and it strips the
 *      query string from its cache key, so query-string busting cannot work here
 *      either — only a new PATH or byte verification can). What closes the gap is
 *      ASSET_INTEGRITY: install verifies every CORE text asset against a
 *      sha256 generated from the same files that produced CACHE_VERSION, and
 *      REFUSES to install a build whose bytes disagree. See the block comment on
 *      ASSET_INTEGRITY for why that beats content-hashed filenames here.
 *
 * Pages does purge its edge atomically on publish (measured: every asset returns
 * age=0 / x-cache: MISS sharing one deploy-stamped ETag prefix), so layer 2 is
 * defence for the instant around a purge — and for truncated or rewritten
 * responses, which no URL scheme can detect.
 */

const CACHE_VERSION = 'v1.0.2-277dcc8926';
const CORPUS_VERSION = 'c96'; // c95->c96 (2026-12-30): audio re-upload watch -- OFV.064_Amplified (changed, TTS Benjamin): Drive bytes re-mirrored to audio-v1 (every replaced asset's old bytes archived under D:\VOT-Archive\_superseded, digest-verified), timings re-cut, gates green (plan plan-2026-12-30-232250-10LuhWyi.json). // PREVIOUS c94->c95 (2026-12-30): The Scriptures of Truth, Matthew 26: Timothy's new recording of 2026-12-30 (26:27 has its words "Drink from it, all of you"; 2 s longer), re-mirrored to audio-v1 under the same name (old bytes archived under D:\VOT-Archive\_superseded, digest-verified), its length and its read-along timing; the timing of chapters 1, 2, 3, 4, 8, 9, 10 and 23 made again against today's text (recordings unchanged). // PREVIOUS c93->c94 (2026-12-29): audio re-upload watch -- OFV.064_Amplified (new, TTS Benjamin): Drive bytes re-mirrored to audio-v1 (every replaced asset's old bytes archived under D:\VOT-Archive\_superseded, digest-verified), timings re-cut, gates green (plan plan-2026-12-29-212133-go.json). // PREVIOUS c92->c93 (2026-12-30): new from the website: “Amplified”; its edits to “Chosen by God”, “Honor Not the Day of the Dead... Honor God”, “Wisdom Regarding Those Who Killed The Messiah, Who Is Called Christ”, “Death and Awakening”, “Duty”, “Know That Which Has Been Poured Out, The Word of God”, “Run from the Forest and Loose All That Binds You”, “Seek The Lord and He Will Open The Way”, “To Whom Does The Kingdom of Heaven Belong”, “Be Baptized in The Living Waters of Spirit and Truth”, “Clothed with The Presence of God”, “Watch”, “The Seventh Day”, “The Holy Spirit”, “Hearts Changed”, “To the Church Who Dwells in the Midst Of and Sits Upon Seven Hills”, “The Sower Has Sown, Yet the Seeds Have Fallen Among Thorns and Stony Places”, “The Last Trump”, “The Mountains Shall Crumble and Fall Upon the Desolate”, “Woe to the Captives of This World”, “Desolations Are Determined”, “Culmination”, “The Truth Absolute”, “Stricken”, “Awake, All You Churches of Men”, “To the Church Which Bears the Name, Jehovah”, “Chosen Vessels”, “Blessed Are Those Who Overcome for My Name’s Sake”, “Integrity with All Trust”, “The Cups of the Thirsty”, “Evil Blotted Out, Righteousness Reigns”, “I Search the Hearts and Minds”, “Feed My Sheep”, “Wholly of The Lord”, “Come to Me; No More Time to Tarry”, “Discernment”, “Choose Me”, “Obey God”, “Walking in the Footsteps of The Messiah’s Passion”, “Wisdom”, “Workers in the Field of The Lord’s Harvest”, “That Which Is Not of Me Is against Me, and Comes from the Evil One, Says The Lord”, “Be Instant In and Out of Season”, “A Faithful Witness”, “A Bruised Reed Swaying in the Wind”, “The Measuring Line”, “Breaking Through the Lines”, “Those Who Are Mine Shall Never Be Cast Off”, “Death unto Life”, “Women in Mourning”, “Trees of the Field”, “Blessed by The Word of God”, “Mindful”, “Do Not Look Back; Escape to The Father’s House”, “Tear Down Every Whitewashed Wall of Abomination”, “Deplorable Traditions”, “As It Was in the Days of Noah, So Shall the Coming of The Son of Man Be”, “A Shout and a Trumpet”, “False Miracles and Lies, Deceived and Ignorant People”, “I AM HE”, “Pangs”, “Deliverance”, “Delight in the Ways of The Lord”, “The One Worthy of All Praise”, “God of the Living”, “A Just God and A Savior”, “What Is Man”, “Narrow Vision”, “Full Circle”, “Blessed Hope”, “A Perverse Nation”, “The Pomp of the Nations Shall Cease”, “A Heavy Stone, a Bitter Burden”, “Without Condition”, “To the Nation Once Called of Itself “Under God””, “Salvation Is Given and Must Be Received; Once Received, Forever Shall It Belong to the Redeemed”, “The Prophets Are Sent Out, True and False; the High-Minded Abased, the Lowly Uplifted... The Great and Terrible Day of The Lord Is Near, and Who Shall Stand”, “A Day of Thick Clouds and Darkness, Bitter Sorrows... The Day of Deliverance and Judgment, The Day of The Lord”, “Recompense”, “Thus Says The Lord to the United States, and to All the Churches of Men Which Dwell Within Its Borders”, “Grace and The Law”, “The Voice of Truth”, “Let All in the Earth Be Brought into Deep and Profound Silence”, “Thus Says The Lord against the United States: You Have Hastened the Day”, “Woe to the Megachurches of Men”, “REPENT”, “Recompense, Wrath and Glory”, “Thus Says The Lord to the Churches of Men, and to All Their Self-Appointed Apostles, Prophets and Preachers”, “Sons of The Kingdom, Witnesses in the Day”, “Churches of Men, Hear The Word of The Lord”, “Roaring Lions”, “As I Am, So Shall It Be with Those I Am Sending... The Mystery of God Revealed to the Chosen”, “The Word of My Mouth”, “Warn Them from Me, Says The Lord”, “I Can Wait No Longer”, “The Voice of The Almighty God”, “I Alone Sit as Judge, Says The Lord”, “Lost Sheep”, “Thus Declares The Lord Against the Nation Once Called of Itself “Under God””, “Blow the Trumpet, Sound the Alarm”, “The Holy One of Israel Is Coming Down”, “The Lord Gives; Behold, The Lord Also Takes Away”, “I Will Defend My People, Israel”, “Vengeance Is Mine, I Shall Repay”, “The Diviners Divine False Visions, the Prophets Prophesy Lies, and Every Dreamer Shares Deceptive Dreams Brought Forth from Their Own Imagination”, “Depart from Me”, “Captive Children (a Lamentation)”, “Proclaim The Name of The Lord”, “Dividing the Spoils”, “I Am Calling You Out! (Part 1)”, “I Am Calling You Out! (Part 2)... Come Out of the Churches of Men and I Will Receive You! Says The Lord”, “The Last Trumpet Before The Time”, “You Have Entered In”, “Blood Pours Down”, “The Glory of Men Must Die”, “Trust in God Alone”, “The Fire Is Kindled”, “The Breach”, “Wrath and Recompense”, “The Generation of Wrath”, “Spiritual Famine”, “REVOKED”, “ABASEMENT”, “EVERY IDLE WORD”, “The Hypocrite’s Portion”, “Generation’s End”, “Enemies of The Lord, Come Forth”, “Shiloh”, “THE CUP OF THE WRATH OF MY FURY IS COME TO THE FULL”, “Far Removed”, “A New and Terrible Thing”, “Judgment and Woe”, “Seek The Light Only”, “All Things Were Ordained from the Beginning; No Other Name Is Given By Which You Must Be Saved”, “Discord”, “All Things Fulfilled and Restored in The Kingdom”, “A Stone of Stumbling”, “As You Have Received, So Shall You Give”, “Obedience”, “Make Your Decision”, “Witnesses for My Name and My Glory, Trumpeters of My Coming”, “A Spectacle For My Name’s Sake”, “A Trying of Your Trust, a Testing of Your Resolve... Your Faith Revealed”, “Stand Fast”, “To Be Set Apart”, “A Wise Servant and the Line”, “Fixed”, “Keeping the Wolves at Bay”, “I Know My Sheep”, “Watchmen”, “Trust Comes by Service and Sacrifice”, “The Heart of the Matter”, “True Repentance”, “Ears to Hear”, “My Words are Pure”, “The Valley of Discontent”, “In One Accord”, “Offerings”, “The Sabbath Was Made for Man, and Not Man for The Sabbath”, “Deplorable”, “By Order of Magnitude”, “Together in One Place”, “Intrinsically and Intimately Intertwined”, “Without Compromise”, “The Shadow of The Almighty”, “The Origin of Life”, “YahuShua HaMashiach Is King”, “My Redeemer Lives”, “Fear God, and Put All Your Trust in The Holy One”, “The Unending Fountain”, “One Lord, One God, One Savior”, “Introduction”, “YAHUWAH Is One; And His Word, One”, “The True Jew”, “Believing without Seeing”, “The Holy Flame”, “Anathema”, “Pure Love”, “Eternity with The Lord”, “The Feasts of The Lord”, “Beyond Question”, “The Song of The Lamb”, “The True Church”, “The Volumes of Truth”, “No Walls”, “The Water of Siloam”, “Every Heart Laid Bare”, “ONE”, “A Continual Washing”, “Reborn”, “The Perfect Lamb”, “True Wisdom”, “The First Harvest”, “The Spirit of God”, “Daily Bread”, “True Knowledge”, “Blessed Be The Name”, “Service and Sacrifice”, “The Perfect Sacrifice”, “Search Not in the World”, “Ingress”, “Restored”, “Cast Down”, “The Joy of The Lord”, “The Lord Your Righteousness”, “Maranatha”, “Open Your Eyes to The Truth”, “Tipping Point”. Every bump's full note: HISTORY.md, "CORPUS_VERSION changelog".
// lw-engine-22b: a hash of this whole file with this line blanked (tools/sync-sw-version.js writes it). CACHE_VERSION
// hashes only the core assets, so a publish that changes only this worker's code, the corpus or a generated map keeps
// it; a refused build is remembered by BUILD_KEY so any such publish is tried at once.
const WORKER_FINGERPRINT = 'add15ec4d75d';
const BUILD_KEY = CACHE_VERSION + '/' + CORPUS_VERSION + '/' + WORKER_FINGERPRINT;

const CORE_CACHE = `vot-core-${CACHE_VERSION}`;
const CORPUS_CACHE = `vot-corpus-${CORPUS_VERSION}`;

const CORE_ASSETS = [
  './',
  './index.html',
  './dist/app.min.css',
  './manifest.json',
  './dist/bundle-a.js',
  './dist/bundle-b.js',
  './dist/bundle-c.js',
  './dist/bundle-d.js',
  // The search worker (sr9, 2026-10-14): reads the warm index and runs the meaning model off the page's
  // thread. Not CRITICAL: without it search does the same work on the page (worker-client.js).
  './dist/bundle-w.js',
  // The search's substitution lexicon (search200 B7, engine.js setAlignLexiconSource; ~180 KB, ~67 KB
  // gzipped): fetched beside the index, verified against ASSET_INTEGRITY like the code. Not CRITICAL:
  // without it a quote with a word traded for another is aligned as before, the rest of search alike.
  './search-lexicon.json',
  // Every verse's KJV wording, for the search (search200 fix1 "ed", engine.js setKjvTwinSource; ~1.6 MB, ~955 KB
  // gzipped): fetched beside the index, verified against ASSET_INTEGRITY. Not CRITICAL: without it a verse is
  // searched in the reader's edition alone, the rest of search alike.
  './search-kjv-twin.json',
  // What readers type for what the texts say (engine.js setReaderWordsSource): read when Search opens. Not CRITICAL:
  // without it a search has no synonyms or named passages, the rest of it alike.
  './search-words.json',
  // Which verses matter most (engine.js setWorthSource), alike: without it a topic's verses come in the words' order.
  './search-worth.json',
  // Where a poem's lines begin, edition by edition (VerseLines.jsx, tools/gen-verse-lines.mjs; 1-32 KB gzipped each):
  // all of them, so an edition kept on the device has its lines there too. Not CRITICAL: without one its verses are
  // paragraphs, word for word the same. The build writes them, as index.html's list of translations has them.
  // ── BEGIN GENERATED: lines-<translation>.json (tools/sync-sw-version.js) ──
  './lines-nkjv.json',
  './lines-web.json',
  './lines-bsb.json',
  './lines-net.json',
  './lines-hnv.json',
  './lines-kjv.json',
  './lines-gnv.json',
  './lines-asv.json',
  './lines-lsv.json',
  './lines-ylt.json',
  './lines-ebr.json',
  './lines-rvr.json',
  './lines-lxx.json',
  // ── END GENERATED: lines-<translation>.json ──
  // The screens bundles e-h and their four screens-*.min.css sheets were
  // lazy and precached best-effort here until lz1 (2026-10-13); their code is
  // in bundle-d and their rules in app.min.css again, both CRITICAL below, so
  // a screen can no longer be missing offline while the shell boots.
  // U18: react.min.js / react-dom.min.js are NOT listed — they are
  // CONCATENATED into bundle-a.js (build.py) and never loaded standalone, so
  // precaching them was pure double-caching + extra install-failure surface
  // (addAll is all-or-nothing). search-data.js is in the same position for the
  // same reason: it is bundled into bundle-d.js, never fetched on its own.
  // The interface face (12-22): every name, label and button is set in it, so it installs with the shell (CRITICAL below).
  './fonts/reading/source-serif-4-latin-wght-normal.woff2',
  './fonts/reading/source-serif-4-latin-wght-italic.woff2',
  './fonts/eb-garamond-latin-wght-normal.woff2',
  './fonts/eb-garamond-latin-wght-italic.woff2',
  './fonts/vot-glyphs.woff2', // the UI's symbols for every family (tools/gen-vot-glyphs.py)
  // (The other Reading Fonts are NOT here: fonts/reading/ lives in the STABLE
  //  corpus cache — see READING_FONT_PRECACHE — so an app-version bump
  //  doesn't re-download ~1.7 MB of never-changing font files.)
  './icons/icon-192.png',
  './icons/icon-512.png',
  './icons/icon-192-maskable.png',
  './icons/icon-512-maskable.png',
  // P4pwa: the <head> apple-touch-icon (180) + favicons (32/16) were referenced
  // but NOT precached → 503 offline AND outside the content-hash (editing them
  // wouldn't bump CACHE_VERSION). Best-effort (not in CRITICAL_ASSETS).
  './icons/icon-180.png',
  './icons/icon-32.png',
  './icons/icon-16.png',
  './garden-cover.jpg',   // the Garden's page in the reading order (ui/screens/GardenDoor.jsx)
  // Its pages small (its pages sheet, and a page's place until the photograph comes: ~1.2 MB once, then carried from
  // version to version) and the letters their words are from.
  './garden-pages.json',
  './garden-small-1.webp',
  './garden-small-2.webp',
  './garden-small-3.webp',
  './garden-small-4.webp',
  './garden-small-5.webp',
  './garden-small-6.webp',
  './garden-small-7.webp',
  './garden-small-8.webp',
  './garden-small-9.webp',
  './study-cover-mtam.jpg',
  './study-cover-lamb.jpg',
  './study-title-part-one-title.jpg',
  './study-title-part-two-title.jpg',
  './study-title-part-three-title.jpg',
  './study-chart-chronology.jpg',
  // 2026-08-09: the seven Lamb of God narrative illustrations (owner call —
  // restored from the study PDF; study-image blocks in lamb-of-god ch3-ch12).
  './study-lamb-supper.jpg',
  './study-lamb-gethsemane.jpg',
  './study-lamb-thorns.jpg',
  './study-lamb-crucifixion.jpg',
  './study-lamb-burial.jpg',
  './study-lamb-resurrection.jpg',
  './study-lamb-emmaus.jpg',
  // 2026-10-19 (aogcg phase 1a): the three images Answers Only God Can Give
  // shows, vendored from the site capture (media sidecars of kind 'image' in
  // src/data/answers-meta.js): the chronology chart (Regarding the Holy Days
  // of God), Man's Holidays vs God's Holy Days (Holy Days and Regarding the
  // Holidays of Men) and the Main Page banner. Best-effort like the others.
  './answers-chart-chronology.jpg',
  './answers-holidays-vs-holy-days.jpg',
  './answers-banner.jpg',
  './offline.html',
];

// P2pwa: the CRITICAL shell — the directory index, index.html, the minified
// CSS, the four eager bundles and the interface face's two files (12-22: the
// installed app must never open in another face, first run and offline
// included). A partial boot is useless, so these stay all-or-nothing on
// install. Everything ELSE in CORE_ASSETS (the other fonts, icons,
// images, offline page) caches best-effort: a single 404 there
// must NOT abort the install, or the SW never reaches 'installed' → the
// update-available prompt never fires → the client is silently pinned to the
// old version. (Keep this subset of the CORE_ASSETS literal above.)
const CRITICAL_ASSETS = new Set([
  './',
  './index.html',
  './dist/app.min.css',
  './dist/bundle-a.js',
  './dist/bundle-b.js',
  './dist/bundle-c.js',
  './dist/bundle-d.js',
  './fonts/reading/source-serif-4-latin-wght-normal.woff2',
  './fonts/reading/source-serif-4-latin-wght-italic.woff2',
]);

const CORPUS_BUNDLES = new Set([
  'bundle-a-bible.js',
  'bundle-a-matthew.js',
  'bundle-a-vot.js',
]);

// Lazy corpus bundles pre-cached on install so the WHOLE reader works
// offline — not just the sections a user happened to open while online.
// Relative to scope; resolves identically to the page's lazy-loader
// script.src so the cached entry is hit on later offline loads.
const CORPUS_PRECACHE = [
  './dist/bundle-a-bible.js',
  './dist/bundle-a-matthew.js',
  './dist/bundle-a-vot.js',
  // SW1: Bible Studies is raw-injected as src/data/bible-studies.js (not a dist
  // bundle), so the reader's "works fully offline" promise used to miss it.
  // Precache it into the stable corpus cache. (The 7 alt-translation
  // bible-<code>.js are ~32 MB total — too much to precache — so they
  // cache-on-use via corpusFirst when the user actually opens one.)
  './src/data/bible-studies.js',
  // The Scripture Web graph asset (2026-08-10) — raw-injected the same way,
  // ~2.5 MB of delta-encoded cross-reference arrays that change only when the
  // vendored dataset is refreshed. Stable corpus cache, never re-downloaded on
  // an app-version bump.
  './src/data/scripture-web-data.js',
  // Search's "Letters that cite" row (FEAT1, 2026-11-11): the graph's own citation rows, ~119 KB, written
  // with it by gen-scripture-web.mjs; injected the first time a Bible reference result shows. Joined by
  // --rebaseline like answers.js (a new file changes no byte a client holds); a later edit is a bump.
  './src/data/verse-cites.js',
  // A verse's "Related verses" (2026-12-22), ~724 KB, written in the same run: injected the first time a reader asks.
  // Joined by --rebaseline as verse-cites.js did; a later edit is a bump.
  './src/data/verse-related.js',
  // Answers Only God Can Give (2026-09-22) — raw-injected by
  // utils/sync-loaders.js the first time a reader opens Answers, ~2.5 MB of
  // topic pages. Precached like Bible Studies: Answers is a Home card, and a
  // reader offline on the day they first open it should still get it. It
  // joined at c61 by --rebaseline, not a bump: a NEW file changes no byte a
  // client holds, and install() skips every entry the bucket already has, so
  // clients fetch only this file. Any later EDIT to it is a bump.
  './src/data/answers.js',
  // The Answers sidecars (c72, 2026-10-19): what the site shows beyond the
  // words (sections, links, media, attributions...), keyed by entry id and
  // raw-injected by utils/sync-loaders.js loadAnswersMeta. Precached beside
  // answers.js so an offline reader gets both halves of a topic page.
  './src/data/answers-meta.js',
];

// Reading Fonts (2026-07-31) — all vendored locally, @font-face'd in
// app.css, served corpusFirst from the STABLE corpus cache: they never
// change, so they must not be re-downloaded on every app-version bump
// like CORE assets are. Precached best-effort + skip-if-present on
// install (same discipline as CORPUS_PRECACHE) so EVERY font choice
// works offline, not just ones the user tried while online. Keep in
// sync with fonts/reading/ (tools/gen-reading-fonts.mjs prints this
// list; reading-fonts.test.js gates registry ↔ disk ↔ app.css).
const READING_FONT_PRECACHE = [
  './fonts/reading/cormorant-garamond-latin-400-normal.woff2',
  './fonts/reading/cormorant-garamond-latin-700-normal.woff2',
  './fonts/reading/cormorant-garamond-latin-400-italic.woff2',
  './fonts/reading/cardo-latin-400-normal.woff2',
  './fonts/reading/cardo-latin-700-normal.woff2',
  './fonts/reading/cardo-latin-400-italic.woff2',
  './fonts/reading/gentium-book-plus-latin-400-normal.woff2',
  './fonts/reading/gentium-book-plus-latin-700-normal.woff2',
  './fonts/reading/gentium-book-plus-latin-400-italic.woff2',
  './fonts/reading/gentium-book-plus-latin-700-italic.woff2',
  './fonts/reading/rosarivo-latin-400-normal.woff2',
  './fonts/reading/rosarivo-latin-400-italic.woff2',
  './fonts/reading/crimson-pro-latin-wght-normal.woff2',
  './fonts/reading/crimson-pro-latin-wght-italic.woff2',
  './fonts/reading/sorts-mill-goudy-latin-400-normal.woff2',
  './fonts/reading/sorts-mill-goudy-latin-400-italic.woff2',
  './fonts/reading/old-standard-tt-latin-400-normal.woff2',
  './fonts/reading/old-standard-tt-latin-700-normal.woff2',
  './fonts/reading/old-standard-tt-latin-400-italic.woff2',
  './fonts/reading/im-fell-english-latin-400-normal.woff2',
  './fonts/reading/im-fell-english-latin-400-italic.woff2',
  './fonts/reading/libre-baskerville-latin-400-normal.woff2',
  './fonts/reading/libre-baskerville-latin-700-normal.woff2',
  './fonts/reading/libre-baskerville-latin-400-italic.woff2',
  './fonts/reading/lora-latin-wght-normal.woff2',
  './fonts/reading/lora-latin-wght-italic.woff2',
  './fonts/reading/literata-latin-wght-normal.woff2',
  './fonts/reading/literata-latin-wght-italic.woff2',
  './fonts/reading/merriweather-latin-400-normal.woff2',
  './fonts/reading/merriweather-latin-700-normal.woff2',
  './fonts/reading/merriweather-latin-400-italic.woff2',
  './fonts/reading/gelasio-latin-400-normal.woff2',
  './fonts/reading/gelasio-latin-700-normal.woff2',
  './fonts/reading/gelasio-latin-400-italic.woff2',
  './fonts/reading/gelasio-latin-700-italic.woff2',
  './fonts/reading/source-serif-4-latin-wght-normal.woff2',
  './fonts/reading/source-serif-4-latin-wght-italic.woff2',
  './fonts/reading/noto-serif-latin-wght-normal.woff2',
  './fonts/reading/noto-serif-latin-wght-italic.woff2',
  './fonts/reading/spectral-latin-400-normal.woff2',
  './fonts/reading/spectral-latin-600-normal.woff2',
  './fonts/reading/spectral-latin-400-italic.woff2',
  './fonts/reading/vollkorn-latin-wght-normal.woff2',
  './fonts/reading/vollkorn-latin-wght-italic.woff2',
  './fonts/reading/alegreya-latin-wght-normal.woff2',
  './fonts/reading/alegreya-latin-wght-italic.woff2',
  './fonts/reading/bitter-latin-wght-normal.woff2',
  './fonts/reading/bitter-latin-wght-italic.woff2',
  './fonts/reading/neuton-latin-400-normal.woff2',
  './fonts/reading/neuton-latin-700-normal.woff2',
  './fonts/reading/neuton-latin-400-italic.woff2',
  './fonts/reading/playfair-display-latin-wght-normal.woff2',
  './fonts/reading/playfair-display-latin-wght-italic.woff2',
  './fonts/reading/atkinson-hyperlegible-latin-400-normal.woff2',
  './fonts/reading/atkinson-hyperlegible-latin-700-normal.woff2',
  './fonts/reading/atkinson-hyperlegible-latin-400-italic.woff2',
  './fonts/reading/atkinson-hyperlegible-latin-700-italic.woff2',
  './fonts/reading/lexend-latin-wght-normal.woff2',
];

// ── Install: pre-cache critical shell + full corpus ─────────────

// Force every precache fetch past the browser's HTTP cache. `reload` still
// WRITES the fresh response back into the HTTP cache, so this costs one
// revalidation-free fetch per asset on a version bump — the same bytes we
// were going to download anyway — and buys the guarantee that a new cache
// bucket holds new bytes. (Wrapping in a Request is the only way to set a
// cache mode on cache.add/addAll, which take no init.)
const freshReq = (url) => new Request(url, { cache: 'reload' });

// ONE EXCEPTION (12-22): the first install of all, for a file this build names a hash for. The page he is reading
// from has just downloaded these same files; asking the server for them again held the line for another megabyte
// while a slow phone was still waiting for its words. So the browser's own copy is looked at first, and it is kept
// only when its bytes are this build's (addVerified): any other goes the old way, past the cache. An update never
// looks there: its page is still the build before it.
const firstInstall = () => !(self.registration && self.registration.active);

/** The letters: with the shell, all a first install waits for (installCore). */
const LETTERS = './dist/bundle-a-vot.js';

/**
 * INTEGRITY-VERIFIED PRECACHE (2026-08-11).
 *
 * CACHE_VERSION busting the Cache-API key proves the KEY is new. It does not
 * prove the BYTES are. The one gap left after this session's measurements is a
 * service worker whose install straddles a deploy: GitHub Pages purges its edge
 * atomically (measured — every asset returns age=0 / x-cache: MISS sharing one
 * deploy-stamped ETag), so a mixed set is only reachable in the instant around
 * that purge. Reachable is not zero, and the consequence is the worst kind:
 * coreFirst is unconditional cache-first with no revalidation, so wrong bytes
 * committed to vot-core-<newhash> are pinned until the NEXT deploy.
 *
 * The alternative fix was content-hashed filenames, so a URL implies its bytes.
 * That is a permanent tax (committed dist/ churns a new name per build, orphans
 * need pruning, ~45 references across 11 files) to fix a one-time race, and it
 * only proves the URL is new — not that the response was not truncated or
 * rewritten in transit. Verifying the bytes is strictly stronger and local.
 *
 * ASSET_INTEGRITY below is GENERATED by tools/sync-sw-version.js from the same
 * files, read the same way, in the same loop that produces CACHE_VERSION — so the
 * expectation and the version cannot describe different builds.
 *
 * SCOPE, stated exactly, because an overclaim here is how a gap hides:
 *   COVERED — the CORE text assets (.js/.css/.html/.json) and the interface font, plus './' which borrows
 *     index.html's hash. './' is the document that BOOTS the app on every
 *     navigation to /app/ and was the one CRITICAL asset originally left
 *     unverified; sync-sw-version now fails the build if any CRITICAL asset has no
 *     hash, so that hole cannot reopen.
 *   NOT COVERED — the other fonts, icons and images (cosmetic if stale, and the bulk of the
 *     bytes), and the ~10 MB corpus: CORPUS_PRECACHE, the lazy corpus bundles and
 *     fonts/reading all live in the STABLE bucket that CACHE_VERSION has no
 *     authority over. Their staleness contract is CORPUS_VERSION, enforced by
 *     tools/check-corpus-version.js — which is also what covers them being pinned
 *     the LONGEST of anything here. Since W27 (2026-10-13) a corpus file is also
 *     kept only when its bytes match ASSET_REVISIONS (install, repair, cache-on-use),
 *     but a mismatch there only leaves it out: it never refuses the install.
 *
 * FAILURE DIRECTION IS THE POINT. On a mismatch we refetch once, and if it still
 * disagrees we THROW, which fails the install. The old service worker stays in
 * control, the reader keeps a working app, and the browser retries the update on
 * its next check. "Retry in an hour" replaces "pinned to broken bytes until the
 * next deploy". A permanent mismatch would mean the published bundles genuinely
 * disagree with the published SW — a broken deploy that SHOULD be refused, and
 * one the deploy's own committed-dist diff gate makes near-impossible.
 */
// ── BEGIN GENERATED: ASSET_INTEGRITY (tools/sync-sw-version.js) ──
const ASSET_INTEGRITY = {
  './': 'daef97f61ebd5e639460bda0174b545b58279c8342be70009733499f9ecc10cf',
  './dist/app.min.css': '920b4965dd9b633a22329162e7748de405261ddf5b3d00be203ff4507ec34dee',
  './dist/bundle-a.js': '08f2491b82005339ac23e82132d9b7d5fcf59d41df3ae0f8972c613ba750aeca',
  './dist/bundle-b.js': '239a2cb75fd9e8944b5ed7fa842482960331b6d843292de3059a6f38492c7fe9',
  './dist/bundle-c.js': 'a5692187dc391ede344b61651450e3038d40cd31595f598b9000c48b637e0d0e',
  './dist/bundle-d.js': '33e5ff881af5d5507334d9c87a8528f86bc28028ae643ae1ce22de06edf17522',
  './dist/bundle-w.js': '4ded94c3e020dafd57ac90bc4585d4ef219e374f2707049e07e1b717f90b3130',
  './fonts/reading/source-serif-4-latin-wght-italic.woff2': '68e834b9c19811c711a145be68f690a4441dc603811dcc38be284c72ef6080c5',
  './fonts/reading/source-serif-4-latin-wght-normal.woff2': 'a4788060054b8098f2e9ed76c38d8ae19ccbd19c7687c2f5ee3fbeecf4d8777b',
  './garden-pages.json': 'bbd1da8fda043eac15b8d780f31ab07827088eb7cac2bf518dcd65220cdb833c',
  './index.html': 'daef97f61ebd5e639460bda0174b545b58279c8342be70009733499f9ecc10cf',
  './lines-asv.json': 'dc4b612fb2302a177bdc0b199ad90d801c17bb58630932af3ebeceb5c6db139c',
  './lines-bsb.json': '3fdb6acfdc2b080b371c9c649622752f7a3d5bdf45e8e4a29905b48d348ff7d6',
  './lines-ebr.json': 'ff519415ac131c3bb0d15e2112d66daa47b728626c064460f1619e115d8faa61',
  './lines-gnv.json': '5910496b3a71a0898357079b743227b9643a439d4d68049bdf775daf3bf1a9d9',
  './lines-hnv.json': 'c1b5922b3e9cc96618a0639b7f0e6dc4f9535e6ce933b79ec192b9097d74ef67',
  './lines-kjv.json': '14b35ab179c493c7c616a8041e8200921bd853ebaa68de4527ca5a1d0574a4e3',
  './lines-lsv.json': '7708077d2d0f136e56c7435aae6a5c7b55e19129faa92074ea5ea2341be18c4d',
  './lines-lxx.json': 'e5460b30765514d6a22a74bff4126e09984d4a71c64ae54df008c6d9d60633d7',
  './lines-net.json': '3bead65fc29f86a0bd431e42d6d0270af5eb2831e67f971f2324dfa444fcfaca',
  './lines-nkjv.json': 'a6f644516664b670457dc870235b5fa6922c18cbc69bdd262db870a33aed0e08',
  './lines-rvr.json': '5d8a3165b5f340a6074cee2203145a8425e069719ef2387451f502e63676a43f',
  './lines-web.json': 'f0cdf7d1cfb94a69e597453f80f72a8852396b7877436ad27510cd518e5ba4a8',
  './lines-ylt.json': '933fa799e43520c16d147b1c08c74f9084569c68059c1957bdbdd1571a3bccb1',
  './manifest.json': 'c3392c54bec4cbf2f296ca41f4e66b2b0b02adc72580e5c137f85c432777a242',
  './offline.html': 'def0e9d73ab563037b153eeb1536d9df6eb2e1853c2f9329abc6a64dbb5ee7c8',
  './search-kjv-twin.json': '4c290f5511a8127e06fb7a7fdedbe1f14746952867a6363d3ddfcdedf9fb9cb6',
  './search-lexicon.json': 'bb4cd4ae1c4632b019a405884b4e5d5236699ed694a9eef083a15745e2a6fdb3',
  './search-words.json': 'a35dc51905a9409fa105ed01d1791f8cc39f3de618bb4bc35b7462e4aeb47985',
  './search-worth.json': '6fddacccf7e8fddfaba0e9b8c653fd0d4f36c5ef424a0d10a6b342485ced8110',
};
// ── END GENERATED: ASSET_INTEGRITY ──

/* ASSET_REVISIONS (REPORT #10, v06-02/04, 2026-09-25), generated beside ASSET_INTEGRITY: the sha256 of every
   other file an update would download again although it did not change (core pictures and fonts, the
   precached corpus, the reading fonts, the runtime src/data files cached on use). copyForward puts the
   previous bucket's copy into the new bucket when it hashes to this revision (or to ASSET_INTEGRITY for a
   text asset), so an update fetches only what changed. A copy that does not match is never used. */
// ── BEGIN GENERATED: ASSET_REVISIONS (tools/sync-sw-version.js) ──
const ASSET_REVISIONS = {
  './answers-banner.jpg': '44ad6ca52196a96b323473a5387b3e03d9ac6573b5ad30a8a84c1966801df8a8',
  './answers-chart-chronology.jpg': 'b526c71f82d2b2b4e906d90a300de41200afdc849c9e8ad25804ae7887f5ee52',
  './answers-holidays-vs-holy-days.jpg': '0296a9dc6ff328490fb85efec648da6326b2aee649d79e71b67ee1918c417c93',
  './dist/bundle-a-bible.js': '2594d7ba93b9f837233a08e9256ca8d119d5b358798cf2bef22fdcd347d4167c',
  './dist/bundle-a-matthew.js': '4f43a45255814e7ebca67dcfa7022c8eeb89bcfbe0b83108c712fd606cc0d160',
  './dist/bundle-a-vot.js': 'f0c7888bce94609b30586eeb83ff5d369e4f753da4cde6d1abf51c75cda9251d',
  './fonts/eb-garamond-latin-wght-italic.woff2': 'db33b9782c179176a605f32f73f570d2d2d248336b158751563d269da44dcc68',
  './fonts/eb-garamond-latin-wght-normal.woff2': '06a500fa681930a277281821b8b30e3af9ecd882e933ffe7c851cae410f6579d',
  './fonts/reading/alegreya-latin-wght-italic.woff2': 'd59e0fe386637fa9111ab7d7d4879b6592d3b53ad127b2f9ac1c38ceeae99bb8',
  './fonts/reading/alegreya-latin-wght-normal.woff2': 'b72ff9c3962ff2712ded8ec852fa5575a83dfe02179e91e0f2411e4c8188b49e',
  './fonts/reading/atkinson-hyperlegible-latin-400-italic.woff2': '9d46524b8ad2cb5e5714cd9d24e7bf52da24f1729bb01491b3e475a003d4dd9b',
  './fonts/reading/atkinson-hyperlegible-latin-400-normal.woff2': '645d82bf357be70b39921da967c074d4f1221cb6bf5c695ac429a6afad33bf3c',
  './fonts/reading/atkinson-hyperlegible-latin-700-italic.woff2': '7993f885e5819902c2c771b5c69a11b5d6122f0ff302cfaade13aab0a7aaae69',
  './fonts/reading/atkinson-hyperlegible-latin-700-normal.woff2': '1043ede4be7500f61cec1b0862d1a5058cfe6bb37c4e6c1416c3275f0fdf1573',
  './fonts/reading/bitter-latin-wght-italic.woff2': 'fc4f4b86e5e535f9de1e9001b432a30a4ad2505c0d148c0fbc6acebd23bf1819',
  './fonts/reading/bitter-latin-wght-normal.woff2': '0fab60d8d9645bb1245523ef9e864fed9a5fa43900109f4ec768ad65a307d086',
  './fonts/reading/cardo-latin-400-italic.woff2': '8efcf101e8fa376d47caf01891d0934b7661d21c42db191349448ec974c5e8df',
  './fonts/reading/cardo-latin-400-normal.woff2': '04950239ced77fbea758148b42cda09525fb660438f280a579078252989666ed',
  './fonts/reading/cardo-latin-700-normal.woff2': 'd80599658e1cb34bb3945a5ba8e928a6ec446895d8c41f4672d99566e6de021e',
  './fonts/reading/cormorant-garamond-latin-400-italic.woff2': '9908516c1af1c7bc9228f40f99176246075a33f86439d8ff7957bef8bf2d4f7b',
  './fonts/reading/cormorant-garamond-latin-400-normal.woff2': 'ce2e075eb435f7fa9ce71b495547cc3323e956a9ab5201245ae826932529ccba',
  './fonts/reading/cormorant-garamond-latin-700-normal.woff2': '0e51a3c5daab6ca4ce175c20770da433d4f8466e41671349d1ad0899727e81f7',
  './fonts/reading/crimson-pro-latin-wght-italic.woff2': 'd6a081fc792c0a872cdb5f19e8a8e087adc3fdf3f805e02e53b98bbec1a896aa',
  './fonts/reading/crimson-pro-latin-wght-normal.woff2': 'bcf19c6a089c084c297aaefc94516f664dd72483583ab75c96c89cdad8c48ef0',
  './fonts/reading/gelasio-latin-400-italic.woff2': '7f76df2558019b63ddcca34af1e1a080298e6813e4ceb8ac1845b4a4d0e4f151',
  './fonts/reading/gelasio-latin-400-normal.woff2': 'ded17a925295abb128fdb1c5931a5684d7c38fcc019041a85a38b0e803e68571',
  './fonts/reading/gelasio-latin-700-italic.woff2': '7727d750264579ff822169b600520275f4aaf53b555e1cf0cdb15d1b09abb6bd',
  './fonts/reading/gelasio-latin-700-normal.woff2': 'dc84fb2335b1e76995db761c9f3229936efbe185a09a5507bf51cffd62ae4d8d',
  './fonts/reading/gentium-book-plus-latin-400-italic.woff2': '427b5ed58ee687ddf065c6120a796ea15047c82715a1e806262b001b1ac511dd',
  './fonts/reading/gentium-book-plus-latin-400-normal.woff2': 'fc467f342768153e33a1c93a65c9e81001e0ce8ed59563af9bb5d98f8c2f752e',
  './fonts/reading/gentium-book-plus-latin-700-italic.woff2': 'bd97d26488d379db53005de3b8b879cadda5e693b9519a3f29dbf3738c276abf',
  './fonts/reading/gentium-book-plus-latin-700-normal.woff2': 'df44bb3e61a46ae3dd1b8f4f1bd7b7faae6b4f46c83a1b2d9807e49b2d810b9f',
  './fonts/reading/im-fell-english-latin-400-italic.woff2': '67794b617522c749fa4aaeb921425f20a1042127f797cd60a531645e921f379d',
  './fonts/reading/im-fell-english-latin-400-normal.woff2': '7eaa08b6ab21143928e67676cdbec84a5ba1867d9552b442d4e9577d9516ff12',
  './fonts/reading/lexend-latin-wght-normal.woff2': 'fd9e1879939db0539a7a184f8855e46217fba95bd805e12755b710ae10320806',
  './fonts/reading/libre-baskerville-latin-400-italic.woff2': '602b4be4ce6e87a75b58a975616cf10bdbd8f690e9d2f8492d15df792aa88572',
  './fonts/reading/libre-baskerville-latin-400-normal.woff2': 'b9da19c1728dccf755403001a2a9211e5e8007bcd87e312ed8a70c1780d82520',
  './fonts/reading/libre-baskerville-latin-700-normal.woff2': '8aef3341680aa2157320460bd44f74c4ca629af1bf41b53fbbc28bfb6e6be5c2',
  './fonts/reading/literata-latin-wght-italic.woff2': 'fc0b62b72a6da72c95116f8ae569470a33d0e859ff6eb4b4c96c21a61277744a',
  './fonts/reading/literata-latin-wght-normal.woff2': 'a138ca8f81705ada6ec9956e99ff9ebaf3e46677007d3143b9af27b4c01762df',
  './fonts/reading/lora-latin-wght-italic.woff2': '5c90e5e8de6d6d8870c4b2bc3bc5358b3b8c9fe7480a9d13de7bb0dba123aa9c',
  './fonts/reading/lora-latin-wght-normal.woff2': 'b4f4c81206ad576fec510d17aef49a4350487620a6367f30dd15921d8df89a58',
  './fonts/reading/merriweather-latin-400-italic.woff2': 'e36d4ea5fdc37567392e825ecd470324619e0b1ef3af733f1e29b6c7fd79dd7a',
  './fonts/reading/merriweather-latin-400-normal.woff2': 'd37803ac79e20a50ec999b087dd56019dd4de3e71bd19379d0b97c0428f3d80e',
  './fonts/reading/merriweather-latin-700-normal.woff2': '771dfae77e4c6476a4e1940ebe494e45720aa105a968a4e8145f385f956b997e',
  './fonts/reading/neuton-latin-400-italic.woff2': '087e53c8eb688af3c1008515d35e762a80f108761523ebdd35666149ddda62b5',
  './fonts/reading/neuton-latin-400-normal.woff2': '4ba2c19d59b04f66c65d03dc4b02d58fe385a41bab4b0d1e43ae368ef130cdfa',
  './fonts/reading/neuton-latin-700-normal.woff2': '5bd03ac6b77f680604f036e4d8e5f25c8316f75202e43a944663d35a3b8e78b7',
  './fonts/reading/noto-serif-latin-wght-italic.woff2': 'c1d24dc1e18878a44640e8b21b9e8eab5f281554aabc8e97ec84bfea87379219',
  './fonts/reading/noto-serif-latin-wght-normal.woff2': '764b9acf65e84ed77eaa239d4367e174e2f51e4b94ef3fe470a14fb488744d73',
  './fonts/reading/old-standard-tt-latin-400-italic.woff2': '82500030e59bf287b9e231461ffd700b6cdf2d10fb473a531b8ec7bf216eaad2',
  './fonts/reading/old-standard-tt-latin-400-normal.woff2': '45180992dfa5d7a440a3e445b7d708af17e8b7dc98a99359e3a457dc60a462de',
  './fonts/reading/old-standard-tt-latin-700-normal.woff2': '651abbfdbeb8c668be1ed1d5501902c9633c94bda52e68761cc19b25233e6ace',
  './fonts/reading/playfair-display-latin-wght-italic.woff2': 'dcbe4e958b8ed22563fbc3ddff571be68aa7b01c849c8c1654d1dabe1a67ead6',
  './fonts/reading/playfair-display-latin-wght-normal.woff2': '09fa5a6200b1ac78ac3551b4872b81d0618089d67495c4ab2bf4cbab89e7b3b5',
  './fonts/reading/rosarivo-latin-400-italic.woff2': 'd8675a20d3676096ccf0397cd61911c591dbcbb37e0de979f6b2e9f7aad7326b',
  './fonts/reading/rosarivo-latin-400-normal.woff2': 'adc2ade93c8fc4af678d8130399d30a533be7daab6bf474079cb97c5ce2a37ad',
  './fonts/reading/sorts-mill-goudy-latin-400-italic.woff2': '9c5b9529a1fd63b8bfed0b21652efcc83393d6a2c556df4dfb84eb620ded237c',
  './fonts/reading/sorts-mill-goudy-latin-400-normal.woff2': 'fb191d85e7020b238606ed1341549f7977b77202ebc68051871ed38fdf7b71b4',
  './fonts/reading/source-serif-4-latin-wght-italic.woff2': '68e834b9c19811c711a145be68f690a4441dc603811dcc38be284c72ef6080c5',
  './fonts/reading/source-serif-4-latin-wght-normal.woff2': 'a4788060054b8098f2e9ed76c38d8ae19ccbd19c7687c2f5ee3fbeecf4d8777b',
  './fonts/reading/spectral-latin-400-italic.woff2': '74a6785ace78ef7b67c1f127cd5eb0e03f2439b98f819b2fad019e4c00ffdc7e',
  './fonts/reading/spectral-latin-400-normal.woff2': '7c683b1f910d159f9f315f9c909332180ec18f0b2cfa5142423f21dd0a30f1ac',
  './fonts/reading/spectral-latin-600-normal.woff2': 'a07d6ee59b6000b0f26b3fccce9c5865629a38a70956641f39e9e509cf47cd0d',
  './fonts/reading/vollkorn-latin-wght-italic.woff2': '9994058df2f712d8a46363ec5d99d5eaa71736a5773b5d85aa5a248652d3a0cd',
  './fonts/reading/vollkorn-latin-wght-normal.woff2': '40a805a97fee6022c92d8e8741da3a229c70fcc59babe427603604e640e4bc4f',
  './fonts/vot-glyphs.woff2': '8902e799825d00e497601220a3ae1739544ea6cf1f0bb11437056c903631bdd1',
  './garden-cover.jpg': '62472d17b571c4ece87f0fb84588397b3872617cb0a9f1f8d9a3123293a11220',
  './garden-small-1.webp': '8c5e535bb6abf04e89830f9b6c183ff5cf4e48d164649bd1828bc0fe88de0a6b',
  './garden-small-2.webp': '9181236b92f621e1cd970c5906f2bc0c1aca86c95b8524786f079c97f8f1009c',
  './garden-small-3.webp': '31288aef5faac43b931e28cdcf1f3cdbb684755e5b2dca87c5ce46d4a43e6d45',
  './garden-small-4.webp': '3ede5b0823e04cc5a34141e5b8e3a18727a9df420045d85a119ed59f8e344ed9',
  './garden-small-5.webp': 'd83ed23513ab931cf30dbc27d39a8b1ade172b1edfdebca5ac546325719dd88f',
  './garden-small-6.webp': '73712c00da85d49f2dc95ed0d588c0b3c3582ffe0ce9dce00507dd3210a9b177',
  './garden-small-7.webp': '548b043cc8f3e1b180f80e4056bef6c7873ca8f5c29b2b538aabb28bd0d331af',
  './garden-small-8.webp': 'eab99e8576269e732cc91791096ecf491c4958d5be8c0f28ecbd08b6c5bb94cd',
  './garden-small-9.webp': '608124832729c6e47d64bcfebd33237c6ab95fce9b91731a6ac39e79f857f165',
  './icons/icon-16.png': '21d405b51c61d6897dee0ef0ee1b08002e0b9f8d9e0dc21f3edb384645572b84',
  './icons/icon-180.png': '2b481c13a85b5b76ae4ac3db59e4a276c7e45d3efb73f1389d219290bc8cf9d2',
  './icons/icon-192-maskable.png': '30db2fd74f893d6313290562ad8d3a60a152e6ae198da6fa1fcbb55803378256',
  './icons/icon-192.png': 'd51733e488f28185f68ad4c2bb4d3d7a4a6b512b6eef2cf1fbcc6b54cde5c949',
  './icons/icon-32.png': 'e79011a9ee98ec5879701677a1fa9b549bdbb09b79aefb53923e67f6ed4b2173',
  './icons/icon-512-maskable.png': 'c953729a8a01888086eb21c4f87ed859392a700777e43a11be8137f4536afd13',
  './icons/icon-512.png': 'c1a735e2d7a9d211d711288cd60a90f5a8fe7de5db63dc4a86c371673130ed15',
  './src/data/answers-meta.js': '9b605f86a0cc4c90b468d7c5f9caf19018f89d0cc9300fc7ea3e9122c059dbcb',
  './src/data/answers.js': 'fbda3f4aa740f9618796cae08398e05c06e9f656a9cf588ffe734c74d9613f00',
  './src/data/audio-lengths.js': '06192bf64da79cc14b319aaba5d9fd52e2f5e3e299b96b6f972259f192f41125',
  './src/data/audio-sync-sections.js': '643427e550f4308845e7c47fccac000fb5e480dae1e0f78a66204124626bc293',
  './src/data/audio-sync.js': 'b9570593f673ca8bcfba3e2eeb31f0e3a9c754d0a216db78471a6a8dbdfe98ca',
  './src/data/bible-asv.js': 'cc7a4c8b406e752787f29af20b145f78f58d5576b3e0ac2f5c52f093d6c987be',
  './src/data/bible-bsb.js': 'c64ae46a5d854ef93228b0698142eda355a8033d685d58a4f87dee13f3a2154a',
  './src/data/bible-ebr.js': '1b00e764969943c58ae7f0011b91cc45cfc312ff438807d61787f4a32ea7c121',
  './src/data/bible-gnv.js': '663170931bea74d6237a6de6cffc28a1a8242b779f26e04e94131ab30ea6dc03',
  './src/data/bible-hnv.js': '9760955d6f6cd5ac6b2d7d3c82bb0e13f41e3e05e04e9ab028acc2a20c04b7b2',
  './src/data/bible-kjv.js': 'f138a1ab07e2da9a788db1a58ee2bb53fd18f1c5c6e891dbcd7b401f85ac33a2',
  './src/data/bible-lsv.js': '64008d435d76b4ced4a831d80c2c6785d294b557a5d85a4df14518397221df65',
  './src/data/bible-lxx.js': 'd8a907951fad6459bd708afd526bece8f86e4561e220300c1b4467e72a481c06',
  './src/data/bible-net.js': '8190a6efd269dcf37fe92a97e0fcf417cc38faf8ab462f64f427beedca3c79ee',
  './src/data/bible-orig.js': 'e8fa3cc5bcb4d1f0e991ef31c5de08f86bc0cf627be73e8892bc09aa018611a3',
  './src/data/bible-rkjv.js': '8aff1bbb50beaee6f9e6e215ca1de0dcaef61ce75fb637522c43aa6c3f94ed57',
  './src/data/bible-rnkjv.js': '7108df38eccd8dc9071c5328511a6f220a98b79d25ca2aa13d00d73a5eeed1f9',
  './src/data/bible-rvr.js': '44181cbcb73d4c647174fde5f8b2c93456fc3623c1c46a7e8a5ab2b1c950849c',
  './src/data/bible-studies.js': '01844f4b3c4f8440e7af3c29ba5eef00467372874d90992666327d5fc1c4d0f2',
  './src/data/bible-sync-brm-kjv.js': '0d107fa0e256a67b46112a5d2a47e4d6abcd7e239bda3263c04528e6351db3fa',
  './src/data/bible-sync-tsot-matthew.js': '53e3bcba1966e691fbb2e783d67e3fc14ffcf50e39295019b8e1dd49f7ee8a5e',
  './src/data/bible-sync-web-ebible.js': '7b110b03465d5b8cc8c585e825b6393fb2612311fd51ddbc6395c79ea12219dc',
  './src/data/bible-sync-wop-nkjv.js': '0177d77f19afb9cf8eac660eaebabf6dfac98c91f4fc2c867f9b394436533ef3',
  './src/data/bible-web.js': '0acdd6841c6af3608a644f6badc79def8b895f3c90db3cbe52dfb640b60b8380',
  './src/data/bible-ylt.js': '10463cd2364b3562cba561ae0a36e2f0c84dd5057b24cf45889459eda527baa4',
  './src/data/scripture-web-data.js': '810454ad27104f315d8be891b1af60843b5c8cb363f3a8a06b15c666972e5178',
  './src/data/strongs-greek.js': '8a33a9ffa014851b5376c108ac3c6283585699e16b7e615ec43c0fca916f3a3b',
  './src/data/strongs-hebrew.js': 'a15a99ce35baa66480a0cf01a75537975ba672cfcddba01fa637b42db7f0d56b',
  './src/data/verse-cites.js': '50754c18c1fe88f1e11913db7f034725e98371a5cd9b4a848b90dfbaf8e65e3e',
  './src/data/verse-related.js': '372a101f46a6180974237576c5f28a09e2babf6ea7b3453a9dbba6005f13e455',
  './src/data/words-1chronicles.js': 'c0d18f5d5c3627a669ff1f87183d354db6fdbabc09ae68da05eea662a9f38a29',
  './src/data/words-1corinthians.js': 'b7399972da3d82373857b72badaa7d7ca2483787890a0680f65d71ca78c955fe',
  './src/data/words-1john.js': '6534b934b3110d6cad7372fff94210f8e9c03929ddcf4fa40945a71f40d41271',
  './src/data/words-1kings.js': '817d3d140014b51933b1e9ced239dd69e0f726c8f81e7c6079a453e3e3795d0d',
  './src/data/words-1peter.js': '8306f85d51ad119b100b61cc079b5ff9ec118cfc651875f42f62c2d6cc193cb7',
  './src/data/words-1samuel.js': 'aa139caef5944e935ffa6864eaa9a7b7bb028fd77b231ad02f325497540c477d',
  './src/data/words-1thessalonians.js': '48b0c87cede707d262da6a46465694b367ac4b8488a4c2b2bc625959a4800179',
  './src/data/words-1timothy.js': 'b3eb687577f50160bf03c6144091d658db38944ddf98d0c5212fb02bdc938dcc',
  './src/data/words-2chronicles.js': 'fe729027863414df8f034d8402addfaa2a5489aa5c3321418329fd490a3fd169',
  './src/data/words-2corinthians.js': '802d8fec08abb864fd154824c88e347993d11e0308c204d2fb9b0b8b246e7a22',
  './src/data/words-2john.js': '364903fc48493c01530a34f1f9f7d5275441939ae6b4b0767591048dc56ea210',
  './src/data/words-2kings.js': '3b91e5cd16d0caa3452b921437d793ee0461dc57700633a630577722fcdb2bd6',
  './src/data/words-2peter.js': '62a6c9228bd88e65607ea39cd2bd31a897236157437076cf3469a6c8a55e3ea6',
  './src/data/words-2samuel.js': '41ab051c4d8475e33d85851d5476bab69163931d6f66376726583dd52ae4a86a',
  './src/data/words-2thessalonians.js': 'cfc5eb15f17066ae50cbb7a60b03b1dbe79dce353a24549917c0fd8ce405c28b',
  './src/data/words-2timothy.js': '09017afe259e87ddcecd6e03819930d564910ecd200e52c8803706e1247d2958',
  './src/data/words-3john.js': '87ad71b851636d572da86063e315cbcae0e1090da8ef229fbac36016a5b64512',
  './src/data/words-acts.js': 'c8688cace7a512e9adc9578c0274e468ab9028627433f2c941065375f5e4fe1d',
  './src/data/words-amos.js': 'ae78ab625dd55dafce2b3163b472bfa9c5ea11251e98fc322ae1b52931ed3fe0',
  './src/data/words-colossians.js': '5547bd03035ce50966bd07622e5d3f48156b5c7054c80bb80e7df4dc7385514c',
  './src/data/words-daniel.js': '333671e75934fffc2a4bcba8d95702e6659629935eefac2619c2a9a8cf6ef64a',
  './src/data/words-deuteronomy.js': 'ac4f4e2ec9c55d44cb0298edcafe31811f5936c44ac7c687c7645338aa9e77a5',
  './src/data/words-ecclesiastes.js': 'be06f0988020ef7c80b335d8da15ac877c141cc2d2ab5ba50ad8dc3ce5e4c5d1',
  './src/data/words-ephesians.js': 'f24c82ca3f077a430a4916719409b5e07f9593e3e67c3581e05db2bcb4bb8cf3',
  './src/data/words-esther.js': '0490e3e723618cb3069ae54de2ba226fc9d435eae63e976b395d4f4e9656bf78',
  './src/data/words-exodus.js': '78332f59021fe92fe8b32256204d408adad5c1fb58ebb002099631017bbbef5e',
  './src/data/words-ezekiel.js': '3b7d0c3a0d42d99e304d850d7e268d49b9d41f9986165edd0fa1bbbfc48a1fb6',
  './src/data/words-ezra.js': 'edc2d93f20f567eb35916f01b7d809375a562987719c737f3e4ec5425e03c60f',
  './src/data/words-galatians.js': '7f83d4c9e40e322236bb8d8c051f599ef02485ddc7ad29a91fc20bdbc1482f8d',
  './src/data/words-genesis.js': 'ad5d7b1177b3208878cb0c1bde90b28e92260fef93851f09cbdb87ee3ba2bd98',
  './src/data/words-habakkuk.js': 'a7c979ac31cf673f9d94dd0e98145536ea88d6b616df48dcc119ceec4ecd6dea',
  './src/data/words-haggai.js': '757044bb68cf7586540559ad513a04594bc5cfeb38cf809616eb375ee604f286',
  './src/data/words-hebrews.js': '606ebef4aa5c5730f3bf2c21f0e19c1dfd5d0dbec9d53d24fc544a27b3d70bb8',
  './src/data/words-hosea.js': '2424e8dafa1d3c507117aaa9b9b92e7fa6706ac9c6c20e476e4679df74ddf06c',
  './src/data/words-isaiah.js': 'cbbdabf3324225a58d11ca1ace46e13763f159adabc81a338e06b04cd97e3b0f',
  './src/data/words-james.js': '1af9a0ca607601cc0d1ec3e847fbd39a04158bc48cd778f42c952e9d040ee7f3',
  './src/data/words-jeremiah.js': '27864bb77269515bbc593fa29b1f2d3bdfa8b8196fc7946566182a6eb47e0afe',
  './src/data/words-job.js': '19898ca287b410749b2684789fcd9384cf7563eaf4d43979401cd8724b85deea',
  './src/data/words-joel.js': '0751dbccc6ee97ae7219cbc6e8d0cf2693c18ecaa7126ffcd50b34dc14b6f6e4',
  './src/data/words-john.js': 'f3a324a635620dcb9b8f785b2cb44ebedb0419ecb75bfcca732f66517af9a79f',
  './src/data/words-jonah.js': 'e8c1f22347cd593bba6d9dd323025b62cb1f5a289d91dd616cfcf677722b2aee',
  './src/data/words-joshua.js': 'e4c8f4b7068e4eeb99a36aba7ec508c9baf39b75f25b656a5584450d27ef04a5',
  './src/data/words-jude.js': '173d331454d1110e22fc526e3144df8fbe46a3cbed7dcdb57a29bac506357a98',
  './src/data/words-judges.js': '720e7c512ba42aa9fa34d6d5c3e56e512e5c358dc02b58d7226914b4944dda33',
  './src/data/words-lamentations.js': '97d8c36bd496dc6bd3a2ead365aefc954c6e08c14e68e0251cad07384392ae3b',
  './src/data/words-leviticus.js': 'bafd322adca4cabee5fb9ac3ccd13dc497df35c2305837beb8d7c14097eba3c2',
  './src/data/words-luke.js': '7807e6d7885693270cf81e095240050b69a2bdad1e5bd0ce70b683ce6af625e6',
  './src/data/words-malachi.js': 'd89cb78b229d296e1aaa0328523e7200a0405c9f15db41fe7ee7a00ef8f95300',
  './src/data/words-mark.js': '25f9a7f96036cfcfc588decfe47562ef0c0ee934945d230d8dde207a7af4e044',
  './src/data/words-matthew-plain.js': 'bfd3b97efbfbb93666e007ea72d9748b76269a36bb4260a00d222d270fce8097',
  './src/data/words-micah.js': '4689220835b1d42334ec0aede9982ee734c446a6f45e31c09b8933f9a2b7ecec',
  './src/data/words-nahum.js': '0f48487782a9c3422e738ad79c4c92720b849d8deb2fcf41d0ffeffa6178ea05',
  './src/data/words-nehemiah.js': '73d4c6a53c3183b8d99d15623f8ac8b039a5993d397016c9cc3322e162e5de64',
  './src/data/words-numbers.js': '6a7adb8a14ffe944d357d5c5aab65d9ed036e479cb42e6845d54b9f81586a1e4',
  './src/data/words-obadiah.js': '754f33ba5d5c0bd122d8bea8644bbfce3f95f4b56100cf98a258a1c43536b082',
  './src/data/words-philemon.js': '18c3e71fd48b1c4bb1728189bbf8344a24a06f0f13fc132eb2292bb7d924bc92',
  './src/data/words-philippians.js': '94ce64a66fce129d0d959f91d982fad1121d20e5249d5cbc4953917c57b14447',
  './src/data/words-proverbs.js': 'f0544368d5d54ac74d5f0087e0f4b815a59996be2adedf0328dda3bd1f8bdda6',
  './src/data/words-psalms.js': 'bdd4f811893e77a5573c1bc50fb9b38afaf195f028ea32c73a7c1369705a83dd',
  './src/data/words-revelation.js': '64efddf3e86625969238b3b5ed2071f3ddc32717b6f9ff7d5c704dd14d476a2b',
  './src/data/words-romans.js': 'abd0c7aeb9b4cd4e109b1a49d1589d15f23d35567fa6dc5e2b89d562ded237ac',
  './src/data/words-ruth.js': '3c5fbae3eac7770a5578c1bfee88a3e01f5607767a2ba14fd48415988455d48c',
  './src/data/words-songofsolomon.js': '8fbca3b07e9c29d9958800c8e0d0467983014698958d6f5b428152ba741ce0fe',
  './src/data/words-titus.js': 'cb6f08ab9fc73cbbfe4e7bfd9f4e39b92d6d0639b5b046c91fea150148ba03a9',
  './src/data/words-zechariah.js': 'f68af7c682dca6a82a805edb4fb34df74087494eb47d5424d752fcf5d81c79eb',
  './src/data/words-zephaniah.js': 'c6d0d140dbebb96939513589638e4cc690345df14802096cd1675ea3fb727010',
  './study-chart-chronology.jpg': '61013f42aee0e01fb088f0704d00b40f4db90a32742ccad5e617035175801f50',
  './study-cover-lamb.jpg': '95c5985ace03ad6d132866f2001b576954ff3bce7ee22d119d44a11572e28883',
  './study-cover-mtam.jpg': 'b0775896d907f7f8302b02d6f2ecdb6db9bfa0ed09715bda954f96b71c0d65ce',
  './study-lamb-burial.jpg': '528f25d503522430628846b74987b3b559371e09e6c43e9b9233d009332a9114',
  './study-lamb-crucifixion.jpg': '37996acaa07035a4dfd494ac81b409008992d4bf038d3d7f1356af667f51f97b',
  './study-lamb-emmaus.jpg': 'f04e8f601b81b058a0a8d42797cbb86d331e585c9abb064df6329d555f5ad009',
  './study-lamb-gethsemane.jpg': '5ea99c3ff507c3833e9633dee2df2d26ae1307820d79e890c3be0eee1ac26294',
  './study-lamb-resurrection.jpg': '47637098274acf305c4bd990c953df72489f323e27b3140a673e539e27c25618',
  './study-lamb-supper.jpg': 'af6822f8b843e573f822626a998addd734eee2851b6407cd2ab9bb252468e87c',
  './study-lamb-thorns.jpg': 'a8f2336fb30ba2a3b01df50ee2c82ebc518e6572b827ba3b2d2507e57a7447bf',
  './study-title-part-one-title.jpg': '0ea0fe4493c3d5ec70fae55f60488df641500e46489fb3cb70b2c399d58df84b',
  './study-title-part-three-title.jpg': 'f5d01352c5d83ed33851bdf674a2ddd2b839b4b5dc75b0e09140769ad90ac7ca',
  './study-title-part-two-title.jpg': '3b6ab315155bfa08569949f20f71afb8ff6d4a32a83ff1488c4c79b850f2a8ee',
};
// ── END GENERATED: ASSET_REVISIONS ──

/**
 * Put an older bucket's copy of `url` into `cache` when its bytes are this build's (its revision). Newest
 * older bucket first. False when there is no expectation, no older copy, or no copy that matches.
 * @param {Cache} cache  the new bucket
 * @param {string} url
 * @param {string} prefix  'vot-core-' or 'vot-corpus-'
 * @param {string} current  the new bucket's name (never copied from)
 * @returns {Promise<boolean>}
 */
async function copyForward(cache, url, prefix, current) {
  const want = ASSET_INTEGRITY[url] || ASSET_REVISIONS[url];
  if (!want) return false;
  try {
    const keys = (await caches.keys()).filter((k) => k.startsWith(prefix) && k !== current).reverse();
    for (const key of keys) {
      const old = await (await caches.open(key)).match(url);
      if (!old) continue;
      // Read once and store what was read (a clone read in full would make the browser buffer the original too:
      // two copies of a 5 MB Bible per worker, four workers).
      const buf = await old.arrayBuffer();
      if ((await sha256Stripped(buf)) !== want) continue;
      await cache.put(url, new Response(buf, { status: old.status, statusText: old.statusText, headers: old.headers }));
      return true;
    }
  } catch (_e) { /* a copy that cannot be read is fetched instead */ }
  return false;
}

/** addVerified, from the previous bucket when the bytes are unchanged. */
async function addCore(cache, url) {
  if (await keptFromEarlierAttempt(cache, url)) return;
  if (await copyForward(cache, url, 'vot-core-', CORE_CACHE)) return;
  await addVerified(cache, url, ASSET_INTEGRITY[url]);
}

/**
 * lw-engine-22: this build's own bucket already holds the file from an earlier attempt to install it (a refused
 * install leaves the files it verified in place). Kept when its bytes still match the hash this build names;
 * a file with no hash is kept as it is. So the next attempt fetches only what failed, not the whole shell again.
 */
async function keptFromEarlierAttempt(cache, url) {
  try {
    const hit = await cache.match(url);
    if (!hit) return false;
    const want = ASSET_INTEGRITY[url] || ASSET_REVISIONS[url];
    if (!want) return true;
    return (await sha256Stripped(await hit.arrayBuffer())) === want;
  } catch (_e) { return false; }
}

/* ── A REFUSED BUILD IS TRIED AGAIN SPARINGLY (lw-engine-22, review-sw MED 1) ──
   The browser installs a worker that differs from the active one at every update check: each return to the app
   and hourly (sw-register pokeUpdate), and at navigations. A build refused because a file it names never matches
   its hash (a stale CDN copy, a wrong generated hash) or answers an HTTP error stays refused until a new build is
   published, so each attempt only cost data and a toast. Now its refusal is remembered by build: the next
   attempts wait 15 min, 1 h, 4 h, 16 h, then a day (refusing at once, telling no page), the reader is told once
   per build, and a newly published build (another CACHE_VERSION) is tried at once. A refusal the network caused
   (a fetch with no answer) does not hold the next attempt back. Readers stay on the build they have meanwhile.
   THE SAME BUILD FIXED ON THE SERVER IS NOT HELD (hub, 22b): a held attempt sends one HEAD (no body) for the file
   that failed; when its ETag or Last-Modified differs from the refused copy's, or a file that answered an HTTP
   error now answers, the install runs on that attempt. With neither header to compare, the back-off holds. */
const SW_META_CACHE = 'vot-sw-meta';
const REFUSED_KEY = './__vot-refused-build';
const REFUSED_WAIT_MS = [15 * 60e3, 60 * 60e3, 4 * 60 * 60e3, 16 * 60 * 60e3, 24 * 60 * 60e3];

/** @returns {Promise<{ build: string, at: number, count: number, held: boolean } | null>} */
async function readRefusal() {
  try {
    const hit = await (await caches.open(SW_META_CACHE)).match(REFUSED_KEY);
    if (!hit) return null;
    const r = JSON.parse(await hit.text());
    return r && typeof r.build === 'string' ? r : null;
  } catch (_e) { return null; }
}
async function writeRefusal(r) {
  try {
    await (await caches.open(SW_META_CACHE)).put(REFUSED_KEY,
      new Response(JSON.stringify(r), { headers: { 'content-type': 'application/json' } }));
  } catch (_e) { /* storage full: the next attempt simply runs */ }
}
async function forgetRefusal() {
  try { await (await caches.open(SW_META_CACHE)).delete(REFUSED_KEY); } catch (_e) { /* nothing to forget */ }
}
/** The server, not the link, refused: a hash that never matched, or a checked file that is not there (404/410).
 *  Only those hold attempts back; a 5xx, a captive portal's answer or a drop is retried as before.
 *  lw-engine-22c (refuter LOW 3): an answer that came through a redirect (a portal's page, a rewriting proxy) is not
 *  the server's and is not counted. */
function serverRefused(err) {
  if (!err || !err.swUrl || err.swRedirected) return false;
  return !!(err.swExpected || err.swHttp === 404 || err.swHttp === 410);
}
/** The validators a response carries, to tell later whether the server's copy changed. */
function validatorsOf(res) {
  try {
    const h = res && res.headers;
    if (!h || typeof h.get !== 'function') return null;
    const etag = h.get('etag') || null;
    const lm = h.get('last-modified') || null;
    return etag || lm ? { etag, lm } : null;
  } catch (_e) { return null; }
}

/** One HEAD for the file a held build was refused over: true when the server's copy has changed since. */
async function refusedFileChanged(r) {
  if (!r || !r.url) return false;
  let res;
  try { res = await fetch(new Request(r.url, { method: 'HEAD', cache: 'no-store' })); } catch (_e) { return false; }
  if (!res) return false;
  if (r.http) return !!res.ok;
  if (!res.ok || !r.v) return false;
  const now = validatorsOf(res);
  if (!now) return false;
  if (r.v.etag && now.etag) return now.etag !== r.v.etag;
  if (r.v.lm && now.lm) return now.lm !== r.v.lm;
  return false;
}

/** When this build may be tried again, or 0 when it may be tried now. */
function refusedUntil(r) {
  if (!r || r.build !== BUILD_KEY || !r.held || !(r.count > 0)) return 0;
  // lw-engine-22c (refuter LOW 2): a record stamped in the future was written on a clock since set back; it would
  // hold past the 24 h cap, so it holds nothing.
  if (!(r.at <= Date.now())) return 0;
  const until = r.at + REFUSED_WAIT_MS[Math.min(r.count, REFUSED_WAIT_MS.length) - 1];
  return Date.now() < until ? until : 0;
}

/**
 * sha256 of a body, with CR bytes stripped.
 *
 * The strip mirrors sync-sw-version.js, which hashes local files CR-stripped so
 * a Windows working tree (CRLF) and a CI checkout (LF) agree. On GitHub Pages the
 * served text is already LF and this is a no-op; it is what makes verification
 * also hold when the local preview server serves a CRLF working tree.
 *
 * @param {ArrayBuffer} buf
 * @returns {Promise<string>} lowercase hex
 */
async function sha256Stripped(buf) {
  const bytes = new Uint8Array(buf);
  let cr = 0;
  for (let i = 0; i < bytes.length; i++) if (bytes[i] === 0x0d) cr++;
  let payload = bytes;
  if (cr) {
    payload = new Uint8Array(bytes.length - cr);
    let j = 0;
    for (let i = 0; i < bytes.length; i++) if (bytes[i] !== 0x0d) payload[j++] = bytes[i];
  }
  const digest = await crypto.subtle.digest('SHA-256', payload);
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

/**
 * Fetch one asset, verify it against the hash this build names for it (ASSET_INTEGRITY for a core asset,
 * ASSET_REVISIONS for a corpus file since W27) when there is one, and put it in the cache. Returns nothing;
 * THROWS if the bytes cannot be made to match (see FAILURE DIRECTION above).
 *
 * @param {Cache} cache
 * @param {string} url
 * @param {string | undefined} expected
 * @param {boolean} [plain]  the browser's own copy will do at the first try: its hash is checked, a wrong one is fetched anew
 * @returns {Promise<void>}
 */
async function addVerified(cache, url, expected, plain = firstInstall()) {
  if (!expected) {
    // No expectation (binary asset, or an older SW's map): behave as before.
    await cache.add(freshReq(url));
    return;
  }
  // service-worker-5 (2026-09-04): swUrl/swExpected/swActual ride the thrown
  // Error so a CRITICAL-asset failure (below) can report exactly which asset
  // and hashes refused the install, without re-deriving them from the
  // message string. lastActual survives past the loop for the final throw.
  let lastActual = null;
  /** @type {{ etag: string | null, lm: string | null } | null} */
  let lastValidators = null;
  let redirected = false;
  for (let attempt = 0; attempt < 2; attempt++) {
    const res = await fetch(attempt === 0 && plain ? new Request(url) : freshReq(url));
    redirected = !!res.redirected;
    if (!res.ok) {
      throw Object.assign(new Error('[sw] ' + url + ' HTTP ' + res.status),
        { swUrl: url, swHttp: res.status, swRedirected: redirected });
    }
    // clone() BEFORE reading: a Response body is single-use, and cache.put must
    // receive the original so the stored entry keeps its real headers
    // (Content-Type especially — a bundle served as octet-stream will not run).
    const actual = await sha256Stripped(await res.clone().arrayBuffer());
    lastActual = actual;
    lastValidators = validatorsOf(res);
    if (actual === expected) {
      await cache.put(url, res);
      return;
    }
    console.warn('[sw] integrity mismatch on ' + url
      + ' (expected ' + expected.slice(0, 12) + ', got ' + actual.slice(0, 12) + ')'
      + (attempt === 0 ? ' — refetching once' : ''));
  }
  throw Object.assign(
    new Error('[sw] integrity check failed for ' + url
      + ' after a refetch — refusing to install this build so the previous one keeps serving.'),
    { swUrl: url, swExpected: expected, swActual: lastActual, swValidators: lastValidators, swRedirected: redirected }
  );
}

self.addEventListener('install', (event) => {
  // THE NEW BUILD TAKES OVER THE MOMENT IT HAS INSTALLED (Corbin 2026-11-20; takeOver below). From 2026-10-23 to
  // then (up1) it waited for the page to ask, at the next open or after 10+ minutes away.
  event.waitUntil((async () => {
    const refusal = await readRefusal();
    const until = refusedUntil(refusal);
    // lw-engine-22c (refuter LOW 1): only an update is held. A first-ever install has no worker to keep serving, so
    // holding it would leave a new reader online-only; it tries at every visit.
    if (until && self.registration && self.registration.active && !(await refusedFileChanged(refusal))) {
      throw new Error('[sw] this build was refused ' + refusal.count + ' time(s); not tried again before '
        + new Date(until).toISOString() + ' unless ' + refusal.url + ' changes on the server');
    }
    try {
      await installCore();
      // An older worker (one that predates the 2026-09-25 pruning guard) may delete this worker's buckets while it
      // installs. The boot shell must be in its bucket when install resolves: install once more (unchanged files
      // come from the previous bucket, so it is cheap), and refuse the install if it is still not there, so the
      // previous worker keeps serving and the browser tries again later.
      if (!(await shellCached())) {
        await installCore();
        if (!(await shellCached())) throw new Error('[sw] the boot shell vanished from its cache during install');
      }
    } catch (err) {
      // service-worker-5 (2026-09-04): a refused install (a bad deploy, a
      // partially purged edge, a truncated upload — see ASSET_INTEGRITY above)
      // used to pin every client on the OLD build with ZERO signal reaching the
      // page: the only trace was this console.warn, in a devtools panel a phone
      // cannot open. Failing the install is still the right call (the previous
      // worker keeps serving) — but the page should get to say SOMETHING.
      console.warn('[sw] install refused:', err && err.message);
      const same = refusal && refusal.build === BUILD_KEY;
      const told = !!(same && refusal.told);
      if (serverRefused(err)) {
        await writeRefusal({
          build: BUILD_KEY, at: Date.now(), count: (same && refusal.held ? refusal.count : 0) + 1, held: true, told: true,
          url: (err && err.swUrl) || null, http: (err && err.swHttp) || 0, v: (err && err.swValidators) || null,
        });
      } else if (!told) {
        // A drop, a 5xx, a portal: not counted and holds nothing back; only noted so the reader is told once.
        await writeRefusal(same ? Object.assign({}, refusal, { told: true })
          : { build: BUILD_KEY, at: Date.now(), count: 0, held: false, told: true });
      }
      if (told) throw err;   // the reader was told when this build first failed to install
      const clientsList = await self.clients.matchAll({ includeUncontrolled: true, type: 'window' });
      const payload = {
        type: 'INSTALL_REFUSED',
        build: BUILD_KEY,
        message: String((err && err.message) || err),
        url: (err && err.swUrl) || null,
        expected: (err && err.swExpected) ? err.swExpected.slice(0, 12) : null,
        actual: (err && err.swActual) ? err.swActual.slice(0, 12) : null,
      };
      for (const client of clientsList) client.postMessage(payload);
      throw err; // still fail the install — the previous worker keeps serving
    }
    if (refusal) await forgetRefusal();
    await takeOver();
  })());
});

// ── Nothing makes an update wait (Corbin 2026-11-20) ──
// up1 (2026-10-23) had a new build wait until the page asked, and the page asked at an open only for a build
// that was already waiting. So every open ran the build the PREVIOUS open had downloaded: a reader back after
// three weeks spent that whole visit on three-week-old code, and the page that would have had to ask for the
// new build was the old build's own. Corbin, with his phone's Chrome and a reader's iPhone both on old builds:
// "Make sure updates are actually pushing ... there's no reason users should be outdated." Offered a build
// that waits only for a reader well into a session or for a recording playing: "No, neither of those should
// make the update wait. Clearly we're having issues pushing updates."
// So the build that has just installed skips waiting, activate claims every open page, and each page reloads
// onto it wherever the reader is (sw-register.js, controllerchange; its state restore lands them where they
// were). The only thing left that waits is that page's reload while a note, voice memo or backup is open
// (update-hold.js): the takeover itself never does. What bounds how often a reader is reloaded is the publish
// schedule (two windows a day), not this file.

/** Run once this build has installed. Never throws: if it fails the build waits and the page asks (SKIP_WAITING). */
async function takeOver() {
  try { await self.skipWaiting(); } catch (_e) { /* the page asks when it next sees this build waiting */ }
}

/** Every CRITICAL asset is in this build's core bucket right now. */
async function shellCached() {
  if (!(await caches.keys()).includes(CORE_CACHE)) return false;
  const core = await caches.open(CORE_CACHE);
  for (const url of CRITICAL_ASSETS) if (!(await core.match(url))) return false;
  return true;
}

/** The install's files a few at a time: its line is shared with the reader, and it begins no further file while a
 *  recording he asked for needs it (HOLD_OFFLINE, sent for a minute at most: the browser ends an install after five).
 *  @param {string[]} urls @param {(url: string) => Promise<any>} add @returns {Promise<PromiseSettledResult<any>[]>} */
async function inTurn(urls, add) {
  const done = /** @type {PromiseSettledResult<any>[]} */ (new Array(urls.length));
  let next = 0;
  await Promise.all(Array.from({ length: 4 }, async () => {
    while (next < urls.length) {
      while (Date.now() < _holdUntil) await new Promise((r) => setTimeout(r, 500));
      if (next >= urls.length) return;   // the others took the last while this one was held
      const i = next++;
      [done[i]] = await Promise.allSettled([add(urls[i])]);
    }
  }));
  return done;
}

/** The install body, split out so the try/catch above stays a thin wrapper. */
async function installCore() {
  const core = await caches.open(CORE_CACHE);
  // Critical shell — all-or-nothing; a miss here SHOULD fail install. Every critical file is let finish first
  // (lw-engine-22): what verified stays in this build's bucket for the next attempt, so a refusal over one file
  // does not cost the others' download again.
  const critical = await inTurn(CORE_ASSETS.filter((a) => CRITICAL_ASSETS.has(a)), (u) => addCore(core, u));
  const refused = critical.find((r) => r.status === 'rejected');
  if (refused) throw refused.reason;
  // THE FIRST INSTALL OF ALL KEEPS THE LETTERS AND GOES TO WORK (12-23). It used to wait for the whole library (~9 MB):
  // on a slow line that took minutes, and somebody who closed the app before it was done had nothing on a plane, not
  // even what he had read. Now this worker is there as soon as the shell and the letters are kept, and the page has the
  // rest fetched behind the reader (offline-library.js fill -> REPAIR_OFFLINE). An update still brings its whole library
  // before it takes over: the older build serves until then.
  if (firstInstall()) {
    await Promise.allSettled([
      addCore(core, './offline.html'),
      caches.open(CORPUS_CACHE).then((c) => addVerified(c, LETTERS, ASSET_REVISIONS[LETTERS])),
    ]);
    return;
  }
  // Everything else — best-effort, so a single 404 (e.g. a partial deploy or
  // a renamed asset) doesn't abort the install and silently pin the old SW.
  // NOTE: an integrity failure here does NOT fail the install — addVerified
  // throws and allSettled turns it into the warning below. Deliberate: the fonts
  // and offline.html are not needed to boot, so refusing a whole good update over
  // one of them would trade a working new build for a broken screen.
  //
  // BE HONEST ABOUT THE COST, because it is not "no consequence": coreFirst is
  // cache-first with NO cache-on-use, so an asset skipped here stays uncached for
  // the ENTIRE life of this CACHE_VERSION. Online it is refetched from the network
  // every time (slower, but correct). OFFLINE it is simply unavailable, so a
  // font falls back and
  // offline.html falls back to the 503 branch in coreFirst. The next deploy
  // re-attempts it. That is the right trade for a non-boot asset, but it is a real
  // degradation and not a silent no-op — which is why it is warned, loudly.
  const bestEffort = CORE_ASSETS.filter((a) => !CRITICAL_ASSETS.has(a));
  const results = await inTurn(bestEffort, (u) => addCore(core, u));
  const failed = results
    .map((r, i) => (r.status === 'rejected' ? bestEffort[i] : null))
    .filter(Boolean);
  if (failed.length) {
    console.warn('[sw] install: ' + failed.length + ' best-effort asset(s) not cached:', failed);
  }

  // Full corpus into the STABLE corpus cache, so an app-version bump
  // won't re-download ~10 MB (only a CORPUS_VERSION bump will). Best-
  // effort: a miss (e.g. the user went offline mid-install) must NOT
  // fail the install — corpusFirst still caches it on first use. Skip-
  // if-present so a re-install never re-fetches what's already there.
  const corpus = await caches.open(CORPUS_CACHE);
  // A few at a time (inTurn), not one flat allSettled: the list is
  // ~60 URLs / ~9 MB, and firing them all at once saturates the link on
  // the very visit that installs the SW — racing the page's own bundle
  // fetches for first paint. 4 stays under the browser's per-host limit.
  const precacheQueue = CORPUS_PRECACHE.concat(READING_FONT_PRECACHE);
  // service-worker-4 (2026-09-04): this loop used to swallow every failure
  // with no counter, no console.warn, no client message — install still
  // resolved, the worker activated, and Settings reported the new
  // CACHE_VERSION as if everything were healthy while the reader was
  // silently NOT offline-capable (corpusFirst's miss branch 503s later, on
  // a plane, with no earlier signal at all). Mirror the CORE best-effort
  // path above: collect what failed, warn with the count and list, and
  // additionally tell every open client — corpus misses have no other
  // surface (unlike CORE, corpusFirst never revalidates a hit, so a miss
  // here can stay invisible for the CORPUS_VERSION's entire lifetime).
  const corpusFailed = [];
  await inTurn(precacheQueue, async (url) => {
    try {
      if (!(await corpus.match(url)) && !(await copyForward(corpus, url, 'vot-corpus-', CORPUS_CACHE))) {
        await addVerified(corpus, url, ASSET_REVISIONS[url]);   // never another build's bytes (W27)
      }
    } catch (_e) {
      corpusFailed.push(url); // best-effort — corpusFirst still caches on first use
    }
  });
  // The files cached on use (alternate translations, timings) that a reader already had: carried over when
  // unchanged, so a corpus bump does not make them download again the next time they open. Never fetched here: one that
  // changed comes with the page's fill (offlineLibraryPlan), and the older copy opens until then.
  const precached = new Set(precacheQueue);
  for (const url of Object.keys(ASSET_REVISIONS)) {
    if (!/^\.\/src\/data\//.test(url) || precached.has(url)) continue;   // a regex, not a quoted path: list-runtime-src-assets reads quoted ones as precache entries
    try {
      if (!(await corpus.match(url))) await copyForward(corpus, url, 'vot-corpus-', CORPUS_CACHE);
    } catch (_e) { /* fetched on use, as before */ }
  }
  if (corpusFailed.length) {
    console.warn('[sw] install: ' + corpusFailed.length + ' corpus asset(s) not precached:', corpusFailed);
    const clientsList = await self.clients.matchAll({ includeUncontrolled: true });
    for (const client of clientsList) {
      client.postMessage({ type: 'PRECACHE_INCOMPLETE', count: corpusFailed.length, urls: corpusFailed });
    }
  }
}

// ── Offline library: status from the cache itself, repair of only what is missing (B5) ──
//
// B5 (2026-09-22). The install's best-effort passes (the non-critical CORE assets above, the
// corpus + reading-font precache below) can finish with files missing, and until now the only
// trace was a console warning and a DiagnosticLog line: the reader saw a healthy app until a
// book would not open offline. Two messages close that:
//
//   CHECK_OFFLINE   -> OFFLINE_STATUS { total, missing: [url], complete }
//   REPAIR_OFFLINE  -> fetches ONLY the missing files (same verified / fresh-request paths as
//                      install), then answers OFFLINE_STATUS
//   HOLD_OFFLINE    -> no answer: the repair, or an install, begins no further file for three seconds, because a
//                      recording the reader asked for needs the line (said again while it does)
//
// The status is never a record of what an install believed it did: it is read back from the
// caches every time, so "complete" means every file is in its cache right now (an eviction
// under storage pressure shows up as incomplete too). CRITICAL assets are included: install
// already guarantees them, and counting them costs one match each and catches an eviction.

/** Every file the offline library needs, the cache it belongs in, and the hash its bytes must match (if any): what every
 *  reader has, and what this one kept by using it (a Bible edition, the words of the Hebrew and Greek, timings), read from
 *  the older corpus buckets. An edition a new corpus changed used to go with its bucket: with no signal, "KJV isn't on this
 *  phone yet" of a Bible he had downloaded (r13). Now the older copy stays and opens until the repair has brought this
 *  build's. One that did not change the install has carried over. */
async function offlineLibraryPlan() {
  const plan = CORE_ASSETS.map((url) => ({ url, bucket: CORE_CACHE, hash: ASSET_INTEGRITY[url] }))
    .concat(CORPUS_PRECACHE.concat(READING_FONT_PRECACHE)
      .map((url) => ({ url, bucket: CORPUS_CACHE, hash: ASSET_REVISIONS[url] })));
  const known = new Set(plan.map((item) => item.url));
  const keys = await caches.keys();
  for (const key of keys.slice(0, Math.max(0, keys.indexOf(CORPUS_CACHE))).filter((k) => k.startsWith('vot-corpus-'))) {
    for (const req of await (await caches.open(key)).keys()) {
      const url = scopeKey(typeof req === 'string' ? req : req.url);
      if (!url || !ASSET_REVISIONS[url] || known.has(url)) continue;
      known.add(url);
      plan.push({ url, bucket: CORPUS_CACHE, hash: ASSET_REVISIONS[url] });
    }
  }
  return plan;
}

/** What is read comes before what only looks nice or helps a search: the order the missing files are fetched in. */
const FETCH_FIRST = [LETTERS, './dist/bundle-a-bible.js'];
/** @param {{ url: string }} item */
const turnOf = (item) => { const i = FETCH_FIRST.indexOf(item.url); return i >= 0 ? i : CORPUS_PRECACHE.includes(item.url) ? 2 : 3; };

/** The files a repair is fetching now: a page that asks for one waits for that copy instead of fetching it a second time. */
/** @type {Map<string, Promise<void>>} */
const _coming = new Map();

/** The plan entries whose cache does not hold them right now. */
async function offlineMissing(asked) {
  const plan = asked || await offlineLibraryPlan();
  const open = {};
  const missing = [];
  for (const item of plan) {
    const cache = open[item.bucket] || (open[item.bucket] = await caches.open(item.bucket));
    if (!(await cache.match(item.url))) missing.push(item);
  }
  return missing;
}

/** @returns {Promise<{ type: 'OFFLINE_STATUS', total: number, missing: string[], complete: boolean }>} */
async function offlineStatus() {
  const plan = await offlineLibraryPlan();
  const missing = await offlineMissing(plan);
  return {
    type: 'OFFLINE_STATUS',
    total: plan.length,
    missing: missing.map((m) => m.url),
    complete: missing.length === 0,
  };
}

/** A repair already running (two tabs, or a Retry after the page gave up waiting):
    later callers share it instead of downloading every missing file again. */
let _repairInFlight = null;

/** Fetch only the missing files (2 at a time: a reader's own requests share the line), then report from the caches. */
function repairOffline() {
  if (!_repairInFlight) {
    _repairInFlight = repairOfflineOnce().finally(() => { _repairInFlight = null; });
  }
  return _repairInFlight;
}

async function repairOfflineOnce() {
  const status = await repairMissing();
  if (status.complete) await pruneStale([]);   // the new library is whole: the old one can go
  return status;
}

/** The status check; a library that has become whole (cache-on-use filled the gaps) lets the old one go. */
async function checkOffline() {
  const status = await offlineStatus();
  if (status.complete) await pruneStale([]);
  return status;
}

/** Until when the repair or an install begins no further file (HOLD_OFFLINE). */
let _holdUntil = 0;

async function repairMissing() {
  const missing = (await offlineMissing()).sort((a, b) => turnOf(a) - turnOf(b));
  let idx = 0;
  await Promise.allSettled(Array.from({ length: 2 }, async () => {
    while (idx < missing.length) {
      while (Date.now() < _holdUntil) await new Promise((r) => setTimeout(r, 500));
      const item = missing[idx++];
      if (!item) break;   // the other one took the last while this one was held
      try {
        const cache = await caches.open(item.bucket);
        const prefix = item.bucket === CORE_CACHE ? 'vot-core-' : 'vot-corpus-';
        if (await cache.match(item.url)) continue;   // the page fetched it meanwhile
        if (await copyForward(cache, item.url, prefix, item.bucket)) continue;
        const coming = addVerified(cache, item.url, item.hash, true);
        _coming.set(item.url, coming);
        await coming.finally(() => { _coming.delete(item.url); });
      } catch (_e) {
        // Reported by the status below: a file that is still not in its cache is still missing.
      }
    }
  }));
  return offlineStatus();
}

// ── Activate: clean old versioned caches ────────────────────────

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    // Claim already-open tabs BEFORE deleting their old core cache:
    // skipWaiting() alone activates this SW but leaves existing tabs on the
    // old controller, so the 'controllerchange' reload in sw-register.js
    // never fires in them — and once the old cache is gone below, such a tab
    // would 503 offline. claim() is what moves those tabs onto this SW and
    // fires controllerchange.
    await self.clients.claim();
    await pruneStale(await offlineMissing());
  })());
});

/* ── THE OLD LIBRARY STAYS UNTIL THE NEW ONE IS WHOLE (REPORT #10, v06-03, 2026-09-25) ──
   Install is best-effort for everything but the CRITICAL shell: a phone that loses signal
   halfway through a new corpus (5 MB of Bible in one file) still installs, and activate used to
   delete the previous vot-corpus-* / vot-core-* at once. An offline reader was then left with
   neither copy: the Bible, Studies and Answers answered 503. Now a stale bucket is deleted only
   once its kind's new bucket holds every file the offline library needs (offlineMissing, read
   from the caches); until then the stale buckets holding what the new one misses stay
   (staleToDrop), and the fetch paths fall back to them only when a fetch fails: the current
   bucket or the network answers first. The fallback serves corpus files, pictures, fonts and
   offline.html, never an older build's code or shell (oldCopyServes). An old corpus next to
   new code is the trade: marks made offline on an older corpus whose paragraphs later moved
   could sit one paragraph off, against the Bible not opening at all. The repair and the
   status check (sent 9 s after every load, offline-library.js) prune once the new bucket is
   whole. */

/**
 * Delete the stale versioned buckets the new ones no longer need.
 * @param {{ bucket: string }[]} missing  offlineMissing() for the current buckets
 */
async function pruneStale(missing) {
  // A worker only ever prunes buckets OLDER than its own. The page sends CHECK_OFFLINE to the ACTIVE worker 9 s
  // after every load; during an update that is the old worker, whose "stale" buckets would include the ones the
  // new worker is installing into right then (the refutation of 2026-09-25, round 3). So: nothing is pruned while
  // a newer worker is installing or waiting, and a bucket created after this worker's own is never touched.
  const reg = self.registration;
  if (reg && (reg.installing || reg.waiting)) return;
  const keys = await caches.keys();
  const drop = []
    // An old core bucket is worth keeping only for what it may serve offline (oldCopyServes), never for code.
    .concat(await staleToDrop(keys, 'vot-core-', CORE_CACHE, missing.filter((m) => oldCopyServes(m.url)), true))
    .concat(await staleToDrop(keys, 'vot-corpus-', CORPUS_CACHE, missing));
  // One-day design (2026-07-31): the download-on-demand font bucket.
  // Fonts are all vendored + corpus-cached now; reclaim the space.
  if (keys.includes('vot-fonts-v1')) drop.push('vot-fonts-v1');
  await Promise.all(drop.map((key) => caches.delete(key)));
}

/**
 * The stale buckets of one kind that hold nothing the current one misses. Newest first (caches.keys()
 * lists buckets in creation order), a stale bucket is kept while it holds a missing file no bucket kept so
 * far holds: two short installs in a row (the 5 MB Bible failing twice on a weak signal) keep the bucket
 * that still has the Bible, not merely the newest one.
 */
async function staleToDrop(keys, prefix, current, missing, trim = false) {
  // caches.keys() is in creation order: only the buckets created before this worker's own are its to judge.
  const own = keys.indexOf(current);
  if (own < 0) return [];
  const stale = keys.slice(0, own).filter((k) => k.startsWith(prefix));
  let need = missing.filter((m) => m.bucket === current).map((m) => m.url);
  const drop = [];
  for (const key of stale.slice().reverse()) {
    if (!need.length) { drop.push(key); continue; }
    const cache = await caches.open(key);
    const held = [];
    for (const url of need) if (await cache.match(url)) held.push(url);
    if (held.length) {
      need = need.filter((u) => !held.includes(u));
      // trim (old core buckets, lw-engine-22 LOW 5): a bucket kept for a picture or a font keeps only those, not the
      // ~4 MB of code and CSS it can never serve (oldCopyServes); on a full phone that space is the squeeze.
      if (trim) await keepOnly(cache, held);
    } else drop.push(key);
  }
  return drop;
}

/** Delete every entry of a cache but these files (relative './x' urls; the cache may key them absolute). */
async function keepOnly(cache, urls) {
  try {
    const tails = urls.map((u) => u.replace(/^\./, ''));
    for (const req of await cache.keys()) {
      const k = typeof req === 'string' ? req : req.url;
      if (!urls.includes(k) && !tails.some((t) => t !== '/' && k.endsWith(t))) await cache.delete(req);
    }
  } catch (_e) { /* a bucket that cannot be trimmed is kept whole, as before */ }
}

/** The current build's copy: this core bucket, then this corpus bucket. Never an older bucket. */
async function matchCurrent(request, opts) {
  return (await (await caches.open(CORE_CACHE)).match(request, opts))
    || (await (await caches.open(CORPUS_CACHE)).match(request, opts));
}

/** Files an older build's copy can stand in for offline: pictures, fonts, the offline page. Never code:
    an old bundle next to the new ones is a crash at best and old code writing new stores at worst (the
    hazard index.html's own reload guards). */
function oldCopyServes(url) {
  return /\.(jpe?g|png|webp|gif|svg|ico|woff2?|ttf|otf)$/i.test(url) || /\/offline\.html$/.test(url);
}

/* ── THIS BUILD'S BYTES, OR NOT KEPT (sweep W27, 2026-10-13) ──
   A file this worker's buckets lack goes to the network, and right after a deploy the network holds the NEXT
   build: its code ran inside this page, and its corpus files were kept under this build's name. Now every
   file the build names a hash for (ASSET_INTEGRITY for code, ASSET_REVISIONS for the corpus, the timings and
   the reading fonts) is kept only when its bytes are this build's. Another build's are never kept, and the
   worker asks for its own update at once, so the page reloads onto that build (sw-register) instead of at the
   next hourly check. Until then: code and timings answer 503 (another build's code is a crash at best, and
   timings belong to the recordings list of the build that made them: over another build's they light the
   wrong words), and corpus text is the other build's for now, marked (otherBuildCopy) so search never keeps
   an index built from it. Offline, an older library's file stands in the same way: carried into this
   build's bucket when its bytes are this build's, else text marked and timings refused. */

/** The read-along timing files (src/data/audio-sync*.js, bible-sync-<edition>.js). */
const TIMING_FILE = /\/src\/data\/(?:audio-sync(?:-[a-z0-9-]+)?|bible-sync-[a-z0-9-]+)\.js$/;

/** A request's './path' under this worker's folder, the hash maps' key; null outside it. */
function scopeKey(url) {
  const path = new URL(url, self.location.origin).pathname;
  return path.startsWith(SW_DIR) ? './' + path.slice(SW_DIR.length) : null;
}

/** Whether a response's bytes are `want` (read from a clone: the response itself stays unread). */
async function isThisBuilds(response, want) {
  return (await sha256Stripped(await response.clone().arrayBuffer())) === want;
}

/** The network holds another build: look for it now, not at the page's next check (at most once a minute). With
    `failed` (a 503: another build's code or timings, so what the page asked for did not load), also tell the pages
    (ANOTHER_BUILD); the build reg.update() finds takes over on its own once installed (takeOver). Another build's TEXT is
    served (marked) and told nobody: the reader is reading it. @param {boolean} [failed] */
let _updateAskedAt = 0;
function askForUpdate(failed) {
  if (failed) try {
    Promise.resolve(self.clients.matchAll({ type: 'window' }))
      .then((all) => { for (const c of all || []) { try { c.postMessage({ type: 'ANOTHER_BUILD' }); } catch (_e) { /* gone */ } } })
      .catch(() => {});
  } catch (_e) { /* no clients API */ }
  const reg = self.registration;
  if (!reg || typeof reg.update !== 'function' || Date.now() - _updateAskedAt < 60 * 1000) return;
  _updateAskedAt = Date.now();
  try { Promise.resolve(reg.update()).catch(() => { /* offline: the page's own check finds it later */ }); } catch (_e) { /* likewise */ }
}

/**
 * Another build's corpus file, for this page to read for now: its bytes and one more line, which puts its path on
 * window.__votOtherCorpus (search/cache.js: an index built from it is never kept). Not a script: served as it is.
 * @param {Response} response
 * @param {string} key  its scopeKey
 */
async function otherBuildCopy(response, key) {
  if (!/\.js$/.test(key)) return response;
  const body = new Uint8Array(await response.arrayBuffer());
  const line = new TextEncoder().encode('\n;(window.__votOtherCorpus = window.__votOtherCorpus || []).push(' + JSON.stringify(key) + ');\n');
  const out = new Uint8Array(body.length + line.length);
  out.set(body);
  out.set(line, body.length);
  const headers = new Headers(response.headers);
  headers.delete('content-length');
  return new Response(out, { status: response.status, statusText: response.statusText, headers });
}

// ── Message: the page asks a waiting build to take over ────
// A build skips waiting by itself once it has installed (takeOver above), so this is the second door: a page
// that finds a build waiting all the same (sw-register.js, step 4) asks, and it takes over. No conditions:
// from 2026-10-23 to 2026-11-20 (up1) it refused while another window was on screen or busy.
self.addEventListener('message', (event) => {
  if (event.data && event.data.type === 'SKIP_WAITING') {
    const work = takeOver();
    if (typeof event.waitUntil === 'function') event.waitUntil(work);
  }
  // GET_VERSION — let the PAGE ask which build is actually serving it.
  //
  // Added 2026-08-11 after a long misdiagnosis: the owner could not distinguish
  // "my change is live but the cache is stale" from "my change was never
  // published", because nothing in the app reported a build identity. Both look
  // identical from the reader's chair (old content on screen), and the natural
  // response — clearing caches — cannot fix an unpushed branch, so the real cause
  // stayed hidden across several attempts.
  //
  // CACHE_VERSION cannot be baked into the page or a bundle: it is a hash OVER
  // those files (see tools/sync-sw-version.js), so writing it into one of them
  // would be circular. The service worker is the only place that both knows the
  // version and is excluded from the hashed set — so the page asks it.
  // B5: the offline library's status and repair (offlineStatus / repairOffline
  // above). Answered on the caller's MessageChannel port, like GET_VERSION.
  // waitUntil keeps the worker alive through a repair's downloads; a failure to
  // read the caches answers "not complete", never "complete".
  if (event.data && event.data.type === 'HOLD_OFFLINE') _holdUntil = Date.now() + 3000;
  if (event.data && (event.data.type === 'CHECK_OFFLINE' || event.data.type === 'REPAIR_OFFLINE')) {
    const work = (event.data.type === 'REPAIR_OFFLINE' ? repairOffline() : checkOffline())
      .catch((err) => ({
        type: 'OFFLINE_STATUS', total: 0, missing: [], complete: false,
        error: String((err && err.message) || err),
      }))
      .then((status) => {
        if (event.ports && event.ports[0]) event.ports[0].postMessage(status);
        else if (event.source) event.source.postMessage(status);
      });
    if (typeof event.waitUntil === 'function') event.waitUntil(work);
  }
  if (event.data && event.data.type === 'GET_VERSION') {
    const reply = {
      type: 'VERSION',
      cacheVersion: CACHE_VERSION,
      corpusVersion: CORPUS_VERSION,
    };
    // Prefer the MessageChannel port the caller supplied; fall back to posting
    // back to the asking client so a portless caller still gets an answer.
    if (event.ports && event.ports[0]) {
      event.ports[0].postMessage(reply);
    } else if (event.source) {
      event.source.postMessage(reply);
    }
  }
});

// ── Song votes: Background Sync drains the outbox (sy4-3) ───────
// Corbin 2026-10-22: a 👍 made with no signal sends when the link is back, even
// with the app closed. The page keeps the outbox in IDB ('votreader' / meta /
// 'song-votes-outbox', utils/song-votes.js) and registers the 'song-votes' sync
// tag when a send fails; the browser fires it once online. Only 👍 or its
// clearing is ever in it (👎 never leaves the device). The Worker is idempotent
// per (install, song, at): a vote the page also sent is harmless. The database
// is opened at its current version only: a worker must never create or
// upgrade the app's database (an upgrade here is aborted).
const SONG_VOTE_URL = 'https://votes.votreader.workers.dev/v1/vote';
const SONG_VOTE_OUTBOX = 'song-votes-outbox';
const SONG_VOTE_MAX_AGE_MS = 89 * 24 * 3600 * 1000;

function openAppDb() {
  return new Promise((resolve) => {
    let req;
    try { req = indexedDB.open('votreader'); } catch (_e) { resolve(null); return; }
    req.onupgradeneeded = () => { try { req.transaction.abort(); } catch (_e) { /* the open fails below */ } };
    req.onsuccess = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains('meta')) { db.close(); resolve(null); return; }
      db.onversionchange = () => { try { db.close(); } catch (_e) { /* closing */ } };
      resolve(db);
    };
    req.onerror = () => resolve(null);
    req.onblocked = () => resolve(null);
  });
}

function metaOp(db, mode, fn) {
  return new Promise((resolve, reject) => {
    const tx = db.transaction('meta', mode);
    let out;
    fn(tx.objectStore('meta'), (v) => { out = v; });
    tx.oncomplete = () => resolve(out);
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error);
  });
}

const SONG_VOTE_CHUNK_SEP = '#chunk:';
const SONG_VOTE_CHUNK_CHARS = 16000;
const SONG_VOTE_TIMEOUT_MS = 10000;

function readMetaEntry(store, key, done) {
  const r = store.get(key);
  r.onsuccess = () => {
    const v = r.result;
    if (!v || typeof v !== 'object' || Array.isArray(v) || v.__votChunks !== 1 || typeof v.gen !== 'string' || typeof v.n !== 'number' || typeof v.len !== 'number') {
      done(v);
      return;
    }
    if (v.n === 0) {
      try { done(v.len === 0 ? JSON.parse('') : null); } catch (_e) { done(null); }
      return;
    }
    const parts = new Array(v.n);
    let left = v.n;
    let bad = false;
    for (let i = 0; i < v.n; i++) {
      const pReq = store.get(key + SONG_VOTE_CHUNK_SEP + v.gen + ':' + String(i).padStart(5, '0'));
      pReq.onsuccess = () => {
        if (bad) return;
        if (typeof pReq.result !== 'string') { bad = true; done(null); return; }
        parts[i] = pReq.result;
        if (--left === 0) {
          const text = parts.join('');
          if (text.length !== v.len) { done(null); return; }
          try { done(JSON.parse(text)); } catch (_e) { done(null); }
        }
      };
    }
  };
}

function writeMetaEntry(store, key, value) {
  let json = '';
  try { json = JSON.stringify(value); } catch (_e) { json = ''; }
  if (!json || json.length <= SONG_VOTE_CHUNK_CHARS) {
    if (typeof IDBKeyRange !== 'undefined') {
      store.delete(IDBKeyRange.bound(key + SONG_VOTE_CHUNK_SEP, key + SONG_VOTE_CHUNK_SEP + '\uffff'));
    }
    store.put(value, key);
    return;
  }
  const gen = Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
  const n = Math.ceil(json.length / SONG_VOTE_CHUNK_CHARS);
  for (let i = 0; i < n; i++) {
    store.put(json.slice(i * SONG_VOTE_CHUNK_CHARS, (i + 1) * SONG_VOTE_CHUNK_CHARS), key + SONG_VOTE_CHUNK_SEP + gen + ':' + String(i).padStart(5, '0'));
  }
  if (typeof IDBKeyRange !== 'undefined') {
    store.delete(IDBKeyRange.bound(key + SONG_VOTE_CHUNK_SEP, key + SONG_VOTE_CHUNK_SEP + gen + ':', false, true));
    store.delete(IDBKeyRange.bound(key + SONG_VOTE_CHUNK_SEP + gen + ':\uffff', key + SONG_VOTE_CHUNK_SEP + '\uffff', true, false));
  }
  store.put({ __votChunks: 1, gen, n, len: json.length }, key);
}

async function postSongVote(body) {
  if (!body || Date.now() - Number(body.at) > SONG_VOTE_MAX_AGE_MS) return 'drop';
  const ctl = typeof AbortController === 'function' ? new AbortController() : null;
  const timer = ctl ? setTimeout(() => { try { ctl.abort(); } catch (_e) { /* aborted */ } }, SONG_VOTE_TIMEOUT_MS) : 0;
  try {
    const res = await fetch(SONG_VOTE_URL, {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body),
      credentials: 'omit', cache: 'no-store',
      ...(ctl ? { signal: ctl.signal } : {}),
    });
    if (res.status >= 200 && res.status < 300) return 'sent';
    return res.status === 400 ? 'drop' : 'keep';
  } catch (_e) {
    return 'keep';
  } finally {
    if (timer) clearTimeout(timer);
  }
}

async function drainSongVotes() {
  const db = await openAppDb();
  if (!db) return;
  let outbox;
  try {
    outbox = await metaOp(db, 'readonly', (store, done) => readMetaEntry(store, SONG_VOTE_OUTBOX, done));
  } finally {
    try { db.close(); } catch (_e) { /* closed */ }
  }
  if (!outbox || typeof outbox !== 'object') return;
  const list = Object.values(outbox).filter((b) => b && typeof b.song === 'string').sort((a, b) => a.at - b.at);
  const settled = [];
  let kept = false;
  for (const body of list) {
    const r = await postSongVote(body);
    if (r === 'keep') { kept = true; break; }
    settled.push(body);
  }
  if (settled.length) {
    const db2 = await openAppDb();
    if (db2) {
      try {
        // Remove what was sent, unless a newer vote for the song took its place meanwhile.
        await metaOp(db2, 'readwrite', (store, done) => {
          readMetaEntry(store, SONG_VOTE_OUTBOX, (curRaw) => {
            if (curRaw === null) { done(undefined); return; }
            const cur = curRaw && typeof curRaw === 'object' ? { ...curRaw } : {};
            for (const b of settled) {
              const c = cur[b.song];
              if (c && c.at === b.at && c.v === b.v) delete cur[b.song];
            }
            writeMetaEntry(store, SONG_VOTE_OUTBOX, cur);
            done(undefined);
          });
        });
      } finally {
        try { db2.close(); } catch (_e) { /* closed */ }
      }
    }
  }
  // A rejection asks the browser to fire the sync again later (its own backoff).
  if (kept) throw new Error('song votes wait for the network');
}

self.addEventListener('sync', (event) => {
  if (event.tag === 'song-votes') event.waitUntil(drainSongVotes());
  if (event.tag === 'mail') event.waitUntil(navigator.locks ? navigator.locks.request(MAIL_DB, drainMail) : drainMail());
});

// ── A message to the maker: Background Sync empties the outbox (ov3-mail) ──
// utils/mailbox.js keeps each message as 'out:<id>' in a database of its own
// ('votreader-mail', store 'box') and asks for the sync 'mail' when it is sent,
// so one written offline goes later with the app closed. The Worker takes the
// same id once (mail/README.md). The lock keeps this and an open page from
// sending the same pictures twice.
const MAIL_URL = 'https://mail.votreader.workers.dev/v1/message';
const MAIL_DB = 'votreader-mail';

function mailBox(mode, fn) {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(MAIL_DB);
    // Never made here: a phone where nobody wrote has none.
    req.onupgradeneeded = () => req.transaction.abort();
    req.onerror = (e) => { e.preventDefault(); resolve(undefined); };
    req.onsuccess = () => {
      const db = req.result;
      let out;
      const tx = db.transaction('box', mode);
      fn(tx.objectStore('box'), (v) => { out = v; });
      tx.oncomplete = () => { db.close(); resolve(out); };
      tx.onabort = () => { db.close(); reject(tx.error); };
    };
  });
}

async function postMail(item) {
  const form = new FormData();
  form.set('m', JSON.stringify({ id: item.id, words: item.words, helps: item.helps, answer: item.answer }));
  item.pics.forEach((p) => form.append('p', p, 'p.jpg'));
  const res = await fetch(MAIL_URL, { method: 'POST', body: form, credentials: 'omit', cache: 'no-store', referrerPolicy: 'no-referrer' });
  return res.status;
}

async function drainMail() {
  const list = await mailBox('readonly', (store, done) => { store.getAll(IDBKeyRange.bound('out:', 'out:~')).onsuccess = (e) => done(e.target.result); });
  for (const item of (list || []).sort((a, b) => a.at - b.at)) {
    if (item.state === 'refused') continue;
    const status = await postMail(item);                      // no network: this throws, and the browser asks again
    if (status >= 200 && status < 300) await mailBox('readwrite', (store) => store.delete('out:' + item.id));
    else if (status === 429 || status >= 500) throw new Error('a message waits for later');
    // Closed (410) or refused (400, 413, 415): the page finds it in the box and says so.
  }
}

// ── Fetch: cache-first for core, cache-on-use for corpus ────────

self.addEventListener('fetch', (event) => {
  const url = new URL(event.request.url);

  if (event.request.method !== 'GET') return;
  // Same-origin only. Cross-origin requests (Garden images on github.com /
  // *.githubusercontent.com) pass straight to the network — the SW caches
  // nothing for them and shouldn't proxy opaque cross-origin responses. (This
  // is why the Garden is the one online-only feature on web; see offline.html.)
  if (url.origin !== self.location.origin) return;

  // Recordings saved for offline on the web (cf1): the player points a saved
  // one at <scope>/offline-audio/<tag>/<file>.mp3 and this answers from
  // OFFLINE_AUDIO_CACHE, byte ranges included (Safari will not play media
  // without 206s). A saved one comes here whatever the signal (downloads brief
  // 2026-10-23, item 2); one not saved streams from GitHub's own URL.
  const savedAudio = OFFLINE_AUDIO_PATH.exec(url.pathname);
  if (savedAudio) {
    event.respondWith(offlineAudioResponse(event.request, OFFLINE_AUDIO_RELEASES + savedAudio[1] + '/' + savedAudio[2]));
    return;
  }

  // The on-device meaning search (src/search/semantic.js): its files are kept in their own
  // cache, fetched once and never again (see SEMANTIC_CACHE).
  if (SEMANTIC_PATH.test(url.pathname)) {
    event.respondWith(semanticResponse(event, SEMANTIC_MANIFEST.test(url.pathname)));
    return;
  }

  // What's new (up1): the list the deploy writes beside index.html after the release is built, so no build's
  // precache or integrity map can name it. Straight to the network, never kept: an old copy would announce an
  // older release. Offline the page says nothing.
  if (url.pathname === SW_DIR + 'whats-new.json') return;

  // An older build's page asking for a screen bundle this build folded into bundle-d (lz1): reload it onto this build.
  if (url.pathname.startsWith(SW_DIR) && RETIRED_SCREEN_FILE.test(url.pathname.slice(SW_DIR.length))) {
    event.respondWith(retiredScreenResponse(url.pathname));
    return;
  }

  // A shared link (…/app/the-wide-path?p=letter:the-wide-path:3, src/utils/passage-link.js): the small file at that name
  // is for the messenger's card. Here the app opens on it at once, with no signal too.
  if (event.request.mode === 'navigate' && url.pathname.startsWith(SW_DIR) && LINK_NAME.test(url.pathname.slice(SW_DIR.length)) && LINK_ASK.test(url.search)) {
    event.respondWith(Response.redirect(new URL(SW_DIR + url.search, url).href));
    return;
  }

  // Songs of the Letters (2026-09-24, catalog-schema.md "App side"). On the
  // PWA's own origin, beside /app/: the mp3 shards (/songs-<n>/) PASS THROUGH —
  // 3 MB range-requested media the SW must not proxy or pin — and the catalog,
  // covers and lyrics (/songs/) are stale-while-revalidate: shown at once from
  // the last copy, refreshed for next time. (The APK never registers this
  // worker; it reaches the same host cross-origin, straight to the network.)
  // The catalog itself is network-first (n3-06, networkFirstCatalog).
  if (/^\/songs-\d+\//.test(url.pathname)) return;
  if (url.pathname === '/songs/catalog.json') {
    event.respondWith(networkFirstCatalog(event));
    return;
  }
  // platform-8: a cover is named by its song id and never changes, so a kept one answers alone; a lyric is text a
  // correction can reach, so it stays stale-while-revalidate (the audit measured those asks as mostly 304s).
  if (url.pathname.startsWith('/songs/thumbs/')) {
    event.respondWith(cacheFirstSongFile(event.request));
    return;
  }
  if (url.pathname.startsWith('/songs/lyrics/')) {
    event.respondWith(staleWhileRevalidate(event));
    return;
  }

  const filename = url.pathname.split('/').pop();
  // SW1: the dist corpus bundles AND the raw-injected corpus DATA files
  // (src/data/bible-studies.js + the bible-<code>.js alt-translations) are served
  // from the stable corpus cache, so Studies + alt-translations work offline like
  // the rest of the reader (studies precached on install; translations on use).
  // ANY runtime-injected src/data/*.js belongs in the STABLE corpus cache. This
  // was `/src/data/bible-[a-z-]+\.js$/` and therefore missed
  // src/data/scripture-web-data.js (2.6 MB, injected by ScriptureWebScreen), which
  // fell through to coreFirst — where it is not in CORE_ASSETS, so it was never
  // cached on use and the Scripture Web could not work offline at all. It only
  // appeared to work because CORPUS_PRECACHE lists it and coreFirst's
  // caches.match() searches EVERY bucket, so an install-time precache hit covered
  // for the miss; if that best-effort precache failed, the screen was
  // network-only forever. Every file this pattern can match is large,
  // version-stamped corpus data by nature (the alternate translations,
  // bible-studies, the cross-reference graph), so the general rule is correct and
  // survives the next data file landing here. Keep in sync with
  // tools/list-runtime-src-assets.js, which derives the same set for the deploy.
  const isCorpusData = /\/src\/data\/[a-z0-9-]+\.js$/.test(url.pathname);
  // Reading Fonts ride the stable corpus cache too (never change; must
  // not re-download on app-version bumps). corpusFirst also caches-on-use,
  // so a font missed by the best-effort install precache still becomes
  // offline-permanent the first time it renders.
  const isReadingFont = url.pathname.includes('/fonts/reading/');
  if (CORPUS_BUNDLES.has(filename) || isCorpusData || isReadingFont) {
    event.respondWith(corpusFirst(event.request));
    return;
  }

  event.respondWith(coreFirst(event.request));
});

async function coreFirst(request) {
  const navigate = request.mode === 'navigate';
  // A navigation with a query (a ?p= share link, a ?utm= tag) boots this build's cached shell online too
  // (W27): the network's index.html may be the next build's, next to this build's cached bundles.
  const cached = await matchCurrent(request, navigate ? { ignoreSearch: true } : undefined);
  if (cached) return cached;

  try {
    const response = await fetch(request);
    // W27: code this build names a hash for is this build's bytes, kept, or a 503 (THIS BUILD'S BYTES above).
    // Not a navigation: install guarantees this build's shell in its bucket, and a document the network
    // answered is reloaded onto its own worker when that worker claims it (sw-register).
    const key = navigate ? null : scopeKey(request.url);
    const want = key && ASSET_INTEGRITY[key];
    // h1104-19: a picture, icon or UI font the install's best-effort pass missed is kept here too, when its bytes are
    // this build's (ASSET_REVISIONS), or it showed online and never offline. Another build's is shown, never kept:
    // a picture is not code, so it is no reason for a 503.
    const revision = !want && key && ASSET_REVISIONS[key];
    if ((want || revision) && response.ok && !response.redirected) {
      if (!(await isThisBuilds(response, want || revision))) {
        if (revision) return response;
        askForUpdate(true);
        return new Response('Another build', { status: 503, statusText: 'Service Unavailable' });
      }
      try { await (await caches.open(CORE_CACHE)).put(request, response.clone()); } catch (_e) { /* quota: still serve */ }
    }
    return response;
  } catch (_e) {
    // Offline: an older build's copy of a picture or font, kept while this build's library is
    // incomplete (pruneStale). Never an older build's code (oldCopyServes).
    if (request.mode !== 'navigate' && oldCopyServes(new URL(request.url, self.location.origin).pathname)) {
      const kept = await caches.match(request);
      if (kept) return kept;
    }
    if (request.mode === 'navigate') {
      // SW-2: a deep link carrying a query string (…/index.html?x=1, …/?utm=…) misses
      // the exact-match cache; fall back to the precached shell (ignoreSearch) so the
      // app still boots offline, before serving the offline page. THIS build's shell:
      // a kept older core bucket holds an older index.html, and it was created first.
      const shell = await matchCurrent('./index.html', { ignoreSearch: true });
      if (shell) return shell;
      const offline = (await matchCurrent('./offline.html')) || (await caches.match('./offline.html'));
      if (offline) return offline;
    }
    return new Response('Offline', { status: 503, statusText: 'Service Unavailable' });
  }
}

/* The songs bucket. Not versioned by CACHE_VERSION or CORPUS_VERSION, so a
   deploy's activate leaves it alone (it deletes only stale vot-core-* /
   vot-corpus-*): the catalog and covers belong to the songs sites, which
   publish on their own day, not to this build. */
const SONGS_CACHE = 'vot-songs-v1';

async function staleWhileRevalidate(event) {
  const request = event.request;
  const cache = await caches.open(SONGS_CACHE);
  const cached = await cache.match(request);
  const network = fetch(request).then(async (response) => {
    // Only a clean answer replaces the copy: never a 404, a 5xx, or a redirect
    // (a captive portal's page would otherwise become "the catalog").
    if (response && response.ok && !response.redirected) {
      try { await cache.put(request, response.clone()); } catch (_e) { /* quota: still serve */ }
    }
    return response;
  }).catch(() => null);
  if (cached) {
    // The refresh outlives this response: keep the worker alive until it lands.
    if (typeof event.waitUntil === 'function') event.waitUntil(network);
    return cached;
  }
  const response = await network;
  return response || new Response('Songs not available offline', { status: 503, statusText: 'Service Unavailable' });
}

/** A song's cover: the kept copy, else the network's, kept when it answers cleanly (platform-8). */
async function cacheFirstSongFile(request) {
  const cache = await caches.open(SONGS_CACHE);
  const cached = await cache.match(request);
  if (cached) return cached;
  let response = null;
  try { response = await fetch(request); } catch (_e) { response = null; }
  if (response && response.ok && !response.redirected) {
    try { await cache.put(request, response.clone()); } catch (_e) { /* quota: still serve */ }
  }
  return response || new Response('Songs not available offline', { status: 503, statusText: 'Service Unavailable' });
}

/* TAKEN DOWN, DROPPED (platform-8, audit 2026-11-23). Covers and lyrics stayed in the songs bucket after their song
   was hidden or delisted (537 of 2,150 songs hidden then). A fresh catalog drops every kept cover and lyric of a song
   it hides or no longer lists, on any link (it fetches nothing). A catalog that lists no songs drops nothing: that is
   a broken answer, not a takedown of the whole catalog. */
const SONG_FILE = /^\/songs\/(?:thumbs\/\d+|lyrics)\/([0-9a-f]{12})\.(?:webp|json)$/;
async function pruneSongFiles(catalogResponse) {
  let catalog = null;
  try { catalog = await catalogResponse.json(); } catch (_e) { return; }
  const songs = catalog && Array.isArray(catalog.songs) ? catalog.songs : [];
  const listed = new Set(songs.filter((x) => x && !x.hid && SONG_THUMB_ID.test(x.id)).map((x) => x.id));
  if (!listed.size) return;
  const cache = await caches.open(SONGS_CACHE);
  for (const key of await cache.keys()) {
    let path = '';
    try { path = new URL(typeof key === 'string' ? key : key.url).pathname; } catch (_e) { continue; }
    const m = SONG_FILE.exec(path);
    if (m && !listed.has(m[1])) { try { await cache.delete(key); } catch (_e) { /* the next catalog tries again */ } }
  }
}

/* n3-06: the catalog is the one songs file that changes in place (a takedown
   hides a song, a publish adds some), so the network's answer wins: stale-while-
   revalidate answered with the previous launch's copy and a takedown reached a
   web reader a launch late. The copy answers only when the network fails,
   answers badly (not ok, or redirected: a captive portal), or takes longer than
   SONGS_CATALOG_WAIT_MS; a slow answer still lands for the next ask. Covers
   and lyrics are named by song id and never change: they stay SWR. */
const SONGS_CATALOG_WAIT_MS = 4000;

/* The copy, marked X-VOT-Fallback: 1 so the page (song-catalog.js) knows it got
   no fresh answer and asks again when the link returns. */
function markedCopy(cached) {
  try {
    const headers = new Headers(cached.headers);
    headers.set('X-VOT-Fallback', '1');
    return new Response(cached.body, { status: cached.status, statusText: cached.statusText, headers });
  } catch (_e) {
    return cached;
  }
}

async function networkFirstCatalog(event) {
  const request = event.request;
  const cache = await caches.open(SONGS_CACHE);
  const network = fetch(request).then(async (response) => {
    if (response && response.ok && !response.redirected) {
      try { await cache.put(request, response.clone()); } catch (_e) { /* quota: still serve */ }
      if (typeof event.waitUntil === 'function') {
        event.waitUntil(pruneSongFiles(response.clone()).catch(() => {}));
        event.waitUntil(warmSongThumbs(response.clone()));
      }
    }
    return response;
  }).catch(() => null);
  // The request outlives a copy answered after the wait: keep the worker alive until it lands.
  if (typeof event.waitUntil === 'function') event.waitUntil(network);
  let timer = null;
  const late = new Promise((resolve) => { timer = setTimeout(() => resolve('late'), SONGS_CATALOG_WAIT_MS); });
  const first = await Promise.race([network, late]);
  clearTimeout(timer);
  if (first !== 'late' && first && first.ok && !first.redirected) return first;
  const cached = await cache.match(request);
  if (cached) return markedCopy(cached);
  const response = first === 'late' ? await network : first;
  return response || new Response('Songs not available offline', { status: 503, statusText: 'Service Unavailable' });
}

/* mw16 (seam walk 2026-10-22, O2): a letter's song covers came only from the
   covers a reader had already seen online, so a letter first opened offline
   showed the plain note tile. After a fresh catalog, the 256 px cover of every
   listed song (~8.6 KB each: 1,613 covers were 13.85 MB on 11-23, and it grows
   with the catalog) is fetched into the songs
   bucket in the background: a pause first so a launch's own requests go
   ahead, a few at a time, only the ones the bucket lacks (covers are named by
   song id and never change), and it stops at the first network failure. One
   run at a time: a catalog that lands during a run is warmed right after it
   (the newest one only); an interrupted run continues after the next catalog.
   Never on Data Saver or mobile data (web-platform-n2, audit 2026-11-23): there
   the covers come as the reader sees them. */
const SONG_THUMB_WARM_DELAY_MS = 15000;
const SONG_THUMB_WARM_AT_ONCE = 3;
const SONG_THUMB_ID = /^[0-9a-f]{12}$/;   // audio-track.js SONG_ID: the page builds no cover URL for any other id
let songThumbWarm = null;
let songThumbWarmNext = null;

/** Data Saver, or the browser says mobile data (Chrome gives a worker navigator.connection; elsewhere it cannot tell). */
function meteredLink() {
  const conn = self.navigator && /** @type {any} */ (self.navigator).connection;
  return !!(conn && (conn.saveData || conn.type === 'cellular'));
}

function warmSongThumbs(catalogResponse) {
  songThumbWarmNext = catalogResponse;
  if (!songThumbWarm) songThumbWarm = drainSongThumbWarm();
  return songThumbWarm;
}

async function drainSongThumbWarm() {
  while (songThumbWarmNext) {
    const run = songThumbWarmNext;
    songThumbWarmNext = null;
    try { await runSongThumbWarm(run); } catch (_e) { /* best effort: the next catalog tries again */ }
  }
  // The same synchronous step as the last check above: no catalog can queue in between and be dropped.
  songThumbWarm = null;
}

async function runSongThumbWarm(catalogResponse) {
  let catalog = null;
  try { catalog = await catalogResponse.json(); } catch (_e) { return; }
  const songs = catalog && Array.isArray(catalog.songs) ? catalog.songs : [];
  const urls = songs.filter((s) => s && !s.hid && SONG_THUMB_ID.test(s.id))
    .map((s) => new URL('/songs/thumbs/256/' + s.id + '.webp', self.location.origin).href);
  if (!urls.length) return;
  await new Promise((resolve) => setTimeout(resolve, SONG_THUMB_WARM_DELAY_MS));
  if (meteredLink()) return;
  const cache = await caches.open(SONGS_CACHE);
  const have = new Set((await cache.keys()).map((k) => (typeof k === 'string' ? k : k.url)));
  const todo = urls.filter((u) => !have.has(u));
  let next = 0;
  let offline = false;
  const worker = async () => {
    while (!offline && !meteredLink() && next < todo.length) {
      const url = todo[next++];
      try {
        const response = await fetch(url);
        if (response && response.ok && !response.redirected) await cache.put(url, response);
      } catch (_e) {
        offline = true;
      }
    }
  };
  await Promise.all(Array.from({ length: SONG_THUMB_WARM_AT_ONCE }, worker));
}

async function corpusFirst(request) {
  const cached = await matchCurrent(request);
  if (cached) return cached;
  const key = scopeKey(request.url);
  const want = key && (ASSET_INTEGRITY[key] || ASSET_REVISIONS[key]);
  const coming = key && _coming.get(key);
  if (coming) {
    const kept = await coming.then(() => matchCurrent(request), () => null);
    if (kept) return kept;
  }

  try {
    // cache:'reload' for the same reason the install precache uses it — this
    // response gets PINNED under the versioned corpus key until the next
    // CORPUS_VERSION bump, so it must not come from a stale HTTP-cache copy.
    const response = await fetch(request, { cache: 'reload' });
    // SW-4: don't cache a REDIRECTED response — corpus URLs are exact same-origin
    // file paths with no expected redirect, so a redirect signals something unusual
    // (a captive portal / proxy); caching it would pin the wrong bytes under the
    // corpus URL. response.ok already excludes 4xx/5xx.
    if (response.ok && !response.redirected) {
      // W27: another build's bytes are never kept under this build's name (THIS BUILD'S BYTES above).
      if (want && !(await isThisBuilds(response, want))) {
        if (TIMING_FILE.test(key)) { askForUpdate(true); return new Response('Another build\'s timings', { status: 503, statusText: 'Service Unavailable' }); }
        askForUpdate();
        return otherBuildCopy(response, key);
      }
      const cache = await caches.open(CORPUS_CACHE);
      // SW2: await the put so respondWith keeps the SW alive until the corpus
      // bytes are committed — a fire-and-forget put can be killed mid-write,
      // forcing a re-fetch. Guard it so a cache-write failure (e.g. quota) still
      // serves the response we already hold.
      try { await cache.put(request, response.clone()); } catch (_e) { /* still serve */ }
    }
    return response;
  } catch (_e) {
    // Offline: the previous corpus, kept while this one is incomplete (pruneStale), still reads. A file whose
    // bytes are this build's is carried into this build's bucket; another build's text is marked, and its
    // timings never paint over this build's recordings (W27).
    try {
      if (want && await copyForward(await caches.open(CORPUS_CACHE), key, 'vot-corpus-', CORPUS_CACHE)) {
        const carried = await matchCurrent(request);
        if (carried) return carried;
      }
      if (!(key && TIMING_FILE.test(key))) {
        const kept = await caches.match(request);
        if (kept) return want ? await otherBuildCopy(kept, key) : kept;
      }
    } catch (_e2) { /* a copy that cannot be read: not available */ }
    return new Response('Corpus not available offline', {
      status: 503,
      statusText: 'Service Unavailable',
    });
  }
}

/* ── Recordings saved for offline on the web (cf1, Corbin 2026-09-26) ──
   The page saves a recording through the relay (audio.votreader.workers.dev: the
   release downloads answer without CORS) into OFFLINE_AUDIO_CACHE, keyed by its
   GitHub URL, and plays it from <scope>/offline-audio/<tag>/<file>.mp3. This is
   the reader's own data: activate never deletes it (pruneStale touches only stale
   vot-core-* / vot-corpus-*), and only the reader's Remove does. A media element
   asks in byte ranges (Safari's first ask is bytes=0-1, and it will not play a
   file answered without a 206), so a range is cut from the stored bytes. */
const OFFLINE_AUDIO_CACHE = 'vot-offline-audio-v1';

/* MEANING SEARCH, KEPT (path to 500, 2026-10-05). The on-device model, its runtime and the
   passage vectors (~70 MB, <scope>/semantic/) are fetched once, in the background
   (sw-register.js warmMeaningSearch) or when Search first needs them, and kept in their own
   cache: no deploy deletes it (pruneStale touches only vot-core-* / vot-corpus-*). Every file
   but the manifest is named by its version or its bytes (units-<sha>.bin), so a stored copy is
   never stale: cache-first, forever. The manifest names the current ones and is asked of the
   network first, the stored one answering offline; semantic.js deletes the files it no longer
   names. */
const SEMANTIC_CACHE = 'vot-semantic-v1';
const SEMANTIC_PATH = /\/semantic\/[A-Za-z0-9][A-Za-z0-9._/-]{0,120}$/;
const SEMANTIC_MANIFEST = /\/semantic\/manifest\.json$/;

/** The files on their way (web-platform-n1): a second ask for one waits for the first's copy, never a second download. */
/** @type {Map<string, Promise<void>>} */
const semanticInFlight = new Map();

/** @param {any} event @param {boolean} networkFirst */
async function semanticResponse(event, networkFirst) {
  const request = event.request;
  const cache = await caches.open(SEMANTIC_CACHE);
  /** @type {(() => void)|null} */ let landed = null;
  if (!networkFirst) {
    const hit = await cache.match(request);
    if (hit) return hit;
    const pending = semanticInFlight.get(request.url);
    if (pending) {
      await pending;
      const kept = await cache.match(request);
      if (kept) return kept;
    } else {
      // set in the same step as the look above: an ask that comes while this one waits for its answer finds it
      semanticInFlight.set(request.url, new Promise((res) => { landed = () => { semanticInFlight.delete(request.url); res(); }; }));
    }
  }
  const done = () => { if (landed) landed(); };
  let response;
  try {
    response = await fetch(request, { cache: networkFirst ? 'no-cache' : 'reload' });
  } catch (_e) {
    done();
    const hit = await cache.match(request);
    return hit || new Response('Not available offline', { status: 503, statusText: 'Service Unavailable' });
  }
  // a redirect is a captive portal or a proxy, not the file: never pinned (SW-4). A store that refuses the
  // copy (full storage, common on iOS) loses only the copy: the page still gets the good download, which
  // used to become a 503 and turn meaning search off for the session (sweep W35).
  // THE ANSWER AT ONCE (web-platform-n1, audit 2026-11-23): the page gets the response as soon as its headers
  // arrive and the copy is stored as the bytes stream in. Awaiting the store held the headers back until the whole
  // file was in, and semantic.js gives up on a file that sends nothing for 45 s: under about 7 Mbps the meaning
  // files never arrived, and the worker's orphaned downloads ran on beside the next try.
  if (response && response.ok && !response.redirected) {
    const store = cache.put(request, response.clone()).catch(() => { /* full store: served, not kept */ }).then(done);
    if (typeof event.waitUntil === 'function') event.waitUntil(store);
  } else {
    done();
  }
  return response;
}

/* THE RETIRED SCREEN BUNDLES (lz1, 2026-10-13). bundle-e..h.js and screens-e..h.min.css were folded into bundle-d.js
   and app.min.css; no build after that one asks for them and the server no longer has them. An OLDER build's page that
   this worker claims still lazy-loads them by name when the reader opens Settings, Search, the Scripture Web, Notes or the
   Listening Library. Their sw-register reloads a claimed page only when it started controlled (this one's also when
   another build claims it, sweep W26), so a page whose first worker claimed it never learns of the takeover: its loader
   would get a 404 and show "Couldn't load this section." with a Try again that 404s forever. So this worker answers
   those names itself, offline too: the stylesheet is empty (the old loader waits on it before the script) and the script does what the old build's own update reload does (sw-register
   reloadNow: mark it, let the page save, reload), at most once a minute per tab so a page that somehow asks again cannot
   loop. Only this worker's own dist/ (another folder of the origin keeps its files). Keep it while older builds can still
   be open; a future file must not reuse these names. */
const SW_DIR = (self.location.pathname || '/').replace(/[^/]*$/, '');
/* A shared link: a page's name, and what it asks the app for. privacy.html and the other pages here have neither. */
const LINK_NAME = /^[\w-]+$/;
const LINK_ASK = /[?&](p|songs|garden|plan)=./;
const RETIRED_SCREEN_FILE = /^dist\/(?:bundle-[e-h]\.js|screens-[e-h]\.min\.css)$/;
const RETIRED_BUNDLE_RELOAD = [
  '(function () {',
  "  var key = 'vot-retired-bundle-reload';",
  '  try {',
  '    if (Date.now() - (Number(sessionStorage.getItem(key)) || 0) < 60000) return;',
  '    sessionStorage.setItem(key, String(Date.now()));',
  "    sessionStorage.setItem('vot-update-reload', '1');",
  '  } catch (_e) {}',
  '  window.__votSwTookOver = true;',
  "  try { window.dispatchEvent(new Event('vot:before-update-reload')); } catch (_e) {}",
  '  location.reload();',
  '})();',
  '',
].join('\n');

/** @param {string} pathname */
function retiredScreenResponse(pathname) {
  const css = pathname.endsWith('.css');
  return new Response(css ? '' : RETIRED_BUNDLE_RELOAD, {
    status: 200,
    headers: { 'Content-Type': css ? 'text/css; charset=utf-8' : 'text/javascript; charset=utf-8', 'Cache-Control': 'no-store' },
  });
}
const OFFLINE_AUDIO_RELEASES = 'https://github.com/VOTReader/votreader-assets/releases/download/';
const OFFLINE_AUDIO_PATH = /\/offline-audio\/(audio-[a-z0-9-]{1,40})\/([A-Za-z0-9][A-Za-z0-9_.-]{0,159}\.mp3)$/;

/**
 * A saved recording, whole or the byte range asked for. Not saved (removed while it played): the
 * release itself, by redirect, so an online reader still hears it.
 * @param {Request} request @param {string} key the recording's GitHub URL
 */
async function offlineAudioResponse(request, key) {
  const hit = await (await caches.open(OFFLINE_AUDIO_CACHE)).match(key);
  if (!hit) return Response.redirect(key, 302);
  const blob = await hit.blob();
  const size = blob.size;
  const base = { 'Content-Type': 'audio/mpeg', 'Accept-Ranges': 'bytes', 'Cache-Control': 'no-store' };
  const range = request.headers && typeof request.headers.get === 'function' ? request.headers.get('Range') : null;
  if (!range) return new Response(blob, { status: 200, headers: { ...base, 'Content-Length': String(size) } });
  const m = /^bytes=(\d*)-(\d*)$/.exec(range.trim());
  let start = -1;
  let end = size - 1;
  if (m && m[1] !== '') {
    start = Number(m[1]);
    if (m[2] !== '') end = Math.min(Number(m[2]), size - 1);
  } else if (m && m[2] !== '') {
    start = Math.max(0, size - Number(m[2]));   // bytes=-N: the last N bytes
  }
  if (start < 0 || start >= size || end < start) {
    return new Response(null, { status: 416, headers: { ...base, 'Content-Range': 'bytes */' + size } });
  }
  return new Response(blob.slice(start, end + 1), {
    status: 206,
    headers: { ...base, 'Content-Range': 'bytes ' + start + '-' + end + '/' + size, 'Content-Length': String(end - start + 1) },
  });
}
