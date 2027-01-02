# Feature map

What a reader can do, where, and the file that does it. The places themselves: `docs/APP-MAP.md`.

`›` is the next tap. ⋯ is the menu of the page or the row. A file without a folder is in `src/ui/`, one with a folder is under `src/`.

```text
READ
  turn the page                       swipe · the cards at the end · arrow keys             ReaderPager, EndNav
  a footnote, over the page           its number · a cite · Footnotes, at the end           NoteCard, FootnoteListSection
  the whole chapter, and back         a footnote › Read chapter                             NoteParts, BackHintPill
  the Bible translation               The Bible › its name · ⋯ · Settings › Reading         TranslationSheet, data/translations.js
  which translations are listed       Bible translation › Edit                              TranslationSheet
  compare translations                a verse or a footnote › Compare                       EditionCompare
  two Bibles side by side             ⋯ · Settings › Reading, where the page is wide enough TwoBibles, utils/two-bibles.js
  Hebrew and Greek, word by word      a verse › Hebrew, Greek                               OriginalWords
  Matthew's study notes               the switch under the chapter's title · ⋯              ModeToggle, InlineNotes, StudyPanels
  section headings, shown or hidden   tap one · Settings › Reading                          BibleChapterView
  the same told in another book        under a section heading: "Mark 6:30-44"                HeadingPassages, data/heading-passages.js
  a prophecy and its fulfillment      Studies › More Than a Man › a part                    ProphecyCard, ProphecyGroup
  a group of topics, in order         Answers › a group › Read all in order                 AnswersHome, AnswersShelf
  charts, videos, PDFs                Answers › Charts and videos                           AnswersMedia
  the Garden's pictures               The Garden: zoom, full screen, page by number         GardenView, GardenPages
  auto-scroll                         ⋯ · Settings › Reading › Auto-scroll                  AutoScrollControl, hooks/use-autoscroll.js
  full screen                         ⋯ · a double tap                                      hooks/use-fullscreen-gesture.js
  without internet                    by itself · Settings › Your data                      utils/offline-library.js
  translations kept on the phone      Settings › Reading                                    OfflineEditionsRow, utils/offline-editions.js

FIND
  anything, by words or a question    Search                                                SearchScreen, search/engine.js, search/ask.js
  a passage by its reference, a book  Search "John 3:16"                                    search/ref-parser.js, search-answer
  a passage by its name or heading    Search "the prodigal son", "the death of saul"        search/passages.js, search-words.json
  a line, as any Bible here words it  Search "for god loved the world so much"              search/other-bibles.js, search/other-tongues.js
  a letter by its date                Search "March 28, 2005", "newest letter"              search/letter-dates.js, search-answer
  a Hebrew or Greek word's verses     Search "G25", "the greek word for love"; "142 times"  search/original-word.js, OriginalWords
  a place of the app, a setting       Search "downloads", "translation", "sleep timer"      search-places
  your own notes and marks            Search › Your notes and marks                         search-yours, SrchYours
  only the Bible, one kind, in order  Search › Bible, Volumes                               SearchScreen
  only the book or Volume open now    from its page: Search › the tab with its name         SearchScreen, search-model
  a search made before                Search, before typing                                 SrchStart, search/recent-searches.js
  the words you select                select words › Search                                 SelectionToolbar
  words in this page                  ⋯ › Find in this letter · Ctrl+F                      FindInUnit
  a topic                             Answers: search, questions, commandments, A to Z      AnswersHome, AnswersSheets
  a song                              Songs: by name, letter, line or person · Search       SongsList, utils/song-lines.js
  a verse in the web                  Scripture Web › Go to, Filters, List                  goto, web-filters, web-panel
  something of yours                  Yours › a list: its search field, order, Where        LibraryList
  a setting                           Settings › Find a setting                             settings-find
  surprise me                         Read · Search · Answers › More questions              hooks/use-surprise.js

MARK
  highlight, underline, wavy line     select words, or tap a verse › a color                SelectionToolbar, stores/annotation-store.js
  change or remove it                 tap it · Yours › Highlights › ⋯                       AnnotationActionChip
  bookmark a page, name it            the bar's bookmark · Yours › Bookmarks                ChapterBookmarkBtn, BookmarkCreateSheet
  saved answers                       Answers › Saved answers                               AnswersSaved
  save a recording or a song          its star · Listen › Saved                             AudioSavedScreen, utils/saved-shelf.js
  mark as read                        by reading · the end of a letter · Progress › a line  ReadingEndRow, hooks/useMarkAsRead.js

WRITE
  a note on words or a verse          select words, or tap a verse › Note                   NoteSheet, stores/annotation-store.js
  notebooks                           a note › Notebook · Yours › Notes › Notebooks         NotebookPickerSheet, NotesIndexScreen
  the journal                         Yours › Journal › New entry · ⋯                       JournalEditorScreen, utils/journal-drafts.js
  photo, voice note, passage, card    an entry › Insert                                     JournalInsertSheet, JournalRecordingSheet
  bold, italic                        an entry: select words                                JournalEditorScreen
  a verse you name opens              by itself, in a note or an entry: "John 3:16"         WrittenRefs, utils/written-refs.js
  what you wrote about this page      In your journal, at the end of a page                 JournalHere, utils/journal-here.js

LISTEN
  this page                           Listen, under its title                               AudioPlayButton, utils/audio-player.js
  from here                           select words, or tap a verse › Listen from here       utils/listen-from.js
  a book, a study, a whole Bible      Listen, on its contents · Play all, in Listen         AudioPlayButton, AudioCollectionScreen
  where you stopped                   Listen › Continue listening                           AudioLibraryScreen, stores/audio-positions-store.js
  the words as they are read          while it plays; a tap on a line plays from it         ReadAlongHighlight, PlayerWords
  who reads                           the player › Voice · Settings › Listening             VoicePicker, utils/audio-track.js
  speed, sleep timer, skip            the player · Settings › Listening                     PlayerSheets, utils/audio-player/sleep.js
  what plays next                     a row's ⋯ · the player › Up next                      queue-menu, utils/audio-player/queue.js
  lock screen and headset             while it plays                                        utils/audio-player/media-session.js
  a letter sung                       Hear it sung · Songs from this letter                 LetterSongs, SongPlayer
  songs: lists, versions, shuffle     Listen › Songs                                        SongsFront, SongsList, SongPlayer
  like a song, or not                 a song's ⋯                                            utils/song-votes.js
  letters read with music             Songs › Spoken                                        ReadWithMusic
  download recordings                 Listen › Downloads · Listen › a book · a row's ⋯      DownloadChooser, utils/offline-audio.js
  automatic downloads, Wi-Fi only     Listen › Downloads                                    utils/auto-download.js, utils/download-gate.js
  download songs, also as MP3         Songs › Download everything, or a part                SongsDownload, utils/song-keep.js, utils/song-files.js

PLAN
  make a plan                         Yours › Reading plans › New                           PlanPick, PlanChange, data/plan-builder.js
  pace, week, breaks, where you are   a plan › Change                                       PlanChange, data/plan-engine.js
  read the day, check it off          Read › Reading plan · a plan › a reading              PlanMode, DayStrip, utils/plan-acts.js
  hear the day                        reading in a plan › ⋯                                 PlanMode, utils/plan-mode.js
  ahead, skip, catch up, all days     a plan                                                PlanPage, PlanDays, utils/plan-now.js
  pause, start over, delete           a plan · its ⋯                                        PlanPage
  your progress                       Yours › Progress                                      MyProgressScreen, utils/progress-stats.js
  what is read, letter by letter      Progress › a line · Settings › Reading progress       ReadProgressItems, utils/read-item-facts.js
  days in a row                       Progress · Settings › Reading progress                stores/reading-streak-store.js

CONNECT
  link two passages                   select words, or tap a verse › Link                   LinkPicker, LinkSidebar
  to a place linked before            Link › Links                                          LinkPicker
  letters that cite a verse           a verse · the end of a chapter · a footnote           VerseSheet, ChapterLetters, CitedByKind
  related verses                      a verse › Related verses                              VerseSheet
  topics on what a letter says        Related Topics, at the end of a letter                RelatedGroups
  how verses connect                  Scripture Web · a footnote › Scripture Web            ScriptureWebScreen, ui/scripture-web/
  your links, drawn                   Scripture Web › My Web · Yours › Links › ⋯            ui/scripture-web/use-personal-web.js
  the letter in a picture             The Garden › Read in …                                GardenView
  recordings and videos on the web    On the website, at the end of a page                  LetterSongs, data/contents-links.js

SHARE
  words, a verse                      select words, or tap a verse › Share, Copy            utils/passage-copy.js, utils/passage-link.js
  a page, its website link            ⋯ › Share, Copy website link, Copy link               MoreMenu, utils/site-link.js
  a page on paper, as a PDF           ⋯ › Print or save as PDF                              printItem in utils/copy-share.js
  what goes with it                   Settings › Sharing                                    utils/share-ending.js
  a topic's words, as a card          Answers: select words, or ⋯ › Share as a card         AnswersCardSheet
  a song, a list of songs, a plan     its ⋯ › Share                                         utils/song-link.js, utils/plan-link.js
  notes and journal, as text          Yours › Notes › ⋯ · an entry › ⋯                      utils/notes-export.js, utils/share-note.js
  the app itself                      Read › the emblem                                     RootNav

KEEP SAFE
  back up, restore, check a file      Settings › Your data                                  utils/backup-flow.js, utils/backup-merge.js
  move to a new phone                 Settings › Your data · the first page                 MovePhoneSheet
  automatic copies                    by themselves · Settings › Your data                  utils/data-safety.js, utils/snapshot-sink.js
  undo                                the notice after a delete                             utils/toast.js
  delete all my data                  Settings › Your data                                  SettingsScreen

MAKE IT YOURS
  text size, theme                    the gear · ⋯ · Settings › Appearance                  QuickSettings
  line spacing, reading font          Settings › Appearance                                 FontPickerRow, utils/line-spacing.js
  how the Bible is set                Settings › Reading › The Bible                        SettingsScreen
  what a tap does, the screen on      Settings › Reading › The page                         SettingsScreen
  which buttons show                  Settings › Reading › Buttons                          SettingsScreen
  the order of the cards on Read      press and hold a card, and drag                       HomeOrder, use-hold-to-move
  the size of the Garden's pictures   Settings › The Garden                                 utils/garden.js

GET AROUND
  continue reading                    Read › Continue reading · a book's Continue           HomeScreen, PlaceContinue, utils/next-visit.js
  history                             Yours › History · the gear · ⋯                        HistoryScreen, hooks/use-history.js
  tabs: open, pin, name, move         the number in the bar                                 TabSwitcher, hooks/use-tabs.js
  back to where you were              ‹ · Back to …                                         BackHintPill, hooks/use-from-letter-stack.js
  another chapter, another book       a chapter's title                                     ChapterPicker
  a long book's chapter, by number    Go to a chapter, over its list, in Read and in Listen ChapterPicker
  every page has an address           the address bar · a shared link                       utils/page-names.js, hooks/use-page-address.js
  a keyboard                          / · Ctrl+F · arrows · Escape closes what is open      hooks/use-desktop-keyboard.js, hooks/use-android-back.js
  a wide window                       notes, the player and menus stand beside the words    hooks/use-rail-mode.js, near.js, AudioManagerSheet

HELP
  show me around                      Settings · the first page                             TourOverlay, utils/tour-steps.js
  what you can do                     Settings                                              about-parts
  what's new, check for updates       Settings › About VOTReader                            WhatsNewSheet, utils/whats-new.js
  send feedback                       the gear · ⋯ · Settings                               WriteScreen, utils/mailbox.js
  install                             Settings · by itself, every 7 days                    InstallCard, utils/install-offer.js
```

Only in the Android app, in `app/src/main/java/com/votreader/sacredui/`:

```text
  recordings play on, screen off      the lock screen, the headset, the car                 PlaybackService, NativeAudioController
  downloads go on, app closed         the notice "Downloading 3 of 31"                      DownloadJob, OfflineAudioStore
  a weekly copy in Downloads          Settings › Your data › Weekly copy                    DownloadsCopy
  copies beside the WebView's store   Settings › Your data › Automatic copies               SnapshotStore
  Google's phone backup               by itself                                             SnapshotStore, and res/xml/
  a VOTReader link opens the app      a link, tapped                                        SharedLink
  voice notes by the phone itself     an entry › Insert › Voice note                        NativeAudioRecorder
```

## Settings, row by row

Drawn by `SettingsScreen`, kept by `src/hooks/use-settings.js`.

```text
Appearance                 Theme · Text size · Line spacing · Reading font
Reading   The Bible        Bible translation · Translations on this phone · Two Bibles side by side (in a wide window) ·
                           Chapter titles · Section headings ·
                           Verses in paragraphs · Verse numbers · Poetry in lines · Words of YahuShua in red ·
                           Added words in italics · Translators’ notes · Restored names
          The page         Previous and next arrows · Auto-scroll · Keep screen on while reading · Tap a verse to open it ·
                           Double-tap for full screen · Marks on the scrollbar · Links back to a study note
          Buttons          Continue · Bookmark · Surprise me
Listening                  Bible voice · Letter voice · Speed · Skip length · Highlight the words · Follow the voice ·
                           Turn the page with the audio · Show songs on letter pages · Songs on this phone · Downloads
Search, tabs and history   Search · Related words · Skip small words · Tabs · History · Clear history
Sharing                    From the Bible · From the letters · Link opens · Open at the words
The Garden                 Image size · Open The Garden
Your data                  Back up now · Restore from a backup · Move to a new phone · Check a backup file · Automatic copies ·
                           Protection · Storage · Reading offline · Downloads · Problem log · Delete all my data
Reading progress           Mark as read · Answers progress · Count a streak day after · Clear, part by part or all
On its first page          Find a setting · Show me around · What you can do · Install VOTReader · Send feedback · About VOTReader
```
