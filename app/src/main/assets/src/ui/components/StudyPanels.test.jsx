/* StudyPanels / InlineNotes / InlineEcho — the volume caption on a votNote.
   ──────────────────────────────────────────────────────────────────────────
   The New Testament Study Bible PDF lists most notes as
   "10:1  Volume One, Humility and The Word of God, …" but five rows name no
   volume, because the letter they cite is not in a published volume. The
   importer put the title in BOTH fields for those (or null in `vol`), which
   is faithful to the source — and every render path printed `n.vol` raw, so
   the reader was shown the title twice, or an echo pill ending in a bare
   em dash.

   These pin the display: a real volume is captioned, a duplicate is not, and
   a note whose letter cannot be resolved renders as static text — no chevron,
   no button, no dead-end tap. */

import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { render, cleanup, screen, fireEvent } from '@testing-library/react';
import { StudyPanels } from './StudyPanels.jsx';
import { InlineNotes } from './InlineNotes.jsx';
import { InlineEcho } from './InlineEcho.jsx';
import { votNoteVolLabel } from '../../data/vot-note-label.js';
import { captureAnchor, placeTarget } from '../../utils/scroll-place.js';

const g = /** @type {any} */ (globalThis);
const Panels = /** @type {any} */ (StudyPanels);
const Inline = /** @type {any} */ (InlineNotes);
const Echo = /** @type {any} */ (InlineEcho);

// The real rows, verbatim from matthew.js.
const REAL_VOLUME = {
  ref: '10:1', vol: 'Volume One', letter: 'Humility and The Word of God',
  excerpt: 'Thus says The Lord to His servant…',
};
const DUPLICATED = {
  ref: '26:28',
  vol: 'The Promise',
  letter: 'The Promise',
  excerpt: 'Your sins are forgiven you…',
};
const NULL_VOL = {
  ref: '5:1-11', vol: null,
  letter: 'The Blessed: More Declarations of Blessedness From The Lord, Our God and Savior',
  excerpt: 'Everything which comes from the mouth of The Lord your God is a blessing for all!',
};

beforeEach(() => {
  // Components read these as free-var globals (window-attached in prod).
  g.votNoteVolLabel = votNoteVolLabel;
  // Only the ordinary note resolves; the volume-less ones do not exist in the
  // corpus, which is exactly the live situation.
  g.resolveVotLetter = (vol, letter) => (letter === 'Humility and The Word of God'
    ? { id: 'humility', screen: 'vot-one-letter', volKey: 'one' } : null);
  g.StaticSubtree = ({ children }) => children;
  g.renderCommentaryCite = (c) => c;
});
afterEach(() => { cleanup(); });

describe.each([
  ['StudyPanels', Panels],
  ['InlineNotes', Inline],
])('%s — volume caption', (name, Comp) => {
  it('captions a note that names a real volume', () => {
    render(<Comp scriptures={[]} votNotes={[REAL_VOLUME]} onVotLetterClick={() => {}} />);
    expect(screen.getByText('Volume One')).toBeTruthy();
  });

  it('does NOT print the title twice when vol duplicates the letter', () => {
    render(<Comp scriptures={[]} votNotes={[DUPLICATED]} onVotLetterClick={() => {}} />);
    // The title stays (r-study2, W2i: a serif title, no quotes); the caption above it must be gone.
    // InlineNotes still quotes it. Exactly one leaf carries the words: a caption would be a second.
    const hits = screen.getAllByText((_t, el) => !!el && !el.children.length
      && /^["“”]?The Promise["“”]?$/.test((el.textContent || '').trim()));
    expect(hits).toHaveLength(1);
  });

  it('renders a volume-less note as static text, not a dead-end button', () => {
    const { container } = render(
      <Comp scriptures={[]} votNotes={[DUPLICATED]} onVotLetterClick={() => {}} />);
    expect(container.querySelector('button')).toBeNull();
    // …and the reader still gets the reference, the title and the excerpt.
    expect(container.textContent).toContain('26:28');
    expect(container.textContent).toContain('The Promise');
    expect(container.textContent).toContain('Your sins are forgiven you');
  });

  it('still offers the tap when the letter DOES resolve', () => {
    const { container } = render(
      <Comp scriptures={[]} votNotes={[REAL_VOLUME]} onVotLetterClick={() => {}} />);
    expect(container.querySelector('button')).toBeTruthy();
  });

  it('omits the caption entirely for a null volume', () => {
    const { container } = render(
      <Comp scriptures={[]} votNotes={[NULL_VOL]} onVotLetterClick={() => {}} />);
    const caption = container.querySelector('.vot-note-vol, .inline-vot-vol');
    expect(caption).toBeNull();
  });
});

describe.each([
  ['StudyPanels', Panels],
  ['InlineNotes', Inline],
])('%s — what the book prints on a row', (name, Comp) => {
  const draw = (scriptures, votNotes) => render(<Comp scriptures={scriptures} votNotes={votNotes} onVotLetterClick={() => {}} />).container;
  it('a letter Timothy keeps in no list has no badge of ours, and opens nothing (matthew-15)', () => {
    const el = draw([], [DUPLICATED]);
    expect(el.textContent).not.toMatch(/hidden manna/i);
    expect(el.querySelector('.vot-note-chevron, .inline-vot-chevron')).toBeNull();
  });
  it('"wedding garment:" stands before the volume and before the verse (matthew-9)', () => {
    g.MATTHEW_NKJV = { 'Colossians 3:9-10': '9. Do not lie' };
    const el = draw([{ ref: '22:11', word: 'wedding garment:', cite: 'Colossians 3:9-10' }], [{ ...REAL_VOLUME, ref: '22:11', word: 'wedding garment:' }]);
    delete g.MATTHEW_NKJV;
    expect(el.querySelector('.vot-note-header, .inline-vot-header').textContent).toBe('22:11 wedding garment: Volume One');
    expect(el.querySelector('.scripture-ref-text, .inline-note-cite').textContent).toBe('wedding garment: Colossians\u00a03:9-10');   // the book's name never stands apart from its numbers
  });
  it('Timothy\'s remark has a line of its own under the letter\'s words (matthew-21)', () => {
    const el = draw([], [{ ...REAL_VOLUME, remark: '(a remark.)' }]);
    expect([...el.querySelectorAll('.vot-note-excerpt, .inline-vot-excerpt')].map((e) => e.textContent)).toEqual([REAL_VOLUME.excerpt, '(a remark.)']);
  });
});

/* matthew-7: until 12-25 every note here was cut at two lines, and a tap left the page for the letter. */
describe('StudyPanels — the letters\' notes fold as footnotes do', () => {
  const ONLINE = { ref: '7:1-5', vol: 'Volume One', letter: 'Humility and The Word of God' };   // "See online": no words
  let pages = 0;
  const panel = (key, go) => <Panels scriptures={[]} votNotes={[REAL_VOLUME, DUPLICATED, ONLINE]} onVotLetterClick={go} hlKeyBase={key} />;
  const draw = () => {
    const go = vi.fn(), r = render(panel('study:matthew-10-' + (pages += 1), go));
    return { ...r, go, row: r.container.querySelector('.footnote-list-item') };
  };
  it('a tap opens the note where it stands; "Read letter" is the way to the letter, at its words', () => {
    const { row, go } = draw();
    fireEvent.click(row);
    expect(go).not.toHaveBeenCalled();
    expect(row.hasAttribute('data-open')).toBe(true);
    expect(row.querySelector('.footnote-list-fold').getAttribute('aria-label')).toBe('10:1, Volume One, Humility and The Word of God');
    fireEvent.click([...row.querySelectorAll('.note-act')].find((b) => b.textContent === 'Read letter'));
    expect(go).toHaveBeenCalledWith('Volume One', REAL_VOLUME.letter, REAL_VOLUME.excerpt);
  });
  it('a note without words opens its letter at once; one whose letter is not here is text, under the key its marks hang on', () => {
    const { container, go } = draw();
    const plain = [...container.querySelectorAll('.ui-group > .vot-note')];
    expect(plain.map((e) => e.tagName)).toEqual(['DIV', 'BUTTON']);
    expect(plain[0].getAttribute('data-hl-key')).toMatch(/-v1$/);
    fireEvent.click(plain[1]);
    expect(go).toHaveBeenCalledWith('Volume One', ONLINE.letter, undefined);
  });
  it('a screen reader hears all that the head shows: the verses, the book\'s word, the volume, the letter', () => {
    const { container } = render(<Panels scriptures={[]} votNotes={[{ ...REAL_VOLUME, ref: '22:11', word: 'wedding garment:' }]} onVotLetterClick={() => {}} />);
    expect(container.querySelector('.footnote-list-name').getAttribute('aria-hidden')).toBe('true');
    expect(container.querySelector('.footnote-list-fold').getAttribute('aria-label')).toBe('22:11, wedding garment:, Volume One, Humility and The Word of God');
  });
  it('a copy of a note\'s words names their letter or entry, never Matthew; Timothy\'s remark beside them, the study\'s notes', () => {
    const real = g.resolveVotLetter;
    g.resolveVotLetter = (vol, letter) => (letter === 'Solace' ? { id: 'solace', screen: 'wtlb-two-entry', volKey: 'wtlb2' } : real(vol, letter));
    const { container } = render(<Panels scriptures={[]} onVotLetterClick={() => {}} hlKeyBase="study:matthew-16:panel"
      votNotes={[REAL_VOLUME, { ...REAL_VOLUME, vol: 'Words To Live By: Part Two', letter: 'Solace' }, { ...REAL_VOLUME, remark: '(a remark.)' }]} />);
    g.resolveVotLetter = real;
    expect([...container.querySelectorAll('.vot-note-excerpt')].slice(0, 3).map((e) => e.closest('[data-copy-key]').getAttribute('data-copy-key')))
      .toEqual(['letter:humility', 'wtlb:solace', 'study:matthew-16:panel']);
  });
  it('the letters landing after the page make the notes fold, and measure them', () => {
    const real = g.resolveVotLetter;
    const tall = vi.spyOn(Element.prototype, 'scrollHeight', 'get').mockReturnValue(300);
    g.resolveVotLetter = () => null;
    const { container, rerender } = render(panel('study:matthew-10-late', () => {}));
    expect(container.querySelector('.footnote-list-item')).toBeNull();
    g.resolveVotLetter = real;
    rerender(panel('study:matthew-10-late', () => {}));
    expect(container.querySelector('.footnote-list-words').hasAttribute('data-long')).toBe(true);
    tall.mockRestore();
  });
});

describe('InlineEcho — pill label', () => {
  it('names the verse and nothing after it', () => {
    const { container } = render(<Echo scriptures={[]} votNotes={[NULL_VOL]} />);
    const text = container.textContent || '';
    expect(text).toMatch(/Note at verse 11$/);
  });

  it('does not repeat a duplicated title on the pill', () => {
    const { container } = render(<Echo scriptures={[]} votNotes={[DUPLICATED]} />);
    expect(container.textContent).not.toContain('The Promise');
  });
});

/* reading-flow hunt 2026-11-04: a commentary row's references (Matthew 11:13-14's "(Matthew 11:14)",
   the cross-references "Malachi 4:4-6" and "1 John 3:2" that have no Matthew verse entry) were gold
   and opened nothing. They open the chapter's scripture sheet, named for the row's verse. */
describe('a commentary row\'s references open the scripture sheet', () => {
  beforeEach(() => { g.MATTHEW_NKJV = {}; });
  afterEach(() => { delete g.MATTHEW_NKJV; });
  const ROW = { ref: '11:13-14', cite: 'Malachi 4:4-6' };
  for (const [name, Comp] of [['StudyPanels', Panels], ['InlineNotes', Inline]]) {
    it(name + ': a tap on the reference opens it', () => {
      const opened = [];
      render(<Comp scriptures={[ROW]} votNotes={[]} onScriptureClick={(s) => opened.push(s)} hlKeyBase="study:matthew-11:13" />);
      const ref = /** @type {HTMLElement} */ (document.querySelector('.inline-scrip-ref'));
      expect(ref && ref.textContent).toBe('Malachi 4:4-6');
      ref.click();
      expect(opened).toEqual([{ ref: '11:13-14', cite: 'Malachi 4:4-6' }]);
    });
  }
});

/* 12-31: a note in the text can be seven screens long. A place deep in one was kept by the verse after it, so the phone
   turned on its side put the words 1,800 px down the page. */
describe('a place deep in a long note, in the text', () => {
  it('is kept by the note: the same share of it is on the screen when the page has another width', () => {
    const verse = (/** @type {number} */ n) => <span data-hl-key={'study:matthew-10:' + n} />;
    render(<div className="col">{verse(1)}<Inline scriptures={[]} votNotes={[REAL_VOLUME, { ...REAL_VOLUME, excerpt: 'And again…' }]} onVotLetterClick={() => {}} hlKeyBase="study:matthew-10:1" />{verse(2)}</div>);
    const col = /** @type {any} */ (document.querySelector('.col'));
    let tall = 2000;                                // of each note
    const parts = [...col.querySelectorAll('span[data-hl-key], .inline-vot-note')];
    const heights = () => [100, tall, tall, 100];
    col.getBoundingClientRect = () => ({ top: 0, bottom: 800, height: 800, width: 390 });
    parts.forEach((el, i) => { el.getBoundingClientRect = () => { const top = heights().slice(0, i).reduce((a, b) => a + b, 0) - col.scrollTop; return { top, bottom: top + heights()[i], height: heights()[i], width: 390 }; }; });
    expect(parts.length).toBe(4);
    col.scrollTop = 100 + 2000 + 1000;              // half way down the second note
    const kept = { y: col.scrollTop, ...captureAnchor(col) };
    tall = 1000;                                    // the phone on its side
    expect(placeTarget(col, kept).y).toBe(100 + 1000 + 500);
    // opened again another day: the notes of a verse he opened by its sign are shut, and he is at the verse they are of
    for (const note of parts.splice(1, 2)) note.remove();
    parts.forEach((el, i) => { el.getBoundingClientRect = () => ({ top: 100 + i * 100 - col.scrollTop, bottom: 200 + i * 100 - col.scrollTop, height: 100, width: 390 }); });
    expect(placeTarget(col, kept)).toEqual({ y: 100, anchored: true });
  });
});
