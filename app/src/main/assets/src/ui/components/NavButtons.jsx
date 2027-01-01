/* ═══════════════════════════════════════════════════════════════════════
   NavButtons — Cluster D (esbuild bundle-d.js)
   ═══════════════════════════════════════════════════════════════════════ */

import { GearMenuBtn } from './GearMenu.jsx';
import { deviceWord } from '../../utils/device-word.js';
import { IconFrame } from './UiIcon.jsx';

/* `hide` drops single icons: ['settings'|'history'|'search'|'theme']. Don't reword the titles: app.css and the Settings
   switches select on them (`.nav-search-btn[title^="Search"]`, `[title="History"]`). The aria-label is the name, as a
   title isn't always read. */
/* Where the gear goes: ScreenLayout gives { host }, its slot after Tabs, so the keyboard's order is the eye's without
   CSS `order`. Without one it is drawn inline, first. */
export const NavGearHost = React.createContext(null);

/** The Search button's tooltip; at a computer it names the key that does the same (use-desktop-keyboard.js). */
export const searchTitle = () => (deviceWord() === 'computer' ? 'Search (/)' : 'Search');

export function NavButtons({ onSettings, onHistory, onSearch, theme, onThemeChange, reading, chapterBookmark, hide }) {
  const off = (k) => !!(hide && hide.indexOf(k) !== -1);
  // GEAR1: the gear opens Quick settings (text size, theme, History, plans, Settings); Settings is its last row.
  const gear = off('settings') ? null : <GearMenuBtn className="settings-gear-btn" onSettings={onSettings} />;
  return (
    <>
      {/* a Consumer, not a hook: tests (and callers) invoke NavButtons(...) as a plain function */}
      <NavGearHost.Consumer>{(gearHost) => (gearHost ? (gearHost.host ? ReactDOM.createPortal(gear, gearHost.host) : null) : gear)}</NavGearHost.Consumer>
      {off('history') ? null : (
      <button className={reading ? "nav-search-btn nav-history-reading" : "nav-search-btn"} onClick={onHistory} title="History" aria-label="History">
        <IconFrame w="1.6">
          <polyline points="1 4 1 10 7 10" />
          <path d="M3.51 15a9 9 0 1 0 .49-5.01" />
        </IconFrame>
      </button>
      )}
      {/* product-3: no onSearch (Search switched off in Settings) draws no Search button, as RootNav already did */}
      {off('search') || !onSearch ? null : (
      <button className="nav-search-btn" onClick={onSearch} title={searchTitle()} aria-label="Search">
        <IconFrame w="1.6">
          <circle cx="11" cy="11" r="8" />
          <line x1="21" y1="21" x2="16.65" y2="16.65" />
        </IconFrame>
      </button>
      )}
      {(chapterBookmark || reading) && <ChapterBookmarkBtn chapterBookmark={chapterBookmark} room={!!reading} />}
      {off('theme') ? null : <ThemeBtn theme={theme} onThemeChange={onThemeChange} />}
    </>
  );
}
