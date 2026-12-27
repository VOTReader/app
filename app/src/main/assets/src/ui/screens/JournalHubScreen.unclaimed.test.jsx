/* lw-data-18 (siblings of lw-engine-19): the hub's "saved but not in any entry" recordings offer Delete, which deletes
   the bytes. The list was "marker set AND not referenced by the entries IN MEMORY": while the journal had not loaded
   (pending, timed out, or its record unreadable) memory is the empty default, so a memo an entry holds (its marker
   left set by a save that failed) was offered for Discard; and a sibling tab's newer entries were never asked. It now
   waits for the journal to load and also counts the entries on disk; a disk read that fails offers nothing. */
import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest';
import { render, cleanup, act } from '@testing-library/react';
import { JournalHubScreen } from './JournalHubScreen.jsx';
import { JournalHelpers } from '../../data/journal-helpers.js';
import * as ReactDOM from 'react-dom';
/** @type {any} */ (globalThis).ReactDOM = ReactDOM;

const MEMO = { id: 'm9', created: 1720000000000, duration: 3 };
let ready, onDisk;

function setupGlobals() {
  window.ScreenLayout = ({ children, navChildren }) => (<div><div className="test-nav">{navChildren}</div>{children}</div>);
  window.LibraryNav = () => null;
  window.JournalStore = {
    subscribe: () => () => {}, getVersion: () => 1, get: () => null, all: () => [],
    togglePin: vi.fn(), remove: vi.fn(), associatedDataSummary: () => null,
    collectAllMediaIds: () => [],            // memory: nothing (not loaded, or another tab added the entry)
    isReady: () => ready,
    mediaIdsOnDisk: () => onDisk(),
    whenSaved: async () => true, withSavesHeld: (fn) => fn(), linkMediaWhenSaved: async (ids) => ids,
  };
  window.JournalMediaStore = {
    unclaimed: vi.fn(async (referenced) => (referenced.indexOf(MEMO.id) >= 0 ? [] : [MEMO])),
    delete: vi.fn(),
  };
  window.JournalHelpers = JournalHelpers;
  window.ConfirmStrip = ({ yesLabel, onConfirm }) => (<button type="button" onClick={onConfirm}>{yesLabel}</button>);
}
const banner = () => /not in any entry/.test(document.body.textContent || '');
async function show() {
  render(<JournalHubScreen onBack={() => {}} onOpenEntry={() => {}} />);
  await act(async () => { await new Promise((r) => setTimeout(r, 30)); });
}

beforeEach(() => { modalRegistry._reset(); setupGlobals(); ready = true; onDisk = async () => []; });
afterEach(() => {
  cleanup(); modalRegistry._reset();
  for (const k of ['ScreenLayout', 'LibraryNav', 'JournalStore', 'JournalMediaStore', 'JournalHelpers', 'ConfirmStrip']) delete window[k];
});

describe('lw-data-18: the hub never offers a memo an entry holds for Discard', () => {
  it('the journal has not loaded (memory empty) and the entry on disk holds the memo: no banner', async () => {
    ready = false; onDisk = async () => ['m9'];
    await show();
    expect(banner()).toBe(false);
  });

  it('the journal has not loaded and its record cannot be read: no banner', async () => {
    ready = false; onDisk = async () => { throw new Error('DataError'); };
    await show();
    expect(banner()).toBe(false);
  });

  it('loaded, but the entry holding it is on disk only (a second tab saved it): no banner', async () => {
    onDisk = async () => ['m9'];
    await show();
    expect(banner()).toBe(false);
  });

  it('loaded, and the disk read fails: no banner (nothing is offered on a guess)', async () => {
    onDisk = async () => { throw new Error('read failed'); };
    await show();
    expect(banner()).toBe(false);
  });

  it('loaded, and no entry in memory or on disk holds it: the banner offers it', async () => {
    await show();
    expect(banner()).toBe(true);
  });

  it('put in an entry, a recording is dated the day it was spoken, as its row says, not the day of the tap', async () => {
    const { fireEvent, screen } = await import('@testing-library/react');
    window.JournalMediaStore.get = async () => MEMO;
    window.JournalStore.add = vi.fn();
    await show();
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Put it in an entry' })); await new Promise((r) => setTimeout(r, 30)); });
    expect(window.JournalStore.add).toHaveBeenCalledWith(expect.objectContaining({ created: MEMO.created, blocks: [expect.objectContaining({ mediaId: 'm9' })] }));
  });

  it('Discard asks the disk again at the tap: a memo a sibling tab attached since is kept', async () => {
    await show();
    expect(banner()).toBe(true);
    onDisk = async () => ['m9'];   // the other tab saved an entry holding it
    const { fireEvent, screen } = await import('@testing-library/react');
    fireEvent.click(screen.getByRole('button', { name: /^Delete$/ }));
    const yes = await screen.findByRole('button', { name: /Yes, delete/ });
    await act(async () => { fireEvent.click(yes); await new Promise((r) => setTimeout(r, 30)); });
    expect(window.JournalMediaStore.delete).not.toHaveBeenCalled();
  });

  it('Discard of a memo no entry holds deletes it', async () => {
    await show();
    const { fireEvent, screen } = await import('@testing-library/react');
    fireEvent.click(screen.getByRole('button', { name: /^Delete$/ }));
    const yes = await screen.findByRole('button', { name: /Yes, delete/ });
    await act(async () => { fireEvent.click(yes); await new Promise((r) => setTimeout(r, 30)); });
    expect(window.JournalMediaStore.delete).toHaveBeenCalledWith('m9');
  });
it('lw-data-22: Discard whose disk check fails deletes nothing and the row stays on the list', async () => {
    await show();
    onDisk = async () => { throw new Error('read failed'); };
    const { fireEvent, screen } = await import('@testing-library/react');
    fireEvent.click(screen.getByRole('button', { name: /^Delete$/ }));
    const yes = await screen.findByRole('button', { name: /Yes, delete/ });
    await act(async () => { fireEvent.click(yes); await new Promise((r) => setTimeout(r, 30)); });
    expect(window.JournalMediaStore.delete).not.toHaveBeenCalled();
    expect(banner()).toBe(true);
  });

  it('lw-data-22: Discard whose delete fails keeps the row; one that deletes takes it off', async () => {
    await show();
    window.JournalMediaStore.delete = vi.fn(() => Promise.reject(new Error('no room')));
    const { fireEvent, screen } = await import('@testing-library/react');
    fireEvent.click(screen.getByRole('button', { name: /^Delete$/ }));
    await act(async () => { fireEvent.click(await screen.findByRole('button', { name: /Yes, delete/ })); await new Promise((r) => setTimeout(r, 30)); });
    expect(banner()).toBe(true);
    window.JournalMediaStore.delete = vi.fn(() => Promise.resolve(true));
    fireEvent.click(screen.getByRole('button', { name: /^Delete$/ }));
    await act(async () => { fireEvent.click(await screen.findByRole('button', { name: /Yes, delete/ })); await new Promise((r) => setTimeout(r, 30)); });
    expect(window.JournalMediaStore.delete).toHaveBeenCalledWith('m9');
    expect(banner()).toBe(false);
  });
});

