// @ts-nocheck -- the real stores on the classic globals
/* A mark stays on its words: where the site puts a paragraph above them, where a study note has moved, and on every copy of a note. */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { render, cleanup } from '@testing-library/react';
import { readFileSync } from 'node:fs';
import * as ReactDOM from 'react-dom';
import { LetterView } from './LetterView.jsx';
import { WtlbEntryView } from './WtlbEntryView.jsx';
import { Segments } from '../components/Segments.jsx';
import { StudyPanels } from '../components/StudyPanels.jsx';
import { InlineNotes } from '../components/InlineNotes.jsx';
import { noteKeys, notesOnVerse } from '../components/VerseNotes.jsx';
import { renderTextWithScripRefs } from '../../utils/render-text.jsx';
import { segmentRenderText } from '../../utils/segment-dom-text.js';
import { getNotesForVerse } from '../../utils/scripture-parse.js';
import { applyDOMHighlights, StaticSubtree } from '../../renderer/annotation-engine.jsx';
import { AnnotationStore } from '../../stores/annotation-store.js';
import { NoteStore } from '../../stores/note-store.js';
import { BookmarkStore } from '../../stores/bookmark-store.js';
import { LinkStore } from '../../stores/link-store.js';
import { remapCorpusMarks, _resetCorpusRemap } from '../../stores/corpus-mark-remap.js';
import { memoryDisk } from '../test-utils.js';

const aloud = vi.hoisted(() => ({ keyOf: null }));
vi.mock('../components/ReadAlongHighlight.jsx', () => ({ ReadAlongHighlight: (p) => { aloud.keyOf = p.hlKeyFn; return null; } }));
const data = (file, name) => new Function(readFileSync('app/src/main/assets/src/data/' + file, 'utf8') + ';return ' + name)();
const MATTHEW = data('matthew.js', 'MATTHEW'), chapter = (n) => MATTHEW.chapters.find((c) => c.num === n);
const Nothing = () => null, noop = () => {};
const G = {
  ReactDOM, AnnotationStore, NoteStore, BookmarkStore, LinkStore, NotebookStore: undefined, Segments, StaticSubtree, renderTextWithScripRefs, segmentRenderText,
  ScreenLayout: ({ children }) => <div>{children}</div>, LibraryNav: Nothing, StickyChapterNav: Nothing, HomeBtn: Nothing, NavButtons: Nothing, FootnoteListSection: Nothing,
  ProphecyGroup: Nothing, ProphecyExpandToggle: Nothing, useMarkAsRead: noop, resolveVotLetter: Nothing, votNoteVolLabel: (n) => n.vol, MATTHEW_NKJV: {},
};

beforeEach(() => {
  vi.restoreAllMocks(); memoryDisk(); localStorage.clear(); _resetCorpusRemap();
  for (const s of [AnnotationStore, NoteStore, BookmarkStore, LinkStore]) s._resetForTests({ forceLoaded: true });
  window.navHandoff = { peek: () => null, clear: noop };
  Object.assign(globalThis, G);
});
afterEach(() => { cleanup(); for (const k of Object.keys(G)) delete globalThis[k]; });

let n = 0;
const blocks = () => [...document.querySelectorAll('[data-hl-key][data-hl-dom]')];
const keyOf = (words) => blocks().find((b) => b.textContent.includes(words)).getAttribute('data-hl-key');
const text = (key) => blocks().find((b) => b.getAttribute('data-hl-key') === key).textContent;
function mark(words, key = keyOf(words), at = text(key).indexOf(words)) {
  const id = 'm' + (++n);
  AnnotationStore.add(key, { id, groupId: id, kind: 'highlight', color: 'yellow', start: at, end: at + words.length, text: words, created: n });
}
const painted = () => { applyDOMHighlights(); return [...document.querySelectorAll('mark')].map((m) => m.textContent); };

const WORDS = ['Thus says The Lord: the first paragraph.', 'Hear, O My people, and be wise in your hearts.', 'None shall stand who will not bend.', 'Says The Lord.'];
const NEW = 'A new opening the site added above the rest.';
const letter = (blocks) => render(<LetterView letter={{ id: 'l1', title: 'A letter', footnotes: {}, nkjv: {}, blocks: blocks.map(({ text: v, ...b }) => ({ type: 'para', segments: [{ t: 'text', v }], ...b })) }} volKey="one" onNavigate={noop} onHome={noop} />);
const entry = (paragraphs) => render(<WtlbEntryView entry={{ id: 'l1', num: 1, title: 'An entry', paragraphs: paragraphs.map((p) => ({ align: 'justify', ...p })) }} volKey="wtlb-one" onNavigate={noop} onHome={noop} />);

it.each([['a letter', letter], ['a Words To Live By entry', entry]])('%s gets a new first paragraph: what he marked before, and the voice, stay on their words', (_what, draw) => {
  const marked = ['be wise in your hearts', 'None shall stand', 'Says The Lord.'];
  draw(WORDS.map((w) => ({ text: w })));   // as every older build drew it: no paragraph had a number of its own
  marked.forEach((w) => mark(w));
  cleanup();
  draw([{ text: NEW, bid: 4 }, ...WORDS.map((w, bid) => ({ text: w, bid }))]);
  expect(painted()).toEqual(marked);
  expect([aloud.keyOf('l1', 0), aloud.keyOf('l1', 2)]).toEqual([keyOf(NEW), keyOf(WORDS[1])]);
});

describe('the notes of the Matthew study', () => {
  const at = (ch) => 'study:matthew-' + ch.num + ':';
  const end = (ch) => <StudyPanels scriptures={ch.scriptures || []} votNotes={ch.votNotes || []} hlKeyBase={at(ch) + 'panel'} keysOf={(x) => noteKeys(ch, at(ch), x)} />;
  const beside = (ch, v, notes = notesOnVerse) => <InlineNotes {...notes(ch, v)} hlKeyBase={at(ch) + v} keysOf={(x) => noteKeys(ch, at(ch), x)} />;

  it('marks made before two notes moved are on their words again, under the chapter and beside the verse', () => {
    const ch = chapter(11), words = 'two-fold fulfillment';
    for (const [view, was] of [[end(ch), 'panel-s3'], [beside(ch, 14, getNotesForVerse), '14-s0']]) {
      const { unmount } = render(view);
      mark(words, at(ch) + was, text(keyOf(words)).indexOf(words));
      remapCorpusMarks();
      expect(painted()).toEqual([words]);
      unmount(); AnnotationStore.replaceAll({}); _resetCorpusRemap();
    }
  });

  it('a mark made at the verse shows after the chapter too, and one made there at the verse', () => {
    const ch = chapter(16), both = () => render(<div>{beside(ch, 18)}{end(ch)}</div>);
    both();
    const [verse, after] = blocks().filter((b) => b.textContent.includes('ekklesia')).map((b) => b.getAttribute('data-hl-key'));
    mark('ekklesia', verse); mark('an assembly', after);
    expect(painted().sort()).toEqual(['an assembly', 'an assembly', 'ekklesia', 'ekklesia']);
  });
});
