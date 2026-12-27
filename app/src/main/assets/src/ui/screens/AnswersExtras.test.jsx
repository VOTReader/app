// @ts-nocheck — free-var globals installed on window, same shape as AnswersHome.test.jsx
/* The AOGCG Extras on the real corpus: Saved answers (O5: the screen and the landing's Tools row) and
   Share as a card (O6: the sheet, the 80-word rule). */
import { describe, it, expect, afterEach, beforeEach, vi } from 'vitest';
import { render, cleanup, fireEvent, screen, act, within } from '@testing-library/react';
import * as ReactDOM from 'react-dom';
import { readFileSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { runInNewContext } from 'node:vm';
import { AnswersHome, resetAnswersLanding } from './AnswersHome.jsx';
import { AnswersSaved } from './AnswersSaved.jsx';
import { AnswersCardSheet } from '../sheets/AnswersCardSheet.jsx';

const DATA = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..', 'data');
const ctx = {};
runInNewContext(readFileSync(resolve(DATA, 'answers.js'), 'utf8') + ';this.SITE=ANSWERS_SITE_META;', ctx);
runInNewContext(readFileSync(resolve(DATA, 'answers-meta.js'), 'utf8') + ';this.META=ANSWERS_META;', ctx);
const ANSWERS = ctx.ANSWERS;
const SITE = ctx.SITE;
const NB = (s) => s.replace(/\u00a0/g, ' ');

/* AnnotationStore / NoteStore as the screens read them: all(), get(), subscribe(), getVersion(). */
function stores(marks, notes = {}) {
  let v = 1; const subs = new Set();
  const ann = { all: () => marks, getByGroup: (g) => Object.keys(marks).flatMap((key) => marks[key].filter((a) => a.groupId === g).map((a) => ({ key, ann: a }))), subscribe: (cb) => { subs.add(cb); return () => subs.delete(cb); }, getVersion: () => v };
  const ns = { get: (g) => (notes[g] ? { body: notes[g] } : null), subscribe: (cb) => { subs.add(cb); return () => subs.delete(cb); }, getVersion: () => v };
  window.AnnotationStore = ann; window.NoteStore = ns;
  return { set(next) { marks = next; v++; subs.forEach((cb) => cb()); } };
}
const mark = (gid, start, text, kind = 'highlight') => ({ id: gid + start, groupId: gid, kind, color: 'yellow', start, end: start + text.length, text });

const GLOBALS = ['ScreenLayout', 'SheetHandle', 'useFocusTrap', 'ReactDOM', 'ANSWERS_META', 'AnnotationStore', 'NoteStore', 'PlatformBridge', 'showToast', 'BookmarkStore'];
beforeEach(() => {
  resetAnswersLanding();
  try { localStorage.clear(); } catch (_e) { /* */ }
  window.ScreenLayout = ({ utility: u, children }) => <div><button type="button" data-testid="nav-back" onClick={u.onBack}>{u.backLabel}</button>{u.field || (u.title ? <h1>{u.title}</h1> : null)}{children}</div>;
  window.SheetHandle = ({ onClose, glyph }) => <button type="button" onClick={onClose} aria-label="Close">{glyph || '‹'}</button>;
  window.useFocusTrap = () => ({ current: null });
  window.ReactDOM = ReactDOM;
  window.ANSWERS_META = ctx.META;
});
afterEach(() => { cleanup(); for (const g of GLOBALS) delete window[g]; delete window.__closeSheet; });

const noop = () => {};
const nav = { onBack: noop, onSearch: noop, onHistory: noop, onSettings: noop, theme: 'dark', onThemeChange: noop };
const MARKS = {
  'wtlb:god-speaks-about-the-sabbath:2': [mark('g1', 0, '“Thus says The Lord'), mark('n1', 30, 'My Sabbaths', 'note')],
  'wtlb:there-is-no-other:5': [mark('g2', 0, 'there is no other', 'underline')],
  'letter:the-wide-path:3': [mark('x', 0, 'a letter, not Answers')],
};

describe('Saved answers (O5)', () => {
  it('lists the reader\'s Answers marks by topic in the site\'s order, with the note, the source, and a tap to the paragraph', () => {
    stores(MARKS, { n1: 'Read this again on the Sabbath.' });
    const onOpenTopic = vi.fn();
    render(<AnswersSaved {...nav} entries={ANSWERS} onOpenTopic={onOpenTopic} />);
    expect(document.querySelector('h1').textContent).toBe('Saved answers');
    expect(NB(document.querySelector('.ans-saved-note').textContent)).toBe('3 highlights and notes in 2 topics, in the site’s order');
    expect([...document.querySelectorAll('.ans-sechead .ans-h2')].map((n) => n.textContent)).toEqual(['THERE IS NO OTHER', 'God Speaks About The Sabbath']);
    const hits = [...document.querySelectorAll('.ans-hit')];
    expect(hits.map((h) => h.querySelector('.ans-hit-snip').textContent)).toEqual(['“there is no other”', '“Thus says The Lord”', '“My Sabbaths”']);
    expect(hits[2].querySelector('.ans-hit-note').textContent).toBe('Read this again on the Sabbath.');
    expect(NB(hits[1].querySelector('.ans-hit-src:last-child').textContent)).toBe('“You Shall Not Desecrate the Sabbath” · Volume 3 · 3/29/06');
    expect(document.body.textContent).not.toContain('a letter, not Answers');
    fireEvent.click(hits[1]);
    // the marked words themselves: a paragraph can be taller than the screen, and the mark is what he came for
    expect(onOpenTopic).toHaveBeenCalledWith('god-speaks-about-the-sabbath', '“Thus says The Lord', 'Saved answers', null, null, 2, 'g1');
    // a mark that runs on into the next paragraph: its words in the first, the only ones the landing finds there
    cleanup();
    stores({ 'wtlb:there-is-no-other:5': [mark('g3', 40, 'at the end.')], 'wtlb:there-is-no-other:6': [mark('g3', 0, 'And so on')] });
    render(<AnswersSaved {...nav} entries={ANSWERS} onOpenTopic={onOpenTopic} />);
    expect(document.querySelector('.ans-hit-snip').textContent).toBe('“at the end. And so on”');
    fireEvent.click(document.querySelector('.ans-hit'));
    expect(onOpenTopic).toHaveBeenLastCalledWith('there-is-no-other', 'at the end.', 'Saved answers', null, null, 5, 'g3');
    cleanup();
    stores(MARKS, { n1: 'Read this again on the Sabbath.' });
    render(<AnswersSaved {...nav} entries={ANSWERS} onOpenTopic={onOpenTopic} />);
    // WA2 (a-saved): each row has a menu that opens the same place
    fireEvent.click(screen.getAllByRole('button', { name: /^Highlight options/ })[2]);
    fireEvent.click(screen.getByText('Open in the answer'));
    expect(onOpenTopic).toHaveBeenLastCalledWith('god-speaks-about-the-sabbath', expect.anything(), 'Saved answers', null, null, expect.any(Number), expect.any(String));
  });

  /* REFUTE 3 (ruling 2026-12-15: nothing a reader made is hidden by the address stage). A mark whose key names a
     paragraph id no paragraph of the topic holds (made on a longer version of the topic, or by a later corpus) is
     listed as the live build 99fd7aa5f listed it: by its recorded words, at the end of its topic; opening it opens
     the topic with no landing (no paragraph's words to land on), and Remove takes its group out. A mark whose id a
     paragraph holds sits at that paragraph's place, even after a paragraph went in above it. */
  it('lists a mark whose paragraph id no paragraph holds at the end of its topic, opens the topic and removes it', () => {
    const real = ANSWERS.find((e) => e.id === 'there-is-no-other');
    const n = real.paragraphs.length;
    // a paragraph went in at the top (it takes a fresh id); every other paragraph keeps its id
    const topic = { ...real, paragraphs: [{ ...real.paragraphs[0], text: 'A new first paragraph.', bid: n + 50 }, ...real.paragraphs.map((p, i) => ({ ...p, bid: i }))] };
    const entries = ANSWERS.map((e) => (e.id === real.id ? topic : e));
    const removeGroup = vi.fn();
    stores({
      ['wtlb:there-is-no-other:' + (n + 7)]: [mark('gone2', 0, 'words of a paragraph since cut')],
      ['wtlb:there-is-no-other:' + (n + 3)]: [mark('gone1', 0, 'an older paragraph')],
      'wtlb:there-is-no-other:5': [mark('kept5', 0, 'there is no other', 'underline')],
      'wtlb:there-is-no-other:1': [mark('kept1', 4, 'the first kept words')],
    });
    window.AnnotationStore.removeGroup = removeGroup;
    const onOpenTopic = vi.fn();
    render(<AnswersSaved {...nav} entries={entries} onOpenTopic={onOpenTopic} />);
    expect(NB(document.querySelector('.ans-saved-note').textContent)).toMatch(/^4 highlights in 1 topic/);
    const hits = [...document.querySelectorAll('.ans-hit')];
    // known ids in reading order (id 1 now sits at place 2, id 5 at place 6), then the unknown ones in id order
    expect(hits.map((h) => h.querySelector('.ans-hit-snip').textContent))
      .toEqual(['“the first kept words”', '“there is no other”', '“an older paragraph”', '“words of a paragraph since cut”']);
    fireEvent.click(hits[1]);
    expect(onOpenTopic).toHaveBeenLastCalledWith('there-is-no-other', 'there is no other', 'Saved answers', null, null, 6, 'kept5');
    fireEvent.click(hits[2]);
    expect(onOpenTopic).toHaveBeenLastCalledWith('there-is-no-other', null, 'Saved answers', null, null, expect.any(Number), expect.any(String));
    fireEvent.click(screen.getAllByRole('button', { name: /^Highlight options/ })[3]);
    fireEvent.click(screen.getByText('Remove'));
    fireEvent.click(within(screen.getByText('Remove this highlight?').closest('[role="dialog"]') || document.body).getAllByRole('button', { name: 'Remove' }).pop());
    expect(removeGroup).toHaveBeenCalledWith('gone2');
  });

  it('knows a note by its words, not by its mark\'s kind: shows it, says it goes too, and Undo brings both back', () => {
    // a note rides on a plain highlight now (SelectionToolbar): it was listed without its words, and Remove left it without its place
    const marks = { 'wtlb:there-is-no-other:5': [mark('g2', 0, 'there is no other')] };
    const s = stores(marks, { g2: 'My own thought.' });
    window.NoteStore.remove = vi.fn(); window.NoteStore.restore = vi.fn(); window.AnnotationStore.add = vi.fn();
    window.AnnotationStore.removeGroup = vi.fn(() => s.set({}));
    render(<AnswersSaved {...nav} entries={ANSWERS} onOpenTopic={noop} />);
    expect(NB(document.querySelector('.ans-saved-note').textContent)).toMatch(/^1 note in 1 topic/);
    expect(document.querySelector('.ans-hit-note').textContent).toBe('My own thought.');
    fireEvent.click(screen.getByRole('button', { name: /^Highlight options/ }));
    fireEvent.click(screen.getByText('Remove'));
    expect(document.body.textContent).toContain('Its note is deleted too.');
    fireEvent.click(screen.getAllByRole('button', { name: 'Remove' }).pop());
    expect(window.NoteStore.remove).toHaveBeenCalledWith('g2');
    fireEvent.click(document.querySelector('#vot-toast-mark-removed button'));
    expect(window.AnnotationStore.add).toHaveBeenCalledWith('wtlb:there-is-no-other:5', marks['wtlb:there-is-no-other:5'][0]);
    expect(window.NoteStore.restore).toHaveBeenCalledWith('g2', { body: 'My own thought.' });
  });

  /* Fix list 7: Copy the words dropped the copy's answer (no 'Copied') and wrapped words that already open on a
     curly quote in a second pair. */
  it("'Copy the words' copies one pair of quotes and says Copied", async () => {
    stores(MARKS);
    const writeText = vi.fn(() => Promise.resolve());
    Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true });
    window.showToast = vi.fn();
    render(<AnswersSaved {...nav} entries={ANSWERS} onOpenTopic={noop} />);
    fireEvent.click(screen.getAllByRole('button', { name: /^Highlight options/ })[1]);   // “Thus says The Lord
    await act(async () => { fireEvent.click(screen.getByText('Copy the words')); });
    expect(writeText).toHaveBeenCalledWith('“Thus says The Lord”');
    expect(window.showToast).toHaveBeenCalledWith(expect.objectContaining({ text: 'Copied' }));
    delete navigator.clipboard;
  });
  it('a passage in marks of its own (the site’s are straight) wears no second pair', () => {
    stores({ 'wtlb:there-is-no-other:5': [mark('g2', 0, '"I am God, and there is no other."')] });
    render(<AnswersSaved {...nav} entries={ANSWERS} onOpenTopic={noop} />);
    expect(document.querySelector('.ans-hit-snip').textContent).toBe('"I am God, and there is no other."');
  });

  it("'Copy the words' says Couldn’t copy when the clipboard refuses", async () => {
    stores(MARKS);
    Object.defineProperty(navigator, 'clipboard', { value: { writeText: () => Promise.reject(new Error('no')) }, configurable: true });
    window.showToast = vi.fn();
    render(<AnswersSaved {...nav} entries={ANSWERS} onOpenTopic={noop} />);
    fireEvent.click(screen.getAllByRole('button', { name: /^Highlight options/ })[0]);
    await act(async () => { fireEvent.click(screen.getByText('Copy the words')); });
    expect(window.showToast).toHaveBeenCalledWith(expect.objectContaining({ text: 'Couldn’t copy' }));
    delete navigator.clipboard;
  });

  /* intuit-fix #43: "highlight" is the reader's own mark everywhere; Answers called the same mark a "saved line" */
  it('calls a saved mark a highlight in its menu and its remove sheet', () => {
    stores(MARKS);
    render(<AnswersSaved {...nav} entries={ANSWERS} onOpenTopic={noop} />);
    fireEvent.click(screen.getAllByRole('button', { name: /^Highlight options/ })[0]);
    fireEvent.click(screen.getByText('Remove'));
    expect(screen.getByText('Remove this highlight?')).toBeTruthy();
    expect(document.body.textContent).not.toMatch(/saved line/i);
  });

  it('empty: says how to save one; a mark made elsewhere appears at once', () => {
    const s = stores({});
    render(<AnswersSaved {...nav} entries={ANSWERS} onOpenTopic={noop} />);
    expect(screen.getByText('No saved answers yet')).toBeTruthy();
    expect(screen.getByText('Tap the bookmark at the top of an answer, or press and hold a line and tap a color.')).toBeTruthy();   // intuit-fix #27
    expect(screen.getByRole('button', { name: 'Open the “Start here” page' })).toBeTruthy();
    expect(document.querySelector('.ans-saved-note')).toBeNull();
    act(() => s.set({ 'wtlb:there-is-no-other:5': [mark('g2', 0, 'there is no other')] }));
    expect(NB(document.querySelector('.ans-saved-note').textContent)).toMatch(/^1 highlight in 1 topic, in the site’s order/);
    expect(screen.queryByText('No saved answers yet')).toBeNull();
  });

  it('the landing\'s Tools row shows the live counts only when there are any, and opens the screen', () => {
    const s = stores({});
    const onOpenSaved = vi.fn();
    render(<AnswersHome {...nav} entries={ANSWERS} site={SITE} isRead={() => false} onOpenTopic={noop} onOpenMedia={noop} onOpenSaved={onOpenSaved} />);
    // WA1 (a-saved): the door is always offered, beside Charts and videos; its label carries the live count
    const row = () => screen.getByRole('button', { name: /^Saved answers/ });
    expect(row().getAttribute('aria-label')).toBe('Saved answers');
    act(() => s.set(MARKS));
    expect(NB(row().getAttribute('aria-label'))).toBe('Saved answers, 3 highlights and notes in 2 topics');
    expect(row().previousElementSibling.textContent).toBe('Charts and videos');
    fireEvent.click(row());
    expect(onOpenSaved).toHaveBeenCalledTimes(1);
  });
});

describe('Share as a card (O6)', () => {
  it('the card sheet: Parchment · Ink · Night, the preview, Share', () => {
    render(<AnswersCardSheet card={{ passage: '"For I am a Great King! I AM God Eternal!"', cite: '“The Alarm of War” · Volume Six', date: '7/5/10' }} onClose={noop} />);
    const sheet = screen.getByRole('dialog', { name: 'Share as a card' });
    // One choice of three that repaints the card: a radio group (a tablist would want panels to show).
    const group = within(sheet).getByRole('radiogroup', { name: 'Card theme' });
    expect([...group.querySelectorAll('[role="radio"]')].map((t) => [t.textContent, t.getAttribute('aria-checked')]))
      .toEqual([['Parchment', 'true'], ['Ink', 'false'], ['Night', 'false']]);
    const card = sheet.querySelector('canvas');
    expect([card.width, card.height]).toEqual([1080, 1350]);
    // Sized by its class (app.css .ans-card), so the token and theme checks see it.
    expect(card.className).toBe('ans-card');
    expect(card.getAttribute('style')).toBeNull();
    // The preview names what it shows: the excerpt verbatim, its source, its date.
    expect(card.getAttribute('aria-label')).toMatch(/^"For I am a Great King!.*God Eternal!" “The Alarm of War” · Volume \w+ 7\/5\/10$/);
    fireEvent.keyDown(group.querySelector('[role="radio"]'), { key: 'ArrowLeft' });
    expect(group.querySelector('[aria-checked="true"]').textContent).toBe('Night');
    fireEvent.keyDown(group.querySelector('[aria-checked="true"]'), { key: 'Home' });
    expect(group.querySelector('[aria-checked="true"]').textContent).toBe('Parchment');
    fireEvent.keyDown(group.querySelector('[aria-checked="true"]'), { key: 'End' });
    expect(group.querySelector('[aria-checked="true"]').textContent).toBe('Night');
    // An Answers button, on the Answers type scale (the kit's copy button grew to 42px at Text Size 3).
    const share = within(sheet).getByText('Share');
    expect(share.className).toBe('ans-btn');
    expect(share.disabled).toBe(false);
  });

  it('every face the card draws in is loaded before the repaint: the passage, the italic citation and date, the site line', async () => {
    const load = vi.fn(() => Promise.resolve([]));
    const had = Object.getOwnPropertyDescriptor(document, 'fonts');
    Object.defineProperty(document, 'fonts', { value: { load }, configurable: true });
    try {
      render(<AnswersCardSheet card={{ passage: 'I AM The Lord.', cite: '“Title” · Volume 1', date: '1/2/03' }} onClose={noop} />);
      await act(async () => {});
      // Each with the words it draws, so a face split by unicode-range (the app's glyph subset) loads every part.
      expect(load.mock.calls.map((c) => c.join(' | ')).sort()).toEqual([
        '30px serif | answersonlygodcangive.com', '60px serif | I AM The Lord.', 'italic 34px serif | “Title” · Volume 1 1/2/03']);
    } finally {
      if (had) Object.defineProperty(document, 'fonts', had); else delete document.fonts;
    }
  });

  it('on the web the PNG is made when the card is painted, so Share opens the share sheet inside the tap', () => {
    const blob = new Blob(['png'], { type: 'image/png' });
    const ctx2d = { fillRect: vi.fn(), fillText: vi.fn(), measureText: (s) => ({ width: s.length * 10 }) };
    const getContext = vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(ctx2d);
    const toBlob = vi.spyOn(HTMLCanvasElement.prototype, 'toBlob').mockImplementation((cb) => cb(blob));
    const share = vi.fn(() => new Promise(() => {}));
    Object.defineProperty(navigator, 'share', { value: share, configurable: true, writable: true });
    Object.defineProperty(navigator, 'canShare', { value: () => true, configurable: true, writable: true });
    try {
      render(<AnswersCardSheet card={{ passage: 'I AM The Lord.', cite: '“Title” · Volume 1', date: '' }} onClose={noop} />);
      const made = toBlob.mock.calls.length;
      expect(made).toBeGreaterThan(0);
      fireEvent.click(screen.getByText('Share'));
      // Called in the click itself, not after a toBlob callback: the tap's activation is still live.
      expect(share).toHaveBeenCalledTimes(1);
      expect(share.mock.calls[0][0].files[0].type).toBe('image/png');
      expect(toBlob.mock.calls.length).toBe(made);
    } finally {
      getContext.mockRestore(); toBlob.mockRestore();
      delete navigator.share; delete navigator.canShare;
    }
  });

  it('a passage over 80 words is refused, never cut', () => {
    const passage = Array(81).fill('word').join(' ');
    render(<AnswersCardSheet card={{ passage, cite: '“Title” · Volume 1', date: '' }} onClose={noop} />);
    expect(screen.getByText('Choose a shorter passage')).toBeTruthy();
    expect(screen.getByText('A card holds 80 words at most; this passage has 81.')).toBeTruthy();
    expect(document.querySelector('canvas')).toBeNull();
    // No card to theme, so no theme control; the dimmed look is the class's :disabled rule, not inline.
    expect(document.querySelector('[role="radiogroup"]')).toBeNull();
    expect(screen.getByText('Share').disabled).toBe(true);
    expect(screen.getByText('Share').getAttribute('style')).toBeNull();
  });

  it('Share hands the drawn card to the phone and closes; a refusal says so and stays open', async () => {
    const shareImage = vi.fn(() => true);
    window.PlatformBridge = { isAndroid: true, shareImage };
    window.showToast = vi.fn();
    const toDataURL = vi.spyOn(HTMLCanvasElement.prototype, 'toDataURL').mockReturnValue('data:image/png;base64,iVBORw0KGgo=');
    const onClose = vi.fn();
    render(<AnswersCardSheet card={{ passage: 'I AM The Lord.', cite: '“Title” · Volume 1', date: '1/2/03' }} onClose={onClose} />);
    await act(async () => { fireEvent.click(screen.getByText('Share')); });
    expect(shareImage).toHaveBeenCalledWith('iVBORw0KGgo=');
    expect(onClose).toHaveBeenCalledTimes(1);
    shareImage.mockReturnValue(false);
    await act(async () => { fireEvent.click(screen.getByText('Share')); });
    expect(window.showToast).toHaveBeenCalledWith(expect.objectContaining({ text: 'Couldn’t share the card.' }));
    expect(onClose).toHaveBeenCalledTimes(1);
    toDataURL.mockRestore();
  });
});

/* intuit-fix #27: the topic page's bookmark is the obvious way to keep an answer, but Saved answers listed only
   highlights and notes, so a bookmarked topic was nowhere here. Bookmarked answers now head the page. */
describe('Saved answers lists bookmarked topics (intuit-fix #27)', () => {
  function bookmarks(list) {
    let v = 1; const subs = new Set();
    window.BookmarkStore = { all: () => list, subscribe: (cb) => { subs.add(cb); return () => subs.delete(cb); }, getVersion: () => v };
    return { set(next) { list = next; v++; subs.forEach((cb) => cb()); } };
  }
  const bkm = (hlKey, label, created) => ({ id: 'bkm_' + hlKey, hlKey, label, created, updated: created });

  it('a bookmarked topic heads the page and opens the topic; a letter\'s bookmark (same wtlb: key shape) is not an answer', () => {
    stores({});
    bookmarks([bkm('wtlb:there-is-no-other', 'There Is No Other', 2), bkm('wtlb:not-an-answers-id', 'Some WTLB letter', 3)]);
    const onOpenTopic = vi.fn();
    render(<AnswersSaved {...nav} entries={ANSWERS} onOpenTopic={onOpenTopic} />);
    const sec = screen.getByRole('region', { name: 'Bookmarked answers' });
    const rows = sec.querySelectorAll('.ans-row');
    expect(rows.length).toBe(1);
    expect(NB(rows[0].textContent)).toContain(ANSWERS.find((e) => e.id === 'there-is-no-other').title);
    expect(screen.queryByText('No saved answers yet')).toBeNull();
    fireEvent.click(rows[0]);
    expect(onOpenTopic).toHaveBeenCalledWith('there-is-no-other', null, 'Saved answers');
  });

  it('one an older version made on a paragraph opens at that paragraph, as from Yours, not at the top of the topic', () => {
    stores({});
    const topic = ANSWERS.find((e) => e.id === 'there-is-no-other'), made = (key, text) => ({ ...bkm('wtlb:there-is-no-other', 'x', 2), places: [{ key, text, name: 'place 1' }] });
    const b = bookmarks([made('wtlb:there-is-no-other:5:4-21', 'there is no other')]);
    const onOpenTopic = vi.fn();
    render(<AnswersSaved {...nav} entries={ANSWERS} onOpenTopic={onOpenTopic} />);
    const tap = () => fireEvent.click(screen.getByRole('region', { name: 'Bookmarked answers' }).querySelector('.ans-row'));
    tap();
    expect(onOpenTopic).toHaveBeenLastCalledWith('there-is-no-other', 'there is no other', 'Saved answers', null, null, 5, undefined);
    act(() => b.set([made('wtlb:there-is-no-other:5', '')]));   // its words were not kept before 2026-10-13
    tap();
    expect(onOpenTopic).toHaveBeenLastCalledWith('there-is-no-other', topic.paragraphs[5].text, 'Saved answers', null, null, 5, undefined);
    act(() => b.set([made('wtlb:there-is-no-other:9999', 'gone')]));   // the paragraph is no longer there: the topic opens
    tap();
    expect(onOpenTopic).toHaveBeenLastCalledWith('there-is-no-other', null, 'Saved answers');
  });

  it('a bookmark made elsewhere appears at once; nothing saved says both ways to keep one', () => {
    stores({});
    const b = bookmarks([]);
    render(<AnswersSaved {...nav} entries={ANSWERS} onOpenTopic={noop} />);
    expect(screen.getByText('Tap the bookmark at the top of an answer, or press and hold a line and tap a color.')).toBeTruthy();
    act(() => b.set([bkm('wtlb:there-is-no-other', 'x', 5)]));
    expect(screen.getByRole('region', { name: 'Bookmarked answers' })).toBeTruthy();
  });

  it('the landing\'s row counts bookmarked answers too', () => {
    stores({});
    bookmarks([bkm('wtlb:there-is-no-other', 'x', 5)]);
    render(<AnswersHome {...nav} entries={ANSWERS} site={SITE} isRead={() => false} onOpenTopic={noop} onOpenMedia={noop} onOpenSaved={noop} />);
    expect(NB(screen.getByRole('button', { name: /^Saved answers/ }).getAttribute('aria-label'))).toBe('Saved answers, 1 bookmarked answer');
  });
});
