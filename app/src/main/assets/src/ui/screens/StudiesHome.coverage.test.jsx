// @ts-nocheck — free-var globals installed on window, same shape as VolumesHome.counts.test.jsx
/* Every study row says whether it can be read along with (hub order 2026-09-22).
   ═══════════════════════════════════════════════════════════════════════
   The census (lanes/align/out/coverage-2026-09-22.md) counted 52 study chapters
   with no recording at all and 20 with one. Until now the Studies list said
   nothing about it: a listener had to open a study, press Listen and find out.
   The badge answers before the tap, and the count is read from AUDIO_MANIFEST,
   never typed here. */
import { describe, it, expect, afterEach, beforeEach, vi } from 'vitest';
import { render, cleanup, screen, fireEvent } from '@testing-library/react';
import { StudiesHome } from './StudiesHome.jsx';
// StudiesHome rides bundle-g and reads these as bundle-d globals; the real ones, so the badge is the shipped badge.
import { studyCoverage, studyCoverageDetail } from '../../utils/audio-coverage.js';
import { CoverageBadge } from '../components/CoverageBadge.jsx';

const GLOBALS = ['ScreenLayout', 'LibraryNav', 'AUDIO_MANIFEST', 'BIBLE_AUDIO_MANIFEST', 'studyCoverage', 'studyCoverageDetail', 'CoverageBadge'];

const STUDIES = [
  // recorded whole (6 of 6, the way Purity ships)
  { id: 'purity', slug: 'purity', title: 'Purity', chapters: [{ id: 'purity-ch1' }, { id: 'purity-ch2' }] },
  // recorded in part (Lamb of God: 14 of 16)
  { id: 'lamb-of-god', slug: 'lamb-of-god', title: 'Lamb of God', prefaceId: 'lamb-of-god-ch0', parts: [{ num: 1, chapterIds: ['lamb-of-god-ch1'] }] },
  // no recording (More Than a Man, Odds Chart, State of the Dead, Grace, Trinity)
  { id: 'trinity', slug: 'trinity', title: 'The Trinity', chapters: [{ id: 'trinity-ch1' }] },
];

beforeEach(() => {
  window.ScreenLayout = ({ children }) => <div>{children}</div>;
  window.LibraryNav = () => null;
  Object.assign(window, { studyCoverage, studyCoverageDetail, CoverageBadge });
  window.AUDIO_MANIFEST = {
    'study:purity-ch1': [['a', 'V']],
    'study:purity-ch2': [['b', 'V']],
    'study:lamb-of-god-ch1': [['c', 'V']],
  };
});

afterEach(() => {
  cleanup();
  for (const key of GLOBALS) delete window[key];
});

const noop = () => {};
function renderHome() {
  return render(<StudiesHome studies={STUDIES} studiesLoading={false} studiesError={null} onRetry={noop} onSelectStudy={noop} onBack={noop} onSearch={noop} onHistory={noop} onSettings={noop} theme="dark" onThemeChange={noop} />);
}
/** The row whose title is `title`. */
function rowOf(title) {
  return [...document.querySelectorAll('.sty-row')].find((b) => b.textContent.includes(title)) || null;
}
/** The recording word in that row's facts line (second studies pass: words in the meta line, not a boxed badge). */
function badgeOf(title) {
  const card = rowOf(title);
  return card ? card.querySelector('.ui-row-meta .sty-cov') : null;
}

describe('StudiesHome -- the read-along badge', () => {
  it('marks a fully recorded study read-along, with no count', () => {
    renderHome();
    const badge = badgeOf('Purity');
    expect(badge).toBeTruthy();
    expect(badge.textContent).toBe('Listen along');   // intuit-fix #65: one audio phrase, all 'Listen ...'
    expect(badge.parentElement.textContent).toBe('2 parts\u00a0\u00b7 Listen along');
  });

  it('marks a partly recorded study read-along AND says how much of it is recorded', () => {
    renderHome();
    const card = rowOf('Lamb of God');
    // n6-12: a study in parts counts its recorded CHAPTERS - the row already
    // says "1 part", and "1 of 2 parts" beside it contradicted it
    expect(card.querySelector('.ui-row-meta').textContent).toBe('1 part\u00a0\u00b7 Listen to 1 of 2 chapters');   // half-baked 10 (main e6a9d2638)
  });

  it('(n6-12) a study with no parts counts its parts, which agrees with its row', () => {
    window.AUDIO_MANIFEST = { 'study:trinity-ch1': [['t', 'V']] };
    const two = [{ id: 'grace', slug: 'grace', title: 'Grace', chapters: [{ id: 'grace-ch1' }, { id: 'grace-ch2' }] }];
    window.AUDIO_MANIFEST['study:grace-ch1'] = [['g', 'V']];
    render(<StudiesHome studies={two} studiesLoading={false} studiesError={null} onRetry={noop} onSelectStudy={noop} onBack={noop} onSearch={noop} onHistory={noop} onSettings={noop} theme="dark" onThemeChange={noop} />);
    const card = rowOf('Grace');
    expect(card.querySelector('.ui-row-meta').textContent).toBe('2 parts\u00a0\u00b7 Listen to 1 of 2');   // the parts named once (studies 12-22)
  });

  it('a row says how long the study is, its cards in it; the Matthew Study Bible that it has study notes', () => {
    const para = (n) => ({ type: 'para', segments: [{ t: 'text', v: Array(n).fill('word').join(' ') }] });
    const studies = [
      { id: 'grace', slug: 'grace', title: 'Grace', chapters: [{ id: 'g1', blocks: [para(460)] }, { id: 'g2', blocks: [{ type: 'prophecy-group', ot: { blocks: [para(460)] } }] }] },
      { id: 'matthew-study', slug: 'matthew-study', title: 'Matthew Study Bible', isMatthewStudy: true, chapters: [{ id: 'mt-1' }, { id: 'mt-2' }] },
    ];
    render(<StudiesHome studies={studies} studiesLoading={false} studiesError={null} onRetry={noop} onSelectStudy={noop} onBack={noop} onSearch={noop} />);
    expect(rowOf('Grace').querySelector('.ui-row-meta').textContent).toBe('2 parts\u00a0\u00b7 4\u00a0min\u00a0to\u00a0read\u00a0\u00b7 Text only');
    expect(rowOf('Matthew').querySelector('.ui-row-meta').textContent).toBe('2 chapters\u00a0\u00b7 Study notes\u00a0\u00b7 Text only');
  });

  it('marks a study with no recording, so a listener knows before tapping', () => {
    renderHome();
    const badge = badgeOf('The Trinity');
    expect(badge.textContent).toBe('Text only');   // half-baked 10
  });

  it('gives the badge a sentence a screen reader can reach, not colour alone', () => {
    renderHome();
    const badge = badgeOf('Purity');
    expect(badge.getAttribute('title')).toMatch(/light/i);
    expect(screen.getAllByText(/^Listen (along|to)/).length).toBe(2);
  });

  it('while the studies load, the list says so under the rows it has (wave two, 12-26)', () => {
    const home = (loading) => <StudiesHome studies={STUDIES.slice(0, 1)} studiesLoading={loading} studiesError={null} onRetry={noop} onSelectStudy={noop} onBack={noop} onSearch={noop} onHistory={noop} onSettings={noop} theme="dark" onThemeChange={noop} />;
    const { rerender } = render(home(true));
    expect(rowOf('Purity')).toBeTruthy();
    expect(screen.getByRole('status').textContent).toBe('Loading the studies…');
    rerender(home(false));
    expect(screen.queryByRole('status')).toBeNull();
  });

  it('while Matthew’s own file loads, its row does not count "0 chapters" (wave two, 12-26)', () => {
    render(<StudiesHome studies={[{ id: 'matthew-study', slug: 'matthew-study', title: 'Matthew Study Bible', isMatthewStudy: true, chapters: [] }]} studiesLoading={false} studiesError={null} onRetry={noop} onSelectStudy={noop} onBack={noop} onSearch={noop} onHistory={noop} onSettings={noop} theme="dark" onThemeChange={noop} />);
    const meta = rowOf('Matthew').querySelector('.ui-row-meta').textContent;
    expect(meta.startsWith('Study notes')).toBe(true);
    expect(meta).not.toMatch(/\b0 /);
  });

  it('marks the Matthew Study Bible read-along -- its recording is a Bible edition', () => {
    window.BIBLE_AUDIO_MANIFEST = { 'bible-tsot-matthew:matthew': [['m', 'B']] };
    render(<StudiesHome studies={[{ id: 'matthew-study', slug: 'matthew-study', title: 'Matthew Study Bible', isMatthewStudy: true, chapters: [{ id: 'mt-1' }] }]} studiesLoading={false} studiesError={null} onRetry={noop} onSelectStudy={noop} onBack={noop} onSearch={noop} onHistory={noop} onSettings={noop} theme="dark" onThemeChange={noop} />);
    expect(badgeOf('Matthew Study Bible').textContent).toBe('Listen along');
    delete window.BIBLE_AUDIO_MANIFEST;
  });

  it('says no recording rather than throwing when the manifest has not landed', () => {
    delete window.AUDIO_MANIFEST;
    renderHome();
    expect(badgeOf('Purity').textContent).toBe('Text only');
  });
});

describe('StudiesHome -- the row (second studies pass, 2026-11-12)', () => {
  it('sets the name as the row title and the rest of the title under it; a locked study opens nothing', () => {
    const onSelectStudy = vi.fn();
    const studies = [
      { id: 'a', slug: 'a', title: 'Odds Chart - YahuShua Fulfills Over 200 Messianic Prophecies', singlePage: true, chapters: [{ id: 'a-1' }] },
      { id: 'b', slug: 'b', title: 'Soon', locked: true, chapters: [] },
    ];
    render(<StudiesHome studies={studies} studiesLoading={false} studiesError={null} onRetry={noop} onSelectStudy={onSelectStudy} onBack={noop} onSearch={noop} onHistory={noop} onSettings={noop} theme="dark" onThemeChange={noop} />);
    const row = rowOf('Odds Chart');
    expect(row.querySelector('.ui-row-title').firstChild.textContent).toBe('Odds Chart');
    expect(row.querySelector('.sty-sub').textContent).toBe('YahuShua Fulfills Over 200 Messianic Prophecies');
    expect(row.querySelector('.ui-row-meta').textContent).toBe('Reference\u00a0\u00b7 Text only');
    fireEvent.click(row);
    expect(onSelectStudy).toHaveBeenCalledWith('a');
    const locked = rowOf('Soon');
    expect(locked.tagName).toBe('DIV');
    expect(locked.querySelector('.ui-row-meta').textContent).toBe('Not ready yet');
  });
});

describe('StudiesHome -- no Answers row (one home for Answers: the Read tab, 2026-11-10)', () => {
  it('lists the studies and nothing after them', () => {
    render(<StudiesHome onRetry={noop} onSelectStudy={noop} onBack={noop} onSearch={noop} onHistory={noop} onSettings={noop} theme="dark" onThemeChange={noop}
      studies={STUDIES} studiesLoading={false} studiesError={null} />);
    expect(document.body.textContent).not.toContain('Answers Only God Can Give');
  });
});
