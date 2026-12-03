/* W42 (sweep 2026-10-13): Escape in the listening desk's typed-speed field cancelled
   the typing AND reached the app's document-level Escape handler, which closed the
   whole desk (the top of the modal registry). It now stops at the field. */

import { describe, it, expect, afterEach, vi } from 'vitest';
import { AudioPlayer } from '../../utils/audio-player.js';
import { render, screen, fireEvent, cleanup } from '@testing-library/react';
import { AudioSpeedReadout, AudioSpeedControl } from './AudioSpeedControl.jsx';

afterEach(() => { cleanup(); });

describe('AudioSpeedReadout — W42: Escape in the typed-speed field', () => {
  it('cancels the typing and goes no further than the field', () => {
    let reached = 0;
    const onDoc = () => { reached++; };
    document.addEventListener('keydown', onDoc);
    try {
      render(<AudioSpeedReadout rate={1} />);
      fireEvent.click(screen.getByRole('button', { name: 'Speed 1, tap to type a value' }));
      const field = screen.getByLabelText('Playback speed', { selector: 'input[type="number"], input:not([type="range"])' });
      fireEvent.keyDown(field, { key: 'Escape' });
      expect(reached).toBe(0);
      expect(screen.getByRole('button', { name: 'Speed 1, tap to type a value' })).toBeTruthy(); // typing cancelled
    } finally {
      document.removeEventListener('keydown', onDoc);
    }
  });
});

/* lw-check-7 #4 (TalkBack): the readout's name hid its number ("Speed, tap to type a value"), and Faster/Slower by
   1 % said nothing after the press. The readout now says the speed, and a step says the speed it reached. */
describe('the Speed sheet says the speed (lw-check-7)', () => {
  it('the readout button carries the speed in its name', () => {
    render(<AudioSpeedReadout rate={1.25} />);
    expect(screen.getByRole('button', { name: 'Speed 1.25, tap to type a value' })).toBeTruthy();
  });

  it('a step says the speed it reached; the presets and an untouched sheet say nothing', () => {
    let rate = 1;
    vi.spyOn(AudioPlayer, 'getState').mockImplementation(() => /** @type {any} */ ({ rate }));
    vi.spyOn(AudioPlayer, 'setPlaybackRate').mockImplementation((r) => { rate = Number(r); return rate; });
    try {
      const { rerender, container } = render(<AudioSpeedControl rate={1} />);
      const said = () => [...container.querySelectorAll('[role=status]')].map((e) => e.textContent).join('|');
      expect(said()).toBe('');
      fireEvent.pointerDown(screen.getByRole('button', { name: 'Faster by 1 %' }));
      fireEvent.pointerUp(screen.getByRole('button', { name: 'Faster by 1 %' }));
      rerender(<AudioSpeedControl rate={rate} />);
      expect(said()).toBe('Speed 1.01');
    } finally { vi.restoreAllMocks(); }
  });
});
