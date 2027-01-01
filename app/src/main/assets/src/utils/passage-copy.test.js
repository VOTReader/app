/* passage-copy (cp1) — what a copied passage says and where it is from.
   A reader copied John 7:37-39 and pasted "37On the last day, ..." with no
   reference, then typed "John 7:37-39" by hand. These pin the shape a copy
   takes on every reading surface: a verse per line, its number and a space,
   footnote digits and icons left out, and the reference on the last line. */
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { passageCopy, passageReference, passageSourceFor, translationTag, pageEdition, markedWords, markSource, mendedWords } from './passage-copy.js';
import { readingBlocksIn } from './reading-range.js';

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

  it('the reader\'s own journal: the words alone, and not public (the browser keeps its own copy)', () => {
    const p = document.createElement('p');
    p.setAttribute('data-hl-key', 'journal:e1:b1');
    p.textContent = 'What I learned today';
    document.body.appendChild(p);
    const out = /** @type {any} */ (passageCopy(range(p, 0, p, 1)));
    expect(out.text).toBe('What I learned today');
    expect(out.isPublic).toBe(false);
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
  it('the translation is the reader\'s, read from Settings at the copy; unknown settings claim nothing', () => {
    expect(translationTag('bible:john:3:16')).toBe(' (NKJV)');
    g.StateStore = { get: () => ({ settings: { copyScripture: 'translation', translation: 'kjv' } }) };
    expect(translationTag('bible:john:3:16')).toBe(' (KJV)');
    expect(translationTag('letter:x:1')).toBe('');
    delete g.StateStore;
    expect(translationTag('bible:john:3:16')).toBe('');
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

  it('a mark that kept the Bible it was made in goes out under that name, whatever he reads in now', () => {
    g.TRANSLATION_OPTIONS.push({ id: 'web', label: 'WEB' });
    g.StateStore = { get: () => ({ settings: { translation: 'kjv' } }) };
    const named = (/** @type {any[]} */ ...anns) => /** @type {any} */ (markSource(['bible:john:3:17', 'bible:john:3:18'], 'some words', anns.map((ann) => ({ key: '', ann })))).translation;
    expect(named({ bible: 'web' }, { bible: 'web' })).toBe('WEB');
    expect(named({ bible: 'web' }, { whole: 'web' }), 'a part of one verse, the next one whole').toBe('WEB');
    expect(named({ bible: 'rnkjv' })).toBe('NKJV');
    for (const none of [[], [{ whole: 1 }], [{ bible: 'gone' }], [{ bible: 'web' }, { bible: 'kjv' }]]) expect(named(...none), JSON.stringify(none)).toBe('');
  });

  it('the Matthew Study Bible is named as itself, whatever Settings say (its words do not change with them)', () => {
    expect(passageReference(['study:matthew-5:3', 'study:matthew-5:5'])).toBe('Matthew 5:3-5 (Study Bible)');
    expect(passageReference(['study:matthew-5'])).toBe('Matthew 5 (Study Bible)');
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

  it('the reader\'s journal never gets a link', () => {
    const p = document.createElement('p');
    p.setAttribute('data-hl-key', 'journal:e1:b1');
    p.textContent = 'What I learned today';
    document.body.appendChild(p);
    expect(/** @type {any} */ (passageCopy(range(p, 0, p, 1)))).toMatchObject({ source: null, text: 'What I learned today' });
  });
});

