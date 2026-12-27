/* ═══════════════════════════════════════════════════════════════════════
   useTour — what "Show me around" may do to the app
   ═══════════════════════════════════════════════════════════════════════
   ES module, bundle-d. App() calls this once; the hook hands TourController
   three verbs, current on every render:

     home     the Read tab
     letter   Volume One, "Chosen by God"
     hold     remembers the reader's tabs, with the place on screen and the
              page of Settings or About that was open, writes them down and
              stops the saving; returns what puts them back and lets the
              saving go on (use-persisted-state's own freeze)

   touring() is for what would write while the tour shows its pages: the
   reading place and History (app.jsx), the read tracker (ScreenLayout).
   ═══════════════════════════════════════════════════════════════════════ */

import { TourController } from '../utils/tour-controller.js';
import { FIRST_LETTER } from '../utils/tour-steps.js';
import { holdViews } from '../utils/tab-view.js';

/** The tour is showing: the page behind it is its own, not one the reader opened. */
export const touring = () => TourController.getState().active;

/** @param {{ goHome: () => void, setScreen: (s: string) => void, setLetterId: (id: string) => void, tabState: any, withLivePlace: (tab: any) => any, forgetLivePlace: () => void }} args */
export function useTour({ goHome, setScreen, setLetterId, tabState, withLivePlace, forgetLivePlace }) {
  React.useEffect(() => {
    TourController.attachNav({
      home: goHome,
      letter: () => { setLetterId(FIRST_LETTER.id); setScreen(FIRST_LETTER.screen); },
      hold: () => {
        const { tabs, activeTabIdx, setTabs, setActiveTabIdx } = tabState;
        const kept = tabs.map(withLivePlace), showViews = holdViews();
        const w = /** @type {any} */ (window);
        if (w.__flushPersistState) w.__flushPersistState((/** @type {any} */ u) => u);
        if (w.__freezePersistState) w.__freezePersistState(true);
        return () => {
          forgetLivePlace(); showViews();
          setTabs(kept); setActiveTabIdx(activeTabIdx);
          if (w.__freezePersistState) w.__freezePersistState(false);
        };
      },
    });
  });
}
