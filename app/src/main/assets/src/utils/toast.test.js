// @ts-nocheck — drives the toast DOM primitive in jsdom
/* toast — the transient notification primitive. Pins SEC-2: `opts.text` is set via
   textContent (SAFE — cannot inject markup), and `opts.html` (innerHTML) is reserved
   for TRUSTED static markup only. This is the guard against a future caller passing
   user/corpus text into the innerHTML sink. */
import { describe, it, expect, afterEach, vi } from 'vitest';
import { showToast, hideToast, showUndoToast, offerMs, _resetToasts, TOAST_FADE_MS, TOAST_SAY_MS } from './toast.js';

afterEach(() => _resetToasts());

describe('toast — an offer waits for the one who has to step to it (access, 12-23)', () => {
  const during = (/** @type {any} */ e) => vi.stubGlobal('event', { isTrusted: true, detail: 0, ...e });
  afterEach(() => vi.unstubAllGlobals());

  it('5 s after a finger, 20 s after a key or a screen reader’s press', () => {
    during({ type: 'click', detail: 1 });
    expect(offerMs(5000)).toBe(5000);
    during({ type: 'pointerup' });
    expect(offerMs(5000), 'a swipe').toBe(5000);
    during({ type: 'click' });
    expect(offerMs(5000)).toBe(20000);
    during({ type: 'keydown' });
    expect(offerMs(5000)).toBe(20000);
    expect(offerMs(0), 'one that stays, stays').toBe(0);
  });

  it('TalkBack’s double tap comes as a mouse’s click on a phone: 20 s; a finger there and a mouse at a computer: 5 s', () => {
    const ua = vi.spyOn(navigator, 'userAgent', 'get').mockReturnValue('Mozilla/5.0 (Linux; Android 10; K) Chrome/159.0.0.0 Mobile');
    during({ type: 'click', detail: 1, pointerType: 'mouse' });
    expect(offerMs(5000)).toBe(20000);
    during({ type: 'click', detail: 1, pointerType: 'touch' });
    expect(offerMs(5000)).toBe(5000);
    ua.mockReturnValue('Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/159.0.0.0');
    during({ type: 'click', detail: 1, pointerType: 'mouse' });
    expect(offerMs(5000)).toBe(5000);
    ua.mockRestore();
  });

  it('only a toast with something to press waits', () => {
    vi.useFakeTimers();
    try {
      during({ type: 'click' });
      showToast({ id: 'vot-toast-a', className: 'vot-toast', text: 'Copied', durationMs: 3000 });
      vi.advanceTimersByTime(3000);
      expect(document.getElementById('vot-toast-a').classList.contains('show')).toBe(false);
      showUndoToast('vot-toast-b', 'Bookmark deleted', () => {});
      vi.advanceTimersByTime(19000);
      expect(document.getElementById('vot-toast-b').classList.contains('show')).toBe(true);
      vi.advanceTimersByTime(1000);
      expect(document.getElementById('vot-toast-b').classList.contains('show')).toBe(false);
    } finally { vi.useRealTimers(); }
  });
});

describe('toast — SEC-2 (text via textContent is injection-safe)', () => {
  it('opts.text sets textContent — a markup/script string is NOT parsed as HTML', () => {
    showToast({ id: 'vot-toast-test', text: '<img src=x onerror="globalThis.__xss=1"> & <b>bold</b>', durationMs: 0 });
    const el = document.getElementById('vot-toast-test');
    expect(el).toBeTruthy();
    // textContent path → no child elements are created from the string
    expect(el.querySelector('img')).toBe(null);
    expect(el.querySelector('b')).toBe(null);
    // and the raw string is shown verbatim as text
    expect(el.textContent).toContain('<img src=x');
    expect(el.textContent).toContain('<b>bold</b>');
    expect(globalThis.__xss).toBeUndefined();
  });

  it('opts.text takes precedence over opts.html', () => {
    showToast({ id: 'vot-toast-test', text: 'plain', html: '<b>markup</b>', durationMs: 0 });
    const el = document.getElementById('vot-toast-test');
    expect(el.querySelector('b')).toBe(null);
    expect(el.textContent).toBe('plain');
  });

  it('opts.html still renders TRUSTED static markup (the toasts that need <b>/<button>)', () => {
    showToast({ id: 'vot-toast-test', html: 'New version — <b>tap</b>', durationMs: 0 });
    const el = document.getElementById('vot-toast-test');
    expect(el.querySelector('b')).toBeTruthy();
    expect(el.querySelector('b').textContent).toBe('tap');
  });
});

describe('toast — lifecycle', () => {
  it('shows (.show class) then hides on hideToast', () => {
    showToast({ id: 'vot-toast-test', text: 'hi', durationMs: 0 });
    const el = document.getElementById('vot-toast-test');
    expect(el.classList.contains('show')).toBe(true);
    hideToast('vot-toast-test');
    expect(el.classList.contains('show')).toBe(false);
  });

  it('reuses the element by id (no duplicate nodes on re-show)', () => {
    showToast({ id: 'vot-toast-test', text: 'a', durationMs: 0 });
    showToast({ id: 'vot-toast-test', text: 'b', durationMs: 0 });
    expect(document.querySelectorAll('#vot-toast-test').length).toBe(1);
    expect(document.getElementById('vot-toast-test').textContent).toBe('b');
  });

  it('sets role=status + aria-live for screen readers, a beat after it is seen', () => {
    vi.useFakeTimers();
    try {
      showToast({ id: 'vot-toast-test', text: 'hi', ariaLive: 'assertive', durationMs: 0 });
      const el = document.getElementById('vot-toast-test');
      expect(el.getAttribute('role')).toBe('status');
      vi.advanceTimersByTime(TOAST_SAY_MS);
      expect(el.getAttribute('aria-live')).toBe('assertive');
    } finally { vi.useRealTimers(); }
  });
});

/* 2026-12-22 (TalkBack 16, S22): "Bookmarked this place" was never spoken. Android drops a live region's words that come
   in the same moment as another change of the page (the bookmark's sign in the text), and most toasts come so. */
describe('a toast is seen at once and said a beat later', () => {
  it('its live region is off while the page changes; then on, with its words written once more and its button kept', () => {
    vi.useFakeTimers();
    try {
      showUndoToast('vot-toast-test', 'Bookmarked this place.', () => {});
      const el = document.getElementById('vot-toast-test');
      expect(el.classList.contains('show')).toBe(true);
      expect(el.getAttribute('aria-live')).toBe('off');
      const words = el.firstChild, undo = el.querySelector('button');
      vi.advanceTimersByTime(TOAST_SAY_MS);
      expect(el.getAttribute('aria-live')).toBe('polite');
      expect(el.firstChild).not.toBe(words);   // a change in the region, which is what is spoken
      expect(el.textContent).toBe('Bookmarked this place.Undo');
      expect(el.querySelector('button')).toBe(undo);
    } finally { vi.useRealTimers(); }
  });
  it('hidden before its beat, it is not turned on; shown again, only the last words are said', () => {
    vi.useFakeTimers();
    try {
      showToast({ id: 'vot-toast-test', text: 'one', durationMs: 0 });
      const el = document.getElementById('vot-toast-test');
      hideToast('vot-toast-test');
      vi.advanceTimersByTime(TOAST_SAY_MS);
      expect(el.getAttribute('aria-live')).toBe('off');
      showToast({ id: 'vot-toast-test', text: 'two', durationMs: 0 });
      vi.advanceTimersByTime(TOAST_SAY_MS - 1);
      showToast({ id: 'vot-toast-test', text: 'three', durationMs: 0 });
      vi.advanceTimersByTime(TOAST_SAY_MS - 1);
      expect(el.getAttribute('aria-live')).toBe('off');
      vi.advanceTimersByTime(1);
      expect(el.getAttribute('aria-live')).toBe('polite');
    } finally { vi.useRealTimers(); }
  });
});

/* W55 (sweep 2026-10-13): hideToast only drops .show, so a faded action toast kept its live controls. The
   CSS (.vot-toast-action:not(.show)) stops the pointer; these stop the keyboard and the caller's own
   wiring (the update toast IS its button, so its listeners must go when it fades). */
describe('toast — a hidden toast is no target (W55)', () => {
  it('hiding disables the buttons inside; the next show brings fresh, live ones', () => {
    showToast({ id: 'vot-toast-test', className: 'vot-toast vot-toast-action', html: 'Msg <button type="button">Go</button>', durationMs: 0 });
    const el = document.getElementById('vot-toast-test');
    expect(el.querySelector('button').disabled).toBe(false);
    hideToast('vot-toast-test');
    expect(el.querySelector('button').disabled, 'a faded button is out of Tab order and takes no Enter').toBe(true);
    showToast({ id: 'vot-toast-test', className: 'vot-toast vot-toast-action', html: 'Msg <button type="button">Go</button>', durationMs: 0 });
    expect(el.querySelector('button').disabled).toBe(false);
  });

  it('onHide runs once when the showing ends: hideToast, the timer, or the next show of the same id', () => {
    vi.useFakeTimers();
    try {
      const a = vi.fn();
      showToast({ id: 'vot-toast-test', text: 'a', durationMs: 0, onHide: a });
      hideToast('vot-toast-test');
      hideToast('vot-toast-test');
      expect(a, 'hideToast, once').toHaveBeenCalledTimes(1);

      const b = vi.fn();
      showToast({ id: 'vot-toast-test', text: 'b', durationMs: 3000, onHide: b });
      vi.advanceTimersByTime(3000);
      expect(b, 'the auto-hide timer').toHaveBeenCalledTimes(1);

      const c = vi.fn();
      showToast({ id: 'vot-toast-test', text: 'c', durationMs: 0, onHide: c });
      showToast({ id: 'vot-toast-test', text: 'd', durationMs: 0 });
      expect(c, 'replaced by the next show of the same id').toHaveBeenCalledTimes(1);
      hideToast('vot-toast-test');
      expect(c, 'the next showing carries no old callback').toHaveBeenCalledTimes(1);
    } finally {
      vi.useRealTimers();
    }
  });
});

/* n198: the ARIA attributes are reapplied on every showToast, so a later call's ariaLive wins. */
describe('showToast — the look is each showing’s own', () => {
  it('an offer after a plain notice of the same id can be pressed, and a plain one after it is plain', () => {
    showToast({ id: 'vot-toast-a', className: 'vot-toast', text: 'Playing the KJV reading' });
    const el = document.getElementById('vot-toast-a');
    showToast({ id: 'vot-toast-a', className: 'vot-toast vot-toast-action', text: 'Sleep timer ended' });
    expect(el.className).toBe('vot-toast vot-toast-action show');
    hideToast('vot-toast-a');
    showToast({ id: 'vot-toast-a', className: 'vot-toast', text: 'Plain' });
    expect(el.className).toBe('vot-toast show');
  });
});

describe('showToast — ARIA on every call (n198)', () => {
  it('a second call on the same id takes its own ariaLive', () => {
    vi.useFakeTimers();
    try {
      showToast({ id: 'vot-toast-aria', text: 'one', durationMs: 0 });
      showToast({ id: 'vot-toast-aria', text: 'two', ariaLive: 'assertive', durationMs: 0 });
      const el = document.getElementById('vot-toast-aria');
      vi.advanceTimersByTime(TOAST_SAY_MS);
      expect(el.getAttribute('aria-live')).toBe('assertive');
      showToast({ id: 'vot-toast-aria', text: 'three', durationMs: 0 });
      vi.advanceTimersByTime(TOAST_SAY_MS);
      expect(el.getAttribute('aria-live')).toBe('polite');
      expect(el.getAttribute('role')).toBe('status');
      el.remove();
    } finally { vi.useRealTimers(); }
  });
});

/* tests-9 item 7 — the restack, the undo toast, and the quiet paths. */
describe('toast — stacking, the undo toast, and the quiet paths', () => {
  it('showToast without durationMs waits the default 3000ms', () => {
    vi.useFakeTimers();
    try {
      showToast({ id: 'vot-toast-test', text: 'hi' });
      const el = document.getElementById('vot-toast-test');
      expect(el.classList.contains('show')).toBe(true);
      vi.advanceTimersByTime(2999);
      expect(el.classList.contains('show')).toBe(true);
      vi.advanceTimersByTime(1);
      expect(el.classList.contains('show')).toBe(false);
    } finally {
      vi.useRealTimers();
    }
  });

  it('showToast without an id warns and shows nothing', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    try {
      showToast(/** @type {any} */ (undefined));
      showToast(/** @type {any} */ ('msg'));
      showToast(/** @type {any} */ ({}));
      expect(warn).toHaveBeenCalledTimes(3);
      expect(document.querySelectorAll('.vot-toast.show').length).toBe(0);
    } finally {
      warn.mockRestore();
    }
  });

  it('re-showing an id cancels the pending auto-hide', () => {
    vi.useFakeTimers();
    try {
      showToast({ id: 'vot-toast-test', text: 'a', durationMs: 1000 });
      vi.advanceTimersByTime(500);
      showToast({ id: 'vot-toast-test', text: 'b', durationMs: 1000 });
      vi.advanceTimersByTime(600);
      const el = document.getElementById('vot-toast-test');
      expect(el.classList.contains('show')).toBe(true);
      expect(el.textContent).toBe('b');
      vi.advanceTimersByTime(400);
      expect(el.classList.contains('show')).toBe(false);
    } finally {
      vi.useRealTimers();
    }
  });

  it('hideToast is a no-op for a missing id or no id', () => {
    expect(() => hideToast('vot-toast-nope')).not.toThrow();
    expect(() => hideToast('')).not.toThrow();
    expect(() => hideToast(/** @type {any} */ (undefined))).not.toThrow();
    expect(document.querySelectorAll('.vot-toast.show').length).toBe(0);
  });

  it('a toast whose element is gone drops out of the stack', () => {
    showToast({ id: 'vot-toast-a', text: 'a', durationMs: 0 });
    document.getElementById('vot-toast-a').remove();
    showToast({ id: 'vot-toast-b', text: 'b', durationMs: 0 });
    expect(document.getElementById('vot-toast-b').classList.contains('show')).toBe(true);
    expect(document.getElementById('vot-toast-a')).toBe(null);
  });

  it('stacked toasts are pushed off the anchor edge', () => {
    showToast({ id: 'vot-toast-a', text: 'a', durationMs: 0 });
    showToast({ id: 'vot-toast-b', text: 'b', durationMs: 0 });
    expect(document.getElementById('vot-toast-b').style.marginBottom).toBe('8px');
    expect(document.getElementById('vot-toast-a').style.marginBottom).toBe('');
  });

  it('a top-anchored toast is pushed down instead', () => {
    showToast({ id: 'vot-toast-a', text: 'a', durationMs: 0 });
    showToast({ id: 'vot-toast-b', text: 'b', durationMs: 0 });
    document.getElementById('vot-toast-b').style.setProperty('--dock-toast-top', '10px');
    showToast({ id: 'vot-toast-c', text: 'c', durationMs: 0 });
    expect(document.getElementById('vot-toast-b').style.marginTop).toBe('8px');
    expect(document.getElementById('vot-toast-c').style.marginBottom).toBe('16px');
  });

  it('an undo toast hides the other toasts and its button puts things back', () => {
    const onUndo = vi.fn();
    showToast({ id: 'vot-toast-other', className: 'vot-toast', text: 'other', durationMs: 0 });
    showUndoToast('vot-toast-undo', 'Stopped', onUndo);
    expect(document.getElementById('vot-toast-other').classList.contains('show')).toBe(false);
    const el = document.getElementById('vot-toast-undo');
    expect(el.classList.contains('show')).toBe(true);
    const btn = el.querySelector('.vot-undo-btn');
    expect(btn.textContent).toBe('Undo');
    btn.click();
    expect(onUndo).toHaveBeenCalledTimes(1);
    expect(el.classList.contains('show')).toBe(false);
  });

  it('an undo toast takes its own label and duration', () => {
    vi.useFakeTimers();
    try {
      const onUndo = vi.fn();
      showUndoToast('vot-toast-undo', 'History cleared', onUndo, { label: 'Restore', durationMs: 100 });
      const el = document.getElementById('vot-toast-undo');
      expect(el.querySelector('.vot-undo-btn').textContent).toBe('Restore');
      expect(el.classList.contains('show')).toBe(true);
      vi.advanceTimersByTime(100);
      expect(el.classList.contains('show')).toBe(false);
    } finally {
      vi.useRealTimers();
    }
  });

  it('a second undo action re-uses the toast with one button', () => {
    const onUndo = vi.fn();
    showUndoToast('vot-toast-undo', 'Stopped', onUndo);
    showUndoToast('vot-toast-undo', 'History cleared', onUndo);
    const el = document.getElementById('vot-toast-undo');
    expect(el.querySelectorAll('.vot-undo-btn').length).toBe(1);
    expect(el.textContent).toContain('History cleared');
  });

  it('_resetToasts clears a pending auto-hide timer', () => {
    vi.useFakeTimers();
    try {
      const onHide = vi.fn();
      showToast({ id: 'vot-toast-test', text: 'hi', durationMs: 5000, onHide });
      _resetToasts();
      expect(document.getElementById('vot-toast-test')).toBe(null);
      vi.advanceTimersByTime(5000);
      expect(onHide).not.toHaveBeenCalled();
    } finally {
      vi.useRealTimers();
    }
  });
});

/* lw-check-6 (TalkBack pass, 2026-12-03): a hidden toast only went to opacity 0, so its words stayed in the
   accessibility tree: TalkBack landed on "Updated · What's new, status" at the end of every screen and spoke it
   again on letter opens, long after it faded. Once the fade is over, the hidden toast holds no words. */
describe('toast — a faded toast leaves the accessibility tree (lw-check-6)', () => {
  it('keeps its words through the fade, then empties', () => {
    vi.useFakeTimers();
    try {
      showToast({ id: 'vot-toast-test', className: 'vot-toast', text: "Updated · What's new", durationMs: 0 });
      const el = document.getElementById('vot-toast-test');
      hideToast('vot-toast-test');
      expect(el.textContent).toBe("Updated · What's new");   // the fade still shows them
      vi.advanceTimersByTime(TOAST_FADE_MS);
      expect(el.textContent).toBe('');
      expect(el.childNodes.length).toBe(0);
    } finally { vi.useRealTimers(); }
  });

  it('the auto-hide empties it too', () => {
    vi.useFakeTimers();
    try {
      showToast({ id: 'vot-toast-test', text: 'Copied', durationMs: 2000 });
      vi.advanceTimersByTime(2000 + TOAST_FADE_MS);
      expect(document.getElementById('vot-toast-test').textContent).toBe('');
    } finally { vi.useRealTimers(); }
  });

  it('a show during the fade keeps the new words (the pending empty is cancelled)', () => {
    vi.useFakeTimers();
    try {
      showToast({ id: 'vot-toast-test', text: 'one', durationMs: 0 });
      hideToast('vot-toast-test');
      showToast({ id: 'vot-toast-test', text: 'two', durationMs: 0 });
      vi.advanceTimersByTime(TOAST_FADE_MS * 3);
      expect(document.getElementById('vot-toast-test').textContent).toBe('two');
    } finally { vi.useRealTimers(); }
  });
});

/* lw-check-7 (TalkBack, 12-03): emptying a shown live region is itself a change TalkBack speaks: a bare "status"
   five seconds after every toast. Out of the tree first (aria-hidden), then emptied: silent on the emulator; the
   next showing takes aria-hidden off as it writes its words, and TalkBack speaks them. */
describe('a faded toast leaves the accessibility tree before it is emptied', () => {
  it('hidden from the tree when emptied; the next showing is in it again with its words', () => {
    vi.useFakeTimers();
    try {
      showToast({ id: 'vot-toast-test', text: 'Highlighted', durationMs: 0 });
      const el = document.getElementById('vot-toast-test');
      expect(el.hasAttribute('aria-hidden')).toBe(false);
      const seen = [];
      const mo = new MutationObserver((ms) => ms.forEach((m) => seen.push(m.type + ':' + (m.attributeName || '') + ':' + el.getAttribute('aria-hidden'))));
      mo.observe(el, { attributes: true, childList: true });
      hideToast('vot-toast-test');
      vi.advanceTimersByTime(TOAST_FADE_MS);
      return Promise.resolve().then(() => {
        mo.disconnect();
        expect(el.getAttribute('aria-hidden')).toBe('true');
        expect(el.textContent).toBe('');
        // the words go only after the toast is out of the tree
        const firstEmpty = seen.findIndex((s) => s.startsWith('childList'));
        expect(seen.slice(0, firstEmpty).some((s) => s === 'attributes:aria-hidden:true')).toBe(true);
        showToast({ id: 'vot-toast-test', text: 'Copied', durationMs: 0 });
        expect(el.hasAttribute('aria-hidden')).toBe(false);
        expect(el.textContent).toBe('Copied');
      });
    } finally { vi.useRealTimers(); }
  });
});
