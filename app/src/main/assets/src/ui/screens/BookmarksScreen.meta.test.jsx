// @ts-nocheck
// Fix list #20: a bookmark's place line was cut with an ellipsis, so its date read "2 …". Since 12-22 the line wraps: place and date whole.
import { describe, it, expect, afterEach } from 'vitest';
import { render, cleanup } from '@testing-library/react';
import { BookmarkRow } from './BookmarksScreen.jsx';

afterEach(() => { cleanup(); delete globalThis.relativeDate; delete globalThis._bookmarkSourceLabel; });

describe('BookmarkRow meta keeps the date whole', () => {
  it('the date is one piece, and nothing of the place is cut', () => {
    globalThis.relativeDate = () => '2 days ago';
    globalThis._bookmarkSourceLabel = () => 'Psalm 23';
    const { container } = render(<BookmarkRow bkm={{ id: 'b', hlKey: 'bible:psalms:23:1', label: 'Still waters', created: 1, updated: 1 }} />);
    const line = container.querySelector('.ui-row-meta');
    expect(line.textContent).toBe('Psalm\u00a023\u00a0· 2\u00a0days\u00a0ago');
    expect(line.querySelector('.ui-meta-cut')).toBeNull();
  });
});

/* 12-22: "Psalms 23:1 · Old Testa…": the testament said nothing after the verse's own name, and took the room. */
describe('BookmarkRow: a Bible place', () => {
  afterEach(() => { delete globalThis.bookCategory; });
  const meta = (label) => {
    globalThis.relativeDate = () => '2 days ago'; globalThis._bookmarkSourceLabel = () => 'Psalms 23:1'; globalThis.bookCategory = () => 'Old Testament';
    const { container } = render(<BookmarkRow bkm={{ id: 'b', hlKey: 'bible:psalms:23:1', label, created: 1, updated: 1 }} />);
    return container.querySelector('.ui-row-meta').textContent.replace(/\u00a0/g, ' ');
  };
  it('under the reader\'s own name for it: the verse and the date', () => { expect(meta('Still waters')).toBe('Psalms 23:1 · 2 days ago'); });
  it('with no name of its own: the verse is the title, the testament under it', () => { expect(meta('')).toBe('Old Testament · 2 days ago'); });
});

/* feat-audit 2 (hub ruling 11-28): a bookmark below a page's top says where it opens, in the list as in the popover. */
describe('BookmarkRow: where a bookmark opens', () => {
  it('a place half-way down a letter shows its Opens at line, and the date stays whole', () => {
    globalThis.relativeDate = () => '1 min ago';
    globalThis._bookmarkSourceLabel = () => 'The Wide Path';
    const { container } = render(<BookmarkRow bkm={{ id: 'b', hlKey: 'letter:x:4', label: 'The Wide Path', text: 'In the beginning was the Word and the Word was with God', created: 1, updated: 1 }} />);
    const opens = container.querySelector('.ui-row-meta .bkm-row-opens');
    expect(opens && opens.textContent).toBe('Opens at \u201cIn the beginning was the Word and the\u2026\u201d');
    expect(container.querySelector('.ui-row-meta').textContent).toMatch(/1\u00a0min\u00a0ago$/);
  });
  it('a bookmark at a page\'s top has no such line', () => {
    globalThis.relativeDate = () => '1 min ago';
    globalThis._bookmarkSourceLabel = () => 'The Wide Path';
    const { container } = render(<BookmarkRow bkm={{ id: 'b', hlKey: 'letter:x', label: 'The Wide Path', created: 1, updated: 1 }} />);
    expect(container.querySelector('.bkm-row-opens')).toBeNull();
  });
});
