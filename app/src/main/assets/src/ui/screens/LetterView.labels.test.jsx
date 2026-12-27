// @ts-nocheck — free-var globals stubbed per test (bundle-d screen contract)
/* LetterView — honest labels + the Videos presence guard (C2-C [C2] + [C5]).
   ═══════════════════════════════════════════════════════════════════════
   [C2] Three sites read `volumeLabel || "Volume Two"`: the back tooltip +
        TalkBack label, the hero eyebrow, and the collectionLabel handed to
        AudioPlayer.playLetter — which becomes the track's `sub` and OUTLIVES
        the screen in the Listening Library, the shelves and the native media
        card. A fallback that names a real collection is the misattribution
        class: it is not "unknown", it is a confident wrong answer.

        Only one route ever relied on it (`vot-letter`, Volume Two), which is
        why it looked harmless; that route now says its own name, so the
        fallback is free to be honest.

   [C5] The Videos related-card rendered for EVERY letter. Its four siblings
        (Also Read / Related Topics / Bible Study / Audio) each guard on their
        own data; Videos did not, so a letter with no video at all still got a
        "Videos" heading over one link to the channel's front page.
*/

import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { render, cleanup, fireEvent } from '@testing-library/react';
import * as ReactDOM from 'react-dom';
import { LetterView } from './LetterView.jsx';
import { LibraryNav } from '../components/LibraryNav.jsx';
import { Segments as RealSegments } from '../components/Segments.jsx';
import { AudioPlayer } from '../../utils/audio-player.js';
import { OnStrip } from '../pager/test-utils.jsx';

const GLOBALS = ['ReactDOM', 'ScreenLayout', 'StickyChapterNav', 'HomeBtn', 'NavButtons',
  'LibraryNav', 'useMarkAsRead', 'useModalRegistry', 'Segments',
  'ProphecyGroup', 'ProphecyExpandToggle', 'letterHlKey', 'StaticSubtree'];

let playCalls;
let hadAudio;
let realAudio;

beforeEach(() => {
  realAudio = { hasAudio: AudioPlayer.hasAudio, playLetter: AudioPlayer.playLetter, prewarm: AudioPlayer.prewarm };
  playCalls = [];
  hadAudio = false;
  globalThis.ReactDOM = ReactDOM;
  globalThis.ScreenLayout = ({ children, navChildren }) => (
    <div data-testid="screen-layout">{navChildren}{children}</div>
  );
  globalThis.StickyChapterNav = () => null;
  globalThis.HomeBtn = () => null;
  globalThis.NavButtons = () => null;
  globalThis.LibraryNav = LibraryNav;      // the REAL nav — the back label is its contract
  globalThis.useMarkAsRead = () => {};
  globalThis.useModalRegistry = () => {};
  globalThis.Segments = () => null;
  globalThis.ProphecyGroup = () => null;
  globalThis.ProphecyExpandToggle = () => null;
  globalThis.StaticSubtree = ({ children }) => <>{children}</>;
  window.navHandoff = { peek: () => null, clear: () => {} };
  // Intercept the two AudioPlayer calls the hero pill makes, so the assertion
  // is on what the PLAYER is told (which is what persists), not on the DOM.
  AudioPlayer.hasAudio = () => hadAudio;
  AudioPlayer.playLetter = (opts) => { playCalls.push(opts); };
  AudioPlayer.prewarm = () => {};
});

afterEach(() => {
  cleanup();
  Object.assign(AudioPlayer, realAudio);
  GLOBALS.forEach((k) => { delete globalThis[k]; });
});

const LETTER = {
  id: 'the-wide-path', title: 'The Wide Path', num: 1,
  blocks: [], footnotes: {}, nkjv: {}, prevLetter: null, nextLetter: null,
};

const renderLetter = (props = {}, letter = LETTER, active = true) => render(
  <OnStrip active={active}><LetterView
    letter={letter}
    volKey="two"
    theme="dark"
    markAsReadEnabled={false}
    onNavigate={() => {}}
    onHome={() => {}}
    {...props}
  /></OnStrip>,
);

const backBtn = () => document.querySelector('.nav-back-icon');
const eyebrow = () => document.querySelector('.hero-eyebrow').textContent;
/* The videos half of "On the website": its rows end on the channel's row, which rides only with a video. */
const webRows = () => [...document.querySelectorAll('.rd-web .ui-row-title')].map((t) => t.textContent);
const videoCard = () => webRows().find((t) => t === 'YouTube channel');

describe('LetterView — the collection label is never invented [C2]', () => {
  it('names the collection everywhere when it is given', () => {
    renderLetter({ volumeLabel: 'Volume Five' });
    expect(backBtn().getAttribute('aria-label')).toBe('Back to Volume Five');
    expect(eyebrow()).toContain('Volume Five');
    expect(eyebrow()).toContain('Letter 1');
  });

  it('says "Read" — not "Volume Two" — when no collection is known', () => {
    renderLetter();
    expect(backBtn().getAttribute('aria-label')).toBe('Back to Read');
    expect(backBtn().getAttribute('title')).toBe('← Read');
  });

  it('omits the collection half of the eyebrow rather than guessing it', () => {
    renderLetter();
    expect(eyebrow()).toBe('Letter 1');
    expect(eyebrow()).not.toContain('Volume');
  });

  it('keeps the separator + position label intact when it does know', () => {
    renderLetter({ volumeLabel: 'The Lord’s Rebuke' }, { ...LETTER, num: 0 });
    expect(eyebrow()).toBe('The Lord’s Rebuke\xA0\xA0\xB7\xA0 Preface');
  });

  it('hands the audio queue a NULL sub instead of a wrong collection', () => {
    hadAudio = true;
    renderLetter();
    fireEvent.click(document.querySelector('.hero-play-row button'));
    expect(playCalls).toHaveLength(1);
    // Pre-fix this was the string 'Volume Two', which then persisted into the
    // Listening Library as the recording's second line.
    expect(playCalls[0].collectionLabel).toBe(null);
  });

  it('still hands it the real collection when one is known', () => {
    hadAudio = true;
    renderLetter({ volumeLabel: 'Letters from Timothy' });
    fireEvent.click(document.querySelector('.hero-play-row button'));
    expect(playCalls[0].collectionLabel).toBe('Letters from Timothy');
  });
});

describe('LetterView — the Videos card appears only when there are videos [C5]', () => {
  it('does not render the card for a letter with no video at all', () => {
    renderLetter();
    // Pre-fix: a "Videos" heading over a single link to the channel front page.
    expect(videoCard()).toBeUndefined();
    expect(document.body.textContent).not.toContain('Official YouTube Channel');
  });

  it('renders it for a letter with a voice-over video', () => {
    renderLetter({}, { ...LETTER, videoVoiceUrl: 'https://youtube.com/watch?v=a' });
    expect(videoCard()).toBeTruthy();
    expect(document.body.textContent).toContain('Video with voice over');
    // The channel link belongs to the card and rides along with it.
    expect(document.body.textContent).toContain('YouTube channel');
  });

  it('renders it for a letter with a set-to-music video', () => {
    renderLetter({}, { ...LETTER, videoMusicUrl: 'https://youtube.com/watch?v=b' });
    expect(videoCard()).toBeTruthy();
  });

  it('renders it for a letter carrying a videos[] list', () => {
    renderLetter({}, { ...LETTER, videos: [{ label: 'Reading', url: 'https://youtube.com/watch?v=c' }] });
    expect(videoCard()).toBeTruthy();
    expect(document.body.textContent).toContain('Reading');
  });

  it('treats an EMPTY videos[] as no videos', () => {
    renderLetter({}, { ...LETTER, videos: [] });
    expect(videoCard()).toBeUndefined();
  });

  it('leaves the sibling cards untouched', () => {
    renderLetter({}, { ...LETTER, audioUrl: 'https://example.org/a.mp3' });
    expect(webRows()).toEqual(['Audio recording']);   // Audio present, Videos absent
  });
});

/* Ruling (4), 2026-09-11: a study chapter with a recording gets the same pill.
   BibleStudyChapterView renders LetterView in studyMode with volKey 'study';
   the six Purity chapters ship in AUDIO_MANIFEST as study:purity-chN. Pre-fix
   the pill and the prewarm were gated on !studyMode, so a real recording was
   invisible on the one screen that shows its text. The gate is hasAudio and
   nothing else: a study chapter WITHOUT a recording still shows nothing. */
describe('LetterView — a study chapter\'s recording gets the Listen pill (ruling (4))', () => {
  const STUDY_CH = { ...LETTER, id: 'purity-ch1', title: 'Chapter 1', num: 1 };
  const STUDY_PROPS = { volKey: 'study', studyMode: true, volumeLabel: 'Purity - Bible/Letter Study' };

  it('asks hasAudio about study:<chapterId> and shows the pill when the manifest has it', () => {
    const asked = [];
    AudioPlayer.hasAudio = (v, id) => { asked.push([v, id]); return true; };
    renderLetter(STUDY_PROPS, STUDY_CH);
    // The mock records its arguments: a mock that ignores them would pass a
    // pill keyed on the wrong volKey (2026-09-05 Doctrine).
    expect(asked).toContainEqual(['study', 'purity-ch1']);
    expect(document.querySelector('.hero-play-row button')).toBeTruthy();
  });

  it('plays it as { volKey: "study", letter, collectionLabel: study title } — the track key the Library routes back through', () => {
    hadAudio = true;
    renderLetter(STUDY_PROPS, STUDY_CH);
    fireEvent.click(document.querySelector('.hero-play-row button'));
    expect(playCalls).toHaveLength(1);
    expect(playCalls[0].volKey).toBe('study');
    expect(playCalls[0].letter.id).toBe('purity-ch1');
    expect(playCalls[0].collectionLabel).toBe('Purity - Bible/Letter Study');
  });

  it('prewarms the study recording like any letter (studyMode is not a reason to skip it)', () => {
    const warmed = [];
    AudioPlayer.prewarm = (v, id) => { warmed.push([v, id]); };
    renderLetter(STUDY_PROPS, STUDY_CH);
    expect(warmed).toEqual([['study', 'purity-ch1']]);
  });

  it('control: a study chapter with NO recording shows no pill — the gate is hasAudio, not studyMode', () => {
    hadAudio = false;
    renderLetter(STUDY_PROPS, STUDY_CH);
    expect(document.querySelector('.hero-play-row')).toBeNull();
  });

  it('control: a page beside the one being read does not prewarm', () => {
    const warmed = [];
    AudioPlayer.prewarm = (v, id) => { warmed.push([v, id]); };
    renderLetter(STUDY_PROPS, STUDY_CH, false);
    expect(warmed).toEqual([]);
  });
});

/* search200 UX B1: from a search hit the reader's ‹ goes back to the results. The
   routes hand the view navBack ({ onBack, label }) for that visit; the ‹ then names
   the results and goes there, instead of the collection's index. */
describe('LetterView — the ‹ goes back to the results from a search hit (search200 UX B1)', () => {
  it('names the results and goes there', () => {
    let home = 0, results = 0;
    renderLetter({ volumeLabel: 'Volume Five', onHome: () => { home++; }, navBack: { onBack: () => { results++; }, label: 'results' } });
    expect(backBtn().getAttribute('aria-label')).toBe('Back to results');
    fireEvent.click(backBtn());
    expect(results).toBe(1);
    expect(home).toBe(0);
    expect(eyebrow()).toContain('Volume Five');   // the collection still names the letter
  });

  it('without one, the ‹ is the index of the collection, as before', () => {
    let home = 0;
    renderLetter({ volumeLabel: 'Volume Five', onHome: () => { home++; }, navBack: null });
    expect(backBtn().getAttribute('aria-label')).toBe('Back to Volume Five');
    fireEvent.click(backBtn());
    expect(home).toBe(1);
  });
});

/* A link in a study's page: the way back is named as the page's own top names it. It said "Back to YAHUSHUA More Than a Man: YahuShua Is
   The Fulfillment of All Messianic Prophecy (Extensive Bible/Letter Study) · Section Two: …", and "Back to Purity - Bible/Letter Study ·
   Purity Part Two: …". */
describe('LetterView — what the way back to a page is called', () => {
  const LINK = { collection: 'Volume Two', letterTitle: 'The Wide Path' };
  const names = (title, props) => {
    let from = null;
    globalThis.Segments = RealSegments;
    renderLetter({ ...props, onInAppLink: (_l, f) => { from = f; } }, { ...LETTER, title, blocks: [{ bid: 1, type: 'para', segments: [{ t: 'letter-link', label: 'The Wide Path', link: LINK }] }] });
    fireEvent.click(document.querySelector('.letter-link-ref'));
    cleanup();
    return [from.sourceVolumeLabel, from.sourceLetterTitle];
  };
  const study = (volumeLabel) => ({ volKey: 'study', studyMode: true, volumeLabel });

  it('a study by its short name, once', () => {
    expect(names('Section Two: YahuShua The Messiah, The Son of God', study('YAHUSHUA More Than a Man: YahuShua Is The Fulfillment of All Messianic Prophecy (Extensive Bible/Letter Study)')))
      .toEqual(['YAHUSHUA More Than a Man', 'Section Two: YahuShua The Messiah, The Son of God']);
    expect(names('Purity Part Two: Avoiding Sin', study('Purity - Bible/Letter Study'))).toEqual([null, 'Purity Part Two: Avoiding Sin']);
  });

  it('and so says the arrow to the study itself, whose page has that name', () => {
    renderLetter({ ...study('Purity - Bible/Letter Study'), navBack: null });
    expect(document.querySelector('[aria-label^="Back to "]').getAttribute('aria-label')).toBe('Back to Purity');
  });

  it('a letter with its volume, or by its name alone where none is known', () => {
    expect(names('The Wide Path', { volumeLabel: 'Volume Two' })).toEqual(['Volume Two', 'The Wide Path']);
    expect(names('The Wide Path', {})).toEqual([undefined, 'The Wide Path']);
  });
});
