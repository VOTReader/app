/* walk-look: what would look wrong to a reader on the page in front of him.

   installLook runs IN THE PAGE (walk-kit.mjs hands it to evaluateOnNewDocument) and leaves window.__look:

     fit()       nothing is cut, broken, squeezed, laid over something else, or out of a finger's reach
     colours()   all that is written can be read on what lies behind it, in the theme that is on
     words()     nothing says "official", "undefined" or the like

   Each gives a list of sentences, empty when all is well. They are rules, not a list of what is known: no name, class or
   wording of the app is in them, so a page that changes asks nothing here. What is looked at is the topmost layer (a sheet, a
   menu) when one is open, else the whole page, also what lies below the fold. */
export function installLook() {
  const DARK = 0.06, PX = 2;   // a pixel or two over the edge is how a face is drawn, not a cut
  const styles = new Map();
  /** The computed style, asked for once a look. @param {Element} e @returns {CSSStyleDeclaration} */
  const css = (e) => { let s = styles.get(e); if (!s) styles.set(e, (s = getComputedStyle(e))); return s; };
  const box = (/** @type {Element} */ e) => e.getBoundingClientRect();
  const say = (/** @type {string} */ s, n = 44) => { const t = s.trim().replace(/\s+/g, ' '); return t.length > n ? t.slice(0, n - 1) + '…' : t; };
  const nameOf = (/** @type {Element} */ e) => '“' + (say(e.getAttribute('aria-label') || e.textContent || /** @type {any} */ (e).value || '') || e.tagName.toLowerCase()) + '”';
  const kindOf = (/** @type {Element} */ e) => { const c = e.getAttribute('class') || ''; return e.tagName.toLowerCase() + (c.trim() ? '.' + c.trim().split(/\s+/).slice(0, 3).join('.') : ''); };
  const CONTROLS = 'button,[role=button],a[href],input,select,textarea,[role=switch],[role=menuitem],[role=tab]';
  const LAYERS = '[role=dialog],[role=alertdialog],[role=menu]';

  /** Kept for a screen reader or the keyboard alone: in a box of a pixel, or cut out of sight. @param {Element} e */
  const unseen = (e) => {
    for (let p = /** @type {HTMLElement | null} */ (/** @type {any} */ (e)); p && p !== document.body; p = p.parentElement) {
      if (p.offsetWidth === undefined) continue;   // drawn shapes have none
      if (p.offsetWidth <= 2 && p.offsetHeight <= 2 && css(p).overflowX !== 'visible') return true;
      if (/inset\((50|100)%\)|rect\(0px, 0px, 0px, 0px\)/.test(css(p).clipPath + css(p).clip)) return true;
    }
    return false;
  };
  const drawn = (/** @type {Element} */ e) => e.checkVisibility({ checkOpacity: true, checkVisibilityCSS: true }) && !e.closest('[inert],[aria-hidden=true]');
  const onGlass = (/** @type {DOMRect} */ r) => r.width > 1 && r.height > 1 && r.right > 1 && r.left < innerWidth - 1 && r.bottom > 1 && r.top < innerHeight - 1;
  /** The layers that are open, the topmost last. */
  const layers = () => [...document.querySelectorAll(LAYERS)].filter((e) => drawn(e) && onGlass(box(e)) && !unseen(e));
  const top = () => { const l = layers(); return l.length ? l[l.length - 1] : null; };
  const root = () => top() || document.body;

  const scrollsDown = (/** @type {Element} */ p) => /auto|scroll/.test(css(p).overflowY) && p.scrollHeight > p.clientHeight + 1;
  /** A line of things that is pushed sideways by design: one line, and no way down to speak of (touch areas stand out a little); or a box
      that moves them itself under a finger (the covers of a song's versions). @param {Element} p */
  const strip = (p) => { const s = css(p); return s.overflow === 'hidden' && s.touchAction === 'pan-y' || /auto|scroll/.test(s.overflowX) && p.scrollWidth > p.clientWidth + 1 && p.scrollHeight <= p.clientHeight + 12; };
  /** Every box above e, the nearest first, as far as the one that is fixed to the glass. @param {Element} e */
  const above = (e) => { const out = []; for (let p = css(e).position === 'fixed' ? null : e.parentElement; p; p = p.parentElement) { out.push(p); if (css(p).position === 'fixed') break; } return out; };
  const inStrip = (/** @type {Element} */ e) => above(e).some(strip);
  /** Drawn on its side (the Scripture Web on a phone held upright): left and right are not its own. */
  const turned = (/** @type {Element} */ e) => { for (let p = /** @type {Element | null} */ (e); p; p = p.parentElement) { const m = /^matrix\(([^)]+)/.exec(css(p).transform); if (m && Math.abs(+m[1].split(',')[1]) > 0.5) return true; } return false; };
  /** What a reader can get to see of e: cut by every box that hides, not by one he can push. `now`: what he sees of it as it stands.
      @param {Element} e @param {DOMRect} [r] @param {boolean} [now] */
  const shown = (e, r = box(e), now = false) => {
    let { left, top: up, right, bottom } = r, pushed = false;
    for (const p of above(e)) {
      const s = css(p), q = box(p);
      if (s.overflowX !== 'visible' && (now || !strip(p))) { left = Math.max(left, q.left); right = Math.min(right, q.right); }
      pushed = pushed || scrollsDown(p);   // what he can push into sight is not hidden by the boxes around
      if (s.overflowY !== 'visible' && !pushed) { up = Math.max(up, q.top); bottom = Math.min(bottom, q.bottom); }
    }
    return { left, top: up, right, bottom, width: Math.max(0, right - left), height: Math.max(0, bottom - up) };
  };
  /** How far e takes a finger: its box and what its ::before and ::after add to it. @param {Element} e @param {DOMRect} r */
  const touch = (e, r) => {
    let { left, right, top: up, bottom } = r;
    for (const k of ['::before', '::after']) {
      const s = getComputedStyle(e, k); if (s.content === 'none' || s.position !== 'absolute' || s.pointerEvents === 'none' || css(e).position === 'static') continue;
      left = Math.min(left, r.left + (parseFloat(s.left) || 0)); right = Math.max(right, r.right - (parseFloat(s.right) || 0));
      up = Math.min(up, r.top + (parseFloat(s.top) || 0)); bottom = Math.max(bottom, r.bottom - (parseFloat(s.bottom) || 0));
    }
    return { width: right - left, height: bottom - up };
  };
  /** The box e moves with: two things in the same one keep their places to each other. @param {Element} e */
  const carrier = (e) => above(e).find((p) => scrollsDown(p) || /fixed|sticky/.test(css(p).position)) || document.body;

  /** Everything written that a reader can see: its element, its text and the boxes of its lines. */
  const writing = () => {
    const out = [], w = document.createTreeWalker(root(), NodeFilter.SHOW_TEXT);
    /** @type {Map<Element, any>} */ const by = new Map();
    for (let n = w.nextNode(); n; n = w.nextNode()) {
      const e = n.parentElement;
      if (!e || !/\S/.test(n.nodeValue || '')) continue;
      let it = by.get(e);
      if (it === undefined) {
        const ok = !e.closest('script,style,noscript,svg,option') && drawn(e) && box(e).width > 1 && !unseen(e);
        by.set(e, (it = ok ? { e, nodes: [], lines: [] } : null));
        if (it) out.push(it);
      }
      if (!it) continue;
      it.nodes.push(n);
      const rg = document.createRange(); rg.selectNodeContents(n);
      for (const q of rg.getClientRects()) if (q.width > 0.5 && q.height > 0.5) it.lines.push(q);
    }
    return out.filter((it) => it.lines.length && it.lines.some((/** @type {DOMRect} */ q) => q.right > 0 && q.left < innerWidth * 1.5) && shown(it.e).width > 1 && shown(it.e).height > 1);
  };

  /** At large text the browser parts a word as long as the line at a syllable, with a hyphen: no fault of ours. Nor is a word of the
      reading that is wider than its whole line and begins with a capital: Chrome parts none of those. @param {Element} e @param {string} word */
  const parts = (e, word) => {
    if (css(e).hyphens !== 'auto') return false;
    const d = document.createElement('span'), rg = document.createRange(); d.style.cssText = 'position:absolute;width:0;white-space:normal;overflow-wrap:normal'; d.textContent = word; e.append(d);
    rg.selectNodeContents(/** @type {Node} */ (d.firstChild)); const many = rg.getClientRects().length > 1;
    d.style.cssText = 'position:absolute;white-space:nowrap'; const wide = d.getBoundingClientRect().width; d.remove();
    const line = [e, ...above(e)].find((p) => css(p).display !== 'inline');
    return many || (!!line && !!e.closest('p, .verse, .letter-body, .vot-note-excerpt, .inline-vot-excerpt, .note-card-words') && /^[^a-z]*[A-Z]/.test(word) && wide > line.clientWidth);
  };

  const fit = () => {
    styles.clear();
    /** @type {string[]} */ const bad = [];
    const W = innerWidth, H = innerHeight, here = root(), texts = writing();
    const wide = document.documentElement.scrollWidth - W;
    if (wide > 1) bad.push(`the whole page can be pushed ${wide} px sideways`);

    for (const { e, nodes, lines } of texts) {
      const s = css(e), block = /^inline/.test(s.display) && e.parentElement ? e.parentElement : e, b = css(block);
      // shortened on purpose (…, or so many lines): all well as long as most of it is there
      const dots = b.textOverflow === 'ellipsis' && b.overflowX !== 'visible' ? block.scrollWidth - block.clientWidth : 0;
      const clamp = b.webkitLineClamp && b.webkitLineClamp !== 'none' ? block.scrollHeight - block.clientHeight : 0;
      if (dots > 1 || clamp > parseFloat(b.fontSize) / 2) {
        if (dots > block.clientWidth / 2 || (clamp > block.clientHeight / 2 && block.clientWidth < 4 * parseFloat(b.fontSize))) bad.push(`${kindOf(block)} shows too little of ${nameOf(block)}`);
        continue;
      }
      for (const n of nodes) {
        const split = !/\w[?/]\w+[=/]|\w\.\w+\.\w|\w\.(com|org|net|io)\b|https?:|[a-z][A-Z]\w*[a-z][A-Z]/.test(n.data) && [...n.data.matchAll(/[^\s\u00ad\u200b\u2014\u2013/-]+/g)].find((m) => {
          if (m[0].length < 2 || m[0].length > 15) return false;   // longer is no word but a name run together (a channel's), and has nowhere else to break
          const rg = document.createRange(); rg.setStart(n, m.index); rg.setEnd(n, m.index + m[0].length);
          const q = [...rg.getClientRects()].filter((r) => r.width > 0.5);
          return q.length > 1 && q.some((r) => r.top >= q[0].bottom - 1) && !parts(e, m[0]);
        });
        if (split) { bad.push(`${kindOf(e)} breaks the word “${split[0]}” over two lines`); break; }
      }
      if (inStrip(e) || turned(e)) continue;
      const right = Math.max(...lines.map((/** @type {DOMRect} */ q) => q.right)), left = Math.min(...lines.map((/** @type {DOMRect} */ q) => q.left)), low = Math.max(...lines.map((/** @type {DOMRect} */ q) => q.bottom));
      if (right > W + PX || left < -PX) { bad.push(`${nameOf(e)} runs off the ${right > W ? 'right' : 'left'} of the screen (${kindOf(e)})`); continue; }
      let pushed = false, seen = lines;
      const cut = [block, ...above(block)].find((p) => {
        const q = box(p), o = css(p); pushed = pushed || scrollsDown(p);
        if (o.overflowX !== 'visible' && !strip(p) && right > q.right + PX) return true;
        if (pushed || o.overflowY === 'visible') return false;
        seen = seen.filter((/** @type {DOMRect} */ l) => l.top < q.bottom - PX);   // what is folded away whole is no cut
        return seen.some((/** @type {DOMRect} */ l) => l.bottom > q.bottom + parseFloat(s.fontSize) / 3);
      });
      if (cut) { bad.push(`${nameOf(e)} is cut off by ${kindOf(cut)}`); continue; }
      const button = e.closest('button,[role=button],a[href]');
      if (button && !/^inline$/.test(css(button).display)) { const q = box(button); if (right > q.right + PX || left < q.left - PX || low > q.bottom + parseFloat(s.fontSize) / 3) bad.push(`${nameOf(e)} stands out of its button (${kindOf(button)})`); }
    }

    const controls = [...here.querySelectorAll(CONTROLS)].filter((e) => drawn(e) && !(/** @type {any} */ (e).disabled) && box(e).width > 0 && !unseen(e))
      .flatMap((e) => (css(e).display === 'inline' ? [...e.getClientRects()] : [box(e)]).map((q) => ({ e, r: shown(e, q), now: shown(e, q, true), on: carrier(e) }))).filter(({ r }) => r.width > 1 && r.height > 1 && r.right > 0 && r.left < W);
    for (const { e } of controls) {
      const r = box(e);
      if (r.right > W + PX && !inStrip(e) && !turned(e)) bad.push(`the button ${nameOf(e)} runs off the screen`);
      if (Math.min(r.width, r.height) < 23.5 && css(e).display !== 'inline' && !e.closest('label') && !e.parentElement?.closest(CONTROLS)) {
        const t = touch(e, r); let wide = t.width, high = t.height;
        // or it reaches further by another way: ask the glass, where it is on it
        const x = (r.left + r.right) / 2, y = (r.top + r.bottom) / 2, hits = (/** @type {number} */ a, /** @type {number} */ b) => { const h = document.elementFromPoint(a, b); return !!h && (h === e || e.contains(h)); };
        const reach = (/** @type {number} */ dx, /** @type {number} */ dy) => { let n = 0; while (n < 24 && hits(x + dx * (n + 1), y + dy * (n + 1))) n++; return n; };
        if (wide < 23.5) wide = Math.max(wide, reach(-1, 0) + reach(1, 0));
        if (high < 23.5) high = Math.max(high, reach(0, -1) + reach(0, 1));
        if (Math.min(wide, high) < 23) bad.push(`the button ${nameOf(e)} is too small for a finger: ${Math.round(wide)} × ${Math.round(high)} (${kindOf(e)})`);
      }
    }
    // Two buttons one over the other. One that stands wholly in a bigger one of its own part (a card's ✕, a field's clear) is meant.
    const bare = (/** @type {Element} */ e) => !(e.textContent || '').trim() && !/** @type {any} */ (e).value && !e.querySelector('svg,img,canvas') && !/** @type {any} */ (e).placeholder;
    const takes = (/** @type {any} */ b, /** @type {any} */ a) => { const x = (a.r.left + a.r.right) / 2, y = (a.r.top + a.r.bottom) / 2, h = x > 0 && x < W && y > 0 && y < H ? document.elementFromPoint(x, y) : null; return !!h && b.e.contains(h) && !a.e.contains(h); };
    const meant = (/** @type {any} */ a, /** @type {any} */ b) => {
      if (bare(a.e) || bare(b.e)) return !takes(a, b) && !takes(b, a);   // a place to touch and nothing to see: each of the two still has its own
      const [s, g] = a.r.width * a.r.height <= b.r.width * b.r.height ? [a, b] : [b, a], up = s.e.parentElement, OVER = 12;
      if ((g.e.textContent || '').trim() && !(up && (up.contains(g.e) || (up.parentElement && up.parentElement.contains(g.e))))) return false;   // one without words is a whole card's
      if (s.r.left < g.r.left - OVER || s.r.top < g.r.top - OVER || s.r.right > g.r.right + OVER || s.r.bottom > g.r.bottom + OVER) return false;
      const x = (s.r.left + s.r.right) / 2, y = (s.r.top + s.r.bottom) / 2, hit = x > 0 && x < W && y > 0 && y < H ? document.elementFromPoint(x, y) : null;
      return !hit || hit === s.e || s.e.contains(hit) || !g.e.contains(hit);
    };
    const inOrder = controls.slice().sort((a, b) => a.r.top - b.r.top);
    for (let i = 0; i < inOrder.length; i++) for (let j = i + 1; j < inOrder.length && inOrder[j].r.top < inOrder[i].r.bottom - 6; j++) {
      const a = { ...inOrder[i], r: inOrder[i].now }, b = { ...inOrder[j], r: inOrder[j].now };
      if (a.on !== b.on || a.e.contains(b.e) || b.e.contains(a.e)) continue;   // (the same one too: two lines of a link)
      const near = css(a.e).display === 'inline' && css(b.e).display === 'inline' ? Math.max(6, parseFloat(css(a.e).fontSize) / 4) : 6;   // two links on two lines: the font's own box is taller than its line
      if (Math.min(a.r.right, b.r.right) - Math.max(a.r.left, b.r.left) > 6 && Math.min(a.r.bottom, b.r.bottom) - b.r.top > near && !meant(a, b)) bad.push(`the buttons ${nameOf(a.e)} and ${nameOf(b.e)} lie on each other`);
    }
    // What is fixed to the glass must be on it, or in a box that can bring it there.
    for (const { e, r } of controls) {
      const fixed = [e, ...above(e)].some((p) => css(p).position === 'fixed');
      if (!fixed) continue;
      const h = Math.min(r.height, 24);
      if (r.top >= -1 && r.top + h <= H + 1) continue;
      const can = above(e).some((p) => {
        if (!scrollsDown(p)) return false;
        const q = box(p), c = box(e).top - q.top + p.scrollTop, a = Math.max(0, q.top) - q.top, z = Math.min(H, q.bottom) - q.top;
        return z - a >= h && Math.max(0, c + h - z) <= Math.min(p.scrollHeight - p.clientHeight, c - a) + 1;
      });
      if (!can) bad.push(`nothing brings the button ${nameOf(e)} onto the screen`);
    }
    return [...new Set(bad)];
  };

  /* ── colours ─────────────────────────────────────────────────────────────────────────────────────── */
  const parse = (/** @type {string} */ s) => {
    const m = /rgba?\(([^)]+)\)/.exec(s || '');
    if (m) { const p = m[1].split(/[\s,/]+/).filter(Boolean).map(parseFloat); return { r: p[0], g: p[1], b: p[2], a: p.length > 3 ? p[3] : 1 }; }
    const k = /color\(srgb ([^)]+)\)/.exec(s || '');
    if (k) { const p = k[1].split(/[\s/]+/).filter(Boolean).map(parseFloat); return { r: p[0] * 255, g: p[1] * 255, b: p[2] * 255, a: p.length > 3 ? p[3] : 1 }; }
    return null;
  };
  const all = (/** @type {string} */ s) => (s.match(/rgba?\([^)]+\)|color\(srgb [^)]+\)/g) || []).map(parse).filter(Boolean);
  const lin = (/** @type {number} */ v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; };
  const lum = (/** @type {any} */ c) => 0.2126 * lin(c.r) + 0.7152 * lin(c.g) + 0.0722 * lin(c.b);
  const ratio = (/** @type {any} */ a, /** @type {any} */ b) => { const x = lum(a), y = lum(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); };
  const over = (/** @type {any} */ t, /** @type {any} */ u) => {
    const a = t.a + u.a * (1 - t.a); if (a <= 0) return { r: 0, g: 0, b: 0, a: 0 };
    const mix = (/** @type {string} */ k) => (t[k] * t.a + u[k] * u.a * (1 - t.a)) / a;
    return { r: mix('r'), g: mix('g'), b: mix('b'), a };
  };
  const hex = (/** @type {any} */ c) => '#' + [c.r, c.g, c.b].map((v) => Math.round(v).toString(16).padStart(2, '0')).join('');
  const faded = (/** @type {Element} */ e) => { let o = 1; for (let n = /** @type {Element | null} */ (e); n; n = n.parentElement) o *= parseFloat(css(n).opacity); return o; };
  const PICTURE = /^(IMG|CANVAS|VIDEO|PICTURE)$/;
  /** What lies behind e: every colour its ground can have there (the stops of a gradient are several), or null over a picture, or when
      it is covered. What is on the glass is asked of the glass; what is not yet, of the boxes it stands in.
      @param {Element} e @param {any} r a line of it */
  const grounds = (e, r) => {
    const x = Math.max(1, Math.min(innerWidth - 2, r.left + Math.min(r.width / 2, 6))), y = r.top + r.height / 2;
    /** @type {Element[]} */ let pile = [];
    if (y > 0 && y < innerHeight) {
      const st = document.elementsFromPoint(x, y), i = st.indexOf(e);
      if (i >= 0) {
        for (const n of st.slice(0, i)) { if (n.contains(e) || e.contains(n)) continue; const c = parse(css(n).backgroundColor); if (PICTURE.test(n.tagName) || (c && c.a * faded(n) > 0.25)) return null; }
        pile = st.slice(i);
      }
    }
    if (!pile.length) for (let n = /** @type {Element | null} */ (e); n; n = n.parentElement) pile.push(n);
    let sofar = [{ r: 0, g: 0, b: 0, a: 0 }];
    for (const n of pile) {
      if (PICTURE.test(n.tagName)) return null;
      const s = css(n), o = faded(n);
      if (s.backgroundImage && s.backgroundImage !== 'none') {
        if (/url\(/.test(s.backgroundImage) && !/\.svg|image\/svg/.test(s.backgroundImage)) return null;
        const stops = all(s.backgroundImage).map((c) => ({ ...c, a: /** @type {any} */ (c).a * o }));
        if (stops.length) sofar = sofar.flatMap((g) => stops.map((c) => over(g, c)));
      }
      const c = parse(s.backgroundColor);
      if (c && c.a > 0) sofar = sofar.map((g) => over(g, { ...c, a: c.a * o }));
      if (sofar.every((g) => g.a >= 0.99)) break;
    }
    return sofar.map((g) => over(g, { r: 255, g: 255, b: 255, a: 1 }));
  };
  /** @type {Set<string>} kinds of writing already judged in this walk: same classes, same colours, same ground */
  const judged = new Set();
  /** In both themes, one after the other. @param {number} [scale] how much bigger than standard the text is drawn: what is large only by that is not large */
  const colours = (scale = 1) => {
    /** @type {string[]} */ const bad = [];
    const was = document.body.classList.contains('light'), quick = document.createElement('style');
    quick.textContent = '*,*::before,*::after{transition:none!important}'; document.head.append(quick);
    /** @type {Map<Element, string>} the dark slabs of the dark theme */ const slabs = new Map();
    for (const light of [false, true]) {
      document.body.classList.toggle('light', light); styles.clear();
      const judge = (/** @type {Element} */ e, /** @type {any} */ ink, /** @type {any} */ r, /** @type {number} */ need, /** @type {string} */ what) => {
        if (!ink || e.closest(':disabled,[aria-disabled=true]')) return;
        const g = grounds(e, r); if (!g) return;
        const key = [light, kindOf(e), e.parentElement && kindOf(e.parentElement), hex(ink), ink.a, need, ...g.map(hex)].join('|');
        if (judged.has(key)) return;
        const a = ink.a * faded(e), worst = g.map((b) => ({ b, q: ratio(over({ ...ink, a }, b), b) })).sort((p, q) => p.q - q.q)[0];
        if (worst.q >= need - 0.02) { judged.add(key); return; }
        bad.push(`${what} is hard to see: ${hex(over({ ...ink, a }, worst.b))} on ${hex(worst.b)}, ${worst.q.toFixed(1)} of ${need} (${kindOf(e)}, ${light ? 'light' : 'dark'})`);
      };
      for (const { e, lines } of writing()) {
        const s = css(e); if (s.webkitBackgroundClip === 'text') continue;
        const size = parseFloat(s.fontSize) / scale, large = size >= 24 || (parseInt(s.fontWeight, 10) >= 700 && size >= 18.66), t = (e.textContent || '').trim();
        judge(e, parse(s.webkitTextFillColor || s.color), lines[0], large || /^[^\p{L}\p{N}]$/u.test(t) ? 3 : 4.5, nameOf(e));
      }
      for (const e of root().querySelectorAll('input,textarea')) {
        const f = /** @type {HTMLInputElement} */ (e); if (!f.placeholder || f.value || !drawn(e)) continue;
        judge(e, parse(getComputedStyle(e, '::placeholder').color), box(e), 4.5, `the hint “${say(f.placeholder)}”`);
      }
      for (const e of root().querySelectorAll('svg')) {
        const r = box(e); if (r.width < 10 || r.width > 48 || r.height > 48 || !drawn(e) || unseen(e) || shown(e).width < 1) continue;
        const line = e.querySelector('path,circle,rect,line,polyline,polygon,ellipse') || e, s = css(line);
        const ink = parse(s.stroke !== 'none' && parseFloat(s.strokeWidth) > 0 ? s.stroke : s.fill), of = e.closest(CONTROLS);
        judge(e, ink, r, 3, `the drawing on ${of ? nameOf(of) : kindOf(/** @type {Element} */ (e.parentElement))}`);
      }
      // No brown ground in the dark (Corbin 12-22: "No brown slabs or tints anywhere"), and no slab of the dark left on the light page;
      // only where a picture or the map of the Scripture Web fills the glass, the room stays dark on purpose.
      const here = root(), room = [...document.querySelectorAll('canvas,img,video')].some((e) => { const r = box(e); return e.checkVisibility() && r.width * r.height > innerWidth * innerHeight * 0.3; });
      for (const e of light ? slabs.keys() : [here, ...here.querySelectorAll('*')]) {
        if (PICTURE.test(e.tagName) || e.closest('svg') || !drawn(e)) continue;
        const r = box(e); if (r.width < 80 || r.height < 24) continue;   // a swatch, a switch or a count is no slab
        const s = css(e);
        if (light) { if (!room && s.backgroundColor === slabs.get(e)) bad.push(`a dark slab on the light page: ${kindOf(e)} ${nameOf(e)}`); continue; }
        const c = parse(s.backgroundColor); if (c && c.a > 0.5 && lum(c) < DARK) slabs.set(e, s.backgroundColor);
        const brown = s.display !== 'inline' && [c, ...(s.backgroundImage === 'none' ? [] : all(s.backgroundImage))].find((k) => { if (!k) return false; const a = k.a * faded(e); return a > 0.03 && (k.r - k.b) * a > 5 && k.r * a > 8 && k.r * a < 130; });
        if (brown && !judged.has('brown' + kindOf(e))) { judged.add('brown' + kindOf(e)); bad.push(`a brown ground: ${kindOf(e)} ${hex(brown)} ${nameOf(e)}`); }
      }
    }
    document.body.classList.toggle('light', was); void document.body.offsetWidth; quick.remove(); styles.clear();
    return [...new Set(bad)];
  };

  const words = () => {
    const bad = [], t = /** @type {HTMLElement} */ (root()).innerText || '';
    const odd = /\bundefined\b|\bNaN\b|\[object \w+\]|Invalid Date/.exec(t + ' ' + document.title);
    if (odd) bad.push(`it says “${odd[0]}”: ${say(t.slice(Math.max(0, odd.index - 30), odd.index + 30), 70)}`);
    // the app never calls itself official, nor says that it is not; the texts' own words stay as they are
    const own = '.ans-reading,.letter-para,script,style,noscript,template', claims = (/** @type {string | null} */ v) => !!v && /\bofficial(ly)?\b/i.test(v);
    if (claims(document.title)) bad.push(`the title says “${say(document.title)}”`);
    const w = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    for (let n = w.nextNode(); n; n = w.nextNode()) if (claims(n.textContent) && !n.parentElement?.closest(own)) bad.push(`it says “official”: ${say(n.textContent || '', 90)}`);
    for (const e of document.body.querySelectorAll('[aria-label],[title],[alt],[placeholder],[aria-description]')) {
      if (!e.closest(own)) for (const a of ['aria-label', 'title', 'alt', 'placeholder', 'aria-description']) if (claims(e.getAttribute(a))) bad.push(`${a} says “official”: ${say(e.getAttribute(a) || '', 90)}`);
    }
    return bad;
  };

  /** @type {any} */ (window).__look = { fit, colours, words, layers, top, root, drawn, unseen, onGlass, nameOf, kindOf, strip, shown, css, styles, CONTROLS };
}
