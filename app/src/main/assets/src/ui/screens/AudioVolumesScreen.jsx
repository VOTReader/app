/*
   AudioVolumesScreen -- the Volumes of Truth as ONE listening source family.

   The hub's Browse offers one doorway per source (owner directive
   2026-08-09: the fourteen collections must not splay across the hub the way
   they briefly did — the Volumes enter like the Scriptures do). This screen
   is that doorway's inside: the collection list, each row opening its
   recordings screen.
*/

import { useOfflineAudio, useOnline } from '../components/OfflineAudioControls.jsx';
import { queueTime } from '../components/PlayerSheets.jsx';
import { lengthsReady, lengthsStore } from '../../utils/audio-lengths.js';
import { itemNoun, tracksSeconds } from './AudioCollectionScreen.jsx';
import { letterVoiceValue } from './AudioLibraryScreen.jsx';
import { VoicePickSheet, AUTOMATIC_VOICE, LETTER_VOICE_NOTE } from '../components/VoicePicker.jsx';
import { ListGroup, ListRow } from '../components/UiParts.jsx';
import { useStoreVersionByName, useStoreVersion } from '../../hooks/use-store-version.js';
import { deviceCopy } from '../../utils/device-word.js';
import { collectionIcon } from '../../utils/place-icons.js';

/* Cluster H (the Listening Library) - bundle-d since lz1 (2026-10-13); it
   rode lazy bundle-h from 2026-09-22, landing 24, and the player itself did
   NOT come along: AudioPlayer, the AudioShelf rows, icons
   and position hook, AudioSeekSlider, CoverageBadge and the audio tables stay
   in bundle-d, where AudioPlayerBar and AudioManagerSheet reach them on every
   screen. This file reads them as free globals at call time — one player, one
   shelf, one copy of each table. */

/** The VOT audio manifest rides the lazy corpus — until it lands, no
 *  collection can honestly claim to have (or lack) recordings. */
function votAudioReady() {
  return typeof AUDIO_MANIFEST !== 'undefined' && !!AUDIO_MANIFEST;
}

/** A collection row's size line, counted in recordings as its own screen counts them ("29 recordings · 2 h 5 min"),
 *  not in letters: the count holds the preface, and some letters have no recording (look-1, audit 11-23: Flock read
 *  62 here and 66 on Read). A study counts chapters, as its screen does. '' while the count or length is unknown.
 *  @param {any} col @param {number} n @param {number} totalSec */
export function sizeWords(col, n, totalSec) {
  if (!(n > 0) || !(totalSec > 0)) return '';
  const noun = col && col.kind === 'chapter' ? itemNoun(col, n) : (n === 1 ? 'recording' : 'recordings');
  return n + ' ' + noun + ' · ' + queueTime(totalSec);
}

/**
 * @param {{
 *   onBack: () => void,
 *   backLabel?: string,
 *   onOpenCollection: (volKey: string) => void,
 *   letterReader?: string,
 *   onSetLetterReader?: (code: string) => void,
 *   onSearch: () => void,
 *   onHistory: () => void,
 *   onSettings: () => void,
 *   theme: any,
 *   onThemeChange: (theme: any) => void,
 * }} props
 */
export function AudioVolumesScreen({ onBack, backLabel = 'Back to Listen', onOpenCollection, letterReader, onSetLetterReader }) {
  const [voiceOpen, setVoiceOpen] = React.useState(false);
  // Not the 1 Hz clock: nothing here draws it (s18.3).
  React.useSyncExternalStore(React.useCallback((cb) => AudioPlayer.subscribe(cb), []), AudioPlayer.getShape);
  const online = useOnline();
  const off = useOfflineAudio();
  /** Recordings of this collection on the phone (counted by letter, as the rows are). @param {string} volKey */
  const onPhone = (volKey) => (off ? new Set(off.items().filter((it) => it.key.startsWith(volKey + ':')).map((it) => it.key)).size : 0);
  /** Its recordings, counted as its screen counts them (the preface and each letter once), or 0 when unknown. @param {any} col */
  const recorded = (col) => {
    if (typeof colLetterArr !== 'function' || typeof AudioPlayer.hasAudio !== 'function') return 0;
    const pre = typeof colPreface === 'function' ? colPreface(col) : null;
    return [pre, ...(colLetterArr(col) || [])].filter((it) => it && it.id && AudioPlayer.hasAudio(col.volKey, it.id)).length;
  };

  // Warm the lazy VOT corpus so the availability sub-lines can answer.
  /** U04.1: "30 recordings · 6 h 10 min" from the baked lengths, '' until they are known. @param {any} col */
  const sizeLine = (col) => {
    if (typeof colLetterArr !== 'function' || typeof AudioPlayer.renditionsFor !== 'function') return '';
    const pre = typeof colPreface === 'function' ? colPreface(col) : null;
    const items = [pre, ...(colLetterArr(col) || [])].filter((it) => it && it.id && AudioPlayer.hasAudio(col.volKey, it.id));
    let total = 0;
    // Volume One said only "30 recordings" (H-halfbaked line 30): its first reading of a letter can be one the build
    // has no baked length for while another reading of it has one. Any timed reading of a letter gives its length.
    for (const it of items) {
      let s = 0;
      for (const r of AudioPlayer.renditionsFor(col.volKey, it, col.label) || []) { s = tracksSeconds(r.tracks); if (s) break; }
      if (!s) return '';
      total += s;
    }
    return sizeWords(col, items.length, total);
  };

  React.useEffect(() => {
    if (typeof window.__loadVotCorpus === 'function') void window.__loadVotCorpus();
    void lengthsReady();
  }, []);
  useStoreVersion(lengthsStore);
  useStoreVersionByName('__votCorpus');

  const collections = typeof COLLECTIONS !== 'undefined' ? COLLECTIONS.filter((collection) => collection.cardId) : [];
  const votReady = votAudioReady();

  // listen.html au-vols: the title in the bar, one card of rows, each saying its length and whether it is kept.
  return (
    <ScreenLayout utility={{ title: 'The Volumes of Truth', onBack, backLabel }}>
      <div className="audio-library-screen listen-screen">
        <ListGroup ariaLabel={collections.length + ' collections'} className="listen-vols">
          {collections.map((collection) => {
            const available = votReady && AudioPlayer.collectionHasAudio(collection.volKey);
            const here = available ? onPhone(collection.volKey) : 0;
            const total = here ? recorded(collection) : 0;
            const all = !!here && !!total && here >= total;
            const part = here && !all ? here + (total ? ' of ' + total : '') + deviceCopy(' on this phone') : '';
            const meta = !votReady ? 'Loading recordings…' : !available ? 'No recordings yet'
              : online ? [sizeLine(collection) || (recorded(collection) ? recorded(collection) + ' recordings' : 'Recordings available'), part].filter(Boolean).join(' · ')
                : all ? 'All ' + total + deviceCopy(' on this phone') : here ? part + ' · go online for the rest' : 'Go online to listen';
            return (
              <ListRow key={collection.volKey} icon={collectionIcon(collection.volKey)} title={collection.label} meta={meta}
                mark={all && online ? { label: deviceCopy('On this phone'), icon: 'check' } : null}
                onClick={() => onOpenCollection(collection.volKey)} />
            );
          })}
        </ListGroup>
        {/* Whose voice reads them: said here, where it applies (it stood on the Listen tab until 12-22), and in Settings. */}
        {onSetLetterReader ? (
          <ListGroup label="Who reads them">
            <ListRow icon="mic" title="Letter voice" value={letterVoiceValue(letterReader)} onClick={() => setVoiceOpen(true)}
              meta={!letterReader || letterReader === 'auto' ? 'Each recording’s own reader' : 'Used wherever that reading exists'} />
          </ListGroup>
        ) : null}
      </div>
      {onSetLetterReader ? (
        <VoicePickSheet open={voiceOpen} onClose={() => setVoiceOpen(false)} title="Letter voice"
          value={letterReader || 'auto'} first={AUTOMATIC_VOICE} onChange={onSetLetterReader} portal note={LETTER_VOICE_NOTE} />
      ) : null}
    </ScreenLayout>
  );
}
