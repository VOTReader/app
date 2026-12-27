/* ═══════════════════════════════════════════════════════════════════════
   ScripturesHome — the Bible's own page. Cluster D (bundle-d.js)
   ═══════════════════════════════════════════════════════════════════════
   Its hero like every other place's (the translation is picked there), the
   chapter the reader left open, then every book of one testament under its
   group's name: any book is one tap, two across the testaments. Until 12-22
   this was a switch between groups (a tap more to every book) and one long
   list of 66.

   The testament on show is the one of the chapter last read, until the
   reader picks the other; it holds while the app runs, and in the tab over a
   reload until he goes Home (utils/tab-view.js).
   ═══════════════════════════════════════════════════════════════════════ */

import { TranslationPill } from '../components/TranslationPill.jsx';
import { ContentsHero, Segmented } from '../components/UiParts.jsx';
import { PlaceContinue } from '../components/PlaceContinue.jsx';
import { studyBibleOf } from '../components/HistoryEntryCard.jsx';
import { BookGroups, testamentOf } from '../components/ChapterPicker.jsx';
import { BarAction } from '../components/RootNav.jsx';
import { BgDrawContext } from '../components/bg-draw.js';
import { keepView, viewOf } from '../../utils/tab-view.js';

/** @type {'ot' | 'nt' | null} the reader's own pick */
let picked = null;
/** For tests. */
export function forgetTestament() { picked = null; }

/** The pick this tab was left on. @param {any} drawn BgDrawContext's value @returns {'ot' | 'nt' | null} */
const keptHalf = (drawn) => { const v = viewOf('scriptures-home', drawn); return v && (v.half === 'ot' || v.half === 'nt') ? v.half : null; };

/**
 * @param {{ onSelect: (id: string, clearGenre?: boolean) => void, onBack: () => void, onSearch?: () => void, translation?: string,
 *   onTranslation?: (id: string) => void, history?: any[] | null, onContinue?: (entry: any) => void, group?: string | null }} props
 *   history: null with History switched off; group: the group a tab from before 12-22 was left on
 */
export function ScripturesHome({ onSelect, onBack, onSearch, translation, onTranslation, history = null, onContinue, group = null }) {
  // Q8: pre-trigger the Bible corpus load when this screen mounts so the
  // user's likely next action (tap a book) doesn't pay the full ~7 MB
  // download wait. Every book answers at once, loaded or not: onSelect opens
  // the "Loading the Bible…" view until the text lands.
  React.useEffect(() => {
    if (typeof window.__loadBibleCorpus === 'function') {
      window.__loadBibleCorpus().catch((e) => console.warn('Bible corpus pre-load failed', e));
    }
    // (s22.2: the Matthew Study Bible loads when it is opened, from plain Matthew's "Read with study notes" or
    // Studies; this screen no longer offers it, so it no longer downloads it on every visit.)
  }, []);

  const drawn = React.useContext(BgDrawContext);
  // The Bible's own last chapter, the one Continue names; the Matthew Study Bible's (Studies', PlaceContinue) only where there is none.
  const read = Array.isArray(history) ? history.filter((e) => e && e.type === 'chapter' && e.bookId) : [];
  const last = read.find((e) => !studyBibleOf(e)) || read[0];
  const [half, setHalf] = React.useState(() => keptHalf(drawn) || (group ? (SCRIPTURE_GENRES.nt.some((g) => g.id === group) ? 'nt' : 'ot')
    : picked || (last ? testamentOf(last.bookId) : 'ot')));
  /** @param {any} id */
  const pick = (id) => { picked = id; keepView('scriptures-home', { half: id }); setHalf(id); };
  const canPick = typeof onTranslation === 'function'
    && typeof TRANSLATION_OPTIONS !== 'undefined' && Array.isArray(TRANSLATION_OPTIONS) && TRANSLATION_OPTIONS.length > 1;

  return (
    <ScreenLayout utility={{ title: '', heroTitle: 'The Bible', onBack, backLabel: 'Back to Read',
      actions: [onSearch ? <BarAction key="s" icon="search" label="Search" onClick={onSearch} /> : null] }}>
      <div className="sty bible-home">
        <ContentsHero label="Holy Scripture" title="The Bible" line="Genesis to Revelation">
          <div className="hero-play-row"><TranslationPill translation={translation} onTranslation={canPick ? onTranslation : null} /></div>
        </ContentsHero>
        <PlaceContinue place="bible" history={history} onOpen={onContinue} />
        <Segmented label="Testament" options={[{ id: 'ot', label: 'Old Testament' }, { id: 'nt', label: 'New Testament' }]} value={half} onChange={pick} />
        <BookGroups half={half} onPick={(id) => onSelect(id, true)} />
      </div>
    </ScreenLayout>
  );
}
