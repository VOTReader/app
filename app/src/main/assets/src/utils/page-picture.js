/* ═══════════════════════════════════════════════════════════════════════
   page-picture — the whole screen a tab was left on, as its card's picture
   ═══════════════════════════════════════════════════════════════════════
   Bundled into dist/bundle-d.js (lane tabs, 2026-12-22; it replaces
   utils/tab-snap.js, TABS1).

   WHAT CORBIN ASKED (11-11 and 12-21): pictures that are "high quality,
   identical, instant, not taking too much space on disk", then "the tab
   screenshots could use some improvement as well". A card showed a blank
   grey band and a quarter of the reading column under it: no top bar, no
   tab bar, cut in mid line.

   HOW. A picture is still the page's own markup, laid out again by the
   app's own stylesheet and scaled down, so the text is real text (sharp at
   any size, in the reader's fonts and today's theme) and one costs some
   20 KB. What is new:
     - it is the WHOLE SCREEN, every bar included, taken by what is on the
       glass: an element inside the viewport is copied, one outside leaves an
       empty box of its size. No screen, pager or bar is known by name here,
       so a page built another way is pictured all the same;
     - it is drawn as a small DOCUMENT OF ITS OWN, a shadow root with its own
       <html> and <body>. The bars are styled by classes on <body> that belong
       to one page (nav-tabbed, tabbar-on), and forty rules ask what the body
       :has(). Drawn in the live document, a chapter's card took the bars of
       whatever page was open behind the switcher. Inside its own document it
       keeps its own, nothing outside can find it by a query (so ids and
       annotation keys stay as they are), and it can restyle nothing;
     - the reader's own settings (theme, text size, font) are read when it is
       DRAWN, so every card follows them with nothing taken again.

   The place: a scroller keeps its scrollTop, and the first block that starts
   on screen is its anchor: the copy is scrolled until that block sits exactly
   where it sat live, whatever the empty boxes above it came to.

   A DRAWING that keeps no frame once it is shown (the Scripture Web's WebGL
   canvas) is asked for one: `vot-picture` goes out on the document in the same
   task, right before the page is read (askForFrames).

   PROOF: tools/e2e-tabs-true.mjs draws the picture at full size over the live
   page and compares the two, pixel by pixel, on two dozen pages.
   ═══════════════════════════════════════════════════════════════════════ */

/** Shape version of a kept picture. 1 was tab-snap's: the reading column alone. */
export const PICTURE_VERSION = 2;

/** CSS px copied past the edges of the screen. */
const PAD = 40;
/** A block with this many elements or fewer is copied whole. */
const SMALL = 40;
/** This many blocks in a row off the screen become one. */
const RUN = 6;

/**
 * Body classes that belong to the page on show, kept with its picture. Every other class is the reader's (theme,
 * arrows, hidden buttons) or the app's (the player is open) and is read when the picture is drawn.
 */
const PAGE_CLASSES = ['nav-tabbed', 'tabbar-on', 'autoscroll-on', 'autoscroll-running'];
/** Classes of a passing moment: no picture shows it. */
const PASSING = ['scroll-restoring', 'sel-dragging', 'kb-up'];

/**
 * Never in a picture: what runs, plays or loads (lw-data-24.11: and what acts on a whole page), and what floats over a
 * page without being part of it: dialogs and their scrims, toasts, the switcher itself.
 */
const DROP = new Set(['SCRIPT', 'IFRAME', 'OBJECT', 'EMBED', 'AUDIO', 'VIDEO', 'SOURCE', 'TRACK', 'NOSCRIPT', 'TEMPLATE', 'DIALOG',
  'STYLE', 'LINK', 'META', 'BASE', 'ANIMATE', 'SET', 'ANIMATETRANSFORM', 'ANIMATEMOTION', 'DISCARD', 'FOREIGNOBJECT']);
const OVER = '[role="dialog"],[role="alertdialog"],[role="menu"],[role="status"],[aria-modal="true"],.vot-toast,.sel-toolbar,.select-sheet-backdrop,.tab-switcher,.tab-stage,.page-picture';
/** Bars that belong to the app and not to the page: drawn as they are now (drawPicture's `bars`), never as they were. */
export const APP_BARS = '.audio-bar,.sh-banner';

/** @param {Element} el */
const dropped = (el) => DROP.has(el.tagName.toUpperCase());
const BLOCK = /^(block|flex|grid|list-item|flow-root|inline-flex|inline-grid|inline-block)$/;

const ADDRESSES = new Set(['href', 'src', 'xlink:href', 'action', 'formaction']);
/** An address that runs something. A URL is read without its control characters and spaces, so they go first; a picture's
 *  own src may be data:. @param {string} name @param {string} value */
function runs(name, value) {
  // eslint-disable-next-line no-control-regex
  const v = value.replace(/[\u0000-\u0020]+/g, '');
  return /^(?:javascript|vbscript):/i.test(v) || (name !== 'src' && /^data:/i.test(v));
}

/** Take off an element what a copy must not carry: handlers and script addresses. @param {Element} el */
function scrub(el) {
  const at = el.attributes;
  for (let i = at.length - 1; i >= 0; i--) {
    const n = at[i].name.toLowerCase();
    if (n.startsWith('on') || n === 'autofocus' || (ADDRESSES.has(n) && runs(n, at[i].value))) el.removeAttribute(at[i].name);
  }
}

/** The element alone, with no children. @param {Element} el */
function shell(el) { const c = /** @type {Element} */ (el.cloneNode(false)); scrub(c); return c; }

/** What the markup does not say, carried from the live element to its copy. @param {any} live @param {any} copy */
function carry(live, copy) {
  if (live.style && live.style.clipPath) copy.style.clipPath = '';   // a page cut off under a verse's sheet (SelectionToolbar), itself left out
  if (live.scrollTop) copy.setAttribute('data-pic-y', String(live.scrollTop));
  if (live.scrollLeft) copy.setAttribute('data-pic-x', String(live.scrollLeft));
  const tag = live.tagName;
  if (tag === 'INPUT') {
    if (live.type === 'checkbox' || live.type === 'radio') copy.toggleAttribute('checked', live.checked); else copy.setAttribute('value', live.value);
  } else if (tag === 'TEXTAREA') copy.textContent = live.value;
  else if (tag === 'OPTION') copy.toggleAttribute('selected', live.selected);
  else if (tag === 'IMG') {
    copy.setAttribute('loading', 'eager'); copy.setAttribute('decoding', 'sync');
    // a photo from the reader's own journal is a blob address that dies with its page
    if (/^blob:/.test(live.currentSrc || live.src)) { const c = still(live, live.clientWidth, live.clientHeight); if (c) copy.setAttribute('src', asImage(c, 0.8)); }
  } else if (tag === 'CANVAS') {
    const c = still(live, live.clientWidth, live.clientHeight);
    if (c) { copy.width = c.width; copy.height = c.height; const g = copy.getContext('2d'); if (g) g.drawImage(c, 0, 0); }
  }
}

/** A drawing or photo as a bitmap at one and a quarter px a CSS px. @param {any} src @param {number} w @param {number} h */
function still(src, w, h) {
  if (!(w > 0) || !(h > 0)) return null;
  try {
    const c = document.createElement('canvas'); c.width = Math.round(w * 1.25); c.height = Math.round(h * 1.25);
    const g = c.getContext('2d'); if (!g) return null;
    g.drawImage(src, 0, 0, c.width, c.height);
    return c;
  } catch (_e) { return null; }
}

let noWebp = false;
/** A bitmap as the address of a small image. Safari writes no WebP and hands back a PNG, some twenty times the size for a
 *  photo: there a bitmap with no clear pixel is written as JPEG. @param {HTMLCanvasElement} c @param {number} q */
function asImage(c, q) {
  if (!noWebp) { const u = c.toDataURL('image/webp', q); noWebp = u.startsWith('data:image/png'); if (!noWebp) return u; }
  return c.toDataURL(opaque(c) ? 'image/jpeg' : 'image/png', q);
}

/** @param {HTMLCanvasElement} c */
function opaque(c) {
  const d = c.getContext('2d')?.getImageData(0, 0, c.width, c.height).data;
  if (!d) return false;
  for (let i = 3; i < d.length; i += 4) if (d[i] < 255) return false;
  return true;
}

/** An element and everything in it. @param {Element} el */
function whole(el) {
  const copy = /** @type {Element} */ (el.cloneNode(true));
  const a = el.getElementsByTagName('*'); const b = copy.getElementsByTagName('*');
  const n = Math.min(a.length, b.length);
  scrub(copy); carry(el, copy);
  /** @type {Element[]} */ const out = [];
  for (let i = 0; i < n; i++) { if (dropped(b[i])) out.push(b[i]); else { scrub(b[i]); carry(a[i], b[i]); } }
  for (const e of out) e.remove();
  return copy;
}

/** An empty box of an element's size in its place (same tag and classes, so its neighbours' rules still hold).
 * @param {Element} el @param {DOMRect} r */
function empty(el, r) {
  const c = shell(el);
  c.setAttribute('style', `box-sizing:border-box!important;width:${r.width}px!important;height:${r.height}px!important;min-width:0!important;max-width:none!important;min-height:0!important;max-height:none!important;flex:none!important;padding:0!important;border-width:0!important;overflow:hidden!important;visibility:hidden!important`);
  return c;
}

/** @typedef {{ t: number, b: number, l: number, r: number }} Band the glass, and a little around it */
/** Is it wholly to one side of the glass? A page beside the one being read touches the edge and shows nothing. @param {DOMRect} r @param {Band} band */
const aside = (r, band) => r.width > 0 && (r.right <= band.l + 1.5 || r.left >= band.r - 1.5);
/** Does a box off the glass hold something that is on it? The reader's strip does (ui/pager): it stands a page to the left for
 *  every page turned, and the page being read is its child. @param {Element} el @param {CSSStyleDeclaration} cs @param {Band} band */
function reachesIn(el, cs, band) {
  if (cs.overflowX !== 'visible' || cs.overflowY !== 'visible') return false;
  for (const c of el.children) { const r = c.getBoundingClientRect(); if (r.width > 0 && r.height > 0 && r.bottom >= band.t && r.top <= band.b && !aside(r, band)) return true; }
  return false;
}

/**
 * Copy what is on screen of `live`'s children into `copy`.
 * @param {Element} live @param {Element} copy @param {{ t: number, b: number, l: number, r: number }} band
 * @param {null | { top: number, found: boolean }} scroller the nearest scroller, whose anchor is still to be found
 * @param {boolean} held inside a stuck or lifted box: never the anchor, whose job is to say where the flow stood
 */
function copyChildren(live, copy, band, scroller, held) {
  /** @type {null | { side: string, first: Element, firstR: DOMRect, last: Element, lastR: DOMRect, n: number }} */
  let run = null;
  let column = /** @type {boolean | null} */ (null);
  const flush = () => {
    if (!run) return;
    const { side, first, firstR, last, lastR, n } = run;
    run = null;
    copy.appendChild(empty(first, firstR));
    if (n < 2 || side === 'below') return;   // nothing under the screen is seen: one box keeps the last row's edge rules
    if (n > 2) {
      const a = getComputedStyle(first); const z = getComputedStyle(last); const p = getComputedStyle(live);
      const gap = (parseFloat(p.rowGap) || 0) * 2;
      const sp = document.createElement('div');
      sp.setAttribute('style', `flex:none;margin:0;height:${Math.max(0, lastR.top - firstR.bottom - (parseFloat(a.marginBottom) || 0) - (parseFloat(z.marginTop) || 0) - gap)}px`);
      copy.appendChild(sp);
    }
    copy.appendChild(empty(last, lastR));
  };
  /** @type {Array<{ el: Element, r: DOMRect, side: string }>} */ let waiting = [];
  // Blocks off the screen wait: a long run of them becomes one box, a short one is kept block by block.
  const settle = () => {
    if (!waiting.length) return;
    if (column === null) { const p = getComputedStyle(live); column = p.display === 'block' || p.display === 'flow-root' || (/flex/.test(p.display) && p.flexDirection.startsWith('column')) || (/grid/.test(p.display) && !/\s/.test(p.gridTemplateColumns)); }
    if (waiting.length >= RUN && column) {
      const f = waiting[0]; const z = waiting[waiting.length - 1];
      run = { side: f.side, first: f.el, firstR: f.r, last: z.el, lastR: z.r, n: waiting.length }; flush();
    } else for (const w of waiting) copy.appendChild(empty(w.el, w.r));
    waiting = [];
  };
  for (let n = live.firstChild; n; n = n.nextSibling) {
    if (n.nodeType === 3) { if (waiting.length && !/\S/.test(n.nodeValue || '')) continue; settle(); copy.appendChild(n.cloneNode(false)); continue; }
    if (n.nodeType !== 1) continue;
    const el = /** @type {Element} */ (n);
    if (dropped(el) || el.matches(OVER) || el.matches(APP_BARS)) continue;
    const r = el.getBoundingClientRect();
    const cs = getComputedStyle(el);
    if (cs.display === 'none') { settle(); copy.appendChild(shell(el)); continue; }
    if (cs.display === 'contents') { settle(); const c = shell(el); copy.appendChild(c); copyChildren(el, c, band, scroller, held); continue; }
    const lifted = cs.position === 'absolute' || cs.position === 'fixed';
    const above = r.bottom < band.t; const below = r.top > band.b;
    if (above || below || r.right < band.l || r.left > band.r || (lifted && aside(r, band))) {
      if (lifted) { if (!reachesIn(el, cs, band)) continue; }   // it takes no room in the flow
      else if (BLOCK.test(cs.display)) {
        const side = above ? 'above' : below ? 'below' : 'beside';
        if (waiting.length && waiting[0].side !== side) settle();
        waiting.push({ el, r, side }); continue;
      }
    }
    settle();
    const stuck = held || lifted || cs.position === 'sticky';
    const anchor = !!scroller && !scroller.found && !stuck && r.height > 0 && r.top >= scroller.top - 1;
    if (anchor && scroller) scroller.found = true;
    const many = el.getElementsByTagName('*').length;
    const scrolls = many > 0 && /auto|scroll/.test(cs.overflowY) && el.scrollHeight > el.clientHeight + 1;
    let c;
    if ((many <= SMALL && !scrolls) || !BLOCK.test(cs.display)) c = whole(el);
    else {
      c = shell(el); carry(el, c);
      copyChildren(el, c, band, scrolls ? { top: r.top + el.clientTop, found: false } : scroller, scrolls ? false : stuck);
    }
    if (anchor && scroller) c.setAttribute('data-pic-at', String(Math.round((r.top - scroller.top) * 100) / 100));
    copy.appendChild(c);
  }
  settle();
}

/** The event that asks a drawing for a frame: draw one now, inside the listener. */
export const PICTURE_EVENT = 'vot-picture';
function askForFrames() {
  try { document.dispatchEvent(new Event(PICTURE_EVENT)); } catch (_e) { /* a listener's own trouble: its drawing stays as it is */ }
}

/**
 * A picture of the page in `root` (the app's #root), as it stands on the glass.
 * @param {{ root?: Element | null, classes?: DOMTokenList | null, box?: { x: number, y: number, w: number, h: number } }} [from]
 *   root, the body's class list and the glass itself, for a page drawn off screen (TabStage.jsx); the live page without them.
 * @returns {{ v: number, tree: Element, page: string[], w: number, h: number, at: number } | null}
 */
export function takePicture(from = {}) {
  if (typeof document === 'undefined') return null;
  const root = from.root || document.getElementById('root');
  if (!root) return null;
  if (!from.root) askForFrames();
  const classes = from.classes || document.body.classList;
  const g = from.box || { x: 0, y: 0, w: document.documentElement.clientWidth, h: window.innerHeight };
  const tree = shell(root);
  copyChildren(root, tree, { t: g.y - PAD, b: g.y + g.h + PAD, l: g.x - 1, r: g.x + g.w + 1 }, null, false);
  if (!tree.childElementCount) return null;
  // What the page draws straight into <body> (the auto-scroll pill, the find bar) is on the glass as much as the rest.
  if (!from.root) for (const el of document.body.children) {
    if (el === root || dropped(el) || el.matches(OVER) || el.querySelector('[aria-modal="true"]')) continue;
    const r = el.getBoundingClientRect();
    if (r.width > 0 && r.height > 0 && r.bottom > g.y && r.top < g.y + g.h && getComputedStyle(el).visibility !== 'hidden') tree.appendChild(whole(el));
  }
  return { v: PICTURE_VERSION, tree, page: PAGE_CLASSES.filter((c) => classes.contains(c)), w: g.w, h: g.h, at: Date.now() };
}

/** The picture as a row to keep: its markup (a drawing becomes an image of itself). @param {any} pic */
export function pictureRow(pic) {
  if (!pic) return null;
  if (!pic.tree) return pic;
  const t = /** @type {Element} */ (copyOf(pic.tree));
  for (const c of /** @type {HTMLCanvasElement[]} */ ([...t.querySelectorAll('canvas')])) {
    const i = document.createElement('img');
    for (const a of [...c.attributes]) if (a.name !== 'width' && a.name !== 'height') i.setAttribute(a.name, a.value);
    try { i.setAttribute('src', asImage(c, 0.82)); } catch (_e) { /* an unreadable drawing leaves its box */ }
    c.replaceWith(i);
  }
  const { tree: _tree, ...rest } = pic;
  return { ...rest, html: t.outerHTML };
}

/** A kept row read back: a well-formed picture, else null (an older build's row, or a broken one). @param {any} row */
export function readPicture(row) {
  if (!row || typeof row !== 'object' || row.v !== PICTURE_VERSION || typeof row.html !== 'string' || !row.html || !(row.w > 0) || !(row.h > 0)) return null;
  return { ...row, page: Array.isArray(row.page) ? row.page.filter((/** @type {any} */ c) => PAGE_CLASSES.includes(c)) : [] };
}

/** cloneNode leaves a canvas blank: draw each one again. @param {Element} tree */
function copyOf(tree) {
  const c = /** @type {Element} */ (tree.cloneNode(true));
  const a = tree.querySelectorAll('canvas');
  if (a.length) c.querySelectorAll('canvas').forEach((e, i) => { const g = e.getContext('2d'); if (g && a[i].width) g.drawImage(a[i], 0, 0); });
  return c;
}

/** @param {any} pic @returns {Element | null} */
function rootOf(pic) {
  if (pic.tree) return copyOf(pic.tree);
  const t = document.createElement('template');
  t.innerHTML = pic.html;
  for (const el of [...t.content.querySelectorAll('*')]) { if (dropped(el)) el.remove(); else scrub(el); }
  return t.content.firstElementChild;
}

/* ── the stylesheet inside a picture ───────────────────────────────────────────────────────────────────────────── */

/** On top of the app's own: the copy stands still, at its screen's size, and no layer of its own is made for it. `all`: a
 *  live <html> inherits from nothing, and neither may this one (a card sits in a button, in a row, in a dialog). */
const STILL = `
html{display:block;width:100%;height:100%;overflow:hidden;font-size:var(--pic-rem)!important;scroll-behavior:auto!important}
body{display:block;width:100%;height:100%;min-height:0!important;max-width:none!important;overflow:hidden!important;transition:none!important}
#root{height:100%}
.pic{all:initial;display:block;position:absolute;left:0;top:0;overflow:hidden;transform-origin:0 0;transform:scale(var(--pic-scale,1))}
.pic *,.pic *::before,.pic *::after{animation-duration:0s!important;animation-delay:0s!important;animation-iteration-count:1!important;transition:none!important;will-change:auto!important;content-visibility:visible!important;scroll-behavior:auto!important;caret-color:transparent!important}
.screen-layout{height:100%!important}
.screen-scroll{overflow:hidden!important}
`;
/** @type {{ text: string | null, name: string, sheets: CSSStyleSheet[] | null, asked: Promise<void> | null }} */
const css = { text: null, name: '', sheets: null, asked: null };

/** A short name for the stylesheet in use ('' until readyPictures has it): a picture's markup only fits the rules it was
 *  taken under, so one from an older build is drawn again. */
export const stylesName = () => css.name;
/** @param {string} t */
function nameOf(t) { let h = 0; for (let i = 0; i < t.length; i += 7) h = (h * 31 + t.charCodeAt(i)) | 0; return t.length.toString(36) + '.' + (h >>> 0).toString(36); }

/** The app's own rules, as a picture reads them: `:root` is the copy's html (same weight), fonts stay the document's.
 * @param {string} text */
export const pictureCss = (text) => text.replace(/@font-face\s*\{[^}]*\}/g, '').replace(/:root\b/g, ':is(html,._)');

/** Every rule the document has, read back from the browser: the slow way, for a tap before the text has come. */
function cssFromDocument() {
  let out = '';
  for (const s of /** @type {any} */ (document.styleSheets)) {
    try { if (s.ownerNode && s.ownerNode.id === 'custom-fonts') continue; for (const r of s.cssRules) if (!(typeof CSSFontFaceRule !== 'undefined' && r instanceof CSSFontFaceRule)) out += r.cssText + '\n'; } catch (_e) { /* not ours to read */ }
  }
  return out;
}

/** Fetch the stylesheet's text once, at a quiet moment: a picture can then be drawn in the frame that asks for it. */
export function readyPictures() {
  if (css.sheets || css.asked) return css.asked || Promise.resolve();
  const link = /** @type {HTMLLinkElement | null} */ (document.querySelector('link[rel="stylesheet"][href*="app.min.css"]'));
  css.asked = (link ? fetch(link.href).then((r) => (r.ok ? r.text() : Promise.reject(new Error(String(r.status))))) : Promise.reject(new Error('no stylesheet')))
    .then((t) => { let own = ''; document.querySelectorAll('style:not(#custom-fonts)').forEach((s) => { own += s.textContent + '\n'; }); css.text = t + '\n' + own; css.name = nameOf(t); sheets(); })
    .catch(() => { css.asked = null; });
  return css.asked;
}

/** @returns {CSSStyleSheet[]} */
function sheets() {
  if (css.sheets) return css.sheets;
  const app = new CSSStyleSheet(); app.replaceSync(pictureCss(css.text == null ? cssFromDocument() : css.text));
  const still = new CSSStyleSheet(); still.replaceSync(STILL);
  css.sheets = [app, still];
  return css.sheets;
}

/**
 * A page of its own in `host`: a shadow root with the app's stylesheet, an <html> and a <body> that carry the reader's
 * settings as they are now and the page's own classes. The caller puts the page's #root in the body.
 * @param {HTMLElement} host an empty element, `class="page-picture"`
 * @param {{ w: number, h: number, page?: string[] }} size the glass, and the page's own body classes
 */
export function openPage(host, { w, h, page = [] }) {
  const sh = host.shadowRoot || host.attachShadow({ mode: 'open' });
  if (!sh.adoptedStyleSheets.length) sh.adoptedStyleSheets = sheets();
  const doc = document.documentElement;
  const pic = document.createElement('div'); pic.className = 'pic'; pic.style.width = w + 'px'; pic.style.height = h + 'px';
  const html = document.createElement('html'); const body = document.createElement('body');
  html.className = [...doc.classList].filter((c) => !PASSING.includes(c)).join(' ');
  html.style.cssText = doc.style.cssText; html.style.setProperty('--keyboard-height', '0px');
  html.style.setProperty('--pic-rem', getComputedStyle(doc).fontSize);
  body.className = [...document.body.classList].filter((c) => !PASSING.includes(c) && !PAGE_CLASSES.includes(c)).concat(page).join(' ');
  html.appendChild(body); pic.appendChild(html);
  sh.replaceChildren(pic);
  return { pic, body };
}

/**
 * Draw a picture in `host`, scaled by the host's --pic-scale. Synchronous, so the first frame that shows the host
 * shows the page.
 * @param {HTMLElement} host an empty element, `class="page-picture"`
 * @param {any} picture
 * @param {{ bars?: Element[], count?: number }} [now] what the app shows now: its own bars (APP_BARS), and the number in the
 *   tabs button
 * @returns {boolean}
 */
export function drawPicture(host, picture, { bars = [], count = 0 } = {}) {
  const root = picture ? rootOf(picture) : null;
  if (!root) return false;
  for (const b of bars) root.appendChild(whole(b));
  if (count) countIn(root, count);
  const { pic, body } = openPage(host, picture);
  body.appendChild(root);
  // How large it stands on the glass this moment: a card may be drawn while the list around it is still moving.
  const scale = pic.getBoundingClientRect().width / picture.w || 1;
  for (const el of /** @type {HTMLElement[]} */ ([...pic.querySelectorAll('[data-pic-y],[data-pic-x]')])) {
    const x = Number(el.getAttribute('data-pic-x')); if (x) el.scrollLeft = x;
    const y = Number(el.getAttribute('data-pic-y')); if (!y) continue;
    el.scrollTop = y;
    const at = el.querySelector('[data-pic-at]');
    if (at) el.scrollTop += (at.getBoundingClientRect().top - el.getBoundingClientRect().top) / scale - el.clientTop - Number(at.getAttribute('data-pic-at'));
  }
  return true;
}

/** The number in the tab button of a picture, drawn or about to be. @param {ParentNode} root @param {number} count */
export const countIn = (root, count) => root.querySelectorAll('.tabs-nav-btn-count').forEach((e) => { if (e.textContent !== String(count)) e.textContent = String(count); });

/** The app's own bars as they stand now (the player, a notice), for drawPicture. */
export const appBars = () => (typeof document === 'undefined' ? [] : [...document.querySelectorAll('#root ' + APP_BARS.split(',').join(',#root '))].filter((e) => e.getClientRects().length > 0));
