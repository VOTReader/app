/* ═══════════════════════════════════════════════════════════════════════
   StudiesHome — Cluster G (bundle-d since lz1; lazy bundle-g before)
   ═══════════════════════════════════════════════════════════════════════
   studyCoverage and studyCoverageDetail are bundle-d globals, read at call
   time rather than imported (in lazy bundle-g a bundled copy would have
   shipped twice).

   The list in the UI pass's parts (second studies pass, 2026-11-12): a
   centred hero as Answers has, then one grouped list as The Scriptures of
   Truth has. A row is the study's name, the rest of its title under it, and
   one line of facts: how big it is and whether it can be read along with. */

import { ContentsHero, ListGroup, ListRow, UiButton } from '../components/UiParts.jsx';
import { PlaceContinue } from '../components/PlaceContinue.jsx';
import { BarAction } from '../components/RootNav.jsx';
import { countOf } from '../../utils/download-tree.js';
import { coverageCopy } from '../../utils/audio-coverage.js';
import { studyTitleParts, studyReadingOrder } from '../../utils/study-titles.js';
import { MATTHEW_STUDY, readingSections } from '../../utils/reading-order.js';
import { _matthew } from '../../data/scripture-resolution.js';

/**
 * The studies as the page lists them: in reading order (what Next opens after one is the row under it), the Matthew Study
 * Bible among them. A study whose text has not loaded yet is left out until it has.
 * @param {(id: string) => any} getStudyById @returns {any[]}
 */
export function studiesInOrder(getStudyById) {
  return readingSections().filter((s) => s.part === 'studies').map((s) => (s.id !== MATTHEW_STUDY ? getStudyById(s.id) : {
    id: MATTHEW_STUDY, slug: MATTHEW_STUDY, isMatthewStudy: true,
    title: 'The Volumes of Truth New Testament Study Bible - The Book of Matthew',
    chapters: (_matthew() || {}).chapters || [],
  })).filter(Boolean);
}

export function StudiesHome({ studies, studiesLoading, studiesError, onRetry, onSelectStudy, onBack, onSearch, markAsReadEnabled = false, isStudyChapterRead = null, history = null, onContinue }) {
  // Q8.2: pre-fire the Matthew Study Bible corpus load. By the time the
  // user picks a study from the list, the 618 KB corpus is already
  // downloading in parallel.
  React.useEffect(() => {
    if (typeof window.__loadMatthewCorpus === 'function') {
      window.__loadMatthewCorpus().catch((e) => console.warn('Matthew corpus pre-load failed', e));
    }
  }, []);
  // `studies` is studiesInOrder's list, the Matthew Study Bible in it.
  // studiesLoading is true while bible-studies.js is fetched the first time.
  const list = studies || [];

  /** How big the study is, in the words its row uses. */
  const sizeOf = (s) => {
    const chCount = s.chapters ? s.chapters.length : 0;
    const displayCount = s.parts ? s.parts.length : chCount;
    if (s.isMatthewStudy) return countOf(chCount, 'chapter') + ' · Inline commentary';
    if (s.singlePage) return 'Reference';
    return displayCount > 0 ? countOf(displayCount, 'part') : 'Not ready yet';
  };

  /* Hub order 2026-09-22: the row says whether it can be read along with
     BEFORE the tap. 52 study chapters have no recording at all (align's
     census), which nothing on the way in used to admit. The word carries the
     sentence behind it in its title. A locked study promises nothing yet. */
  /* intuit-fix #40: a started study says how far the reader has got, "N of M read", where its size went, counted over
     the order its own page counts (studyReadingOrder); nothing while Mark as read is off or nothing is read yet. */
  const progressOf = (s) => {
    if (!markAsReadEnabled || typeof isStudyChapterRead !== 'function') return null;
    const order = studyReadingOrder(s);
    const n = order.filter((ch) => isStudyChapterRead(s, ch)).length;
    return n > 0 ? n + ' of ' + order.length + ' read' : null;
  };

  const factsOf = (s) => {
    if (s.locked) return 'Not ready yet';
    const coverage = studyCoverage(s);
    const copy = coverageCopy(coverage.state);
    const detail = studyCoverageDetail(coverage, s.parts ? 'chapters' : 'parts');
    // Half-baked 10 (main e6a9d2638): plain words. intuit-fix #65: one audio phrase, every recorded row starts "Listen":
    // "Listen along" (all of it, words light), "Listen to 14 of 16 parts" (part of it), "Listen" (recorded, untimed);
    // no recording stays "Text only" (hub 09-22: the row admits it before the tap). The title keeps the sentence.
    const label = coverage.state === 'no-recording' ? 'Text only' : detail ? 'Listen to ' + detail
      : coverage.state === 'listening-only' ? 'Listen' : 'Listen along';
    return <>{progressOf(s) || sizeOf(s)}{' · '}<span className="sty-cov" title={copy.title}>{label}</span></>;
  };

  return (
    // The utility bar as Volumes has (rule 11): Back, Search, Tabs; the hero names the page, so the bar title is blank.
    <ScreenLayout utility={{
      title: '', heroTitle: 'Studies', onBack, backLabel: 'Back to Read',
      actions: [onSearch ? <BarAction key="s" icon="search" label="Search" onClick={onSearch} /> : null],
    }}>
      <div className="sty">
        {/* intuit-fix #65: plain words, no slashes or "VOT" */}
        <ContentsHero label="In-Depth Bible Studies" title="Studies" line="Studies of the Bible and the Letters, and the Matthew Study Bible" />
        <PlaceContinue place="studies" history={history} onOpen={onContinue} />
        {list.length === 0 && studiesLoading && (
          <div className="sty-note" role="status">Loading the studies…</div>
        )}
        {list.length === 0 && !studiesLoading && !studiesError && (
          <div className="sty-note">The Letter Studies aren’t ready yet.</div>
        )}
        {list.length > 0 && (
          <ListGroup label="All studies">
            {list.map((s) => {
              const t = studyTitleParts(s.title, s.subtitle);
              return (
                <ListRow key={s.id} noLead className="sty-row"
                  title={<>{t.head}{t.tail ? <span className="sty-sub">{t.tail}</span> : null}</>}
                  meta={factsOf(s)}
                  onClick={s.locked ? undefined : () => onSelectStudy(s.slug || s.id)} />
              );
            })}
          </ListGroup>
        )}
        {studiesError && !studiesLoading && (
          <div className="sty-note">
            <div role="alert">{list.length === 0 ? "Couldn’t load the studies." : "Some studies couldn’t load."}</div>
            <UiButton onClick={onRetry}>Try again</UiButton>
          </div>
        )}
      </div>
    </ScreenLayout>
  );
}
