/* A study's chapter, drawn by LetterView. null without an id or when the lookup fails, "Loading…" while the studies
   load. studyShortTitle and
   LetterView are read as globals at call time. */

import { useLazyCorpus } from '../../hooks/use-lazy-corpus.js';

export function BibleStudyChapterView({
  // Identity
  studyId, studyChapterId,
  // Study lookup (from useBibleStudies)
  getStudyById, getStudyChapter, studiesLoading,
  // Tab-state setters (study + Matthew + letter handoff)
  setStudyChapterId, setScreen,
  setFromStudies, setLetterId, setSurpriseAnchor,
  // Read progress (from useReadProgress)
  markRead, unmarkRead, isRead, getReadKey, studyReadKey,
  // Reading position (from useReadingPositionNav)
  prophecyCardStatesRef, saveProphecyCardStates,
  // Study selection
  selectStudyChapter,
  // Nav helpers
  goStudiesHome,
  // A letter link here raises the "Back to" pill. It pushes DIRECTLY: navigateToLink would empty studyId and
  // studyChapterId, which the way back still needs.
  pushFromLetter,
  // Common LetterView bundle (theme/search/history/settings/link/etc.)
  sharedViewProps,
}) {
  // The study's recordings are listed with the letters, a lazy file: reached cold, without it, LetterView would say
  // "no recording" for the ones that ship. Above the early returns: they must not skip it.
  useLazyCorpus('vot');
  if (!studyId || !studyChapterId) return null;
  const study = getStudyById(studyId);
  const ch = getStudyChapter(study, studyChapterId);
  if (!study || !ch) return studiesLoading ? <div className="sc-sheet-loading" style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', height: '60vh' }}>Loading…</div> : null;
  // The letter LetterView expects. What a chapter lacks (audio, video, related topics) comes from its study.
  const c = ch;
  const pick = (/** @type {string} */ field, /** @type {any} */ empty = null) => {
    const own = c[field];
    return (Array.isArray(own) && !own.length ? study[field] || empty : own ?? study[field]) ?? empty;
  };
  const letterShim = {
    id: c.id,
    title: c.title,
    subtitle: c.subtitle || null,
    num: c.num,
    date: null, from: null, spoken: null, forLine: null,
    // A02.10: the Studies list counts a study's units as Parts, or, when it is grouped in parts, as chapters
    unitWord: study.parts ? 'Chapter' : 'Part',
    blocks: c.blocks || [],
    sectionIntro: c.sectionIntro || null,
    footnotes: c.footnotes || {},
    nkjv: c.nkjv || {},
    relatedTopics: pick('relatedTopics', []),
    bibleStudies: pick('bibleStudies', []),
    videos: pick('videos', []),
    channel: false,   // no study's page on the website has the author's channel, which a letter's with a film has
    audioUrl: pick('audioUrl'),
    soundcloudUrl: pick('soundcloudUrl'),
    videoVoiceUrl: pick('videoVoiceUrl'),
    videoVoiceLabel: pick('videoVoiceLabel'),
    videoMusicUrl: pick('videoMusicUrl'),
    addendum: pick('addendum'),
  };

  // Where a link tapped in THIS chapter came from, for the back-pill.
  const pillSource = (destSnapshot) => ({
    sourceScreen: 'bible-study-chapter',
    sourceBookId: null, sourceChapterNum: null, sourceLetterId: null,
    sourceStudyId: studyId, sourceStudyChapterId: studyChapterId,
    sourceLetterTitle: ch.title || study.title,
    sourceVolumeLabel: study.title,
    destSnapshot: destSnapshot,
  });

  const handleLetterClick = (lid, sc) => {
    setFromStudies(true);
    if (pushFromLetter) {
      pushFromLetter(pillSource({ screen: sc, bookId: null, chapterNum: null, letterId: lid, studyId: null, studyChapterId: null }));
    }
    setLetterId(lid);
    setScreen(sc);
  };
  return (
    <LetterView
      {...sharedViewProps}
      letter={letterShim}
      volKey="study"
      studyMode={true}
      volumeLabel={study.title}
      onHome={() => { if (study.chapters.length > 1) { setStudyChapterId(null); setScreen('bible-study-index'); } else { goStudiesHome(); } }}
      onNavigate={(chId) => { setSurpriseAnchor(null); selectStudyChapter(studyId, chId); }}
      onLetterClick={handleLetterClick}
      onMarkRead={(payload) => markRead(studyReadKey(study.slug), studyChapterId, payload)}
      readTrackKey={getReadKey ? getReadKey(studyReadKey(study.slug), studyChapterId) : undefined}
      onUnmark={() => unmarkRead(studyReadKey(study.slug), studyChapterId)}
      isRead={(id) => isRead(studyReadKey(study.slug), id)}
      prophecyCardStatesRef={prophecyCardStatesRef}
      saveProphecyCardStates={saveProphecyCardStates}
    />
  );
}
