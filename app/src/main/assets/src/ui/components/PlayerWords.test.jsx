// @ts-nocheck — drives the REAL AudioPlayer singleton through a fake media element.
/* THE WORDS IN THE PLAYER. The whole letter or chapter in the full player, the clause the voice is in lit from the same
   rows the wash paints, in the letter's own blocks' text domain; a tap on a clause plays from it; "Open the letter"
   whether or not the words are here yet. A WTLB compilation shows the letter under its clock. */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { render, screen, fireEvent, cleanup, act } from '@testing-library/react';
import { AudioPlayer } from '../../utils/audio-player.js';
import { PlayerWords, chapterParas, unitParas } from './PlayerWords.jsx';

class FakeAudio extends EventTarget {
  constructor() {
    super();
    FakeAudio.last = this;
    this._src = ''; this.currentTime = 0; this.duration = 0; this.paused = true; this.readyState = 0;
    this.preload = ''; this.error = null; this.defaultPlaybackRate = 1; this.playbackRate = 1; this.volume = 1;
  }
  get src() { return this._src; }
  set src(v) { this._src = v; this.currentTime = 0; this.readyState = 0; this.playbackRate = this.defaultPlaybackRate; }
  play() { this.paused = false; this.readyState = 4; this.dispatchEvent(new Event('playing')); return Promise.resolve(); }
  pause() { if (!this.paused) { this.paused = true; this.dispatchEvent(new Event('pause')); } }
  load() {}
  removeAttribute(name) { if (name === 'src') this._src = ''; }
}

const SENTENCE = 'Many things you must overcome in the years ahead; many things will I show you, many things will I teach you.';
const LETTER = {
  id: 'chosen',
  title: 'Chosen by God',
  blocks: [
    { type: 'heading', segments: [{ t: 'text', v: 'Chosen by God' }] },
    { type: 'para', segments: [{ t: 'text', v: 'Beloved, hear Me. ' }, { t: 'text', v: SENTENCE }] },
  ],
};
// Clause onsets into block 1's DOM text ("Beloved, hear Me. " is 18 characters).
const B = 'Beloved, hear Me. '.length;
const at = (s) => B + SENTENCE.indexOf(s);
const ROWS = [
  [2.0, 1, 0, 17, 0],
  [4.0, 1, at('Many'), at('many things will I show'), 0],
  [7.0, 1, at('many things will I show'), at('many things will I teach'), 0],
  [9.0, 1, at('many things will I teach'), B + SENTENCE.length, 0],
];
const ENTRY = { id: 'gift', title: 'Embracing The Gift', paragraphs: [{ text: 'Receive the gift {{ref:John 3:16}} with joy.' }] };
const PART1 = 'sectionAsset1';

beforeEach(() => {
  globalThis.Audio = FakeAudio;
  globalThis.AUDIO_MANIFEST = { 'one:chosen': [['idChosen', 'B']] };
  globalThis.AUDIO_SYNC = { 'one:chosen': ROWS };
  globalThis.AUDIO_SECTIONS = { wtlb1: [['Part 1', PART1, 'T']] };
  globalThis.AUDIO_SYNC_SECTIONS = { [PART1]: { 'wtlb1:gift': [[10, 0, -1, -1, 0]] } };
  globalThis.COL_BY_KEY = new Map([['one', { volKey: 'one' }], ['wtlb1', { volKey: 'wtlb1' }]]);
  globalThis.colLetterArr = (col) => (col.volKey === 'one' ? [LETTER] : [ENTRY]);
  localStorage.removeItem('vot-audio-pos');
  AudioPlayer.stop();
});

afterEach(() => {
  cleanup();
  AudioPlayer.stop();
  for (const k of ['AUDIO_MANIFEST', 'AUDIO_SYNC', 'AUDIO_SECTIONS', 'AUDIO_SYNC_SECTIONS', 'COL_BY_KEY', 'colLetterArr']) delete globalThis[k];
});

const playLetter = () => AudioPlayer.playLetter({ volKey: 'one', letter: { id: 'chosen', title: 'Chosen by God' }, collectionLabel: 'Volume One' });
const current = () => { const s = AudioPlayer.getState(); return s.queue[s.qi]; };
const draw = (time, props = {}) => render(<PlayerWords track={current()} time={time} title="Chosen by God" onOpen={() => {}} {...props} />);
const box = () => document.querySelector('.np-words-lines');
const lit = () => [...box().querySelectorAll('.is-now')].map((e) => e.textContent).join('').trim();
/** One paragraph as [words, row] pairs. */
const cut = (unit, rows, i = 0) => unitParas(unit, rows)[i].pieces.map((p) => [p.t, p.row]);

describe('PlayerWords', () => {
  it('shows the whole letter, the clause being read lit in it', () => {
    playLetter();
    draw(9.5);
    expect(box().textContent).toBe('Beloved, hear Me. ' + SENTENCE);   // the heading that repeats the title is left out
    expect(lit()).toBe('many things will I teach you.');
    expect(box().classList.contains('is-live')).toBe(true);
  });

  it('follows the clock from clause to clause', () => {
    playLetter();
    const { rerender } = draw(4.5);
    expect(lit()).toBe('Many things you must overcome in the years ahead;');
    rerender(<PlayerWords track={current()} time={7.5} title="Chosen by God" onOpen={() => {}} />);
    expect(lit()).toBe('many things will I show you,');
  });

  it('a tap on a clause plays from it; a tap on words nobody reads does nothing', () => {
    playLetter();
    const seek = vi.spyOn(AudioPlayer, 'seek').mockImplementation(() => {});
    try {
      draw(4.5);
      fireEvent.click(screen.getByText('many things will I teach you.'));
      expect(seek).toHaveBeenCalledWith(9);
      fireEvent.click(box());
      expect(seek).toHaveBeenCalledTimes(1);
    } finally { seek.mockRestore(); }
  });

  it('opens the letter from its button', () => {
    playLetter();
    const open = vi.fn();
    draw(9.5, { onOpen: open });
    expect(document.querySelector('.song-lyrics-head').textContent).toBe('Reading nowOpen the letter');
    // look-4: the chevron is the kit's icon, not a typed ›
    expect(document.querySelector('.audio-manager-jump svg[data-icon="chev"]')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Open the letter — Chosen by God; playback continues' }));
    expect(open).toHaveBeenCalledTimes(1);
  });

  it('while the voice reads the header, its lines are the lit words (sweep item 7)', () => {
    globalThis.colLetterArr = () => [{
      ...LETTER, from: 'From The Lord, Our God and Savior', spoken: 'The Word of The Lord Spoken to Timothy',
      forLine: 'For All Those Who Have Ears to Hear', noteLine: [{ t: 'text', v: '(Regarding the dead' }, { t: 'fn', v: '1' }, { t: 'text', v: ')' }],
    }];
    playLetter();
    draw(1);
    expect(lit()).toBe('From The Lord, Our God and Savior\nThe Word of The Lord Spoken to Timothy\nFor All Those Who Have Ears to Hear\n(Regarding the dead)');
  });

  it('has the words that stand before the body (a question asked, a dream), lit while the voice reads them', () => {
    globalThis.colLetterArr = () => [{
      ...LETTER, from: 'From The Lord', preamble: 'This question was asked of The Lord.',
      sectionIntro: [{ type: 'heading', text: 'A Dream of a Coming Storm' }, { type: 'para', segments: [{ t: 'text', v: 'I saw a storm coming.' }, { t: 'fn', v: '1' }] }],
    }];
    playLetter();
    const r = draw(1);
    const words = [...box().querySelectorAll('.np-words-p')].map((p) => p.textContent);
    // the dream first, as on its page: the letter is its interpretation
    expect(words.slice(0, 3)).toEqual(['A Dream of a Coming Storm', 'I saw a storm coming.', 'From The Lord\nThis question was asked of The Lord.']);
    expect(lit()).toBe(words.slice(0, 3).join(''));
    r.rerender(<PlayerWords track={current()} time={4.5} title="" onOpen={() => {}} />);
    expect(lit()).toBe('Many things you must overcome in the years ahead;');
  });

  it('a header line that goes on keeps its break', () => {
    const unit = { ...LETTER, from: ' From  The Lord ', forLine: 'For One Who Asked if They Can Serve as a Pastor\nEven Though They Fell' };
    expect(unitParas(unit, null)[0]).toMatchObject({ kind: 'head', pieces: [{ t: 'From The Lord\nFor One Who Asked if They Can Serve as a Pastor\nEven Though They Fell' }] });
  });

  it('a header line kept in segments gives its words, whichever line it is (The Shadow of The Almighty lost who it is from)', () => {
    const line = (v) => [{ t: 'text', v }, { t: 'fn', v: '1' }];
    const unit = { ...LETTER, from: line('The Interpretation of the Vision Given to Timothy'), spoken: line('The Word of The Lord'), forLine: [{ t: 'letter-link', label: 'For All Those', link: {} }, { t: 'text', v: ' Who Have Ears' }] };
    expect(unitParas(unit, null)[0].pieces[0].t).toBe('The Interpretation of the Vision Given to Timothy\nThe Word of The Lord\nFor All Those Who Have Ears');
  });

  it('a paragraph that is the last one’s next line stands right under it', () => {
    const para = (v, more) => ({ type: 'para', segments: [{ t: 'text', v }], ...more });
    globalThis.colLetterArr = () => [{ ...LETTER, blocks: [para('Hear Me.'), para('Many things must you overcome.', { tight: true }), para('Amen.')] }];
    globalThis.AUDIO_SYNC = {};
    playLetter();
    draw(1);
    expect([...box().querySelectorAll('.np-words-p')].map((p) => p.classList.contains('is-tight'))).toEqual([false, true, false]);
  });

  it('leaves out a header line that only repeats the title', () => {
    const unit = { ...LETTER, title: 'A Vision (Jesus) of the World', from: 'A Vision of the World' };
    expect(unitParas(unit, ROWS).map((p) => p.kind)).toEqual(['title', '']);
  });

  it('shows the letter under a compilation clock', () => {
    AudioPlayer.playSection('wtlb1', 0, 'Words to Live By: Part One');
    draw(12);
    expect(lit()).toBe('Receive the gift (John 3:16) with joy.');
  });

  it('shows a part of a study, and says Open the part, as its page does', () => {
    globalThis.BIBLE_STUDIES = [{ id: 'purity', chapters: [{ id: 'purity-ch1', title: 'Purity', blocks: LETTER.blocks }] }];
    globalThis.AUDIO_MANIFEST['study:purity-ch1'] = [['idStudy', 'T']];
    globalThis.AUDIO_SYNC['study:purity-ch1'] = ROWS;
    try {
      AudioPlayer.playLetter({ volKey: 'study', letter: { id: 'purity-ch1', title: 'Purity' }, collectionLabel: 'Purity' });
      draw(4.5);
      expect(lit()).toBe('Many things you must overcome in the years ahead;');
      expect(document.querySelector('.audio-manager-jump').textContent).toBe('Open the part');
    } finally { delete globalThis.BIBLE_STUDIES; }
  });

  it('a recording with no timings still shows its words, none of them dim', () => {
    globalThis.AUDIO_SYNC = {};
    playLetter();
    draw(9.5);
    expect(box().textContent).toContain(SENTENCE);
    expect(lit()).toBe('');
    expect(box().classList.contains('is-live')).toBe(false);
  });

  it('with the text not landed yet, is just "Open the letter", and with no page to open either renders nothing', () => {
    playLetter();
    delete globalThis.colLetterArr;
    const { container, rerender } = draw(0.5);
    expect(screen.queryByText('Reading now')).toBeNull();
    expect(screen.getByRole('button').textContent).toBe('Open the letter');
    rerender(<PlayerWords track={current()} time={0.5} title="" onOpen={null} />);
    expect(container.innerHTML).toBe('');
  });
});

describe('unitParas: the words cut where the timing rows are', () => {
  it('leaves footnote markers out, and the offsets still land', () => {
    const unit = { blocks: [{ type: 'para', segments: [{ t: 'text', v: 'adopted son of Abraham,' }, { t: 'fn', v: '1' }, { t: 'text', v: ' says The Lord.' }] }] };
    const mid = 'adopted son of Abraham,1 '.length;
    expect(cut(unit, [[1, 0, 0, mid - 1, 0], [2, 0, mid, mid + 'says The Lord.'.length, 0]]))
      .toEqual([['adopted son of Abraham,', 0], [' ', -1], ['says The Lord.', 1]]);
  });

  it('widens a row a character off its word to whole words, and keeps the words no row reads', () => {
    const [head, read, rest] = cut(LETTER, [[4, 1, at('Many') + 1, at('many things will I show') - 2, 0]]);
    expect(head).toEqual(['Beloved, hear Me. ', -1]);
    expect(read).toEqual(['Many things you must overcome in the years ahead;', 0]);
    expect(rest[1]).toBe(-1);
  });

  /* Corbin 10-25 (Volume Seven, "I Am Calling You Out! (Part 1)"): the card read "heal;And heal;And though I", the
     poem's lines run together and the word at the seam twice. Its rows end exactly where a drawn line does. */
  it('breaks a poem at its lines, and never widens a row across one', () => {
    const lines = ['And though I afflict, I will also heal;', 'And though I strike the people in My wrath,', 'I will also bind up their wounds...'];
    const [l0, l1] = [lines[0].length, lines[0].length + lines[1].length];
    const rows = [[1, 0, 0, l0, 0], [2, 0, l0, l1, 0]];
    const want = [[lines[0], 0], ['\n' + lines[1], 1], ['\n' + lines[2], -1]];
    expect(cut({ blocks: [{ type: 'poetry', lines: lines.map((v) => [{ t: 'italic', v }]) }] }, rows)).toEqual(want);
    // A poem kept as bare segments, one a line with its leading newline away on the page.
    expect(cut({ blocks: [{ type: 'poetry', segments: lines.map((v, i) => ({ t: 'text', v: (i ? '\n' : '') + v })) }] }, rows)).toEqual(want);
    // A stanza break inside a run ends its line too.
    expect(cut({ blocks: [{ type: 'para', segments: [{ t: 'text', v: 'heal;' }, { t: 'stanza-break', v: '' }, { t: 'text', v: 'And so' }] }] }, [[1, 0, -1, -1, 0]]))
      .toEqual([['heal;\nAnd so', 0]]);
  });

  it('reads a WTLB paragraph as the page draws it: no emphasis marks, its breaks kept, rows by the raw text', () => {
    const raw = '_Blessed are they,_\n\nWho keep My word, {{ref:Luke 11:28}} always.';
    const a = raw.indexOf('Who');
    expect(cut({ paragraphs: [{ text: raw }] }, [[1, 0, 1, raw.indexOf('_\n'), 0], [2, 0, a, raw.length, 0]]))
      .toEqual([['Blessed are they,', 0], ['\n\nWho keep My word, (Luke 11:28) always.', 1]]);
  });

  it('leaves out a picture and keeps a study\'s own headings', () => {
    const unit = { title: 'A', blocks: [{ type: 'cover-image' }, { type: 'heading', segments: [{ t: 'text', v: 'A' }] }, { type: 'heading', segments: [{ t: 'text', v: 'B' }] }] };
    expect(unitParas(unit, null)).toEqual([{ kind: 'title', pieces: [{ t: 'B', row: -1 }] }]);
  });
});

/* pl-l2b: a Bible chapter goes by the verse, from the verse onsets of the edition the recording is, in that edition's
   words (the NKJV base where it is not loaded), each verse under its number. */
describe('PlayerWords: a Bible chapter', () => {
  beforeEach(() => {
    globalThis.BIBLE_AUDIO_MANIFEST = { 'bible-brm-kjv:john': [['brm2_john_001', '', 'Chapter 1'], ['brm2_john_002', '', 'Chapter 2']] };
    globalThis.BIBLE_AUDIO_BOOKS = [['john', 'John']];
    globalThis.BIBLE_SYNC_BRM_KJV = { john: { 1: [500, 1200, 0] } };   // verse 3 not proven
    globalThis.BIBLE_KJV = { john: { 1: ['In the beginning was the Word,', 'The same was in the beginning with God.', 'All things were made by him;'].map((text, i) => ({ n: i + 1, text })) } };
    globalThis.resolveVerseText = ({ chapter, verse }) => (verse <= 3 ? 'NKJV ' + chapter + ':' + verse : '');
  });
  afterEach(() => {
    for (const k of ['BIBLE_AUDIO_MANIFEST', 'BIBLE_AUDIO_BOOKS', 'BIBLE_SYNC_BRM_KJV', 'BIBLE_KJV', 'BIBLE_WEB', 'resolveVerseText']) delete globalThis[k];
  });

  it('shows every verse in the edition playing, the one being read lit', () => {
    act(() => { AudioPlayer.playBibleBook({ volKey: 'bible-brm-kjv', bookId: 'john', label: 'KJV', chapterNum: 1 }); });
    const { rerender } = draw(3, { title: 'John 1' });
    expect([...box().children].map((p) => p.textContent)).toEqual(['1 In the beginning was the Word,', '2 The same was in the beginning with God.', '3 All things were made by him;']);
    expect(lit()).toBe('');                                             // the chapter's heading is being read
    rerender(<PlayerWords track={current()} time={20} title="John 1" onOpen={() => {}} />);
    expect(lit()).toBe('The same was in the beginning with God.');      // verse 3 unproven: 2 holds
    expect(screen.getByRole('button', { name: 'Open the chapter — John 1; playback continues' }).textContent).toBe('Open the chapter');
  });

  /* The World English Bible has no Acts 8:37, and the end of Romans at 14:24-26, not at 16:25-27. */
  it('shows what the recording reads, under its own numbers: no verse it leaves out, and those it has at another place', () => {
    const web = (...ns) => ns.map((n) => ({ n, text: 'WEB ' + n }));
    globalThis.resolveVerseText = ({ verse }) => (verse <= 40 ? 'NKJV ' + verse : '');
    globalThis.BIBLE_AUDIO_MANIFEST = { 'bible-web:acts': [['web']], 'bible-web:romans': [['web']] };
    const words = (book, chapter, rows) => chapterParas({ key: 'bible-web:' + book, url: '/web.mp3', partLabel: 'Chapter ' + chapter }, rows).map((p) => [p.n, p.pieces[0].t, p.pieces[0].row]);
    expect(words('acts', 8, null).length, 'the NKJV until its own words are here').toBe(40);
    globalThis.BIBLE_WEB = { acts: { 8: web(36, 38) }, romans: { 14: web(23, 24, 25, 26), 16: web(24) } };
    expect(words('acts', 8, [[1, 36], [2, 38]])).toEqual([[36, 'WEB 36', 0], [38, 'WEB 38', 1]]);
    expect(words('acts', 8, null)).toEqual([[36, 'WEB 36', -1], [38, 'WEB 38', -1]]);   // its times still on their way
    expect(words('romans', 14, [[1, 23], [2, 24], [3, 25], [4, 26]])).toEqual([23, 24, 25, 26].map((n, i) => [n, 'WEB ' + n, i]));
    expect(words('romans', 16, [[1, 24]])).toEqual([[24, 'WEB 24', 0]]);
  });

  it('keeps two closing marks on one line (VerseLines.jsx quotesKept)', () => {
    globalThis.BIBLE_KJV = undefined;
    globalThis.resolveVerseText = ({ verse }) => (verse === 3 ? 'And, ‘You shall not dash your foot against a stone.’ ”' : '');
    act(() => { AudioPlayer.playBibleBook({ volKey: 'bible-brm-kjv', bookId: 'john', label: 'KJV', chapterNum: 1 }); });
    draw(3, { title: 'John 1' });
    expect([...box().querySelectorAll('.ui-nowrap')].map((s) => s.textContent)).toEqual(['.’ ”']);
  });
});

describe('PlayerWords: Matthew, which the app holds twice (matthew-2)', () => {
  it('his recording shows the study\'s words, the others the Bible\'s', () => {
    globalThis.resolveVerseText = ({ type, bookId, verse }) => (verse > 1 ? '' : type === 'study' ? 'his words' : bookId === 'matthew-plain' ? 'the Bible' : '');
    const words = (volKey) => JSON.stringify(chapterParas({ key: volKey + ':matthew', partLabel: 'Chapter 1' }, []));
    expect(words('bible-tsot-matthew')).toContain('his words');
    for (const v of ['bible-brm-kjv', 'bible-wop-nkjv', 'bible-web']) expect(words(v), v).toContain('the Bible');
    delete globalThis.resolveVerseText;
  });
});

describe('the box keeps the words being read in view', () => {
  const SIZES = { box: 200, full: 1000, top: 400, tall: 50 };
  let calls = [];
  let prev = [];
  beforeEach(() => {
    calls = [];
    const P = HTMLElement.prototype;
    prev = ['scrollTo', 'clientHeight', 'scrollHeight', 'offsetTop', 'offsetHeight'].map((k) => [k, Object.getOwnPropertyDescriptor(P, k)]);
    P.scrollTo = function (o) { calls.push(o.top); };
    const def = (k, f) => Object.defineProperty(P, k, { configurable: true, get: f });
    def('clientHeight', () => SIZES.box);
    def('scrollHeight', () => SIZES.full);
    def('offsetTop', function () { return this.classList.contains('is-now') ? SIZES.top : 0; });
    def('offsetHeight', function () { return this.classList.contains('is-now') ? SIZES.tall : 0; });
  });
  afterEach(() => {
    SIZES.tall = 50;
    for (const [k, d] of prev) { if (d) Object.defineProperty(HTMLElement.prototype, k, d); else delete HTMLElement.prototype[k]; }
    vi.restoreAllMocks();
  });
  const redraw = (r, time) => r.rerender(<PlayerWords track={current()} time={time} title="" onOpen={() => {}} />);

  it('puts them two fifths down, and moves only when they move', () => {
    playLetter();
    const r = draw(4.5);
    expect(calls).toEqual([340]);          // 400 - (200 - 50) * 0.4
    redraw(r, 5);
    expect(calls.length).toBe(1);
  });

  it('rolls words taller than the box with the voice', () => {
    SIZES.tall = 400;
    playLetter();
    const r = draw(4);                     // the clause runs 4 s to 7 s
    expect(calls).toEqual([380]);
    redraw(r, 5.5);
    expect(calls[1]).toBe(520);            // 400 + half of 400, less 80
    redraw(r, 6.99);
    expect(calls[2]).toBe(620);            // never past its last lines
  });

  it('rolls a long opening with the voice too', () => {
    SIZES.tall = 400;
    globalThis.colLetterArr = () => [{ ...LETTER, preamble: 'This question was asked of The Lord.' }];
    playLetter();
    const r = draw(0.2);
    expect(calls).toEqual([380]);
    redraw(r, 1.5);                        // three quarters of the way to the first clause, at 2 s
    expect(calls[1]).toBe(620);
  });

  it('leaves the box to a hand; paused, for as long as the same words are lit', () => {
    let clock = 1000000;
    vi.spyOn(Date, 'now').mockImplementation(() => clock);
    playLetter();
    const r = draw(4.5);
    act(() => { AudioPlayer.toggle(); });
    fireEvent.touchMove(box());
    clock += 6000;
    redraw(r, 4.6);
    expect(calls.length).toBe(1);
    redraw(r, 9.5);
    expect(calls.length).toBe(2);          // other words are lit: the box goes to them
  });
});
