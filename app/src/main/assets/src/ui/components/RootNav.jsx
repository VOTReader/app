/* The bar of the three tab roots: the name, Search, Tabs (drawn by ScreenLayout) and the gear (GearMenu.jsx). No Back,
   as a root is the top, and no ⋯. The gear has a class of its own: .settings-gear-btn can be switched off, and here it
   is the only way to
   Settings.
   <ScreenLayout root navChildren={rootNavStart({ title, onSearch })} navEnd={<RootGear onSettings={...} />}> */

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
 * The name, then Search (hidden by body.no-search). `mark` draws the app's mark for the name (Home): a button that
 * copies the app's link; the name is still read aloud.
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

/**
 * Opens the quick settings, whose last row is Settings.
 * @param {{ onSettings: () => void }} props
 */
export function RootGear({ onSettings }) {
  return <GearMenuBtn className="root-gear-btn" onSettings={onSettings} />;
}

/* Every other screen's bar: Back, the title, at most two actions, Tabs, and a ⋯ only where the screen has a menu of its
   own.
   <ScreenLayout utility={{ title: 'Notes', onBack: goBack,
   actions: [<BarAction icon="search" label="Search" onClick={...} />],
   menu: <BarMenu label="Notes options" onClick={openSheet} /> }}>
   More than two: the rest is dropped, loudly in development. */
export const UTILITY_MAX_ACTIONS = 2;

/**
 * A name wider than the room between the buttons takes two smaller lines, inside the bar's own height; one too long for
 * those, two that are smaller still.
 * @param {{ current: HTMLElement | null }} ref @param {string} name @returns {string} its classes
 */
function useLongName(ref, name) {
  const [found, setFound] = React.useState({ name, step: 0 });
  const step = found.name === name ? found.step : 0;
  React.useLayoutEffect(() => {
    const el = ref.current;
    const look = () => {
      if (!el || step > 1) return;
      const cut = getComputedStyle(el).whiteSpace === 'nowrap' ? el.scrollWidth > el.clientWidth + 1 : el.scrollHeight > el.clientHeight + 3;
      if (cut) setFound({ name, step: step + 1 });
    };
    look();
    const ro = el && typeof ResizeObserver === 'function' ? new ResizeObserver(look) : null;
    if (ro) ro.observe(/** @type {HTMLElement} */ (el));
    return () => { if (ro) ro.disconnect(); };
  }, [ref, name, step]);
  return ['', ' is-long', ' is-long is-longer'][step];
}

/** The name in a bar. @param {{ name: string, as?: 'h1' | 'span', className?: string, id?: string }} props */
export function BarTitle({ name, as: Tag = 'h1', className = '', id = undefined }) {
  const ref = React.useRef(/** @type {any} */ (null));
  const long = useLongName(ref, name);
  return <Tag ref={ref} id={id} className={'bar-title' + (className && ' ' + className) + long}>{name}</Tag>;
}

/**
 * The name of a contents page or a plan, once the one at its top (.sty-hero h1, .pl-name) has scrolled away. Only
 * drawn: the h1 is the heading.
 * @param {{ title: string }} props
 */
function HeroBarTitle({ title }) {
  const ref = React.useRef(/** @type {HTMLSpanElement | null} */ (null));
  const [on, setOn] = React.useState(false);
  const long = useLongName(ref, title);
  const watch = React.useRef(/** @type {{ name: any, io: any }} */ ({ name: null, io: null }));
  // After every render: on a page whose letters are still loading the hero comes after the bar.
  // eslint-disable-next-line react-hooks/exhaustive-deps -- it ends at once unless the heading is another one than before
  React.useEffect(() => {
    const bar = ref.current && ref.current.closest('.top-nav');
    const page = bar && bar.parentElement;
    const name = page && page.querySelector('.sty-hero h1, .pl-name');
    if (!bar || name === watch.current.name || typeof IntersectionObserver !== 'function') return;
    if (watch.current.io) watch.current.io.disconnect();
    watch.current = { name, io: null };
    if (!name) { setOn(false); return; }
    const io = watch.current.io = new IntersectionObserver((seen) => {
      const e = seen[seen.length - 1];
      setOn(!e.isIntersecting && e.boundingClientRect.top < bar.getBoundingClientRect().bottom);
    },
      { rootMargin: -Math.round(bar.getBoundingClientRect().height) + 'px 0px 0px 0px' });
    io.observe(name);
  });
  React.useEffect(() => () => { if (watch.current.io) watch.current.io.disconnect(); }, []);
  return <span ref={ref} className={'bar-title is-hero' + long + (on ? ' is-on' : '')} aria-hidden="true">{title}</span>;
}

/**
 * `lead` (the journal editor's Done) takes Back's place; `heroTitle`: the name of a page whose heading is its hero
 * (HeroBarTitle); `field`
 * (a search being typed) takes the title's.
 * @param {{ title: string, heroTitle?: string, onBack?: () => void, backLabel?: string, actions?: any[], lead?: any, field?: any, titleId?: string }} props
 */
export function utilityNav({ title, heroTitle = '', onBack, backLabel = 'Back', actions = [], lead = null, field = null, titleId = undefined }) {
  const list = (Array.isArray(actions) ? actions : [actions]).filter(Boolean);
  // A place's name alone ("Genesis 1") is read as "Back to" it.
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
      {field ? field : title ? <BarTitle name={title} id={titleId} /> : heroTitle ? <HeroBarTitle title={heroTitle} /> : <span className="bar-title" aria-hidden="true" />}
      {list.slice(0, UTILITY_MAX_ACTIONS).map((a, i) => <React.Fragment key={i}>{a}</React.Fragment>)}
    </>
  );
}

/** @param {{ icon: string, label: string, onClick: () => void }} props */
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

/** @param {{ label: string, onClick: () => void, expanded?: boolean }} props */
export function BarMenu({ label, onClick, expanded }) {
  return (
    <button type="button" className="bar-action bar-menu" onClick={onClick} title={label} aria-label={label}
      aria-haspopup="dialog" aria-expanded={expanded === undefined ? undefined : !!expanded}>
      <UiIcon name="more" />
    </button>
  );
}
