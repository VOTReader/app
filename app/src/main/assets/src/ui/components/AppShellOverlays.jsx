/* ═══════════════════════════════════════════════════════════════════════
   AppShellOverlays — Cluster D (esbuild bundle-d.js)
   ═══════════════════════════════════════════════════════════════════════
   What sits ABOVE the ROUTES dispatch slot in App() (Phase 2 P9d): the
   app's own notices (storage, install, a merge's result, the tour) and
   the Garden's gate, its storage and bandwidth note with the picture
   quality. (The tab switcher has its own file: TabSwitcher.jsx.)

   These are unrelated to the per-screen render path — they sit above
   it as ephemeral overlays. Grouping them in one shell component keeps
   App() focused on screen composition. The component renders them in
   the same DOM order as before, so z-index stacking is preserved.

   Free-variable refs resolve from window at call time — same convention
   as the rest of this cluster.
   ═══════════════════════════════════════════════════════════════════════ */

import { GARDEN_TIERS } from '../../utils/garden.js';
import { formatBytes } from '../../utils/format-bytes.js';
import { ActionSheet } from './SelectField.jsx';
import { UiButton } from './UiParts.jsx';
import { UiIcon } from './UiIcon.jsx';
import { OPEN_YOUR_DATA_EVENT } from '../../utils/your-data-link.js';
import { InstallPopup } from './InstallCard.jsx';
import { MergeResultSheet } from './MergeResultSheet.jsx';
import { deviceCopy } from '../../utils/device-word.js';

export function AppShellOverlays({
  settings, updateSetting,
  // Garden warning
  gardenWarningOpen, setGardenWarningOpen,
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

  return (
    // ERR3: a crash in any overlay is caught HERE (fallback={null} → it vanishes
    // + logs) instead of escaping to the root boundary and taking down the app.
    // v15-01: it also comes back whenever an overlay opens or closes or the
    // screen changes (a reader's action, so a broken overlay cannot loop). It
    // never reset before: one crashed overlay also took the storage warning
    // away until a restart.
    <ErrorBoundary fallback={null} resetKey={[screen, !!gardenWarningOpen].join('|')}>
    <>
      <StorageHealthBanner onNavigateSettings={() => toSettingsRef.current()} />
      <Safari7DayModal />
      <IosPwaWelcomeCard onNavigateSettings={() => setScreen('settings')} />
      {/* The install popup comes up by itself on Home when the browser can install the app (Corbin 2026-11-20). */}
      <InstallPopup screen={screen} />
      {/* ORDER-merge: a merge's result (counts, Done, Undo) on the boot after its reload */}
      <MergeResultSheet />
      {/* The audio mini-player is app.jsx's, after the screen: here, before it, Tab and a screen reader met its
          controls ahead of the page's own (sweep W66). */}

      {/* WS6 (mock g-gate): the Garden's gate is a sheet. Quality as a column of sizes, the free space when the
          browser can say, Go back | Open the Garden. U09.6: offline, nothing of the Garden is on the phone before
          the first visit, so the same sheet says it needs a connection and offers only Go back. */}
      <GardenGate open={!!gardenWarningOpen} settings={settings} updateSetting={updateSetting}
        onClose={() => setGardenWarningOpen(false)}
        onOpen={() => { GardenWarningFlagStore.set(); setGardenWarningOpen(false); setScreen("garden-view"); }} />
      {/* The tour itself, a bundle-d free global (guarded like every shell free global: unit tests render the shell
          without it). Its offer, "Show me around", is an inline card at the end of the Read tab (HomeScreen). */}
      {typeof TourOverlay !== 'undefined' ? <TourOverlay /> : null}
    </>
    </ErrorBoundary>
  );
}

/** The Garden's gate (WS6, mock g-gate). @param {{ open: boolean, settings: any, updateSetting: (k: string, v: any) => void,
    onClose: () => void, onOpen: () => void }} props */
export function GardenGate({ open, settings, updateSetting, onClose, onOpen }) {
  const [free, setFree] = React.useState(/** @type {number|null} */ (null));
  React.useEffect(() => {
    if (!open) return undefined;
    let live = true;
    try {
      const est = typeof navigator !== 'undefined' && navigator.storage && navigator.storage.estimate ? navigator.storage.estimate() : null;
      if (est) est.then((e) => { if (live && e && e.quota) setFree(Math.max(0, e.quota - (e.usage || 0))); }, () => {});
    } catch (_e) { /* no estimate: the line leaves the number out */ }
    return () => { live = false; };
  }, [open]);
  const offline = typeof navigator !== 'undefined' && navigator.onLine === false;
  const total = /** @type {any} */ (globalThis).GARDEN_TOTAL || 209;
  // Only the Android app keeps a page it has shown; a browser asks for each one again (the first answer is a redirect
  // that is never cached), so there the words promise nothing.
  const keeps = typeof PlatformBridge !== 'undefined' && !!PlatformBridge && !!PlatformBridge.isAndroid;
  if (offline) {
    return (
      <ActionSheet open={open} onClose={onClose} label="A Return to The Garden" title="You’re offline" className="garden-gate">
        <p className="garden-gate-note">{keeps ? deviceCopy("The photographs download as you see them, then stay on this phone. Open the Garden once you are online.") : 'The photographs come from the internet. Open the Garden once you are online.'}</p>
        <div className="garden-gate-foot"><UiButton wide onClick={onClose}>Go back</UiButton></div>
      </ActionSheet>
    );
  }
  const pick = settings.gardenTier || 'standard';
  return (
    <ActionSheet open={open} onClose={onClose} label="A Return to The Garden" title="Before you begin" className="garden-gate"
      confirm={{ label: 'Open the Garden', onConfirm: () => { onOpen(); return false; } }} cancelLabel="Go back">
      <p className="garden-gate-note">{total}{keeps ? deviceCopy(' photographs. Each page downloads as you read and stays on this phone.') : ' photographs. Each page comes from the internet as you read.'}</p>
      <div className="ui-sheet-label garden-gate-label" id="garden-tier-label">Image size</div>
      <div className="ui-group is-inset garden-tier-selector" role="radiogroup" aria-labelledby="garden-tier-label">
        {GARDEN_TIERS.map((t) => (
          <button key={t.id} type="button" role="radio" aria-checked={pick === t.id}
            className={'ui-row is-one no-lead garden-tier-option' + (pick === t.id ? ' selected' : '')}
            onClick={() => updateSetting('gardenTier', t.id)}>
            <span className="ui-row-text"><span className="ui-row-title">{t.label}</span><span className="ui-row-meta">{t.short || t.desc}</span></span>
            <span className="ui-row-value">{String(t.size).replace(/^~\s*/, '')}</span>
            <span className="garden-tier-radio" aria-hidden="true" />
          </button>
        ))}
      </div>
      <div className="garden-gate-wifi">
        <UiIcon name="wifi" size="sm" />
        <p className="garden-gate-note">Best on Wi-Fi: the pages are large.{free != null ? ' ' + formatBytes(free) + deviceCopy(' free on this phone.') : ''} You can change the size any time in Settings.</p>
      </div>
    </ActionSheet>
  );
}
