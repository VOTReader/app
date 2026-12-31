// @ts-nocheck — node:vm corpus loading and partial fixture shapes, as AnswersHome.test.jsx
/* answers-extras — Saved answers (O5) and Share as a card (O6) on the real corpus and its sidecars. */
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { runInNewContext } from 'node:vm';
import {
  answersKeyParts, answersIsTopicKey, answersSaved, answersSavedSum, answersParaSource, answersCardFor, answersCardWords,
  answersShownText, answersWrap, answersCardLayout, ANSWERS_CARD_THEMES, ANSWERS_CARD_SITE, answersLinkOnly,
} from './answers-extras.js';
import { answersIndexOf, answersSearch } from './answers-search.js';
import { answersSiteOrder } from './answers-site.js';
import { answersHitSource } from './answers-browse.js';

const DATA = resolve(dirname(fileURLToPath(import.meta.url)), '..', 'data');
const ctx = {};
runInNewContext(readFileSync(resolve(DATA, 'answers.js'), 'utf8') + ';this.A=ANSWERS;', ctx);
runInNewContext(readFileSync(resolve(DATA, 'answers-meta.js'), 'utf8') + ';this.M=ANSWERS_META;', ctx);
const A = ctx.A;
const META = ctx.M;
const byId = (id) => A.find((e) => e.id === id);
const NB = (s) => s.replace(/\u00a0/g, ' ');

const mark = (gid, start, text, kind = 'highlight', extra = {}) => ({ id: gid + '-' + start, groupId: gid, kind, color: 'yellow', start, end: start + text.length, text, ...extra });

describe('Saved answers (O5)', () => {
  it('reads only Answers topic paragraphs: a wtlb key of another collection, a letter key and a bad index are not Answers', () => {
    expect(answersKeyParts('wtlb:god-speaks-about-the-sabbath:12')).toEqual({ id: 'god-speaks-about-the-sabbath', index: 12 });
    expect(answersKeyParts('letter:the-one-who-stays-lets:3')).toBeNull();
    expect(answersKeyParts('wtlb:x:-1')).toBeNull();
    expect(answersKeyParts('wtlb:x:two')).toBeNull();
    // Number() reads all of these as numbers; a paragraph index is digits and nothing else.
    for (const bad of ['wtlb:x:', 'wtlb:x: 3', 'wtlb:x:1e2', 'wtlb:x:0x1', 'wtlb:x:3.0']) expect(answersKeyParts(bad)).toBeNull();
    expect(answersKeyParts('wtlb:x:0')).toEqual({ id: 'x', index: 0 });
    expect(answersIsTopicKey(A, 'wtlb:god-speaks-about-the-sabbath:12')).toEqual({ id: 'god-speaks-about-the-sabbath', index: 12 });
    expect(answersIsTopicKey(A, 'wtlb:devotion:3')).toBeNull();
    expect(answersIsTopicKey(null, 'wtlb:god-speaks-about-the-sabbath:12')).toBeNull();
  });

  it('groups by topic in the site\'s order and each topic in reading order; a mark across paragraphs is one, a note keeps its words', () => {
    const all = {
      'wtlb:god-speaks-about-the-sabbath:9': [mark('g2', 4, 'Remember the Sabbath')],
      'wtlb:god-speaks-about-the-sabbath:2': [mark('g1', 0, 'Thus says'), mark('n1', 20, 'keep My Sabbaths', 'note')],
      'wtlb:there-is-no-other:5': [mark('g3', 0, 'first half', 'underline')],
      'wtlb:there-is-no-other:6': [mark('g3', 0, 'second half', 'underline')],
      'wtlb:devotion:1': [mark('w1', 0, 'Words To Live By, not Answers')],
      'bible:genesis:1:1': [mark('b1', 0, 'In the beginning')],
      'wtlb:there-is-no-other:7': [{ id: 'bk', groupId: 'bk', kind: 'bookmark', start: 0, text: 'not a mark' }],
    };
    const s = answersSaved(A, all, (gid) => (gid === 'n1' ? '  Keep this one.  ' : ''));
    expect(s.topics.map((t) => t.entry.id)).toEqual(['there-is-no-other', 'god-speaks-about-the-sabbath']);
    expect(s.topics[0].items).toEqual([{ gid: 'g3', kind: 'underline', index: 5, start: 0, text: 'first half second half', words: 'first half', note: '', created: 0 }]);
    expect(s.topics[1].items.map((i) => [i.gid, i.index, i.text, i.note])).toEqual([
      ['g1', 2, 'Thus says', ''], ['n1', 2, 'keep My Sabbaths', 'Keep this one.'], ['g2', 9, 'Remember the Sabbath', ''],
    ]);
    expect([s.marks, s.notes]).toEqual([3, 1]);
    expect(NB(answersSavedSum(s))).toBe('4 highlights and notes in 2 topics');
  });

  it('a page outside the site\'s menu still lists, after the site\'s order', () => {
    // (the site has none since 2026-12-31: one made up, with no place in the menu)
    const orphan = { id: 'a-page-outside-the-menu', title: 'A Page Outside the Menu' }, B = [...A, orphan];
    const order = answersSiteOrder(B).map((e) => e.id);
    expect(order).not.toContain(orphan.id);
    const last = order[order.length - 1];
    const all = { ['wtlb:' + orphan.id + ':1']: [mark('o', 0, 'outside')], ['wtlb:' + last + ':1']: [mark('l', 0, 'last')],
      'wtlb:answers-main-page:1': [mark('m', 0, 'main')] };
    expect(answersSaved(B, all).topics.map((t) => t.entry.id)).toEqual(['answers-main-page', last, orphan.id]);
  });

  it('counts in words: highlights, notes, or both; nothing at all is no line', () => {
    const t = [{}, {}];
    expect(NB(answersSavedSum({ topics: [{}], marks: 1, notes: 0 }))).toBe('1 highlight in 1 topic');
    expect(NB(answersSavedSum({ topics: t, marks: 0, notes: 2 }))).toBe('2 notes in 2 topics');
    expect(NB(answersSavedSum({ topics: [{}], marks: 1, notes: 1 }))).toBe('2 highlights and notes in 1 topic');
    expect(answersSavedSum({ topics: [], marks: 0, notes: 0 })).toBe('');
    expect(answersSaved(A, {}).topics).toEqual([]);
    expect(answersSaved(null, { 'wtlb:there-is-no-other:1': [mark('a', 0, 'x')] }).topics).toEqual([]);
  });

  it('a paragraph\'s source is the one a search hit shows for it', () => {
    const idx = answersIndexOf(A);
    const g = answersSearch(idx, 'sabbath', {}).groups.find((x) => x.entry.id === 'god-speaks-about-the-sabbath');
    const item = idx.find((t) => t.entry === g.entry);
    expect(answersParaSource(item, g.first.index, null)).toEqual(g.first);
    expect(answersParaSource(item, g.first.index, null)).toEqual({ index: 2, src: 10, date: '3/29/06', sec: '' });
  });
});

describe('Share as a card (O6)', () => {
  const idx = answersIndexOf(A);
  const itemOf = (e) => idx.find((t) => t.entry === e);

  it('cites the source line that closes the passage, with its date; a page of prose cites its section and title', () => {
    const e = byId('god-speaks-about-the-sabbath');
    expect(answersCardFor(e, itemOf(e), 2, '  Remember the Sabbath day  ', META[e.id].sections))
      .toEqual({ passage: 'Remember the Sabbath day', cite: '“You Shall Not Desecrate the Sabbath” · Volume 3', date: '3/29/06' });
    const fd = byId('false-doctrines-within-the-churches-of-men-regarding');
    const card = answersCardFor(fd, itemOf(fd), 10, 'x', META[fd.id].sections);
    expect(card.cite).toBe('Capital Punishment · ' + fd.title);
    expect(card.date).toBe('');
  });

  it('gives no letter\'s name to a verse the site quotes, or to words of its own, between two letters', () => {
    const of = (id, says) => {
      const e = byId(id), at = e.paragraphs.findIndex((p) => p.text.includes(says)), item = itemOf(e), sections = META[id].sections;
      const { cite, date } = answersCardFor(e, item, at, 'x', sections);
      return [cite, date, answersHitSource(e, answersParaSource(item, at, sections), (t) => t)];   // the card, its date, the line in Saved answers
    };
    expect(of('regarding-spiritual-gifts', 'For as in one body we have many members')).toEqual(['Romans 12:4-8 · Regarding Spiritual Gifts', '', 'Romans 12:4-8']);
    expect(of('the-name-of-the-lord', '** means:')).toEqual(['YahuShua · The Name of The Lord', '', 'YahuShua']);
    expect(of('regarding-what-is-an-abomination-to-the-lord', 'Study to show yourself approved')[0]).not.toMatch(/Volume/);
    expect(of('regarding-spiritual-gifts', 'And what is a prophet? Is he not a man')[0]).toBe('“Gnashing Children” · The Lord\'s Rebuke');   // the letter's own words keep it
  });

  it('shows a paragraph as the page draws it: marks out, a cite as (X), its breaks kept', () => {
    expect(answersShownText('**Thus says** _The Lord_ {{ref:John 3:16}}\nsecond line')).toBe('Thus says The Lord (John 3:16)\nsecond line');
    expect(answersShownText('A _wall_{{ref:John 3:16}}, a door,{{ref:John 10:9}} {{ref:John 1:1}}')).toBe('A wall (John 3:16), a door, (John 10:9) (John 1:1)');
    expect(answersShownText('“{{ref:John 3:16}} says')).toBe('“(John 3:16) says');
    expect(answersCardWords('one two\nthree')).toBe(3);
    expect(answersCardWords('A wall (John 3:16)'), 'as many as it was with the cite against the word').toBe(answersCardWords('A wall(John 3:16)'));
    expect(answersCardWords(Array(81).fill('w').join(' '))).toBe(81);
  });

  it('wraps at word boundaries, keeps hard breaks, splits only a word longer than the line', () => {
    const m = (s) => s.length * 10;
    expect(answersWrap('aa bb cc dd', 50, m)).toEqual(['aa bb', 'cc dd']);
    expect(answersWrap('a\n\nb', 100, m)).toEqual(['a', '', 'b']);
    // Fix list 34: a word wider than the line ran off the card's right edge; it breaks to fit (was: stood alone, uncut).
    expect(answersWrap('supercalifragilistic x', 50, m)).toEqual(['super', 'calif', 'ragil', 'istic', 'x']);
    expect(answersWrap('go to www.youtube.com/thevolumesoftruth now', 100, m).every((l) => m(l) <= 100)).toBe(true);
  });

  it('a line that is only a link does not count as a sentence to open a card on (fix list 34)', () => {
    expect(answersLinkOnly('www.youtube.com')).toBe(true);
    expect(answersLinkOnly(' https://thevolumesoftruth.com/x. ')).toBe(true);
    expect(answersLinkOnly('See www.youtube.com for more.')).toBe(false);
    expect(answersLinkOnly('Thus says The Lord.')).toBe(false);
  });

  it('never opens a line with the cite\'s "·" (idea sweep 10-22, s30.3)', () => {
    const m = (s) => s.length * 10;
    // "“Punishment” ·" is 140 wide against 130: the separator stays with its word all the same
    expect(answersWrap('“Punishment” · Volume 7', 130, m)).toEqual(['“Punishment” ·', 'Volume 7']);
  });

  it('lays the passage out large when short and smaller when long, always above the foot, the site last', () => {
    const measurer = (font) => { const px = parseInt(font.replace('italic ', ''), 10); return (s) => s.length * px * 0.5; };
    const short = answersCardLayout({ passage: 'I AM The Lord.', cite: '“Title” · Volume 1', date: '1/2/03' }, measurer, 'serif');
    const long = answersCardLayout({ passage: Array(80).fill('righteousness').join(' '), cite: '“Title” · Volume 1', date: '' }, measurer, 'serif');
    expect(short.size).toBe(48);
    expect(long.size).toBeLessThan(48);
    for (const L of [short, long]) {
      expect(L.lines[L.lines.length - 1].y).toBeLessThan(L.rule);
      expect(L.foot[L.foot.length - 1]).toMatchObject({ text: ANSWERS_CARD_SITE.toUpperCase(), gold: true });
      expect(L.foot.every((f) => f.y > L.rule && f.y <= L.H - L.pad)).toBe(true);
    }
    expect(short.foot.map((f) => f.text)).toEqual(['“Title” · Volume 1', '1/2/03', ANSWERS_CARD_SITE.toUpperCase()]);
    expect(long.foot.map((f) => f.text)).toEqual(['“Title” · Volume 1', ANSWERS_CARD_SITE.toUpperCase()]);
  });

  it('three themes: Parchment, Ink, Night', () => {
    expect(ANSWERS_CARD_THEMES.map((t) => t.label)).toEqual(['Parchment', 'Ink', 'Night']);
  });
});

describe('tests-9 item 12 — uncovered branches', () => {
  const idx = answersIndexOf(A);

  it('answersKeyParts on a falsy key, and saved answers with an undefined entry list, a mark with no groupId or text', () => {
    expect(answersKeyParts(null)).toBeNull();
    expect(answersKeyParts('')).toBeNull();
    expect(answersKeyParts(undefined)).toBeNull();
    expect(answersSaved(A, { 'wtlb:there-is-no-other:1': undefined }).topics).toEqual([]);
    const s = answersSaved(A, { 'wtlb:there-is-no-other:3': [{ id: 'solo-0', kind: 'highlight', start: 0 }] });
    expect(s.topics[0].items).toEqual([{ gid: 'solo-0', kind: 'highlight', index: 3, start: 0, text: '', words: '', note: '', created: 0 }]);
    expect([s.marks, s.notes]).toEqual([1, 0]);
  });

  it('created stamps keep the earliest, and a later paragraph re-roots the group; same-paragraph segs sort by start', () => {
    const all = {
      'wtlb:there-is-no-other:5': [mark('c', 0, 'first', 'highlight', { created: 200 })],
      'wtlb:there-is-no-other:2': [mark('c', 10, 'late', 'highlight', { created: 300 }), mark('c', 0, 'early', 'highlight', { created: 50 })],
    };
    const s = answersSaved(A, all);
    expect(s.topics[0].items).toEqual([{ gid: 'c', kind: 'highlight', index: 2, start: 0, text: 'early late first', words: 'early', note: '', created: 50 }]);
  });

  it('a note with no noteOf keeps no words; a topic first in the site order sorts first', () => {
    const noted = answersSaved(A, { 'wtlb:there-is-no-other:4': [mark('n', 0, 'noted', 'note')] });
    expect(noted.topics[0].items[0].note).toBe('');
    expect(noted.notes).toBe(1);
    const first = answersSiteOrder(A)[0];
    const other = A.find((x) => x.id !== first.id);
    const s = answersSaved(A, {
      ['wtlb:' + first.id + ':1']: [mark('f', 0, 'first-topic')],
      ['wtlb:' + other.id + ':1']: [mark('o', 0, 'other')],
    });
    expect(s.topics.map((t) => t.entry.id)).toEqual([first.id, other.id]);
  });

  it('a card whose words run on past the source line is signed with the topic; up to it, or with it, with the letter', () => {
    const e = byId('there-is-no-other'), item = idx.find((t) => t.entry === e), sec = META[e.id].sections;
    expect(answersCardFor(e, item, 1, 'words', sec, 2)).toMatchObject({ cite: '“The Alarm of War” · Volume 7', date: '7/5/10' });
    expect(answersCardFor(e, item, 1, 'words', sec, 5)).toMatchObject({ cite: 'THERE IS NO OTHER', date: '' });
    // the ✦ under the source line, taken along by the finger, is of no other letter
    expect(e.paragraphs[3].text).toBe('✦');
    expect(answersCardFor(e, item, 1, 'words\n\n✦', sec, 3)).toEqual({ passage: 'words', cite: '“The Alarm of War” · Volume 7', date: '7/5/10' });
  });

  it('the dated line over a passage is of its letter too: the card and the mark that begin there say so', () => {
    const e = byId('there-is-no-other'), item = idx.find((t) => t.entry === e);
    expect(e.paragraphs[0].text).toContain('From The Lord, Our God and Savior');
    expect(answersCardFor(e, item, 0, 'words', META[e.id].sections)).toMatchObject({ cite: '“The Alarm of War” · Volume 7', date: '7/5/10' });
    expect(answersParaSource(item, 0, null)).toEqual({ index: 0, src: 2, date: '7/5/10', sec: '' });
  });

  it('a paragraph source with no matching passage, a direct src match, and the section fallbacks', () => {
    const e = byId('god-speaks-about-the-sabbath');
    const item = idx.find((t) => t.entry === e);
    expect(answersParaSource(item, 999, null)).toEqual({ index: 999, src: -1, date: '', sec: '' });
    expect(answersParaSource(item, 10, null)).toEqual({ index: 10, src: 10, date: '3/29/06', sec: '' });
    expect(answersParaSource(null, 0, null)).toEqual({ index: 0, src: -1, date: '', sec: '' });
    expect(answersParaSource(null, 0, [{ at: 0, level: 1, title: 'Top Section' }]))
      .toEqual({ index: 0, src: -1, date: '', sec: 'Top Section' });
    expect(answersParaSource(null, 5, [{ at: 0, level: 1, title: 'Top' }, { at: 5, level: 2, title: 'Sub' }]))
      .toEqual({ index: 5, src: -1, date: '', sec: 'Top' });
  });

  it('card words and links on empty input, and a card with no entry or passage', () => {
    expect(answersCardWords(null)).toBe(0);
    expect(answersCardWords('')).toBe(0);
    expect(answersLinkOnly(null)).toBe(false);
    expect(answersLinkOnly('')).toBe(false);
    const m = (s) => s.length * 10;
    expect(answersWrap(null, 100, m)).toEqual(['']);
    expect(answersWrap('', 100, m)).toEqual(['']);
    const e = byId('god-speaks-about-the-sabbath');
    const item = idx.find((t) => t.entry === e);
    expect(answersCardFor(null, item, 2, 'words', META[e.id].sections))
      .toEqual({ passage: 'words', cite: '', date: '3/29/06' });
    expect(answersCardFor(e, item, 2, null, META[e.id].sections).passage).toBe('');
  });

  it('a passage that fits at no size lays out at 24px', () => {
    const measurer = (font) => { const px = parseInt(font.replace('italic ', ''), 10); return (s) => s.length * px * 0.5; };
    const huge = answersCardLayout({ passage: Array(2000).fill('righteousness').join(' '), cite: '“Title” · Volume 1', date: '' }, measurer, 'serif');
    expect(huge.size).toBe(24);
    expect(huge.lines.length).toBeGreaterThan(0);
  });

  it('the falsy sides of the small fallbacks: a note whose body is empty, a dateless passage, a titleless section', () => {
    const noted = answersSaved(A, { 'wtlb:there-is-no-other:4': [mark('n2', 0, 'noted', 'note')] }, () => '');
    expect(noted.topics[0].items[0].note).toBe('');
    expect(answersParaSource({ passages: [{ src: 5, paras: [{ index: 5 }] }] }, 5, null))
      .toEqual({ index: 5, src: 5, date: '', sec: '' });
    expect(answersParaSource(null, 0, [{ at: 0, level: 1, title: '' }]))
      .toEqual({ index: 0, src: -1, date: '', sec: '' });
  });
});

describe('Saved answers read a key as the paragraph\'s id (address stage)', () => {
  const E = [{ id: 'topic', title: 'Topic', paragraphs: [{ text: 'zero' }, { text: 'inserted', bid: 9 }, { text: 'one', bid: 1 }, { text: 'two', bid: 2 }] }];
  it('answersIsTopicKey gives the paragraph\'s place today; an id no paragraph holds is null', () => {
    expect(answersIsTopicKey(E, 'wtlb:topic:9')).toEqual({ id: 'topic', index: 1 });
    expect(answersIsTopicKey(E, 'wtlb:topic:2')).toEqual({ id: 'topic', index: 3 });
    expect(answersIsTopicKey(E, 'wtlb:topic:40')).toBeNull();
  });
  it('the saved list orders by place, and a mark on an unknown id is listed after the topic\'s paragraphs, as the live build did (REFUTE 3)', () => {
    const mk = (id, text) => [{ id, groupId: id, kind: 'highlight', start: 0, end: text.length, text, created: 1 }];
    const all = { 'wtlb:topic:2': mk('a', 'two'), 'wtlb:topic:9': mk('b', 'inserted'), 'wtlb:topic:40': mk('c', 'gone') };
    const s = answersSaved(E, all);
    expect(s.topics[0].items.map((i) => [i.text, i.index])).toEqual([['inserted', 1], ['two', 3], ['gone', 4 + 40]]);
    expect(s.marks).toBe(3);
    expect(Object.keys(all)).toContain('wtlb:topic:40');
  });
});
