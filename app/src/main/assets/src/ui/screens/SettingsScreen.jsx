import { settingsGlance, daysAgo } from '../../utils/settings-glance.js';
import { letterVoiceOptions } from './AudioLibraryScreen.jsx';
import { VoicePickSheet, LETTER_VOICE_NOTE } from '../components/VoicePicker.jsx';
import { createBackupFlow, canSendBackup } from '../../utils/backup-flow.js';
import { OfflineAudio } from '../../utils/offline-audio.js';
import { canTell } from '../../utils/download-gate.js';
import { downloadedAudioSummary, downloadedAudioWords, clearDownloadedAudio } from '../../utils/downloaded-audio.js';
import { OfflineLibraryStatus, OfflineLibraryReady } from '../components/OfflineLibraryBanner.jsx';
import { useBuildInfo, versionWords } from '../components/about-parts.jsx';
import { TOUR_LENGTH } from '../../utils/tour-steps.js';
import { OfflineEditionsRow } from '../components/OfflineEditionsRow.jsx';
import { IN_PLAYER } from '../components/player-open.js';
import { OfflineEditions, editionShownLabel } from '../../utils/offline-editions.js';
import { translationName, translationSheetOptions } from '../../data/translations.js';
import { OPEN_YOUR_DATA_EVENT, takeYourDataAsk } from '../../utils/your-data-link.js';
import { passageLinkFor, PUBLIC_APP_URL, wordsPicked } from '../../utils/passage-link.js';
import { siteUrl, pageTarget } from '../../utils/site-link.js';
import { passageSourceFor } from '../../utils/passage-copy.js';
import { gardenSizes, gardenSizesNote } from '../../utils/garden.js';
import { LINE_SPACINGS, lineSpacingOf } from '../../utils/line-spacing.js';
import { SCRIPTURE_CHOICES, LETTER_CHOICES, endingChoice, endingKey, linkAtWords, linkTarget, sharedText } from '../../utils/share-ending.js';
import { AudioPlayer } from '../../utils/audio-player.js';
import { UiIcon } from '../components/UiIcon.jsx';
import { ListRow, Segmented, SectionLabel, UiButton, whole } from '../components/UiParts.jsx';
import { ActionSheet, SelectSheet } from '../components/SelectField.jsx';
import { TranslationSheet } from '../components/TranslationSheet.jsx';
import { useMedia } from '../../hooks/use-media.js';
import { SettingsNavRow, SettingsStepRow, SetRowText, DataRow, Toggle } from '../components/SettingsRow.jsx';
import { settingsFindContext, SettingsSection, Findable, findMatches, typedWords, useSettingsFind } from '../components/settings-find.jsx';
import { InstallRow, InstallSteps, installFlowNow } from '../components/InstallCard.jsx';
import { MovePhoneSheet, moveTitle } from '../components/MovePhoneSheet.jsx';
import { phoneIsEmpty } from '../../utils/phone-empty.js';
import { ReadProgressItems } from '../components/ReadProgressItems.jsx';
import { phoneTextScale, seedTextScale } from '../../utils/phone-text-scale.js';
import { useStoreVersionByName, useStoreVersion } from '../../hooks/use-store-version.js';
import { useLazyCorpus, useStudies } from '../../hooks/use-lazy-corpus.js';
import { byHand, deviceCopy, deviceWord } from '../../utils/device-word.js';
import { hasGoogleBar } from '../sheets/google-bar.js';
import { openWrite } from '../../utils/write-door.js';
import { useGroupWordStats } from '../../hooks/use-group-word-stats.js';
import { fillPct, groupBooks, tallyGroup } from '../../utils/progress-stats.js';
import { twinRead } from '../../hooks/use-one-read-mark.js';
import { countOf } from '../../utils/download-tree.js';
import { phoneSize } from '../../utils/format-bytes.js';
import { describeMissingMedia, SESSION_ONLY_LINE } from '../../utils/backup-verify.js';
import { canHighlight } from '../../utils/css-highlight.js';
import { useRouteSubpage } from '../../hooks/use-route-focus.js';
import { useInnerBack } from '../../hooks/use-inner-back.js';
import { useInnerPlace } from '../../hooks/use-inner-place.js';
import { useSlider } from '../../hooks/use-slider.js';
import { keepView, viewOf } from '../../utils/tab-view.js';
import { canFullScreen } from '../../utils/fullscreen-gesture-event.js';
import { leaveAddress } from '../../utils/opening.js';

/* The groups' titles, on the root and in the bar of each group's screen. */
const GROUP_TITLES = {
  appearance: 'Appearance', reading: 'Reading', listening: 'Listening', autoscroll: 'Auto-scroll',
  // intuit-fix #74: named for what a reader looks for
  features: 'Search, tabs and history', share: 'Sharing', garden: 'The Garden', data: 'Your data',
  progress: 'Reading progress', help: 'Help',
};

/* settings.fontScale is the --font-scale multiplier as a string. The app takes the size as the hand lifts; meanwhile
   the preview line shows it. Icons and bars have fixed sizes in app.css. */
/* The same limits as in use-settings.js and index.html's boot script. */
function clampFontScale(v) {
  const f = parseFloat(String(v));
  return Number.isFinite(f) ? Math.min(3, Math.max(0.8, f)) : 1;
}

const SIZE_WORDS = '“Your word is a lamp to my feet and a light to my path.”';

function TextSizeSliderRow({ value, onChange }) {
  const set = clampFontScale(value);
  // Set as the hand lifts: a page growing under the finger would carry the slider away. The preview keeps its room
  // meanwhile.
  const { at: v, held, bind } = useSlider(set, (n) => onChange(String(n)), true);
  const pct = Math.round(v * 100);
  // Who never chose starts at the phone's or browser's own size, and the number says so.
  const own = React.useMemo(() => seedTextScale(phoneTextScale()), []);
  const ownWords = own === null || Math.abs(parseFloat(own) - v) > 0.005 ? ''
    : ' · ' + (PlatformBridge.isAndroid ? deviceCopy('Your phone’s own size') : 'Your browser’s own size');
  return (
    <div className="settings-row ws1-txtsize">
      {/* WS1 settings (st-look): the one preview on top, the slider between a small and a large A, the value under it. */}
      <div className={'txtsize-preview' + (held ? ' is-held' : '')}>
        <span>{SIZE_WORDS}</span>
        {held ? <span aria-hidden="true" style={{ fontSize: v / set + 'em' }}>{SIZE_WORDS}</span> : null}
      </div>
      <div className="txtsize-controls">
        <span className="ws1-a is-small" aria-hidden="true">A</span>
        <input
          type="range"
          className="txtsize-slider"
          min="0.8"
          max="3"
          step="0.05"
          value={v}
          {...bind}
          style={/** @type {any} */ ({ '--at': (v - 0.8) / 2.2 })}
          aria-label="Text size"
          aria-valuetext={pct === 100 ? 'Standard' : pct + ' percent'}
        />
        <span className="ws1-a is-large" aria-hidden="true">A</span>
      </div>
      <div className="ws1-txtsize-foot">
        <span className="txtsize-value">{pct === 100 ? 'Standard · 100%' : pct + '%' + ownWords}</span>
        <span className="settings-row-grow" />
        {/* only away from 100% */}
        {pct !== 100 && (
          <button
            type="button"
            className="ui-link txtsize-reset"
            aria-label="Reset to 100%"
            onClick={() => onChange("1")}
          >Reset</button>
        )}
      </div>
    </div>
  );
}

/* Kept in LINES A MINUTE, not pixels, so the pace is the same at every text size; the controller works out the pixels
   from the height of a line. No words a minute here: that depends on the page, and the reading pill shows it. */
function AutoScrollDwellRow({ value, onChange }) {
  // The wait at the end of the page, half a second a step, 0 to 15 s.
  const ms = clampEndDwell(value);
  const secs = Math.round(ms / 100) / 10;
  const set = (/** @type {number} */ n) => onChange(String(clampEndDwell(n)));
  return (
    <SettingsStepRow label="Wait before the next page"
      find="auto continue pause dwell countdown shows play button cancel stops" value={secs === 0 ? 'None' : secs + ' s'}
      lessLabel="Shorter wait" moreLabel="Longer wait" lessDisabled={ms <= 0} moreDisabled={ms >= 15000}
      onLess={() => set(ms - 500)} onMore={() => set(ms + 500)} />
  );
}

function AutoScrollSpeedRow({ value, onChange }) {
  const v = clampLpm(value);
  const set = (/** @type {number} */ n) => onChange(String(clampLpm(n)));
  const { bind } = useSlider(v, set);
  return (
    <Findable text="speed scroll lines minute pace fast slow">
      <div className="settings-row ws2-speed">
        <div className="settings-row-head">
          <span className="settings-row-label">{v + (v === 1 ? ' line a minute' : ' lines a minute')}</span>
          <span className="settings-row-grow" />
          {v !== 16 ? <button type="button" className="ui-link txtsize-reset" onClick={() => onChange('16')}>Reset</button> : null}
        </div>
        <div className="txtsize-controls">
          <button type="button" className="settings-step-btn" aria-label="Slower" disabled={v <= 4} onClick={() => set(v - 1)}><UiIcon name="minus" size="sm" /></button>
          <input type="range" className="txtsize-slider" min="4" max="40" step="1" value={v}
            style={/** @type {any} */ ({ '--at': (v - 4) / 36 })}
            {...bind}
            aria-label="Auto-scroll speed in lines per minute"
            aria-valuetext={v + (v === 1 ? ' line' : ' lines') + ' per minute'} />
          <button type="button" className="settings-step-btn" aria-label="Faster" disabled={v >= 40} onClick={() => set(v + 1)}><UiIcon name="plus" size="sm" /></button>
        </div>
      </div>
    </Findable>
  );
}

/* Each row keeps its own question: the button, or the ConfirmStrip under the row. At module scope, so they are not new
   components at each render. */

function HistoryClearRow({ historyCount, onClearHistory }) {
  // WS2 settings (st-tools): the entry count with Clear history as a button beside it.
  const [confirming, setConfirming] = React.useState(false);
  const f = useSettingsFind('clear history entries reading history');
  if (!f.show) return null;
  return (
    <>
      <div className="settings-row ws2-history" data-found={f.place ? '' : undefined}>
        <div className="settings-row-head">
          <SetRowText place={f.place} label={countOf(historyCount, 'visit')} />
          {!confirming && (
            <button type="button" className="ui-btn is-small is-danger ws2-text-btn" disabled={historyCount === 0}
              onClick={(e) => { e.stopPropagation(); setConfirming(true); }}>Clear history</button>
          )}
        </div>
      </div>
      {confirming && (
        <ConfirmStrip
          question="Clear all reading history?"
          yesLabel="Yes, clear"
          onCancel={() => setConfirming(false)}
          onConfirm={() => { onClearHistory(); setConfirming(false); }}
        />
      )}
    </>
  );
}

/* NavChip — compact pill toggle for the Top bar group. */

/* How a group draws, by `mode`: root: one row (icon, name, values) that opens its screen; screen: the open group's body
   alone, a closed one nothing; search: an open group under its own small head while the find field holds words.
   The head is a .settings-group-head in each, where the tour and the walks look for it; an open one says
   aria-expanded="true". */
const GROUP_ICONS = { appearance: 'sun', reading: 'book', listening: 'head', autoscroll: 'scroll', features: 'search',
  share: 'share', garden: 'flower', data: 'data', progress: 'check', help: 'help' };
function SettingsGroup({ sectionId = 'settings', label, sub, open, onToggle, onFound = null, hidden = false, mode = 'search', tag = null, findWords = null, children = null }) {
  if (hidden) return null;
  if (mode === 'screen' && !open) return null;
  // While finding, a group has no head: only its rows that match, after the page itself when its own name does.
  if (mode === 'search') {
    const Ctx = settingsFindContext(), words = findWords || [], under = sectionId === 'autoscroll' ? GROUP_TITLES.reading : 'Settings';
    return (
      <section className="settings-section is-search open" data-settings-group={sectionId}>
        <div className="settings-group-body" id={'settings-group-' + sectionId}>
          {onFound && findMatches(words, label) ? (
            <Ctx.Provider value={{ words, group: under, place: under }}>
              <div className="settings-card"><SettingsNavRow label={label} desc={sub} onClick={onFound} /></div>
            </Ctx.Provider>
          ) : null}
          <Ctx.Provider value={{ words, group: label, place: label }}>{children}</Ctx.Provider>
        </div>
      </section>
    );
  }
  const root = mode === 'root';
  return (
    <section className={'settings-section is-' + mode + (open ? ' open' : '')} data-settings-group={sectionId}>
      <button type="button" className={'settings-group-head' + (root ? ' ui-row ui-row-press' : '') + (mode === 'screen' ? ' ws1-sr-only' : '')}
        aria-expanded={root ? undefined : open} aria-controls={open ? 'settings-group-' + sectionId : undefined} onClick={onToggle}
        tabIndex={mode === 'screen' ? -1 : undefined} aria-hidden={mode === 'screen' ? true : undefined}>
        {root ? <span className="ui-row-lead" aria-hidden="true"><UiIcon name={GROUP_ICONS[sectionId] || 'gear'} /></span> : null}
        <span className={root ? 'ui-row-text' : 'settings-group-titles'}>
          <span className={(root ? 'ui-row-title ' : '') + 'settings-section-label'}>{label}</span>
          {sub && <span className={(root ? 'ui-row-meta ' : '') + 'settings-group-sub'}>{whole(sub)}</span>}
        </span>
        {root && tag ? <span className="ui-row-mark ws1-tag">{tag}</span> : null}
        {root ? <UiIcon name="chev" className="ui-row-chev" /> : (
          <span className={'settings-group-chevron' + (open ? ' open' : '')} aria-hidden="true">
            <svg viewBox="0 0 16 16" focusable="false"><path d="m3 6 5 5 5-5" /></svg>
          </span>
        )}
      </button>
      {open && <div className="settings-group-body" id={'settings-group-' + sectionId}>{children}</div>}
    </section>
  );
}

/** The root's cards: one .ui-group around a run of group rows, only on the root. */
function RootCard({ mode, children, last = false }) {
  if (mode === 'root') return <div className="ui-group ws1-root-card">{children}</div>;
  // all found rows in one card
  if (mode === 'search') return <div className={'ui-group is-whole ws4-found-card' + (last ? ' is-last' : ' is-first')}>{children}</div>;
  return <>{children}</>;
}

/**
 * Lights the typed words in each found row's name by CSS highlights; without that API the rows are found, only unlit.
 * @param {HTMLElement | null} el @param {string[]} words
 */
function paintFound(el, words) {
  const api = typeof CSS !== 'undefined' && /** @type {any} */ (CSS).highlights && typeof (/** @type {any} */ (window)).Highlight === 'function'
    ? /** @type {any} */ (CSS).highlights : null;
  if (!api) return;
  api.delete('ws4-find');
  if (!el || !words.length) return;
  const ranges = [];
  for (const t of el.querySelectorAll('[data-found] .settings-row-label, .ws4-backup-hit .ui-row-title')) {
    const node = t.firstChild;
    if (!node || node.nodeType !== 3) continue;
    const text = node.textContent || '';
    const re = /[A-Za-z0-9]+/g;
    let m;
    while ((m = re.exec(text))) {
      const w = m[0].toLowerCase();
      const q = words.filter((x) => w.startsWith(x)).sort((x, y) => y.length - x.length)[0];
      if (!q) continue;
      const r = document.createRange();
      r.setStart(node, m.index); r.setEnd(node, m.index + q.length);
      ranges.push(r);
    }
  }
  if (ranges.length) api.set('ws4-find', new (/** @type {any} */ (window)).Highlight(...ranges));
}

/* Default speed. No settings key: AudioLibraryStore.rate is the one place, and the player reads it at each track.
   Written through AudioPlayer.setPlaybackRate, which also changes what is playing now. */
function AudioRateRow() {
  const store = /** @type {any} */ (globalThis).AudioLibraryStore;
  // Re-render when the desk (or an import) changes the rate behind us.
  useStoreVersion(store);
  const rates = /** @type {number[]} */ (/** @type {any} */ (globalThis).AUDIO_PLAYBACK_RATES) || [];
  // No store (or no rate registry) = nothing honest to show or write.
  if (!store || typeof store.getPlaybackRate !== 'function' || rates.length === 0) return null;
  const current = store.getPlaybackRate();
  // The player can set any 1 % step: one that isn't in the list is listed as the current one.
  const listed = rates.some((rate) => Math.abs(rate - current) < 0.005) ? rates : [...rates, current].sort((a, b) => a - b);
  return (
    <SelectField
      title="Speed"
      label="Speed"
      find="player default rate playback fast faster slow slower"
      value={String(current)}
      options={listed.map((rate) => ({
        id: String(rate),
        label: rate + '×',
        desc: rate === 1 ? 'As recorded' : null,
      }))}
      onChange={(v) => {
        const rate = Number(v);
        const player = /** @type {any} */ (globalThis).AudioPlayer;
        if (player && typeof player.setPlaybackRate === 'function') player.setPlaybackRate(rate);
        else if (typeof store.setPlaybackRate === 'function') store.setPlaybackRate(rate);
      }}
    />
  );
}

/* One step for back and forward, in the players, the lock screen and the headset. − and + go to the next multiple of 5;
   the box takes any whole number, kept to 5-60. */
const SKIP_STEP_BY = 5;
/** @param {{ value: unknown, onChange: (sec: number) => void }} props */
function SkipStepRow({ value, onChange }) {
  const clamp = (/** @type {unknown} */ v) => AudioPlayer.clampSkipSeconds(v);
  const sec = clamp(value);
  /** Text in the box while it is being typed in; null = showing the setting. */
  const [typed, setTyped] = React.useState(/** @type {string | null} */ (null));
  /** The new length for a screen reader, whose press stays on − or +. */
  const [said, setSaid] = React.useState('');
  const set = (/** @type {number} */ n) => {
    const next = clamp(n);
    AudioPlayer.setSkipSeconds(next);
    setSaid(next + ' seconds');
    if (next !== sec) onChange(next);
  };
  const commit = () => {
    if (typed !== null && typed.trim() !== '' && Number.isFinite(Number(typed))) set(Number(typed));
    setTyped(null);
  };
  const lo = clamp(0);
  const hi = clamp(1e9);
  const f = useSettingsFind('skip length seconds back forward rewind fast jump buttons lock screen headphones');
  if (!f.show) return null;
  return (
    <div className="settings-row" data-found={f.place ? '' : undefined}>
      <div className="settings-row-head">
        <SetRowText place={f.place} label="Skip length" labelId="settings-skip-label" />
        <span className="ui-stepper" role="group" aria-labelledby="settings-skip-label">
          <button type="button" aria-label="Shorter skip" disabled={sec <= lo}
            onClick={() => set(Math.ceil(sec / SKIP_STEP_BY) * SKIP_STEP_BY - SKIP_STEP_BY)}><UiIcon name="minus" size="sm" /></button>
          <input type="number" inputMode="numeric" className="settings-step-input" aria-label="Skip length in seconds"
            min={lo} max={hi} step={1} value={typed === null ? String(sec) : typed}
            onFocus={() => setTyped('')} placeholder={String(sec)}
            onChange={(e) => setTyped(e.target.value)} onBlur={commit}
            onKeyDown={(e) => {
              if (e.key === 'Enter') { e.preventDefault(); commit(); /** @type {HTMLInputElement} */ (e.target).blur(); }
              else if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); setTyped(null); }
            }} />
          <span className="settings-step-unit" aria-hidden="true">s</span>
          <button type="button" aria-label="Longer skip" disabled={sec >= hi}
            onClick={() => set(Math.floor(sec / SKIP_STEP_BY) * SKIP_STEP_BY + SKIP_STEP_BY)}><UiIcon name="plus" size="sm" /></button>
          <span className="sr-only" aria-live="polite">{said}</span>
        </span>
      </div>
    </div>
  );
}

/**
 * The songs kept on this phone: how many, how big, and Manage. SongKeep and the Songs screens are globals of other
 * bundles: no keep store, no row.
 */
function SongsKeptRow() {
  const keep = /** @type {any} */ (globalThis).SongKeep;
  useStoreVersion(keep);
  if (!keep || keep.availability() === 'none') return null;
  const ids = keep.keptIds();
  const missing = keep.missing();
  const fmt = /** @type {any} */ (globalThis).formatSongBytes;
  const size = (/** @type {string[]} */ list) => (typeof fmt === 'function' ? ' · ' + fmt(keep.bytesOf(list)) : '');
  const value = ids.length ? ids.length + size(ids) : missing.length ? missing.length + ' to download again' : 'None yet';
  const manage = () => {
    const open = /** @type {any} */ (window).__openSongs;
    if (typeof open === 'function') open([{ k: 'list', v: 'kept' }], 'Settings');
  };
  return (
    <Findable text={deviceCopy("songs downloaded kept on this phone offline music manage")}>
    <div className="settings-row">
      <div className="settings-row-head">
        <span className="settings-row-label" aria-hidden="true">{deviceCopy("Songs on this phone")}</span>
        <span className="settings-row-grow" />
        <button type="button" className="settings-select-trigger" aria-label={deviceCopy('Songs on this phone: ') + value + '. Manage'} onClick={(e) => { e.stopPropagation(); manage(); }}>
          <span className="settings-row-value">{whole(value + ' · Manage')}</span>
          <UiIcon name="chev" className="ui-row-chev" />
        </button>
      </div>
    </div>
    </Findable>
  );
}

/** What is on the phone; opens Downloads at On this phone. Only where this app keeps downloads. */
function DownloadsStorageRow() {
  const off = OfflineAudio;
  useStoreVersion(off);
  const open = /** @type {any} */ (window).__openDownloads;
  if (!off || !off.available() || typeof open !== 'function') return null;
  const n = off.items().length;
  const used = off.totalBytes();
  const free = off.freeToTell();
  const value = [n ? (n === 1 ? '1 recording' : n + ' recordings') + ' · ' + phoneSize(used) : 'None yet', free >= 0 ? (phoneSize(free) || '0 MB') + ' free' : ''].filter(Boolean).join(' · ');
  // Wi-Fi and keep-ready find this row only where Downloads draws those switches.
  const find = 'storage audio offline recordings space free' + (canTell() ? ' wifi wireless mobile data cellular ready ahead keep' : '');
  return <SettingsNavRow label="Downloads" desc={value} find={find}
    onClick={() => open({ tab: 'phone' }, 'Settings')} />;
}

/* A component of its own, so the build is only checked while the root shows or a find is on.
   @param {{ onAbout: () => void, Row?: any }} props */
function AboutRootRow({ onAbout, Row = ListRow }) {
  const [buildInfo] = useBuildInfo();
  const v = versionWords(buildInfo);
  const verdict = buildInfo.state !== 'ok' || !buildInfo.server ? null
    : buildInfo.server.cacheVersion === (buildInfo.running && buildInfo.running.cacheVersion) ? 'up to date' : 'update ready';
  const meta = [v.title !== 'Version' ? v.title : 'Version', verdict, 'What’s new'].filter(Boolean).join(' · ');
  return <Row icon="info" title="About VOTReader" meta={meta} onClick={onAbout} />;
}

/** The root's three Help rows, each found by its own words. */
const HELP_WORDS = {
  help: 'help guide short few stops minutes tutorial learn how it works tips hints tricks new start introduction',
  list: 'help what can you do how to tasks things tips hints learn features',
  phone: 'install download app icon home screen add put computer phone video youtube iphone ipad safari android chrome windows',
  info: 'about version update updates new changes changed what whats credits privacy policy source website canonical official who made this',
  mail: 'contact feedback message email write complain complaint suggest suggestion idea wish request bug broken wrong mistake typo report problem support ask question developer maker anonymous screenshot',
};
/** Send feedback, on the root and among what Find finds. @param {{ Row?: any }} props */
const WriteRow = ({ Row = ListRow }) => <Row icon="mail" title="Send feedback" meta="Something wrong, or an idea? Anonymous." onClick={openWrite} />;
/** @param {{ icon: 'help' | 'list' | 'phone' | 'info' | 'mail', title: string, meta: string, onClick: () => void }} props */
function HelpRow({ icon, title, meta, onClick }) {
  return <SettingsNavRow icon={icon} label={title} desc={meta} find={HELP_WORDS[icon]} onClick={onClick} />;
}

/** @param {{ onTasks: () => void, Row?: any }} props */
const TasksRow = ({ onTasks, Row = ListRow }) => <Row icon="list" title="What you can do" meta="Tap one to see where it is" onClick={onTasks} />;

/* The Growth row's line. */
function growthLine(samples) {
  const first = samples[0];
  const delta = samples[samples.length - 1].b - first.b;
  const how = delta > 0 ? 'Grown by ' + formatBytes(delta) : delta < 0 ? 'Shrunk by ' + formatBytes(-delta) : 'No change';
  return how + ' since ' + _backupDay(first.d + 'T00:00') + '.';
}

/**
 * The rows of the counts sheet, [label, summary field], in order.
 * @param {any} s  a summarizeBackupManifest summary
 * @param {any} [here]  this phone's summary, on the restore confirm
 * @returns {Array<[string, string]>}
 */
function _backupCountRows(s, here = null) {
  /** @type {Array<[string, string]>} */
  const keys = [['Notes', 'notes'], ['Highlights', 'highlights'], ['Journal entries', 'journal'], ['Bookmarks', 'bookmarks'], ['Photos and voice notes', 'mediaCount']];
  if (s.annotatedPassages) keys.splice(2, 0, ['Marked passages', 'annotatedPassages']);
  const unknown = Array.isArray(s.unknown) ? s.unknown : [];
  const skipped = Array.isArray(s.skipped) ? s.skipped : [];
  // The other kinds a restore replaces, each only when the file or this phone has any, or the file has one it can't
  // count or will skip. The two notebook stores are two rows: a file may have only one of them.
  for (const kk of /** @type {Array<[string, string]>} */ ([['Links', 'links'], ['Notebooks', 'notebooks'], ['Journal notebooks', 'journalNotebooks'], ['Reading plans', 'plans'], ['Read marks', 'readMarks']])) {
    if (Number(s[kk[1]] || 0) || (here && Number(here[kk[1]] || 0)) || unknown.indexOf(kk[1]) >= 0 || skipped.indexOf(kk[1]) >= 0) keys.splice(keys.length - 1, 0, kk);
  }
  return keys;
}

/**
 * What "skipped" means: the restore writes no part it refuses (backup.js _applyStoresAndFlags), so this phone's own
 * stays.
 * @param {{ s: any, here?: any }} props
 */
export function RestoreSkipNote({ s, here = null }) {
  const skipped = Array.isArray(s.skipped) ? s.skipped : [];
  if (!_backupCountRows(s, here).some(([, k]) => skipped.indexOf(k) >= 0)) return null;
  return <p className="ws3-sheet-text ws3-skip-note">{deviceCopy("This app can’t read what is marked “skipped”, so what you have of it on this phone stays as it is.")}</p>;
}

/**
 * A newer version made parts of this backup that this one has no place for: they are left out.
 * @param {{ s: any }} props
 */
export function RestoreNewerNote({ s }) {
  const n = Array.isArray(s && s.newerParts) ? s.newerParts.length : 0;
  if (!n) return null;
  const text = n === 1
    ? 'A newer version of VOTReader made this backup. 1 part of it can’t be read here, so it is left out.'
    : `A newer version of VOTReader made this backup. ${n} parts of it can’t be read here, so they are left out.`;
  return <p className="ws3-sheet-text ws3-skip-note">{deviceCopy(text)}</p>;
}

/**
 * The other kinds the backup replaces (settings, tabs, history…), from the summary's alsoReplaced.
 * @param {{ s: any }} props
 */
export function RestoreAlsoNote({ s }) {
  const also = Array.isArray(s && s.alsoReplaced) ? s.alsoReplaced : [];
  if (!also.length) return null;
  return <p className="ws3-sheet-text ws3-also-note">{'It also replaces: ' + also.join(' · ') + '.'}</p>;
}

/* WS3 settings (st-restore, st-verify): what a backup file holds, one line per kind. */
export function BackupCounts({ s, here = null }) {
  const keys = _backupCountRows(s, here);
  const absent = Array.isArray(s.absent) ? s.absent : [];
  const unknown = Array.isArray(s.unknown) ? s.unknown : [];
  const skipped = Array.isArray(s.skipped) ? s.skipped : [];
  const n = (/** @type {any} */ v) => Number(v || 0).toLocaleString('en-US');
  // A dash, not 0, for a kind the file doesn't have or can't count: 0 would read as a wipe. "skipped" for one the
  // restore will refuse. A screen reader hears words instead of the dash.
  const dash = (/** @type {string} */ words) => <span className="ws3-count-n"><span aria-hidden="true">–</span><span className="sr-only">{words}</span></span>;
  const fileCell = (/** @type {string} */ k) => (skipped.indexOf(k) >= 0
    ? <span className="ws3-count-n is-skipped"><span aria-hidden="true">skipped</span><span className="sr-only">{"Skipped: this app can’t read this part of the backup"}</span></span>
    : absent.indexOf(k) >= 0
      ? dash('Not in this backup')
      : unknown.indexOf(k) >= 0
        ? dash('Not counted in this file')
        : <span className="ws3-count-n">{n(s[k])}</span>);
  // this phone beside the file, so he sees what goes
  return (
    <div className={'ui-group is-whole ws3-counts' + (here ? ' has-here' : '')}>
      {here ? <div className="ws3-count is-head"><span /><span className="ws3-count-pair"><span className="ws3-count-n">Backup</span><span className="ws3-count-n">{deviceCopy("This phone")}</span></span></div> : null}
      {keys.map(([label, k]) => (here
        ? <div key={k} className="ws3-count"><span>{label}</span><span className="ws3-count-pair">{fileCell(k)}<span className="ws3-count-n">{n(here[k])}</span></span></div>
        : <div key={k} className="ws3-count"><span>{label}</span>{fileCell(k)}</div>
      ))}
    </div>
  );
}

/** "9 November 2026" from an export date or a day here; '' when there is none. @param {string | null | undefined} iso */
function _backupDay(iso) {
  if (!iso) return '';
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? '' : d.toLocaleDateString(undefined, { day: 'numeric', month: 'long', year: 'numeric' });
}

/** The check's verdict, its line under it and its plain line. */
export function _verifyWords(r) {
  const s = r.summary || null;
  const damaged = ['mismatch', 'malformed', 'trailing', 'truncated'].indexOf(r.integrity) >= 0;
  const skips = !!(s && Array.isArray(s.skippedStores) && s.skippedStores.length);
  const settled = r.kind === 'legacy' || r.integrity === 'ok' || r.integrity === 'absent';
  // lw-data-6: photos or voice notes the journal shows that the file lacks.
  const missing = s ? describeMissingMedia(s) : { text: '', warn: false };
  const title = !s ? 'Couldn’t check this file' : r.level === 'ok' ? 'This backup is good'
    : damaged ? 'This backup may be damaged'
      // One session's additions only (the library couldn't be opened): never 'intact'.
      : s.sessionOnly ? 'This file is not a full backup'
      : skips && settled ? 'Part of this backup can’t be restored'
        : missing.warn && settled ? 'Some photos or voice notes are not in this backup'
          : 'This backup wasn’t fully checked';
  let sub = null;
  if (s) {
    const how = r.kind === 'legacy' ? 'an older kind of backup' : r.integrity === 'ok' ? 'every part was checked'
      : r.integrity === 'absent' ? 'an older kind of backup' : damaged ? 'the check found a problem' : 'the check did not finish';
    sub = (_backupDay(s.date) ? 'Backup from ' + _backupDay(s.date) + ' · ' : '') + how;
  }
  let line = r.message;
  // Only a photo or voice note is missing: as the intact one, plus that.
  if (s && (r.level === 'ok' || (missing.warn && settled && !skips && !damaged))) {
    line = (missing.warn ? missing.text : 'Everything in it can be read.' + (missing.text ? ' ' + missing.text : ''))
      + (s.mediaCount && r.integrity === 'ok' ? ' Photos and voice notes were checked by their size only.' : '');
  }
  return { s, title, sub, line };
}

/* The More page of the Bible Translation row: what the Restored Name editions change. The whole account is in
   RESTORED-NAMES-PLAN.txt and tools/gen-restored-nt.mjs. */
const RESTORED_RULES = [
  ['Jesus', 'YahuShua', '“YAH Is Salvation” (Zechariah 6:11). The naming verses and the cross inscription keep their capitals: YAHUSHUA (Matthew 1:21; John 19:19).'],
  ['Jesus Christ', 'YahuShua HaMashiach', 'Christ Jesus too: always in the commanded order of the Name.'],
  ['The Christ', 'HaMashiach', '“Ha” is Hebrew for “the” (Matthew 16:16).'],
  ['Christ, everywhere else', 'Mashiach', 'As in “one body in Mashiach” (Romans 12:5). Hebrew never puts “Ha” on a possessed title: “His Mashiach” (Acts 4:26), “the Lord’s Mashiach” (Luke 2:26).'],
  ['False christs', 'false messiahs', 'A generic plural, not His title. “Antichrist” and “Christian” are unchanged.', 'become'],
  ['Christ, in John’s notes', 'the Anointed', 'John’s translation notes render the meaning, so they don’t repeat themselves (John 1:41; 4:25).'],
  ['Bar-Jesus, Justus', 'unchanged', 'Other bearers of the name are untouched (Acts 13:6; Colossians 4:11), and the KJV’s two Joshua verses (Acts 7:45; Hebrews 4:8) now read “Joshua,” as in the NKJV.', 'stay'],
];
function TranslationInfoDesc() {
  const [all, setAll] = React.useState(false);
  const rules = all ? RESTORED_RULES : RESTORED_RULES.slice(0, 4);
  return (
    <>
      <p className="ws4-rn-quote">“His name is YahuShua HaMashiach”</p>
      <p className="ws4-rn-src">“Purify Your Faith”</p>
      <p>These editions restore the Name across the New Testament: <strong>1,212 NKJV and 1,217 KJV verses</strong>, each
        checked against the Textus Receptus, the Greek text behind both versions. The Old Testament is not yet restored.</p>
      <div className="ws4-rn-rules">
        {rules.map(([from, to, why, verb = 'becomes']) => (
          <div key={from} className="ws4-rn-rule">
            <div className="ws4-rn-pair"><span className="ws4-rn-from">{from}</span><span className="ws4-rn-arrow">{verb}</span><span>{to}</span></div>
            <div className="ws4-rn-why">{why}</div>
          </div>
        ))}
        <button type="button" className="ws4-rn-more" aria-expanded={all} onClick={() => setAll((v) => !v)}>
          {all ? 'Fewer rules' : 'Three more rules'}<UiIcon name="down" size="sm" />
        </button>
      </div>
      <p>They were made with AI and checked against the Greek, and may contain errors.</p>
    </>
  );
}

/* The name over a thin bar, "N of M", and Clear, which asks first. */
function ProgressRow({ label, read, total, canClear, onClear, question, open = false, onToggle = null, sub = false, words = null }) {
  const [confirming, setConfirming] = React.useState(false);
  if (confirming) {
    return (
      <ConfirmStrip question={question} yesLabel="Yes, clear"
        onCancel={() => setConfirming(false)} onConfirm={() => { onClear(); setConfirming(false); }} />
    );
  }
  // Filled by the same rule as on Progress.
  const pct = fillPct(read, total, words);
  const tally = <span className="progress-row-tally">{read.toLocaleString('en-US')} of {total.toLocaleString('en-US')}</span>;
  const name = (
    <span className="ws3-prog-name">
      <span className="progress-row-label">{label}</span>
      {sub ? null : <span className="ui-progress ws3-prog-bar" aria-hidden="true"><span style={{ width: pct + '%' }} /></span>}
    </span>
  );
  return (
    <div className={'progress-row ws3-prog-row' + (sub ? ' is-sub' : '')}>
      {onToggle ? (
        <button type="button" className="progress-section-toggle" aria-expanded={open} onClick={(e) => { e.stopPropagation(); onToggle(); }}>
          <span className="ws3-prog-chev" aria-hidden="true"><UiIcon name={open ? 'down' : 'chev'} size="sm" /></span>
          {name}{tally}
        </button>
      ) : <>{name}{tally}</>}
      {onClear ? <button type="button" className={'settings-clear-btn ws3-clear' + (sub ? ' is-text' : '')} aria-label={'Clear ' + label}
        disabled={!canClear} onClick={(e) => { e.stopPropagation(); setConfirming(true); }}>Clear</button> : null}
    </div>
  );
}

function ClearAllMarks({ canClear, onClearAll }) {
  const [confirming, setConfirming] = React.useState(false);
  return (
    <div className="ws3-clear-all">
      {confirming ? (
        <ConfirmStrip question="Clear all read marks and saved places? Your totals and streaks stay." yesLabel="Yes, clear"
          onCancel={() => setConfirming(false)} onConfirm={() => { onClearAll(); setConfirming(false); }} />
      ) : (
        <UiButton wide danger className="ws3-clear-all-btn" disabled={!canClear} onClick={() => setConfirming(true)}>Clear all read marks</UiButton>
      )}
    </div>
  );
}

const _daysAgo = (/** @type {number} */ at) => daysAgo(at);

/** When this device last finished an export (backup-flow.js LAST_EXPORT_KEY). */
function _lastBackupAt() {
  let at = 0;
  try { at = Number(localStorage.getItem('vot-last-export')) || 0; } catch (_e) { /* no storage */ }
  return at;
}

/** @param {{ where: string | null, count: number, newestAt: number, tooBig?: number }} st */
function _snapshotText(st) {
  // ds5 s34.1: past the cap no copy is taken; say so where the copies are described.
  if (st.tooBig) return 'Paused: your data is too big for an automatic copy (' + Math.round(st.tooBig / 1048576) + ' MB). Back up now to keep a copy.';
  if (!st.count) return 'The first is made soon after the app opens.';
  // In a browser these copies go with the rest of its data.
  return 'Newest ' + _daysAgo(st.newestAt) + (st.where === 'phone' ? '.' : '. Clearing this browser’s data deletes them too.');
}

/** The weekly copy in Downloads. @param {{ on: boolean, count: number, newestAt: number, failure?: any }} w */
function _weeklyText(w) {
  if (!w.on) return 'Off. Once a week, in Downloads/VOTReader';
  // id-datasafe 159: a copy that failed says so, and when the next try is.
  if (w.failure && w.failure.reason === 'too-big') return 'Paused: your data is too big for this copy. Tap Back up now to keep all of it';
  if (w.failure) return 'The last copy couldn’t be saved (' + _daysAgo(w.failure.at) + '). The app tries again a day later';
  if (!w.count) return 'Once a week, in Downloads/VOTReader. The last 4 stay';
  return 'Newest ' + _daysAgo(w.newestAt) + ' · in Downloads/VOTReader. The last 4 stay';
}

function _platformLabel(platform) {
  switch (platform) {
    case 'android-webview': return 'Android app';
    case 'safari-tab': return 'Safari';
    case 'safari-pwa': return 'Safari, from the Home Screen';
    case 'firefox': return 'Firefox';
    case 'chrome': return 'Chrome';
    case 'edge': return 'Edge';
    default: return 'Web browser';
  }
}

/* The Android backup itself is in utils/backup-android.js; it comes here as globals. */

/** The link Share adds, and the one a copy does. */
const SHARE_LINK_OPTIONS = [
  { id: 'app', label: 'VOTReader', desc: 'Anyone can read it in the browser' },
  { id: 'site', label: 'The website', desc: 'Bible passages still open in VOTReader' },
];
/** The words the preview sends, from John 3:16 and from The Wide Path, and where they stand. */
export const SHARE_PREVIEW_VERSE = 'For God so loved the world that He gave His only begotten Son';
const PREVIEW_VERSE = 'bible:john:3:16', PREVIEW_VERSE_AT = wordsPicked(0, [SHARE_PREVIEW_VERSE]);
const PREVIEW_KEY = 'letter:the-wide-path:1', PREVIEW_WORDS = [['The', 'words', 'you', 'picked']], PREVIEW_AT = wordsPicked(0, ['The words you picked']);

/**
 * Named by the function Copy and Share use (passageSourceFor), so the preview says what they will. The Wide Path from
 * its data once
 * Volume Two is loaded, else written out.
 */
function previewSources() {
  let scripture = null, letter = null;
  try { scripture = passageSourceFor([PREVIEW_VERSE], [[SHARE_PREVIEW_VERSE]], 'nkjv', PREVIEW_VERSE_AT); } catch (_e) { scripture = null; }
  try { letter = passageSourceFor([PREVIEW_KEY], PREVIEW_WORDS, undefined, PREVIEW_AT); } catch (_e) { letter = null; }
  const page = pageTarget('The Wide Path');
  return {
    scripture: scripture || { kind: /** @type {'scripture'} */ ('scripture'), place: 'John 3:16', translation: 'NKJV', title: 'John 3:16',
      citation: 'John 3:16 (NKJV)', siteLink: '', appLink: passageLinkFor(PREVIEW_VERSE) || PUBLIC_APP_URL },
    letter: letter || { kind: /** @type {'letter'} */ ('letter'), place: 'Volume Two, Letter 1: The Wide Path', translation: '',
      title: 'The Wide Path', citation: 'Volume Two, Letter 1: The Wide Path \u00B7 3/28/05',
      siteLink: siteUrl(page), siteAt: siteUrl(page, PREVIEW_WORDS), appLink: passageLinkFor(PREVIEW_KEY) || '', appAt: passageLinkFor(PREVIEW_KEY, PREVIEW_AT) || '' },
  };
}
/**
 * Exactly what Copy or Share sends for this passage with these settings.
 * @param {'copy' | 'share'} action @param {'scripture' | 'letter'} kind @param {Record<string, any>} settings
 */
export function sharePreviewText(action, kind, settings) {
  const src = previewSources()[kind];
  return sharedText(kind === 'scripture' ? SHARE_PREVIEW_VERSE : 'The words you picked', src, { action, settings });
}

/**
 * The words, then each added paragraph, line by line; links in gold.
 * @param {{ text: string }} props
 */
function SharePreviewSample({ text }) {
  const paras = text.split('\n\n');
  return (
    <div className="ws2-share-sample">
      <p className="ws2-share-quote">{paras[0]}</p>
      {paras.slice(1).map((para, i) => (
        <p key={i} className="ws2-share-link">
          {para.split('\n').map((line, j) => (/^https?:/.test(line)
            ? <span key={j} className="ws2-share-line">{line.split(/(?<=[/_])/).map((bit, k) => <React.Fragment key={k}>{bit}<wbr /></React.Fragment>)}</span>
            : <span key={j} className="ws2-share-line is-ref">{line}</span>))}
        </p>
      ))}
    </div>
  );
}

/**
 * When I copy / When I share: what goes along from the Scriptures and from the letters, then a sample.
 * @param {{ action: 'copy' | 'share', settings: Record<string, any>,
 * onSetting: (k: string, v: any) => void, onToggle: (k: string) => void, preview: boolean }} props
 */
function ShareEndingSection({ action, settings, onSetting, onToggle, preview }) {
  const copy = action === 'copy', heading = copy ? 'When I copy' : 'When I share';
  const verb = copy ? 'copy copied clipboard paste' : 'share shared send friend message email whatsapp facebook';
  return (
    <SettingsSection label={heading}>
      <SelectField title={heading + ', from the Bible'} label="From the Bible" heard={heading + ', from the Bible'}
        find={verb + ' scripture bible verse verses goes under reference range translation version link'}
        value={endingChoice(settings, action, 'scripture')} options={SCRIPTURE_CHOICES}
        onChange={(v) => onSetting(endingKey(action, 'scripture'), v)} />
      <SelectField title={heading + ', from the letters'} label="From the letters" heard={heading + ', from the letters'}
        find={verb + ' letter letters other writings page title citation date volume link website'}
        value={endingChoice(settings, action, 'letter')} options={LETTER_CHOICES}
        onChange={(v) => onSetting(endingKey(action, 'letter'), v)} />
      <SelectField title={heading + ', the link opens'} label="Link opens" heard={heading + ', the link opens'}
        find={verb + ' links open point to website app'}
        value={linkTarget(settings, action)} options={SHARE_LINK_OPTIONS}
        onChange={(v) => onSetting(copy ? 'copyLink' : 'shareLink', v)} />
      <SettingsRow label={copy ? 'Open at the words you copied' : 'Open at the words you shared'}
        find="link words highlight goes straight marks"
        checked={linkAtWords(settings, action)} onToggle={() => onToggle(copy ? 'copyHighlight' : 'linkHighlight')} />
      {preview ? (
        <div className="ws2-share-preview" aria-label={copy ? 'What a copy looks like' : 'What a share looks like'}>
          <SharePreviewSample text={sharePreviewText(action, 'scripture', settings)} />
          <SharePreviewSample text={sharePreviewText(action, 'letter', settings)} />
        </div>
      ) : null}
    </SettingsSection>
  );
}

/* Where the arrows sit, each with a small picture. The ids are those of index.html's list. */
const ARROW_WORDS = {
  split: ['One on each side'],
  right: ['Both on the right'],
  left: ['Both on the left'],
  nav: ['In the top bar'],
  off: ['Hidden', 'Previous and Next stay at the end of the page'],
};
const ARROW_DOTS = { split: [[3, 14], [25, 14]], right: [[25, 10], [25, 18]], left: [[3, 10], [3, 18]], nav: [[10, 3], [18, 3]], off: [] };
/** @param {{ id: string }} props */
function ArrowPicture({ id }) {
  return (
    <svg viewBox="0 0 28 28" width="28" height="28" focusable="false">
      {[9, 13, 17, 21].map((y) => <rect key={y} x="7" y={y} width="14" height="1.6" rx=".8" className="ws2-pic-line" />)}
      {(ARROW_DOTS[/** @type {'off'} */ (id)] || []).map(([x, y]) => <circle key={x + '-' + y} cx={x} cy={y} r="2.4" className="ws2-pic-dot" />)}
    </svg>
  );
}
function arrowOptions() {
  return ARROW_LAYOUT_OPTIONS.map((/** @type {any} */ o) => {
    // At a computer they are never gone, only off the words (app.css, body.arrows-off).
    const w = o.id === 'off' && deviceWord() === 'computer' ? ['In the margins'] : ARROW_WORDS[/** @type {'off'} */ (o.id)];
    return { id: o.id, label: w ? w[0] : o.label, desc: w ? w[1] : o.desc, lead: <ArrowPicture id={o.id} /> };
  });
}

/* Each row is found by its name, its line and a few other words (`find`), by components/settings-find.jsx. */
const BACKUP_WORDS = 'keep backup back up export save copy safe restore';
/**
 * What people look for here and is somewhere else: its name, the place, the words, and the prop that opens it (none: it
 * only says where). Shown under Also while finding.
 */
const ELSEWHERE = [
  { title: 'Reading plans', where: 'In the Yours tab', opens: 'onOpenPlans', find: 'reading plans library yours plan schedule daily year' },
  { title: 'History', where: 'What you have opened', opens: 'onHistory', find: 'see history recent recently read opened last visited' },
  { title: 'Sleep timer', where: IN_PLAYER, opens: 'onOpenPlayer', find: 'sleep timer stop playing bedtime night' },
  { title: 'Up next', where: IN_PLAYER, opens: 'onOpenPlayer', find: 'up next queue playlist' },
  { title: 'The order of the cards', where: byHand('Press and hold a card', 'Drag a card') + ' on the Read tab', opens: 'onHome', find: 'home screen read tab reorder rearrange move sort arrange cards tiles first page' },
  { title: 'Notes, highlights and journal', where: 'In the Yours tab', opens: 'onOpenYours', find: 'see find list all bookmarks notebooks diary entries saved' },
  { title: 'Highlight colors', where: byHand('Press and hold', 'Drag across') + ' words on a page', opens: null, find: 'highlight highlighter highlighting underline color colors colour colours marker pen' },
];

export function SettingsScreen({ settings, onToggle, onSetting, onBack, backLabel, onHistory = null, theme, onThemeChange, readItems, onClearBook, onClearAll, onClearHistory, historyCount, onAbout = null, onTasks = null, initialGroups = null, onSearchLibrary = null, onOpenPlans = null, onOpenYours = null, onOpenPlayer = null, onHome = null, onOpenGarden = null, onOpenProgress = null, history = null, onOpenItem = null, onMarkItem = null, onUnmarkItem = null }) {
  // The Bible Translation value says "NKJV until it downloads" while that is what the Bible shows.
  useStoreVersion(OfflineEditions);
  useStoreVersionByName('ReadingStatsStore');
  // The open group IS the screen: none, the root; one, its screen. A reload and a way back find the page he was on
  // (utils/tab-view.js). initialGroups opens groups on arrival.
  const [kept] = React.useState(() => (initialGroups ? null : viewOf('settings')) || {});
  // What is open in Reading progress: the groups and the books, and the one letter or chapter ('volume-two:on-the-sabbath').
  const [openSections, setOpenSections] = React.useState(() => new Set(Array.isArray(kept.sections) ? kept.sections : []));
  const [openItem, setOpenItem] = React.useState(typeof kept.item === 'string' ? kept.item : '');
  const [openGroups, setOpenGroups] = React.useState(() => new Set(initialGroups || (Array.isArray(kept.open) ? kept.open.filter((id) => GROUP_TITLES[id]) : [])));
  const [settingsQuery, setSettingsQuery] = React.useState(typeof kept.find === 'string' ? kept.find : '');
  const [foundBy, setFoundBy] = React.useState(/** @type {{ id: string, words: string } | null} */ (null));
  // The page a search for "backup" opened: Back from it leaves Settings.
  const [straight, setStraight] = React.useState(typeof kept.straight === 'string' ? kept.straight : '');
  // 'read': a line of Progress opened what he has read, a list by itself, without the settings and without Clear.
  const readList = straight === 'read' && openGroups.size === 1 && openGroups.has('progress');
  const alone = readList || (!!straight && openGroups.size === 1 && openGroups.has(straight));
  React.useEffect(() => {
    if (!alone) setStraight('');
    keepView('settings', { open: [...openGroups], find: settingsQuery, ...(alone ? { straight } : {}),
      ...(openSections.size ? { sections: [...openSections] } : {}), ...(openItem ? { item: openItem } : {}) });
  }, [openGroups, settingsQuery, alone, straight, openSections, openItem]);
  const settingsFindRef = React.useRef(null);
  const queryWords = typedWords(settingsQuery);
  const searching = queryWords.length > 0;
  const mode = searching ? 'search' : (openGroups.size ? 'screen' : 'root');
  // While finding, every group draws and the rows decide.
  const groupOpen = (id) => searching || openGroups.has(id);
  // st-quality: on the root, the Garden row opens its picker directly.
  const [gardenPick, setGardenPick] = React.useState(false);
  const toggleGroup = (id) => setOpenGroups((prev) => {
    if (!searching && prev.size === 0) return new Set([id]);
    const next = new Set(prev);
    if (next.has(id)) next.delete(id); else next.add(id);
    return next;
  });
  // Auto-scroll is a screen inside Reading (st-auto): no row of its own on the root.
  const groupProps = (id) => ({ sectionId: id, mode, label: GROUP_TITLES[id], open: groupOpen(id), findWords: queryWords,
    hidden: mode === 'root' && id === 'autoscroll',
    onFound: id === 'garden' || id === 'help' ? null : () => openScreen(id),   // no row on the root opens a page for these two
    onToggle: mode === 'root' && id === 'garden' ? () => setGardenPick(true) : () => toggleGroup(id) });
  // Back from a page that was found brings the typed words again.
  const openScreen = (id) => {
    if (searching) { setFoundBy({ id, words: settingsQuery }); setSettingsQuery(''); }
    setOpenGroups(new Set([id]));
  };
  const foundHere = mode === 'screen' && !!foundBy && openGroups.has(foundBy.id);
  const inReading = openGroups.has('autoscroll') && openGroups.size === 1 && !foundHere;
  const screenTitle = readList ? 'Read so far' : mode === 'screen' ? GROUP_TITLES[[...openGroups][0]] || 'Settings' : 'Settings';
  // A group's screen is a page for the focus: its heading on opening, its row again on Back.
  useRouteSubpage(mode === 'screen' ? [...openGroups][0] : null);
  useInnerPlace('settings', mode === 'screen' ? [...openGroups][0] : '');
  const goUp = () => {
    if (foundHere) { setOpenGroups(new Set()); setSettingsQuery(foundBy.words); setFoundBy(null); return; }
    if (mode === 'screen' && !alone) { setOpenGroups(inReading ? new Set(['reading']) : new Set()); return; }
    if (onBack) onBack();
  };
  const changeSettingsQuery = (value) => setSettingsQuery(value);
  // How many rows were found, read off the page once drawn (data-found).
  const groupsRef = React.useRef(/** @type {HTMLDivElement | null} */ (null));
  const [foundCount, setFoundCount] = React.useState(0);
  React.useLayoutEffect(() => {
    const el = groupsRef.current;
    setFoundCount(searching && el ? el.querySelectorAll('[data-found]').length : 0);
  }, [searching, settingsQuery, settings, historyCount]);
  React.useLayoutEffect(() => {
    paintFound(searching ? groupsRef.current : null, queryWords);
    return () => paintFound(null, []);
  });
  // The phone's Back goes up to Settings, as the bar's does.
  useInnerBack(mode === 'screen' && !alone ? goUp : null, mode !== 'screen' || alone ? 0 : inReading ? 2 : 1);
  const backupHit = searching && findMatches(queryWords, BACKUP_WORDS);
  const found = foundCount + (backupHit ? 1 : 0);
  const doors = /** @type {Record<string, (() => void) | null>} */ ({ onOpenPlans, onOpenYours, onOpenPlayer, onHome, onHistory: settings.historyEnabled !== false ? onHistory : null });
  const elsewhere = searching ? ELSEWHERE.filter((e) => (!e.opens || doors[e.opens]) && findMatches(queryWords, e.title + ' ' + e.find)) : [];
  const progressOpen = !searching && openGroups.has('progress');
  // Only the progress table needs the texts: changing a font must not load the library.
  const bibleVer = useLazyCorpus('bible', progressOpen);
  const votVer = useLazyCorpus('vot', progressOpen);
  const matthewVer = useLazyCorpus('matthew', progressOpen);
  useStudies(progressOpen);
  const startTour = () => TourController.start();
  // "Move to a new phone": its steps, from its row or from the welcome page.
  const [moving, setMoving] = React.useState(false);
  const fromWelcome = React.useRef(false);   // closing them then leads to the Read tab: he has nothing here yet to set (12-23)
  // "Open Your Data" in a notice lands here, its group open and in sight, also when Settings was on the screen already.
  React.useEffect(() => {
    const take = () => {
      const ask = takeYourDataAsk();
      if (!ask) return;
      setSettingsQuery('');
      setMoving(ask === 'move');
      fromWelcome.current = ask === 'move';
      setOpenGroups((prev) => (prev.has('data') ? prev : new Set(['data'])));
      setTimeout(() => {
        const el = document.querySelector('[data-settings-group="data"]');
        if (el && el.scrollIntoView) el.scrollIntoView({ block: 'start' });
      }, 0);
    };
    take();
    window.addEventListener(OPEN_YOUR_DATA_EVENT, take);
    return () => window.removeEventListener(OPEN_YOUR_DATA_EVENT, take);
  }, []);

  const storageInfo = useStorageInfo();

  // The automatic snapshots' line in Your data (DataSafety is in bundle-b).
  const [safety, setSafety] = React.useState(/** @type {{ where: string | null, count: number, newestAt: number, tooBig?: number, kept?: boolean | null, copies?: { name: string, at: number, size?: number, before?: boolean }[] } | null} */ (null));
  const [copyPick, setCopyPick] = React.useState(false);
  // dl-weekly: the weekly copy in Downloads (phone app, Android 10+).
  const [weekly, setWeekly] = React.useState(/** @type {{ supported: boolean, on: boolean, count: number, newestAt: number } | null} */ (null));
  React.useEffect(() => {
    let alive = true;
    const ds = /** @type {any} */ (window).DataSafety;
    if (ds?.weeklyStatus) setWeekly(ds.weeklyStatus());
    ds?.status?.().then((/** @type {any} */ st) => { if (alive) setSafety(st); }, () => {});
    return () => { alive = false; };
  }, []);
  // Whoever looks for "privacy" or "account" lands on this row, so it answers that too.
  const priv = 'Nobody else sees your notes.', here = deviceCopy('On this phone');
  const protection = (() => {
    if (storageInfo.status === 'loading') return { line: 'Checking…', pill: null };
    // First of all: Safari clears a tab's data after a week away.
    if (storageInfo.safariWeek) {
      return { line: 'Safari keeps it for 7 days after your last visit. On your ' + (installFlowNow() === 'mac-safari' ? 'Dock' : 'Home Screen')
        + ' it stays: back up, add VOTReader there, and restore.', pill: '7 days' };
    }
    // On the Home Screen or a Mac's Dock Safari clears nothing by itself, whatever estimate() says.
    if (StorageHealth.getPlatform() === 'safari-pwa') {
      return { line: priv, pill: here };
    }
    const may = { line: 'Back up now and then.', pill: here };
    if (storageInfo.status === 'unavailable') return may;
    // Chrome on Android clears a nearly full phone, whatever persisted() says. With that yes the copies are kept apart
    // from it
    // (snapshot-sink.js dir), else they go too.
    if (/Android/.test(navigator.userAgent) && ['chrome', 'edge'].includes(StorageHealth.getPlatform()) && (storageInfo.persisted || !(storageInfo.persistDenied || storageInfo.persistable))) {
      return !storageInfo.persisted || !('storageBuckets' in navigator) ? may : { line: priv, pill: here };
    }
    if (storageInfo.persisted) return { line: priv, pill: 'Protected' };
    if (storageInfo.persistDenied) return { line: 'The browser said no. ' + may.line, pill: here };
    if (storageInfo.persistable) return { line: 'Ask the browser to keep it for good.', pill: null };
    // Nothing to press here. The pill says where the data is, not that it is safe: this row can't know of a backup.
    return { line: priv, pill: here };
  })();
  const [installSteps, setInstallSteps] = React.useState(false);
  const showProtectButton = storageInfo.status === 'ready' && storageInfo.persistable;

  // The bytes of his OWN things, what Export backs up; not the texts, caches and pictures that can be fetched again.
  // Measured once as
  // Settings opens.
  const [userData, setUserData] = React.useState(/** @type {null | {total:number,structured:number,media:number,mediaCount:number}} */ (null));
  // One sample for the growth line at each opening of Settings: no timer, nothing at the start.
  const [dataSamples, setDataSamples] = React.useState(/** @type {Array<{d:string,b:number}>} */ ([]));
  React.useEffect(() => {
    let alive = true;
    measureUserData().then((r) => {
      if (!alive) return;
      setUserData(r);
      return recordUserDataSample(r.total).then((series) => { if (alive) setDataSamples(series); });
    }).catch(() => {});
    return () => { alive = false; };
  }, []);
  const appDataDisplayText = storageInfo.status === 'loading' ? 'Checking…'
    : storageInfo.status === 'unavailable' ? 'This browser doesn’t say how much space is used.' : 'This browser doesn’t say how much space is used.';
  const userDataLine = userData && userData.mediaCount > 0
    ? 'With ' + (userData.mediaCount === 1 ? '1 photo or voice note' : userData.mediaCount + ' photos and voice notes') + ' (' + formatBytes(userData.media) + ')'
    : null;

  const [wipeConfirm, setWipeConfirm] = React.useState(false);
  const [wipeText, setWipeText] = React.useState('');
  // What the dialog's own "Back up first" came to: null (not pressed, or running), 'saved', or 'none' (cancelled or
  // failed).
  const [wipeBackup, setWipeBackup] = React.useState(/** @type {null | 'saved' | 'session' | 'partial' | 'download' | 'none'} */ (null));
  // { message, level: 'ok' | 'warn' } | null, until he leaves the screen.
  const [verifyReport, setVerifyReport] = React.useState(
    /** @type {null | { message: string, level: 'ok' | 'warn' }} */ (null)
  );
  // One backup, restore or check at a time: Android's file picker answers through one callback, and a second tap would
  // take it.
  const backupBusyRef = React.useRef(false);
  const backupReloadPendingRef = React.useRef(false);
  const backupReloadTimerRef = React.useRef(0);
  /**
   * A reload waits after a restore or Clear All (backup-flow.js _scheduleBackupReload), and he leaves before it: reload
   * NOW.
   * Cancelling would be wrong: the storage is already another, and the app would go on with the old state in memory.
   * The ref says that storage was replaced; it is cleared first, so this happens once. A crash on this screen reloads
   * too, as it should.
   */
  React.useEffect(() => () => {
    if (backupReloadTimerRef.current) {
      window.clearTimeout(backupReloadTimerRef.current);
      backupReloadTimerRef.current = 0;
    }
    if (backupReloadPendingRef.current) {
      backupReloadPendingRef.current = false;
      leaveAddress();
      window.location.reload();
    }
  }, []);
  const [backupBusy, setBackupBusy] = React.useState(false);
  // The dialog registers itself, so Back and Escape close IT and not the screen under it.
  const closeWipe = () => { setWipeConfirm(false); setWipeText(''); setWipeAudio(true); };
  // The dialog's switch for the downloaded audio (on), and what that covers.
  const [wipeAudio, setWipeAudio] = React.useState(true);
  useStoreVersion(wipeConfirm ? OfflineAudio : null);
  const wipeAudioSum = wipeConfirm ? downloadedAudioSummary() : null;
  const wipeAudioWords = wipeAudioSum ? downloadedAudioWords(wipeAudioSum) : null;
  const wipeAll = () => clearAllPersonalData(wipeAudioWords && wipeAudio ? { removeAudio: clearDownloadedAudio } : {});
  useModalRegistry({ id: 'settings-wipe-dialog', dismiss: closeWipe, active: wipeConfirm });
  // Tab must not leave an open dialog.
  const wipeTrapRef = useFocusTrap(wipeConfirm);
  // The restore's question (_confirmDegradeApplyReload in utils/backup-flow.js).
  const [importConfirm, setImportConfirm] = React.useState(null);
  /** The file holds one session's additions only: Merge only. */
  const importSessionOnly = !!importConfirm && !!(/** @type {any} */ (importConfirm).sessionOnly || (/** @type {any} */ (importConfirm).summary && /** @type {any} */ (importConfirm).summary.sessionOnly));
  /** Nothing of his is on this phone (utils/phone-empty.js), so nothing can be lost: the whole backup, no choice. */
  const restoreWhole = !!importConfirm && !importSessionOnly && !!(/** @type {any} */ (importConfirm).here && /** @type {any} */ (importConfirm).here.nothingMade);
  // The sheet asks Merge or Replace first; Replace then asks once more.
  const [importStep, setImportStep] = React.useState(/** @type {'choose' | 'replace'} */ ('choose'));
  // The restore AWAITS the answer through this, because its caller closes Android's file in a finally: closed while the
  // question stands, there would be nothing left to read. Every way out of the sheet settles it, once.
  const importConfirmResolveRef = React.useRef(null);
  const _settleImportConfirm = React.useCallback((confirmed) => {
    setImportConfirm(null);
    setImportStep('choose');
    const resolve = importConfirmResolveRef.current;
    importConfirmResolveRef.current = null;
    if (resolve) resolve(confirmed);
  }, []);
  // Left with the question open: settled as no, so that cleanup still runs.
  React.useEffect(() => () => {
    const resolve = importConfirmResolveRef.current;
    importConfirmResolveRef.current = null;
    if (resolve) resolve(false);
  }, []);
  // The error log as it is now, read once as Settings opens: on Android the native one is in it too.
  const [diagnosticLog, setDiagnosticLog] = React.useState([]);
  const problems = diagnosticLog.filter((/** @type {any} */ e) => e.lvl !== 'I');   // how long something took to load is none
  React.useEffect(() => {
    try {
      const raw = PlatformBridge.getCrashLog();
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) setDiagnosticLog(parsed);
    } catch (e) {
      console.warn('getCrashLog read failed', e);
    }
  }, []);
  const wipeOk = wipeText.trim().toUpperCase() === 'DELETE';
  // The backup itself is in utils/backup-flow.js; this screen gives it its state and draws its rows and dialogs.
  const {
    _runBackupOperation, _runLockedBackupOperation,
    exportPersonalData, sendPersonalData, importPersonalData, verifyBackupFile, clearAllPersonalData,
  } = createBackupFlow({
    busyRef: backupBusyRef,
    reloadPendingRef: backupReloadPendingRef,
    reloadTimerRef: backupReloadTimerRef,
    setBusy: setBackupBusy,
    setVerifyReport,
    // settled by every way out of the sheet (see importConfirmResolveRef)
    confirmImport: (message, details) => new Promise((resolve) => {
      importConfirmResolveRef.current = resolve;
      setImportConfirm({ message, ...(details || {}) });
    }),
    diagnosticLog,
  });

  const doBackUp = () => { _runLockedBackupOperation(exportPersonalData); };
  const doSend = () => { _runLockedBackupOperation(sendPersonalData); };
  const canSend = React.useMemo(canSendBackup, []);
  const doRestore = () => { _runBackupOperation(importPersonalData); };
  const nothingHere = !_lastBackupAt() && phoneIsEmpty();

  /* The groups and counts come from utils/progress-stats.js, as on Progress; empty until the texts are loaded. */
  // Made when a text lands, not at every letter typed in the find box. The texts are keys too: one loaded by another
  // screen bumps no count here.
  const _matthewNow = typeof MATTHEW !== 'undefined' ? MATTHEW : null;
  const _studiesNow = typeof BIBLE_STUDIES !== 'undefined' ? BIBLE_STUDIES : null;
  const PROGRESS_GROUPS = React.useMemo(() => buildProgressGroups(),
    // eslint-disable-next-line react-hooks/exhaustive-deps -- buildProgressGroups reads the lazy corpora as globals; these keys say when they changed
    [bibleVer, votVer, matthewVer, _matthewNow, _studiesNow]);
  const countFor = (bid) => countReadFor(readItems, bid);
  const wordStats = useGroupWordStats(PROGRESS_GROUPS, readItems);
  const frontierData = (typeof ReadingStatsStore !== 'undefined' && typeof ReadingStatsStore.get === 'function')
    ? ReadingStatsStore.get()
    : null;
  const frontierKeys = Object.keys((frontierData && frontierData.progress) || {})
    .filter((key) => key.indexOf(`${READ_VERSION_ID}:`) === 0);
  const hasFrontierFor = (bid) => frontierKeys.some((key) => key.indexOf(`${READ_VERSION_ID}:${bid}:`) === 0);
  // Counts the same books on both sides. Answers and Hidden Manna have no row here, and with every read mark counted
  // "All" could pass its own total.
  const { totalRead, totalItems } = React.useMemo(() => {
    const allBooks = PROGRESS_GROUPS.flatMap(groupBooks);
    return {
      totalRead: allBooks.reduce((s, b) => s + countReadFor(readItems, b.id), 0),
      totalItems: allBooks.reduce((s, b) => s + b.total, 0),
    };
  }, [PROGRESS_GROUPS, readItems]);
  // Clear All clears every read mark, also those without a row.
  const hasAnyMark = Object.keys(readItems || {}).length > 0;
  const sectionBooks = (grp) => grp.genres.flatMap((gr) => gr.books);
  const toggleSection = (id) => setOpenSections((prev) => {
    const next = new Set(prev);
    if (next.has(id)) next.delete(id); else next.add(id);
    return next;
  });


  const textScalePercent = Math.round(clampFontScale(settings.fontScale || '1') * 100);
  const bibleAudioEd = settings.bibleAudio === 'off' ? null
    : (/** @type {any} */ (globalThis).BIBLE_AUDIO_EDITIONS || {})[settings.bibleAudio || 'brm-kjv'];
  const bibleAudioShown = settings.bibleAudio === 'off' ? 'Off' : (bibleAudioEd && bibleAudioEd.label) || null;
  const selectedFont = readingFontById(settings.fontStyle || 'source-serif-4');
  const selectedFontLabel = selectedFont && selectedFont.label ? selectedFont.label : 'Source Serif 4';
  // Each group's values now, under its name (utils/settings-glance.js).
  const readerCode = settings.letterReader || 'auto';
  const readersById = /** @type {any} */ (globalThis).AUDIO_READERS || {};
  const readerLabel = readerCode !== 'auto' && Object.prototype.hasOwnProperty.call(readersById, readerCode)
    ? String(readersById[readerCode]).replace(/^Read by /, '') : null;
  const gardenTier = GARDEN_TIERS.find((t) => t.id === (settings.gardenTier || GARDEN_DEFAULT_TIER));
  const wide = useMedia('(min-width: 768px)');
  const translationOpt = TRANSLATION_OPTIONS.find((/** @type {any} */ o) => o.id === (settings.translation || 'nkjv'));
  const glance = settingsGlance({
    settings, theme, translationLabel: translationOpt ? translationOpt.label : null, textPercent: textScalePercent, fontLabel: selectedFontLabel,
    readerLabel, gardenLabel: gardenTier ? gardenTier.label + ' images' : null,
    lastBackupAt: _lastBackupAt(), nothingHere,
  });

  // The Garden's picker, for the root's row and its own screen.
  const gardenOptions = gardenSizes();
  const gardenSub = gardenSizesNote(PlatformBridge.isAndroid);
  const gardenDoor = onOpenGarden
    ? <UiButton wide icon="flower" className="ws2-garden-door" onClick={() => { setGardenPick(false); onOpenGarden(); }}>Open The Garden</UiButton> : null;

  return (
    <ScreenLayout
      hideTabsBtn={!readList}
      utility={{
        title: screenTitle, onBack: goUp,
        backLabel: mode === 'screen' && !alone ? (inReading ? 'Back to Reading' : 'Back to Settings') : backLabel,
      }}
    >
      <div className={'settings-screen ws1-settings is-' + mode + (textScalePercent >= 180 ? ' settings-large-type' : '')}>
        {/* no h1 here: the bar's title is the page's one */}

        <div className="settings-groups" ref={groupsRef}>
        {mode !== 'screen' && (
          <div className="settings-find">
            <label htmlFor="settings-find-input" className="ws1-sr-only">Find a setting</label>
            <div className="ui-field">
              <UiIcon name="search" />
              <input ref={settingsFindRef} id="settings-find-input" type="search" placeholder="Find a setting" value={settingsQuery} onChange={(e) => changeSettingsQuery(e.target.value)} />
              {settingsQuery && <button type="button" className="lib-search-clear" aria-label="Clear search" onClick={() => { changeSettingsQuery(''); settingsFindRef.current?.focus(); }}><UiIcon name="x" size="sm" /></button>}
            </div>
            {searching && <p role="status" className={'ws1-find-status' + (found ? ' ui-label' : '')}>{found ? found + (found === 1 ? ' setting' : ' settings')
              : elsewhere.length ? 'That is not in Settings. It is here:' : 'No settings match “' + settingsQuery.trim() + '”.'}</p>}
          </div>
        )}

        <RootCard mode={mode}>
        <SettingsGroup sub={glance.appearance} {...groupProps('appearance')}>
          {/* WS1 settings (st-look): Theme is Dark | Light (X-hidden 1 "theme"), then text size, then the font. */}
          <Findable label="Theme" text="dark light mode night day look colour color black white bright brightness background sepia cream paper">
            <SectionLabel>Theme</SectionLabel>
            <Segmented label="Theme" className="ws1-theme" options={[{ id: 'dark', label: <><UiIcon name="moon" size="sm" />Dark</> }, { id: 'light', label: <><UiIcon name="sun" size="sm" />Light</> }]}
              value={theme === 'light' ? 'light' : 'dark'} onChange={(v) => { if (v !== theme) onThemeChange(v); }} />
          </Findable>
          {/* settings.trueBlack may still be stored: nothing reads it, pure black is the dark theme itself */}
          <Findable label="Text size" text="font bigger smaller larger large small tiny big print zoom magnify letters scale hard to read see eyes glasses">
            <SectionLabel>Text size</SectionLabel>
            <div className="settings-card">
              <TextSizeSliderRow
                value={settings.fontScale || "1"}
                onChange={(v) => onSetting("fontScale", v)}
              />
            </div>
          </Findable>
          <Findable label="Line spacing" text="leading lines between space gap compact roomy tight loose close apart row height">
            <SectionLabel>Line spacing</SectionLabel>
            <Segmented label="Line spacing" className="ws1-theme" options={LINE_SPACINGS.map((o) => ({ id: o.id, label: o.label }))}
              value={lineSpacingOf(settings.lineSpacing).id} onChange={(v) => onSetting("lineSpacing", v)} />
          </Findable>
          {/* settings.fontStyle holds an id of READING_FONTS; "classic" and "modern" mean what they always did, for older backups */}
          <SettingsSection label="Reading font">
            <FontPickerRow
              value={settings.fontStyle || "source-serif-4"}
              onSelect={(id) => onSetting("fontStyle", id)}
            />
          </SettingsSection>
        </SettingsGroup>

        {/* The Bible, The page, Buttons; then Mark as read and Reading plans. */}
        <SettingsGroup sub={glance.reading} {...groupProps('reading')}>
          <SettingsSection label="The Bible">
            <SelectField
              title="Bible translation"
              label="Bible translation"
              about={<TranslationInfoDesc />}
              aboutTitle="The Restored Name editions"
              aboutSub="NKJV-R · KJV-R"
              find={'words version edition restored name yahushua language spanish español king james new hide remove fewer recommended list ' + TRANSLATION_OPTIONS.map((/** @type {any} */ o) => o.label + ' ' + translationName(o.id)).join(' ')}
              value={settings.translation || "nkjv"}
              valueLabel={editionShownLabel(settings.translation || "nkjv")}
              options={translationSheetOptions()}
              sheetAs={TranslationSheet}
              onChange={(v) => onSetting("translation", v)}
            />
            <OfflineEditionsRow translation={settings.translation || "nkjv"} />
            {(settings.twoBibles || wide) && (
              <SettingsRow
                label="Two Bibles side by side"
                desc="In a wide window"
                find="parallel second translation compare columns"
                checked={!!settings.twoBibles}
                onToggle={() => onToggle("twoBibles")}
              />
            )}
            <SettingsRow
              label="Chapter titles"
              desc="Under the chapter number, like “The Creation Week”"
              checked={settings.showChapterTitle !== false}
              onToggle={() => onToggle("showChapterTitle")}
            />
            <SettingsRow
              label="Section headings"
              desc="Between verses, like “The Fall”"
              find="topic breaks"
              checked={settings.showSectionHeadings !== false}
              onToggle={() => onToggle("showSectionHeadings")}
            />
            <SettingsRow
              label="Verses in paragraphs"
              desc="Like a printed page"
              find="paragraph verse numbers hide no numbers continuous flowing text prose book layout one line each"
              checked={!!settings.bibleParagraphs}
              onToggle={() => onToggle("bibleParagraphs")}
            />
            {settings.bibleParagraphs && (
              <SettingsRow
                label="Verse numbers"
                find="hide"
                checked={settings.verseNumbers !== false}
                onToggle={() => onToggle("verseNumbers")}
              />
            )}
            <SettingsRow
              label="Poetry in lines"
              desc="The Psalms and the prophets, in the NKJV, BSB, NET, WEB, HNV, ASV and LSV"
              find="psalm psalms poem poems song songs isaiah verse lines paragraph line break print"
              checked={!!settings.poemLines}
              onToggle={() => onToggle("poemLines")}
            />
            <SettingsRow
              label="Words of YahuShua in red"
              desc="In the NKJV, KJV, BSB, WEB and HNV"
              find="red letter letters words of jesus christ color"
              checked={!!settings.redLetters}
              onToggle={() => onToggle("redLetters")}
            />
            <SettingsRow
              label="Added words in italics"
              desc="What the translators added, in the NKJV, KJV, BSB and ASV"
              find="italic supplied words"
              checked={!!settings.addedItalics}
              onToggle={() => onToggle("addedItalics")}
            />
            <SettingsRow
              label="Translators’ notes"
              desc="A small letter in the NKJV, BSB, WEB and HNV, and in the KJV’s Old Testament"
              find="footnote footnotes note margin other readings literally or"
              checked={!!settings.bibleNotes}
              onToggle={() => onToggle("bibleNotes")}
            />
            {/* Restored names appear only in titles and headings: with both off there is no row */}
            {!(settings.showChapterTitle === false && settings.showSectionHeadings === false) && (
              <SettingsRow
                label="Restored names"
                desc="The Father’s and The Son’s Names, in titles and headings only"
                find="yahuwah yahushua name verses changed"
                checked={!!settings.restoredNames}
                onToggle={() => onToggle("restoredNames")}
              />
            )}
          </SettingsSection>
          <SettingsSection label="The page">
            <SelectField
              title="Previous and next arrows"
              label="Previous and next arrows"
              find="chapter letter arrows layout left right handed top bar swipe swiping turning page turn buttons"
              value={settings.arrowLayout || "split"}
              options={arrowOptions()}
              sheetFoot={deviceWord() === 'computer' ? 'The ← and → keys turn the page too.' : 'Swiping sideways turns the page too.'}
              onChange={(v) => onSetting("arrowLayout", v)}
            />
            {/* a screen of its own inside Reading */}
            {mode === 'screen' && (
              <SettingsNavRow label="Auto-scroll"
                value={clampLpm(settings.autoScrollLpm || '16') + ' lines a minute'} onClick={() => openScreen('autoscroll')} />
            )}
            <SettingsRow
              label="Keep screen on while reading"
              find="open awake dim lock locks battery sleep dark black timeout goes shuts"
              checked={settings.keepScreenOn !== false}
              onToggle={() => onToggle("keepScreenOn")}
            />
            <SettingsRow
              label="Tap a verse to open it"
              desc={'When this is off, ' + byHand('press and hold', 'drag across') + ' the verse'}
              find="color note verses letters related touch finger popup sheet highlight by accident bible verse menu"
              checked={settings.tapVerse !== false}
              onToggle={() => onToggle("tapVerse")}
            />
            {hasGoogleBar() && (
              <SettingsRow
                label="Google’s search bar"
                desc={'Comes when you ' + byHand('press and hold', 'double-click') + ' a word'}
                find="touch to search tap see results chrome bottom popup hide covers highlight select"
                checked={settings.googleBar !== false}
                onToggle={() => onSetting("googleBar", settings.googleBar === false)}
              />
            )}
            {canFullScreen() && <SettingsRow
              label={byHand('Double-tap', 'Double-click') + ' for full screen'}
              desc="On an empty part of the page"
              find="fullscreen click tap menu"
              checked={settings.doubleTapFullscreen !== false}
              onToggle={() => onToggle("doubleTapFullscreen")}
            />}
            <SettingsRow
              label="Marks on the scrollbar"
              desc="Where the footnotes begin"
              find="notch scrollbar content marker reading ends"
              checked={!!settings.showScrollNotch}
              onToggle={() => onToggle("showScrollNotch")}
            />
            <SettingsRow
              label="Links back to a study note"
              desc="Like “Note at verse 22”, in the Matthew Study Bible"
              find="echo pill inline reference echoes verses shown earlier"
              checked={settings.showInlineEchoes !== false}
              onToggle={() => onToggle("showInlineEchoes")}
            />
          </SettingsSection>
          <SettingsSection label="Buttons">
            {/* a place opened from a search stays a look until it is read (utils/search-visit.js) */}
            <SettingsRow
              label="Continue button"
              desc="In the top bar"
              find="back where left off dot resume reading position marker"
              checked={settings.showReadingDot}
              onToggle={() => onToggle("showReadingDot")}
            />
            <SettingsRow
              label="Bookmark button"
              desc="On reading pages"
              find="top bar nav icons beside search"
              checked={settings.showBookmarkNav !== false}
              onToggle={() => onToggle("showBookmarkNav")}
            />
            <SettingsRow
              label="Surprise me button"
              desc="On the Read tab"
              find="random dice picked chance opens chapter letter"
              checked={settings.showSurpriseButton}
              onToggle={() => onToggle("showSurpriseButton")}
            />
          </SettingsSection>
          {mode === 'screen' && (
            <>
              <SectionLabel>See also</SectionLabel>
              <div className="ui-group ws1-door">
                <ListRow noLead title="Mark as read" meta="Settings · Reading progress" onClick={() => openScreen('progress')} />
                {onOpenPlans
                  ? <ListRow noLead title="Reading plans" meta="In the Yours tab" onClick={onOpenPlans} /> : null}
              </div>
            </>
          )}
        </SettingsGroup>

        {/* The Wi-Fi and keep-ready switches are on the Downloads screen. */}
        <SettingsGroup sub={glance.listening} {...groupProps('listening')}>
          <SettingsSection label="Voices">
            <SelectField
              title="Bible voice"
              label="Bible voice"
              desc={bibleAudioShown}
              valueStyle={bibleAudioShown ? { display: 'none' } : null}
              find="voice who reads aloud reader narrator man recording bible audio edition the recorded voice for listen on bible chapters off hides the button"
              value={settings.bibleAudio || "brm-kjv"}
              options={[
                /* From the one list in utils/audio-track.js. An edition whose recordings aren't there is not offered,
                   nor is the Study Bible's own:
                   it is no voice of the Bible. 'Off' is added here. */
                ...Object.entries(/** @type {any} */ (globalThis).BIBLE_AUDIO_EDITIONS || {})
                  .filter(([id, ed]) => id !== 'tsot-matthew' && /** @type {any} */ (globalThis).bibleAudioOffered(ed))
                  .map(([id, ed]) => {
                  /* Never `translation`: it holds marks of our own ("vot-matthew") beside real codes. */
                  const { label, description } = /** @type {any} */ (ed);
                  return { id, label, desc: description };
                }),
                { id: "off", label: "Off", desc: "No Listen button on Bible chapters" },
              ]}
              onChange={(v) => onSetting("bibleAudio", v)}
            />
            <SelectField
              title="Letter voice"
              label="Letter voice"
              find="voice letters who reads aloud choice reader narrator man woman recording automatic"
              value={settings.letterReader || "auto"}
              /* The same list as the Listen tab's Letter voice row. */
              options={letterVoiceOptions()}
              sheetAs={VoicePickSheet}
              sheetNote={LETTER_VOICE_NOTE}
              onChange={(v) => onSetting("letterReader", v)}
            />
          </SettingsSection>
          <SettingsSection label="Playing">
            {/* kept with the library, not the settings (AudioRateRow) */}
            <AudioRateRow />
            <SkipStepRow value={settings.skipSeconds} onChange={(sec) => onSetting("skipSeconds", sec)} />
          </SettingsSection>
          <SettingsSection label="Read-along">
            {/* drawn by CSS highlights (Safari 17.2+): without them not offered */}
            {canHighlight() && (
              <SettingsRow
                label="Highlight the words"
                desc="As they are read"
                find="read along highlight wash marks sentence being"
                checked={settings.readAlongHighlight !== false}
                onToggle={() => onToggle("readAlongHighlight")}
              />
            )}
            {/* without the highlight there is nothing to follow */}
            {canHighlight() && settings.readAlongHighlight !== false && (
              <SettingsRow
                label="Follow the voice"
                desc="The page scrolls along"
                find="read along scroll keep sentence view"
                checked={settings.readAlongFollow !== false}
                onToggle={() => onToggle("readAlongFollow")}
              />
            )}
            {/* The player goes on by itself; this is about the SCREEN only. */}
            <SettingsRow
              label="Turn the page with the audio"
              find="read along recording goes next chapter letter"
              checked={settings.audioTurnPage !== false}
              onToggle={() => onToggle("audioTurnPage")}
            />
          </SettingsSection>
          <SettingsSection label="Songs and downloads">
            <SettingsRow
              label="Show songs on letter pages"
              find="music sung hear it from this"
              checked={settings.showLetterSongs !== false}
              onToggle={() => onToggle("showLetterSongs")}
            />
            <SongsKeptRow />
            <DownloadsStorageRow />
            {/* The Wi-Fi and keep-ready switches are on the Downloads screen; their words in Find land on the row above. */}
          </SettingsSection>
        </SettingsGroup>

        {/* Auto-scroll, on a screen inside Reading. */}
        <SettingsGroup sub={glance.autoscroll} {...groupProps('autoscroll')}>
          {mode === 'screen' && <p className="ws1-note ws2-intro">{byHand('Touch the screen', 'Hold the mouse button')} to pause. Let go and it goes on.</p>}
          <div className="settings-card">
            <SettingsRow
              label="Auto-scroll button on reading pages"
              find="auto scroll hands free pill small play chapters letters menu"
              checked={!!settings.autoScroll}
              onToggle={() => onToggle("autoScroll")}
            />
          </div>
          <SettingsSection label="Speed">
            <AutoScrollSpeedRow
              value={settings.autoScrollLpm || "16"}
              onChange={(v) => onSetting("autoScrollLpm", v)}
            />
          </SettingsSection>
          {/* one unit on this screen: lines a minute */}
          <SettingsSection label="At the end of the page">
            <SettingsRow
              label="Continue to the next page"
              find="auto continue counts down opens chapter letter"
              checked={!!settings.autoScrollNext}
              onToggle={() => onToggle("autoScrollNext")}
            />
            <AutoScrollDwellRow
              value={settings.autoScrollEndMs || "2500"}
              onChange={(v) => onSetting("autoScrollEndMs", v)}
            />
          </SettingsSection>
        </SettingsGroup>

        {/* WS2 settings (st-tools): Search, Tabs and History in one screen, a section each. */}
        <SettingsGroup sub={glance.features} {...groupProps('features')}>
          <SettingsSection label="Search">
            <SettingsRow
              label="Search"
              find="find hides button"
              checked={settings.searchEnabled !== false}
              onToggle={() => onToggle("searchEnabled")}
            />
            {/* Search's sub-settings unmount with it (redesign 2026-07-31). */}
            {settings.searchEnabled !== false && (
              <>
                <SettingsRow
                  label="Related words"
                  desc="“mercy” also finds “compassion”"
                  find="synonyms exact first"
                  checked={settings.searchSynonyms !== false}
                  onToggle={() => onToggle("searchSynonyms")}
                />
                <SettingsRow
                  label="Skip small words"
                  desc="Like “the” and “of”, in long searches"
                  find="filter stop words leaves out"
                  checked={settings.searchUseStopWords !== false}
                  onToggle={() => onToggle("searchUseStopWords")}
                />
              </>
            )}
          </SettingsSection>
          <SettingsSection label="Tabs">
            <SettingsRow
              label="Tabs"
              desc="Keep up to 50 pages open at once"
              find="wait close several many more than one"
              checked={!!settings.tabsEnabled}
              onToggle={() => onToggle("tabsEnabled")}
            />
          </SettingsSection>
          <SettingsSection label="History">
            <SettingsRow
              label="History"
              desc="Off also hides Continue on the Read tab and your recent searches"
              find="chapters letters opened recently read last read visited"
              checked={settings.historyEnabled !== false}
              onToggle={() => onToggle("historyEnabled")}
            />
            <HistoryClearRow historyCount={historyCount} onClearHistory={onClearHistory} />
          </SettingsSection>
        </SettingsGroup>

        {/* Share gives VOTReader's link, a copy of a letter its page on thevolumesoftruth.com (the owner's choice); each is set by itself. */}
        <SettingsGroup sub={glance.share} {...groupProps('share')}>
          {/* what Copy and Share add after the words, with a sample under each */}
          <ShareEndingSection action="share" settings={settings} onSetting={onSetting} onToggle={onToggle} preview={mode === 'screen'} />
          {/* the copy's sample only where it differs */}
          <ShareEndingSection action="copy" settings={settings} onSetting={onSetting} onToggle={onToggle} preview={mode === 'screen'
            && ['scripture', 'letter'].some((/** @type {any} */ k) => sharePreviewText('copy', k, settings) !== sharePreviewText('share', k, settings))} />
        </SettingsGroup>

        {/* the root's Garden row opens this picker; it ends in a way to the Garden */}
        <SettingsGroup sub={glance.garden} {...groupProps('garden')}>
          <div className="settings-card">
            <SelectField
              title="Image size"
              label="Image size"
              find="page downloads again garden pictures images photographs resolution quality"
              value={settings.gardenTier || GARDEN_DEFAULT_TIER}
              options={gardenOptions}
              sheetSub={gardenSub}
              sheetFoot={gardenDoor}
              onChange={(v) => onSetting("gardenTier", v)}
            />
          </div>
        </SettingsGroup>
        </RootCard>
        <SelectSheet open={gardenPick} onClose={() => setGardenPick(false)} title="Image size"
          value={settings.gardenTier || GARDEN_DEFAULT_TIER} options={gardenOptions} sub={gardenSub}
          onChange={(v) => onSetting("gardenTier", v)}>{gardenDoor}</SelectSheet>

        <RootCard mode={mode} last>
        <SettingsGroup sub={glance.data} tag={_lastBackupAt() || nothingHere ? null : 'Back up'} {...groupProps('data')}>
          {/* The backup first. While finding, this card stays out; Also · Keep a backup leads to it. */}
          {mode === 'search' ? null : <Findable text={'Backup Back up now ' + BACKUP_WORDS + ' votbak file last backup'}>
            <div className="settings-card ws3-backup">
              <div className="ws3-backup-label">Backup</div>
              <h2 className="ws3-backup-title">{nothingHere ? 'Nothing to back up yet' : _lastBackupAt() ? 'Backed up ' + _daysAgo(_lastBackupAt()) : deviceCopy('Not backed up from this phone yet')}</h2>
              {/* Nothing on this phone: a new reader, or a new phone. He needs the restore, not the backup. */}
              {nothingHere ? (
                <>
                  <p className="ws3-backup-line">Used VOTReader somewhere else? Restore the backup you made there.</p>
                  <UiButton kind="primary" wide icon="reset" disabled={backupBusy} onClick={doRestore}>Restore from a backup</UiButton>
                  <UiButton wide icon="dl" className="ws3-backup-second" disabled={backupBusy} onClick={doBackUp}>Back up now</UiButton>
                </>
              ) : (
                <>
                  <p className="ws3-backup-line">{deviceCopy('Everything you made and set here, in one file. Send yourself a copy too, in case this phone is lost.')}</p>
                  <UiButton kind="primary" wide icon="dl" disabled={backupBusy} onClick={doBackUp}>Back up now</UiButton>
                  {canSend ? <UiButton wide icon="share" className="ws3-backup-second" disabled={backupBusy} onClick={doSend}>Send a copy</UiButton> : null}
                </>
              )}
            </div>
          </Findable>}
          <div className="settings-card">
            {nothingHere && mode !== 'search' ? null : <SettingsNavRow icon="reset" label="Restore from a backup"
              find="pick file add replace import restore votbak txt load lost lose missing gone deleted notes undo recover get back bring back phone stolen broken broke" disabled={backupBusy} onClick={doRestore} />}
            <SettingsNavRow icon="phone" label={moveTitle()}
              find="send backup open three steps file restore new phone another other old change changed switch switching move moving transfer copy over sync device tablet computer laptop cloud icloud google drive" onClick={() => setMoving(true)} />
            <SettingsNavRow icon="check" label="Check a backup file"
              find="good verify check test votbak nothing changes" disabled={backupBusy} onClick={() => { setVerifyReport(null); _runLockedBackupOperation(verifyBackupFile); }} />
          </div>
          <SettingsSection label="Done for you">
            {safety && safety.where ? (
              <DataRow label="Automatic copies" find="copies snapshot automatic goes missing brings back older restore phone browser" pill
                desc={_snapshotText(safety)}
                value={safety.tooBig ? 'Paused' : safety.count ? (safety.count === 1 ? '1 copy' : safety.count + ' copies') : 'None yet'}>
                {safety.count ? <UiButton small className="ws2-pill-btn" onClick={() => setCopyPick(true)}>Restore</UiButton> : null}
              </DataRow>
            ) : null}
            {safety && safety.copies ? (
              <SelectSheet open={copyPick} onClose={() => setCopyPick(false)} title="Restore an automatic copy" value=""
                sub="What is in it and missing here comes back. Nothing you have now is lost."
                options={safety.copies.map((c) => ({ id: c.name, label: new Date(c.at).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' }), desc: c.before ? 'Before a restore' : null, meta: c.size ? formatBytes(c.size) : null }))}
                onChange={(name) => { DataSafety.restoreMissing({ pick: safety.copies.find((c) => c.name === name) }); }} />
            ) : null}
            {weekly && weekly.supported ? (
              <DataRow label="Weekly copy" desc={_weeklyText(weekly)} find="downloads weekly copy">
                <UiButton small className="ws2-pill-btn" onClick={() => { DataSafety.setWeeklyOn(!weekly.on); setWeekly(DataSafety.weeklyStatus()); }}>{weekly.on ? 'Turn off' : 'Turn on'}</UiButton>
              </DataRow>
            ) : null}
            <DataRow label="Protection" desc={protection.line} value={protection.pill} pill find="browser clear kept notes nobody else persist persistence storage cleanup protect privacy private safe secure account login log sign password pin lock cookies tracking who sees">
              {showProtectButton ? <UiButton small className="ws2-pill-btn" onClick={() => { storageInfo.requestPersist(); }}>Protect now</UiButton> : null}
              {storageInfo.safariWeek && installFlowNow() ? <UiButton small className="ws2-pill-btn" onClick={() => setInstallSteps(true)}>Show me how</UiButton> : null}
            </DataRow>
            {installSteps ? <InstallSteps flow={/** @type {any} */ (installFlowNow())} onDone={() => setInstallSteps(false)} onClose={() => setInstallSteps(false)} /> : null}
          </SettingsSection>
          {/* st-data2: how much is stored, then what goes wrong and starting over. */}
          <SettingsSection label="Storage">
            <Findable text="Storage total app your data space quota used full free room memory read downloaded offline library songs Garden images">
              <div className="ws3-meter">
                {storageInfo.status === 'ready' && storageInfo.usage != null ? (
                  <div className="ws3-meter-head">
                    <span className="ws3-meter-used">{formatBytes(storageInfo.usage)}</span>
                    <span className="ws3-meter-of">{deviceCopy('on this phone')}</span>
                  </div>
                ) : <div className="ws3-meter-used is-text">{appDataDisplayText}</div>}
              </div>
            </Findable>
          </SettingsSection>
          <div className="settings-card">
            <DataRow label="Your data" desc={userDataLine} value={userData ? formatBytes(userData.total) : 'Calculating…'} find="size bytes backup holds photo photos voice notes" />
            {/* U09.5: the web's offline library, standing (the APK carries every book in itself). */}
            {!PlatformBridge.isAndroid
              ? <DataRow label="Reading offline" desc={<OfflineLibraryStatus />} find="offline everything saved online library books cache every book without a connection ready internet wifi signal airplane plane"><OfflineLibraryReady /></DataRow> : null}
            {dataSamples.length > 1 ? (
              <DataRow label="Growth" desc={growthLine(dataSamples)} value={formatBytes(dataSamples[dataSamples.length - 1].b)} find="trend size grows" />
            ) : null}
            <DownloadsStorageRow />
          </div>
          <SettingsSection label="If something goes wrong">
            {/* NK5c: the diagnostic log, always shown now (st-data2), with its count or "Empty". */}
            <DataRow label="Problem log" find="next last entry log errors error crash crashed bug broken wrong not working report problem diagnostic warnings"
              desc={'It goes with your feedback and your backups.'
                + (problems.length ? ' Last entry ' + _daysAgo(problems[problems.length - 1].t) + '.' : '')}
              value={problems.length ? (problems.length === 1 ? '1 entry' : problems.length + ' entries') : 'Empty'} />
            <DataRow label="Running on" value={_platformLabel(StorageHealth.getPlatform())} find="using app platform browser android" />
          </SettingsSection>
          <SettingsSection label="Start over">
            <DataRow label="Delete all my data" className="ws3-danger" find="clear wipe erase reset delete everything personal start over again factory fresh"
              desc={'Everything you made and set, ' + (weekly && weekly.supported ? 'and the automatic and weekly copies' : 'and the automatic copies') + '. It asks first.'}>
              <UiButton small danger className="ws3-danger-btn" ariaLabel="Delete all my data" disabled={backupBusy}
                onClick={() => { setWipeText(''); setWipeBackup(null); setWipeConfirm(true); }}>Delete</UiButton>
            </DataRow>
          </SettingsSection>
        </SettingsGroup>

        <MovePhoneSheet open={moving} empty={nothingHere} busy={backupBusy}
          onClose={() => { setMoving(false); if (fromWelcome.current && nothingHere && onBack) onBack(); fromWelcome.current = false; }}
          backedUp={!!_lastBackupAt() && _daysAgo(_lastBackupAt()) === 'today'} onBackUp={doBackUp} onSend={canSend ? doSend : undefined}
          onRestore={() => { fromWelcome.current = false; setMoving(false); doRestore(); }} />
        {/* The dialogs stand outside the groups: the restore's question comes after a file picker, whichever group is open then. */}
        {wipeConfirm && (
          <div
            className="note-sheet-overlay ws3-dialog-overlay"
            onClick={(e) => { e.stopPropagation(); if (e.target === e.currentTarget) closeWipe(); }}
          >
            <div className="note-sheet ws3-dialog" ref={wipeTrapRef} role="dialog" aria-modal="true" aria-labelledby="settings-wipe-title" aria-describedby="settings-wipe-text" onClick={(e) => e.stopPropagation()}>
              {/* The words scroll; the field and the buttons stay in sight, at large text and with the keyboard up too. */}
              <div className="ws3-dialog-body">
              <h2 className="ws3-dialog-title" id="settings-wipe-title">Delete all your data?</h2>
              <p className="ws3-dialog-text" id="settings-wipe-text">
                This deletes every note, highlight, notebook, journal entry, bookmark and link, your read marks, history and open tabs{wipeAudioSum && wipeAudioSum.webSongs ? deviceCopy(', the songs you downloaded') : ''}, and the automatic copies of your data{weekly && weekly.supported ? ', with the weekly copies in Downloads/VOTReader' : ''}.{wipeAudioWords ? ' ' + (wipeAudio ? wipeAudioWords.goes : wipeAudioWords.stays) : ''} Settings go back to how they came. This can’t be undone.
              </p>
              {/* "All" means all (the owner's rule): with downloads on the phone one switch, on, with their size. */}
              {wipeAudioWords ? (
                <div className="settings-row ws3-wipe-audio">
                  <label className="settings-row-head">
                    <SetRowText label={wipeAudioWords.label} told />
                    <Toggle label={wipeAudioWords.label} on={wipeAudio} onChange={() => setWipeAudio((v) => !v)} />
                  </label>
                </div>
              ) : null}
              {/* Back up first: the dialog stays open meanwhile */}
              <UiButton wide icon="dl" className="ws3-dialog-backup" disabled={backupBusy}
                onClick={() => { setWipeBackup(null); _runLockedBackupOperation(async () => { const r = await exportPersonalData(); setWipeBackup(r === true ? 'saved' : r === 'session' || r === 'partial' || r === 'download' ? r : 'none'); }); }}>Back up first</UiButton>
              {/* said here: the toast is behind the dialog, and Delete waits */}
              {backupBusy || wipeBackup ? (
                <p className="ws3-dialog-text" role="status">
                  {backupBusy ? 'Saving the backup…' : wipeBackup === 'saved' ? 'Backup saved.'
                    /* The file holds only this session's additions, not the library on the disk. */
                    : wipeBackup === 'session' ? deviceCopy('Your saved data couldn’t open, so that file holds only what you added since you opened the app. Deleting everything would lose the rest.')
                    /* The file lacks part of the library. */
                    : wipeBackup === 'partial' ? deviceCopy('This phone couldn’t read all of your data, so some of it is not in that backup. Deleting everything would lose it.')
                    /* lw-data-18: a browser download: nothing here can tell whether it finished. */
                    : wipeBackup === 'download' ? 'The backup is on its way to your downloads. Check that the file is there before you delete anything.'
                    : 'No backup was made.'}
                </p>
              ) : null}
              </div>
              <div className="ws3-dialog-foot">
              <input
                className="ws3-dialog-field"
                type="text"
                value={wipeText}
                autoFocus={deviceWord() === 'computer'}   /* on a phone the keyboard would stand over what is about to go */
                autoCapitalize="characters"
                autoCorrect="off"
                spellCheck={false}
                aria-label="Type DELETE to confirm"
                placeholder="Type DELETE"
                onClick={(e) => e.stopPropagation()}
                onChange={(e) => setWipeText(e.target.value)}
                onKeyDown={(e) => { if (e.key === 'Enter' && wipeOk && !backupBusy) { closeWipe(); _runLockedBackupOperation(wipeAll); } }}
              />
              <div className="ui-btn-row">
                <UiButton onClick={() => { closeWipe(); }}>Cancel</UiButton>
                <UiButton danger disabled={!wipeOk || backupBusy}
                  onClick={() => { if (!wipeOk || backupBusy) return; closeWipe(); _runLockedBackupOperation(wipeAll); }}>Delete everything</UiButton>
              </div>
              </div>
            </div>
          </div>
        )}
        {/* The restore's question. Nothing is done before its button; every other way out settles it as no. */}
        {/* Merge (gold: adds what this phone lacks, removes nothing, Undo after) or Replace, which asks once more. */}
        <ActionSheet id="settings-import-confirm" open={importConfirm != null} onClose={() => _settleImportConfirm(false)}
          className="ws3-restore" sub={importConfirm && _backupDay(importConfirm.date) ? 'Backup from ' + _backupDay(importConfirm.date) : null}
          title="Restore this backup?"
          confirm={restoreWhole ? { label: 'Restore', onConfirm: () => { _settleImportConfirm(true); return false; } } : importStep === 'replace' ? { label: 'Replace what is here', danger: true, onConfirm: () => { _settleImportConfirm(true); return false; } } : null}>
          {/* one session's additions: Merge only */}
          {importSessionOnly ? <p className="ws3-sheet-text ws3-skip-note">{SESSION_ONLY_LINE}</p> : null}
          {/* Nothing of his on this phone: no choice, the whole backup with its settings and tabs, which a merge would leave out
(backup-merge.js). */}
          {restoreWhole ? <p className="ws3-sheet-text">Your settings and open tabs come too. When it is done you can still undo it.{/** @type {any} */ (importConfirm).space || ''}</p> : null}
          {/* The answers first: the counts fill a phone, and would push them out of sight. */}
          {importConfirm && importStep === 'choose' && !restoreWhole ? (
            <div className="ws3-restore-choice">
              {importConfirm.summary ? <><RestoreSkipNote s={importConfirm.summary} here={importConfirm.here || null} /><RestoreNewerNote s={importConfirm.summary} /></> : null}
              <div className="ws3-restore-option">
                <UiButton kind="primary" wide onClick={() => _settleImportConfirm('merge')}>Add what is missing</UiButton>
                <p className="ws3-restore-line">{deviceCopy("Nothing on this phone is removed, and its settings stay as they are. You can undo it.")}</p>
              </div>
              {importSessionOnly ? null : (
                <div className="ws3-restore-option">
                  <UiButton wide onClick={() => setImportStep('replace')}>Replace</UiButton>
                  <p className="ws3-restore-line">{deviceCopy("The backup’s notes, highlights, settings and the rest take the place of this phone’s.")}</p>
                </div>
              )}
              <UiButton kind="text" wide onClick={() => _settleImportConfirm(false)}>Cancel</UiButton>
            </div>
          ) : null}
          {importConfirm && importConfirm.summary ? (
            <>
              <BackupCounts s={importConfirm.summary} here={restoreWhole ? null : importConfirm.here || null} />
              {importStep === 'choose' && !restoreWhole ? null : <><RestoreSkipNote s={importConfirm.summary} here={importConfirm.here || null} /><RestoreNewerNote s={importConfirm.summary} /></>}
              {importStep === 'replace' ? (
                <>
                  <RestoreAlsoNote s={importConfirm.summary} />
                  <p className="ws3-sheet-text">What the backup holds <strong>takes the place</strong> of what you have here. Anything it does not hold stays as it is.{importConfirm.space || ''} When it is done you can still undo it.</p>
                </>
              ) : null}
            </>
          ) : importConfirm && importStep === 'replace' ? <p className="ws3-sheet-text">{importConfirm.message}</p> : null}
        </ActionSheet>
        {/* The verdict, the counts, then Restore it. That button has a row of its own, not a .ui-sheet-foot, which would hide the x. */}
        {(() => {
          if (!verifyReport) return null;
          const v = _verifyWords(verifyReport);
          return (
            <ActionSheet id="settings-verify-result" open onClose={() => setVerifyReport(null)} className={'ws3-verify' + (verifyReport.level === 'warn' ? ' is-warn' : '')}
              title={v.title} sub={v.sub}>
              {v.s ? <BackupCounts s={v.s} /> : null}
              <p className="ws3-sheet-text">{v.line}</p>
              {v.s ? (
                <div className="ws3-verify-acts">
                  <UiButton disabled={backupBusy} onClick={() => { setVerifyReport(null); _runBackupOperation(importPersonalData); }}>Restore it</UiButton>
                </div>
              ) : null}
            </ActionSheet>
          );
        })()}

        <SettingsGroup sub={glance.progress} {...groupProps('progress')}>
          {readList ? null : <div className="settings-card">
            <SettingsRow
              label="Mark as read"
              find="scroll end progress read unread marks checked tick check mark chapters letters"
              checked={settings.markAsRead}
              onToggle={() => onToggle("markAsRead")}
            />
            {/* AOGCG (2026-10-22): off hides the path's Continue and keeps what is stored (U16). */}
            <SettingsRow
              label="Answers progress"
              desc="Continue in Answers"
              find="answers screen reading path progress"
              checked={settings.answersReadingPath !== false}
              onToggle={() => onToggle("answersReadingPath")}
            />
            <SelectField
              title="Count a streak day after"
              label="Count a streak day after"
              desc="In one chapter or letter"
              find="dwell time spent seconds reading streak days in a row"
              value={settings.dwellMs || "20000"}
              options={[
                { id: "3000",  label: "3 seconds" },
                { id: "5000",  label: "5 seconds" },
                { id: "10000", label: "10 seconds" },
                { id: "15000", label: "15 seconds" },
                { id: "20000", label: "20 seconds" },
                { id: "30000", label: "30 seconds" },
                { id: "45000", label: "45 seconds" },
                { id: "60000", label: "60 seconds" }
              ]}
              onChange={(v) => onSetting("dwellMs", v)}
            />
            {onOpenProgress ? (
              <SettingsNavRow icon="chart" label="See your progress" find="tab progress totals streaks statistics stats days in a row library yours" onClick={onOpenProgress} />
            ) : null}
          </div>}
          {settings.markAsRead && !searching && (
            <>
              {/* the total beside the label; sections open to their books */}
              <SectionLabel aside={totalItems ? totalRead.toLocaleString('en-US') + ' of ' + totalItems.toLocaleString('en-US') : undefined}>{readList ? 'Chapters and letters' : 'Read so far'}</SectionLabel>
              <div className="ws3-progs">
                {PROGRESS_GROUPS.map((grp) => {
                  const isOpen = openSections.has(grp.id);
                  const { read: sRead, total: sTotal } = tallyGroup(readItems, grp);
                  return (
                    <div key={grp.id} className="settings-card ws3-prog">
                      <ProgressRow label={grp.label} read={sRead} total={sTotal} words={wordStats && wordStats[grp.id]} open={isOpen} onToggle={() => toggleSection(grp.id)}
                        canClear={sRead > 0 || sectionBooks(grp).some((b) => hasFrontierFor(b.id))}
                        question={`Clear the read marks and saved places in “${grp.label}”?`}
                        onClear={readList ? null : () => sectionBooks(grp).forEach((b) => onClearBook(b.id))} />
                      {isOpen ? (
                        <div className="ws3-prog-books">
                          {grp.genres.map((genre) => (
                            <React.Fragment key={genre.label}>
                              <div className="ws3-prog-genre">{genre.label}</div>
                              {genre.books.map((src) => {
                                // 11-29: a book opens to its chapters or letters, each to all that is kept about it.
                                const bookOpen = openSections.has('book:' + src.id);
                                return (
                                  <React.Fragment key={src.id}>
                                    <ProgressRow sub label={src.label} read={countFor(src.id)} total={src.total}
                                      open={bookOpen} onToggle={() => toggleSection('book:' + src.id)}
                                      canClear={countFor(src.id) > 0 || hasFrontierFor(src.id)}
                                      question={`Clear the read marks and saved places in “${src.label}”?` + (twinRead(readItems, src.id) ? ' Letters that stand in two places are cleared in both.' : '')}
                                      onClear={readList ? null : () => onClearBook(src.id)} />
                                    {bookOpen ? (
                                      <ReadProgressItems bookId={src.id} readItems={readItems}
                                        progress={(frontierData && frontierData.progress) || null}
                                        history={history} historyOn={settings.historyEnabled !== false}
                                        openAt={openItem.startsWith(src.id + ':') ? openItem.slice(src.id.length + 1) : null}
                                        onOpenAt={(key) => setOpenItem(key === null ? '' : src.id + ':' + key)} onOpen={onOpenItem || undefined}
                                        onMark={(bid, key) => onMarkItem && onMarkItem(bid, key)}
                                        onUnmark={(bid, key) => onUnmarkItem && onUnmarkItem(bid, key)} />
                                    ) : null}
                                  </React.Fragment>
                                );
                              })}
                            </React.Fragment>
                          ))}
                        </div>
                      ) : null}
                    </div>
                  );
                })}
              </div>
              {readList ? null : <ClearAllMarks canClear={hasAnyMark || frontierKeys.length > 0} onClearAll={onClearAll} />}
            </>
          )}
        </SettingsGroup>
        {/* the same three while finding, each found by its own words */}
        {mode !== 'root' && <SettingsGroup sub={glance.help} {...groupProps('help')}>
          <div className="settings-card">
            <HelpRow icon="help" title="Show me around" meta={TOUR_LENGTH} onClick={startTour} />
            {onTasks ? <TasksRow Row={HelpRow} onTasks={onTasks} /> : null}
            <InstallRow Row={HelpRow} />
            <WriteRow Row={HelpRow} />
            {onAbout ? <AboutRootRow Row={HelpRow} onAbout={onAbout} /> : null}
          </div>
        </SettingsGroup>}
        </RootCard>

        {/* The section stays "help" and .open: the tour and smoke:ci look for the About row there. */}
        {mode === 'root' && (
          <section className="settings-section is-root open" data-settings-group="help">
            <div className="ui-group ws1-root-card">
              <ListRow icon="help" title="Show me around" onClick={startTour} meta={TOUR_LENGTH} />
              {onTasks ? <TasksRow onTasks={onTasks} /> : null}
              {/* The one place to install. */}
              <InstallRow />
              <WriteRow />
              {onAbout ? (
                <AboutRootRow onAbout={onAbout} />
              ) : null}
            </div>
          </section>
        )}

        {searching && (
          <>
            {foundCount || !(elsewhere.length || backupHit) ? <SectionLabel>Also</SectionLabel> : null}
            <div className="ui-group ws2-also">
              {backupHit ? <ListRow className="ws4-backup-hit" noLead title="Back up now" meta="In Your data" onClick={() => openScreen('data')} /> : null}
              {elsewhere.map((e) => <ListRow key={e.title} noLead title={e.title} meta={e.where} onClick={(e.opens && doors[e.opens]) || undefined} />)}
              {onSearchLibrary
                ? <ListRow noLead title={'Search for “' + settingsQuery.trim() + '”'} meta="In the books and letters" onClick={() => onSearchLibrary(settingsQuery.trim())} /> : null}
            </div>
          </>
        )}
        </div>
      </div>
    </ScreenLayout>
  );
}
