// @ts-nocheck — free-var globals stubbed per test (bundle-d screen contract)
/* AboutScreen tests: the first run's one-page welcome, and About's own pages. */

import { describe, it, expect, afterEach, vi } from 'vitest';
import { render, cleanup, fireEvent, screen, act } from '@testing-library/react';
import { AboutScreen } from './AboutScreen.jsx';
import { TOUR_TASKS } from '../../utils/tour-steps.js';
import { LibraryNav } from '../components/LibraryNav.jsx';
import { NavButtons } from '../components/NavButtons.jsx';
import { inTheApp, translationLines } from '../../../../../../../tools/translation-lines.js';

const GLOBALS = ['ScreenLayout', 'HomeBtn', 'ThemeBtn', 'LibraryNav', 'NavButtons'];

function setupGlobals() {
  globalThis.ScreenLayout = ({ children, navChildren }) => (
    <div data-testid="screen-layout">{navChildren}{children}</div>
  );
  globalThis.HomeBtn = () => null;
  globalThis.ThemeBtn = () => null;
  globalThis.LibraryNav = LibraryNav;
  globalThis.NavButtons = NavButtons;
}

afterEach(() => {
  cleanup();
  GLOBALS.forEach((k) => { delete globalThis[k]; });
});

const renderAbout = (props = {}) => render(
  <AboutScreen
    onContinue={() => {}}
    onBack={() => {}}
    onSearch={() => {}}
    onHistory={() => {}}
    theme="dark"
    onThemeChange={() => {}}
    {...props}
  />
);

/* newcomer (Corbin 2026-11-27: "Make sure new users aren't bombarded with info, only what is essential to use the
   app"; mock 3-first-run-B, cleared by the hub): the welcome is one page. What the app is, what it holds, the two
   points that keep it from passing for the official source (word for word), Begin reading, the tour as a quiet link,
   Credits and privacy. The "What you can do" lines live in About. */
describe('AboutScreen — the one-page welcome', () => {
  it('is one page: Begin Reading fires onContinue; there is no Continue and no second page', () => {
    setupGlobals();
    const onContinue = vi.fn();
    const { container } = renderAbout({ onContinue });
    expect(screen.queryByRole('button', { name: 'Continue' })).toBeNull();
    expect(container.querySelector('.ws4-fr-dots')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Begin Reading' }));
    expect(onContinue).toHaveBeenCalledTimes(1);
  });

  it('About leads to the source, then to the pictures and films Timothy approved for sharing', () => {
    setupGlobals();
    const { container } = render(<AboutScreen onContinue={() => {}} onBack={() => {}} firstRun={false} />);
    expect([...container.querySelectorAll('.ws3-link-row a')].slice(0, 2).map((a) => a.getAttribute('href'))).toEqual([
      'https://www.thevolumesoftruth.com', 'https://drive.google.com/drive/folders/1AHCUx6sl5yPGGXHFE0k73JRCk7Ph3D9s',
    ]);
  });

  it('says what the app is and what it holds, in a line each', () => {
    setupGlobals();
    const { container } = renderAbout();
    expect(container.querySelector('.ws4-fr-lead').textContent).toBe('The Volumes of Truth are the Word of The\u00a0Lord, which HE has spoken for/to us since 2004—“One on-going testament to God’s glory.”');
    expect(container.querySelector('.ws4-fr-holds').textContent).toBe('Includes: The Volumes of Truth and the Bible in their entirety, Bible/Letter Studies, and audio for every Letter of The Volumes and every chapter of the Bible.');
  });

  it('keeps the two points that say whose it is and where the source is, and nothing else', () => {
    setupGlobals();
    const { container } = renderAbout();
    expect([...container.querySelectorAll('.ws4-fr-point p')].map((p) => p.textContent)).toEqual([
      'Made for personal study by a believer',
      'Source: TheVolumesofTruth.com',
    ]);
    expect(container.textContent).not.toMatch(/What you can do|Highlights, underlines|Search in every word/);
  });

  it('the address takes a second line between its words only, on the welcome and on About', () => {
    setupGlobals();
    for (const firstRun of [true, false]) {
      const { container } = renderAbout({ firstRun });
      const breaks = [...container.querySelectorAll('wbr')].map((w) => w.previousSibling.textContent + '|' + w.nextSibling.textContent);
      expect(breaks, String(firstRun)).toEqual(['TheVolumesof|Truth.com']);
      cleanup();
    }
  });

  it('the welcome, About and Credits carry the Volumes\' copyright, and it goes on with the year', () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    try {
      for (const [now, line] of [['2026-12-31', '2004-2026'], ['2031-06-01', '2004-2031'], ['2019-01-02', '2004-2026']]) {
        vi.setSystemTime(new Date(now + 'T12:00:00'));
        for (const [firstRun, press] of [[true, null], [false, null], [true, 'Credits and privacy']]) {
          setupGlobals();
          const { container } = renderAbout({ firstRun });
          if (press) fireEvent.click(screen.getByRole('button', { name: press }));
          expect(container.textContent, now + ' ' + (press || firstRun)).toContain('Copyright © ' + line + ' ~ All Rights Reserved.');
          cleanup();
        }
      }
    } finally { vi.useRealTimers(); }
  });

  /* Corbin 11-18 02:09 (DECISIONS): the app calls nothing official, so not itself by a slip either, nor what it is not. */
  it.each([['the welcome', true, null], ['About', false, null], ['What you can do', false, 'What you can do'], ['Credits and privacy', false, 'Credits and privacy']])(
    '%s neither draws nor says the word "official"', (_page, firstRun, press) => {
      setupGlobals();
      const { container } = renderAbout({ firstRun, onYourData: () => {}, onTour: () => {}, onMove: () => {} });
      if (press) fireEvent.click(screen.getByRole('button', { name: press }));
      expect(container.textContent.length).toBeGreaterThan(80);
      expect(container.textContent).not.toMatch(/official/i);
      for (const el of container.querySelectorAll('*')) for (const at of ['aria-label', 'title', 'alt']) expect(el.getAttribute(at) || '').not.toMatch(/official/i);
    });

  /* 2026-12-22: a reader's new phone opens on this page too, and nothing on it said how his notes come over. */
  it('a reader who has used it before has a door: the steps of moving his things here', () => {
    setupGlobals();
    const onMove = vi.fn();
    renderAbout({ onMove });
    fireEvent.click(screen.getByRole('button', { name: 'I have used VOTReader before' }));
    expect(onMove).toHaveBeenCalledTimes(1);
    cleanup();
    renderAbout({ firstRun: false, onMove });
    expect(screen.queryByRole('button', { name: 'I have used VOTReader before' })).toBeNull();
  });

  it('offers the tour once, as a quiet link under Begin reading', () => {
    setupGlobals();
    const onTour = vi.fn();
    const { container } = renderAbout({ onTour });
    const foot = [...container.querySelectorAll('.ws4-fr-foot button')].map((b) => b.textContent);
    expect(foot[0]).toBe('Begin reading');
    expect(foot[1]).toMatch(/^Show me around first/);
    fireEvent.click(screen.getByRole('button', { name: /^Show me around first/ }));
    expect(onTour).toHaveBeenCalledTimes(1);
  });

  // WS4 (fr-1): Credits and privacy is a text button that opens its own page, privacy first.
  it('opens Credits and privacy as its own page, and Back returns to the welcome', () => {
    setupGlobals();
    const { container } = renderAbout();
    expect(container.querySelector('.about-credit')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Credits and privacy' }));
    expect(container.querySelector('.about-credit').textContent).toMatch(/CC-BY/);
    expect(container.querySelector('.about-songs-credit')).toBeTruthy();
    expect(container.querySelector('a[href$="privacy.html"]')).toBeTruthy();
    act(() => { window.__screenBack(); });
    expect(screen.getByRole('button', { name: 'Begin Reading' })).toBeTruthy();
  });
});

/* Corbin 12-25: "concise but informative and optional … non techy people to know how to use it too". The list of what the
   app holds became a list of what a reader may want to do; a tap shows where (utils/tour-steps.js). */
describe('About — What you can do', () => {
  /** @param {any} [able] */
  const tasks = (able) => {
    setupGlobals();
    globalThis.TourController = { start: vi.fn(), show: vi.fn() };
    renderAbout({ firstRun: false, able });
    fireEvent.click(screen.getByRole('button', { name: 'What you can do' }));
    return [...document.querySelectorAll('.ws3-about .ui-row-title')].map((t) => t.textContent);
  };
  afterEach(() => { delete globalThis.TourController; });

  it('the tour first, then each thing to do by its name', () => {
    const titles = tasks();
    expect(titles[0]).toBe('Show me around');
    expect(titles.slice(-13)).toEqual(TOUR_TASKS.map((t) => t.title));
  });

  it('a tap on one shows where it is done', () => {
    tasks();
    fireEvent.click(screen.getByRole('button', { name: /^Hear the songs/ }));
    expect(globalThis.TourController.show).toHaveBeenCalledWith('songs');
    fireEvent.click(screen.getByRole('button', { name: /^Show me around/ }));
    expect(globalThis.TourController.start).toHaveBeenCalledTimes(1);
  });

  it('leaves out what is not there: Search or the ribbon switched off, no page to go back to', () => {
    const titles = tasks({ search: false, continue: false, bookmark: false });
    expect(titles).not.toContain('Bookmark a page');
    expect(titles).not.toContain('Find a word or a verse');
    expect(titles).not.toContain('Go back to where you were');
    expect(titles).toContain('Make a backup');
  });

  // A08.6 / s40.1, B1, U02.3: short, plain, and still true of where what he writes is kept.
  it('speaks plainly, and says where what he writes is kept', () => {
    tasks();
    const text = document.querySelector('.ws3-about').textContent;
    expect(text).not.toMatch(/corpus|release files|feature suite|nothing is downloaded/i);
    expect(text).toMatch(/What you write is only on this (phone|computer|tablet)/);
  });
});

describe('AboutScreen — the Songs of the Letters credit (L8)', () => {
  it('credits the songs and names the consented makers the catalog publishes, most songs first', async () => {
    const Songs = await import('../../utils/song-catalog.js');
    const { songMakers } = await import('./AboutScreen.jsx');
    Songs._resetSongCatalogForTests();
    /** @type {any} */ (globalThis).SongCatalog = Songs.SongCatalog;
    expect(songMakers()).toEqual([]);                      // before the catalog: no names, never a guess
    const song = (id, cr, hid = false) => ({ id, t: 'S', f: 'f' + id, v: '', st: [], dl: 'sung', lang: 'en', src: { k: 'none' }, d: 1, b: 1, sh: 1, cr, lyr: 0, rd: null, fs: '', hid, dup: null });
    Songs.adoptSongCatalog({ schema: 1, songs: [song('aaaaaaaaaaa1', 'Sky of Sapphire'), song('aaaaaaaaaaa2', 'hmarie777'), song('aaaaaaaaaaa3', 'hmarie777'), song('aaaaaaaaaaa4', 'Hidden One', true), song('aaaaaaaaaaa5', null)], families: [] });
    expect(songMakers()).toEqual(['hmarie777', 'Sky of Sapphire']);
    Songs._resetSongCatalogForTests();
    delete /** @type {any} */ (globalThis).SongCatalog;
  });

  it('asks for the catalog and names the makers when it lands while About is open (s18.4)', async () => {
    vi.useFakeTimers();
    const Songs = await import('../../utils/song-catalog.js');
    Songs._resetSongCatalogForTests();
    const load = vi.spyOn(Songs.SongCatalog, 'load').mockImplementation(() => Promise.resolve(true));
    try {
      setupGlobals();
      /** @type {any} */ (globalThis).SongCatalog = Songs.SongCatalog;
      renderAbout();                                      // a fresh install opens here, before Home asks for songs
      fireEvent.click(screen.getByRole('button', { name: 'Credits and privacy' }));
      const credit = () => document.querySelector('.about-songs-credit').textContent;
      expect(credit()).not.toMatch(/With songs by:/);
      act(() => { vi.advanceTimersByTime(2000); });
      expect(load).toHaveBeenCalled();
      const song = (id, cr) => ({ id, t: 'S', f: 'f' + id, v: '', st: [], dl: 'sung', lang: 'en', src: { k: 'none' }, d: 1, b: 1, sh: 1, cr, lyr: 0, rd: null, fs: '', hid: false, dup: null });
      act(() => { Songs.adoptSongCatalog({ schema: 1, songs: [song('aaaaaaaaaaa1', 'hmarie777')], families: [] }); });
      expect(credit()).toMatch(/Made by believers.*With songs by: hmarie777, and others of the flock\./);
    } finally {
      load.mockRestore();
      vi.useRealTimers();
      Songs._resetSongCatalogForTests();
      delete /** @type {any} */ (globalThis).SongCatalog;
    }
  });
});

describe('AboutScreen — what the translations owe their makers', () => {
  const cards = (lines) => {
    setupGlobals();
    vi.stubGlobal('TRANSLATION_OPTIONS', lines);
    renderAbout();
    fireEvent.click(screen.getByRole('button', { name: 'Credits and privacy' }));
    const out = [];
    for (let el = screen.getByText('Bible translations').nextElementSibling; el; el = el.nextElementSibling) out.push(el);
    return out;
  };
  const said = (el) => [...el.querySelectorAll('p')].map((p) => p.textContent);
  afterEach(() => { vi.unstubAllGlobals(); });

  it.skipIf(!inTheApp('net', 'rnkjv', 'rkjv'))('the NET Bible has the line and the links it asks of an app that shows it, the restored-name ones how they were made', () => {
    const made = translationLines(), all = cards(made);
    const net = all.find((el) => /Quotations designated/.test(el.textContent));
    expect(said(net)[0]).toBe('NET');
    expect(said(net)[1]).toMatch(/Quotations designated \(NET\) are from the NET Bible® copyright ©1996, 2019 by Biblical Studies Press, L\.L\.C\. netbible\.com All rights reserved\.$/);
    expect([...net.querySelectorAll('a')].map((a) => [a.textContent, a.getAttribute('href')])).toEqual([['NET Bible®', 'https://netbible.org'], ['netbible.com', 'https://netbible.com']]);
    expect(said(all.find((el) => said(el)[0] === 'NKJV-R and KJV-R'))[1]).toBe('Prepared with AI assistance and machine-checked against the Greek.');
  });

  it.skipIf(!inTheApp('nkjv', 'lsv', 'rvr'))('the NKJV, the Literal Standard and the Reina-Valera have their publishers\' own lines', () => {
    const all = cards(translationLines()).map(said), of = (name) => all.filter(([title]) => title === name).map(([, ...text]) => text);
    expect(of('NKJV')).toEqual([['The Holy Bible, New King James Version, Copyright © 1982 Thomas Nelson. All rights reserved.']]);
    expect(of('LSV')).toEqual([['The Literal Standard Version (LSV) of The Holy Bible is a registered copyright of Covenant Press and the Covenant Christian Coalition (© 2020), but has been subsequently released under the Creative Commons Attribution-ShareAlike license (CC BY-SA). lsvbible.com']]);
    expect(of('RVR1960')).toEqual([['Texto bíblico Reina-Valera 1960® © Sociedades Bíblicas en América Latina, 1960. Derechos renovados 1988, Sociedades Bíblicas Unidas.']]);
    expect([...screen.getByText('LSV').closest('.ws3-credit').querySelectorAll('a')].map((l) => l.getAttribute('href'))).toEqual(['https://creativecommons.org/licenses/by-sa/4.0/', 'https://www.lsvbible.com']);
  });

  it('a credit comes and goes with its translation', () => {
    const lines = [{ id: 'nkjv', label: 'NKJV' }, { id: 'xyz', label: 'XYZ', credit: 'By [its makers](https://example.org).' }];
    expect(cards(lines).map((el) => said(el))[1]).toEqual(['XYZ', 'By its makers.']);
    cleanup();
    expect(cards(lines.slice(0, 1)).map((el) => said(el)[0])).toEqual(['TSOT', 'Hebrew and Greek']);
  });

  it('TSOT stands first, in Timothy\'s words, with the PDF it is from', () => {
    const [tsot] = cards([]);
    expect(said(tsot)).toEqual(['TSOT', expect.stringMatching(/^The Volumes of Truth New Testament Study Bible \(Matthew\) is a revised version of the Book of Matthew \(NKJV\), corrected for .* understanding to the Book of Matthew\.$/),
      'trumpetcallofgod.com/pdfs/New_Testament_Study_Bible-Matthew.pdf', 'Copyright © 2025. All Rights Reserved.']);
    expect(tsot.querySelector('a').getAttribute('href')).toBe('https://trumpetcallofgod.com/pdfs/New_Testament_Study_Bible-Matthew.pdf');
  });
});

describe('AboutScreen — the Hebrew and Greek credit', () => {
  it('names where the words and Strong’s dictionaries are from, with their licences', () => {
    setupGlobals();
    const { container } = renderAbout();
    fireEvent.click(screen.getByRole('button', { name: 'Credits and privacy' }));
    const credit = container.querySelector('.about-words-credit');
    expect(credit.textContent).toMatch(/STEPBible\.org, Tyndale House Cambridge, CC BY 4\.0, adapted\. Strong’s dictionaries \(1890\): Open Scriptures, CC BY-SA\./);
    expect(credit.querySelector('a').getAttribute('href')).toBe('https://www.stepbible.org');
  });
});

/* The CC-BY obligation for the Scripture Web's cross-reference dataset (OpenBible.info). About
   carries it on its first page; since Q5 the web carries it too (the legend's tail, the panel's
   footer, the guide's footer), and none of those replaces this one. */
describe('AboutScreen — the OpenBible.info credit', () => {
  it('names the dataset, links it and states the licence on the Credits and privacy page', () => {
    setupGlobals();
    const { container } = renderAbout();
    fireEvent.click(screen.getByRole('button', { name: 'Credits and privacy' }));   // WS4 (fr-1): one tap from page one
    const credit = [...container.querySelectorAll('.about-credit')].find((p) => /OpenBible/.test(p.textContent));
    expect(credit, 'the OpenBible.info credit line').toBeTruthy();
    expect(credit.querySelector('.ws3-credit-text').textContent).toBe('The connections between verses, and the verses readers voted for on each topic. Used under CC-BY.');
    const link = credit.querySelector('a');
    expect(link.getAttribute('href')).toBe('https://www.openbible.info/labs/cross-references/');
    expect(link.getAttribute('rel')).toMatch(/noopener/);
  });
});
