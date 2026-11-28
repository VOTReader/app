// @ts-nocheck — free-var globals stubbed per test (bundle-d)
/* intuit-fix #40: the Studies shelf said nothing of how far the reader had got; read marks showed only inside a
   study. A started study's row now says "N of M read" where its size went, counted the way the study's own page
   counts (the preface, then each part's sections), and only while Mark as read is on. */
import { describe, it, expect, afterEach, beforeEach } from 'vitest';
import { render, cleanup } from '@testing-library/react';
import { StudiesHome } from './StudiesHome.jsx';
import { studyCoverage, studyCoverageDetail } from '../../utils/audio-coverage.js';
import { studyReadingOrder } from '../../utils/study-titles.js';

const GLOBALS = ['ScreenLayout', 'LibraryNav', 'studyCoverage', 'studyCoverageDetail'];
const STUDIES = [
  { id: 'purity', slug: 'purity', title: 'Purity', chapters: [{ id: 'p1' }, { id: 'p2' }, { id: 'p3' }] },
  { id: 'lamb', slug: 'lamb', title: 'Lamb of God', prefaceId: 'l0', chapters: [{ id: 'l0' }, { id: 'l1' }, { id: 'l2' }, { id: 'l3' }],
    parts: [{ num: 1, chapterIds: ['l1', 'l2'] }, { num: 2, chapterIds: ['l3'] }] },
  { id: 'trinity', slug: 'trinity', title: 'The Trinity', chapters: [{ id: 't1' }] },
];
const READ = new Set(['p1', 'p2', 'l0', 'l2']);

beforeEach(() => {
  window.ScreenLayout = ({ children }) => <div>{children}</div>;
  window.LibraryNav = () => null;
  Object.assign(window, { studyCoverage, studyCoverageDetail });
});
afterEach(() => { cleanup(); for (const k of GLOBALS) delete window[k]; });

const noop = () => {};
const home = (markAsReadEnabled) => render(
  <StudiesHome studies={STUDIES} studiesLoading={false} studiesError={null} onRetry={noop} onSelectStudy={noop} onBack={noop}
    onSearch={noop} markAsReadEnabled={markAsReadEnabled} isStudyChapterRead={(s, ch) => READ.has(ch.id)} />,
);
const metas = () => [...document.querySelectorAll('.sty-row')].map((r) => r.textContent);

describe('Studies shelf: how far you are in each study (intuit-fix #40)', () => {
  it('a started study says N of M read in place of its size; an unstarted one keeps its size', () => {
    home(true);
    const [purity, lamb, trinity] = metas();
    expect(purity).toContain('2 of 3 read');
    expect(purity).not.toContain('3 parts');
    expect(lamb).toContain('2 of 4 read');            // preface + 3 sections, as the study's own page counts
    expect(trinity).not.toMatch(/read/);
  });

  it('says nothing of progress while Mark as read is off', () => {
    home(false);
    metas().forEach((m) => expect(m).not.toMatch(/ of \d+ read/));
  });

  it('the reading order is the one the study page uses: preface, then each part in turn', () => {
    expect(studyReadingOrder(STUDIES[1]).map((c) => c.id)).toEqual(['l0', 'l1', 'l2', 'l3']);
    expect(studyReadingOrder(STUDIES[0]).map((c) => c.id)).toEqual(['p1', 'p2', 'p3']);
  });
});

describe('StudiesHome -- the hero says what is on the shelf in plain words (intuit-fix #65)', () => {
  it('names the shelf without slashes or "VOT"', () => {
    const { container } = home(true);
    const sub = container.querySelector('.sty-hero p').textContent;
    expect(sub).toBe('Studies of the Bible and the Letters, and the Matthew Study Bible');
    expect(sub).not.toMatch(/\/|VOT/);
  });
});
