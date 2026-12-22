/* ═══════════════════════════════════════════════════════════════════════
   MatthewChapterView — Cluster G (bundle-d since lz1; lazy bundle-g before)
   ═══════════════════════════════════════════════════════════════════════
   The Matthew chapter screen — extracted from the inline `matthew-ch`
   ROUTES entry in app.jsx (Phase 2 P9b). Wraps ChapterView; its ends
   (ch 1's Previous, ch 28's Next included) come from the reading order.
   Composes with ModeToggle.

   Returns null when no chapter is selected.

   Free-variable refs (MATTHEW, ChapterView, ModeToggle)
   resolve from window at call time — same convention as the other 24
   screens in this cluster.
   ═══════════════════════════════════════════════════════════════════════ */

import { MATTHEW_STUDY } from '../../utils/reading-order.js';

export function MatthewChapterView({
  // Identity
  chapter, chapterNum, mode, showStudy,
  // Context
  settings,
  // Streaming audio — the recorded edition chosen in Settings, or null when
  // Bible Audio is off (screen-routes' bibleAudioProp, same prop bible-ch and
  // the chapter indexes take).
  bibleAudio = null,
  // The reader's read-along settings, resolved ONCE in screen-routes
  // (sharedViewProps) so this screen reads the same values every other
  // read-along surface does rather than re-deriving them from `settings`.
  readAlongOn = true, readAlongFollow = true,
  // Focus-hidden state (passed through to ChapterView)
  titleFocusHidden, setTitleFocusHidden,
  // Previous and Next, and those of a chapter under the finger (screen-routes' pageEnds)
  ends, endsFor,
  // State setters
  setMode, setShowStudy,
  // Read progress
  markRead,
  getReadKey,
  // Nav helpers
  goMatthewIdx, goSearch, goSettings, goHistory, goToLetterFromMatthew,
  // Visual + linking
  theme, setTheme, surpriseAnchor,
  backHint, tapThroughBack,
  openLinkSidebar, onNavigateToLink,
  // search200 UX B1: the results back and the tracker switch for a search hit's look
  navBack = null, markAsReadEnabled,
  // TABS3: the route's values for one page (screen-routes pagePropsFor), for a swipe neighbour
  pagePropsFor = null,
}) {
  if (!chapter) return null;
  // TABS3: a swipe neighbour's own ends and mark-as-read (ChapterView's _chPeek), so chapter 1 or 28 under the finger
  // carries the end card it will have.
  const pageFor = (/** @type {any} */ ch) => ({
    ends: endsFor({ kind: 'study', studyId: MATTHEW_STUDY, chapterId: ch.num }),
    ...(pagePropsFor ? pagePropsFor({ bookId: 'matthew', chapterNum: ch.num }) : null),
  });
  return (
    <>
      <ChapterView
        book={MATTHEW} chapter={chapter} mode={mode} showStudy={showStudy} showEchoes={settings.showInlineEchoes !== false}
        bibleAudio={bibleAudio}
        readAlongOn={readAlongOn} readAlongFollow={readAlongFollow}
        showChapterTitle={settings.showChapterTitle !== false}
        titleFocusHidden={titleFocusHidden}
        setTitleFocusHidden={setTitleFocusHidden}
        onIndex={goMatthewIdx}
        ends={ends}
        onMarkRead={(payload) => markRead('matthew', chapterNum, payload)}
        readTrackKey={getReadKey ? getReadKey('matthew', chapterNum) : undefined}
        markAsReadEnabled={markAsReadEnabled === undefined ? settings.markAsRead : markAsReadEnabled}
        pagePropsFor={pageFor}
        onSearch={goSearch}
        onSettings={goSettings}
        onHistory={goHistory}
        theme={theme} onThemeChange={setTheme}
        surpriseAnchor={surpriseAnchor}
        onVotLetterClick={goToLetterFromMatthew}
        backHint={backHint} onTapThroughBack={tapThroughBack} navBack={navBack}
        onLinkOpen={openLinkSidebar}
        onNavigateToLink={onNavigateToLink}
        heroExtra={<ModeToggle mode={mode} onChange={setMode} showStudy={showStudy} onShowStudyChange={setShowStudy} />}
      />
    </>
  );
}
