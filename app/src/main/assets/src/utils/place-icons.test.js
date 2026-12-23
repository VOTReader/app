/* Every place's picture is one UiIcon can draw: a name with no drawing would leave the row's lead empty, with no error. */
import { describe, it, expect } from 'vitest';
import { PLACE_ICONS, UI_ICONS } from '../ui/components/UiIcon.jsx';
import { collectionIcon, entryIcon, studyIcon, subjectIcon } from './place-icons.js';

const drawn = (/** @type {string} */ name) => name in UI_ICONS || name in PLACE_ICONS;

describe('place-icons', () => {
  it('names only icons that are drawn', () => {
    const named = ['bible', 'rebuke', 'wtlb1', 'wtlb2', 'blessed', 'flock', 'timothy', 'holydays', 'answers', 'garden', 'one', 'v3', 'bibstud'].map(collectionIcon)
      .concat(['more-than-a-man', 'matthew-study', 'purity', 'state-of-the-dead', 'grace-and-the-law', 'lamb-of-god', 'trinity-exposed', 'odds-chart', 'a-new-study'].map(studyIcon))
      .concat(['other', '1', '2', '3', '4', '5', '6', '7', '8', '9', '10', '11', '12', '99'].map(subjectIcon));
    expect(named.filter((n) => !drawn(n))).toEqual([]);
  });

  it('gives every study its own picture', () => {
    const own = ['more-than-a-man', 'matthew-study', 'purity', 'state-of-the-dead', 'grace-and-the-law', 'lamb-of-god', 'trinity-exposed', 'odds-chart'].map(studyIcon);
    expect(new Set(own).size).toBe(own.length);
    expect(own).not.toContain('studies');
  });

  it('a volume, or a collection it has never heard of, wears the letters\u2019 scroll', () => {
    expect(['one', 'seven', 'v7', '', 'a-new-collection'].map(collectionIcon)).toEqual(['letters', 'letters', 'letters', 'letters', 'letters']);
  });

  it('tells a History row by what was read', () => {
    expect(entryIcon({ type: 'chapter', bookId: 'john' })).toBe('bible');
    expect(entryIcon({ type: 'study-chapter', studyId: 'purity' })).toBe('drop');
    expect(entryIcon({ type: 'letter', volumeScreen: 'no-such-index' })).toBe('letters');
  });
});
