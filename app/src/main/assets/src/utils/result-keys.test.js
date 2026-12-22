// @ts-nocheck
/* result-keys — Down from the search box reaches the results, Up comes back. */
import { describe, it, expect, beforeEach } from 'vitest';
import { stepResult } from './result-keys.js';

const $ = (id) => document.getElementById(id);
const press = (target, key, more) => stepResult({ key, target, ...more }, $('page'), $('box'));

describe('stepResult', () => {
  beforeEach(() => {
    document.body.innerHTML = '<input id="box"><div id="page"><button role="tab" id="tab">Bible</button><button class="srch-sort-btn" id="sort">Relevance</button>'
      + '<button class="srch-card" id="a">John 3</button><button class="srch-card" disabled>x</button><button class="srch-places-toggle" id="b">2 more</button></div>';
    $('box').focus();
  });
  it('walks from the box down the results, past the tabs and the order button, and stays on the last', () => {
    expect(press($('box'), 'ArrowDown')).toBe(true);
    expect(document.activeElement.id).toBe('a');
    press($('a'), 'ArrowDown');
    expect(document.activeElement.id).toBe('b');
    expect(press($('b'), 'ArrowDown')).toBe(true);
    expect(document.activeElement.id).toBe('b');
  });
  it('goes back up, and from the first result to the box', () => {
    $('b').focus();
    press($('b'), 'ArrowUp');
    press($('a'), 'ArrowUp');
    expect(document.activeElement.id).toBe('box');
  });
  it('leaves every other key alone: Up in the box, a tab, a held modifier, a page with no results', () => {
    expect(press($('box'), 'ArrowUp')).toBe(false);
    expect(press($('tab'), 'ArrowDown')).toBe(false);
    expect(press($('box'), 'ArrowDown', { shiftKey: true })).toBe(false);
    $('page').innerHTML = '';
    expect(press($('box'), 'ArrowDown')).toBe(false);
  });
});
