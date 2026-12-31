/* The hover chip's place (panels.jsx TipChip): whole inside the web, whatever it holds. */
import { describe, it, expect } from 'vitest';
import { render } from '@testing-library/react';
import { TipChip } from './panels.jsx';

const note = { kind: 'underlay', source: { label: 'Matthew 5:17-18' }, target: null, sourceName: 'Grace AND The Law', joins: 'Bible Studies' };
const at = (y) => /** @type {HTMLElement} */ (render(<TipChip info={{ info: note, x: 100, y }} viewport={{ W: 2560, H: 1600, DPR: 2 }} />).container.querySelector('.sw-tip')).style;

describe('the hover chip', () => {
  // it left itself 138 px at the foot; My Web's four lines are up to 200, and their last ones were cut
  it('stands under the pointer, and over it in the lower half, where it could run off the foot', () => {
    expect(at(300)).toMatchObject({ top: '316px', bottom: '' });
    expect(at(700)).toMatchObject({ top: '', bottom: 'calc(100% - 684px)' });
  });
});
