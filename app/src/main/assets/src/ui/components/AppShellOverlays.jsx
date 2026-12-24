/* ═══════════════════════════════════════════════════════════════════════
   AppShellOverlays — Cluster D (esbuild bundle-d.js)
   ═══════════════════════════════════════════════════════════════════════
   What sits ABOVE the ROUTES dispatch slot in App() (Phase 2 P9d): the
   app's own notices (storage, install, a merge's result, the tour).
   (The tab switcher has its own file: TabSwitcher.jsx.)

   These are unrelated to the per-screen render path — they sit above
   it as ephemeral overlays. Grouping them in one shell component keeps
   App() focused on screen composition. The component renders them in
   the same DOM order as before, so z-index stacking is preserved.

   Free-variable refs resolve from window at call time — same convention
   as the rest of this cluster.
   ═══════════════════════════════════════════════════════════════════════ */

import { OPEN_YOUR_DATA_EVENT, openYourData } from '../../utils/your-data-link.js';
import { InstallPopup } from './InstallCard.jsx';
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
    // ERR3: a crash in any overlay is caught HERE (fallback={null} → it vanishes
    // + logs) instead of escaping to the root boundary and taking down the app.
    // v15-01: it also comes back whenever the screen changes (a reader's action,
    // so a broken overlay cannot loop). It never reset before: one crashed
    // overlay also took the storage warning away until a restart.
    <ErrorBoundary fallback={null} resetKey={screen}>
    <>
      <StorageHealthBanner onNavigateSettings={() => toSettingsRef.current()} />
      <Safari7DayModal />
      <IosPwaWelcomeCard onBringOver={() => openYourData()} />
      {/* The install popup comes up by itself on Home when the browser can install the app (Corbin 2026-11-20). */}
      <InstallPopup screen={screen} />
      {/* ORDER-merge: a merge's result (counts, Done, Undo) on the boot after its reload */}
      <MergeResultSheet />
      {/* The audio mini-player is app.jsx's, after the screen: here, before it, Tab and a screen reader met its
          controls ahead of the page's own (sweep W66). */}

      {/* The tour itself, a bundle-d free global (guarded like every shell free global: unit tests render the shell
          without it). Its offer, "Show me around", is an inline card at the end of the Read tab (HomeScreen). */}
      {typeof TourOverlay !== 'undefined' ? <TourOverlay /> : null}
    </>
    </ErrorBoundary>
  );
}
