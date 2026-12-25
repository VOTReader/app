// @ts-check
/* The public surface of utils/audio-player.js, pinned before the player was split into
   utils/audio-player/*.js (sweep-2 v15-code-health-12): the split moves code, never the
   contract. What the rest of the app imports is exactly these four names, and the store is
   exactly these methods, in this order. */
import { describe, it, expect } from 'vitest';

const METHODS = [
  'subscribe', 'getVersion', 'getShape', 'getState', 'getPreciseTime', 'needsLine',
  'hasAudio', 'prewarm', 'collectionHasAudio', 'sectionsFor', 'sectionTracks',
  'readerLabel', 'renditionsFor', 'setPreferredReader', 'playbackTracks', 'playableNow', 'listenResume', 'listenHere', 'goesOnWith',
  'playLetter', 'playCollection', 'playSection', 'playBibleBook', 'playPortion', 'portionTracks', 'playSongs', 'holdSong',
  'setShuffle', 'switchSongVersion', 'setRepeat',
  'bibleChapterStart', 'bibleChapterOfTrack', 'placeOf', 'sectionLetterKeyAt', 'sectionOpeningKey', 'liveLetter', 'sectionMarks',
  'playTrack', 'toggle', 'next', 'prev', 'seek', 'skip', 'skipSeconds', 'setSkipSeconds', 'clampSkipSeconds', 'setPlaybackRate',
  'readingRate',   // fix list 14: the Speed sheet shows the reading speed while a song plays
  'getSleepRemainingSeconds', 'setSleepTimer', 'setSleepAtTrackEnd', 'setSleepAtQueueEnd', 'clearSleepTimer',
  'playAt', 'peekRestored', 'playRestoredAt', 'removeUpcoming', 'insertUpcoming', 'moveUpcoming', 'clearUpcoming', 'clearUpcomingWithUndo', 'undoClearUpcoming', 'playNext', 'addToQueue', 'switchVoiceInPlace', 'stop', 'stopWithUndo', 'undoStop', 'finished', 'replayFinished', 'dismissFinished', 'pauseIfPlaying', 'syncKeepAlive',
];

describe('audio-player public surface', () => {
  it('exports exactly AudioPlayer, trackUrl and the two toast ids', async () => {
    const mod = await import('./audio-player.js');
    expect(Object.keys(mod).sort()).toEqual(['AUDIO_TOAST_ID', 'AudioPlayer', 'SONG_OFFLINE_TOAST_ID', 'trackUrl']);
    expect(mod.AUDIO_TOAST_ID).toBe('vot-toast-audio');
    expect(mod.SONG_OFFLINE_TOAST_ID).toBe('vot-toast-song-offline');
    expect(typeof mod.trackUrl).toBe('function');
  });

  it('the store carries the same methods, in the same order, all functions', async () => {
    const { AudioPlayer } = await import('./audio-player.js');
    expect(Object.keys(AudioPlayer)).toEqual(METHODS);
    for (const name of METHODS) expect(typeof AudioPlayer[name], name).toBe('function');
  });

  it('starts idle with the documented state shape', async () => {
    const { AudioPlayer } = await import('./audio-player.js');
    const s = AudioPlayer.getState();
    expect(Object.keys(s).sort()).toEqual(['duration', 'failed', 'qi', 'queue', 'rate', 'repeat', 'restoring', 'shuffle',
      'sleepAtQueueEnd', 'sleepAtTrackEnd', 'sleepEndsAt', 'sleepMinutes', 'sourceLabel', 'sourceMode', 'status', 'time', 'waiting']);
    expect(s.status).toBe('idle');
    expect(AudioPlayer.getState()).toBe(s);   // the live object, never a copy
  });
});
