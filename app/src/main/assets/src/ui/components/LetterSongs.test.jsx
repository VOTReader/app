// @ts-nocheck -- the FakeAudio pattern: a fake player, the real catalog module.
/* Songs of the Letters on a letter page (songs-U3, L4; picture final-05).
   README §7 L4's acceptance: a low-confidence song never shows on its letter;
   the pill plays in 1 tap; letters without songs show no pill. Plus W3-08:
   both pills show a playing state. */
import { beforeEach, afterEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';

const { player, setPlayerState, audio } = vi.hoisted(() => {
  let playerState;
  let ticks = 0;
  const listeners = new Set();
  const audio = { has: true, playable: true };
  const player = {
    subscribe: (fn) => { listeners.add(fn); return () => listeners.delete(fn); },
    getVersion: () => ticks,
    getShape: () => 0,
    /** The 1 Hz clock: getVersion moves, getShape does not (core.js _notifyTick). */
    _tick: () => { ticks++; for (const fn of [...listeners]) fn(); },
    getState: () => playerState,
    hasAudio: vi.fn(() => audio.has),
    playableNow: vi.fn(() => audio.playable),
    toggle: vi.fn(),
    playLetter: vi.fn(),
    playSongs: vi.fn(() => true),
    listenResume: vi.fn(() => null),
  };
  return { player, setPlayerState: (next) => { playerState = next; }, audio };
});
vi.mock('../../utils/audio-player.js', () => ({ AudioPlayer: player }));
const { page } = vi.hoisted(() => ({ page: { open: 0 } }));
vi.mock('./player-open.js', () => ({ requestFullPlayer: () => { page.open += 1; return true; } }));

import { LetterListenRow, LetterSongsCard, LetterWebLinks } from './LetterSongs.jsx';
import { adoptSongCatalog, _resetSongCatalogForTests, SongCatalog } from '../../utils/song-catalog.js';
import { SONG_FIXTURE, TAKES_FIXTURE, VERBATIM_FIXTURE } from '../../utils/song-catalog.fixture.js';
import { NetStatus } from '../../utils/net-status.js';
import * as PlanMode from '../../utils/plan-mode.js';
import { SongKeep } from '../../utils/song-keep.js';

const WTLB = { id: 'come-love-awaits-you', title: 'Come, Love Awaits You' };
const ONE = { id: 'the-letter', title: 'The Letter' };

function catalog(patch = {}) {
  return { ...SONG_FIXTURE, songs: SONG_FIXTURE.songs.map((s) => (patch[s.id] ? { ...s, ...patch[s.id] } : s)) };
}

beforeEach(() => {
  _resetSongCatalogForTests();
  adoptSongCatalog(SONG_FIXTURE);
  audio.has = true;
  audio.playable = true;
  setPlayerState({ queue: [], qi: 0, status: 'idle', time: 0, duration: 0 });
  for (const f of ['hasAudio', 'toggle', 'playLetter', 'playSongs']) player[f].mockClear();
  player.listenResume.mockReset();
  player.listenResume.mockReturnValue(null);
  globalThis.AudioPlayer = player;   // the song lists hear it as it stands on the page (usePlayerShape)
  window.__openSongs = vi.fn();
  page.open = 0;
});

afterEach(() => {
  cleanup();
  NetStatus._reset();
  vi.restoreAllMocks();
  delete window.__openSongs;
  delete globalThis.AudioPlayer;
  _resetSongCatalogForTests();
});

describe('the hero row: LISTEN and HEAR IT SUNG', () => {
  it('shows HEAR IT SUNG beside a filled LISTEN: one tap plays the featured version and opens its page, every other version after it', () => {
    render(<LetterListenRow volKey="wtlb1" letter={WTLB} collectionLabel="Part One" />);
    expect(screen.getByRole('button', { name: 'Listen' }).className).toContain('letter-listen-pill');
    fireEvent.click(screen.getByRole('button', { name: 'Hear it sung' }));
    expect(player.playSongs).toHaveBeenCalledWith({ ids: ['aaaaaaaaaaa1', 'aaaaaaaaaaa2'], startId: 'aaaaaaaaaaa1', label: 'Come, Love Awaits You' });
    expect(page.open).toBe(1);
    fireEvent.click(screen.getByRole('button', { name: 'Listen' }));
    expect(player.playLetter).toHaveBeenCalledWith({ volKey: 'wtlb1', letter: WTLB, collectionLabel: 'Part One' });
  });

  it('from a letter several people sing, by titles of their own, every one of them is queued, the whole letter first', () => {
    adoptSongCatalog(TAKES_FIXTURE);
    const all = ['ddd000000001', 'ccc000000001', 'bbb000000001', 'aaa000000001', 'aaa000000002'];
    render(<LetterListenRow volKey="one" letter={{ id: 'i-am', title: 'And He Shall Be Called I AM' }} collectionLabel="Volume One" />);
    fireEvent.click(screen.getByRole('button', { name: 'Hear it sung' }));
    expect(player.playSongs).toHaveBeenLastCalledWith({ ids: all, startId: all[0], label: 'And He Shall Be Called I AM' });
    cleanup();
    render(<LetterSongsCard volKey="one" letterId="i-am" letterTitle="And He Shall Be Called I AM" />);
    fireEvent.click(screen.getByRole('button', { name: /^I Am The Amen/ }));
    expect(player.playSongs).toHaveBeenLastCalledWith({ ids: all, startId: 'bbb000000001', label: 'And He Shall Be Called I AM' });
  });

  it('inside a plan, Listen plays the plan day and never the rest of the collection', () => {
    const inPlan = vi.spyOn(PlanMode, 'listenInPlan').mockReturnValue(true);
    render(<LetterListenRow volKey="wtlb1" letter={WTLB} collectionLabel="Part One" />);
    fireEvent.click(screen.getByRole('button', { name: 'Listen' }));
    expect(inPlan).toHaveBeenCalledTimes(1);
    expect(player.playLetter).not.toHaveBeenCalled();
  });

  it('a letter with only a LOW-confidence song shows no pill; a letter without songs shows only LISTEN', () => {
    adoptSongCatalog(catalog({ ccccccccccc2: { src: { k: 'letter', id: 'one:the-letter', c: 'l' } } }));
    render(<LetterListenRow volKey="one" letter={ONE} collectionLabel="Volume One" />);
    expect(screen.queryByRole('button', { name: 'Hear it sung' })).toBeNull();
    expect(screen.getByRole('button', { name: 'Listen' })).toBeTruthy();
    cleanup();
    audio.has = false;
    const { container } = render(<LetterListenRow volKey="one" letter={ONE} collectionLabel="Volume One" />);
    expect(container.innerHTML).toBe('');                                     // nothing to hear, no row at all
  });

  it('a medium-confidence song still shows, and the setting turns the song pill off', () => {
    render(<LetterListenRow volKey="one" letter={ONE} collectionLabel="Volume One" />);
    expect(screen.getByRole('button', { name: 'Hear it sung' })).toBeTruthy();
    cleanup();
    render(<LetterListenRow volKey="one" letter={ONE} collectionLabel="Volume One" showSongs={false} />);
    expect(screen.queryByRole('button', { name: 'Hear it sung' })).toBeNull();
  });

  it('both pills show a playing state and pause on a second tap (W3-08)', () => {
    setPlayerState({ queue: [{ key: 'song:aaaaaaaaaaa2' }], qi: 0, status: 'playing' });
    render(<LetterListenRow volKey="wtlb1" letter={WTLB} collectionLabel="Part One" />);
    const sung = screen.getByRole('button', { name: 'Pause the song' });
    expect(sung.hasAttribute('aria-pressed')).toBe(false);   // its name says it: TalkBack made "Listen, Switch" of the two
    expect(sung.textContent).toBe('Pause song');
    fireEvent.click(sung);
    expect(player.toggle).toHaveBeenCalledTimes(1);
    expect(player.playSongs).not.toHaveBeenCalled();
    cleanup();

    setPlayerState({ queue: [{ key: 'wtlb1:come-love-awaits-you' }], qi: 0, status: 'playing' });
    render(<LetterListenRow volKey="wtlb1" letter={WTLB} collectionLabel="Part One" />);
    const listen = screen.getByRole('button', { name: 'Pause the reading' });
    expect(listen.hasAttribute('aria-pressed')).toBe(false);
    expect(screen.getByRole('button', { name: 'Hear it sung' })).toBeTruthy();
    fireEvent.click(listen);
    expect(player.toggle).toHaveBeenCalledTimes(2);
    expect(player.playLetter).not.toHaveBeenCalled();
  });
});

describe('a clock tick does not walk the catalog (structure-n2)', () => {
  it('the hero row asks the catalog for this letter\'s songs once, however often the player ticks', () => {
    const spy = vi.spyOn(SongCatalog, 'songsForLetter');
    render(<LetterListenRow volKey="wtlb1" letter={WTLB} collectionLabel="Part One" />);
    const first = spy.mock.calls.length;
    expect(first).toBe(1);
    for (let i = 0; i < 5; i++) act(() => { player._tick(); });
    expect(spy.mock.calls.length, 'five ticks, no new catalog walk').toBe(first);
    // A new catalog is a real change: the row asks again and follows it.
    act(() => { adoptSongCatalog(catalog({ aaaaaaaaaaa1: { src: { k: 'letter', id: 'one:the-letter', c: 'h' } }, aaaaaaaaaaa2: { src: { k: 'letter', id: 'one:the-letter', c: 'h' } } })); });
    expect(spy.mock.calls.length).toBeGreaterThan(first);
  });

  it('the songs card draws no clock, so a tick does not redraw it', () => {
    render(<LetterSongsCard volKey="wtlb1" letterId={WTLB.id} letterTitle={WTLB.title} />);
    expect(document.querySelector('.letter-songs-card')).not.toBeNull();
    const drawn = vi.spyOn(SongKeep, 'statusOf');   // asked once for each song a drawing shows
    for (let i = 0; i < 5; i++) act(() => { player._tick(); });
    expect(drawn, 'the card was drawn again on a tick').not.toHaveBeenCalled();
  });
});

describe('SONGS FROM THIS LETTER', () => {
  it('names a WTLB entry as an entry (unit="entry"; vot-ui letter-end)', () => {
    render(<LetterSongsCard volKey="wtlb1" letterId={WTLB.id} letterTitle={WTLB.title} unit="entry" />);
    expect(document.querySelector('.letter-songs-card .ui-label').textContent).toBe('Songs from this entry');
  });
  it('a song one person made is a row: a tap plays it and opens its page, and its menu is the one every song has', () => {
    render(<LetterSongsCard volKey="one" letterId={ONE.id} letterTitle={ONE.title} />);
    const card = document.querySelector('.letter-songs-card');
    expect(card.querySelector('.ui-label').textContent).toBe('Songs from this letter');
    fireEvent.click(within(card).getByRole('button', { name: /^The Letter/ }));
    expect(player.playSongs).toHaveBeenCalledWith({ ids: ['ccccccccccc2'], startId: 'ccccccccccc2', label: 'The Letter' });
    expect(page.open).toBe(1);
    expect(window.__openSongs).not.toHaveBeenCalled();
    expect(within(card).getByRole('button', { name: 'More for The Letter' })).toBeTruthy();
  });

  it('a song several people made is a cover for each of them, and a tap plays theirs', () => {
    adoptSongCatalog(catalog({ aaaaaaaaaaa2: { cr: 'Taylor' } }));
    render(<LetterSongsCard volKey="wtlb1" letterId={WTLB.id} letterTitle={WTLB.title} />);
    const faces = within(screen.getByRole('group', { name: 'Versions of Come, Love Awaits You' })).getAllByRole('button');
    expect(faces.map((f) => f.textContent.replace('♪', ''))).toEqual(['hmarie777Country', 'TaylorPop']);
    fireEvent.click(faces[1]);
    expect(player.playSongs).toHaveBeenCalledWith({ ids: ['aaaaaaaaaaa1', 'aaaaaaaaaaa2'], startId: 'aaaaaaaaaaa2', label: WTLB.title });
  });

  /* Corbin 2026-12-27, on "And He Shall Be Called I AM": its card had three songs, "I AM" with 2 versions, and Next brought others
     "but those versions weren't actually selectable on the letter itself but the app clearly knew about" them. */
  describe('a letter whose songs go by several names', () => {
    const I_AM = 'And He Shall Be Called I AM';
    const card = () => render(<LetterSongsCard volKey="one" letterId="i-am" letterTitle={I_AM} />);
    const words = (/** @type {Element} */ n) => [...n.querySelectorAll('.sg-face-title, .sg-face-name, .sg-face-word')].map((x) => x.textContent.replace(/\u00a0/g, ' '));
    const faces = () => [...document.querySelectorAll('.sg-face')];
    const head = () => document.querySelector('.sg-card-head').textContent.replace(/\u00a0/g, ' ');

    it('is one card, called as the letter is: it counts every version, has a cover for each name, and says which are a part', () => {
      adoptSongCatalog(TAKES_FIXTURE);
      card();
      expect(head()).toBe(I_AM + '5 versions');
      expect(document.querySelectorAll('.letter-songs-card .sg-card').length).toBe(1);
      expect(faces().map(words)).toEqual([
        ['Name not known', 'Country'],                      // it goes by the letter's own name: no second one
        ['I am The I AM...', 'YahuShua & The Volumes of Truth', 'Folk', 'Part of the letter'],
        ['I Am The Amen', 'SteadfastRepetition0776', 'Pop', 'Part of the letter'],
        ['I AM', 'Yah’s Beats', '2 versions', 'Part of the letter'],
      ]);
      expect(screen.queryByRole('button', { name: /^All / }), 'all of them are here').toBeNull();
    });

    it('says once, beside the count, what holds for all of them; a single song says it in its row', () => {
      const part = { ...TAKES_FIXTURE, songs: TAKES_FIXTURE.songs.filter((s) => s.id !== 'ddd000000001') };
      adoptSongCatalog(part);
      card();
      expect(head()).toBe(I_AM + '4 versions · Part of the letter');
      expect(faces().flatMap(words)).not.toContain('Part of the letter');
      cleanup();
      adoptSongCatalog({ ...part, songs: part.songs.filter((s) => !/^(aaa|ccc)/.test(s.id)) });
      card();
      expect(document.querySelector('.sg-row-text').textContent.replace(/\u00a0/g, ' ')).toBe('I Am The AmenSteadfastRepetition0776Pop · Part of the letter');
    });

    it('while one of them plays its cover is lit, and the card opens its page instead of beginning at the first', () => {
      adoptSongCatalog(TAKES_FIXTURE);
      setPlayerState({ queue: [{ key: 'song:bbb000000001' }], qi: 0, status: 'playing' });
      card();
      expect(faces().map((f) => f.classList.contains('is-current'))).toEqual([false, false, true, false]);
      fireEvent.click(document.querySelector('.sg-card-head'));
      expect(page.open).toBe(1);
      expect(player.playSongs).not.toHaveBeenCalled();
    });
  });

  it('offers to keep this letter’s songs on the phone, every version, sized from the catalog (K1)', async () => {
    const { SongKeep } = await import('../../utils/song-keep.js');
    globalThis.OfflineSongsStore = { all: async () => [], get: async () => null, put: async () => {}, delete: async () => {} };
    if (!globalThis.indexedDB) globalThis.indexedDB = {};
    SongKeep._reset();
    try {
      render(<LetterSongsCard volKey="wtlb1" letterId={WTLB.id} letterTitle={WTLB.title} />);
      expect(screen.getByRole('button', { name: 'Download all versions · 6 MB' })).toBeTruthy();
      cleanup();
      // One of them read aloud: it counts them all, in both groups (songs-12).
      const two = catalog({ aaaaaaaaaaa2: { dv: 'spoken' } });
      adoptSongCatalog({ ...two, songs: two.songs.concat({ ...two.songs.find((s) => s.id === 'aaaaaaaaaaa2'), id: 'aaaaaaaaaaa9' }) });
      render(<LetterSongsCard volKey="wtlb1" letterId={WTLB.id} letterTitle={WTLB.title} />);
      expect(screen.getByRole('button', { name: /^Download all 3 · / })).toBeTruthy();
    } finally { delete globalThis.OfflineSongsStore; SongKeep._reset(); }
  });

  it('renders nothing for a letter without songs, or with the setting off', () => {
    const { container } = render(<LetterSongsCard volKey="two" letterId="none" />);
    expect(container.innerHTML).toBe('');
    cleanup();
    const off = render(<LetterSongsCard volKey="wtlb1" letterId={WTLB.id} showSongs={false} />);
    expect(off.container.innerHTML).toBe('');
  });
});

/* The verbatim gate (Corbin 2026-09-25): "Hear it sung" and the letter's songs card offer ONLY songs that sing
   the letter's own words, never a musical interpretation. Golden: "Born Again" (Rock, hmarie777, 620080f78d26)
   sings wholly new lyrics (vb 0, vs false). */
/* 12-22: the catalog lands after the letter is drawn, and the pill then took a row of its own and pushed the letter's
   first line down 52 px. */
describe('the pill never pushes the letter down', () => {
  const had = /** @type {PropertyDescriptor} */ (Object.getOwnPropertyDescriptor(HTMLElement.prototype, 'offsetHeight'));
  const heights = (/** @type {number} */ withPill) => Object.defineProperty(HTMLElement.prototype, 'offsetHeight', {
    configurable: true, get() { return this.querySelector('.letter-sung-pill') ? withPill : 40; } });
  const row = () => <LetterListenRow volKey="wtlb1" letter={WTLB} collectionLabel="Part One" />;
  const pill = () => screen.queryByRole('button', { name: 'Hear it sung' });
  beforeEach(() => { _resetSongCatalogForTests(); localStorage.removeItem('vot-sung-letters'); });
  afterEach(() => { Object.defineProperty(HTMLElement.prototype, 'offsetHeight', had); localStorage.removeItem('vot-sung-letters'); vi.unstubAllGlobals(); });

  it('a letter this phone knows is sung has the pill from the first drawing, and a tap waits for the catalog', async () => {
    let answer = (/** @type {any} */ _v) => {};
    vi.stubGlobal('fetch', vi.fn(() => new Promise((ok) => { answer = ok; })));
    localStorage.setItem('vot-sung-letters', '["wtlb1:come-love-awaits-you"]');
    render(row());
    fireEvent.click(/** @type {Element} */ (pill()));
    expect(player.playSongs).not.toHaveBeenCalled();
    expect(/** @type {Element} */ (pill()).textContent).toBe('Loading…');
    await act(async () => { answer(new Response(JSON.stringify(SONG_FIXTURE), { status: 200 })); await SongCatalog.load(); });
    expect(player.playSongs).toHaveBeenCalledTimes(1);
    expect(/** @type {any} */ (player.playSongs.mock.calls)[0][0].ids.length).toBeGreaterThan(0);
    expect(JSON.parse(localStorage.getItem('vot-sung-letters') || '[]')).toContain('wtlb1:come-love-awaits-you');
  });

  it('a pill nobody knew of comes in only where the row has room for it, and is there the next time', () => {
    vi.stubGlobal('fetch', vi.fn(() => new Promise(() => {})));
    heights(92);
    const first = render(row());
    act(() => { adoptSongCatalog(SONG_FIXTURE); });
    expect(pill()).toBeNull();
    first.unmount();
    render(row());
    expect(pill()).not.toBeNull();
    cleanup();
    _resetSongCatalogForTests();
    heights(40);
    render(row());
    act(() => { adoptSongCatalog(SONG_FIXTURE); });
    expect(pill(), 'beside Listen, in the same row').not.toBeNull();
  });
});

describe('the verbatim gate', () => {
  const BORN_AGAIN = { id: 'born-again', title: 'Born Again' };
  const KINGDOM = { id: 'the-kingdom', title: 'The Kingdom' };
  beforeEach(() => { adoptSongCatalog(VERBATIM_FIXTURE); });

  it('(golden) the letter three:born-again shows NO Hear it sung and no card row', () => {
    render(<LetterListenRow volKey="three" letter={BORN_AGAIN} collectionLabel="Volume Three" />);
    expect(screen.queryByRole('button', { name: 'Hear it sung' })).toBeNull();
    expect(screen.getByRole('button', { name: 'Listen' })).toBeTruthy();     // the reading stays
    cleanup();
    const card = render(<LetterSongsCard volKey="three" letterId="born-again" letterTitle="Born Again" />);
    expect(card.container.innerHTML).toBe('');
  });

  it('a verbatim song (Come, Love Awaits You, Country) keeps the pill and the card', () => {
    render(<LetterListenRow volKey="wtlb1" letter={WTLB} collectionLabel="Part One" />);
    fireEvent.click(screen.getByRole('button', { name: 'Hear it sung' }));
    expect(player.playSongs).toHaveBeenCalledWith({ ids: ['179aabfb6748'], startId: '179aabfb6748', label: 'Come, Love Awaits You' });
    cleanup();
    render(<LetterSongsCard volKey="wtlb1" letterId={WTLB.id} letterTitle={WTLB.title} />);
    expect(document.querySelectorAll('.letter-songs-card .sg-row').length).toBe(1);
  });

  it('a mixed family: the pill and the card play its verbatim vfeat, never the featured interpretation', () => {
    render(<LetterListenRow volKey="wtlb1" letter={KINGDOM} collectionLabel="Part One" />);
    fireEvent.click(screen.getByRole('button', { name: 'Hear it sung' }));
    expect(player.playSongs).toHaveBeenLastCalledWith({ ids: ['00000000cab2'], startId: '00000000cab2', label: 'The Kingdom' });
    cleanup();
    player.playSongs.mockClear();
    render(<LetterSongsCard volKey="wtlb1" letterId={KINGDOM.id} letterTitle={KINGDOM.title} />);
    fireEvent.click(document.querySelector('.letter-songs-card .sg-row-main'));
    expect(player.playSongs).toHaveBeenLastCalledWith({ ids: ['00000000cab2'], startId: '00000000cab2', label: 'The Kingdom' });
  });

  it('a catalog row with no vs field counts as false: no pill, no card', () => {
    render(<LetterListenRow volKey="one" letter={{ id: 'old-letter', title: 'Old Letter' }} collectionLabel="Volume One" />);
    expect(screen.queryByRole('button', { name: 'Hear it sung' })).toBeNull();
    cleanup();
    const card = render(<LetterSongsCard volKey="one" letterId="old-letter" />);
    expect(card.container.innerHTML).toBe('');
  });

  /* Corbin 2026-12-23, on Letter 63: "Hear it sung is actually just the audio recording for this letter". The row is
     the live catalog's of that day (b680c925aeed), trimmed: a voice reading the letter word for word. */
  const LETTER63 = { id: 'intrinsically-and-intimately-intertwined', title: 'Intrinsically and Intimately Intertwined' };
  const SRC63 = { k: 'letter', id: 'flock:' + LETTER63.id, c: 'm' };
  const spokenRow = (o) => ({ id: 'b680c925aeed', t: LETTER63.title, f: 'letter-63', v: '', st: ['spoken'], dl: 'spoken', dv: 'spoken-music', lang: 'en',
    src: SRC63, d: 199.7, b: 1992042, sh: 15, cr: null, lyr: 2, rd: null, fs: '2026-11-21', hid: false, dup: null, vb: 0.88, vs: true, bs: 'letter-words', ...o });
  const family63 = (/** @type {string} */ id, /** @type {any} */ s) => ({ id, t: s.t, feat: s.id, n: 1, col: 'flock', src: SRC63, lb: 'letter words', vs: true, vfeat: s.id, nvs: 1 });
  const with63 = (/** @type {any[]} */ rows, /** @type {any[]} */ fams) => adoptSongCatalog({ ...VERBATIM_FIXTURE, songs: VERBATIM_FIXTURE.songs.concat(rows), families: VERBATIM_FIXTURE.families.concat(fams) });
  const labels = () => Array.from(document.querySelectorAll('.letter-songs-card .ui-label')).map((n) => n.textContent);

  it('(golden) a letter that is only read aloud has no Hear it sung: the recording is under Read with music', () => {
    with63([spokenRow({})], [family63('letter-63', spokenRow({}))]);
    render(<LetterListenRow volKey="flock" letter={LETTER63} collectionLabel="Letters to The Lord's Little Flock" />);
    expect(screen.queryByRole('button', { name: 'Hear it sung' })).toBeNull();
    expect(screen.getByRole('button', { name: 'Listen' })).toBeTruthy();
    expect(JSON.parse(localStorage.getItem('vot-sung-letters') || '[]')).not.toContain(SRC63.id);
    cleanup();
    render(<LetterSongsCard volKey="flock" letterId={LETTER63.id} letterTitle={LETTER63.title} />);
    expect(labels()).toEqual(['Read with music']);
    fireEvent.click(document.querySelector('.letter-songs-card .sg-row-main'));
    expect(player.playSongs).toHaveBeenLastCalledWith({ ids: ['b680c925aeed'], startId: 'b680c925aeed', label: LETTER63.title });
  });

  it('a reading with no music in it is not said to have some: the heading is Read aloud (the catalog of 12-24)', () => {
    const plain = spokenRow({ id: '630000000003', f: 'letter-63-c', dv: 'spoken' });
    with63([plain], [family63('letter-63-c', plain)]);
    render(<LetterSongsCard volKey="flock" letterId={LETTER63.id} letterTitle={LETTER63.title} />);
    expect(labels()).toEqual(['Read aloud']);
    expect(document.querySelector('.letter-songs-card .sg-row').textContent, 'its length, and no sound').toMatch(/Intertwined.*3:2\d$/);
    cleanup();
    with63([spokenRow({}), plain], [family63('letter-63', spokenRow({})), family63('letter-63-c', plain)]);
    render(<LetterSongsCard volKey="flock" letterId={LETTER63.id} letterTitle={LETTER63.title} />);
    expect(labels()).toEqual(['Read aloud']);
  });

  it('a letter both sung and read aloud: Hear it sung and the songs play the sung ones only, even where the family leads with the spoken take', () => {
    const sung = spokenRow({ id: '630000000001', dl: 'sung', dv: 'sung', v: 'Folk', st: ['folk'] });
    const other = spokenRow({ id: '630000000002', f: 'letter-63-b', v: 'Spoken' });
    with63([spokenRow({}), sung, other], [{ ...family63('letter-63', spokenRow({})), n: 2, nvs: 2 }, family63('letter-63-b', other)]);
    render(<LetterListenRow volKey="flock" letter={LETTER63} collectionLabel="Letters to The Lord's Little Flock" />);
    fireEvent.click(screen.getByRole('button', { name: 'Hear it sung' }));
    expect(player.playSongs).toHaveBeenLastCalledWith({ ids: ['630000000001'], startId: '630000000001', label: LETTER63.title });
    cleanup();
    render(<LetterSongsCard volKey="flock" letterId={LETTER63.id} letterTitle={LETTER63.title} />);
    expect(labels()).toEqual(['Songs from this letter', 'Read with music']);
    const rows = document.querySelectorAll('.letter-songs-card .sg-row-main');
    fireEvent.click(rows[0]);
    expect(player.playSongs).toHaveBeenLastCalledWith(expect.objectContaining({ ids: ['630000000001'], startId: '630000000001' }));
    fireEvent.click(rows[rows.length - 1]);
    const last = /** @type {any} */ (player.playSongs.mock.calls.at(-1))[0];
    expect([...last.ids].sort()).toEqual(['630000000002', 'b680c925aeed']);
    // The take that plays lights its own row and not the other group's.
    cleanup();
    setPlayerState({ queue: [{ key: 'song:b680c925aeed' }], qi: 0, status: 'playing' });
    render(<LetterSongsCard volKey="flock" letterId={LETTER63.id} letterTitle={LETTER63.title} />);
    expect(Array.from(document.querySelectorAll('.letter-songs-card .sg-row')).filter((n) => n.classList.contains('is-current')).length).toBe(1);
  });

  it('the card holds the verbatim recordings only', () => {
    const extra = ['v1', 'v2', 'v3', 'i1', 'i2'].map((f, i) => ({
      id: '00000000ee0' + (i + 1), t: 'Extra ' + f, f, v: 'Pop', st: ['pop'], dl: 'sung', lang: 'en',
      src: { k: 'letter', id: 'wtlb1:come-love-awaits-you', c: 'h' }, d: 100, b: 1, sh: 1, cr: null, lyr: 0, rd: null, fs: '2025-09-21', hid: false, dup: null,
      vb: f[0] === 'v' ? 0.9 : 0.1, vs: f[0] === 'v',
    }));
    adoptSongCatalog({ ...VERBATIM_FIXTURE, songs: VERBATIM_FIXTURE.songs.concat(extra),
      families: VERBATIM_FIXTURE.families.concat(extra.map((s) => ({ id: s.f, t: s.t, feat: s.id, n: 1, col: 'wtlb1', src: s.src, lb: '', vs: s.vs, vfeat: s.vs ? s.id : null, nvs: s.vs ? 1 : 0 }))) });
    render(<LetterSongsCard volKey="wtlb1" letterId={WTLB.id} letterTitle={WTLB.title} />);
    expect(document.querySelector('.sg-card-n').textContent).toMatch(/^4\sversions$/);
    expect(Array.from(document.querySelectorAll('.sg-face-title')).map((n) => n.textContent)).toEqual(['Extra v1', 'Extra v2', 'Extra v3']);
  });
});

/* OFFLINE (Corbin 2026-10-05: "Disable certain features when offline, listen, ai songs, etc"): a pill that cannot
   make sound with no network is disabled, one calm line says why, and what is on the phone stays live. */
describe('the hero row offline', () => {
  it('online, nothing is disabled and no line shows', () => {
    render(<LetterListenRow volKey="wtlb1" letter={WTLB} collectionLabel="Part One" />);
    expect(screen.getByRole('button', { name: 'Listen' }).disabled).toBe(false);
    expect(screen.getByRole('button', { name: 'Hear it sung' }).disabled).toBe(false);
    expect(screen.queryByRole('status')).toBeNull();
  });

  it('offline with nothing on the phone: both pills disabled, one line says why', () => {
    audio.playable = false;
    NetStatus.reportFailure();
    render(<LetterListenRow volKey="wtlb1" letter={WTLB} collectionLabel="Part One" />);
    // D4b (picture 15): the reading's pill says Not on this phone.
    expect(screen.getByRole('button', { name: 'Not on this phone' }).disabled).toBe(true);
    expect(screen.getByRole('button', { name: 'Hear it sung' }).disabled).toBe(true);
    expect(screen.getByRole('status').textContent).toBe('You’re offline. This reading and its songs aren’t on this phone.');
    fireEvent.click(screen.getByRole('button', { name: 'Not on this phone' }));
    expect(player.playLetter).not.toHaveBeenCalled();
  });

  it('offline with the reading downloaded: Listen stays live, only the songs go quiet', () => {
    audio.playable = true;
    NetStatus.reportFailure();
    render(<LetterListenRow volKey="wtlb1" letter={WTLB} collectionLabel="Part One" />);
    expect(screen.getByRole('button', { name: 'Listen' }).disabled).toBe(false);
    expect(screen.getByRole('button', { name: 'Hear it sung' }).disabled).toBe(true);
    expect(screen.getByRole('status').textContent).toBe('You’re offline. The songs of this letter aren’t on this phone.');
  });

  it('offline with a song kept: Hear it sung stays live', () => {
    audio.playable = false;
    vi.spyOn(SongKeep, 'isKept').mockImplementation((id) => id === 'aaaaaaaaaaa2');
    NetStatus.reportFailure();
    render(<LetterListenRow volKey="wtlb1" letter={WTLB} collectionLabel="Part One" />);
    expect(screen.getByRole('button', { name: 'Hear it sung' }).disabled).toBe(false);
    expect(screen.getByRole('status').textContent).toBe('You’re offline. This isn’t on this phone.');
    fireEvent.click(screen.getByRole('button', { name: 'Hear it sung' }));   // and plays that one, not the letter's first
    expect(player.playSongs).toHaveBeenLastCalledWith({ ids: ['aaaaaaaaaaa1', 'aaaaaaaaaaa2'], startId: 'aaaaaaaaaaa2', label: 'Come, Love Awaits You' });
  });

  it('offline the song under the letter stands for its version on the phone, the moment the signal goes', () => {
    vi.spyOn(SongKeep, 'isKept').mockImplementation((id) => id === 'aaaaaaaaaaa2');
    vi.spyOn(SongKeep, 'statusOf').mockImplementation((id) => (id === 'aaaaaaaaaaa2' ? 'kept' : ''));
    render(<LetterSongsCard volKey="wtlb1" letterId={WTLB.id} letterTitle={WTLB.title} />);
    act(() => { NetStatus.reportFailure(); });
    const row = document.querySelector('.sg-row-main');
    expect(row.disabled).toBe(false);
    fireEvent.click(row);
    expect(player.playSongs).toHaveBeenLastCalledWith({ ids: ['aaaaaaaaaaa1', 'aaaaaaaaaaa2'], startId: 'aaaaaaaaaaa2', label: 'Come, Love Awaits You' });
  });

  it('the row comes back when the network does', () => {
    audio.playable = false;
    NetStatus.reportFailure();
    render(<LetterListenRow volKey="wtlb1" letter={WTLB} collectionLabel="Part One" />);
    expect(screen.getByRole('button', { name: 'Not on this phone' }).disabled).toBe(true);
    audio.playable = true;
    act(() => { window.dispatchEvent(new Event('online')); });
    expect(screen.getByRole('button', { name: 'Listen' }).disabled).toBe(false);
    expect(screen.queryByRole('status')).toBeNull();
  });

  it('the reading already playing can always pause', () => {
    audio.playable = false;
    setPlayerState({ queue: [{ key: 'wtlb1:come-love-awaits-you' }], qi: 0, status: 'playing', time: 3, duration: 60 });
    NetStatus.reportFailure();
    render(<LetterListenRow volKey="wtlb1" letter={WTLB} collectionLabel="Part One" />);
    expect(screen.getByRole('button', { name: 'Pause the reading' }).disabled).toBe(false);
  });
});

/* ra4 (Corbin 2026-10-14): Listen becomes "Continue · N min left" when a Listen tap would pick the reading up
   part-way. The player answers what the tap would resume (listenResume); a reading already loaded and paused
   here resumes from the bar's own clock. */
describe('the hero row: RESUME · N MIN LEFT (ra4)', () => {
  it('a saved place relabels LISTEN with the minutes left, and the tap still plays the letter', () => {
    player.listenResume.mockReturnValue({ at: 595, left: 1205 });
    render(<LetterListenRow volKey="one" letter={ONE} collectionLabel="Volume One" />);
    expect(player.listenResume).toHaveBeenCalledWith({ volKey: 'one', letter: ONE, collectionLabel: 'Volume One' });
    const pill = screen.getByRole('button', { name: 'Continue · 20 min left' });
    expect(pill.textContent).toBe('Continue · 20 min left');
    expect(pill.className).toContain('letter-listen-pill');
    fireEvent.click(pill);
    expect(player.playLetter).toHaveBeenCalledWith({ volKey: 'one', letter: ONE, collectionLabel: 'Volume One' });
  });

  it('under a minute left still says 1 min; a length never learned says Resume alone', () => {
    player.listenResume.mockReturnValue({ at: 100, left: 20 });
    render(<LetterListenRow volKey="one" letter={ONE} collectionLabel="Volume One" />);
    expect(screen.getByRole('button', { name: 'Continue · 1 min left' })).toBeTruthy();
    cleanup();
    player.listenResume.mockReturnValue({ at: 100, left: 0 });
    render(<LetterListenRow volKey="one" letter={ONE} collectionLabel="Volume One" />);
    expect(screen.getByRole('button', { name: 'Continue' })).toBeTruthy();
  });

  it('no saved place keeps the plain LISTEN', () => {
    player.listenResume.mockReturnValue(null);
    render(<LetterListenRow volKey="one" letter={ONE} collectionLabel="Volume One" />);
    expect(screen.getByRole('button', { name: 'Listen' })).toBeTruthy();
  });

  it('this reading loaded and paused part-way resumes from the bar\'s clock, and the tap un-pauses it', () => {
    setPlayerState({ queue: [{ key: 'one:the-letter' }], qi: 0, status: 'paused', time: 300, duration: 900 });
    render(<LetterListenRow volKey="one" letter={ONE} collectionLabel="Volume One" />);
    fireEvent.click(screen.getByRole('button', { name: 'Continue · 10 min left' }));
    expect(player.toggle).toHaveBeenCalledTimes(1);
    expect(player.playLetter).not.toHaveBeenCalled();
  });

  it('playing still shows Pause', () => {
    player.listenResume.mockReturnValue({ at: 595, left: 1205 });
    setPlayerState({ queue: [{ key: 'one:the-letter' }], qi: 0, status: 'playing', time: 300, duration: 900 });
    render(<LetterListenRow volKey="one" letter={ONE} collectionLabel="Volume One" />);
    expect(screen.getByRole('button', { name: 'Pause the reading' }).textContent).toBe('Pause');
  });
});

/* U10.2 (UX sweep 2026-10-22): on a slow network the letter's pill said PAUSE at 0:00 for 20 to 30 s. */
describe('the hero row while the reading loads (U10.2)', () => {
  const LOADING = { queue: [{ key: 'one:the-letter', url: 'https://example.test/one.mp3' }], qi: 0, status: 'loading', time: 0, duration: 0 };

  it('says Loading…, not Pause, and the tap takes the start back', () => {
    setPlayerState(LOADING);
    render(<LetterListenRow volKey="one" letter={ONE} collectionLabel="Volume One" />);
    const pill = screen.getByRole('button', { name: 'Loading the recording' });
    expect(pill.textContent).toBe('Loading…');
    expect(pill.hasAttribute('aria-pressed')).toBe(false);
    expect(pill.getAttribute('aria-busy')).toBe('true');
    fireEvent.click(pill);
    expect(player.toggle).toHaveBeenCalledTimes(1);
    expect(player.playLetter).not.toHaveBeenCalled();
  });

  it('after about 8 s says Still loading · Cancel; once it plays, Pause', () => {
    vi.useFakeTimers();
    try {
      setPlayerState(LOADING);
      const { rerender } = render(<LetterListenRow volKey="one" letter={ONE} collectionLabel="Volume One" />);
      act(() => { vi.advanceTimersByTime(8100); });
      expect(screen.getByRole('button', { name: 'Still loading. Cancel' }).textContent).toBe('Still loading · Cancel');
      setPlayerState({ ...LOADING, status: 'playing', time: 1, duration: 900 });
      rerender(<LetterListenRow volKey="one" letter={ONE} collectionLabel="Volume One" />);
      expect(screen.getByRole('button', { name: 'Pause the reading' }).textContent).toBe('Pause');
    } finally {
      vi.useRealTimers();
    }
  });
});

/* Downloads brief 2026-10-23, section 7 item 5: the letter's Audio card (an outside recording, SoundCloud) opened a
   web page that could not load offline, beside the hero that said why it could not play. */
describe('the outside audio links of a letter', () => {
  const LINKS = { audioUrl: 'https://example.org/a.mp3', soundcloudUrl: 'https://soundcloud.com/x/y' };
  it('online: both links show', () => {
    render(<LetterWebLinks letter={LINKS} />);
    expect(screen.getByRole('link', { name: 'Audio recording' }).getAttribute('href')).toBe(LINKS.audioUrl);
    expect(screen.getByRole('link', { name: 'SoundCloud' }).getAttribute('href')).toBe(LINKS.soundcloudUrl);
  });
  it('offline: the card is gone, and it comes back with the network', () => {
    NetStatus.reportFailure();
    const { container } = render(<LetterWebLinks letter={LINKS} />);
    expect(container.textContent).toBe('');
    act(() => { NetStatus.reportOk(); });
    expect(screen.queryByRole('link', { name: 'SoundCloud' })).not.toBeNull();
  });
  it('a name with a word half a row cannot hold stands on a row of its own; capitals are wider (12-25)', () => {
    const wide = (/** @type {string} */ label) => { const { container, unmount } = render(<LetterWebLinks letter={{ videos: [{ label, url: 'https://x.y' }] }} />); const is = !!container.querySelector('.is-wide'); unmount(); return is; };
    expect([wide('ETERNAL PUNISHMENT'), wide('Everlasting Righteousness'), wide('With music'), wide('Eternal Punishment')]).toEqual([true, true, false, false]);
  });
  /* letters-2-13: 18 letters whose page links the channel and no film had no row, two with a film had one their page has not. */
  it('the channel stands with a film of the letter, or where the letter says its page has it or has it not', () => {
    const film = { videoVoiceUrl: 'https://y.t/v' }, rows = (/** @type {any} */ letter) => { const { container, unmount } = render(<LetterWebLinks letter={letter} />); const out = [...container.querySelectorAll('a')].map((a) => a.textContent); unmount(); return out; };
    expect(rows(film)).toEqual(['Video with voice over', 'YouTube channel']);
    expect(rows({ ...film, channel: false })).toEqual(['Video with voice over']);
    expect(rows({ channel: true })).toEqual(['YouTube channel']);
    expect(rows({ ...LINKS })).toEqual(['Audio recording', 'SoundCloud']);
  });
  it('every row in its order, the website\'s own names for what the app has no word for', () => {
    render(<LetterWebLinks letter={{ ...LINKS, recordings: [{ label: 'Part Two', url: 'https://x.y/2' }], videoVoiceUrl: 'https://y.t/v', videoVoiceLabel: 'Ten Part Video Series', videoMusicUrl: 'https://y.t/m', videos: [{ label: 'Music Video1 (with lyrics)', url: 'https://y.t/1' }] }} />);
    expect(screen.getAllByRole('link').map((a) => [a.textContent, a.getAttribute('href')])).toEqual([['Audio recording', LINKS.audioUrl], ['SoundCloud', LINKS.soundcloudUrl], ['Part Two', 'https://x.y/2'],
      ['Ten Part Video Series', 'https://y.t/v'], ['Video set to music', 'https://y.t/m'], ['Music Video1 (with lyrics)', 'https://y.t/1'], ['YouTube channel', 'https://www.youtube.com/user/trumpetcallofgod']]);
  });
  it('a letter with neither link renders nothing', () => {
    const { container } = render(<LetterWebLinks letter={{}} />);
    expect(container.textContent).toBe('');
  });
});
