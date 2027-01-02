# App map

```text
READ      The Volumes › book › letter   The Bible › book › chapter   Answers › group › topic   Studies › study › part   Scripture Web   The Garden
LISTEN    The Volumes › book   The Bible › voice › book   Studies › study   Songs › list › song   Saved   Downloads
YOURS     Reading plans › plan › reading   Progress   Notes   Highlights   Bookmarks   Journal › entry   Links   History
ANYWHERE  Search   Tabs   Quick settings   Settings   Send feedback   the player
```

What a reader can do in them: `docs/FEATURE-MAP.md`. How they look: `npm run pictures`.

## Places

In the order the screen shows them; one step in is one tap further. `*` is a reading page.
An address follows `https://votreader.github.io/app`. Files are in `src/ui/`, each name once.

```text
PLACE                                ADDRESS                   SCREEN ID                  FILE

READ                                 /                         home                       HomeScreen
  The Volumes of Truth               /volumes                  volumes-home               VolumesHome
    a book                           /volume-two               see Books                  VolumeLetterIndex
      a letter *                     /the-seventh-day          see Books                  LetterView
      an entry *                     /wtlb-introduction        see Books                  WtlbEntryView
      A Return to The Garden *       /garden                   garden-door                GardenDoor
  The Bible                          /bible                    scriptures-home            ScripturesHome
    a book                           /genesis                  bible-idx                  ChapterIndex
      a chapter *                    /john-3  /john-3#16       bible-ch                   BibleChapterView
  Answers Only God Can Give          /answers                  answers-home               AnswersHome
    a group of topics                /answers-1                answers-group              AnswersShelf
      a topic *                      /wtlb-regarding-creation  answers-entry              WtlbEntryView, AnswersTopic
    Charts and videos                /answers-media            answers-media              AnswersMedia
    Saved answers                    /answers-saved            answers-saved              AnswersSaved
  Studies                            /studies                  studies-home               StudiesHome
    a study                          /purity                   bible-study-index          BibleStudyIndex
      a part *                       /purity-ch2               bible-study-chapter        BibleStudyChapterView
    Matthew Study Bible              /matthew-study-bible      matthew-idx                ChapterIndex
      a chapter *                    /study-matthew-5          matthew-ch                 MatthewChapterView
  Scripture Web, My Web              /scripture-web            scripture-web              ScriptureWebScreen
  The Garden                         /garden-7                 garden-view                GardenView

LISTEN                               /listen                   audio-library              AudioLibraryScreen
  The Volumes of Truth               /listen-volumes           audio-library-volumes      AudioVolumesScreen
    a book's recordings              /listen-two               audio-library-collection   AudioCollectionScreen
  The Bible                          /listen-bible             audio-library-bible        AudioBibleScreen
    one voice's books                /listen-bible-brm-kjv     audio-library-collection   AudioCollectionScreen
  Studies                            /listen-studies           audio-library-studies      AudioStudiesScreen
    a study's recordings             /listen-study-purity      audio-library-collection   AudioCollectionScreen
  Songs of The Volumes of Truth      /songs                    audio-library-songs        AudioSongsScreen, SongsFront
    a list, People, Your songs       /songs?songs=…            audio-library-songs        SongsList
    Letters read with music          /songs                    audio-library-songs        ReadWithMusic
    Download songs                   /songs                    audio-library-songs        SongsDownload
  Saved                              /listen-saved             audio-library-saved        AudioSavedScreen
  Downloads                          /listen-offline           audio-library-offline      AudioOfflineScreen, DownloadChooser

YOURS                                /yours                    library                    LibraryScreen
  Reading plans                      /plans                    reading-plans              PlansScreen
    New plan, Change                 /plans                    reading-plans              PlanPick, PlanChange
    a plan                           /plans                    reading-plans              PlanPage
      All days                       /plans                    reading-plans              PlanDays
      reading in the plan *          the page's own            the page's own             PlanMode, DayStrip
        the day's end                /plans                    plan-end                   PlanMode
  Progress                           /progress                 my-progress                MyProgressScreen
  Notes, Notebooks                   /notes                    notes-index                NotesIndexScreen
  Highlights                         /highlights               highlights-index           HighlightsScreen
  Bookmarks                          /bookmarks                bookmarks-index            BookmarksScreen
  Journal                            /journal                  journal-home               JournalHubScreen
    an entry                         /journal                  journal-viewer             JournalViewerScreen
      writing it                     /journal                  journal-editor             JournalEditorScreen
  Links                              /links                    links-index                LinksScreen
  History                            /history                  history                    HistoryScreen

ANYWHERE
  Search             the magnifier   /search                   search                     SearchScreen
  Tabs               the number      -                         -                          TabSwitcher
  Quick settings     the gear        -                         -                          GearMenu, QuickSettings
  Settings           the gear, ⋯     /settings                 settings                   SettingsScreen
    Appearance · Reading › Auto-scroll · Listening · Search, tabs and history · Sharing · The Garden
    Your data · Reading progress · Show me around · What you can do · Install VOTReader
  Send feedback      the gear, ⋯     /feedback                 write                      WriteScreen
  About, What's new  Settings        /about                    about                      AboutScreen
  Welcome            first opening   /about                    about                      AboutScreen
  the player bar     while it plays  -                         -                          AudioPlayerBar
    the player                       -                         -                          AudioManagerSheet, PlayerSheets
    a song's page                    -                         -                          SongPlayer
```

## On a reading page

```text
BAR          ‹ back   Read tab   Search   Bookmark   Tabs   ⋯                              LibraryNav
HEAD         the line over the title, to the contents                                     HeroPlace
             Listen, Hear it sung                                                         AudioPlayButton, LetterSongs
END          Mark as read › Footnotes › In your journal › Related Topics › Songs from     ReadingEndRow, FootnoteListSection,
             this letter › On the website › Previous, Next › Letters that cite it         JournalHere, RelatedGroups, LetterSongs,
                                                                                          EndNav, ChapterLetters

OPENS OVER IT                        BY
  the menu                           ⋯                                                    MoreMenu
    Find in this letter              ⋯                                                    FindInUnit
    Auto-scroll                      ⋯                                                    AutoScrollControl
    Full screen                      ⋯, a double tap                                      hooks/use-fullscreen-gesture.js
    Bible translation                ⋯, the name on The Bible                             TranslationSheet
  the words' menu                    select words, tap a verse                            SelectionToolbar
    a note, its notebook             Note                                                 NoteSheet, NotebookPickerSheet
    Link to…                         Link                                                 LinkPicker
    Related verses, Compare,         a verse's own buttons                                VerseSheet
      Letters and studies, Greek
  a highlight                        tap it                                               AnnotationActionChip
  a note                             tap its sign                                         NoteSheet, MultiNotePopover
  Links here                         tap the link's sign                                  LinkSidebar
  a footnote                         tap its number, or a cite                            NoteCard
  a bookmark                         the bar's bookmark, once set                         BookmarkPopover
  another chapter, another book      tap a chapter's title                                ChapterPicker
  On this page                       Contents, in Answers; 1 of 25, in a study            AnswersContents, ProphecyGroup
  Study notes                        the switch under a Matthew chapter's title           ModeToggle
```

## Books

```text
BOOK                                 ADDRESS                CONTENTS            READING PAGE        volKey
Volume One                           /volume-one            vot-one-index       vot-one-letter      one
Volume Two                           /volume-two            vot-index           vot-letter          two
Volume Three … Seven                 /volume-three …        vot-three-index …   vot-three-letter …  three …
The Lord's Rebuke                    /lords-rebuke          vot-rebuke-index    vot-rebuke-letter   rebuke
Words To Live By: Part One           /words-to-live-by-1    wtlb-one-index      wtlb-one-entry      wtlb1
Words To Live By: Part Two           /words-to-live-by-2    wtlb-two-index      wtlb-two-entry      wtlb2
The Blessed                          /the-blessed           blessed-index       blessed-entry       blessed
Letters to The Lord's Little Flock   /little-flock          vot-flock-index     vot-flock-letter    flock
Letters from Timothy                 /letters-timothy       vot-timothy-index   vot-timothy-letter  timothy
Regarding The Holy Days              /holy-days             holy-days-index     holy-days-entry     holydays
```

## Where a place is wired in

```text
what its screen id draws             src/ui/screen-routes.jsx
its address                          src/utils/page-names.js
its bottom tab, and whether the      src/utils/app-sections.js
  bottom tabs show on it
its name, in Tabs and on ‹           src/utils/tabs.js                       describeTab
the way there                        src/hooks/use-nav.js
the way back                         src/hooks/use-android-back.js           BACK_BY_SCREEN
found by Search                      src/ui/screens/search-places.js
found in Settings                    src/ui/screens/SettingsScreen.jsx       ELSEWHERE
the page before and after it         src/utils/reading-order.js
these maps                           its row here, and in docs/FEATURE-MAP.md
```
