// @ts-nocheck
/* song-words: the words stay and the voice changes. Each case is a way a listener would be put at the wrong line. */
import { describe, it, expect } from 'vitest';
import { letterLines, songWords, sameLine, sungLine } from './song-words.js';

const para = (t, kind = '') => ({ kind, pieces: [{ t }] });
const POEM = letterLines('wtlb1:come', [
  { kind: 'head', lead: true, pieces: [{ t: 'From The Lord' }] },
  para('Come, all those who are crippled;\nLet us run and leap for joy together!'),
  para('Come, all those faithless;\nI shall fill your cup, and watch how it overflows!'),
  para('Come, all murderers;\nWatch Me raise you, and all who sleep, from the grave.'),
]);
const line = (t, s, e = s + 3) => ({ t, s, e });
const take = (synced, ...lines) => ({ synced, lines });

const A = take(true, line('Come all those who are crippled', 10), line('Let us run and leap for joy together', 14), line('Come all those faithless', 20),
  line('I shall fill your cup and watch how it overflows', 24), line('Come all murderers', 30), line('Watch me raise you and all who sleep from the grave', 34));
const B = take(true, line('[Verse]', 0), line('Come all those who are crippled, let us run and leap for joy together', 30, 38), line('Come, all those faithless', 41),
  line('I shall fill your cup and watch how it overflows', 45), line('Come all those faithless', 60), line('I shall fill your cup and watch how it overflows', 64));

describe('letterLines', () => {
  it('a poem keeps its lines; what stands before the body is not sung', () => {
    expect(POEM.clauses[0]).toBe('Come, all those who are crippled;');
    expect(POEM.clauses).toHaveLength(6);
    expect(POEM.paras.every((p) => p.verse)).toBe(true);
  });
  it('long prose is lit by the sentence, and is not verse', () => {
    const long = 'Thus says The Lord: I have called and you have not answered, says The Lord. '.repeat(4).trim();
    const l = letterLines('vol1:x', [para(long), para(long)]);
    expect(l.paras[0].verse).toBe(false);
    expect(l.paras[0].lines[0].length).toBe(4);
  });
  it('a paragraph that is the last one’s next line stays so under a song', () => {
    expect(letterLines('two:x', [para('Hear Me;'), { ...para('and live.'), tight: true }, para('Amen.')]).paras.map((p) => !!p.tight)).toEqual([false, true, false]);
  });
  it('a letter with no words here is none', () => { expect(letterLines('x:y', [])).toBeNull(); });
});

describe('sungLine: what a songwriter wrote for the music is not a line of the song (songs-14, 12-25)', () => {
  it('a part\'s name goes, with or without brackets', () => {
    for (const t of ['Verse 1', 'Pre-Chorus', 'Chorus:', 'intro', '**Verse 1**', '\u200e[Chorus]', 'Verse 1 — soft, warm, gently rising)', '### HOOK — ALL MEMBERS', 'Outro (optional):',
      'Chorus / Outro', 'Verse 1]', '[Verse 1', '🎶 Chorus', 'Coro (Chorus)', '---', '†', '+', 'Lyrics:', '(Final Chorus)', '(soft acoustic guitar, low piano, distant wind)', '(spoken word)', '[male choir]']) expect([t, sungLine(t)]).toEqual([t, '']);
  });
  it('a label before the words goes and they stay', () => {
    expect(sungLine('Verse 1: We’ve been wandering, blind in the dark,')).toBe('We’ve been wandering, blind in the dark,');
    expect(sungLine('I can hear it in Your sigh[Pre-Chorus]')).toBe('I can hear it in Your sigh');
    expect(sungLine('But I remember You(Chorus)')).toBe('But I remember You');
    expect(sungLine('[male choir](the first will be last.)')).toBe('(the first will be last.)');
  });
  it('a line sung by a second voice stays', () => {
    for (const t of ['(He is the father I never had)', '(the first will be last)', '(You’re the voice)', '(Let the violin soar and shake the globe!)', '(Not first!)', 'Final round, I ain’t folding when the storm lit',
      'ONE LAW! (One Choir!)', 'Spoken once, the dark takes flight', 'The One', '你好 ❤️\u200d🔥']) expect([t, sungLine(t)]).toEqual([t, t]);
  });
});

describe('songWords', () => {
  it('lies on the letter’s lines, with the second each is sung', () => {
    const w = songWords(A, POEM, true);
    expect(w.of).toBe('wtlb1:come');
    expect(w.at.map((x) => x.c)).toEqual([0, 1, 2, 3, 4, 5]);
    expect(w.at[1].s).toBe(14);
  });
  it('one sung line over two of the letter’s: the second begins part of the way through', () => {
    const w = songWords(B, POEM, true);
    expect(w.at[0]).toMatchObject({ s: 30, c: 0 });
    expect(w.at[1].c).toBe(1);
    expect(w.at[1].s).toBeGreaterThan(32);
    expect(w.at[1].s).toBeLessThan(38);
  });
  it('times that were not proved light nothing, and the words still stand', () => {
    const w = songWords({ ...A, synced: false }, POEM, true);
    expect(w.of).toBe('wtlb1:come');
    expect(w.at).toEqual([]);
  });
  it('a songwriter’s own words among the letter’s: shown as heard, none of them missing', () => {
    const mixed = take(true, line('Come all those who are crippled', 10), line('Oh I was so far away from home', 14), line('Let us run and leap for joy together', 20), line('And nobody ever knew my name', 24));
    const w = songWords(mixed, POEM, false);
    expect(w.of).toBe('');
    expect(w.clauses[1]).toBe('Oh I was so far away from home');
  });
  it('a long letter shows the paragraphs the song goes through', () => {
    const p = (n) => para('Paragraph number ' + n + ' speaks of the harvest and the vineyard ' + n + ', and of all the labourers who were called at hour ' + n + '. Then it says something else ' + n + ' entirely, my sons.');
    const l = letterLines('vol2:long', [p('one'), p('two'), p('three'), p('four')]);
    const w = songWords(take(true, line('Paragraph number two speaks of the harvest and the vineyard two', 5), line('Then it says something else three entirely my sons', 12)), l, true);
    expect(w.paras).toHaveLength(2);
    expect(w.paras[0].lines[0][0].t).toContain('number two');
  });
  it('no words, or marks alone: none', () => {
    expect(songWords(null, POEM)).toBeNull();
    expect(songWords(take(true, line('[Instrumental]', 0)), POEM)).toBeNull();
  });
});

describe('songWords by the times the app worked out itself', () => {
  const sung = (at, more) => ({ n: 6, inside: false, at, ...more });
  const heard = sung([{ c: 2, s: 5 }, { c: 3, s: 9 }, { c: 2, s: 40 }]);

  it('a song that came without times, or without words, stands on the letter’s lines and can be followed', () => {
    for (const lyrics of [null, { ...A, synced: false }, take(false, line('Kum all those fateless', 1))]) {
      const w = songWords(lyrics, POEM, true, heard);
      expect(w.of).toBe('wtlb1:come');
      expect(w.at.map((x) => [x.c, x.s])).toEqual([[2, 5], [3, 9], [2, 40]]);
      expect(w.paras).toHaveLength(3);
    }
  });
  it('a line goes out when it has been sung, not when the next one comes', () => {
    const w = songWords(null, POEM, true, heard);
    expect(w.at[0].e).toBe(9);
    expect(w.at[1].e).toBeLessThan(25);
    expect(w.at[2].e).toBeLessThan(50);
  });
  it('published times are better, and a letter that has other lines by now makes the worked out ones worthless', () => {
    expect(songWords(A, POEM, true, heard).at.map((x) => x.s)).toEqual([10, 14, 20, 24, 30, 34]);
    expect(songWords(null, POEM, true, { ...heard, n: 7 })).toBeNull();
    expect(songWords({ ...A, synced: false }, POEM, true, { ...heard, n: 7 }).at).toEqual([]);
    expect(songWords(null, null, true, heard)).toBeNull();
  });
  it('a line that begins inside a published one is lit where it was heard; the others keep their second', () => {
    const plain = songWords(B, POEM, true).at, w = songWords(B, POEM, true, sung([{ c: 0, s: 36.25 }], { inside: true })).at;
    expect(w[1].s).toBe(36.25);
    expect(w.filter((_, i) => i !== 1)).toEqual(plain.filter((_, i) => i !== 1));
  });
  it('published words that have changed since are taken as they are', () => {
    const plain = songWords(B, POEM, true);
    for (const at of [[], [{ c: 0, s: 36 }, { c: 1, s: 39 }], [{ c: 0, s: 29 }], [{ c: 0, s: 38 }]]) expect(songWords(B, POEM, true, sung(at, { inside: true }))).toEqual(plain);
    expect(songWords({ ...B, synced: false }, POEM, true, sung([{ c: 0, s: 36 }], { inside: true })).at).toEqual([]);
  });
});

describe('sameLine', () => {
  const a = songWords(A, POEM, true), b = songWords(B, POEM, true);
  it('goes on at the line being sung, a breath before it', () => {
    expect(sameLine(a, 21, b)).toBeCloseTo(41 - 0.15, 3);
    expect(sameLine(b, 42, a)).toBeCloseTo(20 - 0.15, 3);
  });
  it('one version after another, before any of them has sounded, stays at the line', () => {
    let t = 21;
    for (let i = 0; i < 6; i++) t = i % 2 ? sameLine(b, t, a) : sameLine(a, t, b);
    expect(t).toBeCloseTo(20 - 0.15, 3);
  });
  it('the second time round goes on at the second, or the last there is', () => {
    const c = songWords(take(true, ...A.lines, line('Come all those faithless', 50)), POEM, true);
    expect(sameLine(c, 51, b)).toBeCloseTo(60 - 0.15, 3);
    expect(sameLine(b, 61, a)).toBeCloseTo(20 - 0.15, 3);
  });
  it('its beginning: before the first line, in another language, with no such line, with no proved times', () => {
    expect(sameLine(a, 3, b)).toBe(0);
    const es = songWords(take(true, line('Venid todos los que sois cojos', 9), line('Corramos y saltemos de gozo juntos', 15)), POEM, true);
    expect(es.of).toBe('');
    expect(sameLine(a, 21, es)).toBe(0);
    expect(sameLine(es, 16, b)).toBe(0);
    expect(sameLine(a, 34, b)).toBe(0);   // the murderers are not in b
    expect(sameLine(a, 21, songWords({ ...B, synced: false }, POEM, true))).toBe(0);
    expect(sameLine(null, 21, b)).toBe(0);
    expect(sameLine(a, 21, null)).toBe(0);
  });
  it('two songs of a songwriter’s own words meet at the same words', () => {
    const own = (...l) => songWords(take(true, ...l), null);
    expect(sameLine(own(line('Set free', 3), line('For Your kingdom come', 8)), 9, own(line('Set me free tonight', 5), line('For your kingdom, come', 19)))).toBeCloseTo(18.85, 3);
  });
  it('a line of Scripture sung twice goes on at the same time round, as a letter\'s does', () => {
    const own = (...l) => songWords(take(true, ...l), null), mine = 'My beloved is mine, and I am his';
    const c = own(line(mine, 10), line('Set me as a seal upon your heart', 20), line(mine, 30)), d = own(line(mine, 5), line(mine, 50));
    expect(sameLine(c, 31, d)).toBeCloseTo(49.85, 3);
    expect(sameLine(c, 11, d)).toBeCloseTo(4.85, 3);
  });
});
