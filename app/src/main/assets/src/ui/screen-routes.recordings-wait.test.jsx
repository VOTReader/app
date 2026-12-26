// @ts-nocheck — a stub prop bag and stub cross-bundle globals, as screen-routes.studies-eager.test.jsx
/* A volume's list of recordings, before the letters are here (wave two, 2026-12-26).
   Which letters are recorded is read against the letters' own file. While that was on its way, and after it
   failed, Listen > Volume One said "0 recordings" and "No recordings here yet". It waits now as every page does:
   the volume's name, the way back, and "Try again" when the file did not come. */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { render, screen, cleanup, fireEvent } from '@testing-library/react';
import { buildScreenRoutes } from './screen-routes.jsx';

const G = /** @type {any} */ (globalThis);
let load;
beforeEach(() => {
  load = vi.fn();
  window.__votCorpus = { loaded: false, error: false };
  window.__loadVotCorpus = load;
  G.COL_BY_KEY = new Map([['one', { volKey: 'one', label: 'Volume One' }]]);
  G.ScreenLayout = ({ utility, children }) => <main><button onClick={utility && utility.onBack}>{utility && utility.backLabel}</button><h1>{utility && utility.title}</h1>{children}</main>;
  G.AudioCollectionScreen = ({ volKey, backLabel }) => <p>{'recordings of ' + volKey + ', ' + backLabel}</p>;
});
afterEach(() => {
  cleanup();
  delete G.COL_BY_KEY; delete G.ScreenLayout; delete G.AudioCollectionScreen;
  delete window.__votCorpus; delete window.__loadVotCorpus;
});

const goNavOrigin = vi.fn();
const open = (audioColKey, screenFrom = 'audio-library-volumes') => render(buildScreenRoutes({
  screen: 'audio-library-collection', audioColKey, navOrigin: { screen: screenFrom }, goNavOrigin,
  settings: {}, activeReadKey: null, readItems: {}, lastReadChapters: {}, UNIFIED_CHAIN: [], sharedViewProps: {},
  isRead: () => false, getReadKey: (rk, id) => `${rk}:${id}`, setNavOrigin: vi.fn(), setScreen: vi.fn(), theme: 'dark', setTheme: vi.fn(),
})['audio-library-collection']());

describe('a volume of recordings waits for the letters', () => {
  it('while they load: its name, its way back, and that it is loading; never "No recordings"', () => {
    open('one');
    expect(screen.getByRole('heading').textContent).toBe('Volume One');
    expect(screen.getByRole('status').textContent).toBe('Loading the recordings…');
    expect(load).toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Back to The Volumes of Truth' }));
    expect(goNavOrigin).toHaveBeenCalled();
  });

  it('when they did not come: "Try again" asks once more', () => {
    window.__votCorpus = { loaded: false, error: true };
    open('one');
    expect(screen.getByRole('alert')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(load).toHaveBeenCalledWith(true);
  });

  it('once they are here it is the list; a Bible edition and a study never wait for them', () => {
    open('bible-brm-kjv', 'audio-library-bible');
    expect(screen.getByText('recordings of bible-brm-kjv, Back to The Bible')).toBeTruthy();
    cleanup();
    open('study:purity', 'audio-library-studies');
    expect(screen.getByText('recordings of study:purity, Back to Studies')).toBeTruthy();
    cleanup();
    window.__votCorpus = { loaded: true, error: false };
    open('one');
    expect(screen.getByText('recordings of one, Back to The Volumes of Truth')).toBeTruthy();
  });
});
