// The songs' sorting: whose words a song says is proved against the text, and every word that is not the text's is named.
import path from 'node:path';
import { describe, it, expect } from 'vitest';
import { loadTexts, words } from './texts.mjs';
import { Index, lay, prove, runsOf, showAdded, songWords } from './proof.mjs';
import { judge, languageOf } from './judge.mjs';
import { genreOf, wordScores } from './genre.mjs';
import { partIn, partOf } from './part.mjs';
import { sortSongs } from './sort.mjs';

const LETTER = 'Come to Me, all My children, and I will give you rest. For I am The Lord, and there is none beside Me. Whoever drinks of the water I give shall never thirst again, says The Lord. Immanu El is with you always, even to the end of this age.';
const PSALM = 'The LORD is my shepherd; I shall not want. He maketh me to lie down in green pastures: he leadeth me beside the still waters. He restoreth my soul.';
const texts = [
  { key: 'one:rest', kind: 'letter', title: 'Rest', w: words(LETTER), head: 0 },
  { key: 'psalms:23', kind: 'bible', title: 'psalms 23', w: words(PSALM), head: 0 },
];
const proofOf = (lines, heard = false) => prove(lines, new Index(texts, new Set(runsOf(songWords(lines, heard).w))), heard);
const verdict = (lines, song = {}, heard = false) => judge({ t: 'A song', ...song }, proofOf(lines, heard), heard, lines.join('\n'), songWords(lines, heard).w);

describe('whose words a song says', () => {
  it('a reading, with its repeats, labels, credit line and hums, has nothing added', () => {
    const lines = ['[Verse 1]', 'Come to Me, all My children,', 'and I will give you rest. (Ooh)', 'Chorus:', 'For I am The Lord, and there is none beside Me.',
      'For I am The Lord, and there is none beside Me.', 'Lyrics from The Volumes of Truth, Volume One', '(Spoken word)', 'None beside Me!'];
    expect(proofOf(lines).added).toEqual([]);
    expect(verdict(lines)).toMatchObject({ w: 'only', k: 'letter', sure: 2 });
  });
  it('names the word that was added, where it stands', () => {
    const lines = ['Come to Me, all My beloved children, and I will give you rest.', 'For I am The Lord, and there is none beside Me.'];
    expect(proofOf(lines).added.map((a) => a.w)).toEqual(['beloved']);
    expect(showAdded(lines, proofOf(lines))).toEqual(['to me all my [beloved] children and i will']);
  });
  it('a song that quotes one line and says the rest itself is the maker\'s, with the Lord\'s words in it', () => {
    const lines = ['For I am The Lord, and there is none beside Me,', 'says The Lord', 'I was walking down a lonely road tonight', 'when the rain fell hard and the lights went out'];
    expect(verdict(lines, { bs: 'letter-words' })).toMatchObject({ w: 'part', k: 'letter' });
  });
  it('common words put together from here and there are not the Lord\'s words', () => {
    const lines = ['I am with you in the water and the end', 'You are my rest and I give all to you', 'The age of my children is even now'];
    expect(verdict(lines, { bs: 'letter-words' }).w).toBe('own');
    expect(verdict(lines).w).toBe('');
  });
  it('Scripture and a Letter are told apart, and a song may hold both', () => {
    expect(verdict(['The LORD is my shepherd; I shall not want.', 'He maketh me to lie down in green pastures'])).toMatchObject({ w: 'only', k: 'bible' });
    expect(verdict([...PSALM.split('. '), ...LETTER.split('. ')])).toMatchObject({ w: 'only', k: 'both' });
  });
  it('what a listening program misheard is not held against the song, but it is said', () => {
    const lines = ['Come to me, all my children, and I will give you rest', 'Whoever drinks of the daughter I give shall never thirst again, says the Lord', 'Thanks for watching!'];
    expect(proofOf(lines, true).added).toEqual([{ at: 16, w: 'daughter', misheard: true }]);
    expect(verdict(lines, {}, true)).toMatchObject({ w: 'only', sure: 1, why: 'written down by ear' });
  });
  it('a Letter the app does not have yet is taken at its word, and marked as not proved', () => {
    const lines = ['The Word of The Lord Spoken to Timothy, for a brother', 'Thus says the One who formed the mountains and gathered up the seas in the hollow of His hand'];
    expect(verdict(lines)).toMatchObject({ w: 'only', k: 'letter', sure: 0 });
  });
  it('a song in another language is left as it was sorted', () => {
    const lines = ['Vengan a Mí, todos Mis hijos, y Yo les daré descanso', 'porque Yo soy El Señor y no hay otro fuera de Mí'];
    expect(verdict(lines, { bs: 'letter-words' }).w).toBe('');
    expect(languageOf(words(lines.join(' ')))).toBe('es');
    expect(languageOf(words(LETTER))).toBe('en');
  });
  it('a line that begins as the whole letter does is laid where it stands, not with its first word at the letter\'s head', () => {
    const letter = 'come all those who are crippled come all those faithless'.split(' ');
    expect(lay(['come', 'all', 'those', 'faithless'], [true, false, false, false], [letter])).toEqual([6, 7, 8, 9]);
  });
  it('one spelling of a name, a number or a contraction is as good as another', () => {
    expect(words('Emmanuel, 7 times: don\u2019t! 144,000 [softly]')).toEqual(words('Immanu El seven times do not one hundred forty four thousand'));
  });
});

describe('how much of its text a song sings', () => {
  const part = (lines, text = texts[0]) => partOf(songWords(lines), text).pt;
  it('the whole letter, with its refrains and a few words said another way, is the whole letter', () => {
    expect(part(LETTER.split('. '))).toBeNull();
    expect(part(['Come to Me, all My children', ...LETTER.split('. '), 'Come to Me, all My children'])).toBeNull();
    expect(part([LETTER.replace('Whoever drinks of the water I give shall never thirst again', 'Everyone who drinks the water that I give him will not thirst')])).toBeNull();
  });
  it('one that stops in the middle, or begins there, says how much it sings and where it begins', () => {
    const [n, at] = part(['Come to Me, all My children, and I will give you rest.', 'For I am The Lord']);
    expect(n).toBeGreaterThan(25); expect(n).toBeLessThan(40); expect(at).toBe(0);
    expect(part(['Whoever drinks of the water I give shall never thirst again, says The Lord.', 'Immanu El is with you always, even to the end of this age.'])[1]).toBeGreaterThan(40);
  });
  it('two or three words that stand in the letter by chance do not say where the song begins', () => {
    expect(part(['And I will give', 'Immanu El is with you always, even to the end of this age.'])[1]).toBeGreaterThan(60);
  });
  it('the page\'s own head, a heading and the question put to The Lord are not missed', () => {
    const w = words('Rest 4/11/06 From The Lord ' + 'Lord, what is rest, and who is it for, and when shall we come to it in the end of days? ' + LETTER);
    const text = { key: 'one:rest', kind: 'letter', title: 'Rest', w, head: 7, lead: 21 };
    expect(partOf(songWords(LETTER.split('. ')), text)).toMatchObject({ pt: null, left: [] });
    expect(partOf(songWords(LETTER.split('. ')), { ...text, lead: 0 }).pt).not.toBeNull();
  });
  it('a chapter is measured in the translation the song follows', () => {
    const other = { ...texts[1], w: words('Yahweh is my shepherd: I shall lack nothing. He makes me lie down in green pastures. He leads me beside still waters. He restores my soul.') };
    expect(partIn(songWords([PSALM]), [other, texts[1]], 'psalms:23')).toMatchObject({ pt: null });
    expect(partIn(songWords([PSALM]), texts, 'psalms:24')).toBeNull();
    expect(partIn(songWords(['Of my own words entirely']), texts, 'psalms:23')).toBeNull();
  });
});

describe('the texts', () => {
  const all = loadTexts(path.resolve(__dirname, '../../app/src/main/assets/src/data'));
  it('say where the question The Lord answers ends, and an entry\'s heading', () => {
    const at = (key) => { const t = all.find((x) => x.key === key); return t.w.slice(t.head + t.lead, t.head + t.lead + 5).join(' '); };
    expect(at('wtlb1:the-true-jew')).toBe('the definition of a true');
    expect(at('blessed:introduction')).toBe('everything which comes from the');
    expect(all.find((x) => x.key === 'one:and-he-shall-be-called-i-am').lead).toBeUndefined();
  });
  it('are every Letter and every Bible chapter, and nothing that is kept out of every list', () => {
    expect(new Set(all.filter((t) => t.kind === 'letter').map((t) => t.key.split(':')[0]))).toEqual(
      new Set(['one', 'two', 'three', 'four', 'five', 'six', 'seven', 'rebuke', 'flock', 'timothy', 'wtlb1', 'wtlb2', 'blessed', 'holydays']));
    expect(all.some((t) => t.key === 'psalms:23')).toBe(true);
  });
  it('words that meet where the type changes stay two words', () => {
    expect(all.some((t) => t.kind === 'letter' && / of this generation /.test(' ' + t.w.join(' ') + ' '))).toBe(true);
    expect(all.some((t) => t.w.includes('thisgeneration'))).toBe(false);
  });
});

describe('what a song sounds like', () => {
  const TRAP = { 'Hip Hop---Trap': 0.7, 'Hip Hop---Pop Rap': 0.4 };
  it('is sure when the maker\'s words and the music agree', () => {
    expect(genreOf(TRAP, 'melodic trap, hard 808s')).toMatchObject({ g: 'hip-hop', sure: 2 });
  });
  it('goes by what is heard when the tag says something else', () => {
    expect(genreOf(TRAP, '', ['cinematic'])).toMatchObject({ g: 'hip-hop' });
    expect(genreOf(TRAP, '', ['cinematic']).sure).toBeLessThan(2);
  });
  it('voices alone are what the maker asked for, whatever the model makes of them', () => {
    expect(genreOf({ 'Pop---Indie Pop': 0.4 }, 'Worship, A Capella Vocals, Emotive').g).toBe('a-cappella');
  });
  it('a style that is ruled out is not named', () => {
    expect(wordScores('soft folk, no rap, no drums')).not.toHaveProperty('hip-hop');
  });
  it('is nothing when nobody has listened and nobody has said', () => {
    expect(genreOf(undefined, '', [])).toBeNull();
  });
});

describe('sorting the catalog', () => {
  const songs = [{ id: 'a', t: 'Rest', st: ['folk'], bs: 'letter-words' }, { id: 'b', t: 'Gone', hid: 1, st: [] }, { id: 'c', t: 'New', st: ['pop'] }];
  const lyrics = (id) => (id === 'a' ? { lines: LETTER.split('. ').map((t) => ({ t })) } : null);
  it('gives each song its fields, leaves out the hidden, and does not fall over a song without words', () => {
    const out = sortSongs({ songs, lyrics, texts });
    expect(out.a).toMatchObject({ w: 'only', k: 'letter', g: 'folk', from: 'one:rest' });
    expect(out).not.toHaveProperty('b');
    expect(out.c).toMatchObject({ g: 'pop', n: 0 });
    expect(out.c).not.toHaveProperty('w');
  });
  it('says of a song that sings the Word only whether it is all of it', () => {
    const half = (id) => (id === 'a' ? { lines: [{ t: LETTER.split('. ').slice(0, 2).join('. ') }] } : null);
    expect(sortSongs({ songs, lyrics, texts }).a.pt).toBe(0);
    expect(sortSongs({ songs, lyrics: half, texts }).a.pt).toEqual([expect.any(Number), 0]);
    expect(sortSongs({ songs, lyrics, texts }).c).not.toHaveProperty('pt');
    expect(sortSongs({ songs, lyrics: half, texts, reviewed: { a: { pt: 0 } } }).a.pt, 'a person has heard it').toBe(0);
  });
  it('a person\'s call wins', () => {
    expect(sortSongs({ songs, lyrics, texts, reviewed: { a: { w: 'part', k: 'letter', sure: 2 } } }).a.w).toBe('part');
  });
});
