// @ts-nocheck — free-var globals stubbed per test (bundle-d component contract)
/* W44 (sweep 2026-10-13): a prophecy card that mounted while LetterView still held
   an expand/collapse-all signal from an earlier letter applied it, over its own
   saved state: collapse-all carried into later chapters. A card now acts only on a
   signal that changes while it is mounted. */

import * as ReactDOM from 'react-dom';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, cleanup, act } from '@testing-library/react';
import { ProphecyCard } from './ProphecyCard.jsx';
import { scrollLandingIntoView } from '../../utils/landing-mark.js';
import { FindInUnit } from './FindInUnit.jsx';
import { findPlaces } from '../../search/snippet.js';

beforeEach(() => {
  globalThis.Segments = () => null;
  globalThis.StaticSubtree = ({ children }) => <>{children}</>;
});
afterEach(() => {
  cleanup();
  delete globalThis.Segments;
  delete globalThis.StaticSubtree;
});

const card = (props) => (
  <ProphecyCard type="ot" tag="Old Testament Prophecy" blocks={[]} fnProps={{}} stateKey="L2:3:ot" {...props} />
);
const expanded = () => document.querySelector('.prophecy-card-header').getAttribute('aria-expanded');

describe('ProphecyCard — W44: the expand/collapse-all signal', () => {
  it('a signal left from an earlier letter does not touch a card that mounts after it', () => {
    const statesRef = { current: {} };
    render(card({ expandSignal: -1, statesRef }));
    expect(expanded()).toBe('true');                        // its default, not the old collapse-all
    expect(statesRef.current['L2:3:ot']).toBeUndefined();
  });

  it('a saved state wins over a stale signal at mount', () => {
    const statesRef = { current: { 'L2:3:ot': false } };
    render(card({ expandSignal: 2, statesRef }));
    expect(expanded()).toBe('false');
  });

  it('a signal that changes while the card is mounted still applies', () => {
    const statesRef = { current: {} };
    const { rerender } = render(card({ expandSignal: 0, statesRef }));
    rerender(card({ expandSignal: -1, statesRef }));
    expect(expanded()).toBe('false');
    expect(statesRef.current['L2:3:ot']).toBe(false);
    rerender(card({ expandSignal: 1, statesRef }));
    expect(expanded()).toBe('true');
  });
});

describe('ProphecyCard — the new card language (studies pass 2026-11-12)', () => {
  it('its chevron is the Collapse-all control icon, hidden from a screen reader, turned when closed', () => {
    const statesRef = { current: { 'L2:3:ot': false } };
    render(card({ statesRef }));
    const chev = document.querySelector('.prophecy-card-chevron');
    expect(chev.getAttribute('aria-hidden')).toBe('true');
    expect(chev.querySelector('svg polyline').getAttribute('points')).toBe('6 9 12 15 18 9');
    expect(chev.textContent).toBe('');
    expect(chev.classList.contains('collapsed')).toBe(true);
    expect(document.querySelector('.prophecy-card').className).toBe('prophecy-card pc-ot');
  });
});

describe('ProphecyCard — its part is named once (studies 12-22)', () => {
  it('a part named as the head says it is not said again under it; a name of its own is', () => {
    const { rerender } = render(<ProphecyCard type="ot" tag="Old Testament Prophecy" label="Old Testament Prophecy" blocks={[]} fnProps={{}} stateKey="a" />);
    expect(document.querySelector('.prophecy-card-tag').textContent).toBe('Old Testament Prophecy');
    expect(document.querySelector('.prophecy-card-sublabel')).toBeNull();
    rerender(<ProphecyCard type="ot" tag="Old Testament Prophecy" label="The Messiah Would Be Called Lord" blocks={[]} fnProps={{}} stateKey="a" />);
    expect(document.querySelector('.prophecy-card-sublabel').textContent).toBe('The Messiah Would Be Called Lord');
  });
});

/* 12-27: a highlight, a bookmark or a search hit in a card folded since then opened its chapter at the top, with
   nothing of it to be seen. */
describe('ProphecyCard: a place led to inside a folded card', () => {
  const blocks = [{ type: 'para', segments: [{ t: 'text', v: 'a flood of water' }] }];
  const had = globalThis._extends;
  beforeEach(() => { globalThis._extends = Object.assign; globalThis.Segments = ({ segments }) => segments.map((s) => s.v).join(''); });
  afterEach(() => { if (had) globalThis._extends = had; else delete globalThis._extends; });
  const shut = () => document.querySelector('.prophecy-card-body').className.includes('collapsed');

  it('a mark opened from its list: the card is open before the page scrolls to it, and stays so', () => {
    const statesRef = { current: { 'L2:3:ot': false } };
    render(<div className="screen-scroll">{card({ blocks, statesRef })}</div>);
    expect(shut()).toBe(true);
    const el = document.querySelector('[data-hl-key]');
    el.scrollIntoView = vi.fn(() => expect(shut()).toBe(false));
    act(() => scrollLandingIntoView(el, null, 'instant'));
    expect(el.scrollIntoView).toHaveBeenCalledTimes(1);
    expect([shut(), expanded(), statesRef.current['L2:3:ot']]).toEqual([false, 'true', true]);
  });

  it('a search counts its words and opens it at the step to them', () => {
    globalThis.ReactDOM = ReactDOM;
    window.VotSearchMini = { findPlaces };
    const css = document.head.appendChild(document.createElement('style'));
    css.textContent = '.collapsed { display:none }';
    const rect = Range.prototype.getBoundingClientRect, to = Element.prototype.scrollTo;
    Range.prototype.getBoundingClientRect = () => (shut() ? { top: 0, bottom: 0, height: 0 } : { top: 900, bottom: 920, height: 20 });
    Element.prototype.scrollTo = vi.fn();
    try {
      const Host = () => {
        const mainRef = React.useRef(null);
        const anchor = { type: 'excerpt', text: 'said of', letterId: 'L2', find: { terms: ['flood'], label: 'flood' } };
        return <div className="screen-scroll"><div ref={mainRef}><p data-hl-key="letter:L2:0">{'A flood. ' + 'Nothing of it is said here. '.repeat(20)}</p>{card({ blocks, statesRef: { current: { 'L2:3:ot': false } } })}</div>
          <FindInUnit anchor={anchor} unitId="L2" mainRef={mainRef} noun="chapter" keyPrefix="letter:" /></div>;
      };
      render(<Host />);
      expect(document.querySelector('.find-pill').textContent).toContain('2');
      const next = () => act(() => document.querySelector('.find-pill [aria-label="Next place"]').click());
      next(); next();
      expect([shut(), expanded()]).toEqual([false, 'true']);
    } finally {
      css.remove(); Range.prototype.getBoundingClientRect = rect; Element.prototype.scrollTo = to; delete window.VotSearchMini; delete globalThis.ReactDOM;
    }
  });
});
