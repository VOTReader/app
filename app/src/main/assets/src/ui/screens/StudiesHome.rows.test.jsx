// @ts-nocheck — free-var globals stubbed per test (bundle-d)
/* The Studies page: what a row says of its study (its size, whether it can be listened to), and the hero's plain words. */
import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest';
import { render, cleanup, fireEvent } from '@testing-library/react';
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

beforeEach(() => {
  window.ScreenLayout = ({ children }) => <div>{children}</div>;
  window.LibraryNav = () => null;
  Object.assign(window, { studyCoverage, studyCoverageDetail });
});
afterEach(() => { cleanup(); for (const k of GLOBALS) delete window[k]; });

const noop = () => {};
const home = (more = {}) => render(
  <StudiesHome studies={STUDIES} studiesLoading={false} studiesError={null} onRetry={noop} onSelectStudy={noop} onBack={noop}
    onSearch={noop} {...more} />,
);
const metas = () => [...document.querySelectorAll('.sty-row')].map((r) => r.textContent);

describe('a row of the Studies page', () => {
  it('says the study\'s size, never how much of it has been read (Corbin 12-22, as on a volume\'s page)', () => {
    home();
    const [purity, lamb, trinity] = metas();
    expect(purity).toContain('3 parts'); expect(lamb).toContain('2 parts'); expect(trinity).toContain('1 part');
    metas().forEach((m) => expect(m).not.toMatch(/ of \\d+ read/));
  });

  it('the reading order is the one the study page uses: preface, then each part in turn', () => {
    expect(studyReadingOrder(STUDIES[1]).map((c) => c.id)).toEqual(['l0', 'l1', 'l2', 'l3']);
    expect(studyReadingOrder(STUDIES[0]).map((c) => c.id)).toEqual(['p1', 'p2', 'p3']);
  });
});

describe('StudiesHome -- the hero is its names, in plain words (intuit-fix #65)', () => {
  it('names the shelf without slashes or "VOT"', () => {
    const { container } = home();
    expect(container.querySelector('.sty-hero p')).toBeNull();
    expect(container.querySelector('.sty-hero').textContent).not.toMatch(/\/|VOT/);
  });
});

/* 12-27: after a chapter of the Matthew Study Bible, which this page lists, Continue here was the study read before it, and the
   Bible's page, which does not list it, offered it in place of the chapter left open in the Bible. */
describe('StudiesHome -- Continue', () => {
  it('is the study last read, the Matthew Study Bible too, and opens it', () => {
    const matthew = { type: 'chapter', bookId: 'matthew', bookTitle: 'Matthew', chapterNum: 5 };
    const onContinue = vi.fn();
    home({ history: [{ type: 'chapter', bookId: 'matthew-plain', bookTitle: 'Matthew', chapterNum: 9 }, matthew, { type: 'study-chapter', studyId: 'purity', studyTitle: 'Purity', chapterNum: 1 }], onContinue });
    const card = document.querySelector('.sty-next');
    expect([card.querySelector('.ui-row-title').textContent, card.querySelector('.ui-row-meta').textContent]).toEqual(['Matthew 5', 'Matthew Study Bible']);
    fireEvent.click(card);
    expect(onContinue).toHaveBeenCalledWith(matthew);
  });
});
