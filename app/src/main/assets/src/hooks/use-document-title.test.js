/* W4.6 — useDocumentTitle tests. */

import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { renderHook } from '@testing-library/react';
import { useDocumentTitle } from './use-document-title.js';

let _origDescribe;

beforeEach(() => {
  _origDescribe = window.describeTab;
  document.title = 'initial';
});

afterEach(() => {
  window.describeTab = _origDescribe;
});

describe('useDocumentTitle', () => {
  it('uses just the app name on the first page (no prefix)', () => {
    window.describeTab = vi.fn(() => ({ title: 'Read', subtitle: '' }));
    renderHook(() => useDocumentTitle({ activeTab: { screen: 'home' } }));
    expect(document.title).toBe('VOTReader');
  });

  it('prefixes the screen label for a content screen', () => {
    window.describeTab = vi.fn(() => ({ title: 'Genesis 1', subtitle: 'Old Testament' }));
    renderHook(() => useDocumentTitle({ activeTab: { screen: 'bible-ch', bookId: 'genesis', chapterNum: 1 } }));
    expect(document.title).toBe('Genesis 1 — VOTReader');
  });

  it('a preface or an introduction says whose it is; a name the reader gave the tab stands', () => {
    /** @type {any} */ (globalThis).studyShortTitle = (/** @type {string} */ t) => t.split(':')[0];
    try {
      window.describeTab = vi.fn(() => ({ title: 'Introduction', subtitle: 'Words To Live By: Part One', resolved: true }));
      renderHook(() => useDocumentTitle({ activeTab: { screen: 'wtlb-one-entry' } }));
      expect(document.title).toBe('Words To Live By: Part One: Introduction — VOTReader');
      renderHook(() => useDocumentTitle({ activeTab: { screen: 'wtlb-one-entry', customTitle: 'Introduction' } }));
      expect(document.title).toBe('Introduction — VOTReader');
      window.describeTab = vi.fn(() => ({ title: 'Preface', subtitle: 'YAHUSHUA More Than a Man: YahuShua Is The Fulfillment', resolved: true }));
      renderHook(() => useDocumentTitle({ activeTab: { screen: 'bible-study-chapter', studyId: 'more-than-a-man' } }));
      expect(document.title).toBe('YAHUSHUA More Than a Man: Preface — VOTReader');
      // Before the texts are in: the name the tab remembered, with its own second line.
      window.describeTab = vi.fn(() => ({ title: 'Letter', subtitle: '', resolved: false }));
      renderHook(() => useDocumentTitle({ activeTab: { screen: 'vot-one-letter', title: 'Preface', subtitle: 'Volume One' } }));
      expect(document.title).toBe('Volume One: Preface — VOTReader');
    } finally { delete /** @type {any} */ (globalThis).studyShortTitle; }
  });

  it('falls back to the app name when describeTab throws (lazy globals)', () => {
    window.describeTab = vi.fn(() => { throw new Error('corpus not ready'); });
    renderHook(() => useDocumentTitle({ activeTab: { screen: 'bible-ch' } }));
    expect(document.title).toBe('VOTReader');
  });

  it('defaults a missing activeTab to home', () => {
    window.describeTab = vi.fn((t) => ({ title: t.screen === 'home' ? 'Read' : 'X' }));
    renderHook(() => useDocumentTitle({ activeTab: undefined }));
    expect(window.describeTab).toHaveBeenCalledWith({ screen: 'home' });
    expect(document.title).toBe('VOTReader');
  });
});
