// @ts-nocheck — free-var globals installed on window
/* RED for w-study-view-toggle (Corbin, 2026-09-11, via the Orchestrator: a button whose label is the
   CURRENT mode on a touch screen cannot be read — "PDF" while you are in PDF mode, tapping it takes you
   to Inline; the audit of 17:5x found this the one either-or control in the app that shows one label).

   The pill becomes a three-segment control — PDF | Inline | Off — under the same "Study Notes" caption,
   in the grammar the Scripture Web's "Scripture | My web" pair already uses: every segment is on screen
   in every state, each names a VIEW and never an action, and exactly one is pressed (aria-checked, the
   gold `.active` fill): the one the reader is in. Red today in all three states: shown+PDF renders two
   buttons ("PDF", "Off"), shown+Inline renders ("Inline", "Off"), hidden renders one ("Show"); none
   carries aria-checked. */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, cleanup, act } from '@testing-library/react';
import React from 'react';
import * as ReactDOM from 'react-dom';
import { ModeToggle, StudyNotesMenu, renderCommentaryCite } from './ModeToggle.jsx';
import { pageMenu } from '../../utils/page-menu.js';
import { PageContext } from '../pager/page-context.js';
import { useFocusTrap } from '../../hooks/use-focus-trap.js';

beforeEach(() => { globalThis.ReactDOM = ReactDOM; });
afterEach(cleanup);

/* r-study (W2h): the switch sits under the chapter title, in words: Study notes: In the text | At the end | Off. */
const radios = () => screen.getAllByRole('radio');
const names = () => radios().map((b) => b.textContent.trim());
const chosen = () => radios().filter((b) => b.getAttribute('aria-checked') === 'true').map((b) => b.textContent.trim());
const mount = (mode, showStudy) => {
  const onChange = vi.fn(); const onShowStudyChange = vi.fn();
  render(<ModeToggle mode={mode} onChange={onChange} showStudy={showStudy} onShowStudyChange={onShowStudyChange} />);
  return { onChange, onShowStudyChange };
};
afterEach(cleanup);

describe('the study-notes switch names each view in words and checks the one the reader is in', () => {
  it.each([['pdf', true, 'At the end'], ['inline', true, 'In the text'], ['pdf', false, 'Off']])('%s, shown %s: %s', (mode, shown, want) => {
    mount(mode, shown);
    expect(names()).toEqual(['In the text', 'At the end', 'Off']);
    expect(chosen()).toEqual([want]);
    expect(screen.getByText('Study notes')).toBeTruthy();
  });
  it('a view picked while hidden turns the notes on in that view; Off hides them', () => {
    const h = mount('pdf', false);
    fireEvent.click(screen.getByRole('radio', { name: 'In the text' }));
    expect(h.onShowStudyChange).toHaveBeenCalledWith(true);
    expect(h.onChange).toHaveBeenCalledWith('inline');
    cleanup();
    const v = mount('inline', true);
    fireEvent.click(screen.getByRole('radio', { name: 'Off' }));
    expect(v.onShowStudyChange).toHaveBeenCalledWith(false);
    expect(v.onChange).not.toHaveBeenCalled();
  });
});

describe('renderCommentaryCite still ships from this file', () => {
  it('styles an inline scripture reference and leaves the prose as text', () => {
    const text = 'He is Elijah (Matthew 11:14) who was to come';
    const parts = renderCommentaryCite(text);
    expect(Array.isArray(parts)).toBe(true);
    render(<span>{parts}</span>);
    const ref = document.querySelector('.inline-scrip-ref');
    expect(ref && ref.textContent).toBe('Matthew 11:14');
    expect(document.body.textContent).toBe(text);
    expect(renderCommentaryCite('')).toBe('');
  });
});

/* 12-22: the switch stands under the title, a long way up from verse 40; the ⋯ menu carries the same choice. */
describe('the study notes from the ⋯ menu', () => {
  it('says how the notes are now, and the sheet it opens changes them', () => {
    globalThis.useModalRegistry = () => {}; globalThis.useFocusTrap = useFocusTrap;
    const onChange = vi.fn(); const onShowStudyChange = vi.fn();
    const menu = (mode, showStudy) => <StudyNotesMenu mode={mode} onChange={onChange} showStudy={showStudy} onShowStudyChange={onShowStudyChange} />;
    const r = render(menu('pdf', true));
    expect(pageMenu()).toMatchObject([{ label: 'Study notes', sub: 'At the end' }]);
    r.rerender(menu('pdf', false));
    expect(pageMenu()).toMatchObject([{ label: 'Study notes', sub: 'Off' }]);
    act(() => { pageMenu()[0].onSelect(); });
    fireEvent.click(screen.getByText('In the text'));
    expect(onShowStudyChange).toHaveBeenCalledWith(true);
    expect(onChange).toHaveBeenCalledWith('inline');
    r.unmount();
    expect(pageMenu(), 'gone with the chapter').toBeNull();
  });

  it('is offered once, by the chapter being read, not by the ones beside it on the strip', () => {
    globalThis.useModalRegistry = () => {}; globalThis.useFocusTrap = useFocusTrap;
    const page = (active) => <PageContext.Provider value={{ active }}><StudyNotesMenu mode="pdf" onChange={() => {}} showStudy onShowStudyChange={() => {}} /></PageContext.Provider>;
    render(<>{page(false)}{page(true)}{page(false)}</>);
    expect(pageMenu()).toHaveLength(1);
  });
});

/* reading-flow hunt 2026-11-04: a Matthew note's references were gold (this class is the app's
   tappable reference) and did nothing when tapped. They open the chapter's scripture sheet now, so
   each must be the reference it names: the old greedy tail took the "1" of "1 Corinthians"
   ("Ephesians 1:22, 1" + "Corinthians 12:13") and left ":17" off "Revelation 21:9, 22:17". */
describe('renderCommentaryCite: the references a commentary note names', () => {
  // Matthew 16:18's note, verbatim from matthew.js.
  const NOTE = 'In the Bible, the word "church" refers to The Lord\'s body or body of believers, the Messianic community (Ephesians 1:22, 1 Corinthians 12:13); and also the Bride (John 3:29; Revelation 21:9, 22:17).';

  it('reads each reference whole, and leaves a following book its own number', () => {
    render(<span>{renderCommentaryCite(NOTE)}</span>);
    expect([...document.querySelectorAll('.inline-scrip-ref')].map((e) => e.textContent))
      .toEqual(['Ephesians 1:22', '1 Corinthians 12:13', 'John 3:29', 'Revelation 21:9, 22:17']);
    expect(document.body.textContent).toBe(NOTE);
  });

  it('opens a reference when handed a way to, as every other gold reference does', () => {
    const onRef = vi.fn();
    render(<span>{renderCommentaryCite('First through John the Baptist (Matthew 11:14); then', onRef)}</span>);
    const ref = document.querySelector('.inline-scrip-ref');
    expect(ref.getAttribute('aria-haspopup')).toBe('dialog');
    fireEvent.click(ref);
    expect(onRef).toHaveBeenCalledWith('Matthew 11:14');
  });

  it('opens a study the note names, and says the note word for word', () => {
    // Matthew 5:22, 29, 30, verbatim: it said "See online" of a study the app has, and opened nothing.
    const HELL = 'Regarding Gei-Hinnom ("hellfire, hell") — See online: The False Doctrine of Hell and Eternal Torment Exposed Bible/Letter Study';
    const onStudy = vi.fn();
    render(<span>{renderCommentaryCite(HELL, vi.fn(), onStudy)}</span>);
    expect(document.body.textContent).toBe(HELL);
    fireEvent.click(screen.getByRole('link', { name: 'The False Doctrine of Hell and Eternal Torment Exposed' }));
    expect(onStudy).toHaveBeenCalledWith({ screen: 'bible-study-index', studyId: 'state-of-the-dead' });
  });
});
