// @ts-nocheck - HOLY_DAYS_META is a corpus global
import { describe, it, expect, afterEach } from 'vitest';
import { render, cleanup } from '@testing-library/react';
import { HolyDaysWebLinks } from './HolyDaysWebLinks.jsx';
import { VolumeLetterIndex } from './VolumeLetterIndex.jsx';

afterEach(() => { cleanup(); delete globalThis.HOLY_DAYS_META; });

describe('the Holy Days contents page', () => {
  it('its two playlists stand under the contents, as cards that open the website', () => {
    globalThis.HOLY_DAYS_META = { audioPlaylist: 'https://example.test/audio', videoPlaylist: 'https://example.test/video' };
    const { container } = render(<VolumeLetterIndex volumeTitle="Regarding The Holy Days" letters={[{ id: 'a', num: 1, title: 'Passover' }]} onSelect={() => {}} after={<HolyDaysWebLinks />} />);
    expect([...container.querySelectorAll('h2')].map((h) => h.textContent)).toEqual(['Contents', 'On the website']);
    expect([...container.querySelectorAll('.rd-web > a[target="_blank"]')].map((a) => [a.textContent, a.getAttribute('href')]))
      .toEqual([['Audio on Bandcamp', 'https://example.test/audio'], ['Videos on YouTube', 'https://example.test/video']]);
  });
  it('nothing without their addresses', () => {
    expect(render(<HolyDaysWebLinks />).container.innerHTML).toBe('');
    globalThis.HOLY_DAYS_META = { audioPlaylist: '', videoPlaylist: '' };
    expect(render(<HolyDaysWebLinks />).container.innerHTML).toBe('');
  });
});
