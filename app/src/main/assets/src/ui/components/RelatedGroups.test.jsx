// @ts-nocheck - CONTENTS_LINKS is a corpus global
/* What the website has under a text or a collection's contents, in the app: its topics and studies open here, its recordings
   and films on the website (words-10 = letters-4-13). */
import { describe, it, expect, afterEach, vi } from 'vitest';
import { render, cleanup, fireEvent } from '@testing-library/react';
import { readFileSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';
import { ContentsLinks, RelatedGroups } from './RelatedGroups.jsx';
import { LetterWebLinks } from './LetterSongs.jsx';
import { VolumeLetterIndex } from './VolumeLetterIndex.jsx';
import { GARDEN_LINKS } from '../../utils/garden.js';
import { READING_CHAIN, COL_BY_KEY } from '../../data/scripture-resolution.js';
import { answersEndpointForUrl } from '../../utils/answers-links.js';

const box = vm.createContext({});
vm.runInContext(readFileSync(resolve(dirname(fileURLToPath(import.meta.url)), '../../data/contents-links.js'), 'utf8'), box);
const LINKS = JSON.parse(JSON.stringify(box.CONTENTS_LINKS));

afterEach(() => { cleanup(); delete globalThis.CONTENTS_LINKS; });
const heads = (c) => [...c.querySelectorAll('h2')].map((h) => h.textContent);
const out = (c) => [...c.querySelectorAll('.rd-web > a[target="_blank"]')].map((a) => [a.textContent, a.getAttribute('href')]);
const page = (volKey, go = {}) => render(<VolumeLetterIndex volumeTitle={COL_BY_KEY.get(volKey).label} letters={[{ id: 'a', num: 1, title: 'The First' }]} onSelect={() => {}}
  after={<ContentsLinks volKey={volKey} label={COL_BY_KEY.get(volKey).label} onInAppLink={() => {}} onNavigateToLink={() => {}} {...go} />} />);

describe('the foot of a contents page', () => {
  it('every collection has its recordings and films there, each once, and no row for the channel', () => {
    globalThis.CONTENTS_LINKS = LINKS;
    for (const volKey of READING_CHAIN) {
      const { container, unmount } = page(volKey), rows = out(container);
      expect(heads(container).slice(-1), volKey).toEqual(['On the website']);
      expect(rows.length, volKey).toBeGreaterThanOrEqual(2);
      expect(new Set(rows.map((r) => r[1])).size, volKey).toBe(rows.length);
      for (const [name, url] of rows) expect(url, volKey + ' ' + name).toMatch({ 'Audio on SoundCloud': /^https:\/\/soundcloud\.com\//, 'Audio on Bandcamp': /^https:\/\/thevolumesoftruth\.bandcamp\.com\/album\//, 'Videos on YouTube': /^https:\/\/www\.youtube\.com\/playlist\?list=/ }[name]);
      unmount();
    }
  });
  it('Volume Four says what its recordings are: its page calls both Volume Three\'s', () => {
    globalThis.CONTENTS_LINKS = LINKS;
    const { container } = page('four');
    expect(out(container).slice(0, 2)).toEqual([['Audio on SoundCloud', 'https://soundcloud.com/the-volumes-of-truth/sets/volume-four'], ['Audio on Bandcamp', 'https://thevolumesoftruth.bandcamp.com/album/volume-4']]);
    expect(container.textContent).not.toMatch(/Volume Three/);
  });
  it('The Holy Days\' has its study and its topics too; both open in the app, and the way back names the page', () => {
    globalThis.CONTENTS_LINKS = LINKS;
    const onInAppLink = vi.fn(), onNavigateToLink = vi.fn(), from = { sourceLetterTitle: 'Regarding The Holy Days', sourceVolumeLabel: null };
    const { container } = page('holydays', { onInAppLink, onNavigateToLink });
    expect(heads(container)).toEqual(['Contents', 'Related Topics', 'Bible Study', 'On the website']);
    const rows = [...container.querySelectorAll('.related-link')];
    expect([rows.length, rows.every((r) => r.tagName === 'BUTTON')]).toEqual([8, true]);
    fireEvent.click(rows[1]);
    expect(onNavigateToLink.mock.calls).toEqual([[answersEndpointForUrl('https://answersonlygodcangive.com/The_Messiah'), from]]);
    fireEvent.click(rows[7]);
    expect(onInAppLink.mock.calls[0]).toEqual([expect.objectContaining({ collection: 'YahuShua The Messiah, The Lamb of God' }), from]);
  });
  it('the Garden\'s films stand the same way, on its page and under its list of pages', () => {
    const { container } = render(<LetterWebLinks letter={GARDEN_LINKS} />);
    expect([heads(container), out(container)]).toEqual([['On the website'], [['Videos on YouTube', 'https://www.youtube.com/playlist?list=PLSVchFJ22QYLFnEgsgioj_Lej_q1CzyfH']]]);
  });
  it('nothing while the letters have not landed, and nothing for a collection the file does not name', () => {
    expect(render(<ContentsLinks volKey="one" />).container.innerHTML).toBe('');
    globalThis.CONTENTS_LINKS = {};
    expect(render(<ContentsLinks volKey="one" />).container.innerHTML).toBe('');
  });
});

describe('RelatedGroups', () => {
  it('a row goes where it says: a topic, a letter, a study in the app; what the app does not have, to the website', () => {
    const onInAppLink = vi.fn(), onNavigateToLink = vi.fn(), link = { collection: 'Volume Two', letterTitle: 'Beware' };
    const { container } = render(<RelatedGroups id="p" from="F" onInAppLink={onInAppLink} onNavigateToLink={onNavigateToLink} of={{
      relatedTopics: [{ label: 'Regarding Pride', url: 'https://answersonlygodcangive.com/Regarding_Pride' }, { label: 'Beware', url: 'https://www.thevolumesoftruth.com/Beware', link }, { label: 'Elsewhere', url: 'https://example.test/x' }],
    }} />);
    const [topic, letter, web] = container.querySelectorAll('.related-link');
    fireEvent.click(topic); fireEvent.click(letter);
    expect(onNavigateToLink.mock.calls[0][0].letterId).toBe('regarding-pride');
    expect(onInAppLink.mock.calls).toEqual([[link, 'F']]);
    expect([web.tagName, web.getAttribute('href')]).toEqual(['A', 'https://example.test/x']);
  });
  it('no fields, no groups', () => {
    expect(render(<RelatedGroups id="p" from="F" of={{}} />).container.innerHTML).toBe('');
    expect(render(<RelatedGroups id="p" from="F" of={{ relatedTopics: [], bibleStudies: [] }} />).container.innerHTML).toBe('');
  });
});
