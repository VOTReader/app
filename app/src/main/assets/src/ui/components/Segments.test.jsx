// @ts-nocheck
/* Segments: words published smaller or larger than those around them, or underlined (c89). Whatever is drawn round them, the text of
   the page stays segmentsDomText, character for character: marks, excerpts and the read-along count in it. */
import { describe, it, expect, afterEach } from 'vitest';
import { render, cleanup } from '@testing-library/react';
import { Segments } from './Segments.jsx';
import { segmentsDomText } from '../../utils/segment-dom-text.js';

afterEach(cleanup);
const draw = (segments, props = {}) => render(<p><Segments segments={segments} {...props} /></p>).container.firstChild;

describe('Segments: size and underline', () => {
  it('a small and a large run stand in a span of their own, and keep their own kind', () => {
    const segs = [{ t: 'text', v: 'Hear: ' }, { t: 'italic', v: 'A still small voice.', size: 'small' }, { t: 'bold-italic', v: ' I AM LORD!', size: 'large' }];
    const p = draw(segs);
    expect(p.querySelector('.seg-small').textContent).toBe('A still small voice.');
    expect(p.querySelector('.seg-small .italic-text')).toBeTruthy();
    expect(p.querySelector('.seg-large .bold-italic').textContent).toBe(' I AM LORD!');
    expect(p.textContent).toBe(segmentsDomText(segs));
  });

  it('an underlined word is underlined, and only it; the space before it is not', () => {
    const segs = [{ t: 'text', v: 'have been purchased,' }, { t: 'text', v: 'redeemed', u: true }, { t: 'text', v: ' and chosen' }];
    const p = draw(segs);
    expect([...p.querySelectorAll('u')].map((u) => u.textContent)).toEqual(['redeemed']);
    expect(p.textContent).toBe('have been purchased, redeemed and chosen');
    expect(p.textContent).toBe(segmentsDomText(segs));
  });

  it('both at once, on words the guard sets a space before', () => {
    const segs = [{ t: 'italic', v: 'says' }, { t: 'italic', v: 'The Lord', u: true, size: 'large' }, { t: 'fn', v: '1' }, { t: 'text', v: 'Amen', size: 'small' }];
    const p = draw(segs);
    expect(p.querySelector('u .seg-large').textContent).toBe('The Lord');
    expect(p.textContent).toBe(segmentsDomText(segs));
  });

  it('a link in a small paragraph is still a link, by its label', () => {
    const link = { t: 'letter-link', label: 'The Shadow of The Almighty', link: { letterTitle: 'x' }, size: 'small' };
    const segs = [{ t: 'italic', v: 'Interpretation: ', size: 'small' }, link, { t: 'italic', v: ', on the following page.', size: 'small' }];
    const opened = [];
    const p = draw(segs, { onInAppLink: (l) => opened.push(l), onLetterClick: (l) => opened.push(l) });
    expect(p.textContent).toBe(segmentsDomText(segs));
    p.querySelector('.seg-small .letter-link-ref').click();
    expect(opened).toHaveLength(1);
  });

  it('a run with neither is drawn as it always was', () => {
    expect(draw([{ t: 'text', v: 'Hear Me.' }]).innerHTML).not.toMatch(/<u>|seg-/);
  });
});
