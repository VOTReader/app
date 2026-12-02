/* visual2-6: the copy names the device it runs on ("phone" on a phone, "computer" on a PC). */
import { describe, it, expect, afterEach, vi } from 'vitest';
import { render, cleanup } from '@testing-library/react';
import { deviceWord, deviceCopy, _resetDeviceWord } from './device-word.js';
import { NotOnPhone } from '../ui/components/OfflineAudioControls.jsx';

/** @param {Record<string, boolean>} on @param {number} [short] */
function device(on, short = 412) {
  vi.stubGlobal('matchMedia', (/** @type {string} */ q) => ({ matches: !!on[q], media: q, addEventListener() {}, removeEventListener() {} }));
  vi.stubGlobal('screen', { width: short, height: 900 });
  _resetDeviceWord();
}

afterEach(() => { cleanup(); vi.unstubAllGlobals(); _resetDeviceWord(); });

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
