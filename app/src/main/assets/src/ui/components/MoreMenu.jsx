/* The bar's "⋯" menu: what is not in the bar itself, by name. ScreenLayout puts the button at the end of every bar; its
   actions come from NavMenuContext (ReadingChromeProvider). How it opens and closes and takes the keyboard:
   bar-menu.js. Theme and text size keep it open.
   COPY WEBSITE LINK on a page the site has, for sending the letter and not a quote; a Bible chapter has none, so its
   own link stands here where nothing can be shared. Which page: pageOnScreen (utils/passage-copy.js), read as the menu
   opens. A refused clipboard keeps the link on the screen (CopyFallbackSheet).
   SHARE sends the whole page (utils/share-ending.js sharedPage). */

import { pageOnScreen } from '../../utils/passage-copy.js';
import { sharedPage, sourceLink } from '../../utils/share-ending.js';
import { readableHost } from '../../utils/site-link.js';
import { copyText, shareText, canShareText, printItem } from '../../utils/copy-share.js';
import { editionShownLabel, useOfflineEditions } from '../../utils/offline-editions.js';
import { CopyFallbackSheet } from '../sheets/CopyFallbackSheet.jsx';
import { TranslationSheet } from './TranslationSheet.jsx';
import { translationName } from '../../data/translations.js';
import { roomForTwo } from '../../utils/two-bibles.js';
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
 * @property {boolean} [twoBibles]      settings.twoBibles: a second Bible beside it, where the page is wide enough
 * @property {(on: boolean) => void} [onTwoBibles]
 * @property {(v: string) => void} [onSecondBible]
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

/**
 * The translation picked, and that the words are the NKJV's while its own aren't on this phone. @param {{ code?: string
 * }} props
 */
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
  // Read as the menu opens: elsewhere the row would turn the setting on and do nothing.
  const [canAutoScroll, setCanAutoScroll] = React.useState(false);
  const [room, setRoom] = React.useState(false);   // for two Bibles side by side
  const closePick = React.useCallback(() => setPickOpen(false), []);

  React.useLayoutEffect(() => {
    if (!open || !btnRef.current) return;
    let here = null;
    try { here = pageOnScreen(); } catch (_e) { here = null; }   // a menu never breaks on a page it cannot name
    setPage(here);
    setPageItems(pageMenu());
    const layout = btnRef.current.closest('.screen-layout');
    setCanAutoScroll(!!(layout && layout.classList.contains('reader')));
    setRoom(roomForTwo());
  }, [open, btnRef]);

  React.useEffect(() => {
    if (!open) return undefined;
    // The READER's scroll closes it (a wheel, a drag), not a 'scroll' event: the app scrolls by itself too (read-along,
    // auto-scroll, a new text size). Ctrl+wheel zooms; useUnderButton moves the menu along.
    const onUserScroll = (/** @type {Event} */ e) => {
      if (menuRef.current && e.target instanceof Node && menuRef.current.contains(e.target)) return;
      if (e.type === 'wheel' && /** @type {WheelEvent} */ (e).ctrlKey) return;
      close(false);
    };
    return hearAll(document, PAGE_MOVED, onUserScroll);
  }, [open, close, menuRef]);

  if (!ctx || !ctx.enabled) return null;

  // He stays on the page, so the focus goes back to ⋯.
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
  // The screen's own rows; what deletes stands last.
  const rowsOf = (/** @type {boolean} */ danger) => (pageItems || []).filter((it) => !!it.danger === danger).map((it) => (
    <MenuRow key={it.key} className={' more-menu-page-item' + (danger ? ' danger' : '')} icon={it.icon === 'find' ? 'search' : it.icon}
      label={it.label} sub={it.sub} dialog={it.dialog} onClick={go(it.onSelect)} />
  ));
  const print = page ? printItem((page.source && page.source.title) || page.reference) : null;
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
        {/* Three groups: the page's own things, the look, and the doors out. A role=menu: arrows, Home and End work. */}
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
            {rowsOf(false)}
            {page && page.source && canShareText() ? (
              <MenuRow icon="share" label="Share" sub={page.source.title} onClick={sharePage} />
            ) : null}
            {page && page.link ? (
              <MenuRow icon="copy" label="Copy website link" sub={beforeDot(siteName(page.link))} onClick={copyPageLink} />
            ) : appLink ? (
              <MenuRow icon="copy" label="Copy link" sub={page.source.title || page.reference} onClick={copyPageLink} />
            ) : null}
            {print ? <MenuRow icon={print.icon} label={print.label} onClick={go(print.onSelect)} /> : null}
            {canAutoScroll && typeof ctx.onAutoScroll === 'function' ? (
              <MenuRow icon="scroll" label="Auto-scroll" sub={ctx.autoScroll ? 'On' : 'Off'} onClick={() => { close(true); ctx.onAutoScroll(!ctx.autoScroll); }} />
            ) : null}
            {canFullScreen() ? (
              <MenuRow icon="full" label="Full screen" sub={PlatformBridge.isImmersive() ? 'On' : 'Off'} onClick={() => { close(true); document.dispatchEvent(new CustomEvent('vot:fullscreen-toggle')); }} />
            ) : null}
            {rowsOf(true)}
          </div>
          {/* The look and the doors out: the same block the gear's Quick settings sheet draws (QuickSettings.jsx, GEAR1). */}
          {/* PO2 item 26 (main 3526b4a9a): choosing Light or Dark closes the menu, focus back on ⋯. */}
          <QuickSettingsRows ctx={ctx} go={go} onThemePicked={() => close(true)} lookLead={canPickTranslation ? (
            <>
              <MenuRow icon="book" label="Bible translation" sub={<TranslationShown code={ctx.translation} />} dialog onClick={go(() => setPickOpen(true))} />
              {room ? <MenuRow icon="two" label="Two Bibles side by side" sub={ctx.twoBibles ? 'On' : 'Off'} onClick={() => { close(true); ctx.onTwoBibles(!ctx.twoBibles); }} /> : null}
            </>
          ) : null} />
        </div>
        {/* Beside the menu, as a role=menu may hold only its items. */}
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
