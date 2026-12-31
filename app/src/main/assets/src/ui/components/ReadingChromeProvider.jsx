/* ═══════════════════════════════════════════════════════════════════════
   ReadingChromeProvider — Cluster D (esbuild bundle-d.js)
   ───────────────────────────────────────────────────────────────────────
   One provider for the floating reading chrome that App owns but does not
   render: the resume-reading dot (top nav) and the autoscroll transport
   (portaled pill). Both need App-level state — the current screen, the
   reading position, user settings — and neither is worth its own wrapper
   in app.jsx, which is held to a hard 800-line canary.

   Contexts carry CONFIG only. The page being read (its column, whether it
   can turn) reaches AutoScrollControl as props from ui/pager/ReaderPager.jsx,
   because that is where it exists.
   ═══════════════════════════════════════════════════════════════════════ */

import { ReadingDotContext } from './ResumeReadingNavBtn.jsx';
import { AutoScrollContext } from './AutoScrollControl.jsx';
import { NavMenuContext } from './MoreMenu.jsx';
import { clampLpm, clampEndDwell } from '../../hooks/use-autoscroll.js';
import { usePlanReminders, usePlanKeeper } from '../../utils/plan-runs.js';
import { tellShown } from '../../data/translations.js';
import { OfflineEditions } from '../../utils/offline-editions.js';
import { continueEntry, continueLabel } from '../screens/HomeScreen.jsx';
import { visitOf } from '../../utils/next-visit.js';
import { placeOfNav } from '../../utils/reading-order.js';

// The dwell clamp moved next to clampLpm in the transport module (the pill's
// own stepper needs it, and importing this file from there would be a cycle).
// Re-exported here because this is the seam everything else already imports.
export { clampEndDwell };

/**
 * @param {{ screen: string, history?: any[], lastRead?: () => any, onContinue?: (entry: any) => void, settings: any,
 *   updateSetting?: (key: string, value: any) => void, nav?: any, children?: any }} props  lastRead: the page read last,
 *   whatever the History keeps (use-reading-position-nav lastReadPlace); onContinue opens a row (utils/open-history-entry.js)
 */
export function ReadingChromeProvider({ screen, history = [], lastRead = () => null, onContinue = () => {}, settings, updateSetting, nav, children }) {
  const s = settings || {};
  // The translations he chose for his lists, for whatever is drawn under here (data/translations.js).
  tellShown(s.shownTranslations, s.translation, (ids) => { if (updateSetting) updateSetting('shownTranslations', ids); });
  React.useEffect(() => {   // before the worker looks what its library misses (offline-library.js, 9 s)
    const t = setTimeout(OfflineEditions.tidyAtStart, 5000, s.shownTranslations);
    return () => clearTimeout(t);
  }, []);   // eslint-disable-line react-hooks/exhaustive-deps -- once, with the list the app opened on
  // The Continue button goes on with what every Continue does (HomeScreen); with History off, with the page read last.
  const visits = !s.showReadingDot ? [] : s.historyEnabled !== false ? history : [visitOf(placeOfNav(lastRead()))];
  const onward = continueEntry(visits), label = continueLabel(onward);
  // Deliberately un-memoized (carried over from app.jsx): onContinue reads
  // live nav state from its closure, and the sole consumer is one tiny button.
  const dotValue = { screen, enabled: !!label, name: label ? label.title : '', onGo: () => onContinue(onward) };
  const autoValue = React.useMemo(() => ({
    enabled: !!s.autoScroll,
    speedLpm: clampLpm(s.autoScrollLpm),
    autoNext: !!s.autoScrollNext,
    endDwellMs: clampEndDwell(s.autoScrollEndMs),
    type: s.fontScale + s.fontStyle,   // what the text is set in: with another, its lines break anew
    onSpeedChange: (lpm) => { if (updateSetting) updateSetting('autoScrollLpm', String(lpm)); },
    // Same write-back shape for the dwell, so the countdown can be tuned from
    // the pill without a trip to Settings. Clamped here, not at the caller.
    onDwellChange: (ms) => { if (updateSetting) updateSetting('autoScrollEndMs', String(clampEndDwell(ms))); },
  }), [s.autoScroll, s.autoScrollLpm, s.autoScrollNext, s.autoScrollEndMs, s.fontScale, s.fontStyle, updateSetting]);

  // The top bar's ⋯ menu (MoreMenu.jsx): App's theme and two destinations, the
  // compact-bar and history switches, and the text size it steps. Un-memoized
  // for the same reason as dotValue: `nav` is a fresh object each App render.
  const n = nav || {};
  // The stored reading plans are kept as they should be today, and an Android reminder still on follows them. Here, not
  // in App, because this provider is App's always-mounted chrome and already holds the way to the plans.
  usePlanKeeper({ legacy: s.readingPlans, onLegacyMoved: (left) => { if (updateSetting) updateSetting('readingPlans', left); } });
  usePlanReminders(() => { if (screen !== 'reading-plans' && n.onPlans) n.onPlans(); });
  const menuValue = {
    enabled: true,   // the compact bar is the only bar since the three tabs (2026-11-10)
    screen,          // GEAR1: the Quick settings block leaves out a door back to this screen
    historyEnabled: s.historyEnabled !== false,
    theme: n.theme || 'dark',
    onThemeChange: n.onThemeChange || (() => {}),
    onSettings: n.onSettings || (() => {}),
    onHistory: n.onHistory || (() => {}),
    onPlans: n.onPlans || null,
    fontScale: String(s.fontScale || '1'),
    onFontScale: (v) => { if (updateSetting) updateSetting('fontScale', v); },
    // A Bible chapter's menu also switches the translation (mw17 A02.1).
    translationHere: screen === 'bible-ch',
    translation: String(s.translation || 'nkjv'),
    // r-menu: Auto-scroll starts (and stops) from the reader menu; the pill shows while it is on.
    autoScroll: !!s.autoScroll,
    onAutoScroll: (on) => { if (updateSetting) updateSetting('autoScroll', !!on); },
    // FIXC: the chapter on screen shows the pick even over a loaded recording or a KJV search visit.
    onTranslation: (v) => { if (updateSetting) updateSetting('translation', v); document.dispatchEvent(new CustomEvent('vot:translation-pick')); },
  };

  return (
    <ReadingDotContext.Provider value={dotValue}>
      <AutoScrollContext.Provider value={autoValue}>
        <NavMenuContext.Provider value={menuValue}>
          {children}
        </NavMenuContext.Provider>
      </AutoScrollContext.Provider>
    </ReadingDotContext.Provider>
  );
}
