// @ts-nocheck
/* answers-browse — the words, places and lists the Answers browse screens show (AOGCG Browse). */
import { describe, it, expect, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { runInNewContext } from 'node:vm';
import {
  NBSP, SEP, pl, answersLeadSplit, isDateHead, answersMinutes, answersMediaKinds, answersSizeWords,
  answersRowSub, answersPlaceOf, answersBrowseShelves, answersShelfByKey, ANSWERS_QUESTIONS, answersAZGroups,
  answersSourceParts, answersInlinePieces, answersWordCount, answersSisterRow, answersMinWords,
  answersOpenablePool, answersCopiedOn, answersPathState, answersMediaIndex, ANSWERS_TAGLINE, answersDomain, answersMediaTitle, answersMediaLines,
  answersMediaSource, answersMediaSub, answersMediaSummary, answersSearchSum, answersSearchSub, answersHitSource, answersSourceWords, answersClosest,
} from './answers-browse.js';
import { answersShortTitle, answersPassageCount, answersIndexLetter } from './answers-shelves.js';
import { ANSWERS_SUBJECT_GROUP, isAnswersGroupKey, answersRetiredPlace } from './answers-retired.js';
import { ANSWERS_GROUP_SHORT, ANSWERS_OTHER_LABEL } from './answers-site.js';
import { answersSiteOrder } from './answers-site.js';

const here = dirname(fileURLToPath(import.meta.url));
const ctx = {};
runInNewContext(readFileSync(resolve(here, '..', 'data', 'answers.js'), 'utf8'), ctx);
runInNewContext(readFileSync(resolve(here, '..', 'data', 'answers-meta.js'), 'utf8'), ctx);
const A = ctx.ANSWERS;
const M = ctx.ANSWERS_META;
const E = (id) => A.find((e) => e.id === id);
const show = (s) => String(s).split(NBSP).join('~');
/** How many topics the site's sidebar lists under heading n (1-24): counted in the data, so a new topic needs no edit here. */
const listed = (n) => A.filter((e) => M[e.id].siteGroup.n === n).length;

describe('copy rules', () => {
  it('a number never parts from its word; separators are " · " bound to the word before', () => {
    expect(show(pl(1, 'passage'))).toBe('1~passage');
    expect(show(pl(46, 'category'))).toBe('46~categories');
    expect(show(pl(73, 'match'))).toBe('73~matches');
    expect(show(pl(16, 'topic'))).toBe('16~topics');
    expect(show(SEP)).toBe('~· ');
  });
  it('the lead words split off, the title kept whole', () => {
    expect(answersLeadSplit('Regarding Faith')).toEqual({ lead: 'Regarding', rest: 'Faith' });
    expect(answersLeadSplit('God Speaks About the Sabbath')).toEqual({ lead: 'God Speaks About', rest: 'the Sabbath' });
    expect(answersLeadSplit('The Messiah')).toEqual({ lead: '', rest: 'The Messiah' });
    expect(answersLeadSplit('Regarding ')).toEqual({ lead: '', rest: 'Regarding ' });
  });
  it('a dated header is told apart without a pattern over the text', () => {
    expect(isDateHead('_7/5/10_ **_From The Lord_**')).toBe(true);
    expect(isDateHead('_12/31/2011_ x')).toBe(true);
    expect(isDateHead('_From The Lord_')).toBe(false);
    expect(isDateHead('_7/5_ x')).toBe(false);
  });
  it('minutes at 200 words a minute, never under 1; media words in one order', () => {
    expect(answersMinutes({ words: 50 })).toBe(1);
    expect(answersMinutes({ words: 2500 })).toBe(13);
    expect(answersMinutes(null)).toBe(1);
    // the reader's measured pace when there is one (idea audit 10-23, L6.4)
    expect(answersMinutes({ words: 2500 }, 250)).toBe(10);
    vi.useFakeTimers();
    try {
      globalThis.ReadingStatsStore = { measuredWpm: () => 125 };
      vi.setSystemTime(Date.now() + 60000);          // past the 2 s cache
      expect(answersMinutes({ words: 2500 })).toBe(20);
      globalThis.ReadingStatsStore = { measuredWpm: () => null };
      vi.setSystemTime(Date.now() + 60000);
      expect(answersMinutes({ words: 2500 })).toBe(13);
    } finally { delete globalThis.ReadingStatsStore; vi.useRealTimers(); }
    expect(answersMediaKinds({ media: [{ kind: 'download' }, { kind: 'image', at: 3 }, { kind: 'audio' }, { kind: 'playlist' }, { kind: 'image', at: -1 }] }))
      .toEqual(['video', 'audio', 'chart', 'downloads']);
  });
});

describe('on the real corpus', () => {
  it('row subs say the size, then the media', () => {
    const mp = E('answers-main-page'), m = M[mp.id], fd = 'false-doctrines-within-the-churches-of-men-regarding';
    const size = answersPassageCount(mp) + '~passages';
    expect(show(answersRowSub(mp, m))).toBe([size, answersMinutes(m) + '~min', ...answersMediaKinds(m)].join('~· '));
    expect(answersMediaKinds(m)).toContain('video');
    expect(show(answersSizeWords(E(fd), M[fd]))).toMatch(/^\d+~categories$/);
    // before the sidecar lands, no minutes are guessed
    expect(show(answersSizeWords(mp, null))).toBe(size);
  });
  // ANS1: one form for a reading time everywhere in Answers, "25 min" (no "~", no "about")
  it('a reading time reads "N min" and nothing else', () => {
    expect(show(answersMinWords({ words: 2400 }))).toBe('12~min');
    for (const e of A) {
      const s = answersRowSub(e, M[e.id]);
      expect(s, e.id).not.toMatch(/~|about/);
    }
  });
  it('the shelves in the sidebar\'s order: ten commandments, Other Topics, twelve groups', () => {
    const b = answersBrowseShelves(A);
    expect(b.commandments).toHaveLength(10);
    expect(b.commandments.map((s) => s.topics.length)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map(listed));
    expect(b.otherTopics).toHaveLength(listed(11));
    expect(b.otherTopics[0].title).toBe('The Volumes of Truth');
    expect(b.other.notInMenu).toEqual([]);   // (the site's menu took in its last page outside it, 2026-12-31)
    expect(b.groups.map((g) => `${g.num}:${g.short}`)).toEqual([
      '1:Signs of this generation', '2:Prophets, witnesses & gifts', '3:The nations', '4:The churches',
      '5:Scripture & doctrine', '6:Holy Days, cross & resurrection', '7:Forgiveness to salvation',
      '8:The end & the Kingdom', '9:Warfare, sin, death & judgment', '10:The walk of faith',
      '11:Body, marriage & family', '12:People of the Bible & creation',
    ]);
    expect(b.groups.map((g) => g.topics.length)).toEqual(b.groups.map((g) => listed(11 + g.num)));
    expect(b.index.kind).toBe('index');
    expect(answersShelfByKey(A, '5').topics).toHaveLength(listed(16));
    expect(answersShelfByKey(A, 'other').topics).toHaveLength(listed(11));
    expect(answersShelfByKey(A, '13')).toBeNull();
  });
  it('a topic\'s place in the words a row uses', () => {
    expect(answersPlaceOf(A, 'answers-main-page')).toBe('Start here');   // 0125 E
    expect(answersPlaceOf(A, 'false-doctrines-within-the-churches-of-men-regarding')).toBe('False Doctrines index');
    expect(answersPlaceOf(A, 'god-speaks-about-the-sabbath')).toBe('The Fourth Commandment');
    expect(show(answersPlaceOf(A, answersShelfByKey(A, '5').topics[0].id))).toBe('Scripture & doctrine');
    expect(answersPlaceOf(A, 'come-out-and-fight-against-me')).toBe(ANSWERS_OTHER_LABEL);   // as the landing, the tab and the topic's page say it
  });
  it('every question opens a topic that exists; six are chips', () => {
    expect(ANSWERS_QUESTIONS).toHaveLength(12);
    for (const [label, id] of ANSWERS_QUESTIONS) {
      expect(label.startsWith('…') && label.endsWith('?'), label).toBe(true);
      expect(E(id), id).toBeTruthy();
    }
  });
  it('A–Z holds every topic once (no Main Page), grouped by letter', () => {
    const az = answersAZGroups(A);
    const letters = az.map((g) => g.letter);
    expect(letters[0]).toBe('#');
    expect(letters.slice(1)).toEqual([...new Set(letters.slice(1))].sort());
    for (const g of az) for (const e of g.entries) expect(answersIndexLetter(e.title), e.title).toBe(g.letter);
    const ids = az.flatMap((g) => g.entries.map((e) => e.id));
    expect(ids.slice().sort()).toEqual(A.map((e) => e.id).filter((id) => id !== 'answers-main-page').sort());
    expect(ids).not.toContain('answers-main-page');
  });
  it('source lines split into title and collection; inline marks keep every character', () => {
    expect(answersSourceParts('~ [From “Pentecost” ~ Volume 6]')).toEqual({ title: '“Pentecost”', collection: 'Volume 6' });
    expect(answersSourceParts('~ [From “A ~ B” ~ Volume 2]')).toEqual({ title: '“A ~ B”', collection: 'Volume 2' });
    expect(answersSourceParts('Not a source line')).toBeNull();
    expect(answersInlinePieces('a **b** _c_\nd{{ref:John 3:16}}{{x}}')).toEqual([
      { t: 'a ', b: false, i: false }, { t: 'b', b: true, i: false }, { t: ' ', b: false, i: false },
      { t: 'c', b: false, i: true }, { t: '', br: true }, { t: 'd(John 3:16)', b: false, i: false },
    ]);
    expect(answersWordCount('**One** _two_ three\nfour')).toBe(4);
  });
  it('"Surprise me" lands only on a quote paragraph', () => {
    const op = answersOpenablePool(A, M);
    expect(op.length).toBeGreaterThan(2000);
    for (const { id, index } of op.slice(0, 400)) {
      const p = E(id).paragraphs[index];
      expect(p.align).toBe('justify');
      expect(isDateHead(p.text)).toBe(false);
    }
  });
  it('the reading path: start, then the first unread topic after the last one finished, then again', () => {
    const order = answersSiteOrder(A);
    expect(answersPathState(A, () => false, null)).toMatchObject({ kind: 'start', n: 0 });
    expect(answersPathState(A, () => false, null).entry.id).toBe('answers-main-page');
    const read = new Set([order[0].id, order[1].id]);
    const p = answersPathState(A, (id) => read.has(id), order[1].id);
    expect(p).toMatchObject({ kind: 'continue', n: 2 });
    expect(p.entry.id).toBe(order[2].id);
    read.add(order[3].id);
    // the next unread one is skipped past a topic already read
    expect(answersPathState(A, (id) => read.has(id), order[1].id).entry.id).toBe(order[2].id);
    read.add(order[2].id);
    expect(answersPathState(A, (id) => read.has(id), order[2].id).entry.id).toBe(order[4].id);
    expect(answersPathState(A, () => true, order[5].id).kind).toBe('again');
    // a topic that is not read is no pointer
    expect(answersPathState(A, () => false, order[9].id).kind).toBe('start');
    // after a restore the read marks are back, the topic finished last is not known
    const back = new Set(order.slice(0, 5).map((e) => e.id));
    expect(answersPathState(A, (id) => back.has(id), '')).toMatchObject({ kind: 'continue', n: 5 });
  });
  it('Charts & videos lists every item the sidecars name, nothing fetched', () => {
    const mi = answersMediaIndex(A, M);
    const named = (...kinds) => A.flatMap((e) => (M[e.id].media || []).filter((m) => kinds.includes(m.kind)).map((m) => m.url)).sort();
    const urls = (list) => list.map((m) => m.url).sort();
    expect(urls(mi.videos)).toEqual(named('video'));
    expect(urls(mi.lists)).toEqual(named('playlist', 'channel'));
    // every file a page names, and the PDF the Main Page links in its own words
    expect(urls(mi.files.filter((f) => f.id !== 'answers-main-page'))).toEqual(A.filter((e) => e.id !== 'answers-main-page')
      .flatMap((e) => (M[e.id].media || []).filter((m) => ['audio', 'pdf', 'download'].includes(m.kind)).map((m) => m.url)).sort());
    expect(mi.files[0].url).toMatch(/be_part\.pdf$/);
    expect(mi.charts.map((c) => c.src).sort()).toEqual([...new Set(A.flatMap((e) => (M[e.id].media || []).filter((m) => m.kind === 'image' && m.at !== -1).map((m) => m.src)))].sort());
    // in the site's reading order
    const place = (id) => answersSiteOrder(A).findIndex((e) => e.id === id);
    expect(mi.files.map((f) => place(f.id))).toEqual(mi.files.map((f) => place(f.id)).sort((x, y) => x - y));
    for (const v of mi.videos) expect(String(v.url)).toMatch(/^https:\/\/(www\.)?youtube\.com\/|^https:\/\/youtu\.be\//);
    for (const c of mi.charts) expect(c.ids.length).toBeGreaterThan(0);
  });
});

describe('Charts & videos words (f13)', () => {
  const idx = answersMediaIndex(A, M);
  it('a label is the site\'s, less the ▶️ its playlists open with; a PDF\'s extra lines come apart', () => {
    expect(idx.lists.map(answersMediaTitle)[1]).toBe('The Lord Speaks About The Sabbath (Video-Playlist)');
    const pdf = idx.files.find((m) => m.id === 'the-name-of-the-lord');
    expect(answersMediaTitle(pdf)).toBe('YAHUSHUA More Than a Man - Bible/Letter Study');
    expect(answersMediaLines(pdf)).toEqual(['Section Two: YahuShua The Messiah, The Son of God', 'Page 51 (PDF pg 52) "The Name of The Messiah Is YahuShua"']);
  });
  it('where each opens, in a word, and the landing row\'s summary', () => {
    expect(show(answersMediaSub(idx.videos[0], 'Main Page'))).toBe('Main Page~· YouTube');
    expect(answersMediaSource(idx.lists[0])).toBe('youtube.com/c/AnswersOnlyGodCanGive');
    expect(answersMediaSource(idx.lists[1])).toBe('');
    for (const f of idx.files) {
      expect(answersMediaSource(f), f.url).toBe(/\.pdf$/i.test(f.url) ? 'PDF' : /dropbox\.com/.test(f.url) ? 'Dropbox' : /bandcamp\.com/.test(f.url) ? 'Bandcamp' : answersMediaSource(f));
      expect(answersMediaSource(f), f.url).toBeTruthy();
    }
    const lists = idx.lists.filter((m) => m.kind === 'playlist').length;
    expect(show(answersMediaSummary(idx))).toBe(`${idx.charts.length}~charts, ${idx.videos.length}~videos, ${lists}~playlists and more`);
    expect(answersDomain('https://www.thevolumesoftruth.com/Main_Page')).toBe('thevolumesoftruth.com');
    expect(answersDomain('https://open.spotify.com/show/x?si=1')).toBe('open.spotify.com');
  });
  it('the tagline the landing paints before answers.js lands is the site\'s, word for word', () => {
    expect(ANSWERS_TAGLINE).toBe(ctx.ANSWERS_SITE_META.tagline);
  });
});

describe('search words (f06)', () => {
  const g = { entry: E('god-speaks-about-the-sabbath'), n: 18, total: 19, prose: false };
  it('a group\'s sub, the header, a title-only match and an index of categories', () => {
    expect(show(answersSearchSub(A, g))).toBe('The Fourth Commandment~· 18~of 19~passages match');
    expect(show(answersSearchSub(A, { ...g, n: 0 }))).toBe('The Fourth Commandment~· Title match');
    expect(show(answersSearchSub(A, { entry: E('false-doctrines-within-the-churches-of-men-regarding'), n: 6, total: 46, prose: true })))
      .toBe('False Doctrines index~· 6~of 46~categories match');
    expect(show(answersSearchSum({ matches: 73, groups: new Array(22) }))).toBe('In Answers~· 73~matches in 22~topics');
  });
  it('a topic the engine ranked (answers-ranked.js) with no passage holding every word: its place, and the topics found', () => {
    expect(show(answersSearchSub(A, { ...g, n: 0, titleHit: false }))).toBe('The Fourth Commandment');
    expect(show(answersSearchSub(A, { ...g, n: 0, titleHit: true }))).toBe('The Fourth Commandment~· Title match');
  });
  it('the header never counts matches over topics that hold none of the words ("2 matches in 124 topics")', () => {
    const near = { n: 0, titleHit: false }, holds = { n: 2, titleHit: false }, named = { n: 0, titleHit: true };
    expect(show(answersSearchSum({ matches: 0, groups: [near, near], ranked: true }))).toBe('In Answers~· Closest matches');
    expect(show(answersSearchSum({ matches: 2, groups: [holds, near, near], ranked: true }))).toBe('In Answers~· 3~topics');
    expect(show(answersSearchSum({ matches: 4, groups: [holds, holds, named], ranked: true }))).toBe('In Answers~· 4~matches in 3~topics');
  });
  it('only the False Doctrines index counts categories; other pages of prose count sections', () => {
    // Regarding the Trinity and the Mormons page have no source lines either: they are not indexes.
    expect(show(answersSearchSub(A, { entry: E('regarding-the-church-of-jesus-christ-of-latter-day-saints-mormons'), n: 1, total: 2, prose: true })))
      .toBe('The churches~· 1~of 2~sections match');
    // One section (or one passage) to the page: "1 of 1" says nothing, so it is a match.
    expect(show(answersSearchSub(A, { entry: E('regarding-the-trinity'), n: 1, total: 1, prose: true })))
      .toBe('Scripture & doctrine~· 1~match');
    expect(show(answersSearchSub(A, { entry: E('regarding-the-united-church-of-god'), n: 1, total: 1, prose: false })))
      .toBe('The churches~· 1~match');
  });
  it('a title-only result is not "0 matches"', () => {
    expect(show(answersSearchSum({ matches: 0, groups: new Array(1) }))).toBe('In Answers~· 1~topic by its title');
    expect(show(answersSearchSum({ matches: 0, groups: new Array(3) }))).toBe('In Answers~· 3~topics by their titles');
  });
  it('a hit\'s source line: title, collection, date', () => {
    const e = E('god-speaks-about-the-sabbath');
    const src = e.paragraphs.findIndex((p) => String(p.text).startsWith('~ [From “You Shall Not Desecrate the Sabbath”'));
    expect(show(answersHitSource(e, { src, date: '3/29/06', sec: '' }, (t) => t))).toBe('“You Shall Not Desecrate the Sabbath”~· Volume 3~· 3/29/06');
    expect(answersHitSource(e, { src: -1, date: '', sec: 'The Catholic Church' }, (t) => t)).toBe('The Catholic Church');
    // A verse between two letters (Romans 12) is not the next letter's: a search row names no source under it.
    const g = E('regarding-spiritual-gifts'), at = g.paragraphs.findIndex((p) => p.text.includes('For as in one body')), next = g.paragraphs.findIndex((p, i) => i > at && p.text.startsWith('~ ['));
    expect(answersHitSource(g, { index: at, src: next, date: '1/10/11', sec: '' }, (t) => t)).toBe('');
    expect(answersHitSource(g, { index: next - 1, src: next, date: '1/10/11', sec: '' }, (t) => t)).toContain('Gnashing Children');
  });
  it('closest topics for a typo; none for noise', () => {
    expect(answersClosest(A, 'sabath', answersShortTitle).map((e) => e.id)).toContain('god-speaks-about-the-sabbath');
    expect(answersClosest(A, 'forgivness', answersShortTitle).map((e) => answersShortTitle(e.title)).join('|')).toMatch(/Forgive/);
    expect(answersClosest(A, 'zzqq', answersShortTitle)).toEqual([]);
    // Real words Answers does not hold: these brought The Ascension of The Messiah, and worse.
    for (const q of ['depression', 'tattoos', 'alcohol', 'lonely']) expect([q, answersClosest(A, q, answersShortTitle).map((e) => e.title)]).toEqual([q, []]);
  });
  it('a hit on a source line reads as the page writes it, without its marks', () => {
    expect(show(answersSourceWords('~ [From “Christmas” ~ Volume 1]'))).toBe('From “Christmas”~· Volume 1');
    expect(answersSourceWords('The Lord came to me')).toBe('');
  });
});

describe('the retired screens (answers-retired.js)', () => {
  it('a subject that is one of the site\'s groups maps to it; the group keys are 1-12 and other', () => {
    for (const k of Object.values(ANSWERS_SUBJECT_GROUP)) expect(isAnswersGroupKey(k)).toBe(true);
    expect(ANSWERS_GROUP_SHORT[ANSWERS_SUBJECT_GROUP['walking-with-god']]).toBe('The walk of faith');
    expect(['0', '13', '1.5', '', null, 'x'].map(isAnswersGroupKey)).toEqual([false, false, false, false, false, false]);
    expect(answersRetiredPlace({ screen: 'answers-subject', letterId: 'marriage-family-and-body' })).toEqual({ screen: 'answers-group', letterId: '11' });
    expect(answersRetiredPlace({ screen: 'answers-entry', letterId: 'x' })).toEqual({ screen: 'answers-entry', letterId: 'x' });
  });
});

// ANS1 (mock a-about): the site's long sister-site names as short row names, the address under each.
describe('About this collection rows', () => {
  it('names the official pages short and puts their address under them', () => {
    expect(answersSisterRow({ label: 'Answers Only God Can Give - Official YouTube Channel', url: 'https://www.youtube.com/AnswersOnlyGodCanGive' }))
      .toEqual({ title: 'YouTube channel', sub: 'youtube.com/AnswersOnlyGodCanGive', label: 'Answers Only God Can Give YouTube channel, youtube.com/AnswersOnlyGodCanGive' });
    expect(answersSisterRow({ label: 'Answers Only God Can Give - Official Facebook Page', url: 'https://www.facebook.com/AnswersOnlyGodCanGive' }))
      .toMatchObject({ title: 'Facebook page', sub: 'facebook.com/AnswersOnlyGodCanGive' });
    expect(answersSisterRow({ label: 'Answers Only God Can Give - Official Twitter X Page', url: 'https://x.com/DailyTrumpet' }))
      .toMatchObject({ title: 'X page', sub: 'x.com/DailyTrumpet' });
    expect(answersSisterRow({ label: 'TheVolumesofTruth.com', url: 'https://www.thevolumesoftruth.com/Main_Page' }))
      .toMatchObject({ title: 'TheVolumesofTruth.com', sub: 'thevolumesoftruth.com' });
  });
});

/* intuit-fix #67: the site's copy date read "Captured 2026-10-19", a machine date with a word for a photo. It is
   "copied from <site> on Oct 19, 2026" wherever a footer or the About sheet names it. */
describe('answersCopiedOn (intuit-fix #67)', () => {
  it('says an ISO day the way a reader writes it', () => {
    expect(answersCopiedOn('2026-10-19')).toBe('Oct 19, 2026');
    expect(answersCopiedOn('2024-01-05')).toBe('Jan 5, 2024');
  });
  it('passes anything that is not a plain day through, and nothing stays nothing', () => {
    expect(answersCopiedOn('autumn 2026')).toBe('autumn 2026');
    expect(answersCopiedOn('')).toBe('');
    expect(answersCopiedOn(undefined)).toBe('');
  });
  it('no Answers screen still says "Captured"', () => {
    const here = dirname(fileURLToPath(import.meta.url));
    for (const f of ['../ui/screens/AnswersHome.jsx', '../ui/screens/AnswersMedia.jsx', '../ui/components/AnswersTopic.jsx', '../ui/sheets/AnswersSheets.jsx']) {
      const src = readFileSync(resolve(here, f), 'utf8');
      expect(src, f).not.toMatch(/['"]Captured|captured from|site\.capturedAt\b(?!\))/);
    }
  });
});
