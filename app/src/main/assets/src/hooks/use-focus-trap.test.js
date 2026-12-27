/* useFocusTrap — Tab containment for modal dialogs (W10 / FABLE5 [13]).
   ─────────────────────────────────────────────────────────────────────
   Pins the trap contract: initial focus lands inside on open, Tab wraps
   last→first and Shift+Tab wraps first→last, focus that escaped is pulled
   back, a STACKED trap wins over the one beneath it, and closing restores
   focus to the pre-open element. All jsdom — the hook deliberately skips
   layout-based visibility probes so these tests are faithful. */

import { describe, it, expect, afterEach, vi } from 'vitest';
import { render, renderHook } from '@testing-library/react';
import { useFocusTrap } from './use-focus-trap.js';
import { focusPlace, offerFocusReturn } from '../utils/focus-return.js';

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

  /* 2026-09-27 keyboard walk: the Answers commandment sheet marks its topic
     LIST (a plain div) data-autofocus. .focus() on a div without tabindex is a
     silent no-op, so the sheet opened with focus still on the page behind it. */
  it('[data-autofocus] on a container that cannot take focus lands on its first focusable', () => {
    const { root, buttons } = buildDialog('c');
    const list = document.createElement('div');
    list.setAttribute('data-autofocus', '');
    const inner = document.createElement('button');
    inner.textContent = 'topic';
    list.appendChild(inner);
    root.insertBefore(list, buttons[1]);
    const hook = mountTrap(root);
    expect(document.activeElement).toBe(inner);
    hook.unmount();
  });

  /* sw1 (2026-10-05): the Scripture Web's cards open on a tap; focusing their x put a square gold
     focus ring on it every time. A [data-focus-self] root takes focus itself, and Tab walks in. */
  it('[data-focus-self] focuses the container (tabindex -1), and Tab then lands on the first focusable', () => {
    const { root, buttons } = buildDialog('s');
    root.setAttribute('data-focus-self', '');
    const hook = mountTrap(root);
    expect(document.activeElement).toBe(root);
    expect(root.getAttribute('tabindex')).toBe('-1');
    pressTab();
    expect(document.activeElement).toBe(buttons[0]);
    hook.unmount();
  });

  /* 2026-12-22: a sheet that asks hides its × (display:none) and keeps its grab pill out of the Tab order. The trap
     called focus() on the × all the same: "Delete this bookmark?" opened with the reader still on the page behind,
     and every Tab called it again. */
  it('a control that is not drawn, or is out of the Tab order, is no stop: not on open, not at either end of Tab', () => {
    const { root, buttons } = buildDialog('h');
    const [x, cancel, del] = buttons;
    x.style.display = 'none';
    const pill = document.createElement('button');
    pill.tabIndex = -1;
    root.insertBefore(pill, cancel);
    const tail = document.createElement('div');
    tail.style.display = 'none';
    tail.appendChild(document.createElement('button'));
    root.appendChild(tail);
    const hook = mountTrap(root);
    expect(document.activeElement).toBe(cancel);
    expect(pressTab(true).defaultPrevented).toBe(true);
    expect(document.activeElement).toBe(del);
    pressTab();
    expect(document.activeElement).toBe(cancel);
    hook.unmount();
  });

  it('a sheet whose first button is Close opens on its own name (access, 12-23)', () => {
    const { root, buttons } = buildDialog('named');
    buttons[0].setAttribute('aria-label', 'Close');
    const h = document.createElement('h2');
    h.id = 'sheet-name';
    buttons[0].after(h);
    root.setAttribute('aria-labelledby', 'sheet-name');
    const hook = mountTrap(root);
    expect(document.activeElement).toBe(h);
    expect(h.getAttribute('tabindex')).toBe('-1');
    hook.unmount();
  });

  it('a title marked [data-autofocus] tabindex -1 takes focus, and Shift+Tab from it stays inside', () => {
    const { root, buttons } = buildDialog('q');
    const h = document.createElement('h2');
    h.tabIndex = -1;
    h.setAttribute('data-autofocus', '');
    root.insertBefore(h, buttons[0]);
    const hook = mountTrap(root);
    expect(document.activeElement).toBe(h);
    expect(pressTab().defaultPrevented).toBe(false);   // the browser goes on to the first answer
    pressTab(true);
    expect(document.activeElement).toBe(buttons[2]);
    hook.unmount();
  });

  it('the row the dialog was opened from is deleted: focus goes to the same control of the row in its place', () => {
    const list = document.createElement('ul');
    list.innerHTML = ['a', 'b', 'c'].map((n) => `<li><button class="open">${n}</button><button class="more" id="more-${n}">more</button></li>`).join('');
    document.body.appendChild(list);
    cleanupEls.push(list);
    const { root } = buildDialog('del');
    const remove = (id) => {
      document.getElementById(id).focus();
      const hook = mountTrap(root);
      document.getElementById(id).closest('li').remove();
      hook.rerender({ active: false });
      return document.activeElement.id;
    };
    expect(remove('more-b')).toBe('more-c');
    expect(remove('more-c')).toBe('more-a');   // the last row: the one above it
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

  it('Shift+Tab on the first wraps to the last', () => {
    const { root, buttons } = buildDialog('d');
    const hook = mountTrap(root);
    buttons[0].focus();
    const e = pressTab(true);
    expect(e.defaultPrevented).toBe(true);
    expect(document.activeElement).toBe(buttons[2]);
    hook.unmount();
  });

  it('Tab in the middle is left to the browser (no preventDefault)', () => {
    const { root, buttons } = buildDialog('e');
    const hook = mountTrap(root);
    buttons[1].focus();
    const e = pressTab();
    expect(e.defaultPrevented).toBe(false);
    hook.unmount();
  });

  it('focus that escaped the container is pulled back on the next Tab', () => {
    const { root, buttons } = buildDialog('f');
    const outside = document.createElement('button');
    document.body.appendChild(outside);
    cleanupEls.push(outside);
    const hook = mountTrap(root);
    outside.focus();
    pressTab();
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

  it('returnFocus names where focus goes on close in place of the pre-open element; null keeps the pre-open element', () => {
    // the Scripture Web's go-to: a place chosen sends the keyboard home to the web, not back to
    // the search button that opened the box (review 2026-10-18)
    const opener = document.createElement('button');
    const home = document.createElement('div');
    home.tabIndex = -1;
    document.body.append(opener, home);
    cleanupEls.push(opener, home);
    const { root, buttons } = buildDialog('r');
    /** @type {HTMLElement | null} */
    let to = null;
    const hook = renderHook((p) => useFocusTrap(p.active, { returnFocus: () => to }), { initialProps: { active: false } });
    hook.result.current.current = root;
    opener.focus();
    hook.rerender({ active: true });
    expect(document.activeElement).toBe(buttons[0]);
    to = home;
    hook.rerender({ active: false });
    expect(document.activeElement, 'where returnFocus said').toBe(home);
    opener.focus();
    hook.rerender({ active: true });
    to = null;
    hook.rerender({ active: false });
    expect(document.activeElement, 'null: back to the pre-open element').toBe(opener);
    hook.unmount();
  });

  it('an empty dialog focuses its container (tabindex -1 applied) and eats Tab', () => {
    const root = document.createElement('div');
    document.body.appendChild(root);
    cleanupEls.push(root);
    const hook = mountTrap(root);
    expect(document.activeElement).toBe(root);
    expect(root.getAttribute('tabindex')).toBe('-1');
    const e = pressTab();
    expect(e.defaultPrevented).toBe(true);
    hook.unmount();
  });

  it('respects focus the dialog already placed inside itself (React autoFocus)', () => {
    const { root, buttons } = buildDialog('i');
    buttons[1].focus();                       // dialog's own autoFocus ran first
    const hook = mountTrap(root);
    expect(document.activeElement).toBe(buttons[1]);
    hook.unmount();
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

  it('inactive = no trap: Tab is untouched and nothing is focused', () => {
    const { root } = buildDialog('h');
    const hook = renderHook((p) => useFocusTrap(p.active), { initialProps: { active: false } });
    hook.result.current.current = root;
    const e = pressTab();
    expect(e.defaultPrevented).toBe(false);
    hook.unmount();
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

  it('the focus came from a verse: it goes back to it, though a verse is no control', () => {
    const verse = document.createElement('span');
    verse.className = 'verse';
    document.body.appendChild(verse); cleanupEls.push(verse);
    focusPlace(verse);
    const { root } = buildDialog('note');
    const hook = mountTrap(root);
    expect(verse.hasAttribute('tabindex')).toBe(false);
    root.remove();
    hook.unmount();
    expect(document.activeElement).toBe(verse);
  });

  it('an opener still there wins over the offer', () => {
    const v = verse();
    const opener = document.createElement('button');
    document.body.appendChild(opener);
    cleanupEls.push(opener);
    opener.focus();
    offerFocusReturn(v);
    const { root } = buildDialog('fr2');
    const hook = mountTrap(root);
    hook.rerender({ active: false });
    expect(document.activeElement).toBe(opener);
    hook.unmount();
  });

  it('an offer is for the next dialog only, and only soon after', () => {
    const v = verse();
    const now = vi.spyOn(Date, 'now');
    now.mockReturnValue(1000);
    offerFocusReturn(v);
    now.mockReturnValue(1000 + 5000);       // nothing opened in time: the offer lapsed
    document.body.focus();
    const { root } = buildDialog('fr3');
    const hook = mountTrap(root);
    hook.rerender({ active: false });
    expect(document.activeElement).not.toBe(v);
    hook.unmount();
    now.mockRestore();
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
