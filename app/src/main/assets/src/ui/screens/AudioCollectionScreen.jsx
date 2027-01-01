/* Every recording of ONE source in reading order: a collection of letters (COLLECTIONS) or a recorded Bible
   (BIBLE_AUDIO_EDITIONS), whose rows are its books. Only what has a recording is listed, and the foot says how many
   still wait for one. A tap on a row starts the WHOLE source there, so listening goes on past its end. */
import { OfflineCollectionMark, OfflineNote, rowOnPhone, useOfflineAudio, useOnline } from '../components/OfflineAudioControls.jsx';
import { CollectionDownload } from '../components/CollectionDownload.jsx';
import { ActionSheet } from '../components/SelectField.jsx';
import { ChapterSheet, LONG_BOOK } from '../components/ChapterPicker.jsx';
import { useListView } from '../components/LibraryList.jsx';
import { BarAction } from '../components/RootNav.jsx';
import { EmptyState, ListGroup, ListRow, RowPlay, SectionLabel, Segmented, UiButton } from '../components/UiParts.jsx';
import { studyTitleParts } from '../../utils/study-titles.js';
import { editionName, editionReading } from './AudioBibleScreen.jsx';
import { UiIcon } from '../components/UiIcon.jsx';
import { audioLibraryStore } from '../components/AudioShelf.jsx';
import { toggleSavedRecording } from '../../utils/saved-shelf.js';
import { CoverageBadge } from '../components/CoverageBadge.jsx';
import { COVERAGE_READ_ALONG, bibleBookPartialDetail } from '../../utils/audio-coverage.js';
import { queueMenuItems } from '../components/queue-menu.js';
import { chapterTitleOf } from '../components/AudioShelf.jsx';
import { formatClock } from '../../utils/format-clock.js';
import { queueTime } from '../components/PlayerSheets.jsx';
import { WAITING_LINE } from '../components/player-open.js';
import { secondsOf, lengthsReady, lengthsStore } from '../../utils/audio-lengths.js';
import { useStoreVersion, usePlayerShape } from '../../hooks/use-store-version.js';
import { useLazyCorpus, useStudies } from '../../hooks/use-lazy-corpus.js';
import { itemNoun, itemNumber } from '../../utils/item-noun.js';
import { studyUnit } from '../../utils/reading-order.js';
import { useSyncedSections } from '../components/AudioPlayButton.jsx';
import { deviceCopy } from '../../utils/device-word.js';
import { stands } from '../../utils/reader-row.js';
import { scrollBehavior } from '../../utils/reduced-motion.js';
import { chapterName } from '../../utils/chapter-name.js';
import { collectionOf, openingOf, pagesIn } from '../../utils/collection-pages.js';

/* The player, the shelf's rows and the tables are read as globals at call time. */

/** 'bible-*' volKeys are recorded Bible editions, not letter collections. */
/** Chapters a book shows before "Show all N chapters". */
const CHAPTERS_SHOWN = 7;

/** 'ot' for BIBLE_AUDIO_BOOKS' first 39 books, else 'nt'. @param {string} bookId @returns {'ot' | 'nt'} */
function bookHalf(bookId) {
  const books = typeof BIBLE_AUDIO_BOOKS !== 'undefined' && Array.isArray(BIBLE_AUDIO_BOOKS) ? BIBLE_AUDIO_BOOKS : [];
  const at = books.findIndex((b) => b[0] === bookId);
  return at >= 0 && at < 39 ? 'ot' : 'nt';
}

function isBibleVol(volKey) {
  return typeof volKey === 'string' && volKey.lastIndexOf('bible-', 0) === 0;
}

/**
 * 'study:<studyId>' names ONE study: the player knows its chapters as volKey 'study'. Null for any other source.
 * @param {string} volKey
 * @returns {string | null}
 */
function studyIdOf(volKey) {
  return typeof volKey === 'string' && volKey.lastIndexOf('study:', 0) === 0 ? volKey.slice(6) : null;
}

/**
 * The source's name and its items in order. An unknown volKey gives an empty one: an old tab must still show a way
 * back.
 * @param {string} volKey
 * @returns {{ label: string, items: Array<any>, col: any, preface?: any }}
 */
function resolveSource(volKey) {
  const studyId = studyIdOf(volKey);
  if (studyId) {
    const studies = typeof BIBLE_STUDIES !== 'undefined' && Array.isArray(BIBLE_STUDIES) ? BIBLE_STUDIES : [];
    const study = studies.find((entry) => entry && (entry.id === studyId || entry.slug === studyId)) || null;
    return { label: study ? study.title || '' : '', items: study && Array.isArray(study.chapters) ? study.chapters : [], col: { kind: studyUnit(studyId) } };
  }
  if (isBibleVol(volKey)) {
    const edition = Object.values(BIBLE_AUDIO_EDITIONS).find((entry) => entry && entry.volKey === volKey) || null;
    const books = typeof BIBLE_AUDIO_BOOKS !== 'undefined' && Array.isArray(BIBLE_AUDIO_BOOKS) ? BIBLE_AUDIO_BOOKS : [];
    const manifest = typeof BIBLE_AUDIO_MANIFEST !== 'undefined' ? BIBLE_AUDIO_MANIFEST : null;
    const items = books
      .map((book) => ({ id: book[0], title: book[1] }))
      .filter((book) => !!(manifest && manifest[volKey + ':' + book.id]));
    return { label: edition ? edition.label : '', items, col: null };
  }
  const col = collectionOf(volKey);
  if (!col) return { label: '', items: [], col: null };
  return { label: col.label || '', items: pagesIn(col), col, preface: openingOf(col) };
}

/** Letters, a study's chapters or parts, or entries (utils/item-noun.js, shared with History and Continue). */
export { itemNoun };

/**
 * A reading's whole length, or 0 while any part's is unknown.
 * @param {any[]} tracks @returns {number}
 */
export function tracksSeconds(tracks) {
  let total = 0;
  for (const t of tracks || []) { const s = secondsOf(t && t.url); if (!(s > 0)) return 0; total += s; }
  return total;
}

/**
 * @param {{
 *   volKey: string,
 *   onBack: () => void,
 *   backLabel?: string,
 *   onSearch?: () => void,
 *   onOpenText: (track: any) => void,
 *   isItemRead?: ((itemId: string, chapterNum?: number) => boolean) | null,
 * }} props isItemRead: read, or heard to the end (one mark for both, not shown while a hearing is begun); null while the reader keeps no marks
 */
export function AudioCollectionScreen({ volKey, onBack, backLabel = 'Back to Listen', onSearch, onOpenText, isItemRead = null }) {
  // Not the 1 Hz clock: nothing here draws it (s18.3).
  usePlayerShape();
  useAudioPositions();
  // Recording lengths (U04.1) ride a lazy file: paint again when it lands.
  useStoreVersion(lengthsStore);
  React.useEffect(() => { void lengthsReady(); }, []);

  const bible = isBibleVol(volKey);
  // The player knows a study's recordings as 'study:<chapterId>'.
  const study = studyIdOf(volKey);
  const srcKey = study ? 'study' : volKey;
  // The letters' recordings need the letters' file; the Bibles must not wait for it.
  useLazyCorpus('vot', !bible);
  // A study also needs its own lazy file, the studies registry.
  useStudies(!!study);

  // The row whose menu sheet is open (listen.html au-rowmenu), by item id; a chapter's with its number.
  const [menuFor, setMenuFor] = React.useState(/** @type {string | null} */ (null));
  // The Save star on every row (X-hidden-decisions: "Save a recording" was hidden in the player's menu).
  const library = audioLibraryStore();
  useStoreVersion(library);
  // The downloads where they are possible, else null; and the signal.
  const offline = useOfflineAudio();
  const online = useOnline();
  // Old or New Testament: the half the playing book is in, or the one Continue goes on with, else the Old.
  const [start] = React.useState(() => {
    const st = AudioPlayer.getState();
    const store = audioLibraryStore();
    const now = (Array.isArray(st.queue) ? st.queue[st.qi] : null) || (store && typeof store.place === 'function' ? store.place(volKey) : null);
    const id = now && typeof now.key === 'string' && now.key.indexOf(volKey + ':') === 0 ? now.key.slice(volKey.length + 1) : '';
    return id && bookHalf(id) === 'nt' ? 'nt' : 'ot';
  });
  // The half he chose, the one book that is open, and the book shown past its first seven chapters. Kept with the tab,
  // so Back finds the row; the half until the listening has moved to the other one.
  const [kept, setKept] = useListView('audio-library-collection', { of: '', start: '', half: '', book: /** @type {string | null} */ (null), all: /** @type {string | null} */ (null) });
  const mine = kept.of === volKey;
  const half = mine && kept.start === start && kept.half ? kept.half : start;
  const { label, items, col } = resolveSource(volKey);
  const playable = items.filter((item) => item && item.id && AudioPlayer.hasAudio(srcKey, item.id));
  // An edition of one book (Matthew, John) opens on its chapters, all of them: its page held one row to tap again.
  const only = bible && playable.length === 1 ? playable[0].id : null;
  const openChapters = mine ? kept.book : only, allChapters = mine ? kept.all : only;
  /** @param {{ half?: string, book?: string | null, all?: string | null }} patch */
  const show = (patch) => setKept({ of: volKey, start, half, book: openChapters, all: allChapters, ...patch });
  /** A book opened at the foot of the page comes up with its chapters, which opened under the edge. @param {string} id */
  const openBook = (id) => {
    show({ book: id });
    requestAnimationFrame(() => {
      const list = document.getElementById('audio-chapters-' + id), row = list && list.previousElementSibling, page = list && list.closest('.screen-scroll');
      if (row && page && row.scrollIntoView && !stands(list, page)) row.scrollIntoView({ block: 'start', behavior: scrollBehavior() });
    });
  };
  // The long book whose numbers are open in a sheet (ChapterIndex has the same).
  const [picking, setPicking] = React.useState(/** @type {string | null} */ (null));
  /** A chapter picked by its number plays, and the list stands at its row. @param {string} id @param {number} n */
  const goTo = (id, n) => {
    AudioPlayer.playBibleBook({ volKey, bookId: id, label, chapterNum: n });
    show({ all: id });
    requestAnimationFrame(() => {
      const list = document.getElementById('audio-chapters-' + id), row = list && list.querySelectorAll('.ui-row')[n - 1];
      if (row && row.scrollIntoView) row.scrollIntoView({ block: 'center', behavior: scrollBehavior() });
    });
  };

  const missing = items.length - playable.length;
  const sections = useSyncedSections(bible || study ? null : AudioPlayer.sectionsFor(volKey));
  // By row, by the one rule of every Listen screen: a collection with a page for its letters, or any Bible edition.
  const canOpenText = typeof onOpenText === 'function';
  // What a listener will skip in a study recorded in part: by name, each opening its text, or past three only the
  // count.
  const textOnly = study && playable.length ? items.filter((item) => item && item.id && playable.indexOf(item) < 0) : [];

  const state = AudioPlayer.getState();
  const queue = Array.isArray(state.queue) ? state.queue : [];
  const current = queue[state.qi] || null;
  const live = state.status === 'playing' || state.status === 'loading';

  // A Bible edition's bar says its name ("KJV"); the line under it says the reading (listen.html au-books).
  const edition = bible ? Object.values(BIBLE_AUDIO_EDITIONS).find((entry) => entry && entry.volKey === volKey) || null : null;
  // A study's bar says its own name ("Purity"); what it is goes on the line under it (listen.html au-study).
  const studyName = study && label ? studyTitleParts(label).head || label : '';
  const utility = { title: (edition ? editionName(edition) : studyName || label) || 'Recordings', onBack, backLabel,
    actions: [onSearch ? <BarAction key="s" icon="search" label="Search" onClick={onSearch} /> : null] };

  if (!label && !items.length) {
    return (
      <ScreenLayout utility={utility}>
        <div className="audio-library-screen listen-screen">
          <EmptyState icon="music" title="No recordings here yet" text="Listen has others."
            action={{ label: 'Back to Listen', onClick: onBack }} />
        </div>
      </ScreenLayout>
    );
  }

  // listen.html au-coll: "29 recordings · 2 h 5 min" (the hero's long sentence went with the hero).
  const countLine = bible
    ? (playable.length === 1 ? 'One book' : playable.length + ' books')
    : study ? 'Bible/Letter Study · ' + playable.length + ' ' + itemNoun(col, playable.length)
      : playable.length + (playable.length === 1 ? ' recording' : ' recordings');

  // The reading each row's own Play plays: what a download saves (AudioPlayer.playbackTracks, item 8).
  const ownTracks = (item) => (typeof AudioPlayer.playbackTracks === 'function'
    ? AudioPlayer.playbackTracks(srcKey, item, label)
    : ((AudioPlayer.renditionsFor(srcKey, item, label)[0] || { tracks: [] }).tracks));

  // What sounds with no signal, by the player's own rule: any reading of it on the phone counts.
  const canPlay = (/** @type {any} */ item) => AudioPlayer.playableNow(srcKey, item.id);
  // With no signal Play all plays only what is on the phone, and the button says so.
  const onPhone = playable.filter(canPlay).length;
  const playAllLabel = !onPhone || onPhone >= playable.length ? 'Play all'
    : onPhone > 1 ? 'Play the ' + onPhone + deviceCopy(' on this phone') : deviceCopy('Play the one on this phone');
  // None of it here: that is said, and the gold button leads to saving them.
  const noneHere = !bible && playable.length > 0 && !onPhone;
  const saveFirst = noneHere && !!offline && typeof window.__openDownloads === 'function';
  // U04.1: the whole collection's length beside its count, once every reading's length is known.
  let totalSec = 0;
  if (online && !bible) {
    for (const item of playable) { const s = tracksSeconds(ownTracks(item)); if (!s) { totalSec = 0; break; } totalSec += s; }
  }
  // The voice that reads most of a volume is named once up here, and a row names only another one.
  const readingOf = (/** @type {any} */ item, all = AudioPlayer.renditionsFor(srcKey, item, label)) => {
    const own = ownTracks(item)[0];
    return (own && all.find((/** @type {any} */ r) => r.tracks[0] && r.tracks[0].url === own.url)) || all[0] || null;
  };
  const voiceOf = bible ? [] : playable.map((item) => { const r = readingOf(item); return r ? AudioPlayer.readerLabel(r.reader) : null; });
  const mostly = voiceOf.length < 3 ? null : voiceOf.find((v) => v && voiceOf.filter((x) => x === v).length > voiceOf.length / 2) || null;
  const voiceLine = !mostly || noneHere ? '' : voiceOf.every((v) => v === mostly) ? mostly : 'Mostly ' + mostly[0].toLowerCase() + mostly.slice(1);
  const heroLine = noneHere ? deviceCopy('On this phone: 0 of ') + playable.length + ' · go online to listen'
    : (edition ? editionReading(edition) + ' · ' : '') + countLine + (totalSec > 0 ? ' · ' + queueTime(totalSec) : '');
  // The testament switch shows only for an edition with books in both halves.
  const halves = bible ? { ot: playable.filter((item) => bookHalf(item.id) === 'ot').length, nt: playable.filter((item) => bookHalf(item.id) === 'nt').length } : null;
  const split = !!(halves && halves.ot && halves.nt);
  const shownItems = split ? playable.filter((item) => bookHalf(item.id) === half) : playable;

  // The gold button goes on where the listening in this volume is; Play all is for one not begun, or heard to its end.
  const here = (/** @type {any} */ track) => (track && items.find((item) => srcKey + ':' + item?.id === track.key)) || null;
  const inPlayer = here(current);
  const place = inPlayer ? null : library?.place?.(srcKey);
  const goesOn = place && here(place) ? AudioPlayer.goesOnWith(place) : null;
  const goOn = inPlayer ? current : goesOn && (!offline || AudioPlayer.playableNow(srcKey, here(goesOn).id, AudioPlayer.bibleChapterOfTrack(goesOn))) ? goesOn : null;
  const goOnItem = here(goOn);
  // "Continue Letter 4", "Continue Genesis 12"; an unnumbered piece (a preface) is only "Continue".
  const goOnName = goOnItem ? (bible ? goOn.title : itemNumber(col, goOnItem.num)) : null;
  const goOnLabel = inPlayer && live ? 'Pause' : 'Continue' + (goOnName ? ' ' + goOnName : '');
  const wholeOnPhone = !bible && playable.every((item) => rowOnPhone(offline, ownTracks(item)).state === 'saved');

  const playFrom = (item) => {
    if (current && current.key === srcKey + ':' + item.id) { AudioPlayer.toggle(); return; }
    if (bible) AudioPlayer.playBibleBook({ volKey, bookId: item.id, label });
    else AudioPlayer.playCollection({ volKey: srcKey, items, collectionLabel: label, startId: item.id });
  };

  // Each row's reading in the voice the sheet picks; '' = the reader's Letter voice.
  const unitsFor = (/** @type {string} */ voice) => playable.map((item) => {
    const own = ownTracks(item);
    const pick = voice ? AudioPlayer.renditionsFor(srcKey, item, label).find((/** @type {any} */ r) => r.reader === voice) : null;
    return { name: item.title || label, tracks: pick ? pick.tracks : own };
  });
  const readers = [...new Set(playable.flatMap((item) => AudioPlayer.renditionsFor(srcKey, item, label).map((/** @type {any} */ r) => r.reader)).filter(Boolean))];
  const openDownloads = (/** @type {'choose' | 'phone'} */ tab) => {
    if (typeof window.__openDownloads === 'function') window.__openDownloads({ tab, focus: volKey }, label);
  };
  const noun = bible ? 'book' : itemNoun(col, 1);
  const Noun = noun.charAt(0).toUpperCase() + noun.slice(1);
  /** @type {Record<string, { title: string, sub: string, actions: any[] }>} */
  const sheets = {};

  return (
    <ScreenLayout utility={utility}>
      <div className="audio-library-screen listen-screen listen-coll">
        {offline ? <OfflineNote text={deviceCopy('You’re offline. Showing what’s on this phone.')} /> : null}
        <p className="listen-sum">{heroLine}{voiceLine ? <>{' · '}<span className="listen-sum-voice">{voiceLine}</span></> : null}</p>
        {offline && !bible && playable.length && !wholeOnPhone ? <OfflineCollectionMark units={playable.map(ownTracks)} /> : null}
        {textOnly.length ? (
          <p className="audio-collection-text-only">
            {textOnly.length > 3 ? textOnly.length + ' ' + itemNoun(col, textOnly.length) + ' are text only' : (
              <>
                {'Text only: '}
                {textOnly.map((item, i) => (
                  <React.Fragment key={item.id}>
                    {i ? ', ' : null}
                    {canOpenText
                      ? <button type="button" className="audio-collection-text-only-link" onClick={() => onOpenText({ key: srcKey + ':' + item.id })}>{item.title}</button>
                      : item.title}
                  </React.Fragment>
                ))}
              </>
            )}
          </p>
        ) : null}
        {playable.length ? (
          <div className="ui-btn-row listen-coll-actions">
            {saveFirst ? (
              <UiButton kind="primary" icon="dl" onClick={() => openDownloads('choose')}>Choose what to download</UiButton>
            ) : (
              <UiButton kind="primary" icon={inPlayer && live ? 'pause' : 'play'} ariaLabel={goOnItem && !bible ? goOnLabel + ': ' + (goOnItem.title || label) : undefined}
                onClick={() => {
                  if (inPlayer) AudioPlayer.toggle();
                  else if (goOn) AudioPlayer.playTrack(goOn);
                  else AudioPlayer.playCollection({ volKey: srcKey, items, collectionLabel: label });
                }}>{goOn ? goOnLabel : playAllLabel}</UiButton>
            )}
            {/* One Download for the whole collection (the owner's choice: none on a letter). A Bible downloads from Downloads. */}
            {offline && !bible && !saveFirst ? <CollectionDownload label={label} unitsFor={unitsFor} readers={readers} onOpenDownloads={openDownloads} /> : null}
            {offline && bible && typeof window.__openDownloads === 'function'
              ? <UiButton icon="dl" onClick={() => openDownloads('choose')}>Download</UiButton> : null}
          </div>
        ) : null}
        {split && halves ? (
          <Segmented label="Testament" value={half} onChange={(v) => show({ half: v })}
            options={[{ id: 'ot', label: 'Old Testament · ' + halves.ot }, { id: 'nt', label: 'New Testament · ' + halves.nt }]} />
        ) : null}

        {sections ? (
          <section className="listen-coll-sections" aria-labelledby="audio-collection-sections">
            <SectionLabel id="audio-collection-sections">In longer sittings</SectionLabel>
            <div className="ui-chips">
              {sections.map((section, index) => (
                <button key={section[1] || index} type="button" className="ui-chip" onClick={() => AudioPlayer.playSection(volKey, index, label)}>
                  <UiIcon name="play" size="sm" filled /><span>{section[0]}</span>
                </button>
              ))}
            </div>
          </section>
        ) : null}

        {playable.length ? (
          <ListGroup className="listen-recs" ariaLabel={playable.length + ' recordings'}>
            {shownItems.map((item) => {
              const key = srcKey + ':' + item.id;
              const renditions = AudioPlayer.renditionsFor(srcKey, item, label);
              const primary = renditions[0] || null;
              // What the row's own Play plays (the Letter voice, where that reader recorded it): the row names ITS
              // reader and length.
              const plays = ownTracks(item);
              const reading = readingOf(item, renditions);
              const isCurrent = !!(current && current.key === key);
              const rowPlaying = isCurrent && live;
              const parts = reading ? reading.tracks.length : 0;
              const piece = item.id === 'psalms' ? 'psalm' : 'chapter';   // as Read's own list of them says
              const reader = reading ? AudioPlayer.readerLabel(reading.reader) : null;
              // U04.1: the reading's length from the build's baked lengths, so it shows offline too.
              const secs = reading ? tracksSeconds(reading.tracks) : 0;
              // A Bible book's "parts" ARE its chapters; its length in hours and minutes, never "215:01" (X lengths).
              const length = secs ? (bible ? queueTime(secs) : formatClock(secs)) : null;
              // One thing a row: what is left of one begun, or the check of one done.
              const left = reading ? renditionRemainingLabel(reading.tracks) : '';
              const read = !bible && (!left || left === 'Finished') && !!isItemRead && isItemRead(item.id);
              const remaining = read ? '' : left;
              // Begun, its length goes, as both would take a second line; a Bible book keeps it, for what is left there
              // is one chapter's.
              const meta = [parts > 1 ? parts + ' ' + (bible ? piece : 'part') + 's' : null, reader === mostly || only ? null : reader, reading && reading.note, remaining && parts === 1 ? null : length].filter(Boolean).join(' · ');
              // A Bible book whose read-along ships before every chapter is aligned says how far it goes (Corbin 10-23).
              const partly = bible ? bibleBookPartialDetail(volKey, item.id) : null;
              const own = offline ? plays : [];
              // No signal and not on the phone: the row cannot play (item 8).
              const unavailable = !!offline && !canPlay(item);
              const chapters = bible && parts > 1 ? primary.tracks : null;
              const chaptersOpen = !!chapters && openChapters === item.id;
              // State only (rule 12), in words. A volume wholly on the phone
              // says so once, on its Download button.
              const held = offline ? rowOnPhone(offline, own) : null;
              const heldLine = held && held.state === 'part' ? held.saved + ' of ' + held.count + deviceCopy(' on this phone')
                : held && held.state === 'saved' && !wholeOnPhone ? deviceCopy('On this phone') : '';
              // RC.5: the one playing from its buffer says so, not 'Not on this phone'.
              const line = unavailable ? (rowPlaying ? (state.waiting ? WAITING_LINE : 'Playing now') : deviceCopy('Not on this phone')) : [meta, remaining, heldLine].filter(Boolean).join(' · ');
              const opensText = canOpenText && hasTextDestination({ key });
              const openText = () => onOpenText(current && current.key === key ? current : { key });
              const starTrack = plays[0] || (primary && primary.tracks[0]) || null;
              const starred = !!(library && starTrack && typeof library.isSaved === 'function' && library.isSaved(starTrack));
              const name = item.title || label;
              const toggleStar = () => { if (starTrack) toggleSavedRecording(library, starTrack); };
              // The menu: Open the letter, Play next, Add to the end of Up next, Save; other voices of a letter, a
              // book's chapters.
              const queued = unavailable ? [] : queueMenuItems({ tracks: plays, name });
              sheets[item.id] = {
                title: name,
                sub: [label, !bible && item.num ? Noun + ' ' + item.num : null, reader, length].filter(Boolean).join(' · '),
                actions: [
                  ...(opensText ? [{ id: 'open', icon: 'book', label: 'Open the ' + noun, onSelect: openText }] : []),
                  // No download button on the row (the owner's choice): the menu opens Downloads with this one ticked.
                  ...(offline && !(held && held.state === 'saved') && typeof window.__openDownloads === 'function'
                    ? [{ id: 'download', icon: 'dl', label: 'Download this ' + noun + '…',
                      onSelect: () => window.__openDownloads({ tab: 'choose', focus: volKey, pick: volKey + ':' + item.id }, label) }] : []),
                  ...queued,
                  // A row with its star saves from the star; only a row with none (a Bible book) says Save here (listen item 3).
                  ...(starTrack && bible ? [{ id: 'save', icon: 'star', label: starred ? 'Remove from Saved' : 'Save', onSelect: toggleStar }] : []),
                  ...renditions.filter((/** @type {any} */ r) => r !== reading).map((/** @type {any} */ r) => ({
                    id: 'voice-' + (r.reader || ''), icon: 'mic', label: 'Play in another voice: ' + (AudioPlayer.readerLabel(r.reader) || 'this voice'), sub: r.note,
                    onSelect: () => AudioPlayer.playCollection({ volKey: srcKey, items, collectionLabel: label, startId: item.id, startReader: r.reader }),
                  })),
                  ...(chapters ? [{ id: 'chapters', icon: 'list', label: chaptersOpen ? 'Hide the ' + piece + 's' : 'Show the ' + chapters.length + ' ' + piece + 's',
                    onSelect: () => (chaptersOpen ? show({ book: null }) : openBook(item.id)) }] : []),
                ],
              };
              return (
                <React.Fragment key={item.id}>
                  <ListRow
                    className={'listen-rec' + (unavailable ? ' is-unavailable' : '') + (chapters ? ' listen-book' : '') + (chaptersOpen ? ' is-open' : '')}
                    // A book opens its chapters; a letter's title plays it, as Up next's rows do (walk #17).
                    onClick={chapters ? () => (chaptersOpen ? show({ book: null }) : openBook(item.id)) : unavailable ? undefined : () => playFrom(item)} chevron={!!chapters}
                    ariaLabel={chapters ? (chaptersOpen ? 'Hide the chapters of ' : 'Show the chapters of ') + name : undefined}
                    current={isCurrent}
                    lead={<RowPlay label={(rowPlaying ? 'Pause ' : 'Play ') + (item.title || 'this recording')} playing={rowPlaying} onClick={() => playFrom(item)} />}
                    title={<>{!bible && item.num ? <span className="listen-rec-num"><span className="sr-only">{Noun} </span>{item.num}<span className="sr-only">, </span></span> : null}{item.title}</>}
                    meta={!read && !line && !partly ? null : <>{read ? <span className="listen-read"><UiIcon name="check" size="sm" /><span className="sr-only">Read. </span></span> : null}{line}{partly ? <CoverageBadge state={COVERAGE_READ_ALONG} detail={partly} /> : null}</>}
                    star={starTrack && !bible ? { on: starred, label: starred ? 'Remove ' + name + ' from Saved' : 'Save ' + name, onClick: toggleStar } : null}
                    menu={{ label: 'More for ' + name, onClick: () => setMenuFor(item.id) }}
                  />
                  {chaptersOpen ? (
                    <div className="listen-chapters" id={'audio-chapters-' + item.id} role="group" aria-label={'Chapters of ' + name}>
                      {chapters.length > LONG_BOOK ? (
                        <button type="button" className="ui-link listen-chapters-all" onClick={() => setPicking(item.id)}>Go to a {piece}</button>
                      ) : null}
                      {(allChapters === item.id ? chapters : chapters.slice(0, CHAPTERS_SHOWN)).map((/** @type {any} */ track, /** @type {number} */ index) => {
                        const chapterNum = index + 1, chapter = chapterName(name, chapterNum), sheet = item.id + ':' + chapterNum;
                        const playingThis = !!(current && current.url === track.url);
                        // A tap on the row plays it, as a letter's title does; on the one that plays, it pauses.
                        const play = () => { if (playingThis) AudioPlayer.toggle(); else AudioPlayer.playBibleBook({ volKey, bookId: item.id, label, chapterNum }); };
                        const time = secondsOf(track.url) ? formatClock(secondsOf(track.url)) : '';
                        // The book's menu, for the one chapter.
                        if (menuFor === sheet) {
                          const saved = !!(library && library.isSaved(track));
                          sheets[sheet] = {
                            title: chapter, sub: [label, reader, time].filter(Boolean).join(' · '),
                            actions: [
                              ...(opensText ? [{ id: 'open', icon: 'book', label: 'Open the ' + piece, onSelect: () => onOpenText(track) }] : []),
                              ...(offline && !AudioPlayer.playableNow(srcKey, item.id, chapterNum) ? [] : queueMenuItems({ tracks: [track], name: chapter })),
                              ...(library ? [{ id: 'save', icon: 'star', label: saved ? 'Remove from Saved' : 'Save', onSelect: () => toggleSavedRecording(library, track) }] : []),
                            ],
                          };
                        }
                        // listen.html au-chapters: the number, its headings and its length under it, as Up next has them.
                        return (
                          <ListRow key={track.url} current={playingThis} onClick={play} chevron={false}
                            lead={<RowPlay label={(playingThis && live ? 'Pause ' : 'Play ') + chapter} playing={playingThis && live} onClick={play} />}
                            title={piece === 'psalm' ? 'Psalm ' + chapterNum : track.partLabel || 'Chapter ' + chapterNum} meta={[chapterTitleOf(track), time].filter(Boolean).join(' · ') || null}
                            menu={{ label: 'More for ' + chapter, onClick: () => setMenuFor(sheet) }} />
                        );
                      })}
                      {allChapters !== item.id && chapters.length > CHAPTERS_SHOWN ? (
                        <button type="button" className="ui-link listen-chapters-all" onClick={() => show({ all: item.id })}>
                          {'Show all ' + chapters.length + ' ' + piece + 's'}
                        </button>
                      ) : null}
                    </div>
                  ) : null}
                </React.Fragment>
              );
            })}
          </ListGroup>
        ) : (
          <EmptyState icon="music" title="No recordings here yet" />
        )}
        {missing > 0 ? <p className="listen-coll-note">{missing} {itemNoun(col, missing)} {missing === 1 ? 'is' : 'are'} not recorded yet.</p> : null}
      </div>
      {menuFor && sheets[menuFor] ? (
        <ActionSheet open onClose={() => setMenuFor(null)} title={sheets[menuFor].title} sub={sheets[menuFor].sub} actions={sheets[menuFor].actions} />
      ) : null}
      {picking ? (
        <ChapterSheet only bookId={picking} chapter={current && current.key === srcKey + ':' + picking ? AudioPlayer.bibleChapterOfTrack(current) : null}
          onPick={goTo} onClose={() => setPicking(null)} />
      ) : null}
    </ScreenLayout>
  );
}
