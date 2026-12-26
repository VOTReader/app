// @ts-nocheck
/* Segments: words published smaller or larger than those around them, or underlined (c89). Whatever is drawn round them, the text of
   the page stays segmentsDomText, character for character: marks, excerpts and the read-along count in it. */
import { describe, it, expect, afterEach } from 'vitest';
import { render, cleanup } from '@testing-library/react';
import { Segments } from './Segments.jsx';
import { segmentsDomText } from '../../utils/segment-dom-text.js';

afterEach(cleanup);
const draw = (segments, props = {}) => render(<p><Segments segments={segments} {...props} /></p>).container.firstChild;

describe('Segments: bold', () => {
  it('stands upright in its own kind, a reference in it still opens, and the page\'s text is the published line', () => {
    const segs = [{ t: 'text', v: 'Your throne, ' }, { t: 'bold', v: 'O God' }, { t: 'text', v: ', is forever. ' }, { t: 'bold', v: 'Amen (see {{ref:Psalm 45:6}})' }];
    const opened = [];
    const p = draw(segs, { onScripClick: (r) => opened.push(r) });
    expect(p.querySelector('.bold-text').textContent).toBe('O God');
    expect(p.querySelector('.bold-italic, .italic-text')).toBeNull();
    p.querySelector('.inline-scrip-ref').click();
    expect(opened).toEqual(['Psalm 45:6']);
    expect(p.textContent).toBe('Your throne, O God, is forever. Amen (see Psalm 45:6)');
    expect(p.textContent).toBe(segmentsDomText(segs));
  });
});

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

  it('a bold word in an underlined passage: one line under both, the space between them too', () => {
    const segs = [{ t: 'text', v: 'And ' }, { t: 'text', v: 'He', u: true }, { t: 'bold-italic', v: 'breathed', u: true }, { t: 'text', v: 'on them', u: true }, { t: 'text', v: 'then.' }];
    const p = draw(segs);
    expect([...p.querySelectorAll('u')].map((u) => u.textContent)).toEqual(['He', ' breathed', ' on them']);
    expect(p.textContent).toBe('And He breathed on them then.');
    expect(p.textContent).toBe(segmentsDomText(segs));
  });

  it('upright bold is a kind of its own', () => {
    const p = draw([{ t: 'text', v: 'He is' }, { t: 'bold', v: 'risen' }]);
    expect(p.querySelector('.bold-text').textContent).toBe(' risen');
    expect(p.querySelector('.bold-italic')).toBeNull();
  });

  it('a run with neither is drawn as it always was', () => {
    expect(draw([{ t: 'text', v: 'Hear Me.' }]).innerHTML).not.toMatch(/<u>|seg-/);
  });
});
