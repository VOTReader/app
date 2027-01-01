import { describe, it, expect } from 'vitest';
import { splitFormatBInline } from './format-b-inline.js';

describe('splitFormatBInline', () => {
  it('captures an _italic_ span that closes AFTER a soft line break (the bug)', () => {
    // This is the shape that rendered literal underscores on screen: the closing
    // marker sits after \n\n, so the old per-line `.*?` parse never paired it.
    expect(splitFormatBInline('_a\n\nb_')).toEqual(['', '_a\n\nb_', '']);
  });

  it('captures {{ref:…}} and {{nav:…}} markers', () => {
    expect(splitFormatBInline('see {{ref:John 3:16}} now')).toEqual(['see ', '{{ref:John 3:16}}', ' now']);
    expect(splitFormatBInline('{{nav:esther:7}}')).toEqual(['', '{{nav:esther:7}}', '']);
  });

  it('captures a [From "…" ~ Volume N] attribution', () => {
    expect(splitFormatBInline('~ [From "Grafted In" ~ Volume 3]'))
      .toEqual(['~ ', '[From "Grafted In" ~ Volume 3]', '']);
  });
});
