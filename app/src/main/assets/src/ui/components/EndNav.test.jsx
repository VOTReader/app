// @ts-nocheck - the app's globals
/* The two cards that end a reading page. A finger that taps one twice means one page: the second tap lands on the page now
   there, on the same card of a short chapter (Psalm 116 went on to 118) or on a verse, whose sheet came up (John 3 to 4). */
import { it, expect, afterEach, vi } from 'vitest';
import { render, cleanup, fireEvent } from '@testing-library/react';
import { EndNav } from './EndNav.jsx';
import { PageContext } from '../pager/page-context.js';
import { pageEnds } from '../pager/page-ends.js';
import { setPageEngine } from '../../utils/page-turn.js';
import { placeOfKey } from '../../utils/reading-order.js';

afterEach(() => { cleanup(); setPageEngine(null); vi.useRealTimers(); });

it('a card tapped twice turns one page, on an iPhone too, which counts each tap as a single one', () => {
  vi.useFakeTimers();
  const turn = vi.fn(), verse = vi.fn();
  setPageEngine({ turn });
  const { container } = render(
    <PageContext.Provider value={{ ends: pageEnds({ place: placeOfKey('psalms:116'), list: null }) }}><p onClick={verse}>Praise the LORD</p><EndNav /></PageContext.Provider>);
  const next = container.querySelector('.bottom-nav-card.next'), words = container.querySelector('p');
  fireEvent.click(next, { detail: 1, clientX: 290, clientY: 640 });
  fireEvent.click(next, { detail: 1, clientX: 294, clientY: 648 });
  fireEvent.click(words, { detail: 1, clientX: 290, clientY: 640 });
  expect(turn.mock.calls).toEqual([['next']]);
  expect(verse).not.toHaveBeenCalled();
  fireEvent.click(words, { detail: 1, clientX: 90, clientY: 200 });
  expect(verse, 'a tap elsewhere is the page’s').toHaveBeenCalledTimes(1);
  vi.advanceTimersByTime(600);
  fireEvent.click(next, { detail: 1, clientX: 290, clientY: 640 });
  expect(turn, 'and the next page’s card, once it is meant').toHaveBeenCalledTimes(2);
});

it('pressed with a keyboard, which has no place, it turns a page for every press', () => {
  const turn = vi.fn();
  setPageEngine({ turn });
  const { container } = render(<PageContext.Provider value={{ ends: pageEnds({ place: placeOfKey('psalms:116'), list: null }) }}><EndNav /></PageContext.Provider>);
  for (let i = 0; i < 2; i++) fireEvent.click(container.querySelector('.bottom-nav-card.next'), { detail: 0 });
  expect(turn).toHaveBeenCalledTimes(2);
});
