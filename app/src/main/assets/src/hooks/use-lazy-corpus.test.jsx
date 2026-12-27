// @vitest-environment jsdom
import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, act, cleanup } from '@testing-library/react';
import { useLazyCorpus, useStudies } from './use-lazy-corpus.js';

const w = /** @type {any} */ (window);
const settle = () => act(async () => { await Promise.resolve(); });

/** A corpus as index.html makes it: its subscribe keeps the listeners on `this`. */
function corpus() {
  return {
    _v: 0, _subs: new Set(),
    subscribe(cb) { this._subs.add(cb); return () => { this._subs.delete(cb); }; },
    getVersion() { return this._v; },
    land() { this._v++; this._subs.forEach((cb) => cb()); },
  };
}

afterEach(() => { cleanup(); ['__votCorpus', '__loadVotCorpus', 'loadBibleStudies'].forEach((k) => { delete w[k]; }); });

describe('useLazyCorpus', () => {
  const Letters = (/** @type {{ wanted?: boolean }} */ { wanted }) => <p>{useLazyCorpus('vot', wanted)}</p>;

  it('asks once as the screen opens, and draws again when the letters land', () => {
    w.__votCorpus = corpus();
    w.__loadVotCorpus = vi.fn(() => Promise.resolve());
    const { container, rerender } = render(<Letters />);
    rerender(<Letters />);
    expect(w.__loadVotCorpus).toHaveBeenCalledTimes(1);
    expect(container.textContent).toBe('0');
    act(() => { w.__votCorpus.land(); });
    expect(container.textContent).toBe('1');
  });

  it('asks for nothing until it is wanted', () => {
    w.__loadVotCorpus = vi.fn(() => Promise.resolve());
    const { rerender } = render(<Letters wanted={false} />);
    expect(w.__loadVotCorpus).not.toHaveBeenCalled();
    rerender(<Letters wanted />);
    expect(w.__loadVotCorpus).toHaveBeenCalledTimes(1);
  });

  it('a load that fails, or a page with no loader, leaves the screen standing', async () => {
    w.__loadVotCorpus = () => Promise.reject(new Error('offline'));
    const { container, unmount } = render(<Letters />);
    await settle();
    expect(container.textContent).toBe('0');
    unmount();
    delete w.__loadVotCorpus;
    expect(render(<Letters />).container.textContent).toBe('0');
  });
});

describe('useStudies', () => {
  const Studies = (/** @type {{ wanted?: boolean }} */ { wanted }) => <p>{useStudies(wanted)}</p>;

  it('draws again when the studies land, and not after the screen has gone', async () => {
    let land = () => {};
    w.loadBibleStudies = vi.fn(() => new Promise((r) => { land = () => r(true); }));
    const { container, unmount } = render(<Studies />);
    expect(container.textContent).toBe('0');
    land();
    await settle();
    expect(container.textContent).toBe('1');
    unmount();
    render(<Studies wanted={false} />);
    expect(w.loadBibleStudies).toHaveBeenCalledTimes(1);
  });

  it('a load that throws leaves the screen standing', async () => {
    w.loadBibleStudies = () => Promise.reject(new Error('offline'));
    const { container } = render(<Studies />);
    await settle();
    expect(container.textContent).toBe('0');
  });
});
