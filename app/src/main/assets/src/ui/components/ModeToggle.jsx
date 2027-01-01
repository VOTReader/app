/* "Study Notes" on the Matthew Study Bible: PDF | Inline | Off. Three segments, each a VIEW and never an action, the
   pressed one being where he is. A view tapped while the notes are off turns them on. `mode` ('pdf' | 'inline') and
   `showStudy` are the tab's
   (hooks/use-tabs). */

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

/** The same choice in the ⋯ menu, as the switch stands at the top of the page. */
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
// References inside a commentary note, in gold. `onRef`: each opens its verse, as in render-text.jsx; `onStudy`: a
// study the note names opens here
// (utils/study-links.js).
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
  // "Matthew 11:14", "1 John 2:15-17", "Revelation 21:9, 22:17". The tail takes a range or a comma's verse, never the
  // number the next book starts with ("Ephesians 1:22, 1 Corinthians 12:13").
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
