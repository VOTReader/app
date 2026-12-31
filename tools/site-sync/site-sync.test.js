// @ts-nocheck
/* site-sync, piece by piece, on small pages typed the way the website types them. The whole corpus against the live
   pages is the sync's own proof (sync.mjs prove), not a unit test: it needs the site. */
import { describe, it, expect } from 'vitest';
import { contentsLinksOf, entryOf, mediaOf, segmentsOf } from './letter.mjs';
import { carry } from './carry.mjs';
import { putWords, wordEdits } from './words.mjs';
import { tokenizer } from './tokens.mjs';
import { proveLetter, proveCompilationEntry } from './proof.mjs';
import { sectionsOf } from './bring.mjs';
import { parse, findVar, valueOf, patchValue, applyEdits } from './patch.mjs';
import { carryRows } from './audio-offsets.mjs';

const wrap = (body, rest = '') => `<br />__TOC__<br />

==A Letter==
<p style="text-align:justify"><span style="color:#f2f2f2"><em>11/13/26 <strong>From YahuShua HaMashiach, Our Lord and Savior</strong></em><br />
<em>The Word of The Lord Spoken to Timothy</em><br />
<em>For The Lord&rsquo;s Little Flock, and For All Those Who Have Ears to Hear</em></span></p>

${body}
<font size="1"><references/></font>

==Audio==
*[https://thevolumesoftruth.bandcamp.com/track/a-letter Audio Recording]

==Videos==
* Coming Soon
*[https://www.youtube.com/user/trumpetcallofgod Official YouTube Channel]
${rest}`;
const P1 = (words) => `<p style="text-align:justify"><br />
<span style="color:#f2f2f2">${words}</span></p>
`;
const link = (url) => (/Devotion/.test(url) ? { collection: 'Letters to The Lord\'s Little Flock', letterTitle: 'Devotion' } : null);
const OLD = wrap(P1('This is who I am - <em>the Trumpet Call.</em> Keep watch.<ref><font size="1"><em>See: [https://www.thevolumesoftruth.com/Devotion "Devotion"]</em></font></ref> Amen.')
  + '<p style="text-align:center"><em>Come,</em><br />\n<em>All of you.</em></p>');

describe('a page becomes an entry', () => {
  const e = entryOf('A Letter', OLD, { link });
  it('its header is fields, its paragraphs blocks, its notes numbered', () => {
    expect(e).toMatchObject({ id: 'a-letter', date: '11/13/26', from: 'From YahuShua HaMashiach, Our Lord and Savior',
      forLine: 'For The Lord’s Little Flock, and For All Those Who Have Ears to Hear', audioUrl: 'https://thevolumesoftruth.bandcamp.com/track/a-letter' });
    expect(e.videoMusicUrl).toBeUndefined();                    // the channel is no film of the letter
    expect(e.blocks.map((b) => b.type)).toEqual(['para', 'poetry']);
    expect(e.blocks[0].segments.map((s) => s.t)).toEqual(['text', 'italic', 'text', 'fn', 'text']);
    expect(e.footnotes['1']).toEqual({ type: 'note', text: 'See: "Devotion"', url: 'https://www.thevolumesoftruth.com/Devotion', link: link('Devotion') });
  });
  it('a line under the header that says who the letter is for is the header\'s; a first line of the letter is not', () => {
    const under = (line) => entryOf('A Letter', OLD.replace('Ears to Hear</em></span></p>', 'Ears to Hear</em><br />\n<br />\n<em>' + line + '</em></span></p>'), { link });
    expect(under('For a sister in Messiah.')).toMatchObject({ noteLine: 'For a sister in Messiah.', blocks: e.blocks });
    expect(under('Thus says The Lord:').noteLine).toBeUndefined();
    expect(under('Thus says The Lord:').blocks[0].segments).toEqual([{ t: 'italic', v: 'Thus says The Lord:' }]);
  });
  it('a tag it does not know stops it', () => {
    expect(() => entryOf('A Letter', wrap(P1('<table>x</table>')), { link })).toThrow(/a tag this tool does not know/);
    expect(() => entryOf('A Letter', wrap(P1('Words.'), '\n==Something New==\nwords'), { link })).toThrow(/a section this tool does not know/);
  });
});

/* letters-2-13: the row for the author's channel stands under the letters whose page links it. */
describe('the channel on a letter\'s page', () => {
  const CH = '*[https://www.youtube.com/user/trumpetcallofgod Official YouTube Channel]', FILM = '*[https://www.youtube.com/watch?v=x Video (set to music)]';
  it('is said only where it is not as the films make one think', () => {
    expect(mediaOf({ Videos: FILM + '\n' + CH })).toEqual({ videoMusicUrl: 'https://www.youtube.com/watch?v=x' });
    expect(mediaOf({ Videos: '* Coming Soon' })).toEqual({});
    // "A Psalm of David": a number stuck to its word stands apart
    expect(mediaOf({ Videos: '* [https://www.youtube.com/watch?v=y Music Video1 (with lyrics)]\n' + CH }).videos).toEqual([{ label: 'Music Video 1 (with lyrics)', url: 'https://www.youtube.com/watch?v=y' }]);
    expect(mediaOf({ Videos: CH })).toEqual({ channel: true });
    expect(mediaOf({ Videos: FILM })).toEqual({ videoMusicUrl: 'https://www.youtube.com/watch?v=x', channel: false });
  });
  it('is carried both ways, and taken off when the page is as every other again', () => {
    const at = (videos) => entryOf('A Letter', OLD.replace(/\* Coming Soon\n\*\[.*\]/, videos), { link }), plain = at(FILM + '\n' + CH), without = at(FILM), only = at(CH);
    expect([plain.channel, without.channel, only.channel]).toEqual([undefined, false, true]);
    expect(carry(plain, without, {}).entry.channel).toBe(false);
    expect(carry(without, plain, {}).entry).not.toHaveProperty('channel');
    expect(carry(without, only, {}).entry.channel).toBe(true);
    expect(carry(without, without, {}).changes).toEqual([]);
  });
});

/* words-10 = letters-4-13: what stands under the contents of a collection. */
describe('a contents page\'s recordings, films, topics and studies', () => {
  const page = (audio, rest = '') => '==Table of Contents==\n# [[Page 1]]\n\n==Audio Recordings==\n' + audio + '\n\n==Videos==\n*[https://www.youtube.com/playlist?list=PL4 Videos for Volume Four]\n' + rest;
  const VOL4 = '*[https://soundcloud.com/the-volumes-of-truth/sets/volume-four Audio for Volume Three]\n*[https://thevolumesoftruth.bandcamp.com/album/volume-4 Audio for Volume Three]';
  it('are named by where they are, not by the page\'s words for them', () => {
    expect(contentsLinksOf('Volume Four', page(VOL4), { link })).toEqual({ videos: [{ label: 'Videos on YouTube', url: 'https://www.youtube.com/playlist?list=PL4' }], channel: false,
      recordings: [{ label: 'Audio on SoundCloud', url: 'https://soundcloud.com/the-volumes-of-truth/sets/volume-four' }, { label: 'Audio on Bandcamp', url: 'https://thevolumesoftruth.bandcamp.com/album/volume-4' }] });
  });
  it('topics and studies come with them', () => {
    const of = contentsLinksOf('Regarding The Holy Days', page(VOL4, '\n==Related Topics==\n* [https://answersonlygodcangive.com/The_Messiah The Messiah]\n\n==Bible Studies==\n* [https://www.thevolumesoftruth.com/Devotion Devotion]\n'), { link });
    expect([of.relatedTopics, of.bibleStudies]).toEqual([[{ label: 'The Messiah', url: 'https://answersonlygodcangive.com/The_Messiah' }], [{ label: 'Devotion', url: 'https://www.thevolumesoftruth.com/Devotion', link: link('Devotion') }]]);
  });
  it('a site nobody has seen there, or a second list on one site, stops it', () => {
    expect(() => contentsLinksOf('Volume Four', page('*[https://example.test/album A record]'), { link })).toThrow(/a recording under the contents of Volume Four/);
    expect(() => contentsLinksOf('Volume Four', page(VOL4 + '\n*[https://soundcloud.com/the-volumes-of-truth/sets/more More]'), { link })).toThrow(/a recording under the contents of Volume Four/);
  });
});

// Until 2026-12-25 a <br /> in a paragraph was taken for a space: 1,076 lines ran on in the one before.
describe('a line break in a paragraph', () => {
  const LINES = P1('I am The I AM.<br />\nI am <em>The Lord<br />\nYour God.</em><ref>Luke 12:48</ref><br />\nI am Immanu El.');
  const html = (body) => '<h2><span class="mw-headline" id="A_Letter">A Letter</span></h2><p><em>11/13/26 <strong>From YahuShua HaMashiach, Our Lord and Savior</strong></em><br /><em>The Word of The Lord Spoken to Timothy</em><br /><em>For The Lord’s Little Flock, and For All Those Who Have Ears to Hear</em></p><p><br /><span>' + body + '</span></p>'
    + '<ol class="references"><li id="cite_note-1"><span class="mw-cite-backlink"><a href="#cite_ref-1">↑</a></span> <span class="reference-text">Luke 12:48</span></li></ol>';
  const MARK = '<sup id="cite_ref-1" class="reference"><a href="#cite_note-1">&#91;1&#93;</a></sup>';
  const e = entryOf('A Letter', wrap(LINES), { link });
  it('is one line break in its text, in front of the words that begin the line', () => {
    expect(e.blocks).toEqual([{ type: 'para', segments: [{ t: 'text', v: 'I am The I AM.\nI am' }, { t: 'italic', v: 'The Lord\nYour God.' }, { t: 'fn', v: '1' }, { t: 'text', v: '\nI am Immanu El.' }] }]);
    expect(segmentsOf([[{ text: 'Go to ' }], [{ text: 'Devotion', href: 'x/Devotion' }]], link)[0]).toEqual({ t: 'text', v: 'Go to\n' });
  });
  it('the proof names one that is missing, and one that is too many', () => {
    const page = html('I am The I AM.<br />I am <em>The Lord<br />Your God.</em>' + MARK + '<br />I am Immanu El.');
    expect(proveLetter(e, page)).toEqual([]);
    const ran = JSON.parse(JSON.stringify(e).replace('AM.\\nI', 'AM. I'));
    expect(proveLetter(ran, page).map((d) => [d.kind, d.app, d.site])).toEqual([['break', 'no break before: I am The Lord / Your', 'line before: I am The Lord / Your']]);
    expect(proveLetter(e, page.replace('AM.<br />', 'AM. ')).map((d) => d.kind)).toEqual(['break']);
  });
  it('stands in the closing line too', () => {
    const page = html('I am The I AM.' + MARK + '</p><p style="text-align:center;"><em>Says The Lord, The One who sees,<br />The One who knows.</em>');
    const c = { ...e, blocks: [{ type: 'para', segments: [{ t: 'text', v: 'I am The I AM.' }, { t: 'fn', v: '1' }] }, { type: 'closing', text: 'Says The Lord, The One who sees,\nThe One who knows.' }] };
    expect(proveLetter(c, page)).toEqual([]);
    expect(proveLetter(JSON.parse(JSON.stringify(c).replace('sees,\\nThe', 'sees, The')), page).map((d) => d.kind)).toEqual(['break']);
  });
  it('is carried when the site puts one in, and stays under an edit of its words', () => {
    const before = entryOf('A Letter', wrap(LINES.replace('AM.<br />\n', 'AM. ')), { link });
    before.blocks[0].bid = 4;
    expect(before.blocks[0].segments[0].v).toBe('I am The I AM. I am');
    expect(carry(before, e, {}).entry.blocks).toEqual([{ bid: 4, ...e.blocks[0] }]);
    const edited = entryOf('A Letter', wrap(LINES.replace('Your God.', 'thy God.').replace('I am Immanu', 'I, even I, am Immanu')), { link });
    expect(carry(e, edited, {}).entry.blocks).toEqual(edited.blocks);
  });
});

describe('an edit is carried, and nothing else changes', () => {
  const was = { ...entryOf('A Letter', OLD, { link }), num: 7 };
  was.blocks[1].bid = 9;
  it('a tight dash and a new note', () => {
    const page = entryOf('A Letter', OLD.replace('I am - <em>', 'I am—<em>').replace('Amen.', 'Amen.<ref>Luke 12:48</ref>'), { link });
    const { entry, changes } = carry(was, page, { textOf: (r) => 'text of ' + r });
    expect(entry.blocks[0].segments[0].v).toBe('This is who I am—');
    expect(entry.footnotes['2']).toEqual({ type: 'scripture', ref: 'Luke 12:48' });
    expect(entry.nkjv).toEqual({ 'Luke 12:48': 'text of Luke 12:48' });
    expect(entry.blocks[1]).toEqual(was.blocks[1]);             // untouched, its id kept
    expect(entry.num).toBe(7);
    expect(changes.length).toBeGreaterThan(0);
    expect(carry(entry, page, {}).changes).toEqual([]);         // carried twice, nothing is left
  });
  it('words put into a run, and words taken out of one', () => {
    const read = (from, to) => carry(was, entryOf('A Letter', OLD.replace(from, to), { link }), {}).entry.blocks;
    expect(read('This is who', 'This indeed is who')[0].segments[0].v).toBe('This indeed is who I am -');
    expect(read('the Trumpet Call', 'the Call')[0].segments[1].v).toBe('the Call.');
    expect(read('All of you', 'All of you, My own')[1]).toEqual({ ...was.blocks[1], lines: [was.blocks[1].lines[0], [{ t: 'italic', v: 'All of you, My own.' }]] });
  });
  it('a recording the page names at the address that is gone has the one that stands', () => {
    const page = entryOf('A Letter', OLD.replace('//thevolumesoftruth.bandcamp.com', '//trumpetcallofgodonline.bandcamp.com'), { link });
    expect(page.audioUrl).toBe('https://thevolumesoftruth.bandcamp.com/track/a-letter');
    expect(carry(was, page, {}).changes).toEqual([]);
  });
  it('a note that opens a collection\'s list keeps that link: the page names no letter for it', () => {
    const list = OLD.replace('truth.com/Devotion "Devotion"', 'truth.com/Regarding_The_Holy_Days "Regarding The Holy Days"'), page = () => entryOf('A Letter', list, { link });
    expect(page().footnotes['1'].link).toBeUndefined();
    const mine = page();
    mine.footnotes['1'].link = { collection: 'Regarding The Holy Days' };
    expect(carry(mine, page(), {}).changes).toEqual([]);
    const { entry } = carry(mine, entryOf('A Letter', list.replace('<em>See: [', '<em>See also: ['), { link }), {});
    expect(entry.footnotes['1']).toMatchObject({ text: 'See also: "Regarding The Holy Days"', link: { collection: 'Regarding The Holy Days' } });
  });
  it('a house choice stays', () => {
    const page = entryOf('A Letter', OLD.replace('Amen.', 'Amen!'), { link });
    const { changes: [d] } = carry(was, page, {});
    expect(carry(was, page, { accepted: [d] }).entry).toEqual(was);
  });
});

describe('dots that became a dash, and a line that is centred now', () => {
  const blocks = (/** @type {any[]} */ b) => ({ title: 'L', blocks: b, footnotes: {} });
  it('a dash that ends the italics keeps the space behind it', () => {
    const was = blocks([{ type: 'para', segments: [{ t: 'italic', v: 'Remembered no more!...' }, { t: 'text', v: 'BEHOLD, I come.' }] }]);
    const page = blocks([{ type: 'para', segments: [{ t: 'italic', v: 'Remembered no more!— ' }, { t: 'text', v: 'BEHOLD, I come.' }] }]);
    const { entry, changes } = carry(was, page, {});
    expect(changes.length).toBe(1);
    expect(carry(entry, page, {}).changes).toEqual([]);
  });
  it('a paragraph set full is centred, under its own id', () => {
    const was = blocks([{ bid: 7, type: 'para', segments: [{ t: 'text', v: 'THE LION!' }] }]);
    const page = blocks([{ type: 'poetry', upright: true, lines: [[{ t: 'text', v: 'THE LION!' }]] }]);
    const named = { kind: 'set', app: 'justify: THE LION!', site: 'center: THE LION!' };
    expect(carry(was, page, {})).toMatchObject({ changes: [named], entry: { blocks: [{ bid: 7, ...page.blocks[0] }] } });
    expect(carry(was, page, { accepted: [named] })).toMatchObject({ changes: [], kept: [named], entry: { blocks: was.blocks } });
  });
  it('in Words To Live By, the dash stands before the sign that opens the italics', () => {
    const cell = { v: 'They are true, even as I am true... _Let none bring it._ Amen.' };
    const words = (/** @type {string} */ text) => { const t = tokenizer(); [...text.matchAll(/_|[^_]+/g)].reduce((st, m) => { if (m[0] === '_') return st === 'i' ? 't' : 'i'; t.text(m[0], st, (k) => ({ c: 0, k: m.index + k })); return st; }, 't'); return t.out; };
    putWords(words(cell.v), [{ get: () => cell.v, set: (v) => { cell.v = v; } }], wordEdits(words(cell.v), words('They are true, even as I am true—_Let none bring it._ Amen.')));
    expect(cell.v).toBe('They are true, even as I am true—_Let none bring it._ Amen.');
  });
});

describe('the proof reads the page the site renders', () => {
  const html = '<h2><span class="mw-headline" id="A_Letter">A Letter</span></h2><p><em>11/13/26 <strong>From YahuShua HaMashiach, Our Lord and Savior</strong></em><br /><em>The Word of The Lord Spoken to Timothy</em><br /><em>For The Lord’s Little Flock, and For All Those Who Have Ears to Hear</em></p>'
    + '<p><br /><span>This is who I am - <em>the Trumpet Call.</em> Keep watch.<sup id="cite_ref-1" class="reference"><a href="#cite_note-1">&#91;1&#93;</a></sup> Amen.</span></p><p><em>Come,</em><br /><em>All of you.</em></p>'
    + '<ol class="references"><li id="cite_note-1"><span class="mw-cite-backlink"><a href="#cite_ref-1">↑</a></span> <span class="reference-text"><em>See: <a href="https://www.thevolumesoftruth.com/Devotion">"Devotion"</a></em></span></li></ol>';
  const e = entryOf('A Letter', OLD, { link });
  it('a paragraph of the app that is only a line on the page is `tight`, and one that is none on the page is not', () => {
    const page = html.replace(' Keep watch.', '<br />Keep watch.'), [first, ...rest] = e.blocks, at = first.segments.findIndex((s) => s.v.includes('Keep watch.'));
    const cut = (more) => ({ ...e, blocks: [{ ...first, segments: first.segments.slice(0, at) }, { ...first, ...more, segments: first.segments.slice(at).map((s, i) => (i ? s : { ...s, v: s.v.trimStart() })) }, ...rest] });
    expect(proveLetter(cut({ tight: true }), page)).toEqual([]);
    expect(proveLetter(cut({}), page).map((d) => [d.kind, d.app, d.site])).toEqual([['break', 'paragraph before: Keep watch.⟦⟧ Amen. ¶ Come,', 'line before: Keep watch.⟦⟧ Amen. ¶ Come,']]);
    expect(proveLetter(cut({ tight: true }), html).map((d) => d.kind)).toEqual(['break']);
    const caps = cut({ tight: true });
    caps.blocks[1].segments[0].t = 'caps';
    expect(proveLetter(caps, page).map((d) => d.kind)).toEqual(['style']);
  });
  it('finds nothing where nothing differs, and one character where one does', () => {
    expect(proveLetter(e, html)).toEqual([]);
    expect(proveLetter(e, html.replace('Amen.', 'Amen')).map((d) => d.kind)).toEqual(['words']);
    expect(proveLetter(e, html.replace('/Devotion"', '/Discord"')).map((d) => d.kind)).toEqual(['note']);
  });
});

/** A page typed as the website types one, and as it draws it. @param {string} head the header's lines @param {string} body @param {{ heading?: string, after?: string, notes?: string[] }} [o] */
const both = (head, body, { heading = 'A Letter', after = '', notes = [] } = {}) => {
  let n = 0;
  const drawn = (s) => s.replace(/<ref>.*?<\/ref>/g, () => { n++; return '<sup id="cite_ref-' + n + '" class="reference"><a href="#cite_note-' + n + '">&#91;' + n + '&#93;</a></sup>'; })
    .replace(/\[(https?:\S+)\](?!\()/g, '<a rel="nofollow" class="external autonumber" href="$1">[1]</a>').replace(/^==(.*)==$/gm, '<h2><span class="mw-headline">$1</span></h2>');
  const html = drawn('==' + heading + '==\n<p>' + head + '</p>\n' + body + '\n' + after)
    + '<ol class="references">' + notes.map((t, i) => '<li id="cite_note-' + (i + 1) + '"><span class="mw-cite-backlink"><a href="#cite_ref-' + (i + 1) + '">↑</a></span> <span class="reference-text">' + t + '</span></li>').join('') + '</ol>';
  return { text: '==' + heading + '==\n<p>' + head + '</p>\n' + body + '\n' + after, html };
};
const HEAD = '<em>11/13/26 <strong>From The Lord</strong></em><br />\n<em>For All Those Who Have Ears to Hear</em>';
const P = (words) => '<p style="text-align:justify"><br />\n' + words + '</p>\n', C = (words) => '<p style="text-align:center"><br />\n' + words + '</p>\n';
const same = (v) => JSON.parse(JSON.stringify(v));

// Until 2026-12-25 these were house rules or went unseen: the proof held none of them against the page.
describe('what the page shows, the entry has, and the proof tells when it is gone', () => {
  const read = (p) => { const e = entryOf('A Letter', p.text, { link }); expect(proveLetter(e, p.html)).toEqual([]); return e; };
  const kinds = (e, p, fn) => { const m = same(e); fn(m); return proveLetter(m, p.html).map((d) => d.kind); };

  it('a heading with a mark the page\'s name cannot hold', () => {
    const p = both(HEAD, P('Words.'), { heading: 'A Letter?!' }), e = read(p);
    expect(e).toMatchObject({ id: 'a-letter', title: 'A Letter', heading: 'A Letter?!' });
    expect(entryOf('A Letter', both(HEAD, P('Words.')).text, { link })).not.toHaveProperty('heading');
    expect(kinds(e, p, (m) => { delete m.heading; })).toEqual(['heading']);
  });
  it('a header line that goes on in the next', () => {
    const p = both('<em>11/13/26 From The Lord</em><br />\n<em>For Someone Who Asked</em><br />\n<em>And For All Those Who Have Ears to Hear</em><br />\n<em>(Regarding those who say one thing</em><br />\n<em>And do another)</em>', P('Words.')), e = read(p);
    expect(e).toMatchObject({ forLine: 'For Someone Who Asked\nAnd For All Those Who Have Ears to Hear', noteLine: '(Regarding those who say one thing\nAnd do another)' });
    expect(kinds(e, p, (m) => { m.forLine = 'For Someone Who Asked, and For All Those Who Have Ears to Hear'; })).toEqual(['header']);
  });
  it('a note in the header, and what it opens', () => {
    const p = both('<em>11/13/26 From The Lord</em><br />\n<em>For All</em><br />\n<em>(Regarding Judas[https://answersonlygodcangive.com/Judas] as proof)</em>', P('Words.')), e = read(p);
    expect(e.noteLine).toEqual([{ t: 'text', v: '(Regarding Judas' }, { t: 'fn', v: '1' }, { t: 'text', v: ' as proof)' }]);
    expect(kinds(e, p, (m) => { m.noteLine = '(Regarding Judas as proof)'; })).toEqual(['header']);
    expect(kinds(e, p, (m) => { m.footnotes[1].url = 'https://answersonlygodcangive.com/Peter'; })).toEqual(['note']);
  });
  it('an addendum under its heading, and its recording by the site\'s own name', () => {
    const audio = '==Audio==\n*[http://a.bandcamp.com/track/one Audio Recording]\n*[https://a.bandcamp.com/track/two Audio Recording (Addendum to "A Letter")]\n';
    const p = both(HEAD, P('Words.'), { after: '==Addendum==\n' + P('1/2/27 More words.') + audio }), e = entryOf('A Letter', p.text, { link });
    expect(e.blocks.slice(1)).toEqual([{ type: 'heading', text: 'Addendum' }, { type: 'para', segments: [{ t: 'text', v: '1/2/27 More words.' }] }]);
    expect(e).toMatchObject({ audioUrl: 'https://a.bandcamp.com/track/one', recordings: [{ url: 'https://a.bandcamp.com/track/two', label: 'Audio Recording (Addendum to "A Letter")' }] });
    expect(proveLetter(e, p.html)).toEqual([]);
    expect(kinds(e, p, (m) => { m.blocks.splice(1, 1); })).toEqual(['words']);
  });
  it('words underlined, smaller and larger', () => {
    const p = both(HEAD, P('Pure <u>as</u> virgins, <span style="font-size:xx-small">a still small voice</span>, <span style="font-size:16px">I AM</span>, <span style="font-size:small">Love</span>.')), e = read(p);
    expect(e.blocks[0].segments).toEqual([{ t: 'text', v: 'Pure' }, { t: 'text', v: 'as', u: true }, { t: 'text', v: 'virgins,' }, { t: 'text', v: 'a still small voice', size: 'small' }, { t: 'text', v: ',' }, { t: 'text', v: 'I AM', size: 'large' }, { t: 'text', v: ', Love.' }]);
    expect(kinds(e, p, (m) => { delete m.blocks[0].segments[1].u; })).toEqual(['style']);
    expect(kinds(e, p, (m) => { delete m.blocks[0].segments[3].size; })).toEqual(['style']);
  });
  it('a poem that is not italic stands upright, and its closing line is a line of it', () => {
    const p = both(HEAD, C('Woe to all who sow!<br />\n<em>To all!</em>') + C('Says The Lord.') + C('<em>Says The Lord.</em>')), e = read(p);
    expect(e.blocks.map((b) => [b.type, !!b.upright])).toEqual([['poetry', true], ['poetry', true], ['closing', false]]);
    expect(kinds(e, p, (m) => { delete m.blocks[0].upright; })).toEqual(['style']);
  });
  it('a paragraph centred there and not here', () => {
    const p = both(HEAD, C('<em>Come.</em>')), e = read(p);
    expect(kinds(e, p, (m) => { m.blocks[0] = { type: 'para', segments: m.blocks[0].lines[0] }; })).toEqual(['set']);
  });
  it('no space before a note\'s mark but where the page has one', () => {
    const p = both(HEAD, P('One.<ref>Luke 1:1</ref> Two <ref>Luke 1:2</ref> three.'), { notes: ['Luke 1:1', 'Luke 1:2'] }), e = read(p);
    expect(e.blocks[0].segments.map((s) => s.v)).toEqual(['One.', '1', 'Two ', '2', 'three.']);
    expect(kinds(e, p, (m) => { m.blocks[0].segments[0].v = 'One. '; })).toEqual(['words']);
  });
  it('a letter that opens with a dream has it before its own header', () => {
    const p = both('<em>11/1/26 A Dream of a Storm</em>', P('I saw a storm.<br />\nIt came.') + P('<em>11/13/26 <strong>From The Lord</strong></em><br />\n<em>The Interpretation of the Dream Spoken to Timothy</em><br />\n<em>For All</em>') + P('The Day has come.')), e = read(p);
    expect(e).toMatchObject({ date: '11/13/26', from: 'From The Lord', spoken: 'The Interpretation of the Dream Spoken to Timothy', forLine: 'For All', blocks: [{ type: 'para', segments: [{ t: 'text', v: 'The Day has come.' }] }] });
    expect(e.sectionIntro).toEqual([{ type: 'heading', text: '11/1/26 A Dream of a Storm' }, { type: 'para', segments: [{ t: 'text', v: 'I saw a storm.\nIt came.' }] }]);
    expect(kinds(e, p, (m) => { m.sectionIntro[1].segments[0].v = 'I saw a storm. It came.'; })).toEqual(['break']);
  });
  it('a passage in the author\'s own correcting comes with its words; an edition only the link names is named', () => {
    const own = 'John 16:13-14 NKJV (corrected version): 13 However, when It has come, It will guide you. 14 It will glorify Me.', cjb = 'https://www.biblegateway.com/passage/?search=Luke+1%3A1&version=CJB';
    const p = both(HEAD, P('One.<ref>' + own + '</ref> Two.<ref>[' + cjb + ' Luke 1:1]</ref>'), { notes: [own, '<a href="' + cjb.replace('&', '&amp;') + '">Luke 1:1</a>'] }), e = entryOf('A Letter', p.text, { link });
    const { entry } = carry({ ...same(e), footnotes: {}, blocks: [] }, e, { textOf: (r) => 'text of ' + r });
    expect(entry.footnotes).toEqual({ 1: { type: 'scripture', ref: 'John 16:13-14 (corrected version)' }, 2: { type: 'scripture', ref: 'Luke 1:1 (CJB)' } });
    expect(entry.nkjv).toEqual({ 'John 16:13-14 (corrected version)': '13. However, when It has come, It will guide you. 14. It will glorify Me.', 'Luke 1:1 (CJB)': 'text of Luke 1:1 (CJB)' });
    expect(proveLetter(entry, p.html)).toEqual([]);
    expect(kinds(entry, p, (m) => { m.nkjv['John 16:13-14 (corrected version)'] = '13. However, when He has come, He will guide you.'; })).toEqual(['note']);
    expect(kinds(entry, p, (m) => { m.footnotes[2].ref = 'Luke 1:1'; })).toEqual(['note']);
  });
  it('a note\'s own quote marks may be printed ones; http stays where the other site has only that', () => {
    const to = 'http://trumpetcallofgodonline.com/index.php5?title=Darkness_of_Faces', p = both(HEAD, P('One.<ref>See: [' + to + ' "Darkness of Faces"]</ref>'), { notes: ['See: <a href="' + to + '">"Darkness of Faces"</a>'] }), e = read(p);
    expect(kinds(e, p, (m) => { m.footnotes[1].text = 'See: “Darkness of Faces”'; })).toEqual([]);
    expect(kinds(e, p, (m) => { m.footnotes[1].text = 'See: “Darkness of Face”'; })).toEqual(['note']);
    expect(kinds(e, p, (m) => { m.footnotes[1].url = to.replace('http:', 'https:'); })).toEqual(['note']);
  });
});

describe('an edit beside one of these leaves it as it is', () => {
  const BODY = P('One line of it.<br />\nTwo lines of it.<br />\nThree <u>lines</u> of it.') + C('Woe to all who sow,<br />\nTo all who reap!') + P('Last <span style="font-size:x-small">small</span> words.');
  const page = (from = '', to = '') => entryOf('A Letter', both(HEAD.replace('For All', 'For One<br />\nAnd For All'), BODY.replace(from, to), { heading: 'A Letter!' }).text, { link });
  /** The app's: the page's first paragraph is three there, and readers' marks count by them. */
  const app = () => {
    const e = same(page()), [p, ...rest] = e.blocks;
    return { ...e, blocks: [{ bid: 0, type: 'para', segments: [{ t: 'text', v: 'One line of it.' }] }, { bid: 1, type: 'para', tight: true, segments: [{ t: 'text', v: 'Two lines of it.' }] },
      { bid: 2, type: 'para', tight: true, segments: [{ t: 'text', v: 'Three' }, ...p.segments.slice(1)] }, ...rest.map((b, i) => ({ bid: 3 + i, ...b }))] };
  };
  it('the page as it is changes nothing', () => {
    expect(carry(app(), page())).toEqual({ entry: app(), changes: [], kept: [] });
  });
  it.each([['One line', 'One long line', 0], ['Two lines', 'Many lines', 1], ['Three <u>', 'Four <u>', 2], ['<u>lines', '<u>rows', 2], ['who sow', 'who sowed', 3], ['words.', 'words of it.', 4]])('%s > %s', (from, to, at) => {
    const was = app(), { entry, changes } = carry(was, page(from, to));
    expect(changes).toHaveLength(1);
    expect(entry.blocks.map((b) => [b.bid, b.tight, b.upright])).toEqual(was.blocks.map((b) => [b.bid, b.tight, b.upright]));
    expect(entry.blocks.flatMap((b, i) => (JSON.stringify(b) === JSON.stringify(was.blocks[i]) ? [] : [i]))).toEqual([at]);
    expect({ ...entry, blocks: 0 }).toEqual({ ...was, blocks: 0 });
    expect(carry(entry, page(from, to)).changes).toEqual([]);
  });
  it('an underline taken away takes that paragraph from the page, and leaves the ones beside it', () => {
    const { entry } = carry(app(), page('<u>lines</u>', 'lines'));
    expect(entry.blocks[2]).toEqual({ bid: 2, type: 'para', segments: [{ t: 'text', v: 'Three lines of it.' }], tight: true });
    expect(entry.blocks.filter((_b, i) => i !== 2)).toEqual(app().blocks.filter((_b, i) => i !== 2));
  });
  it('a line the site made a paragraph is `tight` no more', () => {
    const { entry } = carry(app(), page('it.<br />\nTwo', 'it.<br />\n<br />\nTwo'));
    expect(entry.blocks.map((b) => [b.bid, !!b.tight])).toEqual([[0, false], [1, false], [2, true], [3, false], [4, false]]);
  });
  it('two paragraphs of the page that are one here stay one, whatever word of them is edited', () => {
    const two = (words) => entryOf('A Letter', both(HEAD, P('One of them.<br />\n<br />\n' + words)).text, { link });
    const was = { ...same(two('Two of them.')), blocks: [{ bid: 0, type: 'para', segments: [{ t: 'text', v: 'One of them.' }, { t: 'stanza-break' }, { t: 'text', v: 'Two of them.' }] }] };
    expect(carry(was, two('Two of them.')).changes).toEqual([]);
    for (const w of ['Both of them.', 'Two of those.']) expect(carry(was, two(w)).entry.blocks).toEqual([{ ...was.blocks[0], segments: [...was.blocks[0].segments.slice(0, 2), { t: 'text', v: w }] }]);
  });
  it('a header line that is one line here is parted as on the page; a heading and a recording are taken', () => {
    const was = { ...app(), forLine: 'For One, and For All Those Who Have Ears to Hear' };
    delete was.heading;
    const now = { ...page(), recordings: [{ url: 'https://a.bandcamp.com/track/two', label: 'Another' }] }, { entry, changes } = carry(was, now);
    expect(changes.map((d) => d.kind)).toEqual(['heading', 'header', 'field']);
    expect(entry).toEqual({ ...app(), recordings: now.recordings });
    expect(carry(was, now, { accepted: [changes[0]] }).entry).not.toHaveProperty('heading');
  });
  it('a paragraph that holds a house choice is not taken whole from the page', () => {
    const was = app(), { changes } = carry(was, page('One line', 'One row'));
    expect(() => carry(was, page('One line of it.', 'One row <u>of</u> it.'), { accepted: changes })).toThrow(/holds a house choice/);
  });
  it('a note in the header follows its number', () => {
    const at = (body) => entryOf('A Letter', both('<em>11/13/26 From The Lord</em><br />\n<em>For All</em><br />\n<em>(Regarding Judas[https://answersonlygodcangive.com/Judas])</em>', body).text, { link });
    const was = at(P('One.<ref>See: One</ref>')), { entry } = carry(was, at(P('Zero.<ref>See: Zero</ref> One.<ref>See: One</ref>')));
    expect(entry.noteLine).toEqual(was.noteLine);
    expect(Object.values(entry.footnotes).map((f) => f.text)).toEqual(['See: "Judas"', 'See: Zero', 'See: One']);
  });
});

describe('an entry of Words To Live By against its section', () => {
  const bg = (ref, v = 'NKJV') => '<a rel="nofollow" class="external autonumber" href="https://www.biblegateway.com/passage/?search=' + encodeURIComponent(ref) + '&amp;version=' + v + '">[1]</a>';
  const kinds = (text, page, more = {}) => proveCompilationEntry({ paragraphs: [{ align: 'center', text }], ...more }, '<p style="text-align:center">' + page + '</p>').map((d) => d.kind);
  it('a cite stands a space after its word, and opens the edition the page opens', () => {
    expect(kinds('He is the goal {{ref:Romans 10:4}}...', 'He is the goal' + bg('Romans 10:4', 'CJB') + '...', { versions: { 'Romans 10:4': 'CJB' } })).toEqual([]);
    expect(kinds('He is the goal {{ref:Romans 10:4}}...', 'He is the goal' + bg('Romans 10:4', 'CJB') + '...')).toEqual(['note']);
    expect(kinds('He is the goal {{ref:Romans 10:4}}...', 'He is the goal' + bg('Romans 10:4') + '...', { versions: { 'Romans 10:4': 'CJB' } })).toEqual(['note']);
    expect(kinds('He is the goal{{ref:Romans 10:4}}...', 'He is the goal' + bg('Romans 10:4') + '...')).toEqual(['words']);
    expect(kinds('He is the goal {{ref:Romans 10:4}} ...', 'He is the goal' + bg('Romans 10:4') + '...')).toEqual(['words']);
  });
  it('one number that opens two passages is two cites, a dot between them', () => {
    const two = { versions: { 'Psalm 40:7-8': 'KJV', 'Hebrews 10:7': 'KJV' } };
    expect(kinds('Of Me {{ref:Psalm 40:7-8}} · {{ref:Hebrews 10:7}}.', 'Of Me' + bg('Psalm 40:7-8; Hebrews 10:7', 'KJV') + '.', two)).toEqual([]);
    expect(kinds('Of Me {{ref:Psalm 40:7-8}}.', 'Of Me' + bg('Psalm 40:7-8; Hebrews 10:7', 'KJV') + '.', two)).toEqual(['note']);
  });
  it('a reference written in words', () => {
    expect(kinds('It is written. {{ref:Matthew 4:4}}', 'It is written. [Matthew 4:4]')).toEqual([]);
    expect(kinds('Regarding {{ref:Luke 15:11-32}}: Lord', 'Regarding <a href="x">Luke 15:11-32:</a> Lord')).toEqual([]);
    expect(kinds('It is written. {{ref:Matthew 4:5}}', 'It is written. [Matthew 4:4]')).not.toEqual([]);
  });
  it('a paragraph set smaller than the rest says so (words-11)', () => {
    const page = '<p style="text-align:center"><span style="font-size:11px">A still small voice.</span></p>', prove = (p) => proveCompilationEntry({ paragraphs: [{ align: 'center', text: 'A still small voice.', ...p }] }, page).map((d) => d.kind);
    expect(prove({ small: true })).toEqual([]);
    expect(prove({})).toEqual(['style']);
  });
  it('its words, its marks, and how it is set', () => {
    expect(kinds('The Letters{{nav:note:*}} are {{ref:Luke 1:1}}', 'The Letters are' + bg('Luke 1:1'), { footnotes: { '*': { type: 'note', text: 'x', url: 'y' } } })).toEqual(['mark']);
    expect(kinds('One, two.', 'One; two.')).toEqual(['words']);
    expect(proveCompilationEntry({ paragraphs: [{ align: 'center', text: 'One.' }] }, '<p style="text-align:justify">One.</p>').map((d) => d.kind)).toEqual(['set']);
  });
  it('an entry whose section is only a link is read on its own page', () => {
    const psalm = { title: 'A Psalm of David', paragraphs: [] }, h = (words) => '<h2><span class="mw-headline">A Psalm of David</span></h2>' + words;
    expect(sectionsOf([psalm], h('<ul><li><a href="/A_Psalm_of_David">A Psalm of David</a></li></ul>'))).toEqual([]);
    expect(sectionsOf([psalm], h('<p>He is my shepherd.</p>'))).toEqual([{ entry: psalm, html: '<p>He is my shepherd.</p>' }]);
  });
});

describe('a numbered link in Words To Live By', () => {
  const page = '<p style="text-align:center"><b>I AM COME!<a rel="nofollow" class="external autonumber" href="https://www.thevolumesoftruth.com/I_AM_COME">[1]</a> THE TIME</b></p>';
  const entry = (text, url) => ({ paragraphs: [{ align: 'center', text }], footnotes: { '*': { type: 'note', text: 'See: "I AM COME"', url } } });
  it('is a star that opens the same page', () => {
    expect(proveCompilationEntry(entry('**I AM COME!{{nav:note:*}} THE TIME**', 'https://www.thevolumesoftruth.com/I_AM_COME'), page)).toEqual([]);
    expect(proveCompilationEntry(entry('**I AM COME!{{nav:note:*}} THE TIME**', 'https://www.thevolumesoftruth.com/Hear_Me'), page).map((d) => d.kind)).toEqual(['note']);
    expect(proveCompilationEntry(entry('**I AM COME! THE TIME**', ''), page)).toHaveLength(1);
  });
});

describe('the lines of Words To Live By stand as on the page', () => {
  const page = '<p style="text-align:center">The kettle sings,<br />\nThe window waits.<br />\n<br />\nMorning comes<br />\n<br />\n<br />\nTo both.</p>';
  const breaks = (text) => proveCompilationEntry({ paragraphs: [{ align: 'center', text }] }, page).map((d) => [d.kind, d.app, d.site]);
  it('one break for a <br>, two for an empty line, three for two empty lines', () => {
    expect(breaks('The kettle sings,\nThe window waits.\n\nMorning comes\n\n\nTo both.')).toEqual([]);
  });
  it('a text with every break doubled is told at every line', () => {
    expect(breaks('The kettle sings,\n\nThe window waits.\n\n\n\nMorning comes\n\n\n\n\n\nTo both.')).toEqual([
      ['break', 'stanza before: The window waits. / Morning comes', 'line before: The window waits. / Morning comes'],
      ['break', '3 empty before: Morning comes / To both.', '1 empty before: Morning comes / To both.'],
      ['break', '5 empty before: To both.', '2 empty before: To both.']]);
  });
  it('a line run on, and a line cut in two', () => {
    expect(breaks('The kettle sings, The window waits.\n\nMorning\ncomes\n\n\nTo both.').map((d) => d[1].split(':')[0])).toEqual(['no break before', 'line before']);
  });
});

describe('a file is changed in its own hand', () => {
  const turn = (src, now) => { const n = findVar(parse(src), 'L'); return applyEdits(src, patchValue(src, n, valueOf(n), now(valueOf(n)))); };
  it('bare keys on one line, quoted keys on many', () => {
    expect(turn('var L = [\n  { id: "a", v: "x" }, // kept\n  { id: "b", v: "y" },\n];', (v) => { v[1].v = 'z "q"'; return v; }))
      .toBe('var L = [\n  { id: "a", v: "x" }, // kept\n  { id: "b", v: "z \\"q\\"" },\n];');
    expect(turn('var L = {\n  "a": 1,\n  "b": 2,\n  "c": 3\n};', (v) => { const { c: _c, b: _b, ...n } = v; return { ...n, d: 4 }; })).toBe('var L = {\n  "a": 1,\n  "d": 4\n};');
  });
});

describe('read-along follows', () => {
  it('a mark put against a row\'s last word is not lit', () => {
    expect(carryRows('[[1, 0, 0, 10, 0], [2, 0, 11, 23, 0]]', { was: ['I AM COME! The time is.'], now: ['I AM COME!{{nav:note:*}} The time is.'] })).toBe('[[1, 0, 0, 10, 0], [2, 0, 25, 37, 0]]');
  });
  it('a capital that is small behind the dash now, and dots for a dash', () => {
    expect(carryRows('[[1, 0, 0, 12, 0], [2, 0, 13, 25, 0]]', { was: ['Kin to Me... Or have you?'], now: ['Kin to Me—or have you?'] })).toBe('[[1, 0, 0, 10, 0], [2, 0, 10, 22, 0]]');
    expect(carryRows('[[1, 0, 0, 7, 0], [2, 0, 8, 25, 0]]', { was: ['Broken! - Until only dust.'], now: ['Broken!... Until only dust.'] })).toBe('[[1, 0, 0, 10, 0], [2, 0, 11, 26, 0]]');
  });
  it('a paragraph that is three now: each line in its own', () => {
    const was = ['Then it is done... Peace... One thousand years.', 'Amen.'], now = ['Then it is done...', 'Peace...', 'One thousand years.', 'Amen.'];
    expect(carryRows('[[1, 0, 0, 18, 0], [2, 0, 19, 27, 0], [3, 0, 28, 47, 0], [4, 1, 0, 5, 0]]', { was, now })).toBe('[[1, 0, 0, 18, 0], [2, 1, 0, 8, 0], [3, 2, 0, 19, 0], [4, 3, 0, 5, 0]]');
  });
  it('a dash drawn tight, a paragraph put in before', () => {
    const was = ['Who I am - the Call. Amen.'], now = ['A new paragraph stands here first.', 'Who I am—the Call. Amen.'];
    expect(carryRows('[[1.50, 0, 0, 10, 0], [2, 0, 11, 20, 0], [3, 0, 21, 26, 0]]', { was, now })).toBe('[[1.50, 1, 0, 9, 0], [2, 1, 9, 18, 0], [3, 1, 19, 24, 0]]');
  });
});
