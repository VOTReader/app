/* ═══════════════════════════════════════════════════════════════════════
   MatthewChapterView — Cluster G (bundle-d since lz1; lazy bundle-g before)
   ═══════════════════════════════════════════════════════════════════════
   The Matthew chapter screen — extracted from the inline `matthew-ch`
   ROUTES entry in app.jsx (Phase 2 P9b). ChapterView over the Matthew
   study, with its ModeToggle. What comes before and after a chapter is the
   reading order's (utils/reading-order.js), as on every page.

   Returns null when no chapter is selected.

   Free-variable refs (MATTHEW, ChapterView, ModeToggle, studyShortTitle)
   resolve from window at call time — same convention as the other 24
   screens in this cluster.
   ═══════════════════════════════════════════════════════════════════════ */

import { StudyNotesMenu } from '../components/ModeToggle.jsx';

export function MatthewChapterView({
  // Identity
  chapter, chapterNum, mode, showStudy,
  settings,
  setMode, setShowStudy,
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
  // Read progress
  markRead,
  getReadKey,
  // Nav helpers
  goMatthewIdx, onPickChapter = null, goSearch, goSettings, goHistory, goToLetterFromMatthew,
  // Visual + linking
  theme, setTheme, surpriseAnchor,
  backHint, tapThroughBack,
  openLinkSidebar, onNavigateToLink, onWriteInJournal,
  // search200 UX B1: the results back and the tracker switch for a search hit's look
  navBack = null, markAsReadEnabled,
}) {
  if (!chapter) return null;
  return (
    <>
      <ChapterView
        book={MATTHEW} chapter={chapter} mode={mode} showStudy={showStudy} showEchoes={settings.showInlineEchoes !== false}
        bibleAudio={bibleAudio}
        readAlongOn={readAlongOn} readAlongFollow={readAlongFollow}
        showChapterTitle={settings.showChapterTitle !== false}
        titleFocusHidden={titleFocusHidden}
        setTitleFocusHidden={setTitleFocusHidden}
        onIndex={goMatthewIdx} onPickChapter={onPickChapter}
        onMarkRead={(payload) => markRead('matthew', chapterNum, payload)}
        readTrackKey={getReadKey ? getReadKey('matthew', chapterNum) : undefined}
        markAsReadEnabled={markAsReadEnabled === undefined ? settings.markAsRead : markAsReadEnabled}
        onSearch={goSearch}
        onSettings={goSettings}
        onHistory={goHistory}
        theme={theme} onThemeChange={setTheme}
        surpriseAnchor={surpriseAnchor}
        onVotLetterClick={goToLetterFromMatthew}
        backHint={backHint} onTapThroughBack={tapThroughBack} navBack={navBack}
        onLinkOpen={openLinkSidebar}
        onNavigateToLink={onNavigateToLink} onWriteInJournal={onWriteInJournal}
        heroExtra={<ModeToggle mode={mode} onChange={setMode} showStudy={showStudy} onShowStudyChange={setShowStudy} />}
      />
      {/* after the chapter, so Find stays first in the menu */}
      <StudyNotesMenu mode={mode} onChange={setMode} showStudy={showStudy} onShowStudyChange={setShowStudy} />
    </>
  );
}
