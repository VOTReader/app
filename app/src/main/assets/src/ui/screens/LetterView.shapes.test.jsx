// @ts-nocheck — free-var globals stubbed per test (bundle-d screen contract), as LetterView.closing.test.jsx does
/* The letters as they are published (c89): a heading with a mark its page's name cannot hold, the dream over the letter that interprets
   it, a header line that goes on, a heading before an addendum, a paragraph that is its page's next line, a poem in roman. */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { render, cleanup } from '@testing-library/react';
import * as ReactDOM from 'react-dom';
import { LetterView } from './LetterView.jsx';
import { LibraryNav } from '../components/LibraryNav.jsx';
import { Segments } from '../components/Segments.jsx';
import { AudioPlayer } from '../../utils/audio-player.js';
import { segmentsDomText } from '../../utils/segment-dom-text.js';
import { chromeAwareView, refindRange } from '../../renderer/anchor-view.js';

vi.mock('../components/ReadAlongHighlight.jsx', () => ({ ReadAlongHighlight: () => null }));

const GLOBALS = { ReactDOM, ScreenLayout: ({ children, navChildren }) => <div className="screen-scroll">{navChildren}{children}</div>, StickyChapterNav: () => null, HomeBtn: () => null, NavButtons: () => null, LibraryNav, Segments,
  useMarkAsRead: () => {}, useModalRegistry: () => {}, StaticSubtree: ({ children }) => <>{children}</> };
let audio;
beforeEach(() => {
  audio = { hasAudio: AudioPlayer.hasAudio, prewarm: AudioPlayer.prewarm };
  AudioPlayer.hasAudio = () => false;
  AudioPlayer.prewarm = () => {};
  Object.assign(globalThis, GLOBALS);
  window.navHandoff = { peek: () => null, clear: () => {} };
});
afterEach(() => {
  cleanup();
  Object.assign(AudioPlayer, audio);
  Object.keys(GLOBALS).forEach((k) => { delete globalThis[k]; });
});

const para = (v, more = {}) => ({ type: 'para', segments: [{ t: 'text', v }], ...more });
const LETTER = { id: 'who-is-first', title: 'Who Is First', num: 5, date: '5/24/08', from: 'From The Lord', spoken: 'The Word of The Lord Spoken to Timothy',
  forLine: 'For All Those Who Have Ears to Hear', blocks: [para('My beloved sons.')], footnotes: {}, nkjv: {}, prevLetter: null, nextLetter: null };
const draw = (letter, props = {}) => render(<LetterView letter={{ ...LETTER, ...letter }} volKey="four" volumeLabel="Volume Four" theme="dark" markAsReadEnabled={false}
  onNavigate={() => {}} onHome={() => {}} {...props} />).container;
/** Does `a` stand before `b` on the page? */
const before = (a, b) => !!(a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING);

describe('the heading of the website’s page', () => {
  it('is what the hero and the small title band say; without one, the title is', () => {
    let c = draw({ heading: 'Who Is First?' });
    expect(c.querySelector('.hero-title').textContent).toBe('Who Is First?');
    expect(c.querySelector('.mini-title-name').textContent).toBe('Who Is First?');
    cleanup();
    c = draw({});
    expect(c.querySelector('.hero-title').textContent).toBe('Who Is First');
  });
});

describe('the dream a letter interprets', () => {
  const sectionIntro = [{ type: 'heading', text: '11/25/07 A Dream of a Coming Storm' }, para('I saw a storm coming.\nAfter a small lapse of time, I saw myself.')];

  it('stands above the letter’s own header, its first line a header line and its words the letter’s', () => {
    const c = draw({ sectionIntro }), dream = c.querySelector('.section-intro-quote');
    expect(dream.classList.contains('is-dream')).toBe(true);
    expect(before(dream, c.querySelector('.letter-meta'))).toBe(true);
    expect(dream.querySelector('.section-intro-heading').textContent).toBe('11/25/07 A Dream of a Coming Storm');
    const words = dream.querySelector('p');
    expect(words.className).toBe('letter-para');
    expect(words.textContent).toBe('I saw a storm coming.\nAfter a small lapse of time, I saw myself.');
    // read, and counted as read, but no paragraph of the letter's own: it takes no mark
    expect(words.getAttribute('data-read-seg')).toBe('intro-p:1');
    expect(words.hasAttribute('data-hl-key')).toBe(false);
  });

  it('the words a study chapter opens on stay under its header, as they were', () => {
    const c = draw({ sectionIntro }, { studyMode: true, volumeLabel: 'Purity' }), intro = c.querySelector('.section-intro-quote');
    expect(intro.classList.contains('is-dream')).toBe(false);
    expect(before(c.querySelector('.letter-meta'), intro)).toBe(true);
    expect(intro.querySelector('p').className).toBe('section-intro-text');
  });
});

describe('a header line that goes on', () => {
  it('keeps its break', () => {
    const c = draw({ forLine: 'For Someone Who Asked if They Can Serve as a Pastor\nEven Though They Fell', noteLine: '(Regarding those who tell you to obey\nThe Ten Commandments)' });
    expect(c.querySelector('.letter-meta .meta-for').textContent).toBe('For Someone Who Asked if They Can Serve as a Pastor\nEven Though They Fell');
    expect(c.querySelector('.letter-meta .meta-note').textContent).toBe('(Regarding those who tell you to obey\nThe Ten Commandments)');
  });
});

describe('a header line with a note’s number in it', () => {
  it('draws its words and the number, whichever line it is', () => {
    const line = (v) => [{ t: 'text', v }, { t: 'fn', v: '1' }], c = draw({ from: line('The Interpretation'), spoken: line('The Word of The Lord'), forLine: line('For All Those') });
    for (const [cls, words] of [['from', 'The Interpretation1'], ['spoken', 'The Word of The Lord1'], ['for', 'For All Those1']]) expect(c.querySelector('.letter-meta .meta-' + cls).textContent).toBe(words);
    expect(c.querySelectorAll('.letter-meta .fn-ref')).toHaveLength(3);
  });
});

// Fourteen Letters from Timothy had their header again as their first paragraph until c89.
describe('the header of a letter whose first paragraph only repeated it', () => {
  const letter = { id: 'atonement', date: '2010', from: [{ t: 'text', v: 'Wisdom Given to Timothy' }, { t: 'fn', v: '1' }], spoken: '', forLine: 'For The Lord’s Little Flock, and For All Those Who Have Ears to Hear',
    noteLine: '(Regarding The Day of Atonement)', blocks: [para('My beloved.', { bid: 1 })] };
  const was = '2010 Wisdom Given to Timothy\nFor The Lord’s Little Flock, and For All Those Who Have Ears to Hear\n(Regarding The Day of Atonement)';

  it('has that paragraph’s key, and every mark made on it finds its words there', () => {
    const head = draw(letter).querySelector('.letter-meta');
    expect(head.getAttribute('data-hl-key')).toBe('letter:atonement:0');
    expect(head.hasAttribute('data-hl-dom')).toBe(true);
    for (const text of [was, '2010', 'Given to Timothy\nFor The Lord’s', 'For All Those Who Have Ears to Hear', '(Regarding The Day of Atonement)']) {
      const start = was.indexOf(text), r = refindRange(chromeAwareView(head), start, start + text.length, text);
      const words = head.textContent.slice(r.start, r.end);
      expect(words.replace(/\s/g, '').replace('Timothy1', 'Timothy')).toBe(text.replace(/\s/g, ''));
    }
  });

  it('any other letter’s header has none: its first paragraph has the key', () => {
    const c = draw({ ...letter, blocks: [para('My beloved.')] });
    expect(c.querySelector('.letter-meta').hasAttribute('data-hl-key')).toBe(false);
    expect(c.querySelector('.letter-body [data-hl-key="letter:atonement:0"]').textContent).toBe('My beloved.');
  });
});

describe('an addendum', () => {
  const head = { type: 'para', segments: [{ t: 'italic', v: '10/7/04' }, { t: 'bold-italic', v: 'From The Lord, Our God and Savior' }, { t: 'italic', v: '\nThe Word of The Lord Spoken to Timothy\nFor All Those Who Have Ears to Hear' }] };
  const blocks = [para('Be set apart!'), { type: 'closing', text: 'Says The Lord.' }, { type: 'heading', text: 'Addendum' }, head, para('This question was asked.')];

  it('has its heading in the heading’s own letters, and its header under it line by line', () => {
    const c = draw({ blocks }), h = c.querySelector('.letter-body h2');
    expect(h.textContent).toBe('Addendum');
    expect(h.className).toBe('letter-heading');   // a study's is a label in capitals
    const p = h.nextElementSibling;
    expect(p.classList.contains('letter-addendum-head')).toBe(true);
    expect([...p.querySelectorAll('.addendum-head-line')].map((l) => l.textContent.trim())).toEqual(
      ['10/7/04', 'From The Lord, Our God and Savior', 'The Word of The Lord Spoken to Timothy', 'For All Those Who Have Ears to Hear']);
    expect(p.textContent).toBe(segmentsDomText(head.segments));
    expect(c.querySelector('.letter-closing').classList.contains('letter-closing-mid')).toBe(true);
  });

  it('a study keeps the headings it has', () => {
    const c = draw({ blocks }, { studyMode: true, volumeLabel: 'Purity' });
    expect(c.querySelector('.letter-body h2').className).toBe('study-heading study-heading-l2');
    // and the dated line under one is an ordinary paragraph, as it was (five in two studies)
    expect(c.querySelector('.letter-addendum-head')).toBeNull();
    expect(c.querySelector('.letter-body h2').nextElementSibling.className).toBe('letter-para');
  });
});

describe('a paragraph and a poem as their page has them', () => {
  it('a paragraph that is the last one’s next line says so, and keeps a key of its own for its marks', () => {
    const c = draw({ blocks: [para('The first line.'), para('The next line.', { tight: true }), para('Another paragraph.')] });
    const ps = [...c.querySelectorAll('.letter-body .letter-para')];
    expect(ps.map((p) => p.classList.contains('is-tight'))).toEqual([false, true, false]);
    expect(new Set(ps.map((p) => p.getAttribute('data-hl-key'))).size).toBe(3);
  });

  it('a poem its page has in roman says so, kept in lines or in segments; any other is as it was', () => {
    const line = [{ t: 'text', v: 'No more shall I withhold My hand,' }];
    const c = draw({ blocks: [{ type: 'poetry', upright: true, lines: [line] }, { type: 'poetry', upright: true, segments: line }, { type: 'poetry', lines: [line] }] });
    expect([...c.querySelectorAll('.letter-poetry')].map((p) => p.className)).toEqual(['letter-poetry is-upright', 'letter-poetry is-upright', 'letter-poetry']);
  });
});
