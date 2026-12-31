/* Journal media blocks — what the reader is told when the bytes are gone.
   ─────────────────────────────────────────────────────────────────
   journal-3 clause (c): a journal block whose `mediaId` resolves to no
   record renders as MISSING. It must never render as a healthy player.

   Before this, `JournalAudioBlock` painted the whole player — play button,
   waveform with role="slider", "Voice memo", a duration read off the
   entry's own record — and simply omitted the <audio> element when
   `objectUrl` resolved null. The user saw a memo that looked fine and did
   nothing when tapped. Not a data loss: a lie about one. `JournalImageBlock`
   told the same lie.

   These cases assert the ACCESSIBLE NAME and the TEXT, never a CSS class.
   The visual treatment of the missing state belongs to Design & Performance;
   pinning the promise rather than the paint is what lets them restyle it
   without breaking this file.

   Screens read bare globals — stubbed below, the same shape
   JournalViewerScreen.menu.test.jsx uses. */

import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, cleanup, act, fireEvent } from '@testing-library/react';
import { JournalAudioBlock, JournalImageBlock } from './JournalViewerScreen.jsx';
import { JournalHubScreen } from './JournalHubScreen.jsx';
import { letTakeGo, saveWhenRoom } from '../../utils/memo-draft.js';

/**
 * objectUrl resolves `url` (null = no url could be minted).
 *
 * `record` is what get() answers. The two are deliberately separate: the store
 * returns null from objectUrl for THREE different facts — no such record, a
 * record with no blob, and `URL.createObjectURL` throwing on a perfectly good
 * blob (journal-media-store.js catches that and returns null). Only the first
 * two are missing. The third is intact user data.
 */
function setupGlobals(url, record) {
  window.JournalMediaStore = {
    objectUrl: vi.fn(() => Promise.resolve(url)),
    get: vi.fn(() => Promise.resolve(record === undefined ? null : record)),
  };
  window.JournalHelpers = {
    formatDuration: (s) => {
      const t = Math.max(0, Math.round(s || 0));
      return Math.floor(t / 60) + ':' + String(t % 60).padStart(2, '0');
    },
  };
  window.ConfirmStrip = () => null;
}

/** Render and let the objectUrl promise settle. */
async function renderSettled(el) {
  let out;
  await act(async () => { out = render(el); });
  return out;
}

afterEach(() => {
  cleanup();
  delete window.JournalMediaStore;
  delete window.JournalHelpers;
  delete window.ConfirmStrip;
});

describe('JournalAudioBlock — the bytes are gone', () => {
  it('R6: says the recording is missing, and offers no control that would do nothing', async () => {
    setupGlobals(null);
    const { container } = await renderSettled(
      <JournalAudioBlock mediaId="m_gone" duration={72} caption="Morning walk" />
    );

    // The missing state reaches the accessibility tree as TEXT. A visual-only
    // difference tells a screen-reader user a memo exists and gives them no
    // way to learn it does not.
    expect(screen.getByText(/recording is missing/i)).toBeTruthy();

    // No play button — a control that does nothing is the defect. A disabled
    // one whose accessible name says why would also pass; a live one must not.
    const play = screen.queryByRole('button', { name: /play|pause/i });
    expect(play === null || /** @type {HTMLButtonElement} */ (play).disabled).toBe(true);

    // No duration. `duration` is a claim about bytes that are gone: 72s here,
    // which today renders as "0:00 / 1:12".
    expect(container.textContent).not.toMatch(/1:12/);

    // No slider over nothing.
    expect(screen.queryByRole('slider')).toBeNull();

    // The caption is the user's own words about the memo. It stays.
    expect(screen.getByText('Morning walk')).toBeTruthy();
  });

  it('still renders the player when the bytes are there', async () => {
    setupGlobals('blob:ok');
    await renderSettled(<JournalAudioBlock mediaId="m_ok" duration={72} caption="Morning walk" />);

    expect(screen.queryByText(/recording is missing/i)).toBeNull();
    expect(screen.getByRole('button', { name: /play/i })).toBeTruthy();
    expect(screen.getByRole('slider')).toBeTruthy();
  });

  // id-datasafe 125: a drag along the waveform scrubs; it only seeked on a tap.
  it('a drag along the waveform scrubs, and a move with no press does nothing', async () => {
    setupGlobals('blob:ok');
    await renderSettled(<JournalAudioBlock mediaId="m_ok" duration={100} caption="Morning walk" />);
    const slider = screen.getByRole('slider');
    slider.getBoundingClientRect = () => /** @type {any} */ ({ left: 0, width: 200, top: 0, height: 20, right: 200, bottom: 20 });
    fireEvent.pointerMove(slider, { clientX: 150, pointerId: 1 });
    expect(slider.getAttribute('aria-valuenow')).toBe('0');
    fireEvent.pointerDown(slider, { clientX: 20, pointerId: 1, button: 0 });
    expect(slider.getAttribute('aria-valuenow')).toBe('10');
    fireEvent.pointerMove(slider, { clientX: 120, pointerId: 1 });
    expect(slider.getAttribute('aria-valuenow')).toBe('60');
    fireEvent.pointerUp(slider, { clientX: 120, pointerId: 1 });
    fireEvent.pointerMove(slider, { clientX: 180, pointerId: 1 });
    expect(slider.getAttribute('aria-valuenow')).toBe('60');
  });

  /* The third state, and the reason `src === null` cannot mean "missing" on
     its own: before the promise settles there is no url either. A block that
     renders MISSING on the first frame accuses the store of losing data every
     time the reader opens an entry. */
  it('says nothing while the lookup is still in flight', () => {
    setupGlobals(null);
    render(<JournalAudioBlock mediaId="m_slow" duration={72} caption="Morning walk" />);
    expect(screen.queryByText(/recording is missing/i)).toBeNull();
  });
});

/* The hazard the Architect caught in the first cut of this fix, and it is
   sharper than it looks because of what sits next to the missing state.

   `objectUrl` returns null for three different facts, and deriving `missing`
   from the url alone collapses them. The third — `URL.createObjectURL` threw
   on an intact blob, which the store catches and turns into null — would then
   paint "This recording is missing" over bytes that are entirely fine. Beside it is
   the block's delete control, which we deliberately kept, and which now reads
   as a prompt to finish the job: the user removes the block, the record goes
   unreferenced and unmarked, and the boot sweep prunes it. Real audio
   destroyed by a transient URL-minting failure — this design's own loss class,
   reached through the affordance we chose to keep.

   So `missing` is derived from the RECORD, not from the url.

   ponytail: a mintable-but-unmintable blob now renders as loading, i.e. a
   silently blank block, and there is no third visual state for it. Wrong in
   this direction costs a blank block; wrong in the other costs user data. The
   console.warn is what makes it diagnosable. Add the third state if it is ever
   seen in the wild. */
describe('JournalAudioBlock — null is not always missing', () => {
  it('does NOT say missing when the record is intact and only the URL failed', async () => {
    setupGlobals(null, { id: 'm_ok', type: 'audio', blob: new Blob(['x']) });
    await renderSettled(<JournalAudioBlock mediaId="m_ok" duration={72} caption="Morning walk" />);

    expect(screen.queryByText(/recording is missing/i)).toBeNull();
  });

  it('an IndexedDB failure is not evidence about the user data either', async () => {
    window.JournalMediaStore = {
      objectUrl: vi.fn(() => Promise.reject(new Error('database open blocked'))),
      get: vi.fn(() => Promise.reject(new Error('database open blocked'))),
    };
    window.JournalHelpers = { formatDuration: () => '0:00' };
    window.ConfirmStrip = () => null;
    await renderSettled(<JournalAudioBlock mediaId="m_idb" duration={72} caption="Morning walk" />);

    expect(screen.queryByText(/recording is missing/i)).toBeNull();
  });
});

describe('JournalImageBlock — the bytes are gone', () => {
  /* 12-31: the phone's storage did not answer in time, or Safari refused the first read after a start: the frame stayed empty until the
     entry was opened again. */
  it('a photo that could not be read is asked for again by itself, a few times', async () => {
    vi.useFakeTimers(); vi.spyOn(console, 'warn').mockImplementation(() => {});
    try {
      setupGlobals('blob:photo');
      window.JournalMediaStore.objectUrl.mockRejectedValueOnce(new Error('no answer'));
      const { container, unmount } = await renderSettled(<JournalImageBlock mediaId="m_late" caption="" />);
      expect(container.querySelector('img')).toBeNull();
      await act(async () => { await vi.advanceTimersByTimeAsync(3000); });
      expect(container.querySelector('img')?.getAttribute('src')).toBe('blob:photo');
      unmount();
      window.JournalMediaStore.objectUrl = vi.fn(() => Promise.reject(new Error('no answer')));
      const never = await renderSettled(<JournalImageBlock mediaId="m_never" caption="" />);
      for (let i = 0; i < 20; i++) await act(async () => { await vi.advanceTimersByTimeAsync(10000); });
      expect(window.JournalMediaStore.objectUrl.mock.calls.length).toBe(5);
      expect(never.container.textContent).not.toMatch(/missing/i);
    } finally { vi.useRealTimers(); }
  });

  it('R6b: says the image is missing rather than rendering an empty frame', async () => {
    setupGlobals(null);
    await renderSettled(<JournalImageBlock mediaId="i_gone" caption="The old gate" />);

    expect(screen.getByText(/photo is missing/i)).toBeTruthy();
    expect(screen.getByText('The old gate')).toBeTruthy();
  });
});

/* R5 — journal-3 (b), the other half of "never deleted, and always visible".
   Skipping prune is only half the invariant: a record nothing references and
   nothing shows is preserved and invisible, which is indistinguishable from
   lost as far as the user is concerned. The Hub is where the whole set can be
   seen at once, which is also why recovery lives here and not on the block. */
describe('JournalHubScreen — unclaimed recordings are offered back', () => {
  function setupHub({ unclaimed = [], entries = [] } = {}) {
    const added = [];
    window.ScreenLayout = ({ children, navChildren }) => (<div><div>{navChildren}</div>{children}</div>);
    window.LibraryNav = (opts) => <>{(opts && opts.rightExtras) || null}</>;
    window.JournalStore = {
      subscribe: () => () => {},
      getVersion: () => 1,
      all: () => entries.slice(),
      collectAllMediaIds: () => [],
      mediaIdsOnDisk: () => Promise.resolve([]),
      linkMediaWhenSaved: vi.fn(() => Promise.resolve([])),
      whenSaved: async () => true, withSavesHeld: (fn) => fn(),
      add: vi.fn((seed) => { added.push(seed); return { id: 'e-new', ...seed }; }),
      togglePin: vi.fn(),
      remove: vi.fn(),
    };
    window.JournalHelpers = {
      entryDisplayTitle: (e) => e.title || 'Untitled',
      previewText: () => '',
      attachmentSummary: () => [],
      shortDate: () => 'Sep 4',
      shortTime: () => '5:00 PM',
      longDate: () => 'September 4, 2026',
      formatDuration: (n) => '0:' + String(Math.round(n || 0)).padStart(2, '0'),
    };
    window.JournalMediaStore = {
      unclaimed: vi.fn(() => Promise.resolve(unclaimed)),
      get: vi.fn((id) => Promise.resolve(unclaimed.find((r) => r.id === id) || null)),
      markLinked: vi.fn(() => Promise.resolve()),
      delete: vi.fn(() => Promise.resolve()),
    };
    window.ConfirmStrip = ({ question, onConfirm }) => (
      <div><span>{question}</span><button onClick={onConfirm}>Yes, delete</button></div>
    );
    return { added };
  }

  afterEach(() => {
    letTakeGo('m_lost');
    delete window.ScreenLayout;
    delete window.LibraryNav;
    delete window.JournalStore;
    delete window.JournalHelpers;
    delete window.JournalMediaStore;
    delete window.ConfirmStrip;
  });

  it('R5: shows a banner for an unclaimed recording, and Recover builds an entry carrying it', async () => {
    const { added } = setupHub({
      unclaimed: [{ id: 'm_lost', type: 'audio', duration: 8, created: 1757000000000, unlinked: true }],
    });
    await act(async () => { render(<JournalHubScreen />); });

    expect(screen.getByText(/not in any entry/i)).toBeTruthy();

    await act(async () => { fireEvent.click(screen.getByRole('button', { name: /put it in an entry/i })); });

    expect(added.length).toBe(1);
    const blocks = added[0].blocks;
    expect(blocks.some((b) => b.type === 'audio' && b.mediaId === 'm_lost')).toBe(true);
    // The marker clears only once the new entry is on disk (review 11-26), so Recover asks the journal to link it.
    expect(window.JournalStore.linkMediaWhenSaved).toHaveBeenCalledWith(['m_lost']);
  });

  it('W16 refuter: a recovered recording is an entry like any other, so it is counted once', async () => {
    // Every other entry with content is counted (the New-Entry flow's first save),
    // and every delete or exit prune of a counted entry takes one back; a recovered
    // entry that was never counted made a later delete under-count the rest.
    setupHub({ unclaimed: [{ id: 'm_lost', type: 'audio', duration: 8, created: 1757000000000, unlinked: true }] });
    window.JournalStatsStore = { recordNewEntry: vi.fn() };
    try {
      await act(async () => { render(<JournalHubScreen />); });
      await act(async () => { fireEvent.click(screen.getByRole('button', { name: /put it in an entry/i })); });
      expect(window.JournalStatsStore.recordNewEntry).toHaveBeenCalledTimes(1);
    } finally { delete window.JournalStatsStore; }
  });

  it('one another window has deleted since goes into no entry', async () => {
    const list = [{ id: 'm_lost', type: 'audio', duration: 8, created: 1757000000000, unlinked: true }];
    const { added } = setupHub({ unclaimed: list });
    await act(async () => { render(<JournalHubScreen />); });
    window.JournalMediaStore.get = vi.fn(() => Promise.resolve(null));
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: /put it in an entry/i })); });
    expect(added).toEqual([]);
    expect(screen.queryByText(/not in any entry/i)).toBeNull();
  });

  it('a take still waiting for room is not listed; once it is saved it is, whole', async () => {
    const piece = { id: 'm_wait', type: 'audio', duration: 1, created: 1757000000000, unlinked: true };
    setupHub({ unclaimed: [piece] });
    let room = () => {};
    window.JournalMediaStore.put = vi.fn(() => new Promise((ok) => { room = () => ok('m_wait'); }));
    saveWhenRoom({ ...piece, duration: 8 });
    await act(async () => { render(<JournalHubScreen />); });
    expect(screen.queryByText(/not in any entry/i)).toBeNull();
    await act(async () => { piece.duration = 8; room(); });
    expect(screen.getByText(/0:08/)).toBeTruthy();
  });

  it('renders nothing when there is nothing unclaimed', async () => {
    setupHub({ unclaimed: [] });
    await act(async () => { render(<JournalHubScreen />); });
    expect(screen.queryByText(/not in any entry/i)).toBeNull();
  });

  it('Discard is confirm-gated and deletes the record', async () => {
    setupHub({ unclaimed: [{ id: 'm_lost', type: 'audio', duration: 8, created: 1757000000000, unlinked: true }] });
    await act(async () => { render(<JournalHubScreen />); });

    fireEvent.click(screen.getByRole('button', { name: /^delete$/i }));
    expect(window.JournalMediaStore.delete).not.toHaveBeenCalled();   // gated, not immediate

    await act(async () => { fireEvent.click(screen.getByText('Yes, delete')); });
    expect(window.JournalMediaStore.delete).toHaveBeenCalledWith('m_lost');
  });
});

/* W17 (sweep 10-13): useMediaUrl cached the URL once, keyed on the id alone, so
   the store's LRU (24 URLs) or the Android memory-trim purge revoked a URL a
   mounted photo or memo was still showing or playing. A block now holds its URL
   while mounted (acquireUrl/releaseUrl: the store never evicts a held one) and
   fetches a fresh one when the store says it dropped that id anyway (delete,
   Clear All, import: subscribeUrls). */
describe('Journal media blocks hold their URL while mounted (W17)', () => {
  function setupHolding(urls) {
    let i = 0;
    /** @type {Array<(ids: string[]) => void>} */
    const listeners = [];
    window.JournalMediaStore = {
      acquireUrl: vi.fn(() => Promise.resolve(urls[Math.min(i++, urls.length - 1)])),
      releaseUrl: vi.fn(),
      objectUrl: vi.fn(() => Promise.resolve(urls[0])),
      get: vi.fn(() => Promise.resolve(null)),
      subscribeUrls: vi.fn((fn) => { listeners.push(fn); return () => { listeners.splice(listeners.indexOf(fn), 1); }; }),
    };
    window.JournalHelpers = { formatDuration: () => '0:00' };
    window.ConfirmStrip = () => null;
    return { drop: (ids) => listeners.slice().forEach((fn) => fn(ids)), listeners };
  }

  it('an image block acquires its URL on mount and releases it on unmount', async () => {
    setupHolding(['blob:a']);
    const { container, unmount } = await renderSettled(<JournalImageBlock mediaId="m1" caption="" />);
    expect(window.JournalMediaStore.acquireUrl).toHaveBeenCalledWith('m1');
    expect(container.querySelector('img').getAttribute('src')).toBe('blob:a');
    expect(window.JournalMediaStore.releaseUrl).not.toHaveBeenCalled();
    unmount();
    expect(window.JournalMediaStore.releaseUrl).toHaveBeenCalledTimes(1);
    expect(window.JournalMediaStore.releaseUrl).toHaveBeenCalledWith('m1');
  });

  it('a memo block holds its URL too', async () => {
    setupHolding(['blob:memo']);
    const { container, unmount } = await renderSettled(<JournalAudioBlock mediaId="m2" duration={5} />);
    expect(window.JournalMediaStore.acquireUrl).toHaveBeenCalledWith('m2');
    expect(container.querySelector('audio').getAttribute('src')).toBe('blob:memo');
    unmount();
    expect(window.JournalMediaStore.releaseUrl).toHaveBeenCalledWith('m2');
  });

  it('when the store drops its URL anyway, the block fetches a fresh one (holds stay balanced)', async () => {
    const h = setupHolding(['blob:old', 'blob:new']);
    const { container, unmount } = await renderSettled(<JournalImageBlock mediaId="m3" caption="" />);
    expect(container.querySelector('img').getAttribute('src')).toBe('blob:old');
    await act(async () => { h.drop(['m3']); });
    expect(container.querySelector('img').getAttribute('src')).toBe('blob:new');
    expect(window.JournalMediaStore.acquireUrl).toHaveBeenCalledTimes(2);
    expect(window.JournalMediaStore.releaseUrl).toHaveBeenCalledTimes(1);
    unmount();
    expect(window.JournalMediaStore.releaseUrl).toHaveBeenCalledTimes(2);
    expect(h.listeners).toHaveLength(0);
  });

  it('a drop of another id leaves the block alone', async () => {
    const h = setupHolding(['blob:a', 'blob:b']);
    const { container } = await renderSettled(<JournalImageBlock mediaId="m4" caption="" />);
    await act(async () => { h.drop(['other']); });
    expect(window.JournalMediaStore.acquireUrl).toHaveBeenCalledTimes(1);
    expect(container.querySelector('img').getAttribute('src')).toBe('blob:a');
  });
});
