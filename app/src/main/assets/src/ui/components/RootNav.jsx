/* ═══════════════════════════════════════════════════════════════════════
   RootNav — the top bar of the three tab roots (the layout pass, 2026-11-10)
   ═══════════════════════════════════════════════════════════════════════
   Read, Listen and Library share one bar (mocks read.png, listen.png,
   library.png): the place's name, Search, the Tabs button (ScreenLayout
   draws it) and the gear (Quick settings: text size, theme, History, plans,
   Settings; GearMenu.jsx). No Back (a root is the top), no About
   (it lives in Settings > Help) and no ⋯ menu (its items have homes: plans
   and history in the Library, theme and text size in Settings).

   The gear is its own class, not .settings-gear-btn: the compact bar and
   the "Settings Gear" switch hide that one everywhere, and on a root the
   gear is the only way to Settings.

     <ScreenLayout root navChildren={rootNavStart({ title, onSearch })} navEnd={<RootGear onSettings={...} />}>
   ═══════════════════════════════════════════════════════════════════════ */

import { IconFrame, UiIcon } from './UiIcon.jsx';
import { GearMenuBtn } from './GearMenu.jsx';
import { searchTitle } from './NavButtons.jsx';
import { copyText } from '../../utils/copy-share.js';
import { PUBLIC_APP_URL } from '../../utils/passage-link.js';
import { CopyFallbackSheet } from '../sheets/CopyFallbackSheet.jsx';

/** The app's mark in Home's bar: a tap copies the app's link (Corbin 2026-12-29); a refused clipboard shows it. */
function AppMark() {
  const [fallback, setFallback] = React.useState(false);
  const said = () => { if (typeof showToast === 'function') showToast({ id: 'vot-toast-copy', className: 'vot-toast', text: 'VOTReader link copied' }); };
  const copy = () => { copyText(PUBLIC_APP_URL).then((outcome) => { if (outcome === 'copied') said(); else setFallback(true); }); };
  return (
    <>
      <button type="button" className="app-mark-btn" onClick={copy} title="Copy VOTReader link" aria-label="Copy VOTReader link">
        <span className="app-mark" aria-hidden="true" />
      </button>
      {fallback ? (
        <CopyFallbackSheet text={PUBLIC_APP_URL} verb="copy" what="link" onClose={() => setFallback(false)} onCopied={() => { setFallback(false); said(); }} />
      ) : null}
    </>
  );
}

/**
 * The bar's start: the name, then Search (hidden with Search switched off, as everywhere: body.no-search).
 * `mark` draws the app's mark in the name's place (Home, whose own titles stand under the bar), a button that copies the app's link; the name is still read.
 * @param {{ title: string, onSearch?: () => void, mark?: boolean }} props
 */
export function rootNavStart({ title, onSearch, mark = false }) {
  return (
    <>
      {mark ? <><h1 className="sr-only">{title}</h1><AppMark /></> : <h1 className="root-title">{title}</h1>}
      {onSearch ? (
        <button type="button" className="nav-search-btn" onClick={onSearch} title={searchTitle()} aria-label="Search">
          <IconFrame w="1.6">
            <circle cx="11" cy="11" r="8" />
            <line x1="21" y1="21" x2="16.65" y2="16.65" />
          </IconFrame>
        </button>
      ) : null}
    </>
  );
}

/** The gear after Tabs: it opens Quick settings, whose last row is Settings (GearMenu.jsx, GEAR1).
 * @param {{ onSettings: () => void }} props */
export function RootGear({ onSettings }) {
  return <GearMenuBtn className="root-gear-btn" onSettings={onSettings} />;
}

/* ── The utility bar (U rule 11; W1, the UI pass 2026-11-11) ──────────────
   A utility screen's bar is: Back, the title, at most two actions, then the
   Tabs counter, and a ⋯ menu only where the screen has a menu of its own.
   A screen with its own search field passes no Search action.

     <ScreenLayout utility={{ title: 'Notes', onBack: goBack,
       actions: [<BarAction icon="search" label="Search" onClick={...} />],
       menu: <BarMenu label="Notes options" onClick={openSheet} /> }}>

   ScreenLayout draws it (it drops the resume dot and the app-wide ⋯ menu in
   this mode); this function is its start. More than two actions: the first
   two are drawn and the rest dropped, loudly in development. */
export const UTILITY_MAX_ACTIONS = 2;

/**
 * A contents page's name in the bar, or a reading plan's, once the one at its top (.sty-hero h1, .pl-name) has scrolled up
 * behind the bar: the reader always sees where he is, and never the same name twice. Drawn only (the h1 is the heading a
 * screen reader has).
 * @param {{ title: string }} props
 */
function HeroBarTitle({ title }) {
  const ref = React.useRef(/** @type {HTMLSpanElement | null} */ (null));
  const [on, setOn] = React.useState(false);
  const [long, setLong] = React.useState(false);
  const watch = React.useRef(/** @type {{ name: any, io: any }} */ ({ name: null, io: null }));
  // After every render, not once: the hero arrives after the bar on a page whose letters are still loading.
  // eslint-disable-next-line react-hooks/exhaustive-deps -- it ends at once unless the heading is another one than before
  React.useEffect(() => {
    const bar = ref.current && ref.current.closest('.top-nav');
    const page = bar && bar.parentElement;
    const name = page && page.querySelector('.sty-hero h1, .pl-name');
    if (!bar || name === watch.current.name || typeof IntersectionObserver !== 'function') return;
    if (watch.current.io) watch.current.io.disconnect();
    watch.current = { name, io: null };
    setLong(false);
    if (!name) { setOn(false); return; }
    const io = watch.current.io = new IntersectionObserver((seen) => {
      const e = seen[seen.length - 1];
      // A name wider than the room between the buttons takes two smaller lines, inside the bar's own height.
      if (ref.current && ref.current.scrollWidth > ref.current.clientWidth + 1) setLong(true);
      setOn(!e.isIntersecting && e.boundingClientRect.top < bar.getBoundingClientRect().bottom);
    },
      { rootMargin: -Math.round(bar.getBoundingClientRect().height) + 'px 0px 0px 0px' });
    io.observe(name);
  });
  React.useEffect(() => () => { if (watch.current.io) watch.current.io.disconnect(); }, []);
  return <span ref={ref} className={'bar-title is-hero' + (long ? ' is-long' : '') + (on ? ' is-on' : '')} aria-hidden="true">{title}</span>;
}

/** `lead` (a worded action such as the journal editor's Done) takes Back's place; `heroTitle` is the name of a page whose
 * own heading is its hero (HeroBarTitle); `field` (a search field being typed in) takes the title's.
 * @param {{ title: string, heroTitle?: string, onBack?: () => void, backLabel?: string, actions?: any[], lead?: any, field?: any, titleId?: string }} props */
export function utilityNav({ title, heroTitle = '', onBack, backLabel = 'Back', actions = [], lead = null, field = null, titleId = undefined }) {
  const list = (Array.isArray(actions) ? actions : [actions]).filter(Boolean);
  // lw-check-6: a place's name ("Genesis 1", what Settings and History are handed) is read as "Back to" it;
  // TalkBack said only "Genesis 1, Button".
  const backName = /^back\b/i.test(backLabel) ? backLabel : 'Back to ' + backLabel;
  if (list.length > UTILITY_MAX_ACTIONS && typeof console !== 'undefined') {
    console.warn('[utility bar] ' + title + ': ' + list.length + ' actions, the bar holds ' + UTILITY_MAX_ACTIONS);
  }
  return (
    <>
      {lead ? lead : onBack ? (
        <button type="button" className="nav-home nav-back-icon bar-back" onClick={onBack} title={backName} aria-label={backName}>
          <UiIcon name="back" />
        </button>
      ) : null}
      {field ? field : title ? <h1 className="bar-title" id={titleId}>{title}</h1> : heroTitle ? <HeroBarTitle title={heroTitle} /> : <span className="bar-title" aria-hidden="true" />}
      {list.slice(0, UTILITY_MAX_ACTIONS).map((a, i) => <React.Fragment key={i}>{a}</React.Fragment>)}
    </>
  );
}

/** An icon action in a bar: 44 px, the primary text colour, named by `label`.
 * @param {{ icon: string, label: string, onClick: () => void }} props */
export function BarAction({ icon, label, onClick }) {
  return (
    <button type="button" className="bar-action" onClick={onClick} title={label} aria-label={label}>
      <UiIcon name={icon} />
    </button>
  );
}

/** A worded bar action ("Done", "Save"): gold text, no box. @param {{ label: string, onClick: () => void }} props */
export function BarTextAction({ label, onClick }) {
  return <button type="button" className="bar-text-action" onClick={onClick}>{label}</button>;
}

/** The screen's own ⋯ menu, last in the bar. Only where it holds something (rule 11).
 * @param {{ label: string, onClick: () => void, expanded?: boolean }} props */
export function BarMenu({ label, onClick, expanded }) {
  return (
    <button type="button" className="bar-action bar-menu" onClick={onClick} title={label} aria-label={label}
      aria-haspopup="dialog" aria-expanded={expanded === undefined ? undefined : !!expanded}>
      <UiIcon name="more" />
    </button>
  );
}
