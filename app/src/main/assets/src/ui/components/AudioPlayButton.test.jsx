// @ts-nocheck -- a fake player: HeroListen only subscribes to it.
/* HeroListen, the Bible screens' ▶ Listen (ra4, Corbin 2026-10-14): "Continue · N min left" when the screen's
   resume question says a Listen tap would pick the chapter up part-way; the tap itself is unchanged. */
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';

const { player, setPlayerState } = vi.hoisted(() => {
  let playerState;
  const player = { subscribe: () => () => {}, getVersion: () => 0, getState: () => playerState, toggle: vi.fn() };
  return { player, setPlayerState: (next) => { playerState = next; } };
});
vi.mock('../../utils/audio-player.js', () => ({ AudioPlayer: player }));

import { HeroListen, STILL_LOADING_MS, listenFace, resumePillText } from './AudioPlayButton.jsx';

const JONAH_2 = { key: 'bible-brm-kjv:jonah', partLabel: 'Chapter 2', url: 'https://example.test/brm1_jonah_002.mp3' };

beforeEach(() => {
  setPlayerState({ queue: [], qi: 0, status: 'idle', time: 0, duration: 0 });
  player.toggle.mockClear();
});
afterEach(() => { cleanup(); vi.useRealTimers(); });

describe('HeroListen: RESUME · N MIN LEFT (ra4)', () => {
  it('a chapter with a saved place says how long is left, and the tap is the same Listen', () => {
    const onClick = vi.fn();
    render(<HeroListen onClick={onClick} canPlay={() => true} resume={() => ({ at: 85, left: 155 })} />);
    const pill = screen.getByRole('button', { name: 'Continue · 3 min left' });
    expect(pill.textContent).toBe('Continue · 3 min left');
    fireEvent.click(pill);
    expect(onClick).toHaveBeenCalledTimes(1);
  });

  it('no saved place, or no question asked, is the plain Listen', () => {
    render(<HeroListen onClick={() => {}} canPlay={() => true} resume={() => null} />);
    expect(screen.getByRole('button', { name: 'Listen' })).toBeTruthy();
    cleanup();
    render(<HeroListen onClick={() => {}} canPlay={() => true} />);
    expect(screen.getByRole('button', { name: 'Listen' })).toBeTruthy();
  });

  // lw-check-a11y: a book's plain Listen pill sat beside the tab bar's Listen tab: two "Listen" buttons, two effects.
  it('a named plain Listen is heard as Listen to <name>; Resume keeps its own words', () => {
    render(<HeroListen onClick={() => {}} canPlay={() => true} resume={() => null} name="John" />);
    const pill = screen.getByRole('button', { name: 'Listen to John' });
    expect(pill.textContent).toContain('Listen');
    cleanup();
    render(<HeroListen onClick={() => {}} canPlay={() => true} resume={() => ({ at: 85, left: 155 })} name="John" />);
    expect(screen.queryByRole('button', { name: 'Listen to John' })).toBeNull();
  });

  // 2026-12-27: on a tablet and a computer the pill stood at the left edge of the page and the line far to its right.
  it('a chapter\'s row holds the pill and its line one under the other, at any width', () => {
    const css = readFileSync(resolve(import.meta.dirname, '../../../app.css'), 'utf8');
    expect(css.slice(css.indexOf('    .rd-hero-row {')).split('}')[0]).toContain('flex-direction: column');
  });

  // D4b (pictures 15, 21): the pill itself says Not on this phone, never a resume it cannot make.
  it('offline and not on the phone: a disabled Not on this phone pill and the line why', () => {
    render(<HeroListen onClick={() => {}} canPlay={() => false} resume={() => ({ at: 85, left: 155 })} />);
    const pill = screen.getByRole('button', { name: 'Not on this phone' });
    expect(pill.disabled).toBe(true);
    expect(screen.queryByRole('button', { name: /Resume/ })).toBeNull();
    expect(screen.getByRole('status').textContent).toBe('You’re offline. This isn’t on this phone.');
  });

  it('offline, another edition’s copy on the phone plays instead, and says so', () => {
    const play = vi.fn();
    render(<HeroListen onClick={() => {}} canPlay={() => false} alt={() => ({ short: 'KJV · BRM', onClick: play })} />);
    fireEvent.click(screen.getByRole('button', { name: 'Listen' }));
    expect(play).toHaveBeenCalledTimes(1);
    expect(document.querySelector('.hero-alt-line').textContent).toBe('Playing KJV · BRM, the copy on this phone');
  });

  it('listenFace: Listen · 12 min once the length is known, Resume outranks it', () => {
    expect(listenFace({ playing: false, loading: false, late: false, resume: null, minutes: 12 }).text).toBe('Listen · 12 min');
    expect(listenFace({ playing: false, loading: false, late: false, resume: { at: 60, left: 600 }, minutes: 12 }).text).toBe('Continue · 10 min left');
    expect(listenFace({ playing: false, loading: false, late: false, resume: null }).text).toBe('Listen');
    expect(listenFace({ playing: false, loading: true, late: true, waiting: true, resume: null })).toMatchObject({ text: 'Waiting for a connection', pause: true });
  });

  it('resumePillText: the nearest whole minute (3:11 left is 3, as the approved mock shows), never 0; no length is Resume alone', () => {
    expect(resumePillText({ at: 184, left: 191 })).toBe('Continue · 3 min left');
    expect(resumePillText({ at: 10, left: 150 })).toBe('Continue · 3 min left');
    expect(resumePillText({ at: 10, left: 89 })).toBe('Continue · 1 min left');
    expect(resumePillText({ at: 10, left: 5 })).toBe('Continue · 1 min left');
    expect(resumePillText({ at: 10, left: 0 })).toBe('Continue');
  });
});

/* U04.5 + U10.2 (UX sweep 2026-10-22): the hero said Listen while its own chapter played, and on a slow network a
   Listen pill said PAUSE at 0:00 for 20 to 30 s. It now says what the audio is doing. */
describe('HeroListen: says what the audio is doing (U04.5, U10.2)', () => {
  it('its chapter playing: Pause, and the tap pauses it instead of starting the chapter again', () => {
    setPlayerState({ queue: [JONAH_2], qi: 0, status: 'playing', time: 40, duration: 240 });
    const onClick = vi.fn();
    render(<HeroListen onClick={onClick} canPlay={() => true} resume={() => ({ at: 85, left: 155 })} here={() => true} />);
    const pill = screen.getByRole('button', { name: 'Pause the reading' });
    expect(pill.textContent).toBe('Pause');
    // lw-check-7: its words already say what it does; aria-pressed on top made TalkBack say "Pause, Switch"
    expect(pill.hasAttribute('aria-pressed')).toBe(false);
    fireEvent.click(pill);
    expect(player.toggle).toHaveBeenCalledTimes(1);
    expect(onClick).not.toHaveBeenCalled();
  });

  it('another chapter playing: this one’s Listen (or Resume), and the tap starts this chapter', () => {
    setPlayerState({ queue: [JONAH_2], qi: 0, status: 'playing', time: 40, duration: 240 });
    const onClick = vi.fn();
    render(<HeroListen onClick={onClick} canPlay={() => true} resume={() => null} here={() => false} />);
    fireEvent.click(screen.getByRole('button', { name: 'Listen' }));
    expect(onClick).toHaveBeenCalledTimes(1);
    expect(player.toggle).not.toHaveBeenCalled();
  });

  it('its chapter loaded and paused part-way: Resume from the bar’s own clock, and the tap un-pauses it', () => {
    setPlayerState({ queue: [JONAH_2], qi: 0, status: 'paused', time: 60, duration: 240 });
    const onClick = vi.fn();
    render(<HeroListen onClick={onClick} canPlay={() => true} resume={() => null} here={() => true} />);
    fireEvent.click(screen.getByRole('button', { name: 'Continue · 3 min left' }));
    expect(player.toggle).toHaveBeenCalledTimes(1);
    expect(onClick).not.toHaveBeenCalled();
  });

  it('the minutes left are those it takes at the speed it plays', () => {
    setPlayerState({ queue: [JONAH_2], qi: 0, status: 'paused', time: 60, duration: 240, rate: 1.5 });
    render(<HeroListen onClick={vi.fn()} canPlay={() => true} resume={() => null} here={() => true} />);
    expect(screen.getByRole('button', { name: 'Continue · 2 min left' })).toBeTruthy();
  });

  it('the minutes ride their own span, so large text can drop them and keep Resume whole (RC.8)', () => {
    setPlayerState({ queue: [JONAH_2], qi: 0, status: 'paused', time: 60, duration: 240 });
    render(<HeroListen onClick={vi.fn()} canPlay={() => true} resume={() => null} here={() => true} />);
    const pill = screen.getByRole('button', { name: 'Continue · 3 min left' });
    expect(pill.querySelector('.pill-left').textContent).toBe(' · 3 min left');
    expect(pill.textContent).toBe('Continue · 3 min left');
  });

  it('offline, its chapter playing can still be paused', () => {
    setPlayerState({ queue: [JONAH_2], qi: 0, status: 'playing', time: 40, duration: 240 });
    render(<HeroListen onClick={() => {}} canPlay={() => false} here={() => true} />);
    expect(screen.getByRole('button', { name: 'Pause the reading' }).disabled).toBe(false);
    expect(screen.queryByRole('status')).toBeNull();
  });

  it('loading: Loading…, never Pause; after about 8 s, Still loading · Cancel; the tap takes the start back', () => {
    vi.useFakeTimers();
    setPlayerState({ queue: [JONAH_2], qi: 0, status: 'loading', time: 0, duration: 0 });
    const onClick = vi.fn();
    render(<HeroListen onClick={onClick} canPlay={() => true} here={() => true} />);
    const pill = screen.getByRole('button', { name: 'Loading the recording' });
    expect(pill.textContent).toBe('Loading…');
    expect(pill.getAttribute('aria-busy')).toBe('true');
    act(() => { vi.advanceTimersByTime(STILL_LOADING_MS - 100); });
    expect(pill.textContent).toBe('Loading…');
    act(() => { vi.advanceTimersByTime(200); });
    expect(STILL_LOADING_MS).toBe(8000);
    const late = screen.getByRole('button', { name: 'Still loading. Cancel' });
    expect(late.textContent).toBe('Still loading · Cancel');
    fireEvent.click(late);
    expect(player.toggle).toHaveBeenCalledTimes(1);
    expect(onClick).not.toHaveBeenCalled();
  });
});
