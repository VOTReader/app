/**
 * tools/floor-shim.js - the app's browser floor, emulated (pipeline-8, 2026-12-02).
 *
 * The build targets chrome108 (esbuild --target), which lowers SYNTAX but not the runtime library: a call to a
 * built-in Chrome shipped later (Array.prototype.toSorted is 110, Object.groupBy 117, Set.prototype.union 122)
 * builds clean, passes every test on a current Chrome and throws on a reader's older one. tsc's ES2020 lib catches
 * some of it in typed code; nothing caught web APIs or untyped receivers (the audit's 24 probes).
 *
 * smoke-ci.js's floor leg removes everything below BEFORE the app's first script runs and walks the app again; any
 * page error, console error or crashed screen fails it. Feature-detected code (typeof x === 'function' ? ...) takes
 * its fallback there, as it would on the floor. Not covered: syntax (esbuild lowers it), CSS, and Safari's floor.
 *
 * Add a line when Chrome ships something the app might reach for. Each entry is `path` (Owner.prototype.name or
 * Owner.name; `TypedArray` is %TypedArray%) and the Chrome version that shipped it.
 */

export const FLOOR_CHROME = 108;

/** @type {Array<[string, number]>} */
export const NEWER_THAN_FLOOR = [
  ['Array.prototype.toSorted', 110], ['Array.prototype.toReversed', 110], ['Array.prototype.toSpliced', 110],
  ['Array.prototype.with', 110],
  ['TypedArray.prototype.toSorted', 110], ['TypedArray.prototype.toReversed', 110], ['TypedArray.prototype.with', 110],
  ['String.prototype.isWellFormed', 111], ['String.prototype.toWellFormed', 111],
  ['ArrayBuffer.prototype.resize', 111], ['ArrayBuffer.prototype.transfer', 114],
  ['Object.groupBy', 117], ['Map.groupBy', 117],
  ['Promise.withResolvers', 119],
  ['Array.fromAsync', 121],
  ['Set.prototype.union', 122], ['Set.prototype.intersection', 122], ['Set.prototype.difference', 122],
  ['Set.prototype.symmetricDifference', 122], ['Set.prototype.isSubsetOf', 122], ['Set.prototype.isSupersetOf', 122],
  ['Set.prototype.isDisjointFrom', 122],
  ['Iterator', 122],
  ['Promise.try', 128], ['RegExp.escape', 136],
  ['URL.canParse', 120], ['URL.parse', 126],
  ['AbortSignal.any', 116],
  ['Document.prototype.startViewTransition', 111],
  ['Document.prototype.caretPositionFromPoint', 128],
  ['HTMLElement.prototype.showPopover', 114], ['HTMLElement.prototype.hidePopover', 114],
  ['HTMLElement.prototype.togglePopover', 114],
  ['Element.prototype.setHTMLUnsafe', 124],
  ['CloseWatcher', 126],
  ['Scheduler.prototype.yield', 129],
];

/**
 * Runs IN THE PAGE (puppeteer evaluateOnNewDocument): removes each path that is there and records what it removed
 * on window.__floorGone. A property that will not delete is shadowed with undefined.
 * @param {string[]} paths
 */
export function applyFloorShim(paths) {
  const g = /** @type {any} */ (globalThis);
  const gone = [];
  for (const path of paths) {
    const parts = path.split('.');
    const name = parts.pop();
    let owner = !parts.length ? g : parts[0] === 'TypedArray' ? Object.getPrototypeOf(Uint8Array) : g[parts[0]];
    for (const p of parts.slice(1)) owner = owner ? owner[p] : undefined;
    if (!owner || !(name in owner)) continue;
    try { delete owner[name]; } catch (_e) { /* not configurable: shadowed below */ }
    if (name in owner && owner[name] !== undefined) {
      try { Object.defineProperty(owner, name, { value: undefined, configurable: true, writable: true }); } catch (_e) { continue; }
    }
    gone.push(path);
  }
  g.__floorGone = gone;
}
