// @ts-nocheck -- hand-made voices and stores
/* listen side job, item 1 (Corbin 2026-12-15, "merge listening screens that genuinely need it"): four sheets asked
   "which voice?" with different words, orders and behaviour: Letter voice on the Listen root and in Settings, the
   player's Voice, and Which voice to download in the Downloads chooser and
   a collection's Download sheet ("Benjamin", "With music"). They are one sheet now: the same reader names in the same
   order, the same rows, picked on a tap. Each door keeps its own title, setting and first option. */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import * as ReactDOM from 'react-dom';
import { voiceOptions, AUTOMATIC_VOICE, LETTER_VOICE_NOTE } from './VoicePicker.jsx';
import { VoiceSheet } from './PlayerSheets.jsx';
import { downloadVoiceOptions } from './CollectionDownload.jsx';
import { letterVoiceOptions } from '../screens/AudioLibraryScreen.jsx';
import { setupSettingsGlobals, teardownSettingsGlobals, renderSettings } from '../screens/settings-harness.jsx';

const READERS = ['Read by Benjamin', 'Read by Timothy', 'Text-to-speech', 'Read with music'];
const names = (sheet) => Array.from(sheet.querySelectorAll('[role="radio"]')).map((r) => r.querySelector('.select-sheet-option-label').textContent);
const openSheet = () => document.querySelector('.voice-pick-sheet');

afterEach(() => { cleanup(); });

describe('one voice list', () => {
  it('every reader, by its whole name, in the registry order; a door narrows it without reordering', () => {
    expect(voiceOptions().map((o) => o.label)).toEqual(READERS);
    expect(voiceOptions({ readers: ['T', 'B'] }).map((o) => o.label)).toEqual(['Read by Benjamin', 'Read by Timothy']);
    expect(voiceOptions().find((o) => o.id === 'V').desc).toBe('A computer voice');
    expect(voiceOptions().find((o) => o.id === 'B').desc).toBeUndefined();   // a person's: the name says it
  });

  it('the Letter voice doors lead with Automatic; the download doors with Your Letter voice; the readers are the same rows', () => {
    expect(letterVoiceOptions()[0]).toEqual(AUTOMATIC_VOICE);
    expect(letterVoiceOptions().slice(1)).toEqual(voiceOptions());
    expect(downloadVoiceOptions(null)[0].label).toBe('Your Letter voice');
    expect(downloadVoiceOptions(null).slice(1)).toEqual(voiceOptions());
    expect(downloadVoiceOptions(['T']).slice(1)).toEqual(voiceOptions({ readers: ['T'] }));
  });
});

describe('the player door: Voice', () => {
  globalThis.ReactDOM = ReactDOM;
  const chip = (id, label, active, extra = {}) => ({ id, label, active, select: vi.fn(), swap: vi.fn(() => true), ...extra });

  it('is the one sheet: the registry order whatever order the recording lists, and a tap switches (no Use button)', () => {
    const voices = { kind: 'reader', chips: [chip('V', 'Text-to-speech', false), chip('T', 'Read by Timothy', false), chip('B', 'Read by Benjamin', true)] };
    const onClose = vi.fn();
    render(<VoiceSheet voices={voices} needsConfirm={false} single={false} onClose={onClose} />);
    const sheet = openSheet();
    expect(sheet).toBeTruthy();
    expect(sheet.textContent).toMatch(/Up next uses this voice too/);
    expect(names(sheet)).toEqual(['Read by Benjamin', 'Read by Timothy', 'Text-to-speech']);
    expect(within(sheet).queryByRole('button', { name: /^Use this/ })).toBeNull();
    fireEvent.click(within(sheet).getByRole('radio', { name: /Read by Timothy/ }));
    expect(voices.chips[1].swap).toHaveBeenCalledTimes(1);
    expect(voices.chips[1].select).not.toHaveBeenCalled();   // the rebuild is for a switch that cannot be made in place
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  // r11 (2026-12-25): "Read with music" of The Fatherless Widow ends with its first paragraph.
  it('a reading that is only a part of its letter says so, playing or not', () => {
    const chips = [chip('V', 'Text-to-speech', true), chip('M', 'Read with music', false, { note: 'Part of the letter' })];
    const said = () => Array.from(openSheet().querySelectorAll('[role="radio"]')).map((r) => r.textContent);
    const { rerender } = render(<VoiceSheet voices={{ kind: 'reader', chips }} needsConfirm={false} single={false} onClose={() => {}} />);
    expect(said()).toEqual([expect.stringContaining('Playing now'), expect.stringContaining('Part of the letter')]);
    expect(said()[0]).not.toContain('Part of the letter');
    rerender(<VoiceSheet voices={{ kind: 'reader', chips: [{ ...chips[0], active: false }, { ...chips[1], active: true }] }} needsConfirm={false} single={false} onClose={() => {}} />);
    expect(said()).toEqual([expect.stringContaining('A computer voice'), expect.stringContaining('Playing now · Part of the letter')]);
  });

  it('the voice already playing switches nothing (sweep v003)', () => {
    const voices = { kind: 'reader', chips: [chip('B', 'Read by Benjamin', true), chip('T', 'Read by Timothy', false)] };
    const onClose = vi.fn();
    render(<VoiceSheet voices={voices} needsConfirm={false} single={false} onClose={onClose} />);
    fireEvent.click(within(openSheet()).getByRole('radio', { name: /Read by Benjamin/ }));
    expect(voices.chips[0].select).not.toHaveBeenCalled();
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('a queue the listener made that cannot switch in place asks once, saying why; Cancel goes back to the voices', () => {
    const voices = { kind: 'reader', chips: [chip('B', 'Read by Benjamin', true), chip('T', 'Read by Timothy', false, { swap: vi.fn(() => false) })] };
    const onClose = vi.fn();
    render(<VoiceSheet voices={voices} needsConfirm single={false} onClose={onClose} />);
    fireEvent.click(within(openSheet()).getByRole('radio', { name: /Read by Timothy/ }));
    expect(onClose).not.toHaveBeenCalled();
    const ask = screen.getByRole('dialog');
    expect(ask.textContent).toMatch(/What you moved or took out is lost/);
    fireEvent.click(within(ask).getByRole('button', { name: 'Cancel' }));
    expect(openSheet()).toBeTruthy();
    fireEvent.click(within(openSheet()).getByRole('radio', { name: /Read by Timothy/ }));
    fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Yes, change' }));
    expect(voices.chips[1].select).toHaveBeenCalledTimes(1);
    expect(onClose).toHaveBeenCalledTimes(1);
  });
});

describe('the Settings door: Listening > Letter voice', () => {
  it('opens the one sheet, Automatic first, with the Listen root\'s note', () => {
    setupSettingsGlobals();
    try {
      renderSettings();
      fireEvent.click(screen.getByRole('button', { name: /^Letter voice: / }));
      const sheet = openSheet();
      expect(sheet).toBeTruthy();
      expect(names(sheet)).toEqual(['Automatic', ...READERS]);
      expect(sheet.textContent).toContain(LETTER_VOICE_NOTE);
    } finally { cleanup(); teardownSettingsGlobals(); }
  });
});
