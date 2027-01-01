// @vitest-environment node
// @ts-nocheck — reads the shipped data files
/* The words he reads are the right ones: the Bibles as their publishers print them, on the verse numbers the app uses; the
   restored Name; the studies as their books and the website have them; and the bundles the app loads, value for value.
   Which verses a Bible must have is tools/validate-schemas.js's; that every link opens is tools/corpus-links.test.js's. */
import { describe, it, expect } from 'vitest';
import { existsSync, readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { inTheApp } from '../../../../../../tools/translation-lines.js';
import { BIBLE_BOOKS } from './canon-books.js';
import { NEW_TESTAMENT } from './plan-builder.js';
import { votNoteVolLabel } from './vot-note-label.js';
import { segmentsReadText } from '../utils/segment-dom-text.js';

const HERE = dirname(fileURLToPath(import.meta.url));
const text = (file) => readFileSync(resolve(HERE, file), 'utf8');
/** What a data file puts on the page, by name. */
const run = (code) => { const box = {}; box.window = box; runInNewContext(code, box); delete box.window; return box; };
const ran = new Map(), load = (file) => ran.get(file) || ran.set(file, run(text(file))).get(file);
const { BOOKS } = load('books.js'), { MATTHEW_PLAIN } = load('matthew-plain.js'), { MATTHEW } = load('matthew.js'), { MATTHEW_NKJV } = load('matthew-nkjv.js'), { BIBLE_STUDIES: STUDIES } = load('bible-studies.js');
const edition = (code) => { const s = text('bible-' + code + '.js'); return JSON.parse(s.slice(s.indexOf('= {') + 2, s.lastIndexOf('}') + 1)); };
/** "john 3:16" in a loaded Bible. */
const verse = (bible, ref) => { const [, b, c, n] = /^(\S+) (\d+):(\d+)$/.exec(ref); return ((bible[b]?.[c] || []).find((v) => v.n === +n) || {}).text; };
const each = function* (bible) { for (const [b, chapters] of Object.entries(bible)) for (const [c, verses] of Object.entries(chapters)) for (const v of verses) yield [`${b} ${c}:${v.n}`, v.text]; };
const nkjv = (ref) => { const [, b, c, n] = /^(\S+) (\d+):(\d+)$/.exec(ref); return (b === 'matthew-plain' ? MATTHEW_PLAIN : BOOKS[b]).chapters.find((x) => x.num === +c).sections.flatMap((s) => s.verses).find((v) => v.n === +n)?.text; };

describe('the Bibles', () => {
  it('the app\'s own table of books is the Bible it ships: 66 books, 1,189 chapters, each numbered from 1', () => {
    expect(BIBLE_BOOKS.length).toBe(66);
    expect(BIBLE_BOOKS.reduce((sum, b) => sum + Number(b[2]), 0)).toBe(1189);
    for (const [id, , n] of BIBLE_BOOKS) expect((id === 'matthew-plain' ? MATTHEW_PLAIN : BOOKS[id]).chapters.map((c) => c.num), id).toEqual(Array.from({ length: n }, (_, i) => i + 1));
  });

  /** What no verse may hold: markup, a typewriter's marks, a lost or a doubled space, two marks where one belongs. */
  const SLIPS = {
    net: /[<>{}|\\^~_+@#*`¶–]|\(\d+:\d+[a-z]?\)|"|'|--|[.,;:?!][’”]?[’”]\p{L}|[.,;:?!][“‘]|\d\p{L}|[a-z][A-Z]|[a-z][.,;:!?][A-Za-z]|\s{2}|^\s|\s$| [,;:.!?)\]]|([,;:])\1|[,;]\.(?!\.)/u,
    rvr: /[<>=|\\[\]{}*_#@~^`\d]|[a-záéíóúüñ][A-ZÁÉÍÓÚÑ]|\s{2}|^\s|\s$| [,;:.!?)]|([,;:])\1/u,
  };
  it.each([
    ['net', { 'john 3:16': 'For this is the way God loved the world: He gave his one and only Son, so that everyone who believes in him will not perish but have eternal life.',
      'psalms 23:1': 'A psalm of David. The LORD is my shepherd, I lack nothing.',
      // where the NET divides elsewhere, the KJV's numbers
      '2corinthians 13:13': 'All the saints greet you.', '2corinthians 13:14': /^The grace of the Lord Jesus Christ/, 'revelation 12:18': undefined, 'revelation 13:1': /^And the dragon stood on the sand of the seashore\. Then I saw a beast/,
      // what its source had wrong
      'ezra 2:68': /leaders offered/, 'zechariah 1:18': /^Once again I looked/ }],
    ['ebr', { 'psalms 23:1': 'A Melody of David. Yahweh, is my shepherd—I shall not want:', 'genesis 1:3': 'And God said—Light, be. And light was.',
      'genesis 11:9': /Babel \[=“Confusion”\]; because/, 'genesis 24:21': /had prospered his way, or not\./ }],
    ['gnv', { 'genesis 1:1': 'In the beginning God created the heauen and the earth.', 'psalms 23:1': 'A Psalme of David. The Lord is my shepheard, I shall not want.',
      'songofsolomon 1:1': 'An excellent song which was Salomons.', 'numbers 13:1': 'And the Lord spake vnto Moses, saying,', '1samuel 20:42': /Ionathan went into the citie\.$/, 'job 39:1': /^Knowest thou the time when the wilde goates/,
      'job 41:1': /^Canst thou drawe out Liuiathan/, 'ecclesiastes 5:1': /^Take heede to thy foote/, 'daniel 4:1': /^Nebuchad-nezzar King vnto all people/, 'hosea 14:1': /^O Israel, returne/, 'psalms 75:1': /committed to Asaph\./ }],
    ['rvr', { 'john 3:16': 'Porque de tal manera amó Dios al mundo, que ha dado a su Hijo unigénito, para que todo aquel que en él cree, no se pierda, mas tenga vida eterna.', 'psalms 23:1': 'Jehová es mi pastor; nada me faltará.',
      'psalms 3:2': 'Muchos son los que dicen de mí: No hay para él salvación en Dios. Selah', 'matthew-plain 1:1': /^Libro de la genealogía de Jesucristo, hijo de David, hijo de Abraham\.$/,
      'psalms 47:9': /Abraham; Porque de Dios son los escudos de la tierra; Él es muy exaltado\.$/, 'psalms 47:10': undefined, '3john 1:14': /cara a cara\. La paz sea contigo\./, '3john 1:15': undefined,
      'genesis 11:2': /se establecieron allí/, '2chronicles 31:14': /el levita Coré/ }],
  ].filter(([code]) => inTheApp(code)))('%s: the verses he looks up first, at the numbers the app uses, and no slip of its source in any', (code, said) => {
    const bible = edition(code);
    for (const [ref, words] of Object.entries(said)) words instanceof RegExp ? expect(verse(bible, ref), ref).toMatch(words) : expect(verse(bible, ref), ref).toBe(words);
    expect(bible.matthew, 'that name is the Study Bible\'s').toBeUndefined();
    expect([...each(bible)].filter(([, t]) => (SLIPS[code] || SLIPS.net).test(t)).map(([ref, t]) => ref + ' ' + t.slice(0, 80))).toEqual([]);
  });
});

/* bible-rnkjv.js and bible-rkjv.js hold only the verses the Name changes (tools/gen-restored-nt.mjs); every other verse is the NKJV's or the KJV's.
   The title, as Corbin ruled 2026-07-20: printed "the Christ" is HaMashiach, every other Christ is Mashiach. */
describe.skipIf(!inTheApp('rnkjv', 'rkjv'))('the restored Name', () => {
  const R = edition('rnkjv'), K = edition('rkjv'), kjv = edition('kjv'), NT = new Set(NEW_TESTAMENT);

  it('stands in New Testament verses alone, each of them there in its Bible and changed', () => {
    for (const [name, map, source, count] of [['rnkjv', R, nkjv, 1212], ['rkjv', K, (ref) => verse(kjv, ref), 1217]]) {
      const all = [...each(map)];
      expect(all.length, name).toBe(count);
      expect(all.filter(([ref, t]) => !NT.has(ref.split(' ')[0]) || !source(ref) || source(ref) === t).map(([ref]) => ref), name).toEqual([]);
    }
  });
  it('leaves no "Jesus" or "Christ" behind in them, and no "the HaMashiach"', () => {
    for (const map of [R, K]) {
      const wrong = [...each(map)].filter(([, t]) => /Jesus|JESUS|Christ|\bchrists?\b|Messias|Messiah/.test(t.replace(/Bar[-–][Jj]esus\b|[Aa]ntichrists?\b|Christians?\b|false [Mm]essiahs\b/g, ''))
        || /\b(the|a|an|very|same|one|no|his|my|thy|your|our|their)\s+HaMashiach\b/i.test(t));
      expect(wrong).toEqual([]);
    }
  });
  it.each([
    [R, 'matthew-plain 1:1', 'The book of the genealogy of YahuShua HaMashiach, the Son of David, the Son of Abraham:'], [R, 'matthew-plain 1:21', 'call His name YAHUSHUA'], [K, 'matthew-plain 1:21', 'call his name YAHUSHUA'],
    [R, 'john 19:19', 'YAHUSHUA OF NAZARETH'], [R, 'matthew-plain 16:16', 'You are HaMashiach, the Son of the living God'], [K, 'matthew-plain 16:16', 'Thou art HaMashiach'], [K, 'john 7:26', 'the very Mashiach'], [K, 'john 1:25', 'not that Mashiach'],
    [R, 'matthew-plain 26:68', 'Prophesy to us, Mashiach!'], [R, 'luke 23:2', 'is Mashiach, a King'], [R, 'luke 2:11', 'is Mashiach the Lord'], [R, 'romans 6:8', 'with Mashiach'], [R, '1corinthians 15:3', 'Mashiach died'],
    [R, 'acts 4:26', 'His Mashiach'], [R, 'john 1:41', 'the Anointed'], [K, 'john 1:41', 'being interpreted, the Anointed'], [R, 'acts 2:36', 'both Lord and Mashiach'], [R, 'matthew-plain 27:17', 'YahuShua who is called Mashiach'],
    [K, 'acts 7:45', 'with Joshua into'], [K, 'hebrews 4:8', 'if Joshua had'], [R, 'matthew-plain 24:24', 'false messiahs'], [R, '1john 2:22', 'antichrist'], [R, 'romans 8:39', 'YahuShua HaMashiach our Lord'],
  ])('a verse as it was settled: %#', (map, ref, words) => { expect(verse(map, ref), ref).toContain(words); });
});

/* "The Volumes of Truth New Testament Study Bible", against its PDF (2026-12-25). */
describe('the Matthew Study Bible says what its book says', () => {
  const notes = MATTHEW.chapters.flatMap((c) => c.votNotes || []), chapter = (n) => MATTHEW.chapters[n - 1];
  const plain = (s) => s.replace(/(^|\s)\d+\. /g, '$1').replace(/\s+/g, ' ').trim();

  it('its introduction, the lines of its notes, a word the page breaks, and Timothy\'s own remark', () => {
    expect([MATTHEW.preface.title, MATTHEW.recordings.length]).toEqual(['The Volumes of Truth New Testament Study Bible', 2]);
    expect(notes.reduce((n, x) => n + ((x.excerpt || '') + (x.remark || '')).split('\n').length - 1, 0), 'line breaks').toBe(135);
    expect([...MATTHEW.chapters.flatMap((c) => c.verses.map((v) => v.text)), ...notes.map((n) => n.excerpt || '')].filter((t) => /GeiHinnom|\S[—–] \S|\S —\S/.test(t))).toEqual([]);
    const n = notes.find((x) => x.ref === '16:6, 11-12' && x.letter.startsWith('Do This in Remembrance of Me'));
    expect([n.remark, n.excerpt.includes('in this context')]).toEqual(['("Women" in this context refers to the churches of men.)', false]);
  });
  it('every Scripture row opens a whole text: the app\'s own Bible word for word, and Matthew in the words of this book', () => {
    const wrong = [];
    for (const [ref, text] of Object.entries(MATTHEW_NKJV)) {
      if (/…|[⁰¹²³⁴-⁹]/.test(text)) wrong.push(ref + ': cut, or with raised figures');
      const m = /^((?:[1-3] )?[A-Z][A-Za-z ]+) (\d+):(\d+)(?:-(\d+))?$/.exec(ref);
      if (!m) continue;
      const own = m[1] === 'Matthew', book = own ? null : Object.values(BOOKS).find((b) => b.title === m[1] || (m[1] === 'Psalm' && b.title === 'Psalms'));
      const verses = (own ? chapter(+m[2]).verses : book.chapters.find((c) => c.num === +m[2]).sections.flatMap((s) => s.verses)).filter((v) => v.n >= +m[3] && v.n <= +(m[4] || m[3]));
      if (!plain(text).endsWith(plain(verses.map((v) => v.text).join(' ')))) wrong.push(ref);
    }
    expect(wrong).toEqual([]);
    expect(MATTHEW.chapters.flatMap((c) => c.scriptures || []).map((s) => s.cite).filter((c) => /^[^(]*\d+:\d+[\d,; :A-Za-z-]*$/.test(c) && !MATTHEW_NKJV[c])).toEqual([]);
  });
  it('its last page names six studies, and each is in the app', () => {
    const named = chapter(28).links.filter((l) => l.study).map((l) => l.study);
    expect(named).toHaveLength(6);
    expect(named.filter((id) => !STUDIES.some((s) => s.id === id))).toEqual([]);
  });
  it('a note of no volume has no volume\'s name over it, where its letter\'s title stood twice', () => {
    expect(notes.filter((n) => votNoteVolLabel(n) === '').map((n) => n.ref)).toEqual(['5:1-11', '10:9', '10:19', '23:32, 36', '26:28']);
  });
  it('a letter Timothy keeps in no list is in no file (Corbin, 12-25)', () => { expect(existsSync(resolve(HERE, 'hidden-manna.js'))).toBe(false); });
});

describe('the studies say what their sources say', () => {
  const study = (id) => STUDIES.find((s) => s.id === id), inner = (b) => (b.type === 'prophecy-group' ? ['ot', 'nt', 'vot'].flatMap((k) => (b[k] ? b[k].blocks : [])) : [b]);
  const segs = (b) => [...(b.segments || []), ...(b.lines || []).flat()], marks = (c) => c.blocks.flatMap(inner).flatMap(segs).filter((s) => s.t === 'fn').map((s) => Number(s.v));
  const read = (b) => (b.segments ? segmentsReadText(b.segments) : b.lines ? b.lines.map(segmentsReadText).join(' ') : b.text || '');

  it('the file is plain JSON between its brackets: the watch over new recordings reads it so, and stopped on a comma too many (12-25)', () => {
    const js = text('bible-studies.js');
    expect(JSON.parse(js.slice(js.indexOf('['), js.lastIndexOf(']') + 1))).toHaveLength(STUDIES.length);
  });
  it('the four of the website count their notes through the whole page, each opens something, and what it underlines is underlined', () => {
    for (const [id, n] of [['state-of-the-dead', 25], ['grace-and-the-law', 16], ['trinity-exposed', 23], ['purity', 0]]) {
      const chapters = study(id).chapters;
      expect(chapters.flatMap(marks), id).toEqual(Array.from({ length: n }, (_x, k) => k + 1));
      for (const c of chapters) expect(Object.keys(c.footnotes).map(Number), c.id).toEqual(marks(c));
      expect(chapters.flatMap((c) => c.blocks.flatMap(segs)).filter((s) => s.u).length, id).toBeGreaterThan(80);
    }
  });
  /* Its pages were once read by a picture model and not by the PDF's own text: The Lord's words stood garbled, five prophecies had no card. */
  it('More Than a Man has every prophecy of its contents, the words of the Letters, its bold and its two notes', () => {
    const book = study('more-than-a-man'), ch = (n) => book.chapters.find((c) => c.id === 'more-than-a-man-ch' + n);
    const passages = book.chapters.flatMap((c) => [...(c.sectionIntro || []), ...c.blocks.flatMap(inner)]), all = passages.map(read).join('\n');
    expect([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11].map((n) => ch(n).blocks.filter((b) => b.type === 'prophecy-group').length)).toEqual([7, 3, 7, 7, 25, 31, 32, 14, 4, 2, 5]);
    for (const w of ['I shall deal to the hard-hearted a glancing blow: One shall be taken, and the other left.', 'bearing the full weight of transgression in His own body', 'YAHUSHUA OF NAZARETH, THE KING OF THE JEWS']) expect(all.includes(w), w).toBe(true);
    for (const w of ['surprising blow', 'YAHUAH', 'perfect gift of transgression']) expect(all.includes(w), w).toBe(false);
    expect((all.match(/\bJesus\b/g) || []).length, 'only in the Letters').toBe(13);
    expect(passages.filter((b) => (b.segments || []).some((s) => s.t === 'bold')).length).toBeGreaterThan(1650);
    expect([marks(ch(2)), Object.keys(ch(2).footnotes), marks(ch(5)), Object.keys(ch(5).footnotes)]).toEqual([[1], ['1'], [1], ['1']]);
  });
  it('a passage in the NKJV is the app\'s own Bible\'s: a study keeps only the words of another edition', () => {
    for (const s of STUDIES) for (const c of s.chapters) for (const ref of Object.keys(c.nkjv || {})) expect(ref, c.id).toMatch(/ \((?:CJB|NASB|KJV|GNT|CEB)\)$|-\d+:/);   // or one over two chapters, which no Bible lookup reads
  });
});

/* What the app loads is dist/: the sources put together and made small (tools/build.py A_BIBLE, A_MATTHEW, A_VOT). */
describe('the bundles hold the sources, value for value', () => {
  it.each([
    ['bundle-a-bible.js', ['books.js', 'books-restored.js', 'matthew-plain.js']],
    ['bundle-a-matthew.js', ['matthew.js', 'matthew-nkjv.js']],
    ['bundle-a-vot.js', ['volume-one.js', 'volume-two.js', 'volume-three.js', 'volume-four.js', 'volume-five.js', 'volume-six.js', 'volume-seven.js', 'letters-timothy.js', 'letters-flock.js', 'lords-rebuke.js',
      'wtlb-one.js', 'wtlb-two.js', 'wtlb-scriptures.js', 'the-blessed.js', 'holy-days.js', 'contents-links.js', 'audio-manifest.js']],
  ])('%s', (bundle, sources) => {
    const made = run(text('../../dist/' + bundle)), source = Object.assign({}, ...sources.map(load));
    expect(Object.keys(made).sort()).toEqual(Object.keys(source).sort());
    expect(Object.keys(source).filter((k) => JSON.stringify(made[k]) !== JSON.stringify(source[k]))).toEqual([]);
  });
});
