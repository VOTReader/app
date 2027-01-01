// @ts-check
/* For tests of what a tap does. A control goes by any of its words: what it shows, its label, its class, its data. So a new
   label, or a new class, alone turns no test red, and what a test then looks at is what was stored. */
import { act, fireEvent } from '@testing-library/react';
import { vi } from 'vitest';
import { modalRegistry } from '../hooks/use-modal-registry.js';
import { IDBAdapter } from '../stores/idb-adapter.js';

const CONTROLS = 'button, a, input, select, textarea, summary, [role="button"], [role^="menuitem"], [role="radio"], [role="option"], [role="switch"], [role="tab"], [role="checkbox"], [role="slider"]';
const BOXES = 'textarea, input:not([type]), input[type="text"], input[type="search"], [contenteditable="true"]';
const last = (/** @type {any[]} */ a) => a[a.length - 1];
const drawn = (/** @type {Element} */ el) => !el.closest('[inert], [hidden], [aria-hidden="true"]');

/** 3: the words are its whole name; 2: they are in it; 1: only a class or another mark on it has them. @param {any} el @param {RegExp} words */
function fit(el, words) {
  const names = [el.getAttribute('aria-label'), el.textContent, el.title, el.placeholder].map((s) => (s || '').trim()).filter(Boolean);
  if (names.some((s) => (words.exec(s) || [''])[0].length === s.length)) return 3;
  if (names.some((s) => words.test(s))) return 2;
  return words.test([el.getAttribute('class'), el.id, el.name, el.value, ...Object.values(el.dataset)].join(' ')) ? 1 : 0;
}

/** The controls these words fit best, in the order they are drawn. @param {RegExp} words @param {ParentNode} [root] @returns {any[]} */
export function controls(words, root = document.body) {
  const all = [...root.querySelectorAll(CONTROLS)].filter(drawn).map((el) => ({ el, n: fit(el, words) }));
  const best = Math.max(1, ...all.map((x) => x.n));
  return all.filter((x) => x.n === best).map((x) => x.el);
}

/** The one of them on top: what was drawn last. @param {RegExp} words @param {ParentNode} [root] @returns {any} */
export function control(words, root = document.body) {
  const found = last(controls(words, root));
  if (found) return found;
  const names = [...root.querySelectorAll(CONTROLS)].filter(drawn).map((el) => (el.getAttribute('aria-label') || el.textContent || el.className || '').trim().slice(0, 40));
  throw new Error(`no control goes by ${words}. There are: ${names.join(' | ')}`);
}

/** @param {RegExp} words @param {ParentNode} [root] */
export const tap = (words, root) => { fireEvent.click(control(words, root)); };

/** The box to write in, on top. @param {ParentNode} [root] @returns {any} */
export const box = (root = document) => last([...root.querySelectorAll(BOXES)].filter(drawn)) || null;

/** @param {string} text @param {any} [el] */
export const write = (text, el = box()) => { fireEvent.change(el, { target: { value: text } }); };

/** The phone's Back, which is Escape and a tap beside the sheet too. */
export const back = () => { act(() => { modalRegistry.peek()?.dismiss(); }); };

/** The smallest thing that holds these words and a control: a list's row. @param {RegExp} words @param {ParentNode} [root] @returns {any} */
export function row(words, root = document.body) {
  const on = last([...root.querySelectorAll('*')].filter((el) => drawn(el) && words.test(el.textContent || '') && ![...el.children].some((c) => words.test(c.textContent || ''))));
  if (!on) throw new Error(`nothing says ${words}`);
  let el = on;
  while (el.parentElement && !el.matches(CONTROLS) && !el.querySelector(CONTROLS)) el = el.parentElement;
  return el.matches(CONTROLS) && el.parentElement ? el.parentElement : el;
}

/** What was begun (a write, a promise) has landed. @param {number} [ms] */
export const settle = (ms = 0) => act(async () => { await new Promise((r) => { setTimeout(r, ms); }); });

/** The app goes to the background. */
export function hidePage() {
  Object.defineProperty(document, 'visibilityState', { value: 'hidden', configurable: true });
  act(() => { document.dispatchEvent(new Event('visibilitychange')); });
  Object.defineProperty(document, 'visibilityState', { value: 'visible', configurable: true });
}

/** The phone's database, in memory: what is stored can be read from it, and nothing is still being written when a file of
 *  tests ends. Each test takes a new one. @returns {Map<string, any>} 'store/key' and what lies there */
export function memoryDisk() {
  const disk = new Map(), at = (/** @type {any} */ s, /** @type {any} */ k) => s + '/' + k;
  vi.spyOn(IDBAdapter, 'get').mockImplementation(async (s, k) => structuredClone(disk.get(at(s, k))));
  vi.spyOn(IDBAdapter, 'put').mockImplementation(/** @type {any} */ (async (/** @type {any} */ s, /** @type {any} */ k, /** @type {any} */ v) => { disk.set(at(s, k), structuredClone(v)); }));
  vi.spyOn(IDBAdapter, 'delete').mockImplementation(/** @type {any} */ (async (/** @type {any} */ s, /** @type {any} */ k) => { disk.delete(at(s, k)); }));
  vi.spyOn(IDBAdapter, 'getAll').mockImplementation(/** @type {any} */ (async (/** @type {any} */ s) => [...disk].filter(([k]) => k.startsWith(s + '/')).map(([k, v]) => [k.slice(s.length + 1), structuredClone(v)])));
  return disk;
}
