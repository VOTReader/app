// @ts-check
/* The <audio> a recording plays in.
   Safari has to be told what a recording is. GitHub calls every file application/octet-stream, and Safari, asked by
   `src`, fetches the whole recording and refuses it (code 4); asked by a <source> that names the type, it plays. So in
   Safari `src` is such a <source>, and the player goes on as with any <audio>. */

import { _needsTap } from './core.js';

const GITHUB = 'https://github.com/';

/** @returns {HTMLAudioElement} */
export function newAudio() {
  const el = new Audio();
  if (_needsTap()) _nameType(el);
  return el;
}

/** @param {HTMLAudioElement} el */
function _nameType(el) {
  const proto = Object.getPrototypeOf(el), removeAttribute = el.removeAttribute;
  const plain = (/** @type {string} */ url) => { Reflect.set(proto, 'src', url, el); };
  /** @type {HTMLSourceElement | null} */
  let source = null;
  const drop = () => { if (source) source.remove(); source = null; };
  el.removeAttribute = (name) => { if (name === 'src') drop(); removeAttribute.call(el, name); };
  Object.defineProperty(el, 'src', {
    get: () => (source ? source.src : Reflect.get(proto, 'src', el)),
    set: (url) => {
      drop();
      if (!String(url).startsWith(GITHUB)) { plain(url); return; }
      removeAttribute.call(el, 'src');
      const s = source = document.createElement('source');
      s.type = 'audio/mpeg';
      s.src = url;
      // It does not come. Only asked by `src` does the element itself say so (its `error`, and an 'error' to hear).
      s.addEventListener('error', () => {
        if (source !== s) return;
        const on = !el.paused;
        drop();
        plain(url);
        if (on) el.play().catch(() => {});
      });
      el.appendChild(s);
      el.load();
    },
  });
}
