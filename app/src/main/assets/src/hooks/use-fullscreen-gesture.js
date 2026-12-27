// @ts-check
/*
   useFullscreenGesture — double-tap/click an open area to toggle fullscreen

   One pointer-up listener covers mouse, touch, and pen on the shared web UI.
   PlatformBridge supplies the platform split: the browser Fullscreen API for
   desktop/PWA, and Android system-bar immersive mode for the APK.

   `enabled` is Settings › Double-Tap / Click Fullscreen: switched off while
   the gesture holds fullscreen, it returns to regular view. `paused` is a
   screen that owns immersive mode itself (GardenView): the gesture stands
   down and leaves the bars to it.
*/

import { PlatformBridge } from '../utils/platform-bridge.js';
import { showToast } from '../utils/toast.js';
import { DOUBLE_TAP_MS, MAX_TAP_DISTANCE_PX, FULLSCREEN_GESTURE_EVENT } from '../utils/fullscreen-gesture-event.js';
import { byHand } from '../utils/device-word.js';
import { useRefMirror } from './use-ref-mirror.js';
import { sectionOf } from '../utils/app-sections.js';

const MAX_DRAG_DISTANCE_PX = 18;
const FULLSCREEN_HINT_LIMIT = 3;

// Semantic controls plus the app's interactive surface naming convention.
// Reading text and plain screen background deliberately do not match.
const INTERACTIVE_SELECTOR = [
  'a', 'button', 'input', 'select', 'textarea', 'summary', 'label', 'option',
  'video', 'audio', 'iframe', '[contenteditable]', '[aria-haspopup="true"]',
  '[role="button"]', '[role="link"]', '[role="checkbox"]', '[role="switch"]',
  '[role="tab"]', '[role="menuitem"]', '[role="option"]', '[role="slider"]',
  '[role="textbox"]', '[role="combobox"]', '[role="dialog"]', '[role="alertdialog"]',
  '[tabindex]:not([tabindex="-1"])', '[data-fullscreen-gesture-ignore]',
  '[class*="-btn"]', '[class*="-button"]', '[class*="-toggle"]', '[class*="-control"]',
  '[class*="-input"]', '[class*="-slider"]', '[class*="-nav"]', '[class*="-card"]',
  '[class*="-row"]', '[class*="-sheet"]', '[class*="-modal"]', '[class*="-overlay"]',
  '[class*="-toolbar"]', '[class*="-picker"]', '[class*="-tab"]',
  // A section title is role="heading" (lw-check-6), not a button, but its tap hides the titles (review 12-03 LOW 2).
  '.section-heading-tappable',
].join(', ');

function distance(a, b) {
  return Math.hypot(a.x - b.x, a.y - b.y);
}

/* A mouse or pen double-click on words selects them: that is the reader
   picking text, not asking for fullscreen (W46). Touch keeps its double-tap on
   text (a touch double-tap selects nothing). A selection counts only where it
   is drawn under the pointer: Chrome answers a double-click on blank margin by
   selecting the nearest word, and that margin is still an open area. */
const PICK_SLOP_PX = 4;
function isTextPick(event) {
  if (event.pointerType !== 'mouse' && event.pointerType !== 'pen') return false;
  const target = /** @type {any} */ (event.target);
  if (target && typeof target.closest === 'function' && target.closest('[data-hl-key]')) return true;
  const selection = typeof window.getSelection === 'function' ? window.getSelection() : null;
  if (!selection || selection.isCollapsed || !selection.rangeCount || !String(selection).trim()) return false;
  const range = selection.getRangeAt(0);
  if (typeof range.getClientRects !== 'function') return true;   // cannot tell where: leave it to the selection
  const rects = range.getClientRects();
  for (let i = 0; i < rects.length; i += 1) {
    const r = rects[i];
    if (event.clientX >= r.left - PICK_SLOP_PX && event.clientX <= r.right + PICK_SLOP_PX
      && event.clientY >= r.top - PICK_SLOP_PX && event.clientY <= r.bottom + PICK_SLOP_PX) return true;
  }
  return false;
}

/** Into full screen or out of it. Android's bridge cannot be asked which: `held` keeps it. @param {{ current: boolean }} held */
function toggle(held) {
  const entering = PlatformBridge.isAndroid ? !held.current : !document.fullscreenElement;
  PlatformBridge.setImmersiveMode(entering);
  if (PlatformBridge.isAndroid) held.current = entering;
  return entering;
}

/** Returns true only for an open, non-control part of the current screen. */
export function isFullscreenGestureTarget(target) {
  if (!target || typeof /** @type {any} */ (target).closest !== 'function') return false;
  // A modal owns the whole visible surface, including its backdrop.
  if (document.querySelector('[role="dialog"][aria-modal="true"], [role="alertdialog"][aria-modal="true"]')) return false;
  const interactiveAncestor = /** @type {Element} */ (target).closest(INTERACTIVE_SELECTOR);
  // A body-wide layout class is not an interactive
  // surface. Never let a broad class convention turn the whole app inert.
  return !interactiveAncestor || interactiveAncestor === document.body || interactiveAncestor === document.documentElement;
}

/**
 * `enabled` is the reader's setting; `paused` is a screen that owns immersive mode itself (GardenView).
 * `screen` is the screen on show: reaching one that carries the tab bar leaves Android immersive mode.
 * @param {{ enabled: boolean, paused?: boolean, screen?: string, hintCount: unknown, onHintShown: (count: number) => void }} args
 */
export function useFullscreenGesture({ enabled, paused = false, screen, hintCount, onHintShown }) {
  const active = !!enabled && !paused;
  const previousTapRef = React.useRef(null);
  const pointerDownRef = React.useRef(null);
  // Android's bridge has no readback API. This ref stays correct because this
  // hook owns the gesture and resets while GardenView (which owns immersive
  // mode itself) is active.
  const androidFullscreenRef = React.useRef(false);
  const safeHintCount = Math.min(FULLSCREEN_HINT_LIMIT, Math.max(0, Math.floor(Number(hintCount) || 0)));
  // Mirrored, NOT in the effect's dep list. App() passes onHintShown as an
  // inline arrow, so a dep on it tore down and re-added both capture-phase
  // document listeners on EVERY App render (measured: one full resubscribe
  // per render). Listener churn on the app root is the exact shape of the
  // input-lag class this app has been bitten by before. Mirroring the two
  // read-only inputs lets the effect depend on `enabled` alone.
  const hintCountRef = useRefMirror(safeHintCount);
  const onHintShownRef = useRefMirror(onHintShown);

  // r-menu: the reader menu's "Full screen" row sends 'vot:fullscreen-toggle'; it toggles as the double
  // tap does, through the same Android ref, and works with the double-tap setting off.
  React.useEffect(() => {
    if (paused) return undefined;
    const onToggle = () => { toggle(androidFullscreenRef); };
    document.addEventListener('vot:fullscreen-toggle', onToggle);
    return () => document.removeEventListener('vot:fullscreen-toggle', onToggle);
  }, [paused]);

  // Full screen taken in a reader does not ride onto a screen with the tab bar (Read, Listen, Library and their
  // lists): with the system bars hidden the bar sat flush on the bottom edge, under the swipe that brings the bars
  // back, and with the double tap off there was no way out there. Android only: a browser's fullscreen has Escape.
  const onBarScreen = typeof screen === 'string' && sectionOf(screen).bar;
  React.useEffect(() => {
    if (!onBarScreen || !PlatformBridge.isAndroid || !androidFullscreenRef.current) return;
    androidFullscreenRef.current = false;
    PlatformBridge.setImmersiveMode(false);
  }, [onBarScreen]);

  // The setting switched OFF while the gesture holds fullscreen hands the screen back (settings hunt,
  // 2026-11-04): the double tap was the only way out, and on Android the bars stayed hidden for the
  // life of the activity. A reader who turns it off because fullscreen keeps happening by accident is
  // in fullscreen at that moment. Only the setting: a pause leaves immersive mode to GardenView, which
  // shows the bars again itself when it closes. With the setting off nothing else holds fullscreen
  // here, since the setting changes on Settings, where the Garden and Scripture Web are closed.
  React.useEffect(() => {
    if (enabled) return;
    const held = PlatformBridge.isAndroid ? androidFullscreenRef.current : !!document.fullscreenElement;
    androidFullscreenRef.current = false;
    if (held) PlatformBridge.setImmersiveMode(false);
  }, [enabled]);

  React.useEffect(() => {
    if (!active) {
      previousTapRef.current = null;
      pointerDownRef.current = null;
      // A pause (GardenView) takes immersive mode over and hands back regular view when it closes.
      if (enabled) androidFullscreenRef.current = false;
      return undefined;
    }

    const onPointerDown = (event) => {
      if (!isFullscreenGestureTarget(event.target)) {
        previousTapRef.current = null;
        pointerDownRef.current = null;
        return;
      }
      pointerDownRef.current = {
        pointerId: event.pointerId,
        x: event.clientX,
        y: event.clientY,
      };
    };

    const onPointerUp = (event) => {
      if (event.isPrimary === false || (event.pointerType === 'mouse' && event.button !== 0)) return;
      if (!isFullscreenGestureTarget(event.target)) {
        previousTapRef.current = null;
        pointerDownRef.current = null;
        return;
      }

      const point = { x: event.clientX, y: event.clientY };
      const down = pointerDownRef.current;
      pointerDownRef.current = null;
      if (down && (down.pointerId == null || event.pointerId == null || down.pointerId === event.pointerId)
        && distance(down, point) > MAX_DRAG_DISTANCE_PX) {
        previousTapRef.current = null;
        return;
      }
      if (isTextPick(event)) {
        previousTapRef.current = null;
        return;
      }

      const now = event.timeStamp || Date.now();
      const previous = previousTapRef.current;
      if (!previous || now - previous.time > DOUBLE_TAP_MS || distance(previous, point) > MAX_TAP_DISTANCE_PX) {
        previousTapRef.current = { ...point, time: now };
        return;
      }

      previousTapRef.current = null;
      if (event.pointerType !== 'touch') window.getSelection()?.removeAllRanges();   // the word isTextPick found elsewhere: its menu would rise over the page
      // The first tap may have jumped the audio (tap-to-seek seeks at once);
      // the read-along undoes that jump when it hears this (ra3).
      document.dispatchEvent(new CustomEvent(FULLSCREEN_GESTURE_EVENT, { detail: point }));
      const entering = toggle(androidFullscreenRef);

      const count = hintCountRef.current;
      if (entering && count < FULLSCREEN_HINT_LIMIT) {
        showToast({
          id: 'vot-toast-fullscreen-hint',
          className: 'vot-toast',
          text: byHand('Double-tap', 'Double-click') + ' an empty part of the page to leave full screen.',
          durationMs: 4000,
          ariaLive: 'polite',
        });
        onHintShownRef.current(count + 1);
      }
    };

    document.addEventListener('pointerdown', onPointerDown, true);
    document.addEventListener('pointerup', onPointerUp, true);
    return () => {
      document.removeEventListener('pointerdown', onPointerDown, true);
      document.removeEventListener('pointerup', onPointerUp, true);
    };
  }, [active, enabled, hintCountRef, onHintShownRef]);
}
