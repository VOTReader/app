/* page-context — what a reading page is told by the strip it stands on (ReaderPager).

   { active: it is the page being read; id: its place in the strip; ends: what is before and after it (page-ends.js);
     frame(parts): hands its top bar to the strip, which draws the bar of the page being read; bar(): that bar's element }

   A reading view draws the same whether it is being read or stands beside the page being read: everything a reader can see is
   there before it slides in. Only what acts (marking read, warming the audio, sheets, the read-along, taps) waits for `active`,
   and starts on the same nodes when the page becomes the one being read. */
import { BgDrawContext } from '../components/bg-draw.js';

/** @typedef {{ active: boolean, id: string, ends: import('./page-ends.js').Ends, frame: (parts: any) => void, bar: () => Element | null }} PageCtx */
export const PageContext = React.createContext(/** @type {PageCtx | null} */ (null));

/** Is this the page being read? True for a view on its own (no strip); false for one drawn for a tab's picture. */
export function usePageActive() {
  const page = React.useContext(PageContext);
  const bg = React.useContext(BgDrawContext);
  return page ? page.active : !bg;
}
