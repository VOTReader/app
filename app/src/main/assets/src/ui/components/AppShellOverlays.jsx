/* The app's own notices above every screen (storage, install, a merge's result, the tour). Their order here is the
   order they stack in. */

import { OPEN_YOUR_DATA_EVENT, openYourData } from '../../utils/your-data-link.js';
import { InstallBanner, InstallPopup } from './InstallCard.jsx';
import { MergeResultSheet } from './MergeResultSheet.jsx';
import { restoreJournalDrafts } from '../screens/JournalEditorScreen.jsx';

export function AppShellOverlays({
  setScreen, goSettings = null,
  // "Show me around" (review-tutorial): the Home strip needs the screen; the overlay needs nothing.
  screen,
}) {
  // Going to Settings from a banner or a toast keeps the way back (goSettings saves where he was).
  const toSettingsRef = React.useRef(() => {});
  toSettingsRef.current = () => { if (screen === 'settings') return; if (goSettings) goSettings(); else setScreen('settings'); };
  // id-datasafe2 171: a toast's "Open Your Data" goes to Settings; Settings opens the group.
  React.useEffect(() => {
    const go = () => toSettingsRef.current();
    window.addEventListener(OPEN_YOUR_DATA_EVENT, go);
    return () => window.removeEventListener(OPEN_YOUR_DATA_EVENT, go);
  }, [setScreen]);

  React.useEffect(restoreJournalDrafts, []);

  return (
    // A crash in one ends here, not at the root, and it comes back when the screen changes, so a broken one can't loop.
    <ErrorBoundary fallback={null} resetKey={screen}>
    <>
      <StorageHealthBanner />
      <Safari7DayModal />
      <IosPwaWelcomeCard onBringOver={() => openYourData()} />
      {/* The install popup comes up by itself on Home when the browser can install the app (Corbin 2026-11-20). */}
      <InstallPopup screen={screen} />
      <InstallBanner />
      {/* ORDER-merge: a merge's result (counts, Done, Undo) on the boot after its reload */}
      <MergeResultSheet />
      {/* The audio mini-player is app.jsx's, after the screen: here, before it, Tab and a screen reader met its
          controls ahead of the page's own (sweep W66). */}

      {/* The tour itself, read as a global. Its offer is on Home. */}
      {typeof TourOverlay !== 'undefined' ? <TourOverlay /> : null}
    </>
    </ErrorBoundary>
  );
}
