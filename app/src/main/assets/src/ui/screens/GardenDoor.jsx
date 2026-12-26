/* ═══════════════════════════════════════════════════════════════════════
   GardenDoor — the Garden's page in the reading order
   ═══════════════════════════════════════════════════════════════════════
   After the last Holy Days page Next lands here, and Next here is the first study (lead, 2026-12-22). The 209 pictures
   come from the internet and fill the screen, so they are not pages to press Next through: they open from this page, and
   their Back returns to it. Read offline, the way on is one press, not 209 pictures that did not load.
   The picture is the Garden's own cover, kept with the app. */
import { EndNav, usePageEnds } from '../components/EndNav.jsx';
import { UiButton } from '../components/UiParts.jsx';
import { LetterWebLinks } from '../components/LetterSongs.jsx';
import { pageArrows } from '../pager/page-ends.js';
import { GARDEN_LINKS, GARDEN_TOTAL } from '../../utils/garden.js';
import { useStoreVersion } from '../../hooks/use-store-version.js';

/**
 * @param {{ onOpen: () => void, onBack: () => void, onSearch?: () => void,
 *   onSettings: () => void, onHistory: () => void, theme: any, onThemeChange: any }} props
 */
export function GardenDoor({ onOpen, onBack, onSearch, onSettings, onHistory, theme, onThemeChange }) {
  const store = typeof GardenPosStore !== 'undefined' ? GardenPosStore : null;
  useStoreVersion(store);
  const at = store ? store.get() : 0;
  const ends = usePageEnds();
  return (
    <ScreenLayout
      placeKey="garden-door"
      navChildren={LibraryNav({ onBack, backLabel: 'Read', arrows: pageArrows(ends), reading: true, onSettings, onHistory, onSearch, theme, onThemeChange })}
    >
      <header className="hero"><div className="hero-content">
        <div className="hero-eyebrow">The Volumes of Truth</div>
        <h1 className="hero-title">A Return to The Garden</h1>
      </div></header>
      <div className="garden-door">
        <button type="button" className="garden-door-cover" onClick={onOpen} aria-label="Open the Garden">
          <img src="garden-cover.jpg" width="720" height="921" alt="" decoding="async" />
        </button>
        <UiButton kind="primary" wide onClick={onOpen}>Open the Garden</UiButton>
        <p className="garden-door-note">{GARDEN_TOTAL + ' pictures' + (at > 1 && at <= GARDEN_TOTAL ? '. You were on page ' + at + '.' : '')}</p>
        <div className="garden-web"><LetterWebLinks letter={GARDEN_LINKS} /></div>
        <EndNav />
      </div>
    </ScreenLayout>
  );
}
