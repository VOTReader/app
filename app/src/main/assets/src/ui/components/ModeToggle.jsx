/* ═══════════════════════════════════════════════════════════════════════
   ModeToggle — Cluster D (esbuild bundle-d.js)
   ═══════════════════════════════════════════════════════════════════════
   The "Study Notes" control on the Matthew Study Bible: PDF | Inline | Off.

   THREE SEGMENTS, ALWAYS ON SCREEN, ONE PRESSED (Corbin, 2026-09-11, via the
   Orchestrator). This used to be one button whose label was the CURRENT mode
   — it read "PDF" while you were in PDF mode and tapping it took you to
   Inline; hidden, it collapsed to a single "Show". On a touch screen there is
   no tooltip to explain that, and the 17:5x audit found it the one either-or
   control in the app that shows one label. Now the control is the same grammar
   the Scripture Web's "Scripture | My web" pair uses: every view is named, the
   pressed one (aria-checked, the gold fill) is where the reader IS, and each
   segment names a VIEW — never an action like Show or Hide — and keeps the glyph
   the old pill drew for it (lines, pen, circle-slash; app.css sizes .mode-btn svg
   and lifts its opacity on the pressed one; aria-hidden, so a screen reader hears the
   label and never an unlabelled image before it). Tapping a view while
   the notes are hidden turns them on in that view; Off hides them; tapping the
   pressed segment does nothing.

   `mode` ('pdf' | 'inline') and `showStudy` are per-tab fields (hooks/use-tabs)
   — the two callbacks write them; this component holds no state of its own.
   ═══════════════════════════════════════════════════════════════════════ */

import { Segmented } from './UiParts.jsx';
import { SelectSheet } from './SelectField.jsx';
import { usePageMenu } from '../../utils/page-menu.js';
import { usePageActive } from '../pager/page-context.js';
import { keepReadersLine } from '../../utils/keep-line.js';
import { studyNamedIn } from '../../utils/study-links.js';

const STUDY_VIEWS = [{ id: 'inline', label: 'In the text' }, { id: 'pdf', label: 'At the end' }, { id: 'off', label: 'Off' }];

/** The view the notes are in, and how to pick another. */
function studyView({ mode, onChange, showStudy, onShowStudyChange }) {
  const isPdf = mode === 'pdf';
  const current = !showStudy ? 'off' : (isPdf ? 'pdf' : 'inline');
  const pick = (/** @type {string} */ next) => {
    if (next === current) return;
    // The verse being read stays where it is while the notes open or close around it.
    keepReadersLine(() => ReactDOM.flushSync(() => {
      if (next === 'off') { onShowStudyChange(false); return; }
      if (!showStudy) onShowStudyChange(true);
      if (next !== (isPdf ? 'pdf' : 'inline')) onChange(next);
    }));
  };
  return { current, pick };
}

/**
 * The same choice from the ⋯ menu, "Study notes, In the text": the switch stands under the chapter's title, and the pill
 * it replaced was in reach all the way down (12-22).
 */
export function StudyNotesMenu(props) {
  const [open, setOpen] = React.useState(false);
  const active = usePageActive();   // the chapters beside it on the strip are drawn too, and offer nothing
  const { current, pick } = studyView(props);
  const now = STUDY_VIEWS.find((v) => v.id === current);
  const sub = now ? now.label : '';
  usePageMenu(React.useMemo(() => (active ? [{ key: 'study-notes', label: 'Study notes', sub, icon: 'note', dialog: true, onSelect: () => setOpen(true) }] : null), [active, sub]));
  return <SelectSheet open={open} onClose={() => setOpen(false)} portal title="Study notes" value={current} options={STUDY_VIEWS} onChange={pick} />;
}

export function ModeToggle(props) {
  const { current, pick } = studyView(props);
  // r-study (W2h): under the title, in words, in the page (it floated over the Scripture as "PDF / Inline / Off").
  return (
    <div className="rd-study-switch">
      <div className="rd-study-label" aria-hidden="true">Study notes</div>
      <Segmented label="Study notes" value={current} onChange={pick}
        options={STUDY_VIEWS} />
    </div>
  );
}

/* ═══════════════════════════════════════════════════════════════
   INLINE NOTES COMPONENT
═══════════════════════════════════════════════════════════════ */
// Commentary cites (non-lookup scripture notes) may embed inline refs like
// "(Matthew 11:14)". Detect Book-Ch:Vs patterns and style them gold.
// `onRef`: they are gold in the class every tappable reference has, and did
// nothing when tapped; handed a way to open one, each is a tap target, as in
// render-text.jsx (reading-flow hunt, 2026-11-04).
// `onStudy`: a study the note names ("See online: ...") is in the app, and opens here (utils/study-links.js).
export function renderCommentaryCite(text, onRef = null, onStudy = null) {
  if (!text) return text;
  const study = onStudy ? studyNamedIn(text) : null;
  if (study) {
    return [
      <React.Fragment key="a">{renderCommentaryCite(text.slice(0, study.from), onRef)}</React.Fragment>,
      <a key="b" className="inline-scrip-ref" href="#" onClick={(e) => { e.preventDefault(); e.stopPropagation(); onStudy(study.at); }}>{study.name}</a>,
      text.slice(study.from + study.name.length),
    ];
  }
  // Matches "Matthew 11:14", "1 John 2:15-17", "Psalm 22:1", "Revelation 21:9, 22:17", etc.
  // The tail takes a range or a comma's verse (or chapter:verse), never the number a
  // following book starts with: the old [-,\s\d]+ read "Ephesians 1:22, 1" and left
  // "Corinthians 12:13" (and dropped ":17" from "21:9, 22:17").
  const rx = /\b((?:[123]\s)?[A-Z][a-z]+(?:\s+[A-Za-z]+)*\s+\d+:\d+(?:\s*[-–]\s*\d+(?::\d+)?|\s*,\s*\d+(?::\d+)?(?!\s*[A-Za-z\d]))*)/g;
  const parts = [];
  let last = 0,m;
  while ((m = rx.exec(text)) !== null) {
    if (m.index > last) parts.push(text.slice(last, m.index));
    const ref = m[0];
    parts.push(onRef
      ? <a key={m.index} className="inline-scrip-ref" href="#" aria-haspopup="dialog" title={ref} onClick={(e) => { e.preventDefault(); e.stopPropagation(); onRef(ref); }}>{ref}</a>
      : <span key={m.index} className="inline-scrip-ref">{ref}</span>);
    last = m.index + m[0].length;
  }
  if (last < text.length) parts.push(text.slice(last));
  return parts.length ? parts : text;
}
