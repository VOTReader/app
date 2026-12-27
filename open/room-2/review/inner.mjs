/* What goes on inside a page, for comparing two copies: which ears are on what, which timers are asked for, what is written, which files are asked for,
   where the focus went, what went into the history, which of the app's own events were sent. inject(): before the page's own scripts. */
export const inject = () => {
  const I = window.__I = { timers: new Map(), writes: [], focus: [], hist: [], sent: new Map(), media: new Set(), seen: new Map(), calls: [], io: new Map() };
  const cls = (e) => { const c = typeof e.className === 'string' ? e.className : (e.getAttribute && e.getAttribute('class')) || ''; return c.trim().split(/\s+/).slice(0, 2).join('.'); };
  const who = (t) => (t === window ? 'window' : t === document ? 'document' : t === document.documentElement ? 'html' : t === document.body ? 'body' : t === window.visualViewport ? 'visualViewport' : t && t.tagName ? t.tagName.toLowerCase() + (t.id && !/^:|\d/.test(t.id) ? '#' + t.id : '') + (cls(t) ? '.' + cls(t) : '') : (t && t.constructor && t.constructor.name) || '?');
  const ears = new Map(); // target -> Map(type|capture -> Map(listener -> how))
  const ael = EventTarget.prototype.addEventListener, rel = EventTarget.prototype.removeEventListener;
  const cap = (o) => (typeof o === 'boolean' ? o : !!(o && o.capture));
  EventTarget.prototype.addEventListener = function (type, l, o) {
    const t = this || window;
    if (l) {
      let m = ears.get(t); if (!m) ears.set(t, m = new Map());
      const k = type + '|' + (cap(o) ? 'capture' : ''); let ls = m.get(k); if (!ls) m.set(k, ls = new Map());
      if (!ls.has(l)) {
        ls.set(l, (o && typeof o === 'object' ? (o.passive === true ? ' passive' : o.passive === false ? ' active' : '') + (o.once ? ' once' : '') : ''));
        const drop = () => { ls.delete(l); };
        if (o && typeof o === 'object' && o.once) ael.call(t, type, drop, { once: true, capture: cap(o) });
        if (o && typeof o === 'object' && o.signal) ael.call(o.signal, 'abort', drop, { once: true });
      }
    }
    return ael.call(t, type, l, o);
  };
  EventTarget.prototype.removeEventListener = function (type, l, o) { const m = ears.get(this || window), ls = m && m.get(type + '|' + (cap(o) ? 'capture' : '')); if (ls) ls.delete(l); return rel.call(this || window, type, l, o); };
  const up = (m, k) => m.set(k, (m.get(k) || 0) + 1);
  const st = window.setTimeout, si = window.setInterval;
  window.setTimeout = function (f, ms, ...a) { up(I.timers, 'after ' + Math.round(Number(ms) || 0)); return st.call(window, f, ms, ...a); };
  window.setInterval = function (f, ms, ...a) { up(I.timers, 'every ' + Math.round(Number(ms) || 0)); return si.call(window, f, ms, ...a); };
  const area = (s) => { try { return s === window.localStorage ? 'ls ' : 'ss '; } catch (_e) { return '? '; } };
  const own = (k) => /^__/.test(k);
  for (const f of ['setItem', 'removeItem']) { const was = Storage.prototype[f]; Storage.prototype[f] = function (k, ...a) { if (!own(String(k))) I.writes.push(area(this) + (f === 'setItem' ? 'set ' : 'remove ') + k); return was.call(this, k, ...a); }; }
  for (const f of ['put', 'add', 'delete', 'clear']) { const was = IDBObjectStore.prototype[f]; IDBObjectStore.prototype[f] = function (...a) { I.writes.push('idb ' + f + ' ' + this.name + (f === 'put' && a[1] !== undefined ? ' ' + String(a[1]).slice(0, 30) : f === 'delete' ? ' ' + String(a[0]).slice(0, 30) : '')); return was.apply(this, a); }; }
  ael.call(document, 'focusin', (e) => { const t = e.target; I.focus.push(who(t) + ' "' + String((t.getAttribute && t.getAttribute('aria-label')) || t.textContent || '').trim().replace(/\s+/g, ' ').slice(0, 40) + '"'); }, true);
  for (const f of ['pushState', 'replaceState']) { const was = History.prototype[f]; History.prototype[f] = function (s, t, u) { I.hist.push(f.slice(0, 4) + ' ' + String(u === undefined ? '' : u).replace(/^.*127\.0\.0\.1:\d+/, '').slice(0, 80) + ' ' + JSON.stringify(s || null).replace(/"t?m[a-z0-9]{10,14}"/g, '"TAB"').slice(0, 200)); return was.call(this, s, t, u); }; }
  const de = EventTarget.prototype.dispatchEvent; EventTarget.prototype.dispatchEvent = function (e) { try { if (e && (e instanceof CustomEvent || /^vot/.test(e.type)) && !/^__/.test(e.type)) up(I.sent, who(this) + ' ' + e.type); } catch (_e) { /* */ } return de.call(this, e); };
  const mm = window.matchMedia; if (mm) window.matchMedia = function (q) { I.media.add(String(q)); return mm.call(window, q); };
  for (const n of ['IntersectionObserver', 'ResizeObserver', 'MutationObserver']) { const P = window[n] && window[n].prototype; if (!P) continue; const was = P.observe; P.observe = function (t, ...a) { up(I.io, n + ' ' + who(t)); return was.call(this, t, ...a); }; }
  const siv = Element.prototype.scrollIntoView; Element.prototype.scrollIntoView = function (...a) { I.calls.push('scrollIntoView ' + who(this) + ' ' + JSON.stringify(a[0] === undefined ? null : a[0])); return siv.apply(this, a); };
  /** what there is now, and what happened since the last time asked */
  window.__inner = () => {
    const E = new Map();
    for (const [t, m] of ears) { if (t && t.nodeType === 1 && !t.isConnected) continue; for (const [k, ls] of m) for (const how of ls.values()) up(E, who(t) + ' ' + k.replace('|', ' ') + how); }
    const flat = (m) => [...m].map(([k, n]) => k + (n > 1 ? ' x' + n : '')).sort();
    const r = { ears: flat(E), timers: [...I.timers.keys()].sort(), writes: I.writes, focus: I.focus, hist: I.hist, sent: flat(I.sent), media: [...I.media].sort(), calls: I.calls, io: flat(I.io) };
    I.timers = new Map(); I.writes = []; I.focus = []; I.hist = []; I.sent = new Map(); I.calls = []; I.io = new Map();
    return r;
  };
};
const count = (l) => { const m = new Map(); for (const x of l) m.set(x, (m.get(x) || 0) + 1); return m; };
/** lines only in one of two lists, with how many times more */
export const only = (a, b) => { const A = count(a), B = count(b), o = []; for (const [k, n] of A) if (n > (B.get(k) || 0)) o.push('- ' + k + (n - (B.get(k) || 0) > 1 ? ' (' + n + ' against ' + (B.get(k) || 0) + ')' : B.get(k) ? ' (' + n + ' against ' + B.get(k) + ')' : '')); for (const [k, n] of B) if (n > (A.get(k) || 0)) o.push('+ ' + k + (A.get(k) ? ' (' + n + ' against ' + A.get(k) + ')' : '')); return o; };
/** what differs between two __inner() answers, as lines */
export const differ = (a, b, what = ['ears', 'timers', 'writes', 'focus', 'hist', 'sent', 'media', 'calls', 'io', 'asked']) => what.flatMap((w) => { const x = a[w] || [], y = b[w] || []; const o = only(x, y); if (!o.length && ['focus', 'hist'].includes(w) && x.join('|') !== y.join('|')) return [w + ': the same, in another order']; return o.map((l) => w + ' ' + l); });
