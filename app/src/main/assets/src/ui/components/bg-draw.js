/* bg-draw - the context a tab drawn off screen for its card is rendered under (TABS6, 2026-11-12).
   TabStage renders another tab's real screen out of sight so its card gets a true picture without a visit. Under this context
   that screen claims none of the app's singletons (scroll element, read tracker, mark-as-read, audio prewarm, sheets), as a
   page beside the one being read does (ui/pager/page-context.js), and stands at the tab's saved place.
   Value: null outside a background draw, else { restore: the tab's saved place record or null, views: what its screens were
   showing (utils/tab-view.js) }. */

/** @type {any} */
export const BgDrawContext = React.createContext(/** @type {null | { restore: any, views?: any }} */ (null));
