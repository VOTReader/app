/* ═══════════════════════════════════════════════════════════════════════
   ScripturesHome — the Bible's own page. Cluster D (bundle-d.js)
   ═══════════════════════════════════════════════════════════════════════
   Its hero like every other place's (the translation is picked there), the
   chapter the reader left open, then every book of one testament under its
   group's name: any book is one tap, two across the testaments. Until 12-22
   this was a switch between groups (a tap more to every book) and one long
   list of 66; settings.scriptureLayout chose, and is no longer read.

   The testament on show is the one of the chapter last read, until the
   reader picks the other; it holds while the app runs, and in the tab over a
   reload until he goes Home (utils/tab-view.js).
   ═══════════════════════════════════════════════════════════════════════ */

import { TranslationPill } from '../components/TranslationPill.jsx';
import { ContentsHero, Segmented } from '../components/UiParts.jsx';
import { PlaceContinue } from '../components/PlaceContinue.jsx';
import { BarAction } from '../components/RootNav.jsx';
import { keepView, viewOf } from '../../utils/tab-view.js';

/** @type {'ot' | 'nt' | null} the reader's own pick */
let picked = null;
/** For tests. */
export function forgetTestament() { picked = null; }

/** The pick this tab was left on. @returns {'ot' | 'nt' | null} */
const keptHalf = () => { const v = viewOf('scriptures-home'); return v && (v.half === 'ot' || v.half === 'nt') ? v.half : null; };

/** The groups as the page shows them: a group of one book (Acts, Revelation) stands with the one before it, under both names,
 * so no book hangs alone with a gap over it. @param {any[]} groups */
const shownGroups = (groups) => groups.reduce((out, g) => {
  const before = out[out.length - 1];
  if (g.books.length === 1 && before) out[out.length - 1] = { ...before, label: before.label + ' & ' + g.label, books: [...before.books, ...g.books] };
  else out.push(g);
  return out;
}, /** @type {any[]} */ ([]));

/** The testament a book is in. @param {any} bookId @returns {'ot' | 'nt'} */
const testamentOf = (bookId) => (SCRIPTURE_GENRES.nt.some((g) => g.books.some((b) => b.id === bookId)) ? 'nt' : 'ot');

/**
 * @param {{ onSelect: (id: string, clearGenre?: boolean) => void, onBack: () => void, onSearch?: () => void, translation?: string,
 *   onTranslation?: (id: string) => void, history?: any[] | null, onContinue?: (entry: any) => void, group?: string | null }} props
 *   history: null with History switched off; group: the group a tab from before 12-22 was left on
 */
export function ScripturesHome({ onSelect, onBack, onSearch, translation, onTranslation, history = null, onContinue, group = null }) {
  // Q8: pre-trigger the Bible corpus load when this screen mounts so the
  // user's likely next action (tap a book) doesn't pay the full ~7 MB
  // download wait. Every book answers at once, loaded or not: onSelect opens
  // the "Loading Bible…" view until the text lands.
  React.useEffect(() => {
    if (typeof window.__loadBibleCorpus === 'function') {
      window.__loadBibleCorpus().catch((e) => console.warn('Bible corpus pre-load failed', e));
    }
    // (s22.2: the Matthew Study Bible loads when it is opened, from plain Matthew's "Read with study notes" or
    // Studies; this screen no longer offers it, so it no longer downloads it on every visit.)
  }, []);

  const last = Array.isArray(history) ? history.find((e) => e && e.type === 'chapter' && e.bookId) : null;
  const [half, setHalf] = React.useState(() => (group ? (SCRIPTURE_GENRES.nt.some((g) => g.id === group) ? 'nt' : 'ot')
    : keptHalf() || picked || (last ? testamentOf(last.bookId) : 'ot')));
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
        <div className="book-groups">
          {shownGroups(SCRIPTURE_GENRES[half]).map((g) => (
            <section key={g.id} aria-label={g.label}>
              <h2 className="ui-eyebrow">{g.label}</h2>
              <div className="book-grid">
                {g.books.map((b) => <button key={b.id} type="button" className="book-cell" onClick={() => onSelect(b.id, true)}>{b.title}</button>)}
              </div>
            </section>
          ))}
        </div>
      </div>
    </ScreenLayout>
  );
}
