// @ts-nocheck
// Fix list #20: a bookmark's place line was cut with an ellipsis, so its date read "2 …".
import { describe, it, expect, afterEach } from 'vitest';
import { render, cleanup } from '@testing-library/react';
import { BookmarkRow } from './BookmarksScreen.jsx';

afterEach(() => { cleanup(); delete globalThis.relativeDate; delete globalThis._bookmarkSourceLabel; });

describe('BookmarkRow meta keeps the date whole', () => {
  it('cuts the place, never the date', () => {
    globalThis.relativeDate = () => '2 days ago';
    globalThis._bookmarkSourceLabel = () => 'Psalm 23';
    const { container } = render(<BookmarkRow bkm={{ id: 'b', hlKey: 'bible:psalms:23:1', label: 'Still waters', created: 1, updated: 1 }} />);
    const keep = container.querySelector('.ui-row-meta .ui-meta-keep');
    expect(keep && keep.textContent).toMatch(/2 days ago$/);
    expect(container.querySelector('.ui-row-meta .ui-meta-cut')).not.toBeNull();
  });
});

/* feat-audit 2 (hub ruling 11-28): a bookmark below a page's top says where it opens, in the list as in the popover. */
describe('BookmarkRow: where a bookmark opens', () => {
  it('a place half-way down a letter shows its Opens at line, and the date stays whole', () => {
    globalThis.relativeDate = () => '1 min ago';
    globalThis._bookmarkSourceLabel = () => 'The Wide Path';
    const { container } = render(<BookmarkRow bkm={{ id: 'b', hlKey: 'letter:x:4', label: 'The Wide Path', text: 'In the beginning was the Word and the Word was with God', created: 1, updated: 1 }} />);
    const opens = container.querySelector('.ui-row-meta .bkm-row-opens');
    expect(opens && opens.textContent).toBe('Opens at \u201cIn the beginning was the Word and the\u2026\u201d');
    expect(container.querySelector('.ui-row-meta').textContent).toMatch(/1 min ago$/);
  });
  it('a bookmark at a page\'s top has no such line', () => {
    globalThis.relativeDate = () => '1 min ago';
    globalThis._bookmarkSourceLabel = () => 'The Wide Path';
    const { container } = render(<BookmarkRow bkm={{ id: 'b', hlKey: 'letter:x', label: 'The Wide Path', created: 1, updated: 1 }} />);
    expect(container.querySelector('.bkm-row-opens')).toBeNull();
  });
});
