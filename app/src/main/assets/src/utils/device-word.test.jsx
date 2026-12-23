// @ts-nocheck
/* visual2-6: the copy names the device it runs on ("phone" on a phone, "computer" on a PC). */
import { describe, it, expect, afterEach, vi } from 'vitest';
import { render, cleanup } from '@testing-library/react';
import { byHand, deviceWord, deviceCopy, _resetDeviceWord } from './device-word.js';
import { NotOnPhone } from '../ui/components/OfflineAudioControls.jsx';

/** @param {Record<string, boolean>} on @param {number} [short] */
function device(on, short = 412) {
  vi.stubGlobal('matchMedia', (/** @type {string} */ q) => ({ matches: !!on[q], media: q, addEventListener() {}, removeEventListener() {} }));
  vi.stubGlobal('screen', { width: short, height: 900 });
  _resetDeviceWord();
}

afterEach(() => { cleanup(); vi.unstubAllGlobals(); _resetDeviceWord(); });

describe('no line of copy calls every device a phone', () => {
  it('a sentence that says "this phone" or "your phone" goes through deviceCopy', async () => {
    const { readFileSync, readdirSync } = await import('fs');
    const { resolve, dirname } = await import('path');
    const { fileURLToPath } = await import('url');
    const root = resolve(dirname(fileURLToPath(import.meta.url)), '..') + '/';
    const files = ['ui', 'utils', 'hooks'].flatMap((d) => readdirSync(root + d, { recursive: true }).map((f) => d + '/' + String(f).split('\\').join('/')))
      .filter((f) => /\.jsx?$/.test(f) && !/\.test\./.test(f));
    // the Android app's own words (its installer, its microphone setting) and a hint only a phone is shown
    const PHONE_ONLY = /JournalRecordingSheet|ScriptureWebScreen|reading-fonts/;
    // the tour's words go through it where every one of them is drawn
    const DRAWN_THROUGH = /utils\/tour-steps\.js$/;
    expect(readFileSync(root + 'ui/components/TourOverlay.jsx', 'utf8')).toMatch(/const text = deviceCopy\(/);
    const bare = [];
    for (const f of files) {
      if (PHONE_ONLY.test(f) || DRAWN_THROUGH.test(f)) continue;
      const code = readFileSync(root + f, 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
      for (const line of code.split('\n')) {
        const said = line.replace(/(^|\s)\/\/.*$/, '');
        if (/\b(this|your) phone\b/i.test(said) && !/deviceCopy|deviceWord/.test(said)) bare.push(f + ': ' + said.trim().slice(0, 90));
      }
    }
    expect(bare).toEqual([]);
  });
});

/* 2026-12-23: the first tip told a reader with a mouse to press and hold a line, and nothing answered. */
describe('what a hand does', () => {
  it('a finger presses and holds, a mouse drags across', () => {
    const line = () => byHand('Press and hold', 'Drag across') + ' any line';
    device({ '(pointer: coarse)': true });
    expect(line()).toBe('Press and hold any line');
    device({ '(pointer: coarse)': true }, 820);
    expect(line()).toBe('Press and hold any line');
    device({ '(pointer: fine)': true }, 1080);
    expect(line()).toBe('Drag across any line');
  });

  it('no line tells a reader to press and hold without knowing what is in the hand', async () => {
    const { readFileSync, readdirSync } = await import('fs');
    const { resolve, dirname } = await import('path');
    const { fileURLToPath } = await import('url');
    const root = resolve(dirname(fileURLToPath(import.meta.url)), '..') + '/';
    const bare = [];
    for (const f of ['ui', 'utils', 'hooks'].flatMap((d) => readdirSync(root + d, { recursive: true }).map((n) => d + '/' + String(n).split('\\').join('/')))) {
      if (!/\.jsx?$/.test(f) || /\.test\.|InstallCard/.test(f)) continue;   // InstallCard: a phone's own steps
      for (const line of readFileSync(root + f, 'utf8').replace(/\/\*[\s\S]*?\*\//g, '').split('\n')) {
        if (/\bpress and hold\b/i.test(line.replace(/(^|\s)\/\/.*$/, '')) && !line.includes('byHand(')) bare.push(f + ': ' + line.trim().slice(0, 90));
      }
    }
    expect(bare).toEqual([]);
  });
});

describe('deviceWord', () => {
  it('a touch screen with a phone\'s short side is a phone', () => {
    device({ '(pointer: coarse)': true });
    expect(deviceWord()).toBe('phone');
  });
  it('a touch screen past 600 px on its short side is a tablet', () => {
    device({ '(pointer: coarse)': true }, 820);
    expect(deviceWord()).toBe('tablet');
  });
  it('a mouse is a computer', () => {
    device({ '(pointer: fine)': true }, 1080);
    expect(deviceWord()).toBe('computer');
  });
  it('with no way to tell it says phone, the words the app always used', () => {
    vi.stubGlobal('matchMedia', undefined);
    _resetDeviceWord();
    expect(deviceWord()).toBe('phone');
  });
});

describe('deviceCopy', () => {
  it('on a phone the copy is unchanged', () => {
    device({ '(pointer: coarse)': true });
    expect(deviceCopy('Not backed up from this phone yet')).toBe('Not backed up from this phone yet');
  });
  it('on a computer every "phone" names the computer, in the case it was written', () => {
    device({ '(pointer: fine)': true }, 1080);
    expect(deviceCopy('On this phone')).toBe('On this computer');
    expect(deviceCopy('This phone')).toBe('This computer');
    expect(deviceCopy('Adds what this phone’s backup lacks; free space on the phone')).toBe('Adds what this computer’s backup lacks; free space on the computer');
    expect(deviceCopy('ON THIS PHONE')).toBe('ON THIS COMPUTER');
    expect(deviceCopy('two phones')).toBe('two computers');
  });
  it('leaves words that only contain "phone" alone', () => {
    device({ '(pointer: fine)': true }, 1080);
    expect(deviceCopy('headphones and a telephone')).toBe('headphones and a telephone');
  });
});

describe('the screens say it (visual2-6)', () => {
  it('on a computer the offline pill and its line name the computer; on a phone, the phone', () => {
    device({ '(pointer: fine)': true }, 1080);
    const pc = render(<NotOnPhone />);
    expect(pc.container.textContent).toBe('Not on this computerYou’re offline. This isn’t on this computer.');
    pc.unmount();
    device({ '(pointer: coarse)': true });
    const phone = render(<NotOnPhone />);
    expect(phone.container.textContent).toBe('Not on this phoneYou’re offline. This isn’t on this phone.');
  });
});
