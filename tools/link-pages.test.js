// @ts-nocheck
/* What a messenger shows for a shared link (share, 12-23): tools/link-pages.mjs writes one small file for every page a
   link may name. A crawler runs no script, so what stands in the file is all it knows; a reader is sent on at once. */
import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { appPages, readingPages, songPages, placePages, openingWords, pageHtml, pictureSize, notFoundHtml } from './link-pages.mjs';
import { everyPage } from './first-words.mjs';
import { passageLinkFor, PUBLIC_APP_URL } from '../app/src/main/assets/src/utils/passage-link.js';
import { askOfPage, namedPages } from '../app/src/main/assets/src/utils/page-names.js';

const ASSETS = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../app/src/main/assets');
const pages = readingPages();
const page = (p) => pages.find((x) => x.path === p);
const meta = (html, name) => (html.match(new RegExp('<meta (?:name|property)="' + name + '" content="([^"]*)"')) || [])[1];
/** Where the file sends a phone that opens it at `address`. */
function sent(html, address, agent = 'Mozilla/5.0 (Linux; Android 15)', from = null) {
  const at = new URL(address, PUBLIC_APP_URL);
  let to = null;
  const location = { search: at.search, pathname: at.pathname, hash: at.hash, replace: (u) => { to = new URL(u, at).href; } };
  const session = { setItem: (k, v) => { if (!from) throw new Error('denied'); from[k] = v; } };
  new Function('location', 'navigator', 'document', 'sessionStorage', html.split('<script>')[1].split('</script>')[0])(location, { userAgent: agent }, { referrer: 'https://l.facebook.com/' }, session);
  return to;
}

describe('the pages', () => {
  it('a letter The Holy Days gathers goes by its own Volume and number, as a copy of it does', () => {
    const from = (/** @type {string} */ p) => page(p).text.split(' · ').slice(0, 2).join(' · ');
    expect(from('do-this-in-remembrance-of-me')).toBe('Volume Two · Letter 7');
    expect(from('walking-in-the-footsteps-of-the-messiahs-passion')).toBe('Volume Four · Letter 20');
    expect(from('i-am-the-passover-and-the-lamb-the-new-covenant-with-men')).toBe('Volume Two · Letter 4');
    expect(pages.filter((p) => /Regarding The Holy Days · Letter/.test(p.text)).map((p) => p.path)).toEqual([]);
  });
  it('every page a link may name has one, and only those', () => {
    const paths = pages.map((p) => p.path);
    expect(new Set(paths).size).toBe(paths.length);
    expect(pages.filter((p) => p.ask.startsWith('?p=bible:'))).toHaveLength(1189);
    expect(paths.filter((p) => !/^[\w-]+$/.test(p)), 'one folder deeper and a worker from before 12-23 cannot open it').toEqual([]);
    const files = fs.readdirSync(ASSETS).map((f) => f.replace(/\.html$/, ''));
    expect(paths.filter((p) => ['404', 'first', 'index', ...files].includes(p)), 'a file of the site by that name').toEqual([]);
    const need = everyPage().map((k) => passageLinkFor(k).slice(PUBLIC_APP_URL.length).split('?')[0]);
    expect(pages.filter((p) => !p.ask.startsWith('?p=bible:')).map((p) => p.path).sort()).toEqual([...new Set(need)].sort());
  });

  it('says the page’s name, where it is from and how it opens, and nothing of its own', () => {
    expect(page('the-wide-path')).toMatchObject({ title: 'The Wide Path',
      text: expect.stringMatching(/^Volume Two · Letter 1 · Thus says The Lord: Peoples of the earth, why do you corrupt and pollute My garden\?!/) });
    expect(page('john-3')).toMatchObject({ title: 'John 3', text: 'The Bible · Nicodemus and the New Birth · John the Baptist’s Final Witness' });
    expect(page('john-17').text, 'with the Names restored, as its page has it').toMatch(/^The Bible · YahuShua Prays/);
    expect(page('matthew-5')).toMatchObject({ title: 'Matthew 5', ask: '?p=bible:matthew-plain:5:1&page=matthew-5' });
    expect(page('study-matthew-5').text).toMatch(/^Matthew Study Bible · The Beatitudes/);
    // not "Introduction", and each of the three its own page
    expect(['introduction', 'wtlb2-introduction', 'blessed-introduction'].map((id) => page('wtlb-' + id).title)).toEqual(['Words To Live By: Part One', 'Words To Live By: Part Two', 'The Blessed']);
    for (const p of pages) { expect(p.title, p.path).toBeTruthy(); expect(p.text, p.path).toBeTruthy(); }
  });

  it('the opening words end where a sentence ends, without the date, the headings or a mark of the file’s', () => {
    expect(openingWords({ paragraphs: [{ text: '_7/5/10_ **From The Lord**\n_For All Those Who Have Ears to Hear_' }, { text: '**A Heading**' }, { text: '_One._{{ref:John 1:1}} Two!' }] })).toBe('One. Two!');
    const long = 'a'.repeat(400) + '.';
    expect(openingWords({ blocks: [{ type: 'para', segments: [{ t: 'italic', v: '2010 Wisdom Given to Timothy\nFor The Lord’s Little Flock, and For All' }] }, { type: 'para', segments: [{ t: 'text', v: 'One.\nTwo!' }] }] })).toBe('One.\nTwo!');
    expect(openingWords({ blocks: [{ type: 'para', segments: [{ t: 'text', v: long + ' More.' }] }] })).toBe(long);   // never cut
    // the names over a study's lists, and the lines over a letter in one paragraph with it
    expect(openingWords({ blocks: ['Scriptures: None', 'Scriptures:', 'One. Two!'].map((v) => ({ type: 'para', segments: [{ t: 'text', v }] })) })).toBe('One. Two!');
    expect(pages.filter((p) => /\( [A-Z]+\)/.test(p.text)).map((p) => p.path)).toEqual([]);
    expect(pages.filter((p) => /Scriptures: None|^\d+\/\d+\/\d+/.test(p.text)).map((p) => p.path)).toEqual([]);
    expect(pages.filter((p) => /\{\{|\*\*|(^|\s)_/.test(p.text)).map((p) => p.path)).toEqual([]);
  });
});

// 12-25: "Behold, My name / A tower of strength" stood on 195 cards, a sign no page has.
describe('the words as published', () => {
  const para = (/** @type {string} */ v) => ({ type: 'para', segments: [{ t: 'text', v }] });
  it('a line ends where the page ends it, with no sign for it', () => {
    expect(openingWords({ blocks: [{ type: 'poetry', lines: [[{ t: 'text', v: 'Behold, My name' }], [{ t: 'text', v: 'A tower of strength.' }]] }, para('One.')] })).toBe('Behold, My name\nA tower of strength.\nOne.');
    expect(pages.filter((p) => / \/ /.test(p.text)).map((p) => p.path)).toEqual([]);
    expect(pages.filter((p) => /\n/.test(p.text)).length).toBeGreaterThan(300);
    const html = pageHtml(page('the-holy-spirit'));
    expect(meta(html, 'og:description')).toMatch(/a person\?&#10;Thus says The Lord:/);
    expect(meta(html, 'description')).toMatch(/a person\? Thus says The Lord:/);
  });
  it('a letter that answers a question opens with it, whole', () => {
    expect(page('the-holy-spirit').text).toMatch(/^Volume Two · Letter 5 · These questions were asked of The Lord: Lord, should we worship the Holy Spirit\? Is the Holy Spirit a person\?\nThus says The Lord: /);
    expect(page('bear-much-fruit').text).toMatch(/because of Your Word\?\n\[The Lord answered\] Beloved, /);
    for (const id of ['one-truth-one-church', 'do-not-be-tempted']) expect(page(id).text).toMatch(/ · This question was asked of The Lord[^]+\?\nThus says The Lord/);
    expect(openingWords({ preamble: 'Lord, ' + 'why '.repeat(60) + 'so?', blocks: [para('One.')] }), 'the answer is never left out for a long question').toMatch(/so\?\nOne\.$/);
  });
  it('a chapter that is only verses opens with the passage over it, and a letter with its own words', () => {
    expect(page('more-than-a-man-ch1').text).toMatch(/ · Section One · Behold, My name alone stands throughout the generations/);
    expect(page('recompense').text).toMatch(/^Volume Seven · Letter 9 · The Day has come, it is here/);
  });
  it('keeps a reference that is a word of its sentence, and leaves nothing of one that is not', () => {
    expect(openingWords({ paragraphs: [{ text: 'The Greek in {{ref:John 14:17}} comes from another word.' }] })).toBe('The Greek in John 14:17 comes from another word.');
    expect(openingWords({ paragraphs: [{ text: 'He breathed on them. ~ ({{ref:John 20:22}} NKJV)' }] })).toBe('He breathed on them.');
    expect(openingWords({ paragraphs: [{ text: 'You must be reborn -\nOf the Spirit.' }] })).toBe('You must be reborn -\nOf the Spirit.');
    expect(pages.filter((p) => /~ \(|\(\s*\)/.test(p.text)).map((p) => p.path)).toEqual([]);
  });
});

describe('a page’s file', () => {
  it('carries the card a messenger draws, its picture whole and by an absolute address', () => {
    for (const p of ['the-wide-path', 'lamb-of-god-ch7', 'john-3']) {
      const html = pageHtml(page(p));
      expect(meta(html, 'og:title')).toBe(page(p).title);
      expect(meta(html, 'og:site_name')).toBe('VOTReader');
      expect(meta(html, 'og:url'), 'Facebook would send every verse to the page’s top').toBeUndefined();
      const file = path.join(ASSETS, meta(html, 'og:image').slice(PUBLIC_APP_URL.length));
      expect(meta(html, 'og:image').startsWith(PUBLIC_APP_URL)).toBe(true);
      expect(fs.statSync(file).size, 'WhatsApp draws no picture over 600 KB').toBeLessThan(600000);
      expect(Number(meta(html, 'og:image:width'))).toBeGreaterThanOrEqual(300);
      expect(html.length).toBeLessThan(2500);
    }
    expect(pictureSize(fs.readFileSync(path.join(ASSETS, 'study-cover-lamb.jpg')))).toEqual([900, 1275]);
  });

  it('a quote or a bracket in a title stays inside its place', () => {
    const html = pageHtml({ path: 'x', ask: '?p=letter:x:0', title: 'The "Trinity" <Exposed>', text: 'A & B' });
    expect(meta(html, 'og:title')).toBe('The &quot;Trinity&quot; &lt;Exposed&gt;');
    expect(meta(html, 'og:description')).toBe('A &amp; B');
  });

  it('sends a reader on to the very passage, whatever a messenger adds to the link; a crawler stays', () => {
    for (const key of ['bible:john:3:16', 'letter:the-wide-path:3', 'study:matthew-5:12-s0', 'wtlb:charity:0']) {
      const link = passageLinkFor(key), html = pageHtml(page(link.slice(PUBLIC_APP_URL.length).split('?')[0]));
      for (const more of ['', '&fbclid=IwAR0_x']) expect(sent(html, link + more)).toBe(PUBLIC_APP_URL + '?p=' + key + more);
    }
    const html = pageHtml(page('john-3'));
    expect(sent(html, 'john-3?p=bible:john:3:16', 'Safari/601.2.4 facebookexternalhit/1.1 Facebot Twitterbot/1.0')).toBeNull();
    expect(html).toContain('<noscript><a href="./?p=bible:john:3:1&amp;page=john-3">');
  });

  it('a page’s own address: the file asks what the app itself asks for that name, at its top and at a place', () => {
    for (const p of pages) for (const at of ['', '7']) expect(sent(pageHtml(p), p.path + (at && '#' + at))).toBe(PUBLIC_APP_URL + askOfPage(p.path, at).search);
    expect(sent(pageHtml(page('john-3')), 'john-3?fbclid=IwAR0_x#16')).toBe(PUBLIC_APP_URL + '?p=bible:john:3:16');
    expect(sent(pageHtml(page('more-than-a-man-ch2')), 'more-than-a-man-ch2#2-ot-2')).toBe(PUBLIC_APP_URL + '?p=letter:more-than-a-man-ch2:2:ot:2');
    expect(sent(pageHtml(page('john-3')), 'john-3#comments')).toBe(PUBLIC_APP_URL + '?p=bible:john:3:1&page=john-3');
  });
});

it('each file keeps where he came from for the app’s page, which hears only of the file', () => {
  for (const html of [pageHtml(page('john-3')), notFoundHtml()]) { const kept = {}; sent(html, '/app/john-3', undefined, kept); expect(kept).toEqual({ 'vot-from': 'https://l.facebook.com/' }); }
});

describe('the app’s other pages', () => {
  const made = appPages(), of = (p) => made.find((x) => x.path === p);
  it('each has a file by its name, called as its tab is, which asks for it by that name', () => {
    expect(made.map((p) => p.path)).toEqual([...namedPages().keys()]);
    for (const p of made) { expect(p.title, p.path).toBeTruthy(); expect(sent(pageHtml(p), p.path)).toBe(PUBLIC_APP_URL + '?page=' + p.path); }
    expect(of('settings').title).toBe('Settings');
    expect(of('john')).toMatchObject({ title: 'John', text: 'New Testament' });
    expect(of('purity')).toMatchObject({ title: 'Purity', text: 'Bible/Letter Study' });
    expect(of('matthew-study-bible')).toMatchObject({ title: 'Matthew', text: 'Matthew Study Bible' });
    expect(of('listen-two')).toMatchObject({ title: 'Listen', text: 'Volume Two' });
    expect(of('listen-study-purity')).toMatchObject({ title: 'Listen', text: 'Purity' });
  });
  it('none of them has the name of a page for reading; the web’s own card and the songs’ stand in for theirs', () => {
    const own = new Set(made.map((p) => p.path));
    expect(pages.filter((p) => own.has(p.path))).toEqual([]);
    expect(placePages().filter((p) => own.has(p.path)).map((p) => [p.path, p.ask])).toEqual([['scripture-web', '?page=scripture-web']]);
  });
});

describe('the songs', () => {
  const song = (id, f, more) => ({ id, f, sh: 1, cr: 'Sky', ...more });
  const made = songPages({ families: [{ id: 'come-home', t: 'Come "Home"', col: 'one', feat: 'bbbbbbbbbbb1' }, { id: 'gone', t: 'Gone', col: 'one', feat: 'cccccccccccc' }],
    songs: [song('aaaaaaaaaaa1', 'come-home', { cr: 'Eliana' }), song('bbbbbbbbbbb1', 'come-home'), song('cccccccccccc', 'gone', { hid: true })] });
  it('each has its name, its makers and its cover; one no longer shared has no page; the playlists have one between them', () => {
    expect(made.map((p) => p.path)).toEqual(['songs', 'song-come-home']);
    const html = pageHtml(made[1]);
    expect(meta(html, 'og:title')).toBe('Come &quot;Home&quot;');
    expect(meta(html, 'og:description')).toBe('Songs of the Letters · Eliana, Sky');
    expect(meta(html, 'og:image')).toBe('https://votreader.github.io/songs/thumbs/512/bbbbbbbbbbb1.webp');
    expect(meta(html, 'og:image:width')).toBe('512');
    expect(sent(html, 'song-come-home?songs=col:one&song=aaaaaaaaaaa1')).toBe(PUBLIC_APP_URL + '?songs=col:one&song=aaaaaaaaaaa1');
    expect(sent(html, 'song-come-home')).toBe(PUBLIC_APP_URL + '?songs=col:one&song=bbbbbbbbbbb1');
    expect(sent(pageHtml(made[0]), 'songs?songs=maker:Sky')).toBe(PUBLIC_APP_URL + '?songs=maker:Sky');
  });
});

describe('the Garden and the reading plans', () => {
  const made = placePages(), of = (p) => made.find((x) => x.path === p);
  it('each picture says its page and the letter its words are from; each plan what it reads', () => {
    expect(made.filter((p) => p.path.startsWith('garden-'))).toHaveLength(209);
    expect(of('garden-9')).toMatchObject({ title: 'A Return to The Garden', text: 'Page 9 · God Eternal · Volume One', image: 'garden-cover.jpg' });
    expect(of('garden-1').text).toBe('Page 1');
    expect(of('plan-psalms')).toMatchObject({ title: 'Psalms', text: 'Reading plan · 150 psalms' });
    expect(sent(pageHtml(of('garden-9')), 'garden-9?garden=9')).toBe(PUBLIC_APP_URL + '?garden=9');
    expect(sent(pageHtml(of('plan-psalms')), 'plan-psalms?plan=psalms:60')).toBe(PUBLIC_APP_URL + '?plan=psalms:60');
    const all = [...pages, ...made].map((p) => p.path);
    expect(new Set(all).size, 'no two by one name').toBe(all.length);
  });
  it('shows the picture itself where the deploy has cut it out', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'garden-cards-'));
    fs.writeFileSync(path.join(dir, 'garden-9.jpg'), '');
    const [cut, not] = placePages(dir).slice(8, 10);
    expect(meta(pageHtml(cut), 'og:image')).toBe(PUBLIC_APP_URL + 'garden-9.jpg');
    expect(meta(pageHtml(cut), 'og:image:width')).toBe('300');
    expect(not.image).toBe('garden-cover.jpg');
    fs.unlinkSync(path.join(dir, 'garden-9.jpg')); fs.rmdirSync(dir);
  });
});

describe('404.html', () => {
  const html = notFoundHtml();
  it('takes a link with no file here to the app all the same, and says so for any other address', () => {
    expect(sent(html, 'a-letter-of-tomorrow?p=letter:a-letter-of-tomorrow:7&fbclid=x')).toBe(PUBLIC_APP_URL + '?p=letter:a-letter-of-tomorrow:7&fbclid=x');
    for (const a of ['build-sha.txt', 'letter/a/b?p=', 'fonts/none.woff2', '']) expect(sent(html, a), a).toBeNull();
  });
  it('a page’s name with no file here goes to the app, which knows it or says so', () => {
    expect(sent(html, 'a-letter-of-tomorrow#7')).toBe(PUBLIC_APP_URL + '?page=a-letter-of-tomorrow#7');
    expect(sent(html, 'The_Wide_Path/?x=1')).toBe(PUBLIC_APP_URL + '?page=The_Wide_Path');
    expect(sent(html, 'Do_This_in_Remembrance,_of_Me')).toBe(PUBLIC_APP_URL + '?page=Do_This_in_Remembrance,_of_Me');
    expect(html).toContain('<a href="/app/">Open VOTReader</a>');
  });

  it('none of these files is the worker’s to fetch ahead or to vouch for: they are made at the deploy', () => {
    const sw = fs.readFileSync(path.join(ASSETS, 'service-worker.js'), 'utf8');
    const lists = new Set(sw.match(/['"][\w./-]+\.html['"]/g).map((x) => x.replace(/^['"]\.?\/?|\.html['"]$/g, '')));
    expect(pages.filter((p) => lists.has(p.path)).map((p) => p.path)).toEqual([]);
    expect(lists.has('404')).toBe(false);
    expect(html).toContain(String(sw.match(/const LINK_ASK = (.*);/)[1]));   // one list of asks: the worker's and the files'
  });
});
