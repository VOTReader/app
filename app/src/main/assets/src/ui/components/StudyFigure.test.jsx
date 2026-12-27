// @ts-nocheck — free-var globals stubbed per test (bundle-d screen contract)
/* StudyFigure — a picture inside a study chapter (studies pass 3): a title plate, a chart, an illustration. */

import { describe, it, expect, afterEach } from 'vitest';
import { render, cleanup, fireEvent, screen } from '@testing-library/react';
import * as ReactDOM from 'react-dom';
import { StudyFigure, studyFigureKind, chartTitle } from './StudyFigure.jsx';

globalThis.ReactDOM = ReactDOM;
afterEach(() => { cleanup(); });

describe('StudyFigure', () => {
  it('tells the three kinds apart by the file name', () => {
    expect(studyFigureKind('study-title-part-one-title.jpg')).toBe('plate');
    expect(studyFigureKind('study-cover-lamb.jpg')).toBe('picture');   // the book's cover, a photograph: a plate is inverted in the dark
    expect(studyFigureKind('study-chart-chronology.jpg')).toBe('chart');
    expect(studyFigureKind('study-lamb-supper.jpg')).toBe('picture');
    expect(studyFigureKind('study-cover-mtam.jpg')).toBe('picture');
  });

  it('names a chart without its "Chart: " lead', () => {
    expect(chartTitle('Chart: The True Chronology')).toBe('The True Chronology');
    expect(chartTitle('The True Chronology')).toBe('The True Chronology');
    expect(chartTitle('')).toBe('Chart');
  });

  it('a plate and an illustration are plain pictures with their words as the alt', () => {
    const { container, rerender } = render(<StudyFigure src="study-title-part-two-title.jpg" alt="Part Two: Without Spot or Blemish" />);
    const plate = container.querySelector('.study-figure');
    expect(plate.tagName).toBe('DIV');
    expect(plate.classList.contains('is-plate')).toBe(true);
    expect(plate.querySelector('img').getAttribute('alt')).toBe('Part Two: Without Spot or Blemish');
    rerender(<StudyFigure src="study-lamb-supper.jpg" alt="The Last Supper" />);
    expect(container.querySelector('.study-figure').classList.contains('is-picture')).toBe(true);
    expect(container.querySelector('button')).toBeNull();
  });

  it('a chart is one button that opens the zoom viewer, and the viewer closes again', () => {
    const { container } = render(<StudyFigure src="study-chart-chronology.jpg" alt="Chart: The True Chronology" />);
    const btn = container.querySelector('button.study-figure.is-chart');
    expect(btn).not.toBeNull();
    expect(btn.getAttribute('aria-haspopup')).toBe('dialog');
    expect(screen.getByRole('button', { name: /^The True Chronology.*Open chart/ })).toBe(btn);   // the words on it are in its name: "Tap Open chart" by voice
    expect(document.querySelector('[role="dialog"]')).toBeNull();
    fireEvent.click(btn);
    const dialog = document.querySelector('[role="dialog"]');
    expect(dialog).not.toBeNull();
    expect(dialog.getAttribute('aria-label')).toBe('The True Chronology');
    expect(dialog.querySelector('.ans-zoom img').getAttribute('src')).toBe('study-chart-chronology.jpg');
    fireEvent.click(document.querySelector('.select-sheet-backdrop'));
    expect(document.querySelector('[role="dialog"]')).toBeNull();
  });

  /* 12-27: on a phone held upright a chart zoomed in at its left edge stood 111 px below the top of its stage with 195 px of it cut
     off at the foot, and the words under the finger had moved 153 px: the gap a whole chart has around it was left open. */
  it('zoomed in, a chart grows from the finger and leaves no part of its stage empty while more of it is cut off', () => {
    const { container } = render(<StudyFigure src="study-chart-chronology.jpg" alt="Chart: The True Chronology" />);
    fireEvent.click(container.querySelector('button.study-figure.is-chart'));
    const stage = document.querySelector('.ans-zoom'), img = stage.querySelector('img');
    // the stage, and the whole chart centered in it, as a browser has laid them out
    const lay = (width, height, w, h) => {
      stage.getBoundingClientRect = () => ({ left: 0, top: 138, width, height });
      for (const [k, v] of Object.entries({ offsetWidth: w, offsetHeight: h, offsetLeft: (width - w) / 2, offsetTop: (height - h) / 2 })) Object.defineProperty(img, k, { value: v, configurable: true });
    };
    const twice = (x, y) => { for (let k = 0; k < 2; k++) for (const type of ['pointerDown', 'pointerUp']) fireEvent[type](stage, { pointerId: 1, clientX: x, clientY: 138 + y }); };
    const at = () => { const m = /translate\((-?[\d.]+)px, (-?[\d.]+)px\) scale\(([\d.]+)\)/.exec(img.style.transform); const px = (/** @type {string} */ s, from) => Math.round((from + Number(s)) * 1e6) / 1e6; return m && { left: px(m[1], img.offsetLeft), top: px(m[2], img.offsetTop), scale: Number(m[3]) }; };
    lay(390, 648, 390, 292);
    twice(20, 324);   // the left edge, half way down: that spot stays under the finger
    expect(at()).toEqual({ left: -30, top: -41, scale: 2.5 });
    twice(20, 324);
    expect(at()).toBeNull();
    twice(200, 186);   // near its top edge: the edge goes to the stage's
    expect(at()).toEqual({ left: -300, top: 0, scale: 2.5 });
    lay(758, 220, 292, 220);   // the phone turned: not as wide as the stage now, it stands in the middle, and covers its height
    fireEvent(window, new Event('resize'));
    expect(at()).toEqual({ left: 14, top: -178, scale: 2.5 });
  });
});
