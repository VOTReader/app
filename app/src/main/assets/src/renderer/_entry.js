/* ═══════════════════════════════════════════════════════════════════════
   bundle-c: the marks in the text (highlights, note signs, links, bookmarks)
   ═══════════════════════════════════════════════════════════════════════
   The esbuild entry of dist/bundle-c.js. The reading screens in bundle-d read
   these by bare name; it loads between bundle-b and bundle-d.
   ═══════════════════════════════════════════════════════════════════════ */

import { applyDOMLinks } from './dom-links.js';
import { applyDOMBookmarks } from './dom-bookmarks.js';
import {
  snapRangeToWords,
  snapSelectionRange,
  HighlightableText,
  applyNoteIcons,
  applyActiveNoteState,
  applyDOMHighlights,
  StaticSubtree,
} from './annotation-engine.jsx';

Object.assign(window, {
  applyDOMLinks,
  applyDOMBookmarks,
  snapRangeToWords,
  snapSelectionRange,
  HighlightableText,
  applyNoteIcons,
  applyActiveNoteState,
  applyDOMHighlights,
  StaticSubtree,
});
