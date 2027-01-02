// @ts-nocheck
/* Keys, focus and hands: the keyboard reaches everything and nothing behind a sheet, a screen reader stands on the page's title, the phone's keyboard covers nothing, a slider and two taps do what was meant. */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { renderHook, render, cleanup, act, fireEvent } from '@testing-library/react';
import { useDesktopKeyboard, moveInRadios } from './use-desktop-keyboard.js';
import { PlatformBridge } from '../utils/platform-bridge.js';
import { modalRegistry } from './use-modal-registry.js';
import { useFocusTrap } from './use-focus-trap.js';
import { offerFocusReturn, focusHeading, pageHeading } from '../utils/focus-return.js';
import { useRouteFocus, useRouteSubpage, useRouteReturn, RouteFocusContext, openRouteFresh } from './use-route-focus.js';
import { RouteSlot } from '../components/RouteSlot.jsx';
import { ErrorBoundary } from '../components/ErrorBoundary.jsx';
import { utilityNav, rootNavStart } from '../ui/components/RootNav.jsx';
import { useKeyboardInset } from './use-keyboard-inset.js';
import { useSlider } from './use-slider.js';
import { usePressOutside } from './use-press-outside.js';
import { showToast } from '../utils/toast.js';
import { FULLSCREEN_GESTURE_EVENT } from '../utils/fullscreen-gesture-event.js';
import { isFullscreenGestureTarget, useFullscreenGesture } from './use-fullscreen-gesture.js';

vi.mock('../utils/platform-bridge.js', () => ({
  PlatformBridge: { isAndroid: false, setImmersiveMode: vi.fn() },
}));
vi.mock('../utils/toast.js', () => ({ showToast: vi.fn() }));

describe('the keyboard', () => {
  /** @param {string} key @param {any} [opts] */
  function press(key, opts = {}) {
    const target = opts.target || document;
    const init = { key, bubbles: true, cancelable: true, ...opts };
    delete init.target;
    target.dispatchEvent(new KeyboardEvent('keydown', init));
  }

  let _hook, _origGoSearch, _origIsAndroid;

  // Explicitly unmount after each test — the hook attaches a document-level
  // keydown listener, and auto-cleanup isn't unmounting it here, so without
  // this the listeners accumulate across tests.
  function mount() { _hook = renderHook(() => useDesktopKeyboard()); }

  beforeEach(() => {
    _origGoSearch = window.__goSearch;
    _origIsAndroid = PlatformBridge.isAndroid;
    PlatformBridge.isAndroid = false;
    window.__goSearch = vi.fn();
    document.body.innerHTML = '';
  });

  afterEach(() => {
    if (_hook) { _hook.unmount(); _hook = null; }
    window.__goSearch = _origGoSearch;
    PlatformBridge.isAndroid = _origIsAndroid;
    document.body.innerHTML = '';
  });

  /* 2026-12-22: a reading plan's choices, a theme, a notebook's color: each choice was a Tab stop and the arrows did nothing. */
  describe('the arrows inside a group of radio buttons', () => {
    const group = () => {
      document.body.innerHTML = '<div role="radiogroup"><button role="radio" id="a">A</button><button role="radio" id="b" disabled>B</button><button role="radio" id="c"><span id="in">C</span></button></div>';
      document.getElementById('a').focus();
    };
    const go = (key, opts) => { press(key, { target: document.activeElement, ...opts }); return document.activeElement.id; };

    it('move among the choices and round, Home and End to the ends; on a phone too', () => {
      PlatformBridge.isAndroid = true;
      mount(); group();
      expect(go('ArrowDown')).toBe('c');
      expect(go('ArrowRight')).toBe('a');
      expect(go('ArrowUp')).toBe('c');
      expect(go('Home')).toBe('a');
      expect(go('End')).toBe('c');
      expect(go('ArrowDown', { altKey: true })).toBe('c');
    });
  });

  /* Patch, 2026-12-29: Search's All, Bible and Volumes, Downloads' two sides and the link sheet's answered no arrow. */
  describe('the arrows along a row of tabs', () => {
    it('Left, Right, Home and End go to a tab and open it; Up and Down stay the page\'s', () => {
      document.body.innerHTML = '<div role="tablist"><button role="tab" id="all">All</button><button role="tab" id="bible">Bible</button><button role="tab" id="volumes">Volumes</button></div>';
      const opened = [];
      for (const b of document.querySelectorAll('button')) b.onclick = () => opened.push(b.id);
      document.getElementById('all').focus();
      mount();
      for (const [key, at] of [['ArrowRight', 'bible'], ['End', 'volumes'], ['ArrowRight', 'all'], ['ArrowLeft', 'volumes'], ['Home', 'all'], ['ArrowDown', 'all'], ['ArrowUp', 'all']]) {
        press(key, { target: document.activeElement });
        expect([key, document.activeElement.id]).toEqual([key, at]);
      }
      expect(opened).toEqual(['bible', 'volumes', 'all', 'volumes', 'all']);
    });
  });

  describe('useDesktopKeyboard — search', () => {
    it('opens search on "/"', () => {
      mount();
      press('/');
      expect(window.__goSearch).toHaveBeenCalledTimes(1);
    });

    it('does not hijack "/" while typing in an input', () => {
      const input = document.createElement('input');
      document.body.appendChild(input);
      mount();
      press('/', { target: input });
      expect(window.__goSearch).not.toHaveBeenCalled();
    });
  });

  /* 2026-12-23: Ctrl+F in a letter opened the search of everything. */
  describe('useDesktopKeyboard — Ctrl+F finds on this page', () => {
    const page = (html) => { document.body.innerHTML = '<main class="screen-scroll">' + html + '</main>'; document.querySelector('main').getClientRects = () => /** @type {any} */ ([{}]); };
    afterEach(() => { delete /** @type {any} */ (globalThis).__votPageMenu; });

    it('in a letter it is Find in this letter; "/" is still the search of everything', () => {
      const open = vi.fn();
      /** @type {any} */ (globalThis).__votPageMenu = [[{ key: 'find-in-unit', label: 'Find in this letter', onSelect: open }]];
      page('');
      mount();
      press('f', { ctrlKey: true });
      expect(open).toHaveBeenCalledTimes(1);
      expect(window.__goSearch).not.toHaveBeenCalled();
      press('/');
      expect(window.__goSearch).toHaveBeenCalledTimes(1);
    });

    it('on a list it is the list\'s own field', () => {
      page('<input type="search" id="own">');
      mount();
      press('f', { metaKey: true });
      expect(document.activeElement.id).toBe('own');
      expect(window.__goSearch).not.toHaveBeenCalled();
    });

    it('pressed again in the open field, it picks the words there', () => {
      page('');
      const field = document.body.appendChild(document.createElement('input'));
      field.className = 'find-pill-input'; field.value = 'faith'; field.focus();
      mount();
      press('f', { ctrlKey: true, target: field });
      expect([field.selectionStart, field.selectionEnd]).toEqual([0, 5]);
    });
  });

  /* 2026-12-23: with the focus on a title or a button in the bar, the keys that scroll did nothing. */
  describe('useDesktopKeyboard — the keys that scroll', () => {
    const draw = () => {
      document.body.innerHTML = '<header><h1 tabindex="-1" id="t">Notes</h1><button id="b">Bookmark</button></header><div inert><main class="screen-scroll" id="old"></main></div><main class="screen-scroll" id="page"><button id="row">A note</button></main>';
      for (const m of document.querySelectorAll('main')) m.getClientRects = () => /** @type {any} */ ([{}]);
    };
    const from = (id, key, opts) => { const el = id ? document.getElementById(id) : document.body; if (id) el.focus(); else /** @type {any} */ (document.activeElement).blur(); press(key, { target: el, ...opts }); return document.activeElement.id; };

    it('go to the page on screen from the bar and from nowhere', () => {
      mount(); draw();
      for (const key of ['ArrowDown', 'PageDown', ' ', 'End']) expect(from('t', key)).toBe('page');
      expect(from('b', 'PageDown')).toBe('page');
      expect(from('', 'ArrowDown')).toBe('page');
    });

    it('leave a control in the page, a button\'s Space and a held Ctrl as they are', () => {
      mount(); draw();
      expect(from('row', 'ArrowDown')).toBe('row');
      expect(from('b', ' ')).toBe('b');
      expect(from('b', 'ArrowDown', { ctrlKey: true })).toBe('b');
    });

    it('and stay with an open sheet', () => {
      mount(); draw();
      modalRegistry.register({ id: 'more-menu', dismiss: vi.fn() });
      expect(from('b', 'ArrowDown')).toBe('b');
      modalRegistry._reset();
    });
  });

  describe('useDesktopKeyboard — chapter arrows', () => {
    /** A reading page on screen, and the page-turn engine's one call. */
    function mountReader(turns = true) {
      const reader = document.createElement('div');
      reader.className = 'screen-layout reader';
      document.body.appendChild(reader);
      const turn = vi.fn(() => turns);
      /** @type {any} */ (window).__turnPage = turn;
      return turn;
    }
    afterEach(() => { delete /** @type {any} */ (window).__turnPage; });

    it('the arrows turn the page, right to the next and left to the one before', () => {
      const turn = mountReader();
      mount();
      press('ArrowRight');
      press('ArrowLeft');
      expect(turn.mock.calls).toEqual([['next'], ['prev']]);
    });

    // W42 (sweep 2026-10-13): the arrows turned the chapter behind an open sheet or
    // menu (a NoteSheet then auto-dismissed, its draft gone) and "/" opened Search
    // behind it; a key a control had already handled ran again here.
    describe('W42: keys meant for something else', () => {
      afterEach(() => { modalRegistry._reset(); });

      it('an open sheet or menu (modal registry) keeps the arrows and "/" from acting behind it', () => {
        const turn = mountReader();
        modalRegistry.register({ id: 'note-sheet', dismiss: vi.fn() });
        mount();
        press('ArrowRight');
        press('/');
        press('f', { ctrlKey: true });
        expect(turn).not.toHaveBeenCalled();
        expect(window.__goSearch).not.toHaveBeenCalled();
      });

      it('a footnote beside its line covers nothing: the arrows still turn the page, until a sheet opens over both', () => {
        const turn = mountReader();
        const card = document.body.appendChild(document.createElement('div'));
        modalRegistry.register({ id: 'letter-note', dismiss: vi.fn() });
        mount();
        card.className = 'note-card open';          // at the foot of the page: it is a sheet
        press('ArrowRight');
        expect(turn).not.toHaveBeenCalled();
        card.className = 'note-card open rail';
        press('ArrowRight');
        expect(turn.mock.calls).toEqual([['next']]);
        card.innerHTML = '<button class="note-card-back"></button>';   // a reference opened in it: an entry of its own
        modalRegistry.register({ id: 'note-card-inner', dismiss: vi.fn() });
        press('ArrowRight');
        expect(turn).toHaveBeenCalledTimes(2);
        modalRegistry.register({ id: 'more-menu', dismiss: vi.fn() });
        press('ArrowRight');
        expect(turn).toHaveBeenCalledTimes(2);
      });

      it('a key a control already handled (defaultPrevented) is left alone', () => {
        const turn = mountReader();
        const btn = document.createElement('button');
        document.body.appendChild(btn);
        btn.addEventListener('keydown', (e) => e.preventDefault());
        mount();
        press('ArrowRight', { target: btn });
        press('/', { target: btn });
        expect(turn).not.toHaveBeenCalled();
        expect(window.__goSearch).not.toHaveBeenCalled();
      });
    });
  });

  describe('useDesktopKeyboard — Android gate', () => {
    it('registers no shortcuts on Android, only the arrows inside radio buttons', () => {
      PlatformBridge.isAndroid = true;
      const addSpy = vi.spyOn(document, 'addEventListener');
      mount();
      expect(addSpy.mock.calls.filter((c) => c[0] === 'keydown').map((c) => c[1])).toEqual([moveInRadios]);
      addSpy.mockRestore();
    });
  });
});

describe('a dialog', () => {
  /** @type {HTMLElement[]} */
  let cleanupEls = [];
  afterEach(() => {
    cleanupEls.forEach((el) => el.remove());
    cleanupEls = [];
  });

  /** Build a dialog with three buttons; returns { root, buttons } */
  function buildDialog(idPrefix = 'd') {
    const root = document.createElement('div');
    const mk = (name) => {
      const b = document.createElement('button');
      b.id = idPrefix + '-' + name;
      b.textContent = name;
      root.appendChild(b);
      return b;
    };
    const buttons = [mk('one'), mk('two'), mk('three')];
    document.body.appendChild(root);
    cleanupEls.push(root);
    return { root, buttons };
  }

  const pressTab = (shiftKey = false) => {
    const e = new KeyboardEvent('keydown', { key: 'Tab', shiftKey, bubbles: true, cancelable: true });
    document.dispatchEvent(e);
    return e;
  };

  function mountTrap(root, active = true) {
    const hook = renderHook((p) => useFocusTrap(p.active), { initialProps: { active } });
    hook.result.current.current = root;
    hook.rerender({ active: false });
    hook.rerender({ active });
    return hook;
  }

  describe('useFocusTrap', () => {
    it('focuses the first focusable on open ([data-autofocus] wins when present)', () => {
      const { root, buttons } = buildDialog('a');
      const hook = mountTrap(root);
      expect(document.activeElement).toBe(buttons[0]);
      hook.unmount();

      const { root: r2, buttons: b2 } = buildDialog('b');
      b2[1].setAttribute('data-autofocus', '');
      const hook2 = mountTrap(r2);
      expect(document.activeElement).toBe(b2[1]);
      hook2.unmount();
    });

    it('Tab on the last focusable wraps to the first (and is preventDefaulted)', () => {
      const { root, buttons } = buildDialog('c');
      const hook = mountTrap(root);
      buttons[2].focus();
      const e = pressTab();
      expect(e.defaultPrevented).toBe(true);
      expect(document.activeElement).toBe(buttons[0]);
      hook.unmount();
    });

    it('a stacked trap wins; the lower trap resumes when it closes', () => {
      const { root: lower, buttons: lowBtns } = buildDialog('low');
      const { root: upper, buttons: upBtns } = buildDialog('up');
      const hookLow = mountTrap(lower);
      const hookUp = mountTrap(upper);
      upBtns[2].focus();
      pressTab();
      expect(document.activeElement).toBe(upBtns[0]);   // upper trap steered
      hookUp.unmount();
      lowBtns[2].focus();
      pressTab();
      expect(document.activeElement).toBe(lowBtns[0]);  // lower trap active again
      hookLow.unmount();
    });

    it('restores focus to the pre-open element on close', () => {
      const opener = document.createElement('button');
      document.body.appendChild(opener);
      cleanupEls.push(opener);
      opener.focus();
      const { root } = buildDialog('g');
      const hook = mountTrap(root);
      expect(document.activeElement).not.toBe(opener);
      hook.unmount();
      expect(document.activeElement).toBe(opener);
    });

    it('giving focus back on close never scrolls the page (an Answers Contents jump snapped back to the top)', () => {
      const opener = document.createElement('button');
      document.body.appendChild(opener);
      cleanupEls.push(opener);
      opener.focus();
      const { root } = buildDialog('h');
      const hook = mountTrap(root);
      const spy = vi.spyOn(opener, 'focus');
      hook.unmount();
      expect(spy).toHaveBeenCalledWith({ preventScroll: true });
      expect(document.activeElement).toBe(opener);
    });

    it('a menu that opens the next sheet leaves the caret in its field; closing that sheet gives focus back to the opener', () => {
      const opener = document.createElement('button');
      document.body.appendChild(opener);
      cleanupEls.push(opener);
      opener.focus();
      const Sheet = ({ open, field = false }) => {
        const ref = useFocusTrap(open);
        return open ? React.createElement('div', { ref, role: 'dialog', 'aria-modal': 'true' },
          field ? React.createElement(React.Fragment, null, React.createElement('button', null, 'Close'), React.createElement('input', { autoFocus: true, 'aria-label': 'Name' }))
            : React.createElement('button', null, 'Rename')) : null;
      };
      const Both = ({ at }) => React.createElement('div', null,
        React.createElement(Sheet, { open: at === 'menu' }), React.createElement(Sheet, { open: at === 'rename', field: true }));
      const view = render(React.createElement(Both, { at: 'menu' }));
      expect(document.activeElement.textContent).toBe('Rename');
      view.rerender(React.createElement(Both, { at: 'rename' }));
      expect(document.activeElement.getAttribute('aria-label')).toBe('Name');
      view.rerender(React.createElement(Both, { at: '' }));
      expect(document.activeElement).toBe(opener);
      view.unmount();
    });
  });

  /* lw-check-6 (TalkBack pass, 2026-12-03): the Note sheet opened from the selection toolbar closed onto <body>
     ("Webview" was all TalkBack said): the toolbar that held the Note button goes away with the selection, so the
     element focused at open was gone. An opener that is about to go names where focus returns instead (the verse). */
  describe('useFocusTrap — a gone opener hands focus to the place it named (lw-check-6)', () => {
    const verse = () => {
      const v = document.createElement('span');
      v.className = 'verse';
      v.textContent = '3 Then God said, Let there be light';
      document.body.appendChild(v);
      cleanupEls.push(v);
      return v;
    };

    it('opener gone: closing focuses the offered place, which takes focus without becoming a Tab stop', () => {
      const v = verse();
      const opener = document.createElement('button');
      document.body.appendChild(opener);
      opener.focus();
      offerFocusReturn(v);
      opener.remove();                       // the toolbar unmounts with the selection
      const { root } = buildDialog('fr1');
      const hook = mountTrap(root);
      hook.rerender({ active: false });
      expect(document.activeElement).toBe(v);
      expect(v.getAttribute('tabindex')).toBe('-1');
      v.blur();
      expect(v.hasAttribute('tabindex')).toBe(false);   // only for as long as it holds focus
      hook.unmount();
    });
  });

  /* lw-check-7 #1 (TalkBack): a dialog opened with focus nowhere (the first-run tour, opened by the app) closed
     onto <body>, and TalkBack said only "Webview". With no opener and no offer, focus goes to the page's heading. */
  describe('useFocusTrap — a dialog opened from nowhere closes onto the page heading (lw-check-7)', () => {
    it('no opener, no offer: the live screen\'s h1 takes focus (not a Tab stop); a drawn-off copy is passed over', () => {
      const page = document.createElement('div');
      page.innerHTML = '<div class="pager-peek" inert><div class="screen-layout"><h1>Old</h1></div></div>'
        + '<div class="screen-layout"><div class="top-nav"><h1>Genesis 1</h1></div></div>';
      document.body.appendChild(page);
      cleanupEls.push(page);
      /** @type {any} */ (document.activeElement)?.blur?.();
      const { root } = buildDialog('nw1');
      const hook = mountTrap(root);
      hook.rerender({ active: false });
      root.remove();
      hook.unmount();
      const h = page.querySelectorAll('h1')[1];
      expect(document.activeElement).toBe(h);
      expect(h.getAttribute('tabindex')).toBe('-1');
    });
  });
});

describe('from page to page', () => {
  const frames = (ms = 80) => act(() => vi.advanceTimersByTimeAsync(ms));
  /** A keyboard press on a control: the key, focus on it, its click (what Enter on a button does). */
  const press = (el) => { fireEvent.keyDown(el, { key: 'Enter' }); el.focus(); fireEvent.click(el); };
  const active = () => document.activeElement;
  const named = (re) => [...document.querySelectorAll('.screen-layout:not(.tab-bg-draw .screen-layout) button, .screen-layout:not(.tab-bg-draw .screen-layout) a')]
    .filter((b) => re.test((b.getAttribute('aria-label') || b.textContent || '').trim()));
  const desc = (el) => (el ? el.tagName + ':' + (el.getAttribute('aria-label') || el.textContent || '').trim() : String(el));

  let api;
  function Layout({ nav, children }) {
    return (
      <div className="screen-layout">
        <nav className="top-nav">{nav}</nav>
        <main className="screen-scroll">{children}</main>
      </div>
    );
  }
  function SettingsLike() {
    const [group, setGroup] = React.useState(null);
    useRouteSubpage(group);
    const nav = utilityNav({ title: group ? 'Your data' : 'Settings', onBack: () => (group ? setGroup(null) : api.go('home')) });
    return (
      <Layout nav={nav}>
        {group ? <button type="button">Back up now</button> : (
          <>
            <button type="button" onClick={() => setGroup('appearance')}>Appearance</button>
            <button type="button" onClick={() => setGroup('data')}>Your data</button>
          </>
        )}
      </Layout>
    );
  }
  /** A list that draws its layout anew after it opens (data arriving), as Volume One's index does. */
  function RedrawnList() {
    const [n, setN] = React.useState(0);
    React.useEffect(() => { const id = setTimeout(() => setN(1), 120); return () => clearTimeout(id); }, []);
    return (
      <Layout key={n} nav={utilityNav({ title: 'A volume', onBack: () => api.go('home') })}>
        <button type="button" onClick={() => api.go('letter')}>Row one</button>
        <button type="button" onClick={() => api.go('letter')}>Row two</button>
      </Layout>
    );
  }
  const ROUTES = {
    list: () => <RedrawnList />,
    home: () => (
      <Layout nav={rootNavStart({ title: 'Home' })}>
        <button type="button" onClick={() => api.go('volumes')}>Volumes</button>
        <button type="button" onClick={() => api.go('settings')}>Settings</button>
        <button type="button" onClick={() => api.go('volumes')}>Volumes</button>
        <button type="button" onClick={() => api.go('search')}>Search</button>
      </Layout>
    ),
    volumes: () => (
      <Layout nav={utilityNav({ title: 'Volumes', onBack: () => api.go('home') })}>
        {['Letter A', 'Letter B', 'Letter C'].map((t) => <button type="button" key={t} onClick={() => api.go('letter')}>{t}</button>)}
      </Layout>
    ),
    letter: () => (
      <Layout nav={utilityNav({ title: 'The Letter', onBack: () => api.go('volumes') })}>
        <p>Words of the letter.</p>
      </Layout>
    ),
    settings: () => <SettingsLike />,
    search: () => (
      <Layout nav={utilityNav({ title: 'Search', onBack: () => api.go('home') })}>
        <input aria-label="Search" autoFocus />
      </Layout>
    ),
    web: () => <div className="sw-root" role="application" aria-label="The Scripture Web" tabIndex={0}><button type="button" onClick={() => api.go('home')}>Back</button><h1>The Scripture Web</h1></div>,
    garden: () => <div className="garden-fullscreen"><button type="button" onClick={() => api.go('home')}>Back</button><h1>A Return to The Garden</h1></div>,
    results: () => <ResultsLike />,
    lists: () => <ListsLike />,
    /* An Answers entry opened at a section (WtlbEntryView's jumpToPara): the page focuses that heading itself. */
    anchored: () => <Anchored />,
    /* A reading screen: every chapter is the same screen id (bible-ch); the chapter is its unit. */
    chapter: () => (
      <Layout nav={<>{utilityNav({ title: 'Chapter ' + curUnit, onBack: () => api.go('results'), backLabel: 'Back to results' })}<button type="button" onClick={() => { openRouteFresh('results'); api.go('results'); }}>Search</button></>}>
        <p>The chapter&apos;s words</p>
        <button type="button" onClick={() => api.go('chapter', curUnit === 'gen:1' ? 'gen:2' : 'gen:1')}>Next chapter</button>
      </Layout>
    ),
    /* The reader's own way (ui/pager): the layout stays, the pages change inside it, and the ones beside are inert. */
    reader: () => <ReaderLike />,
    readerTwo: () => <ReaderLike />,
    hit: () => (
      <Layout nav={utilityNav({ title: 'A hit', onBack: () => api.go('results'), backLabel: 'Back to results' })}>
        <p>The letter the hit opened</p>
      </Layout>
    ),
  };

  /* Search's way (SearchScreen.jsx): the box takes focus as it mounts, so a key typed right after the tap that opened
     the screen is not lost; but not on a return to the results, where the row the reader opened takes it back. */
  function ResultsLike() {
    const returning = useRouteReturn('results');
    const box = React.useRef(null);
    React.useLayoutEffect(() => { if (!returning && box.current) box.current.focus(); }, [returning]);
    return (
      <Layout nav={utilityNav({ title: '', onBack: () => api.go('home') })}>
        <input aria-label="Search" ref={box} defaultValue="living water" />
        <button type="button" onClick={() => api.go('hit')}>Result one</button>
        <button type="button" onClick={() => api.go('hit')}>Result two</button>
        <button type="button" onClick={() => api.go('chapter', 'john:4')}>Result in John</button>
      </Layout>
    );
  }

  /* A verse's link opens its sheet, the sheet opens the place it leads to and closes in the same moment: the focus trap gives
     the focus back to the icon, which has gone with its page, so to the title that stands there now (focus-return.js). */
  function ReaderLike() {
    const [open, setOpen] = React.useState(null);
    const was = React.useRef(open);
    React.useLayoutEffect(() => { if (was.current && !open) focusHeading(pageHeading()); was.current = open; }, [open]);
    const page = (u, live) => (
      <div key={u} className={'pager-page' + (live ? ' is-active' : '')} ref={(el) => { if (el && !live) el.setAttribute('inert', ''); }}>
        {live ? <h1>{'Page ' + u}</h1> : null}
        <p>Words of {u} <span role="button" tabIndex={0} aria-label="Open link" data-of={u + ' 1'} onClick={() => setOpen('next')} /></p>
        <p>More of {u} <span role="button" tabIndex={0} aria-label="Open link" data-of={u + ' 2'} onClick={() => setOpen('next')} /></p>
        <a href="#x" onClick={(e) => { e.preventDefault(); api.go(curScreen, 'psalms:23'); }}>See the psalm</a>
      </div>
    );
    return (
      <div className="screen-layout reader">
        <nav className="top-nav"><button type="button" onClick={() => api.go(curScreen, 'john:15')}>Contents</button></nav>
        {drawnBefore ? page('genesis:1', false) : null}
        {page(curUnit.replace(/~\d$/, ''), true)}
        <button type="button" className="back-hint-pill" key={'pill ' + curUnit} onClick={() => api.go('reader', 'john:15')}>Back to John 15</button>
        {open ? <div role="dialog" aria-modal="true"><button type="button" onClick={() => { setOpen(null); api.go(...goesTo); }}>Open</button></div> : null}
      </div>
    );
  }
  let goesTo = ['reader', 'psalms:23']; let drawnBefore = false;

  /* A list that shows more, a row that goes, a question that closes with its own press. */
  function ListsLike() {
    const [all, setAll] = React.useState(false);
    const [rows, setRows] = React.useState(['Row 1', 'Row 2', 'Row 3']);
    const more = ['Row 4', 'Row 5'];
    return (
      <Layout nav={utilityNav({ title: 'A list', onBack: () => api.go('home') })}>
        <div className="ui-group">
          <ul>{[...rows, ...(all ? more : [])].map((r) => <li key={r}><button type="button" onClick={() => setTimeout(() => setRows((was) => was.filter((x) => x !== r)), 100)}>{r}</button></li>)}</ul>
          {all ? null : <button type="button" onClick={() => setAll(true)}>Show all</button>}
        </div>
      </Layout>
    );
  }

  function Anchored() {
    const h = React.useRef(null);
    React.useEffect(() => { h.current.focus({ preventScroll: true }); }, []);
    return (
      <Layout nav={utilityNav({ title: 'An entry', onBack: () => api.go('home') })}>
        <h2 tabIndex={-1} ref={h}>The section linked to</h2>
      </Layout>
    );
  }
  let curUnit = null; let curScreen = 'home';
  function Harness({ drawn = null }) {
    const [screen, setScreen] = React.useState('home');
    const [unit, setUnit] = React.useState(null);
    curUnit = unit; curScreen = screen;
    const [tab, setTab] = React.useState('0');
    const [overlay, setOverlay] = React.useState(false);
    const [sheet, setSheet] = React.useState(false);
    const [menu, setMenu] = React.useState(false);
    api = { go: (s, u) => { setScreen(s); if (u !== undefined) setUnit(u); }, tab: setTab, overlay: setOverlay, sheet: setSheet, menu: setMenu };
    const routeFocus = useRouteFocus({ screen, tab, overlayOpen: overlay, unit: screen === 'chapter' || /^reader/.test(screen) ? unit : null });
    return (
      <>
        {drawn ? <div className="tab-bg-draw" aria-hidden="true" inert=""><RouteSlot route={ROUTES[drawn]} /></div> : null}
        <RouteFocusContext.Provider value={routeFocus}><ErrorBoundary key={/^reader/.test(screen) ? 'reader' : screen}><RouteSlot route={ROUTES[screen] || ROUTES.home} /></ErrorBoundary></RouteFocusContext.Provider>
        <nav className="tab-bar"><button type="button" onClick={() => setScreen('home')}>Read</button></nav>
        {sheet ? <div role="dialog" aria-modal="true"><button type="button">Sheet button</button></div> : null}
        {menu ? <div role="menu" aria-label="Quick settings"><button type="button" role="menuitem">Settings row</button></div> : null}
      </>
    );
  }

  let focusSpy;
  beforeEach(() => { vi.useFakeTimers(); focusSpy = vi.spyOn(HTMLElement.prototype, 'focus'); });
  afterEach(() => { cleanup(); focusSpy.mockRestore(); vi.useRealTimers(); api = null; });

  async function boot(props) { const r = render(<Harness {...props} />); await frames(); return r; }

  describe('a screen opened by the keyboard gives focus to its heading', () => {
    it('Home > Settings: the Settings heading has focus, by script only (tabindex -1), with no scroll', async () => {
      await boot();
      press(named(/^Settings$/)[0]);
      focusSpy.mockClear(); // press() focused the row plainly, as a key would
      await frames();
      expect(desc(active())).toBe('H1:Settings');
      expect(active().getAttribute('tabindex')).toBe('-1');
      expect(focusSpy).toHaveBeenCalledTimes(1);
      for (const call of focusSpy.mock.calls) expect(call[0]).toEqual({ preventScroll: true });
    });

    it('a heading the page draws a moment later is waited for; the Back button is not taken in its place', async () => {
      const Late = () => {
        const [on, setOn] = React.useState(false);
        React.useEffect(() => { const id = setTimeout(() => setOn(true), 120); return () => clearTimeout(id); }, []);
        return <Layout nav={utilityNav({ title: '', onBack: () => api.go('home') })}>{on ? <h1>The Bible</h1> : null}</Layout>;
      };
      ROUTES.late = () => <Late />;
      await boot();
      press(named(/^Settings$/)[0]);
      await frames();
      act(() => api.go('late'));
      await frames(200);
      await frames(); // act() draws what the timer set once it ends
      expect(desc(active())).toBe('H1:The Bible');
      delete ROUTES.late;
    });
  });

  describe('Back gives focus to the control that opened the page, by any road', () => {
    it('Volumes > Letter B > the bar\'s Back: Letter B again; the phone\'s Back (a bare screen change) to Home: the second Volumes', async () => {
      await boot();
      press(named(/^Volumes$/)[1]);
      await frames();
      expect(desc(active())).toBe('H1:Volumes');
      press(named(/^Letter B$/)[0]);
      await frames();
      expect(desc(active())).toBe('H1:The Letter');
      press(named(/^Back$/)[0]);
      await frames();
      expect(active()).toBe(named(/^Letter B$/)[0]);
      // the phone's Back / the browser's Back only set the screen (use-android-back, use-history-sync)
      fireEvent.keyDown(document.body, { key: 'Escape' });
      act(() => api.go('home'));
      await frames();
      expect(active()).toBe(named(/^Volumes$/)[1]);
    });

    it('Home > Settings > Your data > Back > Back (lw-check-12\'s walk)', async () => {
      await boot();
      press(named(/^Settings$/)[0]);
      await frames();
      expect(desc(active())).toBe('H1:Settings');
      press(named(/^Your data$/)[0]);
      await frames();
      expect(desc(active())).toBe('H1:Your data');
      press(named(/^Back$/)[0]); // the same bar Back stays mounted: focus still moves to the row
      await frames();
      expect(active()).toBe(named(/^Your data$/)[0]);
      press(named(/^Back$/)[0]);
      await frames();
      expect(active()).toBe(named(/^Settings$/)[0]);
    });

    it('an opener no longer there: the heading instead', async () => {
      await boot();
      press(named(/^Volumes$/)[0]);
      await frames();
      press(named(/^Letter C$/)[0]);
      await frames();
      const keep = ROUTES.volumes;
      ROUTES.volumes = () => <Layout nav={utilityNav({ title: 'Volumes', onBack: () => api.go('home') })}><button type="button">Letter A</button></Layout>;
      press(named(/^Back$/)[0]);
      await frames(1100);
      expect(desc(active())).toBe('H1:Volumes');
      ROUTES.volumes = keep;
    });
  });

  describe('a control that goes with its own press gives the focus to what stands in its place', () => {
    const at = async () => { await boot(); act(() => api.go('lists')); await frames(); };
    const text = () => desc(active());

    it('"Show all" gives it to the first row that was not there before', async () => {
      await at();
      press(named(/^Show all$/)[0]);
      await frames(120);
      expect(text()).toBe('BUTTON:Row 4');
    });
  });

  describe('invisible to a touch or mouse reader, and never a thief', () => {
    it('before the first key or touch (boot, an update reload restoring a screen) focus is not moved', async () => {
      await boot();
      act(() => api.go('volumes'));
      await frames();
      expect(active()).toBe(document.body);
    });

    it('focus in an open sheet stays there through a screen change', async () => {
      await boot();
      fireEvent.keyDown(document.body, { key: 'Tab' });
      act(() => api.sheet(true));
      document.querySelector('[role="dialog"] button').focus();
      act(() => api.go('volumes'));
      await frames(1400); // past the wait for a closing sheet: still never taken
      expect(desc(active())).toBe('BUTTON:Sheet button');
    });
  });

  describe('tabs: the Tabs overview\'s drawn cards and a tab switch', () => {
    it('a tab switch whose old page took focus with it: the new tab\'s heading', async () => {
      await boot();
      press(named(/^Volumes$/)[0]);
      await frames();
      act(() => { api.tab('1'); api.go('settings'); });
      await frames();
      expect(desc(active())).toBe('H1:Settings');
    });
  });

  /* lw-check-6 (TalkBack pass, 2026-12-03): Search > a result > "Back to results" put focus in the search box
     ("Editing, living water, Edit box"), so the reader started the results over; the volume lists give the row back. */
  describe('a return to Search gives focus to the result the reader opened, not the box', () => {
    it('Home > Search (the box has focus) > Result two > Back to results: Result two', async () => {
      await boot();
      act(() => { api.go('results'); });
      await frames();
      expect(desc(active())).toBe('INPUT:Search');
      press(named(/^Result two$/)[0]);
      await frames();
      press(named(/^Back to results$/)[0]);
      await frames(200);
      expect(desc(active())).toBe('BUTTON:Result two');
    });
  });

  /* Hub review 12-03 (item 1): a page was named by its screen id alone, and every Bible chapter is one screen id, so
     Genesis 1 > Search > a result in John 4 was taken for Back to Genesis 1: focus went to the bar's Search button and
     Search fell off the page stack, so Back to results put focus in the box again. The chapter is part of the page. */
  describe('a reading is its screen and its unit: a result in another chapter is an open, not a Back', () => {
    it('Genesis 1 > Search (from the bar) > a result in John 4: the John 4 heading; Back to results: that result', async () => {
      await boot();
      act(() => { api.go('chapter', 'gen:1'); });
      await frames();
      press(named(/^Search$/)[0]);
      await frames();
      expect(desc(active())).toBe('INPUT:Search');
      press(named(/^Result in John$/)[0]);
      await frames(200);
      expect(desc(active())).toBe('H1:Chapter john:4');
      press(named(/^Back to results$/)[0]);
      await frames(200);
      expect(desc(active())).toBe('BUTTON:Result in John');
    });
  });

  /* 2026-12-27: the reader keeps one layout for all its pages, so the title of the page a link opened was taken for the control
     that had opened it, and a link from one Bible chapter to another (one screen id) for a page turn: Back gave the focus to the
     page's title, screens above the verse, or to nothing. */
  describe('Back from a link in the reader gives the focus to the link', () => {
    const icon = (of) => document.querySelector('[data-of="' + of + '"]');
    afterEach(() => { goesTo = ['reader', 'psalms:23']; drawnBefore = false; });
    /** Opens John 15 and follows its second link, by the sheet. */
    async function follow() {
      await boot();
      act(() => { api.go('reader', 'john:15'); });
      await frames();
      press(icon('john:15 2'));
      await frames();
      press([...document.querySelectorAll('[role="dialog"] button')][0]);
      await frames(200);
      expect(desc(active()), 'there: the title').toBe('H1:Page ' + goesTo[1]);
    }

    it.each([['another page of the same screen', 'reader'], ['a page of another screen', 'readerTwo']])('to %s', async (_n, screen) => {
      goesTo = [screen, 'psalms:23'];
      await follow();
      press(document.querySelector('.back-hint-pill'));
      await frames(200);
      expect(active()).toBe(icon('john:15 2'));
    });
  });

  /* Hub review 12-03 (item 3): a page that gives focus to a place of its own as it opens (an Answers entry opened at
     a section) keeps it; the route's heading does not take it a frame later. */
  describe('a page that focuses its own place on open keeps it', () => {
    it('Home > an entry opened at a section: the section heading, not the bar heading', async () => {
      await boot();
      act(() => { press(named(/^Volumes$/)[0]); api.go('anchored'); });
      await frames(200);
      expect(desc(active())).toBe('H2:The section linked to');
    });
  });

  /* The lead, 12-23: Safari 16.4 counts what a script focuses after a tap as the keyboard's (:focus-visible), so every page
     opened by a tap had a gold frame round its title. The root says which came last, and app.css draws no ring after a tap. */
  describe('html.by-tap: a tap was the last thing he did', () => {
    const byTap = () => document.documentElement.classList.contains('by-tap');
    beforeEach(() => { document.documentElement.classList.remove('by-tap'); });
    it('a tap says so, the next key takes it back', async () => {
      await boot();
      expect(byTap()).toBe(false);
      const row = named(/^Volumes$/)[0];
      fireEvent.pointerDown(row);
      expect(byTap()).toBe(true);
      fireEvent.keyDown(row, { key: 'Tab' });
      expect(byTap()).toBe(false);
    });
  });
});

describe("the phone's keyboard", () => {
  let _origVV;

  function setVV(value) {
    Object.defineProperty(window, 'visualViewport', { value, configurable: true });
  }

  function mockVV(height) {
    const listeners = {};
    const vv = {
      height,
      addEventListener: (ev, cb) => { (listeners[ev] = listeners[ev] || []).push(cb); },
      removeEventListener: (ev, cb) => { listeners[ev] = (listeners[ev] || []).filter((f) => f !== cb); },
      _fire: (ev) => (listeners[ev] || []).forEach((f) => f()),
      _listeners: listeners,
    };
    setVV(vv);
    return vv;
  }

  const kh = () => document.documentElement.style.getPropertyValue('--keyboard-height');

  beforeEach(() => {
    _origVV = window.visualViewport;
    window.innerHeight = 800;
    document.documentElement.style.removeProperty('--keyboard-height');
  });

  afterEach(() => {
    setVV(_origVV);
    document.documentElement.style.removeProperty('--keyboard-height');
  });

  describe('useKeyboardInset', () => {
    it('reflects keyboard height on a resize that exceeds the 80px clamp', () => {
      const vv = mockVV(800);
      renderHook(() => useKeyboardInset());
      vv.height = 500; // keyboard opened → diff 300
      vv._fire('resize');
      expect(kh()).toBe('300px');
    });

    it('subtracts the visual viewport pan, so a panned view does not lift sheets twice (lw1)', () => {
      const vv = mockVV(800);
      renderHook(() => useKeyboardInset());
      vv.height = 355; vv.offsetTop = 152; // keyboard 445px, Chrome panned the view up 152px
      vv._fire('scroll');
      expect(kh()).toBe('293px'); // keyboard top at 152 + 355 = 507 in layout px
      vv.offsetTop = 400;                  // panned almost the whole keyboard: small but not zero
      vv._fire('scroll');
      expect(kh()).toBe('45px');
      vv.offsetTop = 500;                  // panned past it: never negative
      vv._fire('scroll');
      expect(kh()).toBe('0px');
    });

    it('a pinch-zoom shrinks the visual viewport too, and is not a keyboard', () => {
      const vv = mockVV(800);
      renderHook(() => useKeyboardInset());
      vv.height = 400; vv.scale = 2; vv._fire('resize');
      expect(document.documentElement.classList.contains('kb-up')).toBe(false);
    });

    it("the APK's keyboard arrives as --inset-bottom, not a smaller viewport: that marks it too", async () => {
      mockVV(800);
      const { unmount } = renderHook(() => useKeyboardInset());
      const root = document.documentElement;
      root.style.setProperty('--inset-bottom', '24.00px');          // the gesture bar alone
      await new Promise((r) => setTimeout(r, 0));
      expect(root.classList.contains('kb-up')).toBe(false);
      root.style.setProperty('--inset-bottom', '312.00px');         // the keyboard joins it
      await new Promise((r) => setTimeout(r, 0));
      expect(root.classList.contains('kb-up')).toBe(true);
      root.style.setProperty('--inset-bottom', '24.00px');
      await new Promise((r) => setTimeout(r, 0));
      expect(root.classList.contains('kb-up')).toBe(false);
      root.style.setProperty('--inset-bottom', '312.00px');
      await new Promise((r) => setTimeout(r, 0));
      unmount();
      expect(root.classList.contains('kb-up'), 'unmount takes the mark away').toBe(false);
      root.style.removeProperty('--inset-bottom');
    });

    describe('the page ends at the keyboard while it is written in', () => {
      const page = () => document.documentElement.style.getPropertyValue('--kb-page');
      const field = (html, sel) => { document.body.innerHTML = html; document.querySelector(sel).focus(); };
      const ENTRY = '<div class="screen-layout"><div class="top-nav"></div><div class="screen-scroll"><textarea></textarea></div></div>';
      afterEach(() => { document.body.innerHTML = ''; });

      it('for a field of the page, until the keyboard goes', () => {
        const vv = mockVV(649); window.innerHeight = 649;
        renderHook(() => useKeyboardInset());
        field(ENTRY, 'textarea');
        vv.height = 355; vv._fire('resize');
        expect(page()).toBe('294px');
        vv.height = 649; vv._fire('resize');
        expect(page(), 'taken off, not 0: a value left on the root costs the next page a restyle').toBe('');
      });
      it('not for a sheet’s field, which lifts its own sheet', () => {
        const vv = mockVV(649); window.innerHeight = 649;
        renderHook(() => useKeyboardInset());
        field(ENTRY + '<div class="sheet"><input></div>', 'input');
        vv.height = 355; vv._fire('resize');
        expect(page()).toBe('');
      });
      describe('where the browser slides the page up for the line (Safari)', () => {
        const COLUMN = () => /** @type {any} */ (document.querySelector('.screen-scroll'));
        let to;
        beforeEach(() => { vi.useFakeTimers(); });
        afterEach(() => { vi.useRealTimers(); to.mockRestore(); window.scrollY = 0; delete (/** @type {any} */ (document.documentElement)).clientHeight; });
        const slide = (takesBack) => {
          const vv = mockVV(649); window.innerHeight = 649;
          to = vi.spyOn(window, 'scrollTo').mockImplementation(() => { if (takesBack()) vv.offsetTop = 0; });
          renderHook(() => useKeyboardInset());
          field(ENTRY, 'textarea');
          COLUMN().scrollTop = 40;
          vv.height = 355; vv.offsetTop = 120; vv._fire('resize');
          return vv;
        };
        it('its slide goes to the column, and the bar is there again', () => {
          const vv = slide(() => true);
          expect(page()).toBe('294px');
          expect(COLUMN().scrollTop, 'the line stands where it stood').toBe(160);
          vi.advanceTimersByTime(200);
          expect(page()).toBe('294px');
          expect(kh()).toBe('294px');
          vv.offsetTop = 60; vv._fire('scroll'); vi.advanceTimersByTime(200);
          expect(COLUMN().scrollTop, 'and again for a line further down').toBe(220);
        });
        const lower = () => document.documentElement.style.getPropertyValue('--kb-slid');
        it('kept up by the browser the page is drawn that much lower, but only until the keyboard goes', () => {
          let gives = false;
          const vv = slide(() => gives);
          vi.advanceTimersByTime(3000);
          expect([page(), lower(), COLUMN().scrollTop]).toEqual(['294px', '120px', 160]);
          vv.height = 649; vv.offsetTop = 0; vv._fire('resize');
          expect([page(), lower(), COLUMN().scrollTop]).toEqual(['', '', 160]);
          gives = true; vv.height = 355; vv.offsetTop = 120; vv._fire('resize'); vi.advanceTimersByTime(200);
          expect(vv.offsetTop, 'the next time it is taken back').toBe(0);
          expect(page()).toBe('294px');
        });
        /* An iPhone 17's own numbers: what the page was slid is off the window's height too. */
        it.each([['a line of the page', ENTRY, 'textarea', '310px'], ['a sheet’s field', ENTRY + '<div class="sheet"><input></div>', 'input', '']])('%s: the keyboard is as tall as it is, however far the page was slid', (_what, html, sel, ends) => {
          const vv = mockVV(714), root = document.documentElement;
          const slideBy = (/** @type {number} */ n) => { window.innerHeight = 714 - n; vv.offsetTop = n; window.scrollY = n; };
          Object.defineProperty(root, 'clientHeight', { value: 714, configurable: true });
          slideBy(0);
          to = vi.spyOn(window, 'scrollTo').mockImplementation(() => { slideBy(0); });
          renderHook(() => useKeyboardInset());
          field(html, sel);
          for (const by of [141, 310]) {
            vv.height = 404; slideBy(by); vv._fire('resize');
            expect(window.scrollY, 'the page is down again, the sheet’s buttons over the keyboard').toBe(0);
            vi.advanceTimersByTime(200);
            expect(kh()).toBe('310px');
            expect(page()).toBe(ends);
            expect(root.classList.contains('kb-up')).toBe(true);
          }
        });
        it('a short slide an iPhone keeps: the page is drawn that much lower at once, and follows', () => {
          const vv = mockVV(714), root = document.documentElement;
          const slideBy = (/** @type {number} */ n) => { window.innerHeight = 714 - n; vv.offsetTop = n; window.scrollY = n; };
          Object.defineProperty(root, 'clientHeight', { value: 714, configurable: true });
          slideBy(0);
          to = vi.spyOn(window, 'scrollTo').mockImplementation(() => {});
          renderHook(() => useKeyboardInset());
          field(ENTRY, 'textarea');
          COLUMN().scrollTop = 40;
          for (const by of [47, 20, 0]) {
            vv.height = 404; slideBy(by); vv._fire('scroll');
            expect([lower(), page(), COLUMN().scrollTop]).toEqual([by ? by + 'px' : '', '310px', 40 + by]);
          }
          expect(to).not.toHaveBeenCalled();
        });
      });
    });

    it('puts the document back at its top when the keyboard closes, the field still in focus', () => {
      const vv = mockVV(800);
      const to = vi.spyOn(window, 'scrollTo').mockImplementation(() => {});
      renderHook(() => useKeyboardInset());
      document.body.innerHTML = '<textarea></textarea>'; document.querySelector('textarea').focus();
      vv.height = 500; vv.offsetTop = 230; vv._fire('resize');
      expect(to, 'the browser is showing the field').not.toHaveBeenCalled();
      vv.height = 800; vv._fire('resize');                          // Safari: the keyboard went, the page stayed up
      expect(to).toHaveBeenCalledWith({ top: 0, left: 0, behavior: 'instant' });
      to.mockRestore(); document.body.innerHTML = '';
    });
  });
});

describe('a slider', () => {
  afterEach(cleanup);

  function Row({ onPick, settle }) {
    const [v, setV] = React.useState(5);
    const s = useSlider(v, (n) => { onPick(n); setV(n); }, settle);
    return <><input type="range" min="0" max="10" value={s.at} {...s.bind} /><output>{v + ' ' + s.at + (s.held ? ' held' : '')}</output></>;
  }
  /** @param {any} [props] */
  const drawn = (props) => {
    const onPick = vi.fn();
    const { container } = render(<Row onPick={onPick} {...props} />);
    const input = /** @type {HTMLInputElement} */ (container.querySelector('input'));
    /** jsdom has no PointerEvent: a mouse event with the fields the hook reads. */
    const point = (type, x, y, pointerType = 'touch', on = /** @type {HTMLElement} */ (input)) => act(() => {
      const e = new MouseEvent(type, { bubbles: true, clientX: x, clientY: y });
      Object.assign(e, { pointerId: 1, pointerType });
      on.dispatchEvent(e);
    });
    return { onPick, input, point, set: (n) => fireEvent.change(input, { target: { value: String(n) } }), said: () => container.querySelector('output')?.textContent };
  };

  describe('useSlider', () => {
    it('a scroll that starts on the slider sets nothing', () => {
      const { onPick, input, point, set } = drawn();
      point('pointerdown', 50, 50); set(8); point('pointermove', 52, 70); point('pointercancel', 52, 70);
      expect(onPick).not.toHaveBeenCalled();
      expect(input.value).toBe('5');
      set(6);
      expect(onPick).toHaveBeenLastCalledWith(6);   // the next key press is its own
    });
    it('a tap sets as the finger lifts', () => {
      const { onPick, point, set } = drawn();
      point('pointerdown', 50, 50); set(8);
      expect(onPick).not.toHaveBeenCalled();
      point('pointerup', 50, 50);
      expect(onPick.mock.calls).toEqual([[8]]);
    });
    it('a finger going sideways sets as it goes, and lifting adds nothing', () => {
      const { onPick, point, set } = drawn();
      point('pointerdown', 50, 50); set(6); point('pointermove', 60, 52); set(7); set(8); point('pointerup', 80, 52);
      expect(onPick.mock.calls).toEqual([[7], [8]]);
    });
    it('a mouse is not captured (WebKit would not move the thumb), and let go beside the slider it is heard all the same', () => {
      const { onPick, input, point, set, said } = drawn({ settle: true });
      input.setPointerCapture = vi.fn();
      point('pointerdown', 50, 50, 'mouse'); set(8); point('pointerup', 90, 200, 'mouse', document.body);
      expect(input.setPointerCapture).not.toHaveBeenCalled();
      expect(onPick.mock.calls).toEqual([[8]]);
      point('pointerup', 90, 200, 'mouse', document.body);
      expect([onPick.mock.calls.length, said()]).toEqual([1, '8 8']);
    });
  });
});

describe('a press beside a menu', () => {
  afterEach(cleanup);

  /** A menu, its button, a way out that is known by a selector, and a page that keeps its presses to itself. */
  function Page({ open, onOutside }) {
    const menu = React.useRef(null), button = React.useRef(null);
    usePressOutside(open, [menu, button, '[data-way-out]'], onOutside);
    return (
      <div>
        <button ref={button}>More</button>
        {open ? <div ref={menu}><span>Find</span></div> : null}
        <button data-way-out><i>Back</i></button>
        <p onPointerDown={(e) => e.stopPropagation()}>Words</p>
      </div>
    );
  }

  describe('usePressOutside', () => {
    it('a press beside the menu is told, even where what lies there keeps it to itself; one in it or its button is not', () => {
      const told = vi.fn();
      const { getByText } = render(<Page open onOutside={told} />);
      ['Find', 'More', 'Back'].forEach((words) => fireEvent.pointerDown(getByText(words)));
      expect(told).not.toHaveBeenCalled();
      fireEvent.pointerDown(getByText('Words'));
      expect(told).toHaveBeenCalledTimes(1);
      fireEvent.pointerDown(document);   // the page itself: no element, so no selector to ask it for
      expect(told).toHaveBeenCalledTimes(2);
    });
  });
});

describe('two taps for full screen', () => {
  function mount(props = {}) {
    return renderHook((current) => useFullscreenGesture(current), {
      initialProps: { enabled: true, hintCount: 0, onHintShown: vi.fn(), ...props },
    });
  }

  function doubleTap(target, x = 20, y = 20) {
    act(() => {
      target.dispatchEvent(new MouseEvent('pointerdown', { bubbles: true, clientX: x, clientY: y, button: 0 }));
      target.dispatchEvent(new MouseEvent('pointerup', { bubbles: true, clientX: x, clientY: y, button: 0 }));
      target.dispatchEvent(new MouseEvent('pointerdown', { bubbles: true, clientX: x, clientY: y, button: 0 }));
      target.dispatchEvent(new MouseEvent('pointerup', { bubbles: true, clientX: x, clientY: y, button: 0 }));
    });
  }

  beforeEach(() => { document.documentElement.requestFullscreen = vi.fn(); });   // jsdom has none
  afterEach(() => {
    cleanup();
    delete document.documentElement.requestFullscreen;
    vi.clearAllMocks();
    PlatformBridge.isAndroid = false;
    Object.defineProperty(document, 'fullscreenElement', { configurable: true, value: null });
    document.body.replaceChildren();
  });

  describe('useFullscreenGesture', () => {
    it('enters fullscreen on an open-area double tap and teaches the shortcut for four seconds', () => {
      const onHintShown = vi.fn();
      mount({ onHintShown });
      const prose = document.body.appendChild(document.createElement('p'));
      doubleTap(prose);

      expect(PlatformBridge.setImmersiveMode).toHaveBeenCalledWith(true);
      expect(showToast).toHaveBeenCalledWith(expect.objectContaining({
        id: 'vot-toast-fullscreen-hint', durationMs: 4000,
        text: 'Double-tap an empty part of the page to leave full screen.',
      }));
      expect(onHintShown).toHaveBeenCalledWith(1);
    });

    // 12-27: Safari on an iPhone shows no page full screen; two taps there said how to leave a full screen that had not come.
    it('a browser without full screen: two taps ask for nothing, tell nobody and say nothing', () => {
      delete document.documentElement.requestFullscreen;
      const heard = vi.fn();
      document.addEventListener(FULLSCREEN_GESTURE_EVENT, heard);
      const onHintShown = vi.fn();
      mount({ onHintShown });
      doubleTap(document.body.appendChild(document.createElement('p')));
      document.removeEventListener(FULLSCREEN_GESTURE_EVENT, heard);
      expect(PlatformBridge.setImmersiveMode).not.toHaveBeenCalled();
      expect(heard).not.toHaveBeenCalled();
      expect(showToast).not.toHaveBeenCalled();
      expect(onHintShown).not.toHaveBeenCalled();
    });

    it('returns web fullscreen to regular view without repeating the teaching toast', () => {
      mount();
      Object.defineProperty(document, 'fullscreenElement', { configurable: true, value: document.documentElement });
      const prose = document.body.appendChild(document.createElement('p'));
      doubleTap(prose);

      expect(PlatformBridge.setImmersiveMode).toHaveBeenCalledWith(false);
      expect(showToast).not.toHaveBeenCalled();
    });

    it('ignores controls, modal surfaces, and disabled or GardenView calls', () => {
      const button = document.body.appendChild(document.createElement('button'));
      const prose = document.body.appendChild(document.createElement('p'));
      const { rerender } = mount();
      doubleTap(button);
      expect(PlatformBridge.setImmersiveMode).not.toHaveBeenCalled();

      const dialog = document.body.appendChild(document.createElement('div'));
      dialog.setAttribute('role', 'dialog');
      dialog.setAttribute('aria-modal', 'true');
      doubleTap(prose);
      expect(PlatformBridge.setImmersiveMode).not.toHaveBeenCalled();
      dialog.remove();

      rerender({ enabled: false, hintCount: 0, onHintShown: vi.fn() });
      doubleTap(prose);
      expect(PlatformBridge.setImmersiveMode).not.toHaveBeenCalled();
    });

    /* Settings hunt (2026-11-04): Settings › Double-Tap / Click Fullscreen turned OFF while the gesture held
       fullscreen forgot the Android state and left the system bars hidden, with the one way out (the double
       tap) gone. A reader who switches it off because fullscreen keeps happening by accident is in fullscreen
       at that moment. Off now hands the screen back; a pause for GardenView (which owns immersive mode
       itself) still does not. */
    it('Android: switching the setting off while fullscreen returns to regular view', () => {
      PlatformBridge.isAndroid = true;
      const { rerender } = mount();
      const prose = document.body.appendChild(document.createElement('p'));
      doubleTap(prose);
      expect(PlatformBridge.setImmersiveMode).toHaveBeenLastCalledWith(true);
      rerender({ enabled: false, hintCount: 1, onHintShown: vi.fn() });
      expect(PlatformBridge.setImmersiveMode).toHaveBeenLastCalledWith(false);
    });

    /* W46: on desktop a double-click on a word selects it. That second click
       must not also flip the app into fullscreen. Touch keeps its double-tap
       anywhere outside a control. */
    function pointer(type, target, pointerType, x = 20, y = 20) {
      const event = new MouseEvent(type, { bubbles: true, clientX: x, clientY: y, button: 0 });
      Object.defineProperty(event, 'pointerType', { value: pointerType });
      target.dispatchEvent(event);
    }
    function verse(text = 'In the beginning was the Word') {
      const el = document.body.appendChild(document.createElement('p'));
      el.setAttribute('data-hl-key', 'bible:John:1:1');
      el.textContent = text;
      return el;
    }

    it('leaves a desktop double-click on reading text to select the word', () => {
      mount();
      const prose = verse();
      act(() => {
        pointer('pointerdown', prose, 'mouse');
        pointer('pointerup', prose, 'mouse');
        pointer('pointerdown', prose, 'mouse');
        pointer('pointerup', prose, 'mouse');
      });
      expect(PlatformBridge.setImmersiveMode).not.toHaveBeenCalled();
    });

    /** The browser selecting a word on the second press; its box is where it is drawn. */
    function selectWord(node, start, end, box) {
      const range = document.createRange();
      range.setStart(node, start);
      range.setEnd(node, end);
      range.getClientRects = () => [box];
      window.getSelection().removeAllRanges();
      window.getSelection().addRange(range);
    }

    it('a touch double-tap leaves chosen words alone: it chose none itself', () => {
      mount();
      const heading = document.body.appendChild(document.createElement('h2'));
      heading.textContent = 'NICODEMUS';
      const prose = verse();
      act(() => {
        selectWord(heading.firstChild, 0, 9, { left: 500, right: 640, top: 200, bottom: 230 });
        for (const type of ['pointerdown', 'pointerup', 'pointerdown', 'pointerup']) pointer(type, prose, 'touch', 60, 60);
      });
      expect(PlatformBridge.setImmersiveMode).toHaveBeenCalledTimes(1);
      expect(String(window.getSelection())).toBe('NICODEMUS');
    });
  });

  describe('isFullscreenGestureTarget', () => {
    /* Review 12-03 LOW 2: section titles became role="heading" (lw-check-6), so no selector caught them and a double
       tap that started on one hid the titles AND toggled fullscreen. The tap that hides them is the title's own. */
    it('a tappable section title (a heading now, not a button) is its own tap, not the fullscreen gesture', () => {
      const h = document.body.appendChild(document.createElement('div'));
      h.className = 'section-heading section-heading-tappable';
      h.setAttribute('role', 'heading'); h.setAttribute('aria-level', '2');
      const inner = h.appendChild(document.createElement('span'));
      expect(isFullscreenGestureTarget(h)).toBe(false);
      expect(isFullscreenGestureTarget(inner)).toBe(false);
    });
  });
});
