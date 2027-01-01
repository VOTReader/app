/* Which sheets are open, and the one on top. In bundle-b.

   THE CONTRACT: Escape has ONE listener, the app's (use-android-back.js). A sheet never listens itself, or one press
   would close two; it registers { id, dismiss }, and Escape and Back call peek().dismiss() and do nothing else.

   - The order of the Map is the order on the screen: the last registered is on top. Registering an id again moves it
   there.
   - A component that can be there more than once at a time (ConfirmStrip) MUST make its id with React.useId(): with a
   shared one, the first to go would take the others out.
   - StrictMode mounts twice: still one entry for each id.
   - `beside`: it stands beside the page and covers nothing (the open player at a computer). isAnyOpen, openIds and peek
   leave it out, so the page goes on and Back is the page's; beside() names it for Escape.

   `modalRegistry`: register, unregister, dismiss(id), isAnyOpen, openIds, peek, beside, subscribe (after each change;
   returns the unsubscribe), _reset (tests only).
   `useModalRegistry({ id, dismiss, active = true, beside = false })`: registered while mounted and active. */

import { useRefMirror } from './use-ref-mirror.js';

/** @typedef {{ id: string, dismiss: (how?: string) => void, beside?: boolean }} Entry */
/** @type {Map<string, Entry>} */
const _registry = new Map();
/** Those over the page, or those beside it. @param {boolean} [beside] @returns {Entry[]} */
const _those = (beside = false) => Array.from(_registry.values()).filter((e) => !!e.beside === beside);
/** @type {Set<() => void>} */
const _watchers = new Set();
function _changed() {
  for (const cb of Array.from(_watchers)) {
    try { cb(); } catch (e) { console.warn('[modal-registry] watcher threw', e); }
  }
}

/** For the Escape listener and for code outside React; a component uses the hook below. */
export const modalRegistry = {
  /**
   * Add it, or move it to the top. Wrong input is ignored, for a sheet must still open.
   * @param {Entry} entry
   * @returns {void}
   */
  register(entry) {
    if (!entry || !entry.id || typeof entry.dismiss !== 'function') return;
    // Deleted first, so that it lands at the END of the order.
    _registry.delete(entry.id);
    _registry.set(entry.id, entry);
    _changed();
  },

  /**
   * Remove a modal from the registry. Idempotent — unregistering an
   * unknown id is a no-op.
   *
   * @param {string} id
   * @returns {void}
   */
  unregister(id) {
    if (!id) return;
    if (_registry.delete(id)) _changed();
  },

  /**
   * One by its id, wherever it stands (the tour closes the listening screen so).
   * @param {string} id
   * @param {string} [how]  passed to the modal's dismiss, as the dispatcher passes 'back' / 'escape'
   * @returns {boolean} true when that modal was open and was asked to close
   */
  dismiss(id, how) {
    const entry = id ? _registry.get(id) : undefined;
    if (!entry) return false;
    entry.dismiss(how);
    return true;
  },

  /**
   * @returns {boolean} true iff at least one modal is currently registered.
   */
  isAnyOpen() {
    return _those().length > 0;
  },

  /**
   * @returns {string[]} all registered IDs in insertion order (first = oldest,
   *                     last = topmost). Useful for debug output.
   */
  openIds() {
    return _those().map((e) => e.id);
  },

  /** @returns {Entry | null} the last registered: the one on top */
  peek() {
    return _those().pop() || null;
  },

  /** @returns {Entry | null} what stands beside the page */
  beside() {
    return _those(true).pop() || null;
  },

  /**
   * Hear every change to the set of open modals.
   *
   * @param {() => void} cb
   * @returns {() => void} unsubscribe
   */
  subscribe(cb) {
    if (typeof cb !== 'function') return () => {};
    _watchers.add(cb);
    return () => { _watchers.delete(cb); };
  },

  /**
   * TEST-ONLY: the registry outlives a test's components.
   * @returns {void}
   */
  _reset() {
    _registry.clear();
  },
};

/**
 * Registers a sheet while it is mounted and `active`. `dismiss` may be an inline arrow: it is read when it is called
 * (useRefMirror).
 * @param {{
 * id: string,
 * dismiss: (how?: string) => void,
 * active?: boolean,
 * beside?: boolean
 * }} args
 * id      — globally-unique registry key. Components with multiple
 * potentially-concurrent instances MUST derive this from
 * React.useId() (e.g. `'confirm-strip:' + useId`). Shared
 * literals across instances cause one unmount to deregister
 * all instances.
 * dismiss — callback the dispatcher invokes on Escape when this
 * entry is the topmost. Typically the same function the
 * modal's onCancel / onClose / × button calls.
 * active  — defaults to true. Set false when the hook is called
 * unconditionally but the modal is currently hidden (e.g.
 * SelectionToolbar's `visible` internal state).
 * beside  — it stands beside the page and covers nothing.
 * @returns {void}
 */
export function useModalRegistry({ id, dismiss, active = true, beside = false }) {
  // So that a new arrow at each render does not register again and change the order.
  const dismissRef = useRefMirror(dismiss);
  React.useEffect(() => {
    if (!active) return undefined;
    if (!id) return undefined;
    modalRegistry.register({
      id, beside,
      // `how` (additive, 2026-11-03): 'back' from the system Back (Android's, the browser's),
      // 'escape' from the Escape key; a modal that only closes ignores it
      dismiss: (/** @type {string | undefined} */ how) => {
        const fn = dismissRef.current;
        if (typeof fn === 'function') fn(how);
      },
    });
    return () => modalRegistry.unregister(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- dismiss is intentionally read via dismissRef (useRefMirror) at dispatch time, not effect-attach time. Including it in deps would re-register the entry on every parent render whenever the consumer passes an inline arrow, disturbing insertion order (= z-order) and producing register/unregister churn. dismissRef itself is a stable ref-object identity per React invariant. See file header §"useModalRegistry".
  }, [id, active, beside]);
}
