// @ts-check
/** Put one of the app's own data files on the page (src/data/*.js, each of which sets a global): the letters' citations,
 *  the related verses, a translation. tools/check-apk-assets.js reads the file's name from the call.
 *  @param {string} src @param {() => void} onload @param {() => void} onerror */
export function addScript(src, onload, onerror) {
  const script = document.createElement('script');
  script.src = src;
  script.async = true;
  // One cut short on its way, or a sign-in page sent in its place, loads as well. The browser tells of its error first.
  let broken = false;
  const hear = (/** @type {ErrorEvent} */ e) => { if (e.filename === script.src) broken = true; };
  const end = (/** @type {() => void} */ then) => { window.removeEventListener('error', hear); then(); };
  window.addEventListener('error', hear);
  script.onload = () => end(broken ? onerror : onload);
  script.onerror = () => end(onerror);
  document.head.appendChild(script);
}
