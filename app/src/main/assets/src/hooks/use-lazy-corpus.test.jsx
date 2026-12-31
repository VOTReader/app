// @vitest-environment jsdom
import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, act, cleanup, fireEvent } from '@testing-library/react';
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

afterEach(() => { cleanup(); ['__votCorpus', '__loadVotCorpus', 'loadBibleStudies', 'BIBLE_STUDIES'].forEach((k) => { delete w[k]; }); });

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
  const Studies = (/** @type {{ wanted?: any }} */ { wanted }) => {
    const { here, failed, retry } = useStudies(wanted);
    const made = React.useMemo(() => (w.BIBLE_STUDIES || []).length, [here]);   // eslint-disable-line react-hooks/exhaustive-deps -- as the screens keep what they make of them
    return <p>{here ? made + ' here' : failed ? <button onClick={retry}>Try again</button> : 'none'}</p>;
  };
  const land = (/** @type {any} */ ok) => { w.BIBLE_STUDIES = [{}, {}]; return ok; };

  it('draws again when the studies land, and asks for them only where they are wanted and not here', async () => {
    let come = () => {};
    w.loadBibleStudies = vi.fn(() => new Promise((r) => { come = () => r(land(true)); }));
    const { container, rerender, unmount } = render(<Studies wanted={false} />);
    expect(w.loadBibleStudies).not.toHaveBeenCalled();
    rerender(<Studies />);
    expect(container.textContent).toBe('none');
    come();
    await settle();
    expect(container.textContent).toBe('2 here');
    unmount();
    render(<Studies />);
    expect(w.loadBibleStudies).toHaveBeenCalledTimes(1);
  });

  it('a redraw between their landing and the answer loses nothing', async () => {
    let answer = () => {};
    w.loadBibleStudies = () => new Promise((r) => { answer = () => r(true); });
    const { container, rerender } = render(<Studies />);
    land(true);
    rerender(<Studies />);   // another store's news
    expect(container.textContent).toBe('2 here');
    answer();
    await settle();
    expect(container.textContent).toBe('2 here');
  });

  it.each([['says false', () => Promise.resolve(false)], ['throws', () => Promise.reject(new Error('offline'))]])('a load that %s: failed, asked again only by retry or for a new want', async (_name, fail) => {
    w.loadBibleStudies = vi.fn(fail);
    const { container, rerender } = render(<Studies wanted="1.0" />);
    await settle();
    rerender(<Studies wanted="1.0" />);
    expect([container.textContent, w.loadBibleStudies.mock.calls.length]).toEqual(['Try again', 1]);
    rerender(<Studies wanted="1.1" />);
    await settle();
    expect(w.loadBibleStudies).toHaveBeenCalledTimes(2);
    w.loadBibleStudies.mockImplementation(async () => land(true));
    fireEvent.click(/** @type {Element} */ (container.querySelector('button')));
    expect(container.textContent).toBe('none');
    await settle();
    expect(container.textContent).toBe('2 here');
  });
});
