/* ═══════════════════════════════════════════════════════════════════════
   useTour — what "Show me around" and a task's card may do to the app
   ═══════════════════════════════════════════════════════════════════════
   ES module, bundle-d. App() calls this once; the hook hands TourController
   its verbs, current on every render: the pages of utils/tour-steps.js
   (home, letter, scriptures, listen, yours, journal, data) and

     hold     remembers the reader's tabs, with the place on screen and the
              page of Settings or About that was open, writes them down and
              stops the saving (use-persisted-state's own freeze); returns
              what puts them back, or leaves him on the page (stay), and
              lets the saving go on

   touring() is for what would write while the tour shows its pages: the
   reading place and History (app.jsx), the read tracker (ScreenLayout).
   ═══════════════════════════════════════════════════════════════════════ */

import { TourController } from '../utils/tour-controller.js';
import { FIRST_LETTER } from '../utils/tour-steps.js';
import { holdViews } from '../utils/tab-view.js';
import { openYourData } from '../utils/your-data-link.js';

/** The tour is showing: the page behind it is its own, not one the reader opened. */
export const touring = () => TourController.getState().active;

/** @param {{ goHome: () => void, goScripturesHome: () => void, goJournalHub: () => void, setScreen: (s: string) => void, setLetterId: (id: string) => void, pushFromLetter: (entry: any) => void, tabState: any, withLivePlace: (tab: any) => any, forgetLivePlace: () => void }} args */
export function useTour({ goHome, goScripturesHome, goJournalHub, setScreen, setLetterId, pushFromLetter, tabState, withLivePlace, forgetLivePlace }) {
  const [, redraw] = React.useReducer((/** @type {number} */ n) => n + 1, 0);
  React.useEffect(() => {
    TourController.attachNav({
      home: goHome,
      letter: () => { setLetterId(FIRST_LETTER.id); setScreen(FIRST_LETTER.screen); },
      scriptures: () => { goHome(); goScripturesHome(); },
      listen: () => { goHome(); setScreen('audio-library'); },
      yours: () => { goHome(); setScreen('library'); },
      journal: goJournalHub,
      data: () => openYourData(),   // the shell hears it and goes to Settings (AppShellOverlays.jsx)
      hold: () => {
        const { tabs, activeTabIdx, setTabs, setActiveTabIdx } = tabState;
        const kept = tabs.map(withLivePlace), showViews = holdViews();
        const w = /** @type {any} */ (window);
        if (w.__flushPersistState) w.__flushPersistState((/** @type {any} */ u) => u);
        if (w.__freezePersistState) w.__freezePersistState(true);
        return (/** @type {boolean} */ stay) => {
          if (stay) {
            // On the sample letter he only looks at how it is done: Back is the list he came from, Continue his own letter.
            if (TourController.getState().task?.go === 'letter') {
              const { screen, letterId, views } = kept[activeTabIdx];
              showViews();
              tabState.updateActiveTab(() => ({ views }));
              pushFromLetter({ sourceScreen: screen, sourceLetterId: letterId, destSnapshot: { screen: FIRST_LETTER.screen, letterId: FIRST_LETTER.id }, midway: true, silent: true });
            }
            redraw();   // what stood still while touring() goes on
          } else { forgetLivePlace(); showViews(); setTabs(kept); setActiveTabIdx(activeTabIdx); }
          if (w.__freezePersistState) w.__freezePersistState(false);
        };
      },
    });
  });
}
