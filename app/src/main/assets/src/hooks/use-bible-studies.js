/* ═══════════════════════════════════════════════════════════════════════
   useBibleStudies — Bible Studies domain (P7d)
   ═══════════════════════════════════════════════════════════════════════
   Global-scope module. Bundled into dist/bundle-b.js.

   ## TDZ-BLOCKER PRIORITY ##

   This hook exists for a structural reason as much as a code-organization
   one: before P7d, getStudyById / getStudyChapter were const arrow helpers
   defined ~line 755 in App(). Any hook that needed them as PARAMS had to
   be CALLED AFTER that line — useAndroidBack (P6l), useNavHistoryTracking
   (P7a), and useSearch (P7c) all sit below the Bible Studies block for
   exactly this reason. Each one inherits the call-site-ordering
   constraint.

   Once those helpers are hook RETURNS (this file), the constraint lifts.
   useBibleStudies can be called very early in App() (right after the
   AppShell-level hooks); downstream hooks can then move up freely.
   Same principle as typing CachedStore before individual stores in Q4 —
   clear the structural blocker first, downstream work parallelizes.

   The "move downstream hooks up" reorganization is intentionally NOT
   done in P7d — that would mix two refactors. P7d extracts only; the
   freedom-to-move is the dividend that subsequent extractions can spend.

   ## OWNS ##

   - STUDIES                  Result of _studies() (cross-bundle global)
                              — the array of all Bible Letter Studies.

   ## OWNED HELPERS (pure data / lookup) ##

   - getStudyById(id)         → study | null. STUDIES.find by id.
   - getStudyChapter(study,   → chapter | null. study.chapters.find by id.
                      chId)
   - studyReadKey(slug)       → `bible-study-${slug}` formatted read-key.
                              Used both internally AND by 5 render-tree
                              consumers (last-read lookups, isRead, etc.)
                              so it's returned.
   What comes before and after a study is the reading order's to say (utils/reading-order.js).

   ## OWNED HELPERS (side-effects — call nav setters) ##

   - selectStudy(id)          Smart router: single-chapter / singlePage
                              studies go directly to bible-study-chapter
                              (with chapter pre-selected); multi-chapter
                              go to bible-study-index. Sets studyId,
                              optionally studyChapterId, activeReadKey,
                              and screen. Early-returns on locked /
                              empty / unknown.
   - selectStudyChapter(sid,  Direct chapter selection. Sets studyId,
                       chId)  studyChapterId, activeReadKey, screen.
                              Early-returns when study not found.

   ## DOES NOT OWN ##

   - The render of StudiesHome / BibleStudyIndex / BibleStudyChapter
     components — those live in ui/screens/. This hook returns the data
     + handlers they consume as props.
   - The nav state itself (studyId, studyChapterId) — those are tabFields
     owned by useTabs; this hook receives the setters as PARAMS.
   - The last-read coordination (setLastReadChapters) — owned by App() as
     a useState; passed as PARAM.

   ## PARAMS (single object, flat) ##

   - setScreen                            Standard nav setter.
   - setStudyId, setStudyChapterId        Study-specific nav setters.
   - setActiveReadKey                     From useReadingDwell — sets the
                                          dwell-timer's active key + a
                                          last-read commit callback.
   - setLastReadChapters                  App() useState — the
                                          per-collection chapter cursor
                                          map. selectStudy and
                                          selectStudyChapter write it.

   ## RETURNS ##

   {
     getStudyById, getStudyChapter, studyReadKey,
     selectStudy, selectStudyChapter,
   }

   ## READS FROM GLOBAL SCOPE (cross-bundle) ##

   - _studies()    Function returning the (lazy-loaded) Bible Studies
                   array. Bundled in cluster A.
   ═══════════════════════════════════════════════════════════════════════ */

/**
 * Bible Studies domain hook. Owns the STUDIES data + the lookup / nav
 * helpers around it. Defining these as a hook (rather
 * than const arrows in App()) lifts the TDZ ordering constraint that
 * previously forced useAndroidBack / useNavHistoryTracking / useSearch
 * to sit below the Bible Studies block — the structural blocker that
 * made this the priority extraction.
 *
 * @param {{
 *   setScreen: (v: any) => void,
 *   setStudyId: (v: any) => void,
 *   setStudyChapterId: (v: any) => void,
 *   setActiveReadKey: (key: string, commitFn?: (() => void) | null) => void,
 *   setLastReadChapters: (updater: (prev: any) => any) => void
 * }} args
 * @returns {{
 *   getStudyById: (id: string) => any,
 *   getStudyChapter: (study: any, chId: string) => any,
 *   studyReadKey: (slug: string) => string,
 *   selectStudy: (id: string) => void,
 *   selectStudyChapter: (sid: string, chId: string) => void
 * }}
 */
import { _studies } from '../data/scripture-resolution.js';

export function useBibleStudies({
  setScreen, setStudyId, setStudyChapterId,
  setActiveReadKey, setLastReadChapters,
}) {
  // ── Data ──────────────────────────────────────────────────────────────
  const STUDIES = _studies();
  const studyReadKey = (slug) => `bible-study-${slug}`;

  // ── Pure lookups ──────────────────────────────────────────────────────
  const getStudyById = (id) => STUDIES.find((s) => s.id === id) || null;
  const getStudyChapter = (study, chId) =>
    study && study.chapters ? study.chapters.find((c) => c.id === chId) : null;

  // ── selectStudy: smart single-vs-multi-chapter router ────────────────
  const selectStudy = (id) => {
    const study = getStudyById(id);
    if (!study || study.locked || !study.chapters?.length) return;
    setStudyId(id);
    if (study.chapters.length === 1 || study.singlePage) {
      const ch = study.chapters[0];
      setStudyChapterId(ch.id);
      setActiveReadKey(studyReadKey(study.slug), () => setLastReadChapters((prev) => ({ ...prev, [studyReadKey(study.slug)]: ch.id })));
      setScreen('bible-study-chapter');
    } else {
      setStudyChapterId(null);
      setActiveReadKey(studyReadKey(study.slug));
      setScreen('bible-study-index');
    }
  };

  // ── selectStudyChapter: direct chapter selection ─────────────────────
  const selectStudyChapter = (sid, chId) => {
    const study = getStudyById(sid);
    if (!study) return;
    setStudyId(sid);
    setStudyChapterId(chId);
    setActiveReadKey(studyReadKey(study.slug), () => setLastReadChapters((prev) => ({ ...prev, [studyReadKey(study.slug)]: chId })));
    setScreen('bible-study-chapter');
  };

  return {
    getStudyById, getStudyChapter, studyReadKey,
    selectStudy, selectStudyChapter,
  };
}
