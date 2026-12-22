// @ts-nocheck — free-var globals stubbed per test (LetterView boundary mock)
/* BibleStudyChapterView: the study screen wraps LetterView around a letter-shaped chapter. LetterView is the natural test
   boundary here: it is stubbed to capture its props. */

import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { render, cleanup } from '@testing-library/react';
import { BibleStudyChapterView } from './BibleStudyChapterView.jsx';

let captured;

beforeEach(() => {
  captured = null;
  globalThis.LetterView = (props) => { captured = props; return <div data-testid="lv" />; };
  globalThis.COL_BY_LETTER_SC = new Map();
  globalThis.studyShortTitle = (t) => t;
  window.__loadVotCorpus = vi.fn(() => Promise.resolve());
});
afterEach(() => {
  cleanup();
  for (const k of ['LetterView', 'COL_BY_LETTER_SC', 'studyShortTitle']) delete globalThis[k];
  delete window.__loadVotCorpus;
});

const STUDY = {
  id: 's1', slug: 's1', title: 'The Study', locked: false,
  videos: [{ url: 'https://x', label: 'Study-level video' }],
  chapters: [
    { id: 'ch1', num: 1, title: 'One', part: 1, blocks: [{ type: 'para', segments: [] }] },
    { id: 'ch2', num: 2, title: 'Two', part: 1, blocks: [] },
    { id: 'ch3', num: 3, title: 'Three', part: 2, blocks: [], videos: [{ url: 'https://y', label: 'Chapter video' }] },
  ],
};

const noop = () => {};
const renderView = (id = 'ch2') => render(
  <BibleStudyChapterView
    studyId="s1" studyChapterId={id}
    getStudyById={() => STUDY}
    getStudyChapter={(s, id) => s.chapters.find((c) => c.id === id)}
    studiesLoading={false}
    setStudyChapterId={noop} setScreen={noop} setBookId={noop} setChapterNum={noop}
    setFromStudies={noop} setLetterId={noop} setActiveReadKey={noop} setSurpriseAnchor={noop}
    markRead={noop} unmarkRead={noop} isRead={() => false} studyReadKey={(s) => 'study-' + s}
    prophecyCardStatesRef={{ current: {} }} saveProphecyCardStates={noop}
    selectStudy={noop} selectStudyChapter={noop}
    goStudiesHome={noop}
    sharedViewProps={{}}
  />,
);

describe('BibleStudyChapterView → LetterView audio identity (ruling (4), 2026-09-11)', () => {
  it('mounts LetterView with volKey "study" — the manifest prefix of study:<chapterId> recordings', () => {
    renderView();
    // Pre-fix volKey was omitted: hasAudio/prewarm/playLetter were asked about
    // 'undefined:ch2' (and short-circuited on studyMode anyway), so the six
    // Purity recordings shipped in AUDIO_MANIFEST had no Listen pill.
    expect(captured.volKey).toBe('study');
    expect(captured.studyMode).toBe(true);
    expect(captured.volumeLabel).toBe('The Study');   // becomes the track's `sub`
  });

  it('kicks the lazy VOT corpus on mount — AUDIO_MANIFEST rides bundle-a-vot, and a study reached cold never loaded it', () => {
    /* Found by tools/e2e-study-audio.mjs on the first built tree (3f921a1c): Home > Studies >
       Purity > ch 1 on a fresh boot showed no pill, because hasAudio answers false for
       "manifest not loaded" exactly as for "no recording". The Listening Library warms the
       same corpus for the same reason (AudioLibraryScreen); App's useLazyBundles re-renders
       the route when it lands, so the kick alone is the fix. */
    renderView();
    expect(window.__loadVotCorpus).toHaveBeenCalledTimes(1);
  });
});

describe('BibleStudyChapterView → LetterView: the chapter as a letter', () => {
  it('gives the chapter its own part and falls back to the study for what the chapter does not declare', () => {
    renderView();
    expect(captured.letter.id).toBe('ch2');
    expect(captured.letter.preamble).toBe('Part 1');
    expect(captured.letter.videos).toEqual(STUDY.videos);
    cleanup();
    renderView('ch3');
    expect(captured.letter.id).toBe('ch3');
    expect(captured.letter.preamble).toBe('Part 2');
    expect(captured.letter.videos).toEqual([{ url: 'https://y', label: 'Chapter video' }]);
  });
});
