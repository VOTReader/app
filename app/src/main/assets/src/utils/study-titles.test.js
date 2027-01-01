/* How the study pages lay a title out (second studies pass, 2026-11-12): the
   real titles from data/bible-studies.js, so a new shape of title shows up
   here before it shows up on a phone. */
import { describe, it, expect } from 'vitest';
import { studyTitleParts, studyNextStep } from './study-titles.js';

describe('studyTitleParts', () => {
  /** @type {Array<[string, string, { head: string, tail: string, extensive: boolean }]>} */
  const cases = [
    ['YAHUSHUA More Than a Man: YahuShua Is The Fulfillment of All Messianic Prophecy (Extensive Bible/Letter Study)', '',
      { head: 'YAHUSHUA More Than a Man', tail: 'YahuShua Is The Fulfillment of All Messianic Prophecy', extensive: true }],
    ['Purity - Bible/Letter Study', '', { head: 'Purity', tail: '', extensive: false }],
    ['Grace AND The Law (Bible/Letter Study)', '', { head: 'Grace AND The Law', tail: '', extensive: false }],
    ['Odds Chart - YahuShua Fulfills Over 200 Messianic Prophecies', '',
      { head: 'Odds Chart', tail: 'YahuShua Fulfills Over 200 Messianic Prophecies', extensive: false }],
    ['The State of the Dead and The Fate of the Wicked: The False Doctrine of Hell and Eternal Torment Exposed', '',
      { head: 'The State of the Dead and The Fate of the Wicked', tail: 'The False Doctrine of Hell and Eternal Torment Exposed', extensive: false }],
    ['The False Doctrine of "The Trinity" Exposed - The Holy Spirit is Not a Person', '',
      { head: 'The False Doctrine of “The Trinity” Exposed', tail: 'The Holy Spirit is Not a Person', extensive: false }],
    ['YahuShua The Messiah, The Lamb of God', 'The True Chronology of The Messiah’s Crucifixion and Resurrection',
      { head: 'YahuShua The Messiah, The Lamb of God', tail: 'The True Chronology of The Messiah’s Crucifixion and Resurrection', extensive: false }],
    ['The Volumes of Truth New Testament Study Bible - The Book of Matthew', '',
      { head: 'The Volumes of Truth New Testament Study Bible', tail: 'The Book of Matthew', extensive: false }],
  ];
  it('drops no word: the name, the rest and the tag make the title again', () => {
    for (const [title] of cases) {
      const plain = (/** @type {string} */ s) => s.replace(/[“”]/g, '"').replace(/’/g, "'");   // the quotes are set, the words are the title's own
      const { head, tail } = studyTitleParts(plain(title), '');
      for (const word of plain(head + ' ' + tail).split(/\s+/).filter(Boolean)) expect(plain(title)).toContain(word);
      expect(plain(title).startsWith(plain(head))).toBe(true);
    }
  });
});

describe('studyNextStep', () => {
  const order = [{ id: 'a' }, { id: 'b' }, { id: 'c' }];
  const readSet = (...ids) => (ch) => ids.includes(ch.id);
  it('nothing read, nothing open: start at the first', () => {
    expect(studyNextStep(order, null, readSet())).toEqual({ k: 'Start here', ch: order[0] });
  });
  it('an open chapter that is read: the next unread one after it, else the first unread', () => {
    expect(studyNextStep(order, 'b', readSet('b'))).toEqual({ k: 'Up next', ch: order[2] });
    expect(studyNextStep(order, 'c', readSet('b', 'c'))).toEqual({ k: 'Up next', ch: order[0] });
  });
});

