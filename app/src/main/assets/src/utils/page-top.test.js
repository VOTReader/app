/* page-top — the document is put back at its top whenever a browser moved it (the cut top, 2026-12-22). */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { pageToTop } from './page-top.js';

const vv0 = window.visualViewport;
const at = (y, vv = {}) => {
  Object.defineProperty(window, 'scrollY', { value: y, configurable: true });
  Object.defineProperty(window, 'visualViewport', { value: { scale: 1, offsetTop: 0, ...vv }, configurable: true });
};
/** @type {any} */ let to;
beforeEach(() => { to = vi.spyOn(window, 'scrollTo').mockImplementation(() => {}); });
afterEach(() => { to.mockRestore(); at(0); Object.defineProperty(window, 'visualViewport', { value: vv0, configurable: true }); document.body.innerHTML = ''; document.documentElement.classList.remove('kb-up'); });

describe('pageToTop', () => {
  it('puts back a document that was scrolled, or a view left pushed up, at once', () => {
    at(120); pageToTop();
    expect(to).toHaveBeenLastCalledWith({ top: 0, left: 0, behavior: 'instant' });
    at(0, { offsetTop: 90 }); pageToTop();
    expect(to).toHaveBeenCalledTimes(2);
  });
  it('does nothing at the top', () => { at(0); pageToTop(); expect(to).not.toHaveBeenCalled(); });
  it('leaves a page zoomed by hand where the reader put it', () => { at(120, { scale: 2 }); pageToTop(true); expect(to).not.toHaveBeenCalled(); });
  it('leaves the browser showing a field while it is written in, until the keyboard goes', () => {
    document.body.innerHTML = '<input type="search">'; document.querySelector('input').focus();
    at(120); pageToTop();
    expect(to).not.toHaveBeenCalled();
    pageToTop(true);
    expect(to).toHaveBeenCalledTimes(1);
  });
  it('a focused checkbox is not writing', () => {
    document.body.innerHTML = '<input type="checkbox">'; document.querySelector('input').focus();
    at(120); pageToTop();
    expect(to).toHaveBeenCalledTimes(1);
  });
  it('the "Something went wrong" page scrolls as it likes', () => {
    document.body.innerHTML = '<div class="vot-crash-panel"></div>';
    at(120); pageToTop(true);
    expect(to).not.toHaveBeenCalled();
  });
});
