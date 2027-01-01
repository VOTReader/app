/* ═══════════════════════════════════════════════════════════════════════
   MoreMenu — the top bar's "⋯" menu (Cluster D, esbuild bundle-d.js)
   ═══════════════════════════════════════════════════════════════════════
   THE REDESIGN'S FIRST STRUCTURAL STEP (2026-09-25). The top bar carried
   six to eight equal-weight gold icons (back, home, settings, history,
   search, bookmark, theme, tabs). A UX walk of seven reader journeys ranked
   that the #1 friction — a newcomer cannot tell the icons apart — and all
   three directions of the Codex image mockups ($SWARM/calls/ux-0925/)
   folded them into one "more" menu. Settings, History and the theme switch
   are never in a reader's bar (app.css "the reader bar holds no gear") and live here, with names, beside a
   Text size stepper; Back, Home, Search, the bookmark and Tabs stay.

   ScreenLayout mounts the button at the end of every top bar. Its actions
   come from NavMenuContext, provided by ReadingChromeProvider (App owns the
   state; app.jsx is held to an 800-line canary, so it passes one `nav`
   prop there instead of wrapping another provider).

   Behaviour:
   - a dropdown portaled to <body>, anchored under the button's right edge; how it opens, closes and takes the
     keyboard is bar-menu.js, shared with the gear's sheet;
   - it also closes when the reader scrolls the page (a wheel or a touch drag; never the app's own scrollTop
     writes, such as read-along's follow glide or a text-size reflow);
   - the theme and text size controls keep it open so the reader sees each change land.

   COPY WEBSITE LINK (cp2, Corbin 2026-09-27). On a reading page the site
   has (a letter, a Words To Live By / Blessed / Holy Days entry, a Letter
   Study, the Matthew Study Bible, an Answers topic), the first item copies
   that page's link on thevolumesoftruth.com (answersonlygodcangive.com for
   an Answers topic): the link alone, for a reader who wants to send the
   letter, not a quote. A Bible chapter has no page there: its own link stands
   here where nothing can be shared (a computer's Firefox). The page is read when the menu opens, from the
   data-copy-key the page declares for Copy (utils/passage-copy.js
   pageOnScreen), so no screen passes anything in. A refused clipboard keeps
   the link on screen (CopyFallbackSheet) instead of losing it.

   SHARE (2026-12-23). The whole page, chapter, letter or topic, to the phone's
   share sheet: until now only selected words could be shared, and a Bible
   chapter had no link at all. What goes is utils/share-ending.js sharedPage.
   ═══════════════════════════════════════════════════════════════════════ */

import { pageOnScreen } from '../../utils/passage-copy.js';
import { sharedPage, sourceLink } from '../../utils/share-ending.js';
import { readableHost } from '../../utils/site-link.js';
import { copyText, shareText, canShareText } from '../../utils/copy-share.js';
import { editionShownLabel, useOfflineEditions } from '../../utils/offline-editions.js';
import { CopyFallbackSheet } from '../sheets/CopyFallbackSheet.jsx';
import { TranslationSheet } from './TranslationSheet.jsx';
import { translationName } from '../../data/translations.js';
import { pageMenu } from '../../utils/page-menu.js';
import { hearAll, PAGE_MOVED } from '../../utils/reader-hand.js';
import { useBarMenu } from './bar-menu.js';
import { AnnotationHintItem } from './AnnotationHint.jsx';
import { SheetGrab } from './SheetHandle.jsx';
import { MenuRow } from './MenuRow.jsx';
import { QuickSettingsRows, QuickSettingsLive, stepFontScale } from './QuickSettings.jsx';
import { canFullScreen } from '../../utils/fullscreen-gesture-event.js';
import { IconFrame } from './UiIcon.jsx';

// The text-size step moved to QuickSettings.jsx with the block it serves (GEAR1); kept importable from here.
export { stepFontScale };

/**
 * @typedef {Object} NavMenuValue
 * @property {boolean} enabled          always true since the three tabs (2026-11-10)
 * @property {boolean} historyEnabled   settings.historyEnabled !== false
 * @property {string} theme             'dark' | 'light'
 * @property {(t: string) => void} onThemeChange
 * @property {() => void} onSettings
 * @property {() => void} onHistory
 * @property {(() => void) | null} [onPlans]  mw18 C8: Reading plans, beside History
 * @property {string} fontScale         settings.fontScale ("1" = 100 %)
 * @property {(v: string) => void} onFontScale
 * @property {boolean} [translationHere] a Bible chapter: the menu offers the translation picker
 * @property {string} [translation]      settings.translation
 * @property {(v: string) => void} [onTranslation]
 * @property {boolean} [autoScroll]      settings.autoScroll (r-menu's Auto-scroll row says On / Off)
 * @property {(on: boolean) => void} [onAutoScroll]
 * @property {string} [screen]          the screen on show: a door back to it is left out (QuickSettings.jsx)
 */

/** The ⋯ menu's actions and state (a NavMenuValue, or null outside the provider). */
export const NavMenuContext = React.createContext(/** @type {NavMenuValue | null} */ (null));

/** "TheVolumesofTruth.com": the site a link goes to, under "Copy website link". @param {string} link */
function siteName(link) {
  try { return readableHost(new URL(link).host); } catch (_e) { return ''; }
}

/** At large text a site's name is wider than the row: it breaks before its ".com", never inside the word. @param {string} s */
function beforeDot(s) {
  const i = s.lastIndexOf('.');
  return i > 0 ? <>{s.slice(0, i)}<wbr />{s.slice(i)}</> : s;
}

/** @param {string} text */
function toast(text) {
  if (typeof showToast === 'function') showToast({ id: 'vot-toast-copy', className: 'vot-toast', text });
}

/** The translation picked, and that its words are the NKJV's while its own are not on this phone. @param {{ code?: string }} props */
function TranslationShown({ code }) {
  useOfflineEditions(code);   // read as the menu opens
  return editionShownLabel(code, translationName(code));
}

export function MoreMenuBtn() {
  const ctx = React.useContext(NavMenuContext);
  const { open, setOpen, btnRef, menuRef, place, close, onKeyDown, go } = useBarMenu('more-menu');
  // The page on screen's website link, read as the menu opens (cp2).
  const [page, setPage] = React.useState(/** @type {ReturnType<typeof pageOnScreen>} */ (null));
  const [fallback, setFallback] = React.useState(/** @type {string|null} */ (null));
  // The screen's own items (utils/page-menu.js, id-datasafe 122), read as the menu opens.
  const [pageItems, setPageItems] = React.useState(/** @type {any[]|null} */ (null));
  const [pickOpen, setPickOpen] = React.useState(false);
  // Whether this bar's screen is a page that can auto-scroll (the reader, ui/pager/reader-frame.jsx), read as the menu opens: elsewhere the row would switch the setting on and do nothing.
  const [canAutoScroll, setCanAutoScroll] = React.useState(false);
  const closePick = React.useCallback(() => setPickOpen(false), []);

  React.useLayoutEffect(() => {
    if (!open || !btnRef.current) return;
    let here = null;
    try { here = pageOnScreen(); } catch (_e) { here = null; }   // a menu never breaks on a page it cannot name
    setPage(here);
    // An Answers topic's own card comes last, whichever part of the page mounted first: on a topic turned to it stood over Find.
    const own = pageMenu();
    setPageItems(own && own.sort((a, b) => Number(a.key === 'answers-card') - Number(b.key === 'answers-card')));
    const layout = btnRef.current.closest('.screen-layout');
    setCanAutoScroll(!!(layout && layout.classList.contains('reader')));
  }, [open, btnRef]);

  React.useEffect(() => {
    if (!open) return undefined;
    // The READER's scroll closes it, not a 'scroll' event: the app writes .screen-scroll's
    // scrollTop on its own (read-along's follow glide every frame, a text-size step's
    // reflow re-seat, the autoscroll), and a 'scroll' listener shut the menu on each of
    // those (sweep v022). A wheel or a touch drag is the reader. A ctrl+wheel
    // zooms, and useUnderButton re-anchors the menu instead.
    const onUserScroll = (/** @type {Event} */ e) => {
      if (menuRef.current && e.target instanceof Node && menuRef.current.contains(e.target)) return;
      if (e.type === 'wheel' && /** @type {WheelEvent} */ (e).ctrlKey) return;
      close(false);
    };
    return hearAll(document, PAGE_MOVED, onUserScroll);
  }, [open, close, menuRef]);

  if (!ctx || !ctx.enabled) return null;

  // Copy website link: the reader stays on the page, so focus goes back to ⋯;
  // the toast names what was copied, and a refused clipboard shows the link.
  const appLink = page && !page.link && page.source && !canShareText() ? sourceLink(page.source, 'app') : '';
  const copyPageLink = () => {
    const here = page;
    close(true);
    if (!here) return;
    // The whole address, https:// included, or Discord leaves it plain text (share-ending.js sourceLink).
    const link = here.link || appLink;
    copyText(link).then((outcome) => {
      if (outcome === 'copied') toast('Link copied: ' + here.reference);
      else setFallback(link);
    });
  };
  const sharePage = () => {
    const text = page && page.source ? sharedPage(page.source) : '';
    close(true);
    if (!text) return;
    shareText(text).then((outcome) => {
      if (outcome === 'copied-instead') toast('Copied. Paste it where you want to share it.');
      else if (outcome === 'failed') setFallback(text);
    });
  };
  // A Bible chapter's translation, picked from here as from Settings > Reading (mw17 A02.1).
  const canPickTranslation = !!ctx.translationHere && typeof ctx.onTranslation === 'function'
    && typeof TRANSLATION_OPTIONS !== 'undefined' && Array.isArray(TRANSLATION_OPTIONS) && TRANSLATION_OPTIONS.length > 1;

  return (
    <>
      <button
        ref={btnRef}
        type="button"
        className={'nav-more-btn' + (open ? ' open' : '')}
        onClick={() => setOpen((v) => !v)}
        title="More"
        aria-label="More"
        aria-haspopup="menu"
        aria-expanded={open}
      >
        <IconFrame solid>
          <circle cx="5" cy="12" r="1.7" /><circle cx="12" cy="12" r="1.7" /><circle cx="19" cy="12" r="1.7" />
        </IconFrame>
      </button>
      {place ? ReactDOM.createPortal(
        <>
        {/* r-menu (the UI pass, mock v2 readers): one sheet (under its button in a window with room, near.js) of worded rows in three groups: the page's own
            things (Find, Copy website link, Auto-scroll, Full screen), the look (Text size, Theme), and the doors out
            (History, Reading plans, Settings). Still a role=menu: arrows, Home/End and Tab work as before. */}
        <div className="rd-menu-scrim" aria-hidden="true" />
        <div
          className="more-menu rd-menu-sheet"
          style={place}
          role="menu"
          aria-label="More"
          ref={menuRef}
          onKeyDown={onKeyDown}
        >
          <SheetGrab onClose={() => close(true)} />
          {/* The first-run tip, as a row (W2d r-letter: it no longer floats over the text). */}
          <AnnotationHintItem onDone={() => close(true)} />
          <div className="rd-menu-group" role="group" aria-label="This page">
            {pageItems ? pageItems.map((it) => (
              <MenuRow key={it.key} className={' more-menu-page-item' + (it.danger ? ' danger' : '')} icon={it.icon === 'find' ? 'search' : it.icon}
                label={it.label} sub={it.sub} dialog={it.dialog} onClick={go(it.onSelect)} />
            )) : null}
            {page && page.source && canShareText() ? (
              <MenuRow icon="share" label="Share" sub={page.source.title} onClick={sharePage} />
            ) : null}
            {page && page.link ? (
              <MenuRow icon="copy" label="Copy website link" sub={beforeDot(siteName(page.link))} onClick={copyPageLink} />
            ) : appLink ? (
              <MenuRow icon="copy" label="Copy link" sub={page.source.title || page.reference} onClick={copyPageLink} />
            ) : null}
            {canAutoScroll && typeof ctx.onAutoScroll === 'function' ? (
              <MenuRow icon="scroll" label="Auto-scroll" sub={ctx.autoScroll ? 'On' : 'Off'} onClick={() => { close(true); ctx.onAutoScroll(!ctx.autoScroll); }} />
            ) : null}
            {canFullScreen() ? (
              <MenuRow icon="full" label="Full screen" onClick={() => { close(true); document.dispatchEvent(new CustomEvent('vot:fullscreen-toggle')); }} />
            ) : null}
          </div>
          {/* The look and the doors out: the same block the gear's Quick settings sheet draws (QuickSettings.jsx, GEAR1). */}
          {/* PO2 item 26 (main 3526b4a9a): choosing Light or Dark closes the menu, focus back on ⋯. */}
          <QuickSettingsRows ctx={ctx} go={go} onThemePicked={() => close(true)} lookLead={canPickTranslation ? (
            <MenuRow icon="book" label="Bible translation" sub={<TranslationShown code={ctx.translation} />} dialog onClick={go(() => setPickOpen(true))} />
          ) : null} />
        </div>
        {/* The text size's announcement: a role=menu may own only its items, so the live region sits beside the menu,
            visually hidden (axe aria-required-children); the readout in the block is what the eye sees. */}
        <QuickSettingsLive fontScale={ctx.fontScale} />
        </>,
        document.body,
      ) : null}
      {canPickTranslation ? (
        <TranslationSheet open={pickOpen} onClose={closePick} portal value={ctx.translation || 'nkjv'} onChange={/** @type {(v: string) => void} */ (ctx.onTranslation)} />
      ) : null}
      {fallback ? (
        <CopyFallbackSheet
          text={fallback}
          verb="copy"
          what="link"
          onClose={() => setFallback(null)}
          onCopied={() => { setFallback(null); toast('Link copied'); }}
        />
      ) : null}
    </>
  );
}
