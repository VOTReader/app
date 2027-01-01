#!/usr/bin/env node
/* npm run pictures: every place of the app as it looks, in the order of docs/APP-MAP.md.

     npm run pictures                       all of them, on a phone, in the dark; the last ones on a computer
     npm run pictures -- plans "a verse"    the places with these words in their name or address; computer, the last ones
     npm run pictures -- --light --large    in the light, with text at 180 %; --width 768, another screen

   They lie in e2e-shots/pictures/, and index.html beside them shows them all (tools/app-pictures.html). The pages come from the map: a
   row with an address is opened by it, and has to show the screen the row names. What has no address (a sheet, a menu, a page inside
   another) stands in WAYS below; what looks another way on a computer, in COMPUTER. The songs and the Garden's pictures are the real
   ones while there is internet. */
import { mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { end, openApp, share, wrong } from './walk-kit.mjs';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const args = process.argv.slice(2), flag = (/** @type {string} */ k) => args.includes('--' + k);
const width = flag('width') ? Number(args.splice(args.indexOf('--width'), 2)[1]) : 412, asked = args.filter((a) => !a.startsWith('--'));
const LOOK = { width, height: 915, theme: /** @type {'dark' | 'light'} */ (flag('light') ? 'light' : 'dark'), scale: flag('large') ? 1.8 : 1, net: real, before: microphone };
const OUT = resolve(ROOT, 'e2e-shots', ['pictures', flag('light') && 'light', flag('large') && 'large', width !== 412 && width].filter(Boolean).join('-'));

/* Under a row of the map (its address, or its name where it has none): what opens from it, and what is pressed there, one after the
   other. A way that begins with an address starts on that page instead. A name that is itself a row of the map is that row's picture.
   A step is the first words of a button, or ~ a regular expression, .class as a screen reader presses it, "words" typed, @words a finger
   on them, =words the words chosen, ↓ the foot of the page, ↓words the place where they stand. */
const WAYS = `
/the-seventh-day
  The ⋯ menu                          More
  Find in this letter                 More › Find in this letter › "day"
  Auto-scroll                         More › Auto-scroll
  Words you select                    /the-wide-path › =Peoples of the earth
  Write a note                        /the-wide-path › =Peoples of the earth › Note
  Link to…                            /the-wide-path › =Peoples of the earth › Link
  A place linked before               /the-wide-path › =Peoples of the earth › Link › Links
  Your highlight                      mark.hl-mark
  Your note                           Open note
  Its notebook                        Open note › Notebook
  Links here                          Open link
  A footnote                          Footnote 1
  Compare, in a footnote              Footnote 1 › Compare
  The chapter, and the way back       Footnote 1 › Read chapter
  Footnotes, opened                   Expand all footnotes
  The end of a letter                 ↓
  Songs from this letter              /and-he-shall-be-called-i-am › ↓Songs from this letter
  A bookmark                          /the-wide-path › Bookmark › Open bookmark options
/wtlb-introduction
/garden
/bible
  Bible translation                   Bible translation
/genesis
  Go to a psalm                       /psalms › Go to a psalm
/john-3
  Another chapter                     John 3
  Another book                        John 3 › Another book
  A verse                             @There was a man
  Related verses                      @There was a man › Related
  Letters that quote it               /john-1 › @In the beginning › ~^\\d+.(letter|stud)
  Compare                             @There was a man › Compare
  Greek                               @There was a man › ~Greek
  The end of a chapter                ↓
  Letters that quote the chapter      ↓ › ~Letters and studies that quote
/answers
  More questions                      More questions
  A commandment                       ~You Shall Have No Other gods
  All topics, A to Z                  A–Z
  About this collection               About this collection
/wtlb-regarding-creation
  Contents                            ~Contents
  Share as a card                     More › Share as a card
/answers-media
  A chart                             ~^Chart: The TRUE|a chart
/purity-ch2
  On this page                        /more-than-a-man-ch5 › ~prophecies
/study-matthew-5
  Study notes                         More › Study notes
  Notes on a verse                    ~study notes? on verse 4
/scripture-web
  Go to                               Go to a book
  Filters                             Filters
  List                                List
  Two connected verses                List › Isaiah 55:8
  A verse                             List › Isaiah 55:8 › Go to this verse: Isaiah 55:8
  A letter                            List › Isaiah 55:8 › Go to this verse: Isaiah 55:8 › Cited in the Volumes › Verses it cites
  Your path                           List › Isaiah 55:8 › Go to this verse: Isaiah 55:8 › Jeremiah 29:11 › Go to this verse › Your path
  More controls                       More controls
  How to read this web                More controls › How to read this web
  About the data                      More controls › About the data
  My Web                              My Web
  My Web, as a list                   My Web › List
/garden-7
  Pages                               ~go to a page
  Image size                          ~go to a page › Image size

/listen-volumes
  Letter voice                        Letter voice
/listen-two
  A recording's ⋯                     More for
  Download Volume Two                 Download Volume Two
/listen-bible-brm-kjv
  A book's ⋯                          More for
  A book's chapters                   Genesis
  Go to a psalm                       Psalms › Go to a psalm
/songs
  a list, People, Your songs          The Lord’s Word only
  Your songs                          Your songs
  People                              People
  Find a song                         Song, letter, line or person
  Letters read with music             ~Spoken$ › Letters read with music
  Download songs                      Download everything
  MP3 files                           Download everything › MP3 files
a list, People, Your songs
  Its other lists                     All:
  Any sound                           Any sound
  Download the list                   Download,
  A song's ⋯                          More for
/listen-offline
  On this phone                       ~^On this (phone|computer|tablet)$
  Which voice to download             Which voice to download
  Download these?                     ~^Volume One$ › ~^Download$

/plans
  New plan, Change                    New
  A plan's ⋯                          More for
  a plan                              All seven Volumes
New plan, Change
  The Bible                           .pl-pick-main
  Its settings                        The Volumes of Truth › Add
  What to read                        The Volumes of Truth › Add › What to read
  Where you are                       The Volumes of Truth › Add › Where you are
  Pace                                The Volumes of Truth › Add › Pace
  Week                                The Volumes of Truth › Add › Week
  Breaks                              The Volumes of Truth › Add › Breaks
  Keep this plan?                     The Volumes of Truth › Add › Back
a plan
  Its ⋯                               ~^More$
  Change                              Change
  A day                               ~(Mon|Tue|Wed|Thu|Fri|Sat|Sun), [A-Z][a-z]+ \\d+$
  All days                            All days
  reading in the plan                 ~^A Word of Warning(?!, read)
reading in the plan
  The day's readings                  ~The day’s readings
  the day's end                       Next
/progress
  Its books and letters               ~^The Volumes
  A letter in it                      ~^The Volumes › Volume Two › ~^The Wide Path
/notes
  A note                              All notes › ~^Open note: The Seventh Day
  Its ⋯                               All notes › Note options
  Writing it                          All notes › Note options › Edit note
  Move to a notebook                  All notes › Note options › Notebook
  Notebooks                           Notebooks
  A notebook                          Notebooks › Steadfast
/highlights
  Its ⋯                               Underline › Highlight options
/bookmarks
  Sort                                Sort
  Its ⋯                               Bookmark options
/journal
  an entry                            Morning reading
  Its ⋯                               Entry options
an entry
  Its ⋯                               More
  writing it                          Edit
writing it
  Its ⋯                               Entry options
  Insert                              /journal › New entry › Insert
  A passage                           /journal › New entry › Verse or passage
  A letter or chapter                 /journal › New entry › Insert › Letter or chapter
  A voice note                        /journal › New entry › Voice
/links
  Its ⋯                               Link options
/history
  Its ⋯                               History options

/search
  While you type                      .search-input › "john"
  What it finds                       .search-input › "sabbath"
  A passage                           .search-input › "John 3:16"
  In another order                    .search-input › "sabbath" › ~^Volumes \\d › Sort:
ANYWHERE
  Tabs                                /the-wide-path › Open tabs
  Quick settings                      /yours › Quick settings
  Welcome                             new
  the player bar                      /chosen-by-god › ~^Listen ·
  the player                          /chosen-by-god › ~^Listen · › ~Open listening controls
  a song's page                       /and-he-shall-be-called-i-am › ↓Songs from this letter › .letter-songs-card button
Tabs
  Tab options                         Tab options
  A tab's ⋯                           .tab-tile-more
  Name this tab                       .tab-tile-more › Give it a name
/settings
  Find a setting                      #settings-find-input › "font"
  Appearance                          Appearance
  Reading                             ~^Reading(?! progress)
  Auto-scroll                         ~^Reading(?! progress) › Auto-scroll
  Listening                           Listening
  Search, tabs and history            Search, tabs and history
  Sharing                             Sharing
  The Garden                          The Garden
  Your data                           Your data
  Move to a new phone                 Your data › Move to a new
  Delete all your data?               Your data › Delete all my data
  Reading progress                    Reading progress
  Show me around                      Show me around
  What you can do                     What you can do
  Install VOTReader                   Install VOTReader
/about
  What's new                          What’s new
  Credits and privacy                 Credits and privacy
the player
  Speed                               Speed
  Sleep timer                         Sleep timer
  Voice                               Voice
  Up next                             Up next
a song's page
  Versions                            .sp-count
  Its ⋯                               More for
`;
/* The last part: in a wide window, with a mouse. */
const COMPUTER = `
  Read                                /
  The Volumes of Truth                /volumes
  Two Bibles side by side             /john-3 › More › Two Bibles side by side
  Words you select                    /the-wide-path › =Peoples of the earth
  A note, by its words                /the-seventh-day › Open note
  Answers Only God Can Give           /answers
  The Scripture Web, two verses       /scripture-web › List › Isaiah 55:8
  Yours                               /yours
  A letter, the player beside it      /the-seventh-day › ~^Listen · › ~Open listening controls
  Songs, the player beside them       /songs › The Lord’s Word only › .sg-row-main
`;
/** What the reader has done before the pictures, besides what walk-kit's settleIn gives him. */
const HABITS = ['/plans › New › The Volumes of Truth › Add › Start'];

/** @typedef {{ name: string, way: string, file: string, screen?: string }} Shot */
/** @typedef {{ part: string, name: string, path: string[], address: string, screen: string, way: string, shots: Shot[] }} Row */
const fileOf = (/** @type {Row} */ r, name = '') => [r.part, ...r.path, r.name, name].join(' ').replace(/⋯/g, 'menu').replace(/[^\w\s-]/g, '').trim().replace(/[\s-]+/g, '-').toLowerCase();

/** The rows of the map's Places, in its order. @returns {Row[]} */
function places() {
  const rows = /** @type {Row[]} */ ([]), path = /** @type {string[]} */ ([]), taken = new Set();
  for (const line of readFileSync(resolve(ROOT, 'docs/APP-MAP.md'), 'utf8').split('## Places')[1].split('```')[1].split('\n').slice(2)) {
    const m = /^( *)(\S.*?)(?: \*)?(?: {2,}(.*))?$/.exec(line), depth = m ? m[1].length / 2 : 0;
    if (!m || (!m[3] && depth)) continue;   // the line of what stands on Settings' first page
    const [, , name, more = ''] = m, cells = more.split(/ {2,}/), at = cells.findIndex((c) => /^\/[\w-]*$/.test(c));
    path.length = depth; path[depth] = name;
    const address = at < 0 || taken.has(cells[at]) ? '' : cells[at], screen = address ? cells.slice(at + 1).find((c) => c[0] !== '/') || '' : '';
    taken.add(address);
    rows.push({ part: path[0], name, path: path.slice(1, -1), address, screen: /^[a-z-]+$/.test(screen) ? screen : '', way: address, shots: [] });
  }
  return rows;
}

const rows = places();
let under = /** @type {Row | undefined} */ (undefined);
for (const line of WAYS.split('\n').filter(Boolean)) {
  const m = /^ {2}(\S.*?) {2,}(.*)$/.exec(line);
  if (!m) { under = rows.find((r) => (line[0] === '/' ? r.address === line : r.name === line && !r.address)); if (!under) wrong(`${line}: no such row in docs/APP-MAP.md`, 'WAYS'); continue; }
  if (!under) continue;
  const [, name, way] = m, full = /^(\/|new)/.test(way) ? way : `${under.way} › ${way}`, own = rows.find((r) => r.name === name && !r.way);
  if (own) own.way = full; else under.shots.push({ name, way: full, file: fileOf(under, name) });
}
if (width === 412) for (const line of COMPUTER.split('\n').filter(Boolean)) {
  const [, name = '', way = ''] = /^ {2}(\S.*?) {2,}(.*)$/.exec(line) || [];
  rows.push({ part: 'COMPUTER', name, path: [], address: way.split(' › ')[0], screen: '', way, shots: [] });
}
for (const r of rows) {
  if (r.way) r.shots.unshift({ name: r.name, way: r.way, file: fileOf(r), ...(r.screen ? { screen: r.screen } : {}) });
  else if (r.name !== 'ANYWHERE') wrong('the map has it, and there is no picture of it', r.name);
  if (asked.length) r.shots = r.shots.filter((s) => asked.some((a) => [r.part, ...r.path, r.name, s.name, s.way.split(' › ')[0]].join(' ').toLowerCase().includes(a.toLowerCase())));
}
const todo = rows.flatMap((r) => r.shots);
if (!todo.length) { console.log('no place has these words in its name or address: ' + asked.join(', ')); process.exit(1); }

/** What lies outside the app, as it is today: the songs, their words, the Garden's pictures. Nothing else is ever asked. */
const fetched = /** @type {Map<string, Promise<any>>} */ (new Map());
/** @param {string} url */
function real(url) {
  if (!/^https:\/\/(votreader\.github\.io\/songs\/|github\.com\/VOTReader\/votreader-assets\/releases\/download\/garden-)/.test(url)) return null;
  let had = fetched.get(url);
  if (!had) fetched.set(url, had = fetch(url).then(async (r) => (r.ok ? { status: 200, headers: { 'Access-Control-Allow-Origin': '*' }, contentType: r.headers.get('content-type') || '', body: Buffer.from(await r.arrayBuffer()) } : null)).catch(() => null));
  return had;
}

/** In the page, before the app: a microphone, for the page that records. */
function microphone() {
  navigator.mediaDevices.getUserMedia = async () => { const c = new AudioContext(), hum = c.createOscillator(), to = c.createMediaStreamDestination(); hum.connect(to); hum.start(); return to.stream; };
}
/** In the page: every text it may still be fetching. */
const texts = () => { const w = /** @type {any} */ (window); return Promise.all([w.__loadBibleCorpus, w.__loadVotCorpus, w.__loadMatthewCorpus].map((f) => f().catch(() => null))).then(() => null); };
/** In the page: nothing on the glass is still to come, no words and no picture. */
const there = () => !document.querySelector('.srch-busy') && ![/** @type {any} */ (window).__look.root(), ...document.querySelectorAll('.vot-toast.show')].some((e) => /(\bloading\b.{0,40}|getting [\w ]+ ready)(…|\.\.\.)/i.test(e.innerText)) && [...document.images].every((i) => { const r = i.getBoundingClientRect(); return i.complete || !r.width || r.bottom < 0 || r.top > innerHeight || r.right < 0 || r.left > innerWidth; });

/** In the page: where these words stand. `choose`: they are chosen too, as by a hold and a drag. @param {string} said @param {boolean} choose */
function words(said, choose) {
  const all = document.createTreeWalker(/** @type {any} */ (window).__look.root(), NodeFilter.SHOW_TEXT), r = document.createRange(), s = /** @type {Selection} */ (getSelection());
  let n = /** @type {Text | null} */ (all.nextNode()); while (n && !n.data.includes(said)) n = /** @type {Text | null} */ (all.nextNode());
  if (!n) return null;
  r.setStart(n, n.data.indexOf(said)); r.setEnd(n, r.startOffset + said.length);
  if (choose) { s.removeAllRanges(); s.addRange(r); }
  const b = r.getClientRects()[0]; return { x: b.x + b.width / 2, y: b.y + b.height / 2 };
}
/** @param {any} app @param {string} step */
async function press(app, step) {
  const { page } = app;
  if (step[0] === '/') {   // from Home, with no plan half made and no list as he left it: a page that is open already would stay as it is, with what was opened on it
    await page.evaluate(() => /** @type {any} */ (window).__goHome()); await app.rest();
    await page.evaluate(() => /** @type {any} */ (window).__flushPersistState((/** @type {any} */ u) => ({ ...u, tabs: u.tabs.map((/** @type {any} */ t) => ({ ...t, plansAt: null, views: {} })) }), { reload: true }));
    return app.visit(step);
  }
  if (step[0] === '"') { await page.keyboard.type(step.slice(1, -1)); return app.rest(); }
  if (step[0] === '@' || step[0] === '=') {
    const spot = await app.until(words, step + ' stands there', step.slice(1), step[0] === '=');
    if (step[0] === '@') await app.touch(spot.x, spot.y); else await app.until(() => !!document.querySelector('.sel-toolbar'), 'the sheet for chosen words comes up');
    return app.rest();
  }
  const here = (/** @type {string} */ css, /** @type {boolean} */ foot, /** @type {string} */ words) => {
    const e = /** @type {any} */ ([...document.querySelectorAll(css)].find((x) => { const r = x.getBoundingClientRect(); return r.left > -5 && r.left < innerWidth && x.getClientRects().length && (!words || (x.textContent || '').trim() === words); }));   // the pages beside this one are drawn too
    if (!e) return false;
    if (words) { e.style.scrollMarginTop = '130px'; e.scrollIntoView({ block: 'start' }); } else if (foot) e.scrollTop = e.scrollHeight; else { e.focus({ preventScroll: true }); e.click(); }
    return true;
  };
  if (/^[↓.#]|^mark/.test(step)) {
    const down = step[0] === '↓', words = down ? step.slice(1) : '';
    await app.until(here, step + ' is there', words ? 'h2' : down ? '.screen-scroll' : step, down, words); return app.rest();
  }
  return app.tap({ role: 'any', name: new RegExp(step[0] === '~' ? step.slice(1) : '^' + step.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')) });
}

/** Somebody new, for the page he meets first. @type {Promise<any> | null} */ let guest = null;
/** @param {any} app @param {Shot} shot */
async function take(app, shot) {
  const steps = shot.way.split(' › ');
  if (steps[0] === 'new') { app = await (guest ??= openApp({ ...LOOK, state: null })); await app.up(); await app.rest(); steps.shift(); }
  app.at(shot.file);
  for (const s of steps) await press(app, s);
  const on = await app.page.evaluate(() => { const w = /** @type {any} */ (window); w.__flushPersistState(); const st = w.StateStore.get() || {}; return ((st.tabs || [])[st.activeTabIdx || 0] || {}).screen; });
  if (shot.screen && on !== shot.screen) app.fault(`docs/APP-MAP.md has ${shot.screen} at ${shot.way}, and it is ${on}`);
  await app.page.evaluate(texts); await app.rest();
  await app.page.waitForFunction(there, { timeout: 30000 }).catch(() => app.fault('something on the glass has not come in half a minute'));
  writeFileSync(resolve(OUT, shot.file + '.webp'), await app.page.screenshot({ type: 'webp', quality: 82 }));
  if (asked.length) console.log(resolve(OUT, shot.file + '.webp'));
  if (shot.way.endsWith('More › Auto-scroll')) for (const s of ['More', 'Auto-scroll']) await press(app, s);   // off again, or its bar lies on every page after this one
}

if (!asked.length) rmSync(OUT, { recursive: true, force: true });
mkdirSync(OUT, { recursive: true });
const missing = new Set();
/** @param {number} n so many readers side by side; one alone draws the Scripture Web as well @param {Shot[]} shots @param {boolean} [computer] */
const some = (n, shots, computer = false) => share(Math.min(n, Math.ceil(shots.length / 3)), { ...LOOK, drawn3d: n === 1 }, shots, async (app, shot) => {
  try { await take(app, shot); } catch (e) { missing.add(shot); wrong(String(/** @type {any} */ (e).message || e).split('\n')[0], shot.file); }
}, async (app) => {
  const { page } = app;
  if (computer) {
    await page.setViewport({ width: 1440, height: 900, deviceScaleFactor: 2, isMobile: false, hasTouch: false });
    app.touch = async (x, y) => { await page.mouse.click(x, y, { delay: 30 }); await new Promise((r) => setTimeout(r, 300)); };   // two at once in one place would be a double click
  } else await page.setViewport({ .../** @type {any} */ (page.viewport()), deviceScaleFactor: 2 });
  if (!computer && width < 600) await page.setUserAgent({ userAgent: (await page.browser().userAgent()).replace(/\(.*?\)/, '(Linux; Android 10; K)').replace('HeadlessChrome', 'Chrome').replace(' Safari', ' Mobile Safari') });
  await app.settleIn(); await page.evaluate(() => /** @type {any} */ (window).AboutSeenFlagStore.set());   // he has had the welcome: what stands at a page's end for somebody a link brought is not for him
  for (const h of HABITS) for (const s of h.split(' › ')) await press(app, s);
});
const wide = todo.filter((s) => s.file.startsWith('computer-')), web = todo.filter((s) => !wide.includes(s) && s.way.startsWith('/scripture-web'));
await Promise.all([some(1, web), some(4, todo.filter((s) => !wide.includes(s) && !web.includes(s)))]);
await some(1, wide, true);

const shown = rows.map((r) => ({ part: r.part, path: r.path, name: r.name, address: r.address, shots: r.shots.filter((s) => !missing.has(s)).map((s) => [s.name, s.file]) })).filter((r) => r.shots.length);
if (!asked.length) writeFileSync(resolve(OUT, 'index.html'), readFileSync(resolve(ROOT, 'tools/app-pictures.html'), 'utf8').replace('/* PLACES */', () => JSON.stringify(shown).replace(/</g, '\\u003c').replace(/\{"part"/g, '\n$&')));
console.log(`${todo.length - missing.size} pictures: ${asked.length ? OUT : resolve(OUT, 'index.html')}`);
end('every place has its picture');
