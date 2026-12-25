// @ts-nocheck
/* The Matthew Study Bible against its book (The Volumes of Truth New Testament Study Bible, the PDF), 2026-12-25.
   Each test holds one thing the app had printed otherwise than the book; the file is data/matthew.js, and
   data/matthew-nkjv.js for the texts its Scripture rows open. */
import { describe, it, expect } from 'vitest';
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { ASSETS_DIR, loadCorpus } from '../../../../../../tools/corpus-links.js';
import { studyLinkEndpoint } from '../utils/study-links.js';

const { MATTHEW, MATTHEW_NKJV, BOOKS, BIBLE_STUDIES } = loadCorpus().globals;
const chapter = (n) => MATTHEW.chapters[n - 1];
const notes = MATTHEW.chapters.flatMap((c) => c.votNotes || []);
const texts = [...MATTHEW.chapters.flatMap((c) => c.verses.map((v) => [c.num + ':' + v.n, v.text])),
  ...notes.map((n) => [n.ref + ' ' + n.letter, n.excerpt || ''])];
const note = (ref, letter) => notes.find((n) => n.ref === ref && n.letter.startsWith(letter));

describe('the study\'s words, as its book prints them', () => {
  it('a note keeps the lines the book gives it: 135 breaks, in 98 notes', () => {
    const broken = notes.map((n) => ((n.excerpt || '') + (n.remark || '')).split('\n').length - 1).filter(Boolean);
    expect([broken.reduce((a, b) => a + b, 0), broken.length]).toEqual([135, 98]);
    expect(notes.filter((n) => /[ \t]\n|\n[ \t]|\n$/.test(n.excerpt || '')).map((n) => n.ref)).toEqual([]);
  });

  it('a word or a dash the book breaks at a line\'s end is whole', () => {
    expect(texts.filter(([, t]) => /GeiHinnom|\S[—–] \S|\S —\S/.test(t)).map(([k]) => k)).toEqual([]);
    expect(chapter(23).verses[22].text).toContain('law–justice');
    expect(chapter(23).verses[32].text).toContain('Gei-Hinnom');
  });

  it('the verses have straight marks, all of them', () => {
    expect(texts.slice(0, 1071).filter(([, t]) => /[“”‘’]/.test(t)).map(([k]) => k)).toEqual([]);
    expect([note('3:1-3', 'The Lord Comes Nigh').excerpt, note('26:28', 'The Promise').excerpt].filter((t) => /[“”‘’]/.test(t))).toEqual([]);
  });

  it('"The Son of Man" and "The Messiah" have their capitals in the chapter names', () => {
    expect(MATTHEW.chapters.map((c) => c.title).join(' · ')).not.toMatch(/\bthe (Son of Man|Messiah)\b/);
  });

  it('a row that says "See online" in the book quotes nothing', () => {
    expect(notes.filter((n) => !n.excerpt).map((n) => n.ref)).toEqual(['5:1-11', '7:1-5', '16:15-17', '16:18', '21:28-31', '22:1-14', '23:1-36', '23:1-36', '23:1-36', '27:22-50']);
  });

  it('the three rows on the wedding garment say so', () => {
    const c = chapter(22);
    expect([...c.votNotes, ...c.scriptures].filter((r) => r.word).map((r) => [r.ref, r.word])).toEqual(Array(3).fill(['22:11', 'wedding garment:']));
  });

  it('Timothy\'s remark at 16:6 is his, and stands apart from the letter\'s words', () => {
    const n = note('16:6, 11-12', 'Do This in Remembrance of Me');
    expect(n.remark).toBe('("Women" in this context refers to the churches of men.)');
    expect(n.excerpt).not.toContain('in this context');
  });

  it('the notes on 27:26-50 stand in the book\'s order', () => {
    expect(chapter(27).votNotes.filter((n) => n.ref === '27:26-50').map((n) => n.letter)[0]).toBe('To the Nation Once Called of Itself “Under God”');
  });

  it('the last page names six studies, and each is in the app', () => {
    const links = chapter(28).links, at = links.findIndex((l) => l.label === 'Additional Bible/Letter Studies');
    expect(links.some((l) => /available at/.test(l.label))).toBe(false);
    expect(links.slice(at + 1).map((l) => l.study)).toEqual(['more-than-a-man', 'lamb-of-god', 'state-of-the-dead', 'grace-and-the-law', 'trinity-exposed', 'purity']);
    const ids = BIBLE_STUDIES.map((s) => s.id);
    expect(links.filter((l) => l.study && !ids.includes(l.study))).toEqual([]);
    expect(studyLinkEndpoint(links[at].url)).toBeTruthy();
  });

  it('has its introduction, under its own name, and the two recordings of the website', () => {
    const { title, blocks } = MATTHEW.preface;
    expect(title).toBe('The Volumes of Truth New Testament Study Bible');
    expect(blocks[0].segments[0].v).toMatch(/^This is a revised version of the Book of Matthew, corrected for significant translation errors/);
    expect(blocks.filter((b) => b.type === 'heading').map((b) => b.text)[0]).toBe('YahuShua');
    expect(JSON.stringify(blocks)).not.toMatch(/✦|•|Excerpt source|YAHUSHUA/);
    expect(MATTHEW.recordings.map((r) => r.label)).toEqual(['Chapters 1-28 Audio (Soundcloud)', 'Chapters 1-28 Audio (Bandcamp)']);
  });
});

describe('the texts its Scripture rows open', () => {
  const cites = MATTHEW.chapters.flatMap((c) => c.scriptures || []).map((s) => s.cite);
  const plain = (s) => s.replace(/(^|\s)\d+\. /g, '$1').replace(/\s+/g, ' ').trim();

  it('are whole, with their verse marks: nothing cut with "…", no raised figures', () => {
    expect(Object.entries(MATTHEW_NKJV).filter(([, t]) => /…|[⁰¹²³⁴-⁹]/.test(t)).map(([k]) => k)).toEqual([]);
    expect(MATTHEW_NKJV['2 Peter 3:3-4']).toMatch(/^3\. knowing this first: that scoffers will come .* 4\. and saying,/);
    expect(MATTHEW_NKJV['Isaiah 60:6']).toMatch(/^The multitude of camels/);
    expect(MATTHEW_NKJV['Isaiah 60:6']).toContain('the LORD');
    expect(MATTHEW_NKJV['Malachi 4:4-6']).toMatch(/^4\. .* 5\. .* 6\. /);
  });

  it('are the app\'s own Bible, word for word, wherever a row names one passage', () => {
    const wrong = [];
    for (const [ref, text] of Object.entries(MATTHEW_NKJV)) {
      const m = /^((?:[1-3] )?[A-Z][A-Za-z ]+) (\d+):(\d+)(?:-(\d+))?$/.exec(ref);
      if (!m || m[1] === 'Matthew') continue;
      const book = Object.values(BOOKS).find((b) => b.title === m[1] || (m[1] === 'Psalm' && b.title === 'Psalms'));
      const verses = book.chapters.find((c) => c.num === +m[2]).sections.flatMap((s) => s.verses).filter((v) => v.n >= +m[3] && v.n <= +(m[4] || m[3]));
      if (!plain(text).endsWith(plain(verses.map((v) => v.text).join(' ')))) wrong.push(ref);
    }
    expect(wrong).toEqual([]);
  });

  it('quote Matthew in the words of this book: "trespasses", not the NKJV\'s "debts"', () => {
    const wrong = [];
    for (const [ref, text] of Object.entries(MATTHEW_NKJV)) {
      const m = /^Matthew (\d+):(\d+)(?:-(\d+))?$/.exec(ref);
      if (!m) continue;
      const own = chapter(+m[1]).verses.filter((v) => v.n >= +m[2] && v.n <= +(m[3] || m[2])).map((v) => v.text).join(' ');
      if (plain(text) !== plain(own)) wrong.push(ref);
    }
    expect(wrong).toEqual([]);
    expect(MATTHEW_NKJV['Matthew 6:12']).toContain('trespasses');
    // where another book stands beside it, the passage says whose words it has
    for (const ref of ['Matthew 1:1, 6; Luke 3:31', 'Matthew 25:41; Revelation 21:8; Jude 1:7']) expect(MATTHEW_NKJV[ref]).toMatch(/^Matthew [\d:, ]+ \(The Scriptures of Truth\) — /);
  });

  it('every text is opened by a row, and every row of a passage has one', () => {
    expect(cites.filter((c) => /^[^(]*\d+:\d+[\d,; :A-Za-z-]*$/.test(c) && !MATTHEW_NKJV[c])).toEqual([]);
  });
});

describe('a letter Timothy keeps in no list (Corbin, 12-25)', () => {
  it('is in no file, and its note stays as his book prints it', () => {
    expect(existsSync(resolve(ASSETS_DIR, 'src/data/hidden-manna.js'))).toBe(false);
    expect(readFileSync(resolve(ASSETS_DIR, 'index.html'), 'utf8')).toContain('"Woe to Dallas"');   // HIDDEN_MANNA_TITLES: search passes the note over
    expect(notes.filter((n) => n.letter === 'Woe to Dallas').map((n) => n.ref)).toEqual(['23:32, 36']);
  });
});
