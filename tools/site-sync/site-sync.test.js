// @ts-nocheck
/* site-sync, piece by piece, on small pages typed the way the website types them. The whole corpus against the live
   pages is the sync's own proof (proof.mjs), not a unit test: it needs the site. */
import { describe, it, expect } from 'vitest';
import { entryOf, segmentsOf } from './letter.mjs';
import { carry } from './carry.mjs';
import { proveLetter, proveCompilationEntry } from './proof.mjs';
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
  it('words put into a run, and words taken out of one, in Volume Two\'s own layout too', () => {
    const read = (from, to) => carry(was, entryOf('A Letter', OLD.replace(from, to), { link }), { v2: true }).entry.blocks;
    expect(read('This is who', 'This indeed is who')[0].segments[0].v).toBe('This indeed is who I am -');
    expect(read('the Trumpet Call', 'the Call')[0].segments[1].v).toBe('the Call.');
    expect(read('All of you', 'All of you, My own')[1]).toEqual({ ...was.blocks[1], lines: [was.blocks[1].lines[0], [{ t: 'italic', v: 'All of you, My own.' }]] });
  });
  it('a house choice stays', () => {
    const page = entryOf('A Letter', OLD.replace('Amen.', 'Amen!'), { link });
    const { changes: [d] } = carry(was, page, {});
    expect(carry(was, page, { accepted: [d] }).entry).toEqual(was);
  });
});

describe('the proof reads the page the site renders', () => {
  const html = '<h2><span class="mw-headline" id="A_Letter">A Letter</span></h2><p><em>11/13/26 <strong>From YahuShua HaMashiach, Our Lord and Savior</strong></em><br /><em>The Word of The Lord Spoken to Timothy</em><br /><em>For The Lord’s Little Flock, and For All Those Who Have Ears to Hear</em></p>'
    + '<p><br /><span>This is who I am - <em>the Trumpet Call.</em> Keep watch.<sup id="cite_ref-1" class="reference"><a href="#cite_note-1">&#91;1&#93;</a></sup> Amen.</span></p><p><em>Come,</em><br /><em>All of you.</em></p>'
    + '<ol class="references"><li id="cite_note-1"><span class="mw-cite-backlink"><a href="#cite_ref-1">↑</a></span> <span class="reference-text"><em>See: <a href="https://www.thevolumesoftruth.com/Devotion">"Devotion"</a></em></span></li></ol>';
  const e = entryOf('A Letter', OLD, { link });
  it('Volume Two: a line may start a paragraph there; a style, or a paragraph run into the next, is found', () => {
    const page = html.replace(' Keep watch.', '<br />Keep watch.'), [first, ...rest] = e.blocks, at = first.segments.findIndex((s) => s.v.includes('Keep watch.'));
    const two = { ...e, blocks: [{ ...first, segments: first.segments.slice(0, at) }, { ...first, segments: first.segments.slice(at).map((s, i) => (i ? s : { ...s, v: s.v.trimStart() })) }, ...rest] };
    expect(proveLetter(two, page, { v2: true })).toEqual([]);
    expect(proveLetter(two, page).map((d) => d.kind)).toEqual(['break']);
    expect(proveLetter(two, html, { v2: true }).map((d) => d.kind)).toEqual(['break']);
    const bold = { ...two, blocks: two.blocks.map((b, i) => (i !== 1 ? b : { ...b, segments: b.segments.map((s, j) => (j ? s : { ...s, t: 'caps' })) })) };
    expect(proveLetter(bold, page, { v2: true }).map((d) => d.kind)).toEqual(['style']);
  });
  it('finds nothing where nothing differs, and one character where one does', () => {
    expect(proveLetter(e, html)).toEqual([]);
    expect(proveLetter(e, html.replace('Amen.', 'Amen')).map((d) => d.kind)).toEqual(['words']);
    expect(proveLetter(e, html.replace('/Devotion"', '/Discord"')).map((d) => d.kind)).toEqual(['note']);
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
  it('a dash drawn tight, a paragraph put in before', () => {
    const was = ['Who I am - the Call. Amen.'], now = ['A new paragraph stands here first.', 'Who I am—the Call. Amen.'];
    expect(carryRows('[[1.50, 0, 0, 10, 0], [2, 0, 11, 20, 0], [3, 0, 21, 26, 0]]', { was, now })).toBe('[[1.50, 1, 0, 9, 0], [2, 1, 9, 18, 0], [3, 1, 19, 24, 0]]');
  });
});
