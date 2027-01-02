/**
 * VOTReader's service worker.
 *
 * CORE_CACHE (by version): the app itself, kept at install, new with every build.
 * CORPUS_CACHE (by CORPUS_VERSION): the lazy corpora and the reading fonts. An app update leaves it alone.
 * SONGS_CACHE (no version): the songs' catalog, covers and words; never a song's sound.
 * OFFLINE_AUDIO_CACHE (no version, the reader's own): saved recordings, written by the page
 * (utils/offline-audio-web.js). No deploy deletes it.
 *
 * A new build installs and takes over at once: it claims every open page, and each page reloads onto it
 * (sw-register.js). Only that reload waits, while a note, a voice memo or a backup is open (update-hold.js).
 *
 * A new cache key does not prove new bytes. So every install fetch goes past the browser's HTTP cache (freshReq), and
 * because the CDN before GitHub Pages heeds no request header and no query string, every file that boots the app is
 * checked against the hash this build names for it (ASSET_INTEGRITY): an install whose bytes disagree is refused.
 */

const CACHE_VERSION = 'v1.0.2-2c0db496cf';
const CORPUS_VERSION = 'c103'; // c102->c103 (2027-01-01): fix(words): a Hebrew or Greek root is written as people say it: "shem", not "shame". Every bump's full note: HISTORY.md, "CORPUS_VERSION changelog".
// A hash of this whole file, this line blanked (tools/sync-sw-version.js). CACHE_VERSION hashes only the core files;
// BUILD_KEY tells a refused build from any later publish.
const WORKER_FINGERPRINT = 'b2fd07b5eb35';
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
  // The search worker. Not CRITICAL: without it the page does the same work (worker-client.js).
  './dist/bundle-w.js',
  // The search's substitution lexicon (engine.js setAlignLexiconSource). This and the next three are not CRITICAL:
  // without one the rest of search is the same.
  './search-lexicon.json',
  // Every verse's KJV words, for the search (setKjvTwinSource).
  './search-kjv-twin.json',
  // What readers type for what the texts say (setReaderWordsSource).
  './search-words.json',
  // Which verses matter most (setWorthSource).
  './search-worth.json',
  // Where a poem's lines begin, edition by edition (VerseLines.jsx, tools/gen-verse-lines.mjs). Not CRITICAL: without
  // one its verses are paragraphs. The build writes the list.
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
  './lines-orig.json',
  // ── END GENERATED: lines-<translation>.json ──
  // react and search-data.js are not here: they are inside bundle-a and bundle-d.
  // The interface's own face: CRITICAL below.
  './fonts/reading/source-serif-4-latin-wght-normal.woff2',
  './fonts/reading/source-serif-4-latin-wght-italic.woff2',
  './fonts/eb-garamond-latin-wght-normal.woff2',
  './fonts/eb-garamond-latin-wght-italic.woff2',
  './fonts/vot-glyphs.woff2', // the UI's symbols for every family (tools/gen-vot-glyphs.py)
  // The reading fonts are in READING_FONT_PRECACHE: they never change.
  './icons/icon-192.png',
  './icons/icon-512.png',
  './icons/icon-192-maskable.png',
  './icons/icon-512-maskable.png',
  './icons/icon-180.png',
  './icons/icon-32.png',
  './icons/icon-16.png',
  './garden-cover.jpg',   // the Garden's page in the reading order (ui/screens/GardenDoor.jsx)
  // Its pages small (its pages sheet, and until the photograph comes) and the letters their words are from.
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
  // The seven pictures of the Lamb of God study.
  './study-lamb-supper.jpg',
  './study-lamb-gethsemane.jpg',
  './study-lamb-thorns.jpg',
  './study-lamb-crucifixion.jpg',
  './study-lamb-burial.jpg',
  './study-lamb-resurrection.jpg',
  './study-lamb-emmaus.jpg',
  // The pictures Answers shows (src/data/answers-meta.js).
  './answers-chart-chronology.jpg',
  './answers-holidays-vs-holy-days.jpg',
  './answers-banner.jpg',
  './offline.html',
];

// What the app cannot boot without, first run and offline alike: all or nothing at install. The rest of CORE_ASSETS is
// kept as it can be had: one 404 there must not hold the reader on the old build.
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

// The lazy corpora, kept at install so that all of the reader works offline. Paths as the page's loader asks for them.
const CORPUS_PRECACHE = [
  './dist/bundle-a-bible.js',
  './dist/bundle-a-matthew.js',
  './dist/bundle-a-vot.js',
  // The other Bibles are kept as they are opened: 32 MB is too much for everyone.
  './src/data/bible-studies.js',
  './src/data/scripture-web-data.js',
  // Written with the graph by gen-scripture-web.mjs: Search's "Letters that cite" and a verse's "Related verses".
  './src/data/verse-cites.js',
  './src/data/verse-related.js',
  // Joined by --rebaseline, not a bump: a new file changes no byte a client holds. A later edit is a bump.
  './src/data/answers.js',
  './src/data/answers-meta.js',
];

// Kept in the corpus cache: they never change. In step with fonts/reading/ (tools/gen-reading-fonts.mjs prints this
// list).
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

// Past the browser's HTTP cache, or a new bucket could be filled with the last deploy's bytes.
const freshReq = (url) => new Request(url, { cache: 'reload' });

// Except at the first install of all, for a file with a hash: the page has just downloaded the same files, so the
// browser's copy is looked at first and kept when its bytes are this build's (addVerified). An update never looks
// there: its page is the build before it.
const firstInstall = () => !(self.registration && self.registration.active);

/** The letters: with the shell, all a first install waits for (installCore). */
const LETTERS = './dist/bundle-a-vot.js';

/**
 * CHECKED BY HASH. coreFirst never asks again for what it has, so wrong bytes in this build's bucket would stay until
 * the next deploy. tools/sync-sw-version.js writes the hashes from the same files, in the same loop, as CACHE_VERSION.
 *
 * Checked: the .js, .css, .html and .json of the core, the interface's font, and './' (index.html's hash); the build
 * fails if a CRITICAL file has none. Pictures and the other fonts are not. A corpus file is kept only when it matches
 * ASSET_REVISIONS, but a mismatch there only leaves it out.
 *
 * On a mismatch it asks once more, then throws and the install fails: the old worker goes on serving and the browser
 * tries again later.
 */
// ── BEGIN GENERATED: ASSET_INTEGRITY (tools/sync-sw-version.js) ──
const ASSET_INTEGRITY = {
  './': 'b81ac4ecc194c66cb944d300038cd740c240cebedc89a4c8cea8460367b92cc0',
  './dist/app.min.css': '08f7f3c519d41fdbd69c54f57ab311ac86218cfd5fab536d92d072b7269d3bce',
  './dist/bundle-a.js': '08f2491b82005339ac23e82132d9b7d5fcf59d41df3ae0f8972c613ba750aeca',
  './dist/bundle-b.js': '8805311373b5427dc4984559c6e10be205025b8c07ead0224b0fe05b5757b7a8',
  './dist/bundle-c.js': 'a9cc750ae708d530d4022fbdbe34ac89b9c4d069405830df2f3819bac3659190',
  './dist/bundle-d.js': '77d615fd353e64649b4b09b369ee5614a3ba99ed3b391feb47d725775af3b8da',
  './dist/bundle-w.js': '35518a88723442c403507e309c8532e3a6552a661ae3d867c6f19c1ba1e90230',
  './fonts/reading/source-serif-4-latin-wght-italic.woff2': '68e834b9c19811c711a145be68f690a4441dc603811dcc38be284c72ef6080c5',
  './fonts/reading/source-serif-4-latin-wght-normal.woff2': 'a4788060054b8098f2e9ed76c38d8ae19ccbd19c7687c2f5ee3fbeecf4d8777b',
  './garden-pages.json': 'bbd1da8fda043eac15b8d780f31ab07827088eb7cac2bf518dcd65220cdb833c',
  './index.html': 'b81ac4ecc194c66cb944d300038cd740c240cebedc89a4c8cea8460367b92cc0',
  './lines-asv.json': 'ee026521d9a4cda8e80a8432dc36f5e4e53631a85a11b63e06335cdbbcbb8133',
  './lines-bsb.json': 'fd9e8c4bb7e99875f82813d880b1bcb986525375d9754df397507fb67f8e628c',
  './lines-ebr.json': '9e661c7b7f0b1a084ed4dcaeb248b5d1149de822b27bf01f0f68c832707ae18d',
  './lines-gnv.json': '3ce9eaf12557c5dd84a4cf49e0e72e4a1ced2992fdc5f478b64a2bad6187374c',
  './lines-hnv.json': 'ca062b4652a5544c9a2e4a3ef35ce0a4b7fe1f91ba035fd75f34eaab6f076fab',
  './lines-kjv.json': '101fb3931d17f7a0bb0e50ccec404c65840ff3c5a7bfd01072b6d90bea27c9bc',
  './lines-lsv.json': '63dc969e0bb3a11004327f1f00bbc6c095be236f1d9804dc9b598be9ac9a6d50',
  './lines-lxx.json': 'ad1da112e2ea725dcd311043bf6cffddb62916d825fe8f76b3347717472ba28d',
  './lines-net.json': '7daf28a7e81c119f7b7b33eb3e124ffab75568be363be5f07cc88abdce88cb96',
  './lines-nkjv.json': '8bd8906521e3af1edd7cd99a3e01b9c1a511de7441fb61c444369c0290a6f393',
  './lines-orig.json': 'ab7935fbd58660882d1edf7eceda203875c95d52f88fc1635eef92f23849efef',
  './lines-rvr.json': 'b390a8000dc07646a5e59557f244a345d1462249b3a892c4a4b53fe168840117',
  './lines-web.json': '5e7859b96eeff12bfb7b957b96b7f89c3ad57d786071543c2c31166ed3a786a7',
  './lines-ylt.json': '30cb2d01ae210507321e41abfa90c9e725af4428fd44bbbc89ef119c534f9b7d',
  './manifest.json': 'c3392c54bec4cbf2f296ca41f4e66b2b0b02adc72580e5c137f85c432777a242',
  './offline.html': 'def0e9d73ab563037b153eeb1536d9df6eb2e1853c2f9329abc6a64dbb5ee7c8',
  './search-kjv-twin.json': '7a1a2206ad4631c19f3ead7850c9c24274b62eec965b7bc262a335b8e40d17b0',
  './search-lexicon.json': '25074024ca4f90f4f1556bd354bf9ab333ceccba20b20ab2af1c934341c8f778',
  './search-words.json': '31c0f51f82bf9270beefd174870f248ece55ed644ebe6213a014d6357438ce18',
  './search-worth.json': '707fd0bf85d5f1c0f692a207ae50cb7011594d93cdb2e04bdd529fb56e093960',
};
// ── END GENERATED: ASSET_INTEGRITY ──

/* The sha256 of every other file an update would fetch again though it did not change (pictures, fonts, the corpus, the
   src/data files kept on use): copyForward takes the last bucket's copy when it matches. */
// ── BEGIN GENERATED: ASSET_REVISIONS (tools/sync-sw-version.js) ──
const ASSET_REVISIONS = {
  './answers-banner.jpg': '44ad6ca52196a96b323473a5387b3e03d9ac6573b5ad30a8a84c1966801df8a8',
  './answers-chart-chronology.jpg': 'b526c71f82d2b2b4e906d90a300de41200afdc849c9e8ad25804ae7887f5ee52',
  './answers-holidays-vs-holy-days.jpg': '0296a9dc6ff328490fb85efec648da6326b2aee649d79e71b67ee1918c417c93',
  './dist/bundle-a-bible.js': '2594d7ba93b9f837233a08e9256ca8d119d5b358798cf2bef22fdcd347d4167c',
  './dist/bundle-a-matthew.js': '4f43a45255814e7ebca67dcfa7022c8eeb89bcfbe0b83108c712fd606cc0d160',
  './dist/bundle-a-vot.js': '2ab2a61b2c97e407eac38bdd67242fb1e462bd659eda56cede1b391d0aebfa25',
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
  './src/data/answers-meta.js': '6963a18dd907558884df4c07dbcc9a73ba3f2f5a25276c4ae475a0dfef4a1a70',
  './src/data/answers.js': 'd29a0aa56bef1c8314663ce1ccbaa37b72ed49c01e61f06de39b63883c900e74',
  './src/data/audio-lengths.js': '06192bf64da79cc14b319aaba5d9fd52e2f5e3e299b96b6f972259f192f41125',
  './src/data/audio-sync-sections.js': '643427e550f4308845e7c47fccac000fb5e480dae1e0f78a66204124626bc293',
  './src/data/audio-sync.js': 'b52c34bcdb3272fe7f564a56e8d1f4b8cb48f15bf4d8f3fa93c7375e3d2ac37c',
  './src/data/bible-asv.js': 'cc7a4c8b406e752787f29af20b145f78f58d5576b3e0ac2f5c52f093d6c987be',
  './src/data/bible-bsb.js': 'c64ae46a5d854ef93228b0698142eda355a8033d685d58a4f87dee13f3a2154a',
  './src/data/bible-ebr.js': '1b00e764969943c58ae7f0011b91cc45cfc312ff438807d61787f4a32ea7c121',
  './src/data/bible-gnv.js': '180655182a8625d77098ed73b9f08c6bf046873c251acd5213d357c4461641f3',
  './src/data/bible-hnv.js': 'd54aa00354ba239a957c2642c57b7379672a5336c8ef217dc5773e0811ece752',
  './src/data/bible-kjv.js': 'd8599af12a9c83bfb4a6285ae9dc6f9eec31221e92c6bf5ebeadef7010eec563',
  './src/data/bible-lsv.js': '9c74bbbae9c7f5d59b4188cdc9cedd5a72c6662fd2e8f6dff1acb42a42169f63',
  './src/data/bible-lxx.js': 'd8a907951fad6459bd708afd526bece8f86e4561e220300c1b4467e72a481c06',
  './src/data/bible-net.js': '8190a6efd269dcf37fe92a97e0fcf417cc38faf8ab462f64f427beedca3c79ee',
  './src/data/bible-orig.js': '8f1a7b7d0d9d2b542ae8e98ea3c77f837d752990f97c98bc728d9daf10db0ce4',
  './src/data/bible-rkjv.js': '668e75e9ac7d6d6a9f4f55cb44cca53827b03cb39ae8a3aca50e788d84b26b0b',
  './src/data/bible-rnkjv.js': '7108df38eccd8dc9071c5328511a6f220a98b79d25ca2aa13d00d73a5eeed1f9',
  './src/data/bible-rvr.js': '44181cbcb73d4c647174fde5f8b2c93456fc3623c1c46a7e8a5ab2b1c950849c',
  './src/data/bible-studies.js': '0828a22f6508e4fb9c6c65caea69d7269d6b4864b0ae7709061994dfd07ffb36',
  './src/data/bible-sync-brm-kjv.js': '0d107fa0e256a67b46112a5d2a47e4d6abcd7e239bda3263c04528e6351db3fa',
  './src/data/bible-sync-tsot-matthew.js': '53e3bcba1966e691fbb2e783d67e3fc14ffcf50e39295019b8e1dd49f7ee8a5e',
  './src/data/bible-sync-web-ebible.js': '7b110b03465d5b8cc8c585e825b6393fb2612311fd51ddbc6395c79ea12219dc',
  './src/data/bible-sync-wop-nkjv.js': '0177d77f19afb9cf8eac660eaebabf6dfac98c91f4fc2c867f9b394436533ef3',
  './src/data/bible-web.js': '0acdd6841c6af3608a644f6badc79def8b895f3c90db3cbe52dfb640b60b8380',
  './src/data/bible-ylt.js': '10463cd2364b3562cba561ae0a36e2f0c84dd5057b24cf45889459eda527baa4',
  './src/data/notes-bsb.js': 'cf7a9fbb0aaeb48e551b2db7e59b291206dc51f5a3fa79c64b9520936fe4bd75',
  './src/data/notes-hnv.js': '12ec053151073258c89f093ae656efec4925fc4ed0e4423387c6626e8a1d95e7',
  './src/data/notes-kjv.js': '555c9474fb87abbb838741613f9e7c70d1c98b181b354938e8e0f0a8ca1f63a2',
  './src/data/notes-nkjv.js': '555bd6103c5e9c4d0f0f2bf5fae7fb3e294af054ffdf6589c203c85ee010314e',
  './src/data/notes-web.js': 'b8b92068bc307e1200560e25838ddb64b262e6b2a53f7d2195699459eedbbd65',
  './src/data/print-asv.js': '2b569ea1c36f27b414896ecbbd93d6c8392db347434fccee59f463cf753d7e66',
  './src/data/print-bsb.js': '980c183a533a298ca71d75226fb84f2651cfa7795746a7942e15e96eaab50d32',
  './src/data/print-hnv.js': '7adc612ca51ce17d36b8a90771bec5cbcd388092d7866137bc9fc5ad5e514b4d',
  './src/data/print-kjv.js': '7739aeeee32806540bc72d2febacc40ba426207539273104547d84e69a5231ee',
  './src/data/print-nkjv.js': 'b47fd9e3a6c334d02dbb4f6f9478e3d0a90734f2acf4ff5fdc4fe7415817c9fd',
  './src/data/print-web.js': 'abbcd882b1e215626a6abcf0ba25cc72d61a1ee6c60b93534250dea579759d84',
  './src/data/scripture-web-data.js': 'bb54d370600f7214bcc4586745f7afacaaba8b8f2be0766fd1c93987c4c4f189',
  './src/data/strongs-greek.js': 'daaaa2d1938478c56fa87f2099ff72717cab2c3017ce156076a3d1fa3d6151d1',
  './src/data/strongs-hebrew.js': 'adafd230a1a021e94306c918c5befb07eb4e369c3d7fdbb933fea86a7d9df146',
  './src/data/strongs-where-greek.js': 'fee27e0ef1f556b8eb91eed1bf7b1fdad1f24b4d01e5450a7d3ad4b012613396',
  './src/data/strongs-where-hebrew.js': 'b9f9a31c8201f1b6c32c0ac588eff23cac06403eb4d29c5a5b4402ee6b568c0c',
  './src/data/verse-cites.js': '39303caea73bf6b4d7fb4046ec86d9a2e8d3aec9453e19a869130149f9eb7862',
  './src/data/verse-related.js': '372a101f46a6180974237576c5f28a09e2babf6ea7b3453a9dbba6005f13e455',
  './src/data/words-1chronicles.js': 'c0d18f5d5c3627a669ff1f87183d354db6fdbabc09ae68da05eea662a9f38a29',
  './src/data/words-1corinthians.js': '4328eef2ccb34ab0409278577b1ebe950245711f97bf8a3aedc90d792587f96b',
  './src/data/words-1john.js': 'e6c90c86bd68fbb412087dc962a7110358aeee2ac1766f9dc3c6f719df345edb',
  './src/data/words-1kings.js': '817d3d140014b51933b1e9ced239dd69e0f726c8f81e7c6079a453e3e3795d0d',
  './src/data/words-1peter.js': '6d722a237d3fa5f7ffedd8b895c92fed0f158ae181e31bb7b4843b116c917d46',
  './src/data/words-1samuel.js': 'aa139caef5944e935ffa6864eaa9a7b7bb028fd77b231ad02f325497540c477d',
  './src/data/words-1thessalonians.js': '59af02ed2abeb2f6712b69b519124808874e5fa5fbb3d8a589f5a493102104ae',
  './src/data/words-1timothy.js': '546be593289cc4a63b2c226d65ba087b707d1dfec9a2eab477e0927dd8ff3d5d',
  './src/data/words-2chronicles.js': 'fe729027863414df8f034d8402addfaa2a5489aa5c3321418329fd490a3fd169',
  './src/data/words-2corinthians.js': 'c03e39f59dbb6533215f30170abac1f66e11e2bce27a7267ef6f08f6d41741c3',
  './src/data/words-2john.js': '55d309dc7a07808c2d34fa8f457bd50c473b548d29cbce957000205b9a9ffcaf',
  './src/data/words-2kings.js': '3b91e5cd16d0caa3452b921437d793ee0461dc57700633a630577722fcdb2bd6',
  './src/data/words-2peter.js': '4cf2f7742ce28aa13205183f293a5d42a98ba01fc60799c8aabd7e5efa8aa70d',
  './src/data/words-2samuel.js': '41ab051c4d8475e33d85851d5476bab69163931d6f66376726583dd52ae4a86a',
  './src/data/words-2thessalonians.js': '7da97b0b337fd0f68971b7632ef98822d0a508fed2df7d33b5b5953d435ee374',
  './src/data/words-2timothy.js': '2e7ce02cdcd20d906adf4d0d1ed740b498831bf3e092c932043e76af62e85701',
  './src/data/words-3john.js': '00419bc68b07fca44220082df481f2aefb63053d96acba70cbcce9099bff958b',
  './src/data/words-acts.js': '9bc38ffb62ff435924d2af73e0e80e04abcc888d6b00591bc0c9669e6358c698',
  './src/data/words-amos.js': 'ae78ab625dd55dafce2b3163b472bfa9c5ea11251e98fc322ae1b52931ed3fe0',
  './src/data/words-colossians.js': '3638f9ca7c4cd5d5f0b883f0205d2a195a047ebd01bd357e71f1ba46bfde3178',
  './src/data/words-daniel.js': '333671e75934fffc2a4bcba8d95702e6659629935eefac2619c2a9a8cf6ef64a',
  './src/data/words-deuteronomy.js': 'ac4f4e2ec9c55d44cb0298edcafe31811f5936c44ac7c687c7645338aa9e77a5',
  './src/data/words-ecclesiastes.js': 'be06f0988020ef7c80b335d8da15ac877c141cc2d2ab5ba50ad8dc3ce5e4c5d1',
  './src/data/words-ephesians.js': '06f9bb5a5242f50444ccca186e1fa98eddab19845965c8a1f67f035a5ba5513a',
  './src/data/words-esther.js': '0490e3e723618cb3069ae54de2ba226fc9d435eae63e976b395d4f4e9656bf78',
  './src/data/words-exodus.js': '78332f59021fe92fe8b32256204d408adad5c1fb58ebb002099631017bbbef5e',
  './src/data/words-ezekiel.js': '3b7d0c3a0d42d99e304d850d7e268d49b9d41f9986165edd0fa1bbbfc48a1fb6',
  './src/data/words-ezra.js': 'edc2d93f20f567eb35916f01b7d809375a562987719c737f3e4ec5425e03c60f',
  './src/data/words-galatians.js': '7c8e67f0ca7371272ee3274e7888e0b6343d2c71dde9d88004d1b7ae1bd3a5c1',
  './src/data/words-genesis.js': 'ad5d7b1177b3208878cb0c1bde90b28e92260fef93851f09cbdb87ee3ba2bd98',
  './src/data/words-habakkuk.js': 'a7c979ac31cf673f9d94dd0e98145536ea88d6b616df48dcc119ceec4ecd6dea',
  './src/data/words-haggai.js': '757044bb68cf7586540559ad513a04594bc5cfeb38cf809616eb375ee604f286',
  './src/data/words-hebrews.js': '06886e93c2eb897a0a41feeae36dc742c0777a26efaca4e9cfbaf11369144f1c',
  './src/data/words-hosea.js': '2424e8dafa1d3c507117aaa9b9b92e7fa6706ac9c6c20e476e4679df74ddf06c',
  './src/data/words-isaiah.js': 'cbbdabf3324225a58d11ca1ace46e13763f159adabc81a338e06b04cd97e3b0f',
  './src/data/words-james.js': 'adaf36ae61d61cd3e07d5321568890b17d4f0cf703f9bfe95ade615632b44748',
  './src/data/words-jeremiah.js': '27864bb77269515bbc593fa29b1f2d3bdfa8b8196fc7946566182a6eb47e0afe',
  './src/data/words-job.js': '19898ca287b410749b2684789fcd9384cf7563eaf4d43979401cd8724b85deea',
  './src/data/words-joel.js': '0751dbccc6ee97ae7219cbc6e8d0cf2693c18ecaa7126ffcd50b34dc14b6f6e4',
  './src/data/words-john.js': 'd953e4eea3146663ac9323bb7356501973cf90a17a617d60ff77605ca7652098',
  './src/data/words-jonah.js': 'e8c1f22347cd593bba6d9dd323025b62cb1f5a289d91dd616cfcf677722b2aee',
  './src/data/words-joshua.js': 'e4c8f4b7068e4eeb99a36aba7ec508c9baf39b75f25b656a5584450d27ef04a5',
  './src/data/words-jude.js': 'ccde1a083776bf70c8b8462daf3d5cf9a65ce5755e676fe76ffc0726fa570e4b',
  './src/data/words-judges.js': '720e7c512ba42aa9fa34d6d5c3e56e512e5c358dc02b58d7226914b4944dda33',
  './src/data/words-lamentations.js': '97d8c36bd496dc6bd3a2ead365aefc954c6e08c14e68e0251cad07384392ae3b',
  './src/data/words-leviticus.js': 'bafd322adca4cabee5fb9ac3ccd13dc497df35c2305837beb8d7c14097eba3c2',
  './src/data/words-luke.js': '29eb8d27bcb400b45b900fbe5c3aa7e3af2114de54dd22da77a0119c44f902c9',
  './src/data/words-malachi.js': 'd89cb78b229d296e1aaa0328523e7200a0405c9f15db41fe7ee7a00ef8f95300',
  './src/data/words-mark.js': '7931c17670be66f0672ecad79bae955d2b4b5e578c24a61677d04a9c9ac7ff51',
  './src/data/words-matthew-plain.js': 'a99e226703e1f9e0425aea89b05f674c68ec118ab5ba6e99bf1e1256a307f8ef',
  './src/data/words-micah.js': '4689220835b1d42334ec0aede9982ee734c446a6f45e31c09b8933f9a2b7ecec',
  './src/data/words-nahum.js': '0f48487782a9c3422e738ad79c4c92720b849d8deb2fcf41d0ffeffa6178ea05',
  './src/data/words-nehemiah.js': '73d4c6a53c3183b8d99d15623f8ac8b039a5993d397016c9cc3322e162e5de64',
  './src/data/words-numbers.js': '6a7adb8a14ffe944d357d5c5aab65d9ed036e479cb42e6845d54b9f81586a1e4',
  './src/data/words-obadiah.js': '754f33ba5d5c0bd122d8bea8644bbfce3f95f4b56100cf98a258a1c43536b082',
  './src/data/words-philemon.js': 'df866d2171734b2483228155d6f4d45f0d38226210afeddfc8c67b2b24e98a4e',
  './src/data/words-philippians.js': '190c9abd310d0f4810c999ae04748f7319fd2fb812f54e045b80113d50042fe5',
  './src/data/words-proverbs.js': 'f0544368d5d54ac74d5f0087e0f4b815a59996be2adedf0328dda3bd1f8bdda6',
  './src/data/words-psalms.js': 'bdd4f811893e77a5573c1bc50fb9b38afaf195f028ea32c73a7c1369705a83dd',
  './src/data/words-revelation.js': 'cd7eee9ab09fa09ae59268edab559e31eb317c34ee9f576891151ccee7dd5137',
  './src/data/words-romans.js': 'e13313b9a1c83117a1162a33fb13f60877497a8780f27211dd33602dbf4aa0ea',
  './src/data/words-ruth.js': '3c5fbae3eac7770a5578c1bfee88a3e01f5607767a2ba14fd48415988455d48c',
  './src/data/words-songofsolomon.js': '8fbca3b07e9c29d9958800c8e0d0467983014698958d6f5b428152ba741ce0fe',
  './src/data/words-titus.js': '2c9d622127611dc1e3bda634cb08928b4ce236d5ee5fe8ab9e107434ec3f42a2',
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
 * Put an older bucket's copy of `url` into `cache` when its bytes are this build's, newest bucket first. False when
 * there is none.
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
      // Read once and store what was read: a clone read in full holds a 5 MB Bible twice.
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
 * An earlier, refused attempt at this build left the files it had verified: kept while their bytes still match (a file
 * with no hash as it is), so the next attempt fetches only what failed.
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

/* ── A refused build is tried again sparingly ──
   The browser installs a differing worker at every update check, so a build whose files do not match would be fetched
   over and over. Its refusal is remembered: the next attempts wait 15 min, 1 h, 4 h, 16 h, then a day, and the reader
   is told once. A new build is tried at once, and a refusal the network caused holds nothing back. A held attempt asks
   by one HEAD whether the failed file has changed on the server (ETag, Last-Modified, or answering at last); if so the
   install runs. */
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
/**
 * The server refused, not the link: a hash that never matched, or a file that is not there (404/410). Only those hold
 * attempts back. An answer that came through a redirect (a portal, a proxy) is not the server's.
 */
function serverRefused(err) {
  if (!err || !err.swUrl || err.swRedirected) return false;
  return !!(err.swExpected || err.swHttp === 404 || err.swHttp === 410);
}
/** To tell later whether the server's copy changed. */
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
  // A record from the future was written on a clock since set back: it holds nothing.
  if (!(r.at <= Date.now())) return 0;
  const until = r.at + REFUSED_WAIT_MS[Math.min(r.count, REFUSED_WAIT_MS.length) - 1];
  return Date.now() < until ? until : 0;
}

/**
 * sha256 of a body without its CRs, as sync-sw-version.js hashes the files (a Windows working tree has them).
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
 * Fetch one file, check it against the hash this build names for it, if any, and keep it. Throws when the bytes cannot
 * be made to match.
 * @param {Cache} cache
 * @param {string} url
 * @param {string | undefined} expected
 * @param {boolean} [plain]  the browser's own copy will do at the first try: its hash is checked, a wrong one is fetched anew
 * @returns {Promise<void>}
 */
async function addVerified(cache, url, expected, plain = firstInstall()) {
  if (!expected) {
    // No hash for it.
    await cache.add(freshReq(url));
    return;
  }
  // The error carries the file and both hashes, for the message to the page below.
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
    // clone() first: a body can be read once, and the kept entry needs its real headers.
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
  event.waitUntil((async () => {
    const refusal = await readRefusal();
    const until = refusedUntil(refusal);
    // Only an update is held. A first install has no worker that goes on serving, so it tries at every visit.
    if (until && self.registration && self.registration.active && !(await refusedFileChanged(refusal))) {
      throw new Error('[sw] this build was refused ' + refusal.count + ' time(s); not tried again before '
        + new Date(until).toISOString() + ' unless ' + refusal.url + ' changes on the server');
    }
    try {
      await installCore();
      // A very old worker may delete this one's buckets while it installs. The shell must be there when install
      // resolves: once more, and if it is still not, the install is refused.
      if (!(await shellCached())) {
        await installCore();
        if (!(await shellCached())) throw new Error('[sw] the boot shell vanished from its cache during install');
      }
    } catch (err) {
      // The page hears of a refused install: on a phone nobody sees this console.
      console.warn('[sw] install refused:', err && err.message);
      const same = refusal && refusal.build === BUILD_KEY;
      const told = !!(same && refusal.told);
      if (serverRefused(err)) {
        await writeRefusal({
          build: BUILD_KEY, at: Date.now(), count: (same && refusal.held ? refusal.count : 0) + 1, held: true, told: true,
          url: (err && err.swUrl) || null, http: (err && err.swHttp) || 0, v: (err && err.swValidators) || null,
        });
      } else if (!told) {
        // Not counted, holds nothing back: noted so that the reader is told once.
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
      throw err; // the install fails, the worker before it goes on serving
    }
    if (refusal) await forgetRefusal();
    await takeOver();
  })());
});

// ── Nothing makes an update wait ──
// Corbin 2026-11-20: "there's no reason users should be outdated". The build skips waiting, claims every open page, and
// each reloads onto it where the reader is (sw-register.js). Only that reload waits, while a note, a voice memo or a
// backup is open (update-hold.js).

/** Never throws: if it fails the build waits and the page asks (SKIP_WAITING). */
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

/**
 * The install's files a few at a time: the reader shares its line. None begins while a recording the reader asked for
 * needs the line (HOLD_OFFLINE, for a minute at most: the browser ends an install after five).
 * @param {string[]} urls @param {(url: string) => Promise<any>} add @returns {Promise<PromiseSettledResult<any>[]>}
 */
async function inTurn(urls, add) {
  const done = /** @type {PromiseSettledResult<any>[]} */ (new Array(urls.length));
  let next = 0;
  await Promise.all(Array.from({ length: 4 }, async () => {
    while (next < urls.length) {
      while (lineTaken()) await new Promise((r) => setTimeout(r, 500));
      if (next >= urls.length) return;   // the others took the last while this one was held
      const i = next++;
      [done[i]] = await Promise.allSettled([add(urls[i])]);
    }
  }));
  return done;
}

async function installCore() {
  const core = await caches.open(CORE_CACHE);
  // All or nothing. Every critical file is let finish first: what verified stays for the next attempt.
  const critical = await inTurn(CORE_ASSETS.filter((a) => CRITICAL_ASSETS.has(a)), (u) => addCore(core, u));
  const refused = critical.find((r) => r.status === 'rejected');
  if (refused) throw refused.reason;
  // The first install waits for the shell and the letters only: on a slow line the whole library took minutes, and who
  // closed the app before had nothing offline. The page has the rest fetched (offline-library.js fill ->
  // REPAIR_OFFLINE). An update brings its whole library first: the older build serves until then.
  if (firstInstall()) {
    await Promise.allSettled([
      addCore(core, './offline.html'),
      caches.open(CORPUS_CACHE).then((c) => addVerified(c, LETTERS, ASSET_REVISIONS[LETTERS])),
    ]);
    return;
  }
  // As it can be had: a 404 or a wrong hash here does not stop the install. But coreFirst keeps nothing on use, so what
  // is missed here stays missing offline until the repair or the next build: hence the warning.
  const bestEffort = CORE_ASSETS.filter((a) => !CRITICAL_ASSETS.has(a));
  const results = await inTurn(bestEffort, (u) => addCore(core, u));
  const failed = results
    .map((r, i) => (r.status === 'rejected' ? bestEffort[i] : null))
    .filter(Boolean);
  if (failed.length) {
    console.warn('[sw] install: ' + failed.length + ' best-effort asset(s) not cached:', failed);
  }

  // Into the corpus cache, skipping what is there. A miss must not fail the install: corpusFirst keeps a file on first
  // use.
  const corpus = await caches.open(CORPUS_CACHE);
  // Not all at once: about 60 files would race the page's own on the first visit.
  const precacheQueue = CORPUS_PRECACHE.concat(READING_FONT_PRECACHE);
  // Said aloud, and to every open page: a corpus file that is missing shows nowhere else until the reader is offline.
  const corpusFailed = [];
  await inTurn(precacheQueue, async (url) => {
    try {
      if (!(await corpus.match(url)) && !(await copyForward(corpus, url, 'vot-corpus-', CORPUS_CACHE))) {
        await addVerified(corpus, url, ASSET_REVISIONS[url]);   // never another build's bytes
      }
    } catch (_e) {
      corpusFailed.push(url); // corpusFirst keeps it on first use
    }
  });
  // What a reader had kept by using it (other Bibles, timings) is carried over when unchanged, never fetched here: one
  // that changed comes with the page's fill (offlineLibraryPlan), and the older copy opens until then.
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

// ── The offline library: its state, and the repair of what is missing ──
//
// CHECK_OFFLINE -> OFFLINE_STATUS { total, missing: [url], complete }
// REPAIR_OFFLINE -> fetches only the missing files, then answers OFFLINE_STATUS
// HOLD_OFFLINE -> no answer: a repair or an install begins no further file for three seconds, and search's stand still,
// because a recording the reader asked for needs the line (said again while it does)
//
// The state is read from the caches every time, never from what an install believed it did: the browser may have thrown
// files out.

/**
 * Every file the offline library needs, its cache and its hash, if any: what every reader has, and what this one kept
 * by using it (a Bible, the Hebrew and Greek words, timings), read from the older corpus buckets. One that a new corpus
 * changed stays there and opens until the repair has brought this build's.
 */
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

/** What is read comes before what only looks nice or helps a search. */
const FETCH_FIRST = [LETTERS, './dist/bundle-a-bible.js'];
/** @param {{ url: string }} item */
const turnOf = (item) => { const i = FETCH_FIRST.indexOf(item.url); return i >= 0 ? i : CORPUS_PRECACHE.includes(item.url) ? 2 : 3; };

/** What a repair is fetching now: a page that asks for one waits for that copy. */
/** @type {Map<string, Promise<void>>} */
const _coming = new Map();

/** The files of the plan whose cache does not hold them. */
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

/** Shared by later callers (two tabs, a second Try again). */
let _repairInFlight = null;

/** Fetch only the missing files, two at a time (the reader shares the line), then report from the caches. */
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

/** The state; a library that has become whole lets the old one go. */
async function checkOffline() {
  const status = await offlineStatus();
  if (status.complete) await pruneStale([]);
  return status;
}

/** Until when the repair or an install begins no further file (HOLD_OFFLINE). */
let _holdUntil = 0;

/* A file an open page asks the network for counts as something the reader waits for, for a minute at most: a dead line
   holds nothing up for good. */
const ASKED_MS = 60000;
/** @type {Set<{ at: number }>} those on their way */
const _asked = new Set();
/** @param {Promise<Response>} answer to a page @returns {Promise<Response>} the same */
function asked(answer) {
  const one = { at: Date.now() };
  _asked.add(one);
  const here = () => { _asked.delete(one); };
  answer.then(here, here);
  return answer;
}
/** Something the reader asked for needs the line. */
function lineTaken() {
  const now = Date.now();
  for (const one of _asked) if (now - one.at > ASKED_MS) _asked.delete(one);
  return now < _holdUntil || _asked.size > 0;
}

async function repairMissing() {
  const missing = (await offlineMissing()).sort((a, b) => turnOf(a) - turnOf(b));
  let idx = 0;
  await Promise.allSettled(Array.from({ length: 2 }, async () => {
    while (idx < missing.length) {
      while (lineTaken()) await new Promise((r) => setTimeout(r, 500));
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
        // The state below says what is still missing.
      }
    }
  }));
  return offlineStatus();
}

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    // Before the old core cache goes: an open tab left on the old worker would have nothing offline. claim() also fires
    // the controllerchange that reloads it.
    await self.clients.claim();
    await pruneStale(await offlineMissing());
  })());
});

/* ── The old library stays until the new one is whole ──
   Install keeps what it can of everything but the CRITICAL shell, so a phone that loses its signal halfway would be
   left with neither copy. A stale bucket goes only once the new one of its kind holds every file the library needs
   (offlineMissing); until then it serves corpus files, pictures, fonts and offline.html when a fetch fails, never code
   (oldCopyServes). The repair and the status check prune once the new library is whole. */

/**
 * Delete the stale buckets the new ones no longer need.
 * @param {{ bucket: string }[]} missing  offlineMissing() for the current buckets
 */
async function pruneStale(missing) {
  // Only buckets older than this worker's own, and none while a newer worker installs or waits: during an update the
  // page still asks the old worker, to whom the new one's buckets would look stale.
  const reg = self.registration;
  if (reg && (reg.installing || reg.waiting)) return;
  const keys = await caches.keys();
  const drop = []
    // An old core bucket is worth keeping only for what it may serve offline, never for code.
    .concat(await staleToDrop(keys, 'vot-core-', CORE_CACHE, missing.filter((m) => oldCopyServes(m.url)), true))
    .concat(await staleToDrop(keys, 'vot-corpus-', CORPUS_CACHE, missing));
  // A bucket of fonts from before they came with the app.
  if (keys.includes('vot-fonts-v1')) drop.push('vot-fonts-v1');
  await Promise.all(drop.map((key) => caches.delete(key)));
}

/**
 * The stale buckets of one kind that hold nothing the current one misses. Newest first, one is kept while it holds a
 * missing file no kept one holds: after two short installs the Bible may be only in the older.
 */
async function staleToDrop(keys, prefix, current, missing, trim = false) {
  // caches.keys() is in the order they were made: only those before this worker's own are its to judge.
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
      // trim: an old core bucket kept for a picture or a font keeps only those, not 4 MB of code it can never serve.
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
  } catch (_e) { /* kept whole */ }
}

/** This build's copy, never an older bucket's. */
async function matchCurrent(request, opts) {
  return (await (await caches.open(CORE_CACHE)).match(request, opts))
    || (await (await caches.open(CORPUS_CACHE)).match(request, opts));
}

/**
 * What an older build's copy can stand in for offline: pictures, fonts, the offline page. Never code: an old bundle
 * beside new ones crashes, or writes new stores.
 */
function oldCopyServes(url) {
  return /\.(jpe?g|png|webp|gif|svg|ico|woff2?|ttf|otf)$/i.test(url) || /\/offline\.html$/.test(url);
}

/* ── This build's bytes, or not kept ──
   Right after a deploy the network holds the next build. A file with a hash (ASSET_INTEGRITY, ASSET_REVISIONS) is kept
   only when its bytes are this build's; another build's makes the worker ask for its own update at once. Until then
   code and timings answer 503 (timings belong to the recordings of their build, and would light the wrong words), and a
   corpus text is shown but marked (otherBuildCopy), so that search keeps no index of it. Offline an older library's
   file stands in the same way. */

/** The read-along timing files (src/data/audio-sync*.js, bible-sync-<edition>.js). */
const TIMING_FILE = /\/src\/data\/(?:audio-sync(?:-[a-z0-9-]+)?|bible-sync-[a-z0-9-]+)\.js$/;

/** A request's './path' under this worker's folder, the hash maps' key; null outside it. */
function scopeKey(url) {
  const path = new URL(url, self.location.origin).pathname;
  return path.startsWith(SW_DIR) ? './' + path.slice(SW_DIR.length) : null;
}

/** Whether a response's bytes are `want`, read from a clone. */
async function isThisBuilds(response, want) {
  return (await sha256Stripped(await response.clone().arrayBuffer())) === want;
}

/**
 * The network holds another build: look for it now (at most once a minute). With `failed`, what the page asked for did
 * not load, and the pages are told (ANOTHER_BUILD). @param {boolean} [failed]
 */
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
 * window.__votOtherCorpus (index.html's loader; search/cache.js never keeps an index built from it). Not a script:
 * served as it is.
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

// A build skips waiting by itself (takeOver). This is the second door: a page that finds one waiting all the same asks
// (sw-register.js).
self.addEventListener('message', (event) => {
  if (event.data && event.data.type === 'SKIP_WAITING') {
    const work = takeOver();
    if (typeof event.waitUntil === 'function') event.waitUntil(work);
  }
  // GET_VERSION: which build serves the page. CACHE_VERSION is a hash over the page's own files, so only the worker can
  // know it.
  // CHECK_OFFLINE, REPAIR_OFFLINE: answered on the caller's port. A failure to read the caches answers "not complete".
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
  // OLDER_TABS: whether a tab of an older build is open, for the mover of photos and voice notes
  // (src/utils/media-move.js). Every build answers BUSY (src/utils/sw-register.js); one that looks where they are moved
  // to says `kept`. 2: one is; 1: a tab says nothing (asleep, or still loading); 0: none.
  if (event.data && event.data.type === 'OLDER_TABS') {
    const ask = (tab) => new Promise((says) => {
      const { port1, port2 } = new MessageChannel();
      port1.onmessage = (e) => says(e.data && e.data.kept ? 0 : 2);
      setTimeout(says, 2000, 1);
      tab.postMessage({ type: 'BUSY' }, [port2]);
    });
    event.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true })
      .then((tabs) => Promise.all(tabs.map(ask))).then((said) => event.ports[0].postMessage(Math.max(0, ...said))));
  }
  if (event.data && event.data.type === 'GET_VERSION') {
    const reply = {
      type: 'VERSION',
      cacheVersion: CACHE_VERSION,
      corpusVersion: CORPUS_VERSION,
    };
    // The caller's port, or the client that asked without one.
    if (event.ports && event.ports[0]) {
      event.ports[0].postMessage(reply);
    } else if (event.source) {
      event.source.postMessage(reply);
    }
  }
});

// ── Song votes, sent when the link is back ──
// The page keeps them in IDB ('votreader' / meta / 'song-votes-outbox', utils/song-votes.js) and asks for the sync
// 'song-votes' when a send fails. Only a like or its clearing is ever in it. A vote sent twice is harmless
// (votes/README.md). The database is opened at its current version only: a worker must never make or upgrade the app's
// database.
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
        // Remove what was sent, unless a newer vote for the song took its place.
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
  // A rejection makes the browser fire the sync again later.
  if (kept) throw new Error('song votes wait for the network');
}

self.addEventListener('sync', (event) => {
  if (event.tag === 'song-votes') event.waitUntil(drainSongVotes());
  if (event.tag === 'mail') event.waitUntil(navigator.locks ? navigator.locks.request(MAIL_DB, drainMail) : drainMail());
});

// ── A message to the maker, sent when the link is back ──
// utils/mailbox.js keeps each as 'out:<id>' in 'votreader-mail' / 'box' and asks for the sync 'mail'. The server takes
// an id once (mail/README.md). The lock keeps this and an open page from sending the same pictures twice.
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

self.addEventListener('fetch', (event) => {
  const url = new URL(event.request.url);

  if (event.request.method !== 'GET') return;
  // Other origins (the Garden's pictures) go straight to the network.
  if (url.origin !== self.location.origin) return;

  // Saved recordings: the player asks for <scope>/offline-audio/<tag>/<file>.mp3, whatever the signal; one not saved
  // streams from its own URL.
  const savedAudio = OFFLINE_AUDIO_PATH.exec(url.pathname);
  if (savedAudio) {
    event.respondWith(offlineAudioResponse(event.request, OFFLINE_AUDIO_RELEASES + savedAudio[1] + '/' + savedAudio[2]));
    return;
  }

  // The files of the search by meaning (SEMANTIC_CACHE).
  if (SEMANTIC_PATH.test(url.pathname)) {
    event.respondWith(semanticResponse(event, SEMANTIC_MANIFEST.test(url.pathname)));
    return;
  }

  // The deploy writes it after the build, so no hash can name it, and an old copy would announce an old release.
  if (url.pathname === SW_DIR + 'whats-new.json') return;

  // An older build's page asking for a screen bundle that is now in bundle-d: reload it onto this build.
  if (url.pathname.startsWith(SW_DIR) && RETIRED_SCREEN_FILE.test(url.pathname.slice(SW_DIR.length))) {
    event.respondWith(retiredScreenResponse(url.pathname));
    return;
  }

  // A page's own address (src/utils/page-names.js) or a shared link: the small file at that name is for a messenger's
  // card. Here the app opens at once, with no signal too; index.html's head reads the name.
  if (event.request.mode === 'navigate' && url.pathname.startsWith(SW_DIR) && PAGE_NAME.test(url.pathname.slice(SW_DIR.length))) {
    event.respondWith(LINK_ASK.test(url.search) ? Response.redirect(new URL(SW_DIR + url.search, url).href)
      : asked(matchCurrent('./index.html', { ignoreSearch: true }).then((shell) => shell || coreFirst(event.request))).then(notFrozen));
    return;
  }

  // The songs, beside /app/ on the same origin: their sound (/songs-<n>/) passes through; catalog, covers and words are
  // kept. The catalog asks the network first (networkFirstCatalog).
  if (/^\/songs-\d+\//.test(url.pathname)) return;
  if (url.pathname === '/songs/catalog.json') {
    event.respondWith(networkFirstCatalog(event));
    return;
  }
  // A cover never changes, so a kept one answers alone. A lyric can be corrected: shown from the copy, and asked for
  // again.
  if (url.pathname.startsWith('/songs/thumbs/')) {
    event.respondWith(cacheFirstSongFile(event.request));
    return;
  }
  if (url.pathname.startsWith('/songs/lyrics/')) {
    event.respondWith(staleWhileRevalidate(event));
    return;
  }

  const filename = url.pathname.split('/').pop();
  // Every src/data/*.js the page injects, and the corpus bundles, by a general rule: a name left out fell through to
  // coreFirst and was never kept on use. In step with tools/list-runtime-src-assets.js.
  const isCorpusData = /\/src\/data\/[a-z0-9-]+\.js$/.test(url.pathname);
  // The reading fonts too: one the install missed is kept the first time it is drawn.
  const isReadingFont = url.pathname.includes('/fonts/reading/');
  if (CORPUS_BUNDLES.has(filename) || isCorpusData || isReadingFont) {
    event.respondWith(asked(corpusFirst(event.request)));
    return;
  }

  const answer = asked(coreFirst(event.request));
  event.respondWith(event.request.mode === 'navigate' ? answer.then(notFrozen) : answer);
});

/* Safari freezes a page he leaves, to have it ready for Back, with a read or a save half done in the database, and the
   app's next page waits for that one for good ("Your data is still opening"). One it may not store it does not freeze:
   Back loads the app anew, at his place. */
function notFrozen(page) {
  if (!page.ok || !/AppleWebKit\/(?!537)/.test(self.navigator.userAgent)) return page;
  const headers = new Headers(page.headers);
  headers.set('Cache-Control', 'no-store');
  return new Response(page.body, { status: page.status, statusText: page.statusText, headers });
}

async function coreFirst(request) {
  const navigate = request.mode === 'navigate';
  // A navigation with a query boots this build's shell: the network's index.html may be the next build's.
  const cached = await matchCurrent(request, navigate ? { ignoreSearch: true } : undefined);
  if (cached) return cached;

  try {
    const response = await fetch(request);
    // Code with a hash is this build's, or a 503. Not a navigation: a document the network answered reloads onto its
    // own worker (sw-register).
    const key = navigate ? null : scopeKey(request.url);
    const want = key && ASSET_INTEGRITY[key];
    // A picture or UI font the install missed is kept when its bytes are this build's. Another build's is shown, not
    // kept.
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
    // Offline: an older build's picture or font (pruneStale), never its code.
    if (request.mode !== 'navigate' && oldCopyServes(new URL(request.url, self.location.origin).pathname)) {
      const kept = await caches.match(request);
      if (kept) return kept;
    }
    if (request.mode === 'navigate') {
      // An address with a query boots this build's own shell offline too: a kept older bucket holds an older
      // index.html, and was made first.
      const shell = await matchCurrent('./index.html', { ignoreSearch: true });
      if (shell) return shell;
      const offline = (await matchCurrent('./offline.html')) || (await caches.match('./offline.html'));
      if (offline) return offline;
    }
    return new Response('Offline', { status: 503, statusText: 'Service Unavailable' });
  }
}

/* No version, so a deploy leaves it alone: the songs are published on days of their own. */
const SONGS_CACHE = 'vot-songs-v1';

async function staleWhileRevalidate(event) {
  const request = event.request;
  const cache = await caches.open(SONGS_CACHE);
  const cached = await cache.match(request);
  const network = fetch(request).then(async (response) => {
    // Never a 404, a 5xx or a redirect: a captive portal's page would become the catalog.
    if (response && response.ok && !response.redirected) {
      try { await cache.put(request, response.clone()); } catch (_e) { /* quota: still serve */ }
    }
    return response;
  }).catch(() => null);
  if (cached) {
    // Keep the worker alive until the refresh lands.
    if (typeof event.waitUntil === 'function') event.waitUntil(network);
    return cached;
  }
  const response = await network;
  return response || new Response('Songs not available offline', { status: 503, statusText: 'Service Unavailable' });
}

/** A song's cover: the kept copy, else the network's. */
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

/* A fresh catalog drops the kept covers and words of every song it hides or no longer lists. One that lists no songs is
   a broken answer and drops nothing. */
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

/* The catalog changes in place (a song taken down, others added), so the network's answer wins. The copy answers when
   the network fails, answers badly (not ok, or redirected), or takes longer than this; a slow answer still lands for
   the next ask. */
const SONGS_CATALOG_WAIT_MS = 4000;

/* Marked X-VOT-Fallback: 1, so that the page (song-catalog.js) asks again when the link returns; or X-VOT-No-Room: 1, one a
   full store could not keep (offline-editions.js says so). */
function markedCopy(cached, mark = 'X-VOT-Fallback') {
  try {
    const headers = new Headers(cached.headers);
    headers.set(mark, '1');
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
  // Keep the worker alive until a late answer lands.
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

/* After a fresh catalog the covers the bucket lacks are fetched behind everything else, or a letter first opened
   offline had none: after a pause, a few at a time, one run at a time, until the first network failure. Never on Data
   Saver or mobile data. */
const SONG_THUMB_WARM_DELAY_MS = 15000;
const SONG_THUMB_WARM_AT_ONCE = 3;
const SONG_THUMB_ID = /^[0-9a-f]{12}$/;   // audio-track.js SONG_ID: the page builds no cover URL for any other id
let songThumbWarm = null;
let songThumbWarmNext = null;

/** Data Saver, or the browser says mobile data (only Chrome can tell). */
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
  // In the same step as the last check above: no catalog can queue in between and be dropped.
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
    // Past the HTTP cache: this answer is kept until the next CORPUS_VERSION.
    const response = await fetch(request, { cache: 'reload' });
    // A redirect is a portal or a proxy, not the file.
    if (response.ok && !response.redirected) {
      if (want && !(await isThisBuilds(response, want))) {
        if (TIMING_FILE.test(key)) { askForUpdate(true); return new Response('Another build\'s timings', { status: 503, statusText: 'Service Unavailable' }); }
        askForUpdate();
        return otherBuildCopy(response, key);
      }
      const cache = await caches.open(CORPUS_CACHE);
      // Awaited, or the worker may be stopped mid-write. A full store still serves what we hold.
      try { await cache.put(request, response.clone()); } catch (e) { if (e && e.name === 'QuotaExceededError') return markedCopy(response, 'X-VOT-No-Room'); }
    }
    return response;
  } catch (_e) {
    // Offline: the previous corpus still reads (pruneStale). A file whose bytes are this build's moves into this
    // build's bucket; another's text is marked, and its timings are refused.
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

/* ── Recordings saved for offline ──
   The page saves one through the relay (release downloads answer without CORS), keyed by its GitHub URL, and plays it
   from <scope>/offline-audio/<tag>/<file>.mp3. The reader's own: only the reader's Remove deletes it. A range is cut
   from the stored bytes: Safari plays nothing answered without a 206. */
const OFFLINE_AUDIO_CACHE = 'vot-offline-audio-v1';

/* ── The search by meaning, kept ──
   Its model, runtime and passage vectors (~70 MB, <scope>/semantic/), fetched once, in the background (sw-register.js
   warmMeaningSearch) or when Search first needs them. Every file but the manifest is named by its version or its bytes,
   so a copy is never stale. The manifest is asked of the network first; semantic.js deletes the files it no longer
   names. */
const SEMANTIC_CACHE = 'vot-semantic-v1';
const SEMANTIC_PATH = /\/semantic\/[A-Za-z0-9][A-Za-z0-9._/-]{0,120}$/;
const SEMANTIC_MANIFEST = /\/semantic\/manifest\.json$/;

/** On their way: a second ask waits for the first's copy. */
/** @type {Map<string, Promise<void>>} */
const semanticInFlight = new Map();

/* These 45 MB stand back while something the reader asked for needs the line: the download is cut, and goes on from the
   byte it had reached. Only the page knows whether a recording needs it: it is asked while a file comes (LINE,
   src/utils/sw-register.js, answered with HOLD_OFFLINE). */
const LINE_LOOK_MS = 500;
/** semantic.js gives a file up that sends nothing for 45 s: a held one sends a byte it has in hand this often. */
const HELD_BYTE_MS = 20000;

const lookAgain = () => new Promise((r) => setTimeout(r, LINE_LOOK_MS));
async function askForLine() {
  try {
    for (const page of await self.clients.matchAll({ type: 'window', includeUncontrolled: true })) page.postMessage({ type: 'LINE' });
  } catch (_e) { /* nobody to ask */ }
}

/** A file behind whatever the reader asks for. @param {any} request @returns {Promise<Response>} */
async function fetchBehind(request) {
  await askForLine();
  for (const till = Date.now() + HELD_BYTE_MS; lineTaken() && Date.now() < till;) await lookAgain();
  let line = new AbortController();
  const first = await fetch(request, { cache: 'reload', signal: line.signal });
  if (!first.ok || first.redirected || !first.body || typeof first.body.getReader !== 'function') return first;
  /** @type {ReadableStreamDefaultReader<Uint8Array> | null} null: cut */ let from = first.body.getReader();
  let at = 0, skip = 0, over = false;
  const watch = async () => {
    while (!over) {
      await askForLine();
      await lookAgain();
      if (from && lineTaken()) { from = null; line.abort(); }
    }
  };
  /** The rest of it, from byte `at` on. A server that sends the whole again, or a part of a packed copy: what is there is skipped. */
  const goOn = async () => {
    line = new AbortController();
    const ask = (/** @type {Record<string, string>} */ headers) => fetch(request.url, { cache: 'no-store', headers, signal: line.signal });
    let r = await ask({ Range: 'bytes=' + at + '-' });
    const part = r.status === 206 && !r.headers.get('content-encoding') && (r.headers.get('content-range') || '').startsWith('bytes ' + at + '-');
    if (r.status === 206 && !part) r = await ask({});
    if (!r.ok || r.redirected || !r.body) throw new TypeError('the rest of ' + request.url + ': ' + r.status);
    skip = part ? 0 : at;
    from = r.body.getReader();
  };
  /** @type {Uint8Array} the last bytes that came, kept back until the next */ let hand = new Uint8Array(0);
  const body = new ReadableStream({
    start() { void watch(); },
    async pull(out) {
      try {
        for (;;) {
          if (!from) {
            for (let said = Date.now(); lineTaken(); await lookAgain()) {
              if (Date.now() - said < HELD_BYTE_MS || !hand.length) continue;
              out.enqueue(hand.slice(0, 1));
              hand = hand.subarray(1);
              said = Date.now();
            }
            if (over) return;
          }
          let got;
          try {
            if (!from) await goOn();
            got = await /** @type {any} */ (from).read();
          } catch (e) {
            if (line.signal.aborted) { from = null; continue; }   // cut, not broken
            throw e;
          }
          if (got.done) { over = true; if (hand.length) out.enqueue(hand); out.close(); return; }
          const news = got.value.subarray(Math.min(skip, got.value.length));
          skip -= got.value.length - news.length;
          at += news.length;
          if (!news.length) continue;
          const ready = hand;
          hand = news;
          if (ready.length) { out.enqueue(ready); return; }
        }
      } catch (e) { over = true; out.error(e); }
    },
    cancel() { over = true; line.abort(); },
  });
  return new Response(body, { status: 200, headers: { 'Content-Type': first.headers.get('content-type') || 'application/octet-stream' } });
}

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
      // in the same step as the look above: a later ask finds it
      semanticInFlight.set(request.url, new Promise((res) => { landed = () => { semanticInFlight.delete(request.url); res(); }; }));
    }
  }
  const done = () => { if (landed) landed(); };
  let response;
  try {
    response = networkFirst ? await fetch(request, { cache: 'no-cache' }) : await fetchBehind(request);
  } catch (_e) {
    done();
    const hit = await cache.match(request);
    return hit || new Response('Not available offline', { status: 503, statusText: 'Service Unavailable' });
  }
  // A redirect is a portal or a proxy: never kept. A full store loses only the copy. The answer goes out as soon as its
  // headers arrive and is stored as it streams: semantic.js gives up on a file that sends nothing for 45 s.
  if (response && response.ok && !response.redirected) {
    const store = cache.put(request, response.clone()).catch(() => { /* full store: served, not kept */ }).then(done);
    if (typeof event.waitUntil === 'function') event.waitUntil(store);
  } else {
    done();
  }
  return response;
}

/* The retired screen bundles: older builds load bundle-e..h.js and screens-e..h.min.css by name, and the server no
   longer has them. Their page may never learn that this worker claimed it, and its Try again would fail for good. So
   this answers the names, offline too: an empty stylesheet (the old loader waits on it) and a script that does what the
   old build's own update reload does (mark it, let the page save, reload), at most once a minute per tab. Only this
   worker's own dist/. No future file may take these names. */
const SW_DIR = (self.location.pathname || '/').replace(/[^/]*$/, '');
/* A page's name, or a verse as people write one (John%203:16). GitHub shows privacy.html at /app/privacy, offline.html at /app/offline. */
const PAGE_NAME = /^(?!(privacy|offline)$)[\w%:,'-]+$/;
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
 * A saved recording, whole or the range asked for. Not saved (removed while it played): the release itself, by
 * redirect.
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
