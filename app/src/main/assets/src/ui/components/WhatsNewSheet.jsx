/* ═══════════════════════════════════════════════════════════════════════
   WhatsNewSheet — Cluster D (esbuild bundle-d.js)
   ═══════════════════════════════════════════════════════════════════════
   up1 (Corbin 2026-10-23): the plain list behind "Updated · What's new".
   Opened by the update toast (utils/update-toast.js) with what this release
   changed, and by Settings > Your Data's "What's new" row with the newest
   changes; both through the window event OPEN_EVENT (utils/whats-new.js),
   so bundle-b never imports this. Mounted once in AppShellSheets. The look is
   the footnote sheet's: the same sheet, handle and gold heading. */

import { inertAttr } from '../../utils/inert-attr.js';
import { OPEN_EVENT, byDay } from '../../utils/whats-new.js';
import { navOfPlace, placeName, readingOrder } from '../../utils/reading-order.js';
import { EmptyState, ListRow } from './UiParts.jsx';
import { SourceRow, VersionLine } from './about-parts.jsx';
import { WordLink } from './WrittenRefs.jsx';
import { TOUR_LENGTH } from '../../utils/tour-steps.js';

/** The letters and topics by title, as a line says them: “Amplified”. @returns {Map<string, any>} */
function titled() {
  const pages = new Map();
  for (const p of readingOrder()) {
    if (p.kind !== 'letter') continue;
    const name = '“' + placeName(p).title + '”';
    if (!pages.has(name)) pages.set(name, p);   // a letter comes before a topic of its name
  }
  return pages;
}

/** A line of the list; a letter or topic it names opens. @param {{ text: string, pages: Map<string, any>, onOpen: (to: any) => void }} props */
function Line({ text, pages, onOpen }) {
  return text.split(/(“[^”]+”)/).map((words, i) => {
    const to = i % 2 ? navOfPlace(pages.get(words) || null) : null;
    return to ? <WordLink key={i} onGo={() => onOpen({ type: 'letter', screen: to.screen, letterId: to.letterId })}>{words}</WordLink> : words;
  });
}

/** @param {{ onNavigate: (endpoint: any) => void }} props */
export function WhatsNewSheet({ onNavigate }) {
  const [items, setItems] = React.useState(/** @type {{ t: number, text: string }[] | null} */ (null));
  const isOpen = items != null;
  // Fix list #21: the notes could not be read (offline, file missing), which is not "nothing new".
  const [failed, setFailed] = React.useState(false);
  const rail = useRailMode();
  const trapRef = useFocusTrap(isOpen, { modal: !rail });
  React.useEffect(() => {
    const open = (/** @type {any} */ e) => {
      setFailed(!!(e && e.detail && e.detail.failed));
      setItems(Array.isArray(e && e.detail && e.detail.items) ? e.detail.items : []);
    };
    window.addEventListener(OPEN_EVENT, open);
    return () => window.removeEventListener(OPEN_EVENT, open);
  }, []);
  const close = () => setItems(null);
  // WS3 settings (ab-new): Back and Escape close the sheet first, not the screen under it (the modal-registry global).
  useModalRegistry({ id: 'whats-new-sheet', dismiss: close, active: isOpen });
  const pages = React.useMemo(() => (isOpen ? titled() : new Map()), [isOpen]);
  if (!isOpen) return null;   // nothing in the page until it is asked for
  const days = byDay(items);
  return ReactDOM.createPortal(
    <>
      {!rail && <div className={`fn-sheet-backdrop${isOpen ? ' open' : ''}`} aria-hidden="true" onClick={isOpen ? close : undefined} />}
      <div className={`fn-sheet whats-new-sheet${isOpen ? ' open' : ''}${rail ? ' rail' : ''}`} ref={trapRef} role="dialog"
        aria-modal={!rail && isOpen ? 'true' : undefined} aria-hidden={!isOpen} {...inertAttr(!isOpen)} aria-label="What's new">
        <SheetHandle onClose={close} />
        <div className="ui-sheet-head"><h2 className="ui-sheet-title">What&rsquo;s new</h2><VersionLine /></div>
        {/* WS3 settings (ab-new): an empty list still leads somewhere. */}
        {!days.length && (
          <div className="ws3-new-empty">
            {failed
              ? <EmptyState icon="spark" title="Couldn’t load the list" text="Check your connection, then open What’s new again." />
              : <EmptyState icon="spark" title="Nothing new yet" />}
            <div className="ui-group is-inset">
              {typeof TourController !== 'undefined' ? (
                <ListRow noLead title="Show me around" meta={TOUR_LENGTH} onClick={() => { close(); TourController.start(); }} />
              ) : null}
              <SourceRow />
            </div>
          </div>
        )}
        {days.map((d) => (
          <section key={d.day} className="whats-new-day-group">
            <h3 className="whats-new-day">{d.day}</h3>
            <ul className="whats-new-list">
              {d.items.map((i) => <li key={i.t + ':' + i.text}><Line text={i.text} pages={pages} onOpen={(to) => { close(); onNavigate(to); }} /></li>)}
            </ul>
          </section>
        ))}
      </div>
    </>,
    document.body
  );
}
