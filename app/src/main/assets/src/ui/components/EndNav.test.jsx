// @ts-nocheck - the app's globals
/* The two cards that end a reading page. A finger that taps one twice means one page: the second tap lands on the page now
   there, on the same card of a short chapter (Psalm 116 went on to 118) or on a verse, whose sheet came up (John 3 to 4). */
import { it, expect, afterEach, vi } from 'vitest';
import { render, cleanup, fireEvent } from '@testing-library/react';
import { EndNav } from './EndNav.jsx';
import { PageContext } from '../pager/page-context.js';
import { pageEnds } from '../pager/page-ends.js';
import { fingerTap } from '../pager/test-utils.jsx';
import { guardDoubleTaps } from '../../utils/tap-guard.js';
import { setPageEngine } from '../../utils/page-turn.js';
import { placeOfKey } from '../../utils/reading-order.js';

afterEach(() => { cleanup(); setPageEngine(null); vi.useRealTimers(); });

it('a card tapped twice turns one page: the second tap falls on the card sliding off, or on the next page\u2019s own', () => {
  vi.useFakeTimers();
  const off = guardDoubleTaps(), turn = vi.fn();
  setPageEngine({ turn });
  const page = (key) => <PageContext.Provider value={{ ends: pageEnds({ place: placeOfKey(key), list: null }) }}><EndNav key={key} /></PageContext.Provider>;
  const { container, rerender } = render(page('psalms:116'));
  const card = () => container.querySelector('.bottom-nav-card.next');
  let left = 206;
  const tap = () => { card().getBoundingClientRect = () => ({ left }); fingerTap(card(), 290, 640); };
  tap(); left = 150; vi.advanceTimersByTime(120); tap();
  expect(turn).toHaveBeenCalledTimes(1);
  left = 206; rerender(page('psalms:117')); vi.advanceTimersByTime(120); tap();
  expect(turn).toHaveBeenCalledTimes(1);
  vi.advanceTimersByTime(422); tap();
  expect(turn, 'and the next page\u2019s card, once it is meant').toHaveBeenCalledTimes(2);
  off(); delete document.elementFromPoint;
});

it('pressed with a keyboard, which has no place, it turns a page for every press', () => {
  const turn = vi.fn();
  setPageEngine({ turn });
  const { container } = render(<PageContext.Provider value={{ ends: pageEnds({ place: placeOfKey('psalms:116'), list: null }) }}><EndNav /></PageContext.Provider>);
  for (let i = 0; i < 2; i++) fireEvent.click(container.querySelector('.bottom-nav-card.next'), { detail: 0 });
  expect(turn).toHaveBeenCalledTimes(2);
});
