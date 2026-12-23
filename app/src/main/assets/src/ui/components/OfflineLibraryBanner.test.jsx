/* OfflineLibraryBanner (B5) — what the reader sees for each phase of the
   offline library, and that Retry / dismiss drive the store. */
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { render, cleanup, act, fireEvent } from '@testing-library/react';
import { OfflineLibraryBanner, OfflineLibraryStatus, offlineLibraryWords } from './OfflineLibraryBanner.jsx';
import { OfflineLibrary } from '../../utils/offline-library.js';

function fakeWorker(answers) {
  return {
    postMessage(msg, ports) {
      const reply = answers[msg.type];
      if (reply !== undefined && ports && ports[0]) ports[0].postMessage(reply);
    },
  };
}
const status = (missing) => ({ type: 'OFFLINE_STATUS', total: 60, missing, complete: missing.length === 0 });
async function settle() {
  await act(async () => { for (let i = 0; i < 5; i++) await new Promise((r) => setTimeout(r, 0)); });
}

/** What the app does by itself at an open: ask, and fetch what is missing. */
const open = async (w) => { await act(async () => { if (await OfflineLibrary.check(() => w, 1000) === 'incomplete') await OfflineLibrary.fill(1000); }); };

beforeEach(() => { OfflineLibrary._reset(); localStorage.removeItem('vot-offline-told'); });
afterEach(() => { cleanup(); OfflineLibrary._reset(); });

describe('OfflineLibraryBanner (B5)', () => {
  it('shows nothing until a worker has answered (unknown)', () => {
    const { container } = render(<OfflineLibraryBanner />);
    expect(container.querySelector('.offline-library-banner')).toBeNull();
  });

  it('shows nothing for a complete library', async () => {
    const { container } = render(<OfflineLibraryBanner />);
    await act(async () => { await OfflineLibrary.check(() => fakeWorker({ CHECK_OFFLINE: status([]) }), 1000); });
    expect(container.querySelector('.offline-library-banner')).toBeNull();
  });

  it('what is missing comes by itself: nothing is said before, while, or after (12-23)', async () => {
    const { container } = render(<OfflineLibraryBanner />);
    const said = [];
    const stop = OfflineLibrary.subscribe(() => said.push(OfflineLibrary.getState().phase));
    await open(fakeWorker({ CHECK_OFFLINE: status(['a', 'b', 'c']), REPAIR_OFFLINE: status([]) }));
    stop();
    expect(said).toEqual(['incomplete', 'filling', 'complete']);
    expect(container.innerHTML).toBe('');
  });

  it('files that will not come: it says so, how to help, and offers Try again', async () => {
    const { container, getByText } = render(<OfflineLibraryBanner />);
    await open(fakeWorker({ CHECK_OFFLINE: status(['a', 'b', 'c']), REPAIR_OFFLINE: status(['c']) }));
    const b = container.querySelector('.offline-library-banner');
    expect(b).not.toBeNull();
    expect(b && b.querySelector('.ui-notice').getAttribute('role')).toBe('status');  // WS6: the Notice inside the strip
    expect(b && b.textContent).toContain('Not everything opens offline yet');
    expect(b && b.textContent).toContain('Check your connection and the free space on this phone.');
    expect(getByText('Try again')).toBeTruthy();
  });

  it('Retry repairs, shows "complete" only on the fresh complete read', async () => {
    const answers = { CHECK_OFFLINE: status(['a']), REPAIR_OFFLINE: status(['a']) };
    const { container, getByText } = render(<OfflineLibraryBanner />);
    await open(fakeWorker(answers));
    answers.REPAIR_OFFLINE = status([]);
    fireEvent.click(getByText('Try again'));
    await settle();
    expect(container.textContent).toContain('Everything there is to read opens offline now');
  });

  it('a tap that does not help says the same again', async () => {
    const w = fakeWorker({ CHECK_OFFLINE: status(['a', 'b']), REPAIR_OFFLINE: status(['a', 'b']) });
    const { container, getByText } = render(<OfflineLibraryBanner />);
    await open(w);
    fireEvent.click(getByText('Try again'));
    await settle();
    expect(container.textContent).toContain('Not everything opens offline yet');
    expect(getByText('Try again')).toBeTruthy();
  });

  it('while retrying it can still be dismissed (refuter critique: a 3-minute strip with no close)', async () => {
    /** @type {(v: any) => void} */ let release = () => {};
    let asked = 0;
    const w = {
      postMessage(msg, ports) {
        if (msg.type === 'CHECK_OFFLINE' || ++asked === 1) ports[0].postMessage(status(['a']));
        else release = (v) => ports[0].postMessage(v);   // the repair answers later
      },
    };
    const { container, getByText, getByLabelText } = render(<OfflineLibraryBanner />);
    await open(w);
    fireEvent.click(getByText('Try again'));
    await settle();
    expect(container.textContent).toContain('Downloading the rest');
    fireEvent.click(getByLabelText('Dismiss'));
    expect(container.querySelector('.offline-library-banner')).toBeNull();
    await act(async () => { release(status([])); for (let i = 0; i < 5; i++) await new Promise((r) => setTimeout(r, 0)); });
    expect(container.textContent).toContain('Everything there is to read opens offline now');
  });

  it('dismiss hides it for this session', async () => {
    const { container, getByLabelText } = render(<OfflineLibraryBanner />);
    await open(fakeWorker({ CHECK_OFFLINE: status(['a']), REPAIR_OFFLINE: status(['a']) }));
    fireEvent.click(getByLabelText('Dismiss'));
    expect(container.querySelector('.offline-library-banner')).toBeNull();
  });

  it('declares itself while it shows, so app.css can make room for it (b5l)', async () => {
    // jsdom has no layout: give the strip the 44.17 px it measured in the real app.
    const rect = HTMLElement.prototype.getBoundingClientRect;
    HTMLElement.prototype.getBoundingClientRect = function () {
      const h = this.classList.contains('offline-library-banner') ? 44.17 : 0;
      return /** @type {DOMRect} */ ({ x: 0, y: 0, top: 0, left: 0, right: 0, width: 0, bottom: h, height: h, toJSON() { return {}; } });
    };
    const root = document.documentElement;
    try {
      const { getByLabelText } = render(<OfflineLibraryBanner />);
      expect(document.body.classList.contains('offline-strip-open')).toBe(false);
      await open(fakeWorker({ CHECK_OFFLINE: status(['a']), REPAIR_OFFLINE: status(['a']) }));
      expect(document.body.classList.contains('offline-strip-open')).toBe(true);
      expect(root.style.getPropertyValue('--offline-strip-h')).toBe('44.2px');
      fireEvent.click(getByLabelText('Dismiss'));
      expect(document.body.classList.contains('offline-strip-open')).toBe(false);
      expect(root.style.getPropertyValue('--offline-strip-h')).toBe('');
    } finally {
      HTMLElement.prototype.getBoundingClientRect = rect;
    }
  });
});

/* U09.5 (UX wave 3): Settings > Your Data says, standing, whether the offline library is ready. */
describe('OfflineLibraryStatus (the Settings line)', () => {
  it('words for every phase', () => {
    expect(offlineLibraryWords('complete')).toBe('Ready. Everything there is to read opens offline.');
    for (const p of ['incomplete', 'still', 'dismissed']) expect(offlineLibraryWords(p)).toBe('Not all of it is saved on this phone yet.');
    for (const p of ['filling', 'retrying']) expect(offlineLibraryWords(p)).toBe('Being saved on this phone now. Leave the app open a little longer.');
    expect(offlineLibraryWords('unknown')).toBe('Not checked yet. While it is online, the app saves everything there is to read on this phone.');   // intuit-fix #6: a reason, and what happens next
  });

  it('says what the worker found, and offers Retry while files are missing', async () => {
    const { container } = render(<OfflineLibraryStatus />);
    expect(container.textContent).toBe('Not checked yet. While it is online, the app saves everything there is to read on this phone.');
    await act(async () => { await OfflineLibrary.check(() => fakeWorker({ CHECK_OFFLINE: status(['a.js', 'b.js']) })); });
    await settle();
    expect(container.textContent).toBe('Not all of it is saved on this phone yet. Try again');
    expect(container.querySelector('button').textContent).toBe('Try again');
  });
});
