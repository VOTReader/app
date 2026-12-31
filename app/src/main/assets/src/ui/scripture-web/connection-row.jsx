/* ═══════════════════════════════════════════════════════════════════════
   scripture-web/connection-row — the one row every Scripture Web list draws.
   Cluster F (bundle-d)
   ═══════════════════════════════════════════════════════════════════════

   A connection row: a reference and a one-line preview of the verse text (or a meta line, then
   the verse as `quote`: "2 more threads here").
   The docked panel (web-panel.jsx) and the no-WebGL list
   (WebFallbackList.jsx) both draw it (digest B1: "reuse the WFL card so the
   main screen and the fallback share one component"); `skin` picks the
   class set, because the fallback keeps its own theme-aware look (.swf-*)
   while the panel is pinned dark (.sw-row-*, spec 4.6).

   The row's main button does the row's own thing (choose that connection,
   open that verse); hover and keyboard focus anywhere on the row call
   `onLight` (the panel lights the row's thread on the canvas, A5) and
   leaving it calls `onLight(null)`. The verses connected to where the reader
   is are rows of their own, read in place (verse-rows.jsx).
   ═══════════════════════════════════════════════════════════════════════ */

import { quotesKept } from '../components/VerseLines.jsx';
import { refKept, useLangOf } from './verse-rows.jsx';

/**
 * @param {{
 *   title: string, text?: string, quote?: string, skin?: 'panel' | 'fallback',
 *   onMain?: () => void, mainLabel?: string,
 *   onLight?: (on: boolean) => void, mainClass?: string,
 * }} props
 */
export function ConnectionRow({ title, text, quote, skin = 'panel', onMain, mainLabel, onLight, mainClass }) {
  const fallback = skin === 'fallback';
  // a named row keeps its verse: the name replaces the button's words, so the preview is its
  // description (ideas audit s24.1)
  const textId = React.useId(), lang = useLangOf(quote || (fallback ? text : ''));   // the list's text is a verse, the panel's a line of ours
  const described = mainLabel && text ? textId : undefined;
  const c = fallback
    ? { li: undefined, main: 'swf-row', top: 'swf-row-top', ref: 'swf-ref', text: 'swf-snip' }
    : { li: 'sw-row', main: 'sw-row-main', top: 'sw-row-top', ref: 'sw-row-ref', text: 'sw-row-text' };
  // a list keeps its rows' old hooks (.sw-choice-row, .sw-choice-chapter)
  if (mainClass) c.main += ' ' + mainClass;
  const light = onLight ? {
    onMouseEnter: () => onLight(true), onMouseLeave: () => onLight(false),
    onFocus: () => onLight(true),
    onBlur: (/** @type {any} */ e) => { if (!e.currentTarget.contains(e.relatedTarget)) onLight(false); },
  } : {};
  return (
    <li className={c.li} {...light}>
      <button type="button" className={c.main} onClick={onMain} aria-label={mainLabel} aria-describedby={described}>
        <span className={c.top}>
          <span className={c.ref}>{refKept(title)}</span>
        </span>
        {text ? <span className={c.text} id={described} lang={quote ? undefined : lang}>{text}</span> : null}
        {quote ? <span className={c.text + ' sw-row-quote'} lang={lang}>{quotesKept(quote)}</span> : null}
      </button>
    </li>
  );
}
