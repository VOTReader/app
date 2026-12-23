// @ts-check
/** Put one of the app's own data files on the page (src/data/*.js, each of which sets a global): the letters' citations,
 *  the related verses, a translation. tools/check-apk-assets.js reads the file's name from the call.
 *  @param {string} src @param {() => void} onload @param {() => void} onerror */
export function addScript(src, onload, onerror) {
  const script = document.createElement('script');
  script.src = src;
  script.async = true;
  script.onload = onload;
  script.onerror = onerror;
  document.head.appendChild(script);
}
