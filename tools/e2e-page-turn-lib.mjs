/* e2e-page-turn-lib: the parts of the page-turn walk that a second runner can use (tools/e2e-page-turn.mjs drives
   headless Chrome; the phone film uses the same probe, seeds and arithmetic against Chrome on a real screen).

   ENGINE-BLIND ON PURPOSE. The probe knows a page by what is on the glass: a reading column (`.screen-scroll`), where its
   box is, and the heading it carries. It never asks for a pager's own class names, so the same walk can be pointed at
   the build before the page-turn engine (12-22) and at the one after, and say what is different. */
import http from 'node:http';
import { readFileSync, existsSync, statSync } from 'node:fs';
import { deflateSync, inflateSync, crc32 } from 'node:zlib';
import { extname, normalize, resolve } from 'node:path';

export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/* ── a tree on its own port ── */
const MIME = { '.html': 'text/html', '.js': 'application/javascript', '.css': 'text/css', '.json': 'application/json',
  '.woff2': 'font/woff2', '.woff': 'font/woff', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.png': 'image/png',
  '.svg': 'image/svg+xml', '.ico': 'image/x-icon', '.webmanifest': 'application/manifest+json', '.mjs': 'text/javascript', '.wasm': 'application/wasm' };

/** Serve an assets folder on 127.0.0.1 (port 0: the system picks one nobody else answers on). @param {string} dir @param {number} [port] */
export function serveTree(dir, port = 0) {
  const root = resolve(dir);
  const server = http.createServer((req, res) => {
    let p = decodeURIComponent((req.url || '/').split('?')[0]);
    if (p === '/') p = '/index.html';
    const file = normalize(resolve(root, '.' + p));
    if (!file.startsWith(root) || !existsSync(file) || !statSync(file).isFile()) { res.writeHead(404); res.end('not found'); return; }
    res.writeHead(200, { 'Content-Type': MIME[extname(file).toLowerCase()] || 'application/octet-stream', 'Cache-Control': 'no-store' });
    res.end(readFileSync(file));
  });
  return new Promise((r) => server.listen(port, '127.0.0.1', () => {
    const at = /** @type {import('node:net').AddressInfo} */ (server.address()).port;
    r({ server, port: at, url: `http://127.0.0.1:${at}/index.html` });
  }));
}

/* ── pictures: 8-bit PNG in and out, no image library ── */
/** @param {Buffer} buf @returns {{ w: number, h: number, d: Uint8Array }} RGBA */
export function decodePng(buf) {
  let at = 8, w = 0, h = 0, type = 6; const parts = [];
  while (at < buf.length) {
    const len = buf.readUInt32BE(at); const name = buf.toString('latin1', at + 4, at + 8); const body = buf.subarray(at + 8, at + 8 + len);
    if (name === 'IHDR') { w = body.readUInt32BE(0); h = body.readUInt32BE(4); type = body[9]; if (body[8] !== 8 || body[12]) throw new Error('png: only 8-bit, not interlaced'); }
    if (name === 'IDAT') parts.push(body);
    at += 12 + len;
  }
  const n = type === 6 ? 4 : type === 2 ? 3 : 0;
  if (!n) throw new Error('png: colour type ' + type);
  const raw = inflateSync(Buffer.concat(parts)); const stride = w * n; const out = new Uint8Array(w * h * 4);
  let prev = new Uint8Array(stride);
  for (let y = 0; y < h; y++) {
    const f = raw[y * (stride + 1)]; const row = new Uint8Array(raw.subarray(y * (stride + 1) + 1, (y + 1) * (stride + 1)));
    for (let i = 0; i < stride; i++) {
      const a = i >= n ? row[i - n] : 0, b = prev[i], c = i >= n ? prev[i - n] : 0;
      if (f === 1) row[i] += a; else if (f === 2) row[i] += b; else if (f === 3) row[i] += (a + b) >> 1;
      else if (f === 4) { const p = a + b - c, pa = Math.abs(p - a), pb = Math.abs(p - b), pc = Math.abs(p - c); row[i] += pa <= pb && pa <= pc ? a : pb <= pc ? b : c; }
    }
    for (let x = 0; x < w; x++) { const o = (y * w + x) * 4, s = x * n; out[o] = row[s]; out[o + 1] = row[s + 1]; out[o + 2] = row[s + 2]; out[o + 3] = n === 4 ? row[s + 3] : 255; }
    prev = row;
  }
  return { w, h, d: out };
}

/** @param {{ w: number, h: number, d: Uint8Array }} img @returns {Buffer} */
export function encodePng({ w, h, d }) {
  const raw = Buffer.alloc(h * (w * 3 + 1));
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const s = (y * w + x) * 4, o = y * (w * 3 + 1) + 1 + x * 3; raw[o] = d[s]; raw[o + 1] = d[s + 1]; raw[o + 2] = d[s + 2]; }
  const chunk = (name, body) => { const b = Buffer.alloc(12 + body.length); b.writeUInt32BE(body.length, 0); b.write(name, 4, 'latin1'); body.copy(b, 8); b.writeUInt32BE(crc32(b.subarray(4, 8 + body.length)), 8 + body.length); return b; };
  const head = Buffer.alloc(13); head.writeUInt32BE(w, 0); head.writeUInt32BE(h, 4); head[8] = 8; head[9] = 2;
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', head), chunk('IDAT', deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]);
}

/**
 * How two pictures differ inside a box: the share of pixels that are not the same, the mean difference (0-255), and the
 * box around what differs. `ax`/`bx` shift the columns read from each (a page part-way through its slide).
 * @param {{ w: number, h: number, d: Uint8Array }} a @param {{ w: number, h: number, d: Uint8Array }} b
 * @param {{ x: number, y: number, w: number, h: number }} box @param {{ ax?: number, bx?: number, step?: number, skip?: { x: number, y: number, w: number, h: number }[], tol?: number, loose?: boolean }} [o]
 *   loose: a pixel counts as the same when it lies between b's own pixels beside it (a page drawn between two pixels mid-slide)
 */
export function diff(a, b, box, o = {}) {
  const { ax = 0, bx = 0, step = 1, skip = [], tol = 0, loose = false } = o;
  let n = 0, bad = 0, sum = 0, x0 = 1e9, y0 = 1e9, x1 = -1, y1 = -1;
  for (let y = Math.max(0, box.y); y < Math.min(a.h, b.h, box.y + box.h); y += step) {
    for (let x = box.x; x < box.x + box.w; x += step) {
      const xa = x + ax, xb = x + bx;
      if (xa < 0 || xb < 0 || xa >= a.w || xb >= b.w) continue;
      if (skip.some((s) => y >= s.y && y < s.y + s.h && ((xa >= s.x && xa < s.x + s.w) || (xb >= s.x && xb < s.x + s.w)))) continue;   // over either picture
      const i = (y * a.w + xa) * 4, j = (y * b.w + xb) * 4;
      let m = Math.max(Math.abs(a.d[i] - b.d[j]), Math.abs(a.d[i + 1] - b.d[j + 1]), Math.abs(a.d[i + 2] - b.d[j + 2]));
      if (loose && m > tol && xb > 0 && xb < b.w - 1) { m = 0; for (let c = 0; c < 3; c++) { const p = b.d[j - 4 + c], q = b.d[j + c], r = b.d[j + 4 + c], v = a.d[i + c]; m = Math.max(m, Math.min(p, q, r) - v, v - Math.max(p, q, r)); } }
      n++; sum += m;
      if (m > tol) { bad++; if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
    }
  }
  return { n, bad, pct: n ? +(100 * bad / n).toFixed(3) : 0, mad: n ? +(sum / n).toFixed(3) : 0, box: bad ? { x: x0, y: y0, w: x1 - x0 + 1, h: y1 - y0 + 1 } : null };
}

/* ── the probe: runs inside the page ── */
export function probe() {
  const w = /** @type {any} */ (window);
  if (w.__pt) return;
  const OFF = '.tabs-overview-layer, .tab-bg-draw, .tab-snap, .tab-snap-page';
  const columns = () => [...document.querySelectorAll('.screen-scroll')].filter((c) => !c.closest(OFF) && c.getClientRects().length);
  /* a page's name on the glass: the small line over its heading, and the heading */
  const nameOf = (c) => { const h = c.querySelector('h1'); const e = c.querySelector('.hero-eyebrow'); const t = (n) => (n ? n.textContent.replace(/\s+/g, ' ').trim() : ''); return h ? (e ? t(e) + ' | ' : '') + t(h) : ''; };
  const live = () => { const at = document.elementFromPoint(innerWidth / 2, innerHeight * 0.55); return at ? at.closest('.screen-scroll') : null; };
  const ids = new WeakMap(); let nextId = 1;
  const idOf = (n) => { if (!ids.has(n)) ids.set(n, nextId++); return ids.get(n); };
  const wall = () => performance.timeOrigin + performance.now();
  /* the nodes that make a page the page: its column, heading, first words, last card */
  const parts = (c) => { const keyed = c.querySelectorAll('[data-hl-key]'); const cards = c.querySelectorAll('.bottom-nav-card'); return { column: idOf(c), heading: idOf(c.querySelector('h1') || c), first: keyed.length ? idOf(keyed[0]) : 0, last: keyed.length ? idOf(keyed[keyed.length - 1]) : 0, card: cards.length ? idOf(cards[cards.length - 1]) : 0 }; };
  const path = (n) => { if (!n) return '?'; if (n.nodeType === 3) return '#text<' + path(n.parentElement); const c = typeof n.className === 'string' ? n.className.trim().split(/\s+/).slice(0, 3).join('.') : ''; return n.tagName.toLowerCase() + (n.id ? '#' + n.id : '') + (c ? '.' + c : ''); };
  let rec = null;
  w.__pt = {
    live: () => { const c = live(); return c ? { name: nameOf(c), parts: parts(c), top: Math.round(c.scrollTop), max: Math.round(c.scrollHeight - c.clientHeight) } : null; },
    pages: () => columns().map((c) => ({ name: nameOf(c), x: +c.getBoundingClientRect().left.toFixed(2), live: c === live(), parts: parts(c), top: Math.round(c.scrollTop), empty: !c.querySelector('[data-hl-key]') })),
    /* the box pages slide in, and what is drawn over it that is not the page (mini player, pill, toast) */
    box: () => { const c = live(); if (!c) return null; const r = c.getBoundingClientRect(); return { x: Math.round(r.left), y: Math.round(r.top), w: Math.round(r.width), h: Math.round(r.height) }; },
    over: () => { const c = live(); const r = c ? c.getBoundingClientRect() : null; const out = []; if (!r) return out;
      for (const el of document.querySelectorAll('body *')) { if (el.closest('.screen-layout')) continue; const cs = getComputedStyle(el); if (cs.position !== 'fixed' || cs.visibility === 'hidden' || +cs.opacity === 0) continue; const b = el.getBoundingClientRect(); if (b.width < 2 || b.height < 2 || b.bottom <= r.top || b.top >= r.bottom || b.width * b.height > 0.5 * r.width * r.height) continue; const g = cs.boxShadow === 'none' ? 0 : 28;   // its shadow falls on the page
        out.push({ x: Math.floor(b.left) - g, y: Math.floor(b.top) - g, w: Math.ceil(b.width) + 1 + 2 * g, h: Math.ceil(b.height) + 1 + 2 * g, c: path(el) }); }
      return out; },
    start: () => {
      const s = rec = { samples: [], muts: [], shifts: [], tasks: [], on: true };
      const icons = () => [...document.querySelectorAll('.screen-layout .top-nav button')].filter((b) => !b.closest(OFF) && b.getClientRects().length).map((b) => Math.round(b.getBoundingClientRect().left)).join(' ');
      const tick = () => { if (!s.on) return; s.samples.push({ t: wall(), bar: icons(), p: columns().map((c) => { const r = c.getBoundingClientRect(); return { id: idOf(c), n: nameOf(c), x: +r.left.toFixed(2), y: Math.round(c.scrollTop) }; }) }); requestAnimationFrame(tick); };
      requestAnimationFrame(tick);
      s.mo = new MutationObserver((ms) => { const t = wall(); for (const m of ms) { if (s.muts.length > 6000) return; const el = m.target.nodeType === 1 ? m.target : m.target.parentElement; if (!el || el.closest('.audio-bar, .audio-manager-sheet, script, style')) continue;
        const was = m.type === 'attributes' ? m.oldValue : null, now = m.type === 'attributes' ? m.target.getAttribute(m.attributeName) : null; if (m.type === 'attributes' && was === now) continue;
        s.muts.push({ t, k: m.type, at: path(m.target), a: m.attributeName || undefined, was: was == null ? undefined : String(was).slice(0, 90), now: now == null ? undefined : String(now).slice(0, 90), add: [...m.addedNodes].map(path).slice(0, 4), rem: [...m.removedNodes].map(path).slice(0, 4), inPage: !!el.closest('.screen-scroll') }); } });
      s.mo.observe(document.body, { subtree: true, childList: true, attributes: true, attributeOldValue: true, characterData: true });
      const po = (type, fn) => { try { const o = new PerformanceObserver((l) => l.getEntries().forEach(fn)); o.observe({ type }); return o; } catch (_e) { return null; } };
      s.po = [po('layout-shift', (e) => s.shifts.push({ t: performance.timeOrigin + e.startTime, v: +e.value.toFixed(4), at: (e.sources || []).map((x) => path(x.node)).slice(0, 3) })),
        po('longtask', (e) => s.tasks.push({ t: performance.timeOrigin + e.startTime, ms: Math.round(e.duration) }))];
    },
    stop: () => { const s = rec; rec = null; if (!s) return null; s.on = false; s.mo.disconnect(); s.po.forEach((o) => o && o.disconnect()); return { samples: s.samples, muts: s.muts, shifts: s.shifts, tasks: s.tasks }; },
    /* bring a control to the middle of its own column and say where it is, for a real finger to press */
    find: (src, sel) => { const re = new RegExp(src, 'i'); const all = [...document.querySelectorAll(sel || 'button, a, [role="button"]')].filter((b) => b.getClientRects().length && !b.closest('[inert]') && !b.disabled && re.test((b.getAttribute('aria-label') || '') + ' ' + b.textContent)); const b = all[all.length - 1]; if (!b) return null; b.scrollIntoView({ block: 'center', behavior: 'instant' }); const r = b.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2, w: r.width, words: b.textContent.replace(/\s+/g, ' ').trim().slice(0, 80) }; },
  };
}

/* ── seeds, through the app's own stores ── */
/** The first-run flags, so a fresh profile opens where it is told. */
export function seenEverything() {
  const w = /** @type {any} */ (window);
  for (const n of ['AboutSeenFlagStore', 'WelcomedFlagStore', 'TourDoneFlagStore', 'AnnHintDismissedFlagStore', 'GardenWarningFlagStore']) { const s = w[n]; if (s && typeof s.set === 'function') s.set(true); else if (s && typeof s.mark === 'function') s.mark(); }
}

/**
 * Put the reader on a page, with these settings, the way an import does: hold the app's own writes, replace the saved
 * state through its store, reload. @param {{ nav: any, settings?: any, theme?: string, places?: any }} s  (runs in the page)
 */
export async function putReader(s) {
  const w = /** @type {any} */ (window);
  const cur = w.StateStore.get() || {};
  const tab = { ...((cur.tabs && cur.tabs[0]) || {}), screen: 'home', bookId: null, chapterNum: null, letterId: null, studyId: null, studyChapterId: null, surpriseAnchor: null, fromLetterStack: [], navOrigin: null, fromSearch: false, fromSurprise: false, scrollPositions: s.places || {}, ...s.nav };
  w.__freezePersistState(true);
  w.StateStore.set({ ...cur, tabs: [tab], activeTabIdx: 0, theme: s.theme || 'dark', settings: { ...(cur.settings || {}), fontScale: '1', autoScroll: false, arrowLayout: 'off', ...(s.settings || {}) } });
  await w.StateStore.whenSaved();
  try { sessionStorage.clear(); } catch (_e) { /* nothing kept there */ }
}

/** A highlight, an underlined note, a bookmark and a link on the first blocks of a page. @param {{ keys: string[], text: string[] }} s */
export async function markPage(s) {
  const w = /** @type {any} */ (window); const now = Date.now();
  const add = (i, id, kind, color) => { const text = s.text[i]; w.AnnotationStore.add(s.keys[i], { id, groupId: id, kind, color, start: 0, end: text.length, text, created: now, updated: now }); };
  add(0, 'pt-hl', 'highlight', 'yellow'); add(1, 'pt-note', 'note', 'green');
  w.NoteStore.set('pt-note', { body: 'Kept from the page-turn walk.', keys: [s.keys[1]] });
  w.BookmarkStore.add({ id: 'pt-bkm', hlKey: s.keys[2], label: 'Page-turn walk', created: now, updated: now });
  await Promise.all(['AnnotationStore', 'NoteStore', 'BookmarkStore'].map((n) => w[n].whenSaved()));
}

/* ── the arithmetic of one turn ── */
/**
 * Read a turn out of the probe's samples: when the page named `to` came to rest, and where it was seen on its way.
 * @param {{ t: number, p: { id: number, n: string, x: number }[] }[]} samples @param {RegExp} to
 */
export function readTurn(samples, to) {
  const at = samples.map((s) => { const c = s.p.filter((p) => to.test(p.n)).sort((a, b) => Math.abs(a.x) - Math.abs(b.x))[0]; return c ? { t: s.t, x: c.x, id: c.id } : { t: s.t, x: null, id: 0 }; });
  let land = -1;
  for (let i = at.length - 1; i >= 0 && at[i].x !== null && Math.abs(at[i].x) < 0.05; i--) land = i;
  if (land < 0) return { landed: false, landAt: null, steps: 0, ids: [], first: null };
  // the slide: every place it was drawn at between its parked spot and rest
  const parked = at[0].x; const path = [];
  for (let i = 0; i < land; i++) if (at[i].x !== null && at[i].x !== parked && Math.abs(at[i].x) >= 0.5) path.push(at[i]);
  const ids = [...new Set(at.slice(Math.max(0, land - 1)).map((a) => a.id).filter(Boolean))];
  return { landed: true, landAt: at[land].t, steps: new Set(path.map((p) => Math.round(p.x))).size, path, ids, first: path.length ? path[0].t : at[land].t };
}

/** Where a page `b` (at rest) stands in a frame `a` taken mid-slide: the shift that matches best between two bounds. */
export function shiftOf(a, b, box, from = -box.w + 24, to = box.w - 24) {
  let best = { x: 0, mad: Infinity };
  const band = { x: box.x, y: box.y + 40, w: box.w, h: Math.min(560, box.h - 60) };
  for (let x = Math.max(-box.w + 24, Math.floor(from)); x <= Math.min(box.w - 24, Math.ceil(to)); x++) {
    const part = x >= 0 ? { ...band, x: box.x + x, w: box.w - x } : { ...band, w: box.w + x };
    const r = diff(a, b, part, { bx: x >= 0 ? -x : -x, step: 3 });
    if (r.n > 200 && r.mad < best.mad) best = { x, mad: r.mad };
  }
  return best;
}
