/* passage-copy (cp1) — what a copied passage says and where it is from.
   A reader copied John 7:37-39 and pasted "37On the last day, ..." with no
   reference, then typed "John 7:37-39" by hand. These pin the shape a copy
   takes on every reading surface: a verse per line, its number and a space,
   footnote digits and icons left out, and the reference on the last line. */
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { passageCopy, passageLabel, passageReference, passageSourceFor, pageOnScreen, isVerseKey, translationTag, pageEdition, sheetReference, quotedPassage, citedLabel, plainText, markedWords, markSource, mendedWords } from './passage-copy.js';
import { readingBlocksIn } from './reading-range.js';
import { resolveVerseText } from '../data/scripture-resolution.js';
import { wordsPicked } from './passage-link.js';

/** What a link says some words add up to. @param {string} words */
const sum = (words) => wordsPicked(0, [words]).sums[0];

const V37 = 'On the last day, that great day of the feast, YahuShua stood and cried out, saying, “If anyone thirsts, let him come to Me and drink.';
const V38 = 'He who believes in Me, as the Scripture has said, out of his heart will flow rivers of living water.”';
const V39 = 'But this He spoke concerning the Spirit, whom those believing in Him would receive; for the Holy Spirit was not yet given, because YahuShua was not yet glorified.';

const g = /** @type {any} */ (globalThis);

// SHARE1: these pin the naming machinery, so Copy is set to "Reference and translation" (the default names the
// place alone; every tier is in share-ending.test.js).
beforeEach(() => {
  g._bookTitle = (/** @type {string} */ id) => ({ john: 'John', psalms: 'Psalms', 'matthew-plain': 'Matthew' })[id] || id;
  g.StateStore = { get: () => ({ settings: { copyScripture: 'translation', translation: 'rnkjv' } }) };
  g.TRANSLATION_OPTIONS = [{ id: 'nkjv', label: 'NKJV' }, { id: 'rnkjv', label: 'NKJV-R', base: 'nkjv' }, { id: 'kjv', label: 'KJV' }];
  g.findEntryContext = (/** @type {string} */ id) => ({
    'the-wide-path': { title: 'The Wide Path', collection: 'Volume Two', screen: 'vot-letter' },
    'faith': { title: 'Faith', collection: 'Words To Live By: Part One', screen: 'wtlb-one-entry' },
    'chosen-by-god': { kind: 'letter', title: 'Chosen by God', collection: 'Volume One', screen: 'vot-one-letter', entry: { id: 'chosen-by-god', num: 1 } },
    'v1-preface': { kind: 'letter', title: 'Preface', collection: 'Volume One', screen: 'vot-one-letter', entry: { id: 'v1-preface', num: 0 } },
  })[id] || null;
});

afterEach(() => {
  document.body.innerHTML = '';
  delete g._bookTitle; delete g.StateStore; delete g.TRANSLATION_OPTIONS; delete g.findEntryContext;
});

/** BibleChapterView's verse markup: the number is a gutter <span> beside the
    verse's [data-hl-key] block, then the link/bookmark icons and a space.
    @param {Array<[number, string]>} verses @param {string} [bookCh] */
function bibleChapter(verses, bookCh = 'john:7') {
  const wrap = document.createElement('div');
  wrap.className = 'verses-block';
  wrap.innerHTML = verses.map(([n, t]) =>
    `<span id="v-${n}" class="verse"><span class="verse-num">${n}</span><span data-hl-key="bible:${bookCh}:${n}">${t}</span><span class="verse-link-icon"><svg></svg></span> </span>`,
  ).join('');
  document.body.appendChild(wrap);
  return wrap;
}
/** @param {string} key */
const block = (key) => /** @type {Element} */ (document.querySelector(`[data-hl-key="${key}"]`));
/** @param {Element} el */
const lastText = (el) => { const w = document.createTreeWalker(el, NodeFilter.SHOW_TEXT); let n = null, t; while ((t = w.nextNode())) n = t; return /** @type {Text} */ (n); };
/** @param {Node} sn @param {number} so @param {Node} en @param {number} eo */
function range(sn, so, en, eo) { const r = document.createRange(); r.setStart(sn, so); r.setEnd(en, eo); return r; }

describe('passageCopy — a Bible passage (the reader\'s John 7:37-39)', () => {
  it('selected from the verse number: a verse per line, "37 On", and the reference with the translation', () => {
    bibleChapter([[36, 'What is this thing?'], [37, V37], [38, V38], [39, V39], [40, 'Therefore many...']]);
    const num37 = /** @type {Node} */ (document.querySelector('#v-37 .verse-num')?.firstChild);
    const end = lastText(block('bible:john:7:39'));
    const out = /** @type {any} */ (passageCopy(range(num37, 0, end, end.length)));
    expect(out.text).toBe(`"37 ${V37}\n38 ${V38}\n39 ${V39}"\n\nJohn 7:37-39 (NKJV)`);
    expect(out.keys).toEqual(['bible:john:7:37', 'bible:john:7:38', 'bible:john:7:39']);
    expect(out.isPublic).toBe(true);
  });

  it('selected from the first WORD of a verse (the number is in the gutter): every line is still numbered', () => {
    bibleChapter([[37, V37], [38, V38], [39, V39]]);
    const start = /** @type {Node} */ (block('bible:john:7:37').firstChild);
    const end = lastText(block('bible:john:7:39'));
    expect(/** @type {any} */ (passageCopy(range(start, 0, end, end.length))).text)
      .toBe(`"37 ${V37}\n38 ${V38}\n39 ${V39}"\n\nJohn 7:37-39 (NKJV)`);
  });

  it('started mid-verse: that part-verse has no number, the rest do, and the reference still names it', () => {
    bibleChapter([[37, V37], [38, V38]]);
    const start = /** @type {Node} */ (block('bible:john:7:37').firstChild);
    const end = lastText(block('bible:john:7:38'));
    const out = /** @type {any} */ (passageCopy(range(start, V37.indexOf('YahuShua'), end, end.length)));
    expect(out.text).toBe(`"${V37.slice(V37.indexOf('YahuShua'))}\n38 ${V38}"\n\nJohn 7:37-38 (NKJV)`);
  });

  it('one verse (cp4): the words quoted, a blank line, the reference; no number even when the number was selected', () => {
    bibleChapter([[37, V37], [38, V38]]);
    const t = /** @type {Node} */ (block('bible:john:7:38').firstChild);
    expect(/** @type {any} */ (passageCopy(range(t, 0, t, 15))).text).toBe('"He who believes"\n\nJohn 7:38 (NKJV)');
    const num = /** @type {Node} */ (document.querySelector('#v-38 .verse-num')?.firstChild);
    expect(/** @type {any} */ (passageCopy(range(num, 0, t, 15))).text).toBe('"He who believes"\n\nJohn 7:38 (NKJV)');
  });

  it('a start dropped between the digits of a number still copies the whole number', () => {
    bibleChapter([[37, V37], [38, V38]]);
    const num = /** @type {Node} */ (document.querySelector('#v-37 .verse-num')?.firstChild);
    const end = lastText(block('bible:john:7:38'));
    expect(/** @type {any} */ (passageCopy(range(num, 1, end, end.length))).text.startsWith('"37 On the last day')).toBe(true);
  });

  it('numbers: false gives the words alone, a verse per line, with the reference apart', () => {
    bibleChapter([[37, V37], [38, V38]]);
    const num37 = /** @type {Node} */ (document.querySelector('#v-37 .verse-num')?.firstChild);
    const end = lastText(block('bible:john:7:38'));
    const out = /** @type {any} */ (passageCopy(range(num37, 0, end, end.length), { numbers: false }));
    expect(out.body).toBe(`${V37}\n${V38}`);
    expect(out.reference).toBe('John 7:37-38 (NKJV)');
    expect(out.keys[0]).toBe('bible:john:7:37');
  });

  it('an end resting on the NEXT verse\'s number leaves that verse (and its number) out', () => {
    bibleChapter([[37, V37], [38, V38]]);
    const start = /** @type {Node} */ (block('bible:john:7:37').firstChild);
    const num38 = /** @type {Node} */ (document.querySelector('#v-38 .verse-num')?.firstChild);
    expect(/** @type {any} */ (passageCopy(range(start, 0, num38, 2))).text).toBe(`"${V37}"\n\nJohn 7:37 (NKJV)`);
  });

  it('a range across chapters is named as one: "John 7:53-8:1"', () => {
    const a = bibleChapter([[53, 'And everyone went to his own house.']], 'john:7');
    const b = bibleChapter([[1, 'But Jesus went to the Mount of Olives.']], 'john:8');
    const out = /** @type {any} */ (passageCopy(range(a, 0, b, b.childNodes.length)));
    expect(out.text).toBe('"53 And everyone went to his own house.\n1 But Jesus went to the Mount of Olives."\n\nJohn 7:53-8:1 (NKJV)');
  });

  it('footnote digits, note icons and link icons never reach the clipboard', () => {
    bibleChapter([[1, 'In the beginning']]);
    const b1 = block('bible:john:7:1');
    b1.innerHTML = 'In the <mark class="hl-mark">beginning</mark><span class="fn-ref">3</span> was<span class="hl-note-icon" data-hl-key="bible:john:7:1"><svg></svg></span> the Word';
    const out = /** @type {any} */ (passageCopy(range(b1, 0, b1, b1.childNodes.length)));
    expect(out.text).toBe('"In the beginning was the Word"\n\nJohn 7:1 (NKJV)');
    expect(out.keys).toEqual(['bible:john:7:1']);
  });
});

describe('passageCopy — letters and poems', () => {
  function letter() {
    const body = document.createElement('div');
    body.className = 'letter-body';
    body.innerHTML =
      '<p class="letter-para" data-hl-key="letter:the-wide-path:0">Hear the Word of The Lord.<span class="fn-ref">1</span></p>' +
      '<h2 class="study-heading">A heading between</h2>' +
      '<div class="letter-poetry" data-hl-key="letter:the-wide-path:1"><div class="poetry-line">Therefore, turn from this</div><div class="poetry-line">Wicked way you have chosen!<span class="fn-ref">2</span></div></div>';
    document.body.appendChild(body);
    return body;
  }

  it('paragraphs a blank line apart, a poem a line per line, the heading left out, the letter named with its volume', () => {
    const body = letter();
    const out = /** @type {any} */ (passageCopy(range(body, 0, body, body.childNodes.length)));
    expect(out.text).toBe('"Hear the Word of The Lord.\n\nTherefore, turn from this\nWicked way you have chosen!"\n\n'
      + 'https://www.thevolumesoftruth.com/The_Wide_Path');
  });

  // U07.4 (hub 2026-10-23): a numbered letter's citation carries its number, the copy otherwise the same.
  it('a numbered letter is cited "Volume One, Letter 1: Chosen by God"; a preface keeps its name and volume', () => {
    const p = document.createElement('p');
    p.className = 'letter-para';
    p.setAttribute('data-hl-key', 'letter:chosen-by-god:0');
    p.textContent = 'You are chosen.';
    document.body.appendChild(p);
    const out = /** @type {any} */ (passageCopy(range(p, 0, p, p.childNodes.length)));
    expect(out.reference).toBe('Volume One, Letter 1: Chosen by God');
    expect(out.text).toBe('"You are chosen."\n\n' + out.source.siteLink);   // the link stands in for the reference (2026-11-11)
    const q = document.createElement('p');
    q.className = 'letter-para';
    q.setAttribute('data-hl-key', 'letter:v1-preface:0');
    q.textContent = 'Hear.';
    document.body.appendChild(q);
    expect(/** @type {any} */ (passageCopy(range(q, 0, q, q.childNodes.length))).reference).toBe('Preface (Volume One)');
  });

  it('a paragraph that is its page\'s next line goes out as one, not a blank line away', () => {
    const body = document.createElement('div');
    body.innerHTML = '<p class="letter-para" data-hl-key="letter:the-wide-path:0">Hear Me.</p>'
      + '<p class="letter-para is-tight" data-hl-key="letter:the-wide-path:1">Yet in your arrogance, you go on.</p><p class="letter-para" data-hl-key="letter:the-wide-path:2">Turn back.</p>';
    document.body.appendChild(body);
    expect(/** @type {any} */ (passageCopy(range(body, 0, body, 3))).body).toBe('Hear Me.\nYet in your arrogance, you go on.\n\nTurn back.');
    // chosen without the line before it, it begins the copy
    expect(/** @type {any} */ (passageCopy(range(body, 1, body, 3))).body).toBe('Yet in your arrogance, you go on.\n\nTurn back.');
  });

  it('a letter\'s own lines go out as lines, an empty one as an empty line, and the page is quoted by one line\'s words', () => {
    const p = document.createElement('p');
    p.className = 'letter-para';
    p.setAttribute('data-hl-key', 'letter:chosen-by-god:0');
    p.innerHTML = 'I am The I AM.<span class="fn-ref">1</span>\nI am The Lord <em>Your God.\n</em><br>Yet you who call.';
    document.body.appendChild(p);
    const out = /** @type {any} */ (passageCopy(range(p, 0, p, p.childNodes.length)));
    expect(out.body).toBe('I am The I AM.\nI am The Lord Your God.\n\nYet you who call.');
    expect(decodeURIComponent(out.source.siteAt)).not.toMatch(/AM\. I am|God\. Yet/);
  });

  it('<br> soft breaks (WTLB) are line breaks, not glued words', () => {
    const p = document.createElement('p');
    p.setAttribute('data-hl-key', 'wtlb:faith:2');
    p.innerHTML = 'Take your every thought captive<br><br>That you may be set apart';
    document.body.appendChild(p);
    expect(/** @type {any} */ (passageCopy(range(p, 0, p, p.childNodes.length))).text)
      .toBe('"Take your every thought captive\n\nThat you may be set apart"\n\n'
        + 'https://www.thevolumesoftruth.com/Words_To_Live_By:_Part_One#Faith');
  });

  it('a psalm keeps its lines, and a selection that starts at one has no empty line before it', () => {
    bibleChapter([[1, '<span class="vl vl-t"></span><span class="verse-title">A Psalm of David.</span><span class="vl vl-a vl-next"> </span><span class="verse-num-at" data-n="1"></span>The LORD <i>is</i> my shepherd;<span class="vl vl-a vl-next"> </span>I shall not want.'],
      [2, '<span class="vl vl-a"></span>He makes me to lie down in green pastures;<span class="vl vl-a vl-next"> </span>He leads me beside the still waters.']], 'psalms:23');
    const one = block('bible:psalms:23:1'), two = block('bible:psalms:23:2');
    expect(/** @type {any} */ (passageCopy(range(one, 0, two, two.childNodes.length))).body)
      .toBe('A Psalm of David.\n1 The LORD is my shepherd;\nI shall not want.\n2 He makes me to lie down in green pastures;\nHe leads me beside the still waters.');
    expect(/** @type {any} */ (passageCopy(range(two, 2, two, two.childNodes.length))).body).toBe('He leads me beside the still waters.');
    expect(plainText(one)).toBe('A Psalm of David.\nThe LORD is my shepherd;\nI shall not want.');
    // Chosen without its title, as a tap chooses it, the verse has its number too; alone it has none.
    const words = /** @type {Node} */ (one.querySelector('.verse-num-at')?.nextSibling);
    expect(/** @type {any} */ (passageCopy(range(words, 0, two, two.childNodes.length))).body).toMatch(/^1 The LORD is my shepherd;\nI shall not want\.\n2 He makes/);
    expect(/** @type {any} */ (passageCopy(range(words, 0, one, one.childNodes.length))).body).toBe('The LORD is my shepherd;\nI shall not want.');
    expect(/** @type {any} */ (passageCopy(range(one, 0, one, one.childNodes.length))).body).toBe('A Psalm of David.\nThe LORD is my shepherd;\nI shall not want.');
  });

  it('the question a letter answers goes out with the answer when both are chosen, and so does the passage over a chapter', () => {
    document.body.innerHTML = '<div data-copy-key="letter:the-wide-path"><div class="letter-body">'
      + '<p class="letter-para is-question">Lord, should we worship the Holy Spirit?</p><p class="letter-para" data-hl-key="letter:the-wide-path:0">Thus says The Lord: Beware.</p>'
      + '<p class="letter-para" data-hl-key="letter:the-wide-path:1">Stumble not.</p></div></div>'
      + '<div inert=""><p class="is-question">Another letter’s.</p></div>';
    const q = /** @type {Text} */ (document.querySelector('.is-question')?.firstChild), first = block('letter:the-wide-path:0'), second = block('letter:the-wide-path:1');
    const out = /** @type {any} */ (passageCopy(range(q, 0, second, 1)));
    expect(out.body).toBe('Lord, should we worship the Holy Spirit?\n\nThus says The Lord: Beware.\n\nStumble not.');
    expect(out).toMatchObject({ reference: 'The Wide Path (Volume Two)', keys: ['letter:the-wide-path:0', 'letter:the-wide-path:1'], isPublic: true });
    expect(/** @type {any} */ (passageCopy(range(q, 19, first, 1))).body, 'from the middle of a word: the whole word').toBe('worship the Holy Spirit?\n\nThus says The Lord: Beware.');
    expect(/** @type {any} */ (passageCopy(range(first, 0, second, 1))).body, 'not chosen, not taken').toBe('Thus says The Lord: Beware.\n\nStumble not.');
    expect(/** @type {any} */ (passageCopy(range(q, 0, q, q.length))).body).toBe('Lord, should we worship the Holy Spirit?');
    document.body.innerHTML = '<div data-copy-key="letter:the-wide-path"><div class="section-intro-quote"><h3>Section</h3><p>Behold, My name.</p><p>A tower.</p></div>'
      + '<p data-hl-key="letter:the-wide-path:0">One.</p></div>';
    const box = /** @type {Element} */ (document.querySelector('.section-intro-quote'));
    expect(/** @type {any} */ (passageCopy(range(box, 0, block('letter:the-wide-path:0'), 1))).body).toBe('Behold, My name.\n\nA tower.\n\nOne.');
  });

  it('the names over a footnote’s passages stand on lines of their own', () => {
    const p = document.createElement('div');
    p.innerHTML = '<div class="note-card-words"><span class="note-card-passage">Joel 2:28</span><span>And it shall come.</span></div><div class="note-card-words"><span class="note-card-passage">Acts 2:17</span><span>In the last days.</span></div>';
    expect(plainText(p)).toBe('Joel 2:28\nAnd it shall come.\nActs 2:17\nIn the last days.');
  });

  it('a mark goes out as the same words selected do: a psalm in its lines, a verse to a line', () => {
    const mark = (/** @type {string} */ s, id = 'g1') => '<mark data-group-id="' + id + '">' + s + '</mark>';
    bibleChapter([[1, mark('The LORD is my shepherd;') + '<span class="vl vl-a vl-next"> </span>' + mark('I shall not want.')],
      [2, mark('He makes me to lie down in green pastures;') + '<span class="vl vl-a vl-next"> </span>He leads me beside the still waters.']], 'psalms:23');
    const kept = 'The LORD is my shepherd; I shall not want. … He makes me to lie down in green pastures;';
    expect(markedWords('g1', kept)).toBe('1 The LORD is my shepherd;\nI shall not want.\n2 He makes me to lie down in green pastures;');
    // Other words than it was made with (a newer mark over its end, another Bible), or not on the page: as it was kept.
    expect(markedWords('g1', kept + ' He leads me')).toBe(kept + ' He leads me');
    expect(markedWords('g2', kept)).toBe(kept);
  });

  it('a mark on a study note goes out as one copy of the note has it, however many stand on the page', () => {
    // a note at its verse, at a verse it is on as well, and after the chapter: each names the others, and has the mark
    const note = (/** @type {string} */ at, /** @type {string[]} */ also, /** @type {string} */ ref, /** @type {string} */ words) => '<div data-hl-key="study:matthew-16:' + at + '" data-hl-also="'
      + also.map((k) => 'study:matthew-16:' + k).join(' ') + '" data-hl-dom="true"><span class="scripture-ref-tag"><mark data-group-id="g1">' + ref + '</mark></span><span class="scripture-ref-text"><mark data-group-id="g1">' + words + '</mark></span></div>';
    const verse = (/** @type {number} */ n) => '<p data-hl-key="study:matthew-16:' + n + '">The words of verse ' + n + '.</p>';
    const page = (/** @type {string[]} */ ...rows) => { document.body.innerHTML = '<div data-copy-key="study:matthew-16">' + rows.join('') + '</div>'; };
    const church = (/** @type {string} */ at) => note(at, ['panel-s0', '18-s0', '19-s0'].filter((k) => k !== at), '16:18', 'The word church');
    const rock = (/** @type {string} */ at) => note(at, ['panel-s1', '18-s1'].filter((k) => k !== at), '16:18', 'The Rock');
    page(verse(18), church('18-s0'), verse(19), church('panel-s0'));
    expect(markedWords('g1', '16:18The word church')).toBe('16:18\nThe word church');
    const both = '16:18The word church … 16:18The Rock', said = '16:18\nThe word church\n\n16:18\nThe Rock';
    page(verse(18), church('18-s0'), verse(19), church('panel-s0'), rock('panel-s1'));
    expect(markedWords('g1', both), 'one of two notes open at its verse').toBe(said);
    page(verse(18), church('18-s0'), rock('18-s1'), verse(19), church('19-s0'), verse(20));
    expect(markedWords('g1', both), 'one of two notes at a second verse too').toBe(said);
  });

  it('a mark on a verse that opens with a quotation mark, which no mark takes in: its number stands with the others', () => {
    const mark = (/** @type {string} */ s) => '<mark data-group-id="g1">' + s + '</mark>';
    bibleChapter([[1, '“' + mark('Let not your heart be troubled;')], [2, mark('In My Father’s house are many mansions;')]], 'john:14');
    expect(markedWords('g1', 'Let not your heart be troubled; … In My Father’s house are many mansions;')).toBe('1 Let not your heart be troubled;\n2 In My Father’s house are many mansions;');
  });

  it('a mark made before its verse’s words were mended goes out with the words that stand there now, and its Bible’s name', () => {
    const g = /** @type {any} */ (globalThis), had = g.AnnotationStore;
    bibleChapter([[2, 'and I will bless thee, and <mark data-group-id="g1">make thy name great</mark>;']], 'genesis:12');
    const key = 'bible:genesis:12:2';
    g.TRANSLATION_OPTIONS = [...g.TRANSLATION_OPTIONS, { id: 'asv', label: 'ASV' }];
    g.StateStore = { get: () => ({ settings: { copyScripture: 'translation', translation: 'asv' } }) };
    g.BIBLE_ASV_WAS = { 'genesis:12:2': [[32, 'they', 'thy']] };
    g.AnnotationStore = { get: () => [{ groupId: 'g1', start: 27, end: 47, text: 'make they name great' }] };
    try {
      const now = mendedWords('g1', 'make they name great');
      expect(now).toBe('make thy name great');
      expect(markedWords('g1', now)).toBe('make thy name great');
      expect(passageSourceFor([key], [now.split(' ')])).toMatchObject({ translation: 'ASV' });
      expect(passageSourceFor([key], [['make', 'they', 'name', 'great']])).toMatchObject({ translation: '' });
      expect(mendedWords('g2', 'make they name great')).toBe('make they name great');
    } finally { g.AnnotationStore = had; delete g.BIBLE_ASV_WAS; }
  });

  /* From Yours, where no page is: "it is the gift of God … not of works" had lost its comma and read as if words were left out. */
  it('off the page a mark’s words are as their Bible or their letter has them, each verse and each paragraph on its own', () => {
    const had = g.AnnotationStore;
    const EPH = { 8: 'For by grace you have been saved through faith, and that not of yourselves; it is the gift of God,', 9: 'not of works, lest anyone should boast.' };
    /** @type {Record<string, any[]>} */
    const groups = {
      whole: [['bible:ephesians:2:8', { whole: 'nkjv', start: 0, end: 97 }], ['bible:ephesians:2:9', { whole: 'nkjv', start: 0, end: 39 }]],
      part: [['bible:ephesians:2:8', { start: 76, end: 97 }], ['bible:ephesians:2:9', { start: 0, end: 12 }]],
      one: [['bible:ephesians:2:8', { start: 76, end: 97 }]],
      kjv: [['bible:ephesians:2:8', { whole: 'kjv', start: 0, end: 27, text: 'For by grace are ye saved' }], ['bible:ephesians:2:9', { whole: 'kjv', start: 0, end: 12, text: 'Not of works' }]],
      kjvPart: [['bible:ephesians:2:8', { start: 60, end: 80, text: 'it is the gift of God' }], ['bible:ephesians:2:9', { whole: 'kjv', start: 0, end: 12, text: 'Not of works' }]],
      letter: [['letter:the-wide-path:1', { start: 4, end: 22, text: 'Thus says The Lord' }], ['letter:the-wide-path:2', { start: 1, end: 8, text: 'Hear Me' }]],
      lost: [['letter:gone:1', { start: 0, end: 18, text: 'Thus says The Lord' }], ['letter:gone:2', { start: 0, end: 7, text: 'Hear Me' }]],
    };
    g.AnnotationStore = { getByGroup: (/** @type {string} */ id) => (groups[id] || []).map(([key, ann]) => ({ key, ann: { text: /** @type {any} */ (EPH)[key.slice(-1)]?.slice(ann.start, ann.end), ...ann } })) };
    g.resolveVerseText = (/** @type {any} */ e) => (e.type === 'bible' && e.bookId === 'ephesians' && e.chapter === 2 && /** @type {any} */ (EPH)[e.verse]) || '';
    const para = (/** @type {string} */ v) => ({ segments: [{ t: 'text', v }] });
    g.findEntryContext = (/** @type {string} */ id) => (id === 'the-wide-path' ? { title: 'The Wide Path', entry: { blocks: [para('Beloved'), para('So: Thus says The Lord:'), para('“Hear Me,” says The Lord.')] } } : null);
    const kept = (/** @type {string} */ id) => g.AnnotationStore.getByGroup(id).map((/** @type {any} */ s) => s.ann.text).join(' … ');
    try {
      expect(markedWords('whole', kept('whole'))).toBe('8 ' + EPH[8] + '\n9 ' + EPH[9]);
      expect(markedWords('part', kept('part'))).toBe('it is the gift of God,\n9 not of works');
      expect(markedWords('one', kept('one'))).toBe('it is the gift of God');
      expect(markedWords('kjv', kept('kjv'))).toBe('8 For by grace are ye saved\n9 Not of works');   // that Bible is not at hand
      expect(markedWords('kjvPart', kept('kjvPart'))).toBe('it is the gift of God\n9 Not of works');   // nor does the NKJV lend it its comma
      expect(markedWords('letter', kept('letter'))).toBe('Thus says The Lord:\n\n“Hear Me');
      expect(markedWords('lost', kept('lost'))).toBe('Thus says The Lord\n\nHear Me');
      expect(markedWords('whole', 'Other words')).toBe('Other words');
    } finally { g.AnnotationStore = had; delete g.resolveVerseText; }
  });

  it('the KJV’s psalm title, which stands over verse 1, goes out when it is chosen with it', () => {
    bibleChapter([[1, 'The LORD <i>is</i> my shepherd; I shall not want.'], [2, 'He maketh me to lie down in green pastures.']], 'psalms:23')
      .insertAdjacentHTML('afterbegin', '<p class="psalm-title">A Psalm of David.</p>');
    const title = /** @type {Text} */ (document.querySelector('.psalm-title')?.firstChild), one = block('bible:psalms:23:1'), two = block('bible:psalms:23:2');
    const body = (/** @type {Range} */ r) => /** @type {any} */ (passageCopy(r)).body;
    expect(body(range(title, 0, two, 1))).toBe('A Psalm of David.\n1 The LORD is my shepherd; I shall not want.\n2 He maketh me to lie down in green pastures.');
    expect(body(range(title, 8, one, one.childNodes.length))).toBe('of David.\nThe LORD is my shepherd; I shall not want.');
    expect(body(range(one, 0, two, 1))).toBe('1 The LORD is my shepherd; I shall not want.\n2 He maketh me to lie down in green pastures.');
    expect(body(range(two, 0, two, 1))).toBe('He maketh me to lie down in green pastures.');
  });

  it('a study note: the verses it is on, and its words on the next line', () => {
    const p = document.createElement('div');
    p.innerHTML = '<span class="scripture-ref-tag">5:22, 29, 30</span><span class="scripture-ref-text">Regarding Gei-Hinnom</span>';
    expect(plainText(p)).toBe('5:22, 29, 30\nRegarding Gei-Hinnom');
    p.innerHTML = '<div><span class="vot-note-ref">28:6-7</span><span class="vot-note-vol">Volume One</span></div><div>Wisdom</div>';
    expect(plainText(p)).toBe('28:6-7\nVolume One\nWisdom');
  });

  it('two verses of the study with a note open between them are the two verses, as their name says; the note alone is the note', () => {
    const page = document.createElement('div');
    page.innerHTML = '<span class="verse"><span class="verse-num">22 </span><span data-hl-key="study:matthew-5:22">Whoever is angry.</span></span>'
      + '<div data-hl-key="study:matthew-5:22-s1"><span class="inline-note-tag">5:22, 29, 30</span><span>Regarding Gei-Hinnom</span></div>'
      + '<span class="verse"><span class="verse-num">23 </span><span data-hl-key="study:matthew-5:23">Therefore.</span></span>';
    document.body.appendChild(page);
    const [one, note, two] = ['22', '22-s1', '23'].map((k) => block('study:matthew-5:' + k));
    const from = (/** @type {Range} */ r) => { const c = /** @type {any} */ (passageCopy(r)); return [c.body, c.reference]; };
    expect(from(range(one, 0, two, 1))).toEqual(['22 Whoever is angry.\n23 Therefore.', 'Matthew 5:22-23 (Study Bible)']);
    expect(from(range(note, 0, note, 2))[0]).toBe('5:22, 29, 30\nRegarding Gei-Hinnom');
  });

  it('a false doctrine, its truth and "Also See" are a line each, as the page shows them; so are a video and where it is', () => {
    const p = document.createElement('p');
    p.innerHTML = '<span class="ans-fd-line"><span class="ans-lead">False Doctrine:</span> "Water baptism is required"</span><a class="ans-fd-truth"><strong class="ans-lead">The Truth:</strong> <strong>Regarding Baptism</strong></a><span class="ans-fd-line">Also See: Regarding Salvation</span>';
    expect(plainText(p)).toBe('False Doctrine: "Water baptism is required"\nThe Truth: Regarding Baptism\nAlso See: Regarding Salvation');
    p.innerHTML = '<a class="ans-media"><span class="ans-row-body"><span class="ans-row-title">The Sabbath</span><span class="ans-media-sub">Video</span></span></a>';
    expect(plainText(p)).toBe('The Sabbath\nVideo');
  });

  /* The study's chapter, its panel of letters' notes, two notes in it (StudyPanels.jsx). */
  it('words of a letter in the study\'s notes name the letter, not the chapter of Matthew over them', () => {
    const page = document.createElement('div');
    page.setAttribute('data-copy-key', 'study:matthew-28');
    page.innerHTML = '<div data-copy-key="study:matthew-28:panel">'
      + '<div data-copy-key="letter:the-wide-path"><div class="w">So then as The Messiah was crucified</div><button>Read letter</button></div>'
      + '<div data-copy-key="letter:chosen-by-god"><div class="w">Thus says The Lord</div></div></div>';
    document.body.appendChild(page);
    const [one, two] = [...page.querySelectorAll('.w')].map((e) => /** @type {Text} */ (e.firstChild));
    const from = (/** @type {Range} */ r) => { const c = /** @type {any} */ (passageCopy(r)); return [c.body, c.reference]; };
    expect(from(range(one, 0, one, 7))).toEqual(['So then', 'The Wide Path (Volume Two)']);
    // a triple-click ends at the first letter of the next note
    expect(from(range(one, 0, two, 0))).toEqual(['So then as The Messiah was crucified', 'The Wide Path (Volume Two)']);
    expect(from(range(one, 0, two, 4))).toEqual(['So then as The Messiah was crucified\nThus', 'Matthew 28 (study notes)']);
  });

  it('words copied from Compare: a space after each verse’s number, and the place and the Bible under them', () => {
    const p = document.createElement('p');
    p.setAttribute('data-copy-ref', 'Mark 9:43-44 (NKJV)');
    p.innerHTML = '<sup class="sc-compare-vn">43</sup>If your hand causes you to sin, cut it off. <sup class="sc-compare-vn">44</sup>where their worm does not die';
    document.body.appendChild(p);
    expect(/** @type {any} */ (passageCopy(range(p, 0, p, p.childNodes.length))).text)
      .toBe('"43 If your hand causes you to sin, cut it off. 44 where their worm does not die"\n\nMark 9:43-44 (NKJV)');
  });

  it('a cite written right against the word before it gets the space the page shows as a margin', () => {
    const p = document.createElement('p');
    p.innerHTML = 'in Him do all things consist.<a class="wtlb-cite" href="#">(Colossians 1:16-17)</a> It is written <a class="wtlb-cite" href="#">(John 1:1)</a>, (<a class="wtlb-cite" href="#">John 1:2</a>).';
    expect(plainText(p)).toBe('in Him do all things consist. (Colossians 1:16-17) It is written (John 1:1), (John 1:2).');
  });

  it('a verse number inside a quoted poem line gets its space too', () => {
    const c = document.createElement('div');
    c.setAttribute('data-hl-key', 'letter:the-wide-path:3');
    c.innerHTML = '<div class="poem-line"><span class="verse-num">18</span>If anyone adds to these words,</div>';
    document.body.appendChild(c);
    expect(/** @type {any} */ (passageCopy(range(c, 0, c, c.childNodes.length))).text.split('\n')[0]).toBe('"18 If anyone adds to these words,"');
  });

  it('the reader\'s own journal: the words alone, and not public (the browser keeps its own copy)', () => {
    const p = document.createElement('p');
    p.setAttribute('data-hl-key', 'journal:e1:b1');
    p.textContent = 'What I learned today';
    document.body.appendChild(p);
    const out = /** @type {any} */ (passageCopy(range(p, 0, p, 1)));
    expect(out.text).toBe('What I learned today');
    expect(out.isPublic).toBe(false);
  });

  it('text outside every reading block copies nothing of ours', () => {
    const d = document.createElement('div');
    d.textContent = 'Settings';
    document.body.appendChild(d);
    expect(passageCopy(range(d, 0, d, 1))).toBeNull();
  });
});

describe('readingBlocksIn — only the page the reader is on', () => {
  it('a select-all never reaches the swipe previews (inert clones of the neighbouring chapters)', () => {
    const peek = document.createElement('div');
    peek.className = 'pager-peek pager-peek-prev';
    peek.setAttribute('inert', '');
    peek.innerHTML = '<span data-hl-key="bible:john:6:71">He spoke of Judas.</span>';
    document.body.appendChild(peek);
    bibleChapter([[1, 'After these things']]);
    const all = range(document.body, 0, document.body, document.body.childNodes.length);
    expect(readingBlocksIn(all).map((e) => e.getAttribute('data-hl-key'))).toEqual(['bible:john:7:1']);
    expect(/** @type {any} */ (passageCopy(all)).text).toBe('"After these things"\n\nJohn 7:1 (NKJV)');
  });
});

describe('labels', () => {
  it('ranges take the ASCII hyphen (Permanent Rule 1)', () => {
    expect(passageLabel('bible:john:3:16', 'bible:john:3:18')).toBe('John 3:16-18');
    expect(passageLabel('bible:john:3:36', 'bible:john:4:2')).toBe('John 3:36-4:2');
    expect(passageLabel('study:matthew-5:3', 'study:matthew-5:5')).toBe('Matthew 5:3-5');
    expect(passageLabel('study:matthew-5:48', 'study:matthew-6:2')).toBe('Matthew 5:48-6:2');
  });

  it('a study note is a paragraph, not a verse', () => {
    expect(isVerseKey('study:matthew-5:12')).toBe(true);
    expect(isVerseKey('study:matthew-5:12-s0')).toBe(false);
    expect(passageReference(['study:matthew-5:12-s0'])).toBe('Matthew 5:12 (study note)');
  });

  it('the translation is the reader\'s, read from Settings at the copy; unknown settings claim nothing', () => {
    expect(translationTag('bible:john:3:16')).toBe(' (NKJV)');
    g.StateStore = { get: () => ({ settings: { copyScripture: 'translation', translation: 'kjv' } }) };
    expect(translationTag('bible:john:3:16')).toBe(' (KJV)');
    expect(translationTag('letter:x:1')).toBe('');
    delete g.StateStore;
    expect(translationTag('bible:john:3:16')).toBe('');
  });

  it('the Hebrew and Greek are cited by the language the book was written in', () => {
    g.StateStore = { get: () => ({ settings: { copyScripture: 'translation', translation: 'orig' } }) };
    expect(translationTag('bible:genesis:1:1')).toBe(' (Hebrew)');
    expect(translationTag('bible:john:3:16')).toBe(' (Greek)');
    expect(passageReference(['bible:john:7'])).toBe('John 7 (Greek)');
    expect(translationTag('bible:daniel:2:31') + translationTag('bible:daniel:2:4')).toBe(' (Aramaic) (Hebrew)');
  });

  /* cite-r (Corbin 2026-10-26): "When copy pasting, nkjv r and KJV R should drop the R". A copy or share
     out of a restored-name edition cites the edition it restores; the app's own labels keep the R. */
  it('a restored-name edition is cited by the edition it restores: NKJV-R as NKJV, KJV-R as KJV', () => {
    g.TRANSLATION_OPTIONS = [...g.TRANSLATION_OPTIONS, { id: 'rkjv', label: 'KJV-R' }, { id: 'rvr', label: 'RVR' }];
    expect(translationTag('bible:john:3:16')).toBe(' (NKJV)');
    g.StateStore = { get: () => ({ settings: { copyScripture: 'translation', translation: 'rkjv' } }) };
    expect(translationTag('bible:john:3:16')).toBe(' (KJV)');
    expect(passageReference(['bible:john:7'])).toBe('John 7 (KJV)');
    g.StateStore = { get: () => ({ settings: { copyScripture: 'translation', translation: 'rvr' } }) };
    expect(translationTag('bible:john:3:16')).toBe(' (RVR)');
    expect(['NKJV-R', 'KJV-R', 'KJV R', 'RVR', 'HNV', 'NKJV'].map(citedLabel)).toEqual(['NKJV', 'KJV', 'KJV', 'RVR', 'HNV', 'NKJV']);
    // the registry the picker, headers and compare read is untouched: they still say NKJV-R
    expect(g.TRANSLATION_OPTIONS.find((/** @type {any} */ o) => o.id === 'rnkjv').label).toBe('NKJV-R');
  });

  it('a verse the edition does not carry is the NKJV\'s, and is named so; a run names both', () => {
    g.TRANSLATION_OPTIONS = [...g.TRANSLATION_OPTIONS, { id: 'bsb', label: 'BSB' }];
    g.StateStore = { get: () => ({ settings: { copyScripture: 'translation', translation: 'bsb' } }) };
    const tags = () => [['43'], ['44'], ['43', '45'], ['43', '47'], ['44', '45']].map(([a, z]) => translationTag('bible:mark:9:' + a, 'bible:mark:9:' + (z || a)));
    expect(tags()).toEqual(Array(5).fill(' (BSB)'));   // the edition is not in memory: nothing is known of it
    g.BIBLE_BSB = { mark: { 9: [43, 45, 47].map((n) => ({ n, text: 'verse ' + n })) } };
    try {
      expect(tags()).toEqual([' (BSB)', ' (NKJV)', ' (BSB; 44 NKJV)', ' (BSB; 44, 46 NKJV)', ' (BSB; 44 NKJV)']);
      expect(['bible:mark:9:44', 'study:matthew-5:3'].map(pageEdition)).toEqual(['bsb', 'bsb']);   // the Bible he reads there, whoever lends the verse
      expect(passageReference(['bible:mark:9:43', 'bible:mark:9:44'])).toBe('Mark 9:43-44 (BSB; 44 NKJV)');
      expect(passageReference(['bible:mark:9'])).toBe('Mark 9 (BSB)');
    } finally { delete g.BIBLE_BSB; }
  });

  /* rs1 (S22, 2026-10-22): with the KJV recording loaded the chapter shows its
     KJV words ("KJV text, to match the recording"), and a copy of them said
     "John 3:14-16 (NKJV)", the reader's Settings. The words copied are the
     ones on the page: BibleChapterView names its edition on the chapter body. */
  it('a chapter showing another edition (to match the recording) names the edition its words are in', () => {
    const body = document.createElement('div');
    body.className = 'chapter-body';
    body.setAttribute('data-translation', 'kjv');
    document.body.appendChild(body);
    body.appendChild(bibleChapter([[15, 'That whosoever believeth in him should not perish.'], [16, 'For God so loved the world.']], 'john:3'));
    expect(translationTag('bible:john:3:16')).toBe(' (KJV)');
    const num15 = /** @type {Node} */ (document.querySelector('#v-15 .verse-num')?.firstChild);
    const end = lastText(block('bible:john:3:16'));
    const out = /** @type {any} */ (passageCopy(range(num15, 0, end, end.length)));
    expect(out.text.endsWith('\n\nJohn 3:15-16 (KJV)')).toBe(true);
    // Another chapter, not on the page: the reader's own edition.
    expect(translationTag('bible:john:4:1')).toBe(' (NKJV)');
  });

  it('a mark or a note made in another edition than the page’s: its words do not go out under the page’s name', () => {
    const body = document.createElement('div');
    body.setAttribute('data-translation', 'kjv');
    document.body.appendChild(body);
    body.appendChild(bibleChapter([[16, 'For God so loved the world, that he gave'], [17, 'For God sent not his Son']], 'john:3'));
    const named = (/** @type {string[]} */ keys, /** @type {string} */ words) => /** @type {any} */ (passageSourceFor(keys, words.split(' … ').map((w) => w.split(' '))));
    expect(named(['bible:john:3:17'], 'did not send')).toMatchObject({ place: 'John 3:17', translation: '' });
    expect(named(['bible:john:3:17'], 'sent not')).toMatchObject({ place: 'John 3:17', translation: 'KJV' });
    expect(named(['bible:john:3:16', 'bible:john:3:17'], 'For God so loved the world that He gave … For God sent not')).toMatchObject({ place: 'John 3:16-17', translation: 'KJV' });
    expect(named(['bible:john:3:16', 'bible:john:3:17'], 'For God so loved the world that He gave … For God did not send'), 'the first verse is alike in both').toMatchObject({ place: 'John 3:16-17', translation: '' });
    expect(named(['bible:john:3:17', 'bible:john:3:17'], 'For God did not send')).toMatchObject({ translation: '' });
  });

  it('shared from a list, its verse on no page, a mark’s words are held against the reader’s own Bible', () => {
    g.__ALL_BOOKS = { mark: { chapters: [{ num: 9, sections: [{ verses: [{ n: 44, text: 'where ‘Their worm does not die And the fire is not quenched.’' }] }] }] } };
    g.BIBLE_KJV = { mark: { 9: [{ n: 44, text: 'Where their worm dieth not, and the fire is not quenched.' }] } };
    g.BIBLE_BSB = { mark: { 9: [43, 45].map((n) => ({ n, text: 'verse ' + n })) } };
    g.TRANSLATION_OPTIONS.push({ id: 'bsb', label: 'BSB' });
    g.resolveVerseText = resolveVerseText;
    const named = (/** @type {string} */ translation, /** @type {string} */ words) => {
      g.StateStore = { get: () => ({ settings: { translation } }) };
      return /** @type {any} */ (passageSourceFor(['bible:mark:9:44'], [words.split(' ')])).translation;
    };
    try {
      expect(named('kjv', 'where ‘Their worm does not die'), 'made in the BSB, which has the NKJV’s words here').toBe('NKJV');
      expect(named('kjv', 'Where their worm dieth not')).toBe('KJV');
      expect(named('bsb', 'Their worm does not die')).toBe('NKJV');
      expect(named('nkjv', 'Their worm does not die')).toBe('NKJV');
      delete g.BIBLE_KJV;
      expect(named('kjv', 'where ‘Their worm does not die'), 'his Bible is not at hand: these are the NKJV’s words').toBe('NKJV');
      expect(named('kjv', 'Where their worm dieth not')).toBe('');
      delete g.__ALL_BOOKS;
      expect(named('kjv', 'Where their worm dieth not'), 'no text at hand to hold them against').toBe('');
    } finally { delete g.__ALL_BOOKS; delete g.BIBLE_KJV; delete g.BIBLE_BSB; delete g.resolveVerseText; }
  });

  it('a mark that kept the Bible it was made in goes out under that name, whatever he reads in now', () => {
    g.TRANSLATION_OPTIONS.push({ id: 'web', label: 'WEB' });
    g.StateStore = { get: () => ({ settings: { translation: 'kjv' } }) };
    const named = (/** @type {any[]} */ ...anns) => /** @type {any} */ (markSource(['bible:john:3:17', 'bible:john:3:18'], 'some words', anns.map((ann) => ({ key: '', ann })))).translation;
    expect(named({ bible: 'web' }, { bible: 'web' })).toBe('WEB');
    expect(named({ bible: 'web' }, { whole: 'web' }), 'a part of one verse, the next one whole').toBe('WEB');
    expect(named({ bible: 'rnkjv' })).toBe('NKJV');
    for (const none of [[], [{ whole: 1 }], [{ bible: 'gone' }], [{ bible: 'web' }, { bible: 'kjv' }]]) expect(named(...none), JSON.stringify(none)).toBe('');
  });

  it('a mark over three verses goes out under a name only when all of its words are that Bible’s', () => {
    const kjv = ['The LORD is my shepherd; I shall not want.', 'He maketh me to lie down in green pastures.', 'He restoreth my soul.'];
    const nkjv = ['The LORD is my shepherd; I shall not want.', 'He makes me to lie down in green pastures.', 'He restores my soul.'];
    const verses = (/** @type {string[]} */ w) => w.map((text, i) => ({ n: i + 1, text })), keys = [1, 2, 3].map((n) => 'bible:psalms:23:' + n);
    g.__ALL_BOOKS = { psalms: { chapters: [{ num: 23, sections: [{ verses: verses(nkjv) }] }] } };
    g.BIBLE_KJV = { psalms: { 23: verses(kjv) } };
    g.resolveVerseText = resolveVerseText;
    const named = (/** @type {string} */ translation, /** @type {string[]} */ words) => {
      g.StateStore = { get: () => ({ settings: { translation } }) };
      return /** @type {any} */ (markSource(keys, words.join(' … '))).translation;
    };
    try {
      expect(named('nkjv', kjv), 'made in the KJV, sent by a reader of the NKJV').toBe('');
      expect(named('nkjv', nkjv)).toBe('NKJV');
      expect(named('kjv', kjv)).toBe('KJV');
      expect(named('kjv', nkjv), 'the NKJV is always at hand to ask').toBe('NKJV');
      expect(named('nkjv', [kjv[0], nkjv[1], kjv[2]]), 'no Bible has these').toBe('');
    } finally { delete g.__ALL_BOOKS; delete g.BIBLE_KJV; delete g.resolveVerseText; }
  });

  /* cp1 follow-up: Matthew is "matthew-plain" in the Bible reader, and the old
     rule (no tag for an id with a '-', meant for TSOT Matthew) dropped its tag. */
  it('Matthew in the Bible reader names the translation too; a book the reader does not translate does not', () => {
    g.BIBLE_BOOK_LIST = [{ id: 'john', title: 'John' }, { id: 'matthew-plain', title: 'Matthew' }];
    try {
      expect(translationTag('bible:matthew-plain:5:16')).toBe(' (NKJV)');
      expect(translationTag('bible:matthew-tsot:5:16')).toBe('');
      expect(passageReference(['bible:matthew-plain:5:3', 'bible:matthew-plain:5:5'])).toBe('Matthew 5:3-5 (NKJV)');
    } finally { delete g.BIBLE_BOOK_LIST; }
  });

  it('the Matthew Study Bible is named as itself, whatever Settings say (its words do not change with them)', () => {
    expect(passageReference(['study:matthew-5:3', 'study:matthew-5:5'])).toBe('Matthew 5:3-5 (Study Bible)');
    expect(passageReference(['study:matthew-5'])).toBe('Matthew 5 (Study Bible)');
  });

  it('a whole chapter (a page\'s own key) is named with its translation', () => {
    expect(passageReference(['bible:john:7'])).toBe('John 7 (NKJV)');
  });

  it('cp4: copied words are quoted once; words already one quotation are not quoted twice', () => {
    expect(quotedPassage('He who believes')).toBe('"He who believes"');
    expect(quotedPassage('"Fear not, little flock"')).toBe('"Fear not, little flock"');
    expect(quotedPassage('\u201CFear not\u201D')).toBe('\u201CFear not\u201D');
    expect(quotedPassage('"Come," He said, "and see"')).toBe('""Come," He said, "and see""');
    expect(quotedPassage('  ')).toBe('');
  });

  it('a sheet names its NKJV verse, or keeps the translation its reference already names', () => {
    expect(sheetReference('John 3:16')).toBe('John 3:16 (NKJV)');
    expect(sheetReference('John 14:6 (KJV)')).toBe('John 14:6 (KJV)');
    expect(sheetReference('Revelation 1:18 (HNV & CEB)')).toBe('Revelation 1:18 (HNV & CEB)');
    expect(sheetReference('John 16:13-15 (corrected version)')).toBe('John 16:13-15 (corrected version)');
    expect(sheetReference('Matthew 1:23 ("God with us")')).toBe('Matthew 1:23 ("God with us") (NKJV)');
    expect(sheetReference('')).toBe('');
  });
});

/* cp1 follow-up, Corbin: "It should always append the highlighted section name
   and range and detect what translation is currently selected in settings". */
describe('passageCopy — always ends with where the words are from', () => {
  it('a heading copied alone names its chapter and the Settings translation', () => {
    const body = document.createElement('div');
    body.className = 'chapter-body';
    body.setAttribute('data-copy-key', 'bible:john:7');
    body.innerHTML = '<div class="section-heading">Rivers of Living Water</div>';
    document.body.appendChild(body);
    const h = /** @type {Element} */ (body.firstElementChild);
    expect(/** @type {any} */ (passageCopy(range(h, 0, h, 1))).text).toBe('"Rivers of Living Water"\n\nJohn 7 (NKJV)');
  });

  it('a footnote sheet\'s verses keep their numbers apart ("19 For", not "19For") and name themselves', () => {
    const v = document.createElement('div');
    v.className = 'note-card-words';
    v.setAttribute('data-copy-ref', 'John 3:19-20 (NKJV)');
    v.innerHTML = '<span><span><sup class="verse-sup">19</sup>And this is the condemnation. </span><span><sup class="verse-sup">20</sup>For everyone practicing evil hates the light.</span></span>';
    document.body.appendChild(v);
    expect(/** @type {any} */ (passageCopy(range(v, 0, v, v.childNodes.length))).text)
      .toBe('"19 And this is the condemnation. 20 For everyone practicing evil hates the light."\n\nJohn 3:19-20 (NKJV)');
    // A sheet's one verse is named by its reference alone (cp4).
    const one = document.createElement('div');
    one.setAttribute('data-copy-ref', 'John 3:16 (NKJV)');
    one.innerHTML = '<span><sup class="verse-sup">16</sup>For God so loved the world</span>';
    document.body.appendChild(one);
    expect(/** @type {any} */ (passageCopy(range(one, 0, one, one.childNodes.length))).text)
      .toBe('"For God so loved the world"\n\nJohn 3:16 (NKJV)');
  });

  it('words copied off a sheet carry its edition apart from the place, one of two names or a corrected one too', () => {
    for (const [ref, place, translation] of [['Revelation 1:18 (HNV & CEB)', 'Revelation 1:18', 'HNV & CEB'], ['John 16:13-15 (corrected version)', 'John 16:13-15', 'corrected version']]) {
      const v = document.createElement('div');
      v.setAttribute('data-copy-ref', ref);
      v.textContent = 'I am alive forevermore.';
      document.body.appendChild(v);
      expect(/** @type {any} */ (passageCopy(range(v, 0, v, 1))).source).toMatchObject({ place, translation, citation: ref });
    }
  });

  it('a block whose entry cannot be named still carries its page\'s name', () => {
    const page = document.createElement('div');
    page.className = 'page-wrapper';
    page.setAttribute('data-copy-key', 'letter:the-wide-path');
    page.innerHTML = '<p data-hl-key="letter:unknown-card:3">Hear the Word of The Lord.</p>';
    document.body.appendChild(page);
    const p = /** @type {Element} */ (page.firstElementChild);
    expect(/** @type {any} */ (passageCopy(range(p, 0, p, 1))).text)
      .toBe('"Hear the Word of The Lord."\n\nhttps://www.thevolumesoftruth.com/The_Wide_Path');
  });

  it('a control\'s label inside a sheet is not the passage', () => {
    const v = document.createElement('div');
    v.setAttribute('data-copy-ref', 'John 3:16 (NKJV)');
    v.innerHTML = '<span>For God so loved the world</span><button>Go to John 3:16</button>';
    document.body.appendChild(v);
    expect(/** @type {any} */ (passageCopy(range(v, 0, v, v.childNodes.length))).text).toBe('"For God so loved the world"\n\nJohn 3:16 (NKJV)');
  });

  it('the reader\'s journal gets no page name even inside a named page', () => {
    const page = document.createElement('div');
    page.setAttribute('data-copy-key', 'letter:the-wide-path');
    page.innerHTML = '<p data-hl-key="journal:e1:b1">What I learned today</p>';
    document.body.appendChild(page);
    const p = /** @type {Element} */ (page.firstElementChild);
    const out = /** @type {any} */ (passageCopy(range(p, 0, p, 1)));
    expect(out.text).toBe('What I learned today');
    expect(out.isPublic).toBe(false);
  });
});

/* cp2 (Corbin 2026-09-27): a copy from the Volumes of Truth ends with the
   letter's name AND the closest link to it on thevolumesoftruth.com, so a
   reader pasting it never hunts for the link: the letter's page (or its
   section of a compilation page) and the copied words as a text fragment. */
describe('passageCopy — the link to the passage on thevolumesoftruth.com', () => {
  const SITE = 'https://www.thevolumesoftruth.com/';
  /** The link to the words themselves, as a copy has it with "Open at the words you copied" on. @param {any} out */
  const linkOf = (out) => out.source.siteAt;
  const ABORTION = {
    siteUrl: 'https://answersonlygodcangive.com/Thus_Says_The_Lord_Regarding_Abortion',
    paragraphs: [
      { align: 'justify', text: 'WOE TO THOSE WHO HARM THE LITTLE ONES!' },
      { align: 'justify', text: 'Therefore, thus says The Lord: The murder of the innocent leads to the death of the guilty.' },
      { align: 'right', text: '~ [From “Abortion: Murder of the Innocent” ~ Volume 2]' },
      { align: 'center', text: '✦' },
      { align: 'justify', text: 'Another passage from Pentecost.' },
      { align: 'right', text: '~ [From “Pentecost” ~ Volume 6]' },
    ],
  };
  beforeEach(() => {
    // These pin the quote itself: off by default, see below.
    g.StateStore = { get: () => ({ settings: { copyScripture: 'translation', translation: 'rnkjv', copyHighlight: true } }) };
    const base = g.findEntryContext;
    g.findEntryContext = (/** @type {string} */ id, /** @type {string} */ kind) => ({
      abortion: { kind: 'wtlb', screen: 'answers-entry', collection: 'Answers Only God Can Give', title: 'Thus Says The Lord Regarding Abortion', entry: ABORTION },
      'embracing-the-gift': { kind: 'holy-days', screen: 'holy-days-entry', collection: 'Regarding The Holy Days', title: 'Embracing The Gift', entry: { type: 'wtlb', sourceLabel: 'Words To Live By: Part One' } },
      'purity-ch1': { kind: 'study-letter', screen: 'bible-study-chapter', collection: 'Purity - Bible/Letter Study', title: 'Purity Part One: Purity is Important to God' },
    })[id] || base(id, kind);
  });
  /** @param {string} id @param {string[]} texts */
  function topic(id, texts) {
    const page = document.createElement('div');
    page.innerHTML = texts.map((t, i) => `<p data-hl-key="wtlb:${id}:${i}">${t}</p>`).join('');
    document.body.appendChild(page);
    return page;
  }

  it('a letter: its name, then its page quoting the first and last words; a cut word is whole, a footnote mark is never quoted', () => {
    const p = document.createElement('p');
    p.setAttribute('data-hl-key', 'letter:the-wide-path:4');
    p.innerHTML = 'Beloved, walk the narrow way.<span class="fn-ref">3</span> Few are they who find it.';
    document.body.appendChild(p);
    const out = /** @type {any} */ (passageCopy(range(/** @type {Node} */ (p.firstChild), 1, lastText(p), lastText(p).length)));
    expect(out.body).toBe('Beloved, walk the narrow way. Few are they who find it.');
    expect(out.reference).toBe('The Wide Path (Volume Two)');
    // "eloved," was copied until 12-23; "way. Few" runs across the site's "[3]".
    expect(linkOf(out)).toBe(SITE + 'The_Wide_Path#:~:text=Beloved%2C%20walk%20the%20narrow,they%20who%20find%20it%2E');
    expect(out.text).toBe('"' + out.body + '"\n\n' + linkOf(out));   // the whole address, so Discord links it (Corbin 12-21)
  });

  it('marks left alone past a footnote ("dunghill³...") are not quoted: the quote ends on words', () => {
    const c = document.createElement('div');
    c.setAttribute('data-hl-key', 'letter:the-wide-path:3');
    c.innerHTML = '<div class="poetry-line">He who raises the poor from the dust</div><div class="poetry-line">And lifts the needy out of the dunghill<span class="fn-ref">3</span>...</div>';
    document.body.appendChild(c);
    expect(linkOf(passageCopy(range(c, 0, c, c.childNodes.length))))
      .toBe(SITE + 'The_Wide_Path#:~:text=He%20who%20raises%20the,out%20of%20the%20dunghill');
  });

  it('the Bible has no page on the site: a verse keeps its reference alone', () => {
    const w = bibleChapter([[16, 'For God so loved the world']], 'john:3');
    const out = /** @type {any} */ (passageCopy(range(w, 0, w, w.childNodes.length)));
    expect(linkOf(out)).toBe('');
    expect(out.text).toBe('"For God so loved the world"\n\nJohn 3:16 (NKJV)');
  });

  it('a Holy Days entry taken from Words To Live By links to its section there', () => {
    const p = document.createElement('p');
    p.setAttribute('data-hl-key', 'wtlb:embracing-the-gift:0');
    p.textContent = 'Receive the gift.';
    document.body.appendChild(p);
    const out = /** @type {any} */ (passageCopy(range(p, 0, p, 1)));
    expect(out.reference).toBe('Embracing The Gift (Words To Live By: Part One)');
    expect(linkOf(out)).toBe(SITE + 'Words_To_Live_By:_Part_One#Embracing_The_Gift:~:text=Receive%20the%20gift%2E');
  });

  it('a Letter Study links its study\'s page; the Matthew Study Bible its page, which holds the PDF, quoting nothing', () => {
    const p = document.createElement('p');
    p.setAttribute('data-hl-key', 'letter:purity-ch1:2');
    p.textContent = 'Blessed are the pure in heart.';
    document.body.appendChild(p);
    expect(linkOf(passageCopy(range(p, 0, p, 1))))
      .toBe(SITE + 'Purity_-_Bible/Letter_Study#:~:text=Blessed%20are%20the%20pure%20in%20heart%2E');
    document.body.innerHTML = '';
    const w = document.createElement('div');
    w.innerHTML = '<span class="verse-num">3</span><span data-hl-key="study:matthew-5:3">Blessed are the poor in spirit</span>';
    document.body.appendChild(w);
    expect(linkOf(passageCopy(range(w, 0, w, w.childNodes.length))))
      .toBe(SITE + 'The_Volumes_of_Truth_New_Testament_Study_Bible_-_The_Book_of_Matthew');
  });

  it('an Answers passage names the letter it is from and links there, never quoting its source line', () => {
    const page = topic('abortion', ABORTION.paragraphs.map((p) => p.text));
    const out = /** @type {any} */ (passageCopy(range(page, 1, page, 3)));
    expect(out.reference).toBe('Abortion: Murder of the Innocent (Volume Two)');
    expect(linkOf(out)).toBe(SITE + 'Abortion:_Murder_of_the_Innocent#:~:text=Therefore%2C%20thus%20says%20The,death%20of%20the%20guilty%2E');
  });

  it('words across Answers passages name the topic and link its own page', () => {
    const page = topic('abortion', ABORTION.paragraphs.map((p) => p.text));
    const out = /** @type {any} */ (passageCopy(range(page, 1, page, 5)));
    expect(out.reference).toBe('Thus Says The Lord Regarding Abortion (Answers Only God Can Give)');
    expect(linkOf(out)).toBe('https://answersonlygodcangive.com/Thus_Says_The_Lord_Regarding_Abortion#:~:text=Therefore%2C%20thus%20says%20The,Another%20passage%20from%20Pentecost%2E');
  });

  it('an Answers excerpt in marks of its own, chosen with its source line or the next one, gets no second pair', () => {
    const page = topic('abortion', ABORTION.paragraphs.map((p, i) => (p.align === 'justify' && i ? '"' + p.text + '"' : p.text)));
    const text = (/** @type {number} */ a, /** @type {number} */ z) => /** @type {any} */ (passageCopy(range(page, a, page, z))).text.split('\n\nhttps://')[0];
    expect(text(1, 3)).toBe('"' + ABORTION.paragraphs[1].text + '"\n\n~ [From “Abortion: Murder of the Innocent” ~ Volume 2]');
    expect(text(1, 6)).not.toMatch(/""/);
  });

  /* answers-14, -15 (12-24): nine source lines name less than the website does, and fifteen stand in its other form; the
     words above the latter were copied as the next passage's letter, with a link to it. */
  it('an Answers passage the site credits in fuller words, to a whole page, or in its other form', () => {
    const base = g.findEntryContext;
    const paragraphs = [
      { align: 'justify', text: 'Obey Me, and live.' },
      { align: 'right', text: '~ [From “Obey God” ~ Volume 4]', site: 'Addendum to “Obey God”' },
      { align: 'justify', text: 'Blessed are those who serve Me.' },
      { align: 'right', text: '~ [From “Blessed Are Those Who Serve Me” ~ The Blessed]', site: 'The Blessed' },
      { align: 'justify', text: 'Why do you suppress that which is revealed?' },
      { align: 'center', text: '**From:** Poured Out' },
      { align: 'justify', text: 'You must be born again.' },
      { align: 'right', text: '~ [From “Born Again” ~ Volume 3]' },
    ];
    const entry = { siteUrl: 'https://answersonlygodcangive.com/A_Topic', paragraphs };
    g.findEntryContext = (/** @type {string} */ id, /** @type {string} */ kind) => (id === 'credited' ? { kind: 'wtlb', screen: 'answers-entry', collection: 'Answers Only God Can Give', title: 'A Topic', entry } : base(id, kind));
    const page = topic('credited', paragraphs.map((p) => p.text));
    const copied = (/** @type {number} */ i) => { const out = /** @type {any} */ (passageCopy(range(page.children[i], 0, page.children[i], 1))); return [out.reference, out.source.siteLink]; };
    expect(copied(0)).toEqual(['Addendum to “Obey God” (Volume Four)', SITE + 'Obey_God']);
    expect(copied(2)).toEqual(['A Topic (Answers Only God Can Give)', entry.siteUrl]);
    expect(copied(4)).toEqual(['A Topic (Answers Only God Can Give)', entry.siteUrl]);
    expect(copied(6)).toEqual(['Born Again (Volume Three)', SITE + 'Born_Again']);
  });

  it('a heading or title outside the paragraphs links its letter', () => {
    const page = document.createElement('div');
    page.setAttribute('data-copy-key', 'letter:the-wide-path');
    page.innerHTML = '<h1 class="letter-title">The Wide Path</h1>';
    document.body.appendChild(page);
    const h = /** @type {Element} */ (page.firstElementChild);
    const out = /** @type {any} */ (passageCopy(range(h, 0, h, 1)));
    expect(out.text).toBe('"The Wide Path"\n\nhttps://www.thevolumesoftruth.com/The_Wide_Path#:~:text=The%20Wide%20Path');
  });

  it('cp3: by default the link names the letter alone (a compilation entry, its section); the setting adds the words', () => {
    g.StateStore = { get: () => ({ settings: { copyScripture: 'translation', translation: 'rnkjv' } }) };
    const p = document.createElement('p');
    p.setAttribute('data-hl-key', 'letter:the-wide-path:4');
    p.textContent = 'Beloved, walk the narrow way.';
    document.body.appendChild(p);
    const r = range(/** @type {Node} */ (p.firstChild), 0, /** @type {Node} */ (p.firstChild), 29);
    const link = () => /** @type {any} */ (passageCopy(r)).text.split('\n').pop();
    expect(link()).toBe(SITE + 'The_Wide_Path');
    g.StateStore = { get: () => ({ settings: { translation: 'rnkjv', linkHighlight: true } }) };
    expect(link(), 'a share\'s own setting').toBe(SITE + 'The_Wide_Path');
    g.StateStore = { get: () => ({ settings: { translation: 'rnkjv', copyHighlight: true } }) };
    expect(link()).toBe(SITE + 'The_Wide_Path#:~:text=Beloved%2C%20walk%20the%20narrow%20way%2E');
  });

  it('the reader\'s journal never gets a link', () => {
    const p = document.createElement('p');
    p.setAttribute('data-hl-key', 'journal:e1:b1');
    p.textContent = 'What I learned today';
    document.body.appendChild(p);
    expect(/** @type {any} */ (passageCopy(range(p, 0, p, 1)))).toMatchObject({ source: null, text: 'What I learned today' });
  });
});
/* tests-9 item 13: the branches the first three suites never took — an empty
   key, a bare book, a study key that names no chapter, a sheet with no
   translation of its own, a page with no link, and the quote's cut words. */
describe('tests-9 item 13 — the uncovered branches', () => {
  it('labels: a non-study pair falls through, and study books that differ name the first', () => {
    expect(passageLabel('bible:john:3:16', 'letter:the-wide-path:1')).toBe('John 3:16');
    expect(passageLabel('study:matthew-5:3', 'study:john-3:16')).toBe('Matthew 5:3');
  });

  it('translationTag: an empty key claims nothing; a settings read of nothing still cites NKJV', () => {
    expect(translationTag('')).toBe('');
    expect(translationTag(/** @type {any} */ (null))).toBe('');
    g.StateStore = { get: () => null };
    expect(translationTag('bible:john:3:16')).toBe(' (NKJV)');
  });

  it('translationTag: an empty data-translation on the page leaves the Settings edition', () => {
    const host = document.createElement('div');
    host.setAttribute('data-translation', '');
    document.body.appendChild(host);
    const w = bibleChapter([[16, 'For God so loved the world.']], 'john:3');
    host.appendChild(w);
    expect(translationTag('bible:john:3:16')).toBe(' (NKJV)');
  });

  it('translationTag: no options list, or an unknown edition, cites NKJV', () => {
    delete g.TRANSLATION_OPTIONS;
    expect(translationTag('bible:john:3:16')).toBe(' (NKJV)');
    g.TRANSLATION_OPTIONS = [{ id: 'nkjv', label: 'NKJV' }, { id: 'rnkjv', label: 'NKJV-R', base: 'nkjv' }, { id: 'kjv', label: 'KJV' }];
    g.StateStore = { get: () => ({ settings: { translation: 'xyz' } }) };
    expect(translationTag('bible:john:3:16')).toBe(' (NKJV)');
  });

  it('passageReference: an empty list, a bare book, and study keys that name no chapter', () => {
    expect(passageReference([])).toBe('');
    expect(passageReference(['bible:john'])).toBe('');
    expect(passageReference(['study:'])).toBe('');
    expect(passageReference(['study:foo'])).toBe('');
  });

  it('passageReference: with no entry context, a letter names nothing', () => {
    delete g.findEntryContext;
    expect(passageReference(['letter:the-wide-path:0'])).toBe('');
  });

  it('answersOrigin: an entry without paragraphs, and keys with no passage number, name the topic', () => {
    const base = g.findEntryContext;
    const topic = { kind: 'wtlb', screen: 'answers-entry', collection: 'Answers Only God Can Give', title: 'Thus Says The Lord Regarding Abortion', entry: { siteUrl: 'https://answersonlygodcangive.com/Thus_Says_The_Lord_Regarding_Abortion', paragraphs: [{ text: 'WOE TO THOSE WHO HARM THE LITTLE ONES!' }, { text: '~ [From “Abortion: Murder of the Innocent” ~ Volume 2]' }] } };
    g.findEntryContext = (/** @type {string} */ id, /** @type {string} */ kind) => id === 'abortion' ? topic : base(id, kind);
    expect(passageReference(['wtlb:abortion'])).toBe('Thus Says The Lord Regarding Abortion (Answers Only God Can Give)');
    g.findEntryContext = (/** @type {string} */ id, /** @type {string} */ kind) => id === 'abortion' ? { ...topic, entry: {} } : base(id, kind);
    expect(passageReference(['wtlb:abortion:0'])).toBe('Thus Says The Lord Regarding Abortion (Answers Only God Can Give)');
  });

  it('declaredOrigin: a bare reference names itself, with no translation', () => {
    const v = document.createElement('div');
    v.setAttribute('data-copy-ref', 'John 3:16');
    v.textContent = 'For God so loved the world';
    document.body.appendChild(v);
    expect(/** @type {any} */ (passageCopy(range(v, 0, v, 1))).text).toBe('"For God so loved the world"\n\nJohn 3:16');
  });

  it('declaredOrigin: an empty key and a journal key name nothing', () => {
    const empty = document.createElement('div');
    empty.setAttribute('data-copy-key', '');
    empty.textContent = 'Some words';
    document.body.appendChild(empty);
    expect(passageCopy(range(empty, 0, empty, 1))).toBeNull();
    const journal = document.createElement('div');
    journal.setAttribute('data-copy-key', 'journal:abc');
    journal.textContent = 'My note';
    document.body.appendChild(journal);
    expect(passageCopy(range(journal, 0, journal, 1))).toBeNull();
  });

  it('a range inside one text node still finds its sheet; a detached range finds nothing', () => {
    const v = document.createElement('div');
    v.setAttribute('data-copy-ref', 'John 3:16 (NKJV)');
    v.textContent = 'For God so loved the world';
    document.body.appendChild(v);
    const t = /** @type {Text} */ (v.firstChild);
    expect(/** @type {any} */ (passageCopy(range(t, 0, t, 10))).text).toBe('"For God so"\n\nJohn 3:16 (NKJV)');
    const stray = document.createTextNode('detached words');
    const r = document.createRange();
    r.setStart(stray, 0);
    r.setEnd(stray, 8);
    expect(passageCopy(r)).toBeNull();
  });

  it('hostKey: an empty key on the page reads as no key', () => {
    const outer = document.createElement('div');
    outer.setAttribute('data-copy-key', '');
    const middle = document.createElement('div');
    middle.setAttribute('data-copy-ref', 'John 3:16 (NKJV)');
    const p = document.createElement('p');
    p.textContent = 'For God so loved the world';
    middle.appendChild(p);
    outer.appendChild(middle);
    document.body.appendChild(outer);
    const t = /** @type {Text} */ (p.firstChild);
    expect(/** @type {any} */ (passageCopy(range(t, 0, t, t.length))).text).toBe('"For God so loved the world"\n\nJohn 3:16 (NKJV)');
  });

  it('passageSourceFor: nothing in, nothing out', () => {
    expect(passageSourceFor(/** @type {any} */ (undefined))).toBeNull();
    expect(passageSourceFor([])).toBeNull();
    expect(passageSourceFor([''])).toBeNull();
  });

  it('passageSourceFor: each link comes plain and at the words themselves', () => {
    const src = (/** @type {any[]} */ ...a) => /** @type {any} */ (passageSourceFor(.../** @type {[any]} */ (a)));
    const site = 'https://www.thevolumesoftruth.com/The_Wide_Path', app = 'https://votreader.github.io/app/the-wide-path?p=letter:the-wide-path:3';
    expect(src(['letter:the-wide-path:3'], [['Beloved']], undefined, wordsPicked(10, ['Beloved'])))
      .toMatchObject({ siteLink: site, siteAt: site + '#:~:text=Beloved', appLink: app, appAt: app + '&r=10-7-' + sum('Beloved') });
    expect(src(['letter:the-wide-path:3', 'letter:the-wide-path:4'], undefined, undefined, wordsPicked(10, ['Beloved', 'walk'], { endKey: 'letter:the-wide-path:4' })).appAt)
      .toBe(app + '&r=10-4-' + sum('Beloved') + '-' + sum('walk') + '&e=letter:the-wide-path:4');
    for (const none of [src(['letter:the-wide-path:3']), src(['letter:the-wide-path'], undefined, undefined, null)]) expect([none.siteAt || '', none.appAt]).toEqual(['', '']);
  });

  it('markSource: a saved mark sends its words in the app link, a verse\'s with the Bible they were marked in', () => {
    const seg = (/** @type {string} */ key, /** @type {number} */ start, /** @type {string} */ text, more = {}) => ({ key, ann: { start, end: start + text.length, text, ...more } });
    const at = (/** @type {string[]} */ keys, /** @type {string} */ words, /** @type {any[]} */ segs = undefined) => /** @type {any} */ (markSource(keys, words, segs)).appAt.split('&').slice(1).join('&');
    const w = 'letter:the-wide-path:';
    expect(at([w + 3], 'picked words', [seg(w + 3, 10, 'picked words')])).toBe('r=10-11-' + sum('picked words'));
    expect(at([w + 3, w + 4], 'picked … words', [seg(w + 3, 10, 'picked'), seg(w + 4, 0, 'words')])).toBe('r=10-5-' + sum('picked') + '-' + sum('words') + '&e=' + w + 4);
    // offsets that no longer span the kept words, and a mark nobody has: the block alone
    expect(at([w + 3, w + 4], 'picked … words', [seg(w + 3, 10, 'picked'), { key: w + 4, ann: { start: 0, end: 3, text: 'words' } }])).toBe('');
    expect(at([w + 3], 'picked words', [{ key: w + 3, ann: { start: 10, end: 15, text: 'picked words' } }])).toBe('');
    expect(at([w + 3], 'picked words')).toBe('');
    const v = 'bible:john:3:16';
    expect(at([v], 'so loved', [seg(v, 4, 'so loved', { bible: 'kjv' })])).toBe('r=4-7-' + sum('so loved') + '&t=kjv');
    expect(at([v], 'so loved', [seg(v, 4, 'so loved', { bible: 'nkjv' })])).toBe('r=4-7-' + sum('so loved'));
    expect(at([v], 'so loved', [seg(v, 4, 'so loved')]), 'made before marks kept their Bible: they might be other words in his').toBe('');
  });

  it('pageOnScreen: the page on screen, or nothing when there is none', () => {
    expect(pageOnScreen()).toBeNull();
    const page = document.createElement('div');
    page.setAttribute('data-copy-key', 'letter:the-wide-path');
    page.innerHTML = '<p data-hl-key="letter:the-wide-path:0">Beloved</p>';
    document.body.appendChild(page);
    expect(pageOnScreen()).toMatchObject({ link: 'https://www.thevolumesoftruth.com/The_Wide_Path', reference: 'The Wide Path (Volume Two)',
      source: { kind: 'letter', title: 'The Wide Path', siteLink: 'https://www.thevolumesoftruth.com/The_Wide_Path', appLink: 'https://votreader.github.io/app/the-wide-path?p=letter:the-wide-path:0' } });
    // A Bible chapter has no page on the site, and can still be shared: the app opens on it.
    page.setAttribute('data-copy-key', 'bible:john:3');
    page.innerHTML = '<p data-hl-key="bible:john:3:1">There was a man</p>';
    expect(pageOnScreen()).toMatchObject({ link: '', source: { kind: 'scripture', title: 'John 3', appLink: 'https://votreader.github.io/app/john-3?p=bible:john:3:1' } });
    // A page that declares an empty key links nowhere.
    page.remove();
    const blank = document.createElement('div');
    blank.setAttribute('data-copy-key', '');
    document.body.appendChild(blank);
    expect(pageOnScreen()).toBeNull();
  });

  it('quoteLines: a comment is not a word, and plainText skips it too', () => {
    const p = document.createElement('p');
    p.setAttribute('data-hl-key', 'letter:the-wide-path:4');
    p.innerHTML = 'Beloved, <!-- a note --> walk the narrow way.';
    document.body.appendChild(p);
    const out = /** @type {any} */ (passageCopy(range(p, 0, p, p.childNodes.length)));
    expect(out.body).toBe('Beloved, walk the narrow way.');
    expect(out.source.siteAt).toBe('https://www.thevolumesoftruth.com/The_Wide_Path#:~:text=Beloved%2C%20walk%20the%20narrow%20way%2E');
  });

  it('quoteLines: a word cut in two at the end is whole in the words and in the quote', () => {
    const p = document.createElement('p');
    p.setAttribute('data-hl-key', 'letter:the-wide-path:4');
    p.textContent = 'Beloved, walk the narrow way.';
    document.body.appendChild(p);
    const t = /** @type {Text} */ (p.firstChild);
    const out = /** @type {any} */ (passageCopy(range(t, 0, t, 20)));
    expect(out.body).toBe('Beloved, walk the narrow');
    expect(out.source.siteAt).toBe('https://www.thevolumesoftruth.com/The_Wide_Path#:~:text=Beloved%2C%20walk%20the%20narrow');
  });

  it('plainText: an empty verse number adds nothing', () => {
    const p = document.createElement('p');
    p.setAttribute('data-hl-key', 'letter:the-wide-path:5');
    p.innerHTML = '<span class="verse-num"></span>Hear the Word.';
    document.body.appendChild(p);
    expect(/** @type {any} */ (passageCopy(range(p, 0, p, p.childNodes.length))).text).toBe('"Hear the Word."\n\nhttps://www.thevolumesoftruth.com/The_Wide_Path');
  });

  it('passageCopy: no selection, and a selection that only touches a boundary, copy nothing', () => {
    expect(passageCopy(/** @type {any} */ (null))).toBeNull();
    const r = document.createRange();
    r.setStart(document.body, 0);
    r.setEnd(document.body, 0);
    expect(passageCopy(r)).toBeNull();
    // Two letter paragraphs, no verse number between them: a range from the
    // end of one to the start of the next only touches the boundary.
    const body = document.createElement('div');
    body.innerHTML = '<p data-hl-key="letter:the-wide-path:0">Hear the Word of The Lord.</p><p data-hl-key="letter:the-wide-path:1">Therefore, turn from this.</p>';
    document.body.appendChild(body);
    const ps = body.querySelectorAll('p');
    const start = /** @type {Text} */ (ps[0].firstChild);
    // The range ends at the second paragraph's very start, not its first
    // character: the clip inside it is empty, so it is skipped, not copied.
    expect(passageCopy(range(start, start.length, ps[1], 0))).toBeNull();
  });

  it('a block of chrome alone copies nothing; a block with no key keeps its words alone', () => {
    const chrome = document.createElement('p');
    chrome.setAttribute('data-hl-key', 'letter:the-wide-path:9');
    chrome.innerHTML = '<span class="fn-ref">3</span>';
    document.body.appendChild(chrome);
    expect(passageCopy(range(chrome, 0, chrome, 1))).toBeNull();
    const keyless = document.createElement('p');
    keyless.setAttribute('data-hl-key', '');
    keyless.textContent = 'Words here';
    document.body.appendChild(keyless);
    const out = /** @type {any} */ (passageCopy(range(keyless, 0, keyless, 1)));
    expect(out.text).toBe('Words here');
    expect(out.keys).toEqual(['']);
    expect(out.isPublic).toBe(false);
  });

  it('a heading on a letter page links the page, or its own words there', () => {
    const page = document.createElement('div');
    page.setAttribute('data-copy-key', 'letter:the-wide-path');
    page.innerHTML = '<h1 class="letter-title">The Wide Path</h1>';
    document.body.appendChild(page);
    const h = /** @type {Element} */ (page.firstElementChild);
    const out = /** @type {any} */ (passageCopy(range(h, 0, h, 1)));
    const site = 'https://www.thevolumesoftruth.com/The_Wide_Path';
    expect(out.source).toMatchObject({ siteLink: site, siteAt: site + '#:~:text=The%20Wide%20Path' });
  });

  it('a gutter number with no digits numbers nothing', () => {
    bibleChapter([[37, V37], [38, V38]]);
    /** @type {Element} */ (document.querySelector('#v-37 .verse-num')).textContent = '';
    const start = /** @type {Node} */ (block('bible:john:7:37').firstChild);
    const end = lastText(block('bible:john:7:38'));
    const out = /** @type {any} */ (passageCopy(range(start, 0, end, end.length)));
    expect(out.text).toBe(`"${V37}\n38 ${V38}"\n\nJohn 7:37-38 (NKJV)`);
  });

  it('a block whose entry cannot be named, on no named page, keeps its words alone', () => {
    const p = document.createElement('p');
    p.setAttribute('data-hl-key', 'letter:unknown-card:3');
    p.textContent = 'Hear.';
    document.body.appendChild(p);
    const out = /** @type {any} */ (passageCopy(range(p, 0, p, 1)));
    expect(out.reference).toBe('');
    expect(out.text).toBe('Hear.');
  });
});

