// @ts-nocheck — node:vm corpus loading and partial fixture shapes, as AnswersHome.test.jsx
/* answers-extras — Saved answers (O5) and Share as a card (O6) on the real corpus and its sidecars. */
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { runInNewContext } from 'node:vm';
import { answersKeyParts, answersIsTopicKey, answersSaved, answersSavedSum, answersParaSource, answersCardFor } from './answers-extras.js';
import { answersIndexOf } from './answers-search.js';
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
});

describe('Saved answers read a key as the paragraph\'s id (address stage)', () => {
  const E = [{ id: 'topic', title: 'Topic', paragraphs: [{ text: 'zero' }, { text: 'inserted', bid: 9 }, { text: 'one', bid: 1 }, { text: 'two', bid: 2 }] }];
  it('answersIsTopicKey gives the paragraph\'s place today; an id no paragraph holds is null', () => {
    expect(answersIsTopicKey(E, 'wtlb:topic:9')).toEqual({ id: 'topic', index: 1 });
    expect(answersIsTopicKey(E, 'wtlb:topic:2')).toEqual({ id: 'topic', index: 3 });
    expect(answersIsTopicKey(E, 'wtlb:topic:40')).toBeNull();
  });
});
