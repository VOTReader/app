import { describe, it, expect } from 'vitest';
import { chapterName, psalmName } from './chapter-name.js';

describe('a chapter by its name', () => {
  it('one psalm is a Psalm, several are Psalms, every other book keeps its title', () => {
    expect(chapterName('John', 3)).toBe('John 3');
    expect(chapterName('Psalms', 23)).toBe('Psalm 23');
    expect(chapterName('Psalms', '23:1-6')).toBe('Psalm 23:1-6');
    expect(chapterName('Psalms', '119:176')).toBe('Psalm 119:176');
    expect(chapterName('Psalms', '1-4')).toBe('Psalms 1-4');
    expect(chapterName('Psalms', '42-43')).toBe('Psalms 42-43');
  });
  it('a name kept before is said right where it is shown', () => {
    expect(psalmName('Psalms 23:1')).toBe('Psalm 23:1');
    expect(psalmName('Psalms 23 - Proverbs 3')).toBe('Psalm 23 - Proverbs 3');
    expect(psalmName('Psalms 1, 3')).toBe('Psalms 1, 3');
    expect(psalmName('Psalms')).toBe('Psalms');
    expect(psalmName('My Psalms 5 list')).toBe('My Psalm 5 list');
    expect(psalmName(null)).toBe('');
  });
  it('and a link made on a study note, which kept the id of the note\'s block for its name', () => {
    expect(psalmName('Matthew 5:22-s1')).toBe('Matthew 5:22 (study note)');
    expect(psalmName('Matthew 5:3-v0')).toBe('Matthew 5:3 (study note)');
    expect(psalmName('Matthew 5:panel-s15')).toBe('Matthew 5 (study notes)');
    expect(psalmName('Matthew 5:panel-v2 and Mark 9:45')).toBe('Matthew 5 (study notes) and Mark 9:45');
    expect(psalmName('John 3:16-18')).toBe('John 3:16-18');
  });
});
