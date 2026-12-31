/**
 * site-sync: a small MediaWiki on this machine, for proving the sync on cases the real one has not had: a letter added,
 * edited, renamed, taken away, or the site going down halfway through. It answers exactly the calls wiki.mjs makes.
 *
 *   const site = fakeWiki({ pages, redirects, html });   pages: { title: wikitext | { text, revid, ts, pageid } }
 *   const url = await site.listen();                     http://127.0.0.1:<port>/
 *   site.edit(title, text, { ts }); site.move(from, to); site.remove(title); site.failAfter(n); await site.close();
 *
 * renderWiki(text) is the page as the site renders it, for the marks and tags the letters use: enough to be the proof's
 * witness. fake-wiki.test.js holds it to a page of the site; a run over all 358 letters gave the same words, styles,
 * breaks and marks for every one of them (2026-12-22).
 */
import { createServer } from 'node:http';

const esc = (/** @type {string} */ s) => s.replace(/&(?!#?\w+;)/g, '&amp;');
const anchor = (/** @type {string} */ s) => s.replace(/<[^>]*>/g, '').trim().replace(/ /g, '_');

/** @param {string} text @returns {string} */
export function renderWiki(text) {
  let src = text.replace(/<!--[\s\S]*?-->/g, '').replace(/__[A-Z]+__/g, '').replace(/^\s*\[\[category:[^\]]*\]\]\s*$/gim, '').replace(/\[\[category:[^\]]*\]\]/gi, '');
  /** @type {string[]} */ const notes = [];
  /** @type {Map<string, number>} */ const named = new Map();
  let bare = 0;
  const inline = (/** @type {string} */ s) => esc(s)
    .replace(/\[\[([^\]|]+)(?:\|([^\]]*))?\]\]/g, (_m, page, label) => '<a href="/' + encodeURI(page.trim().replace(/ /g, '_')) + '" title="' + page.trim().replace(/"/g, '&quot;') + '">' + (label || page) + '</a>')
    .replace(/\[(https?:\/\/[^\s\]]+)\s+([^\]]+)\]/g, (_m, url, label) => '<a rel="nofollow" class="external text" href="' + url + '">' + label + '</a>')
    .replace(/\[(https?:\/\/[^\s\]]+)\s*\]/g, (_m, url) => '<a rel="nofollow" class="external autonumber" href="' + url + '">[' + (++bare) + ']</a>')
    .replace(/'''(.+?)'''/g, '<b>$1</b>').replace(/''(.+?)''/g, '<i>$1</i>');
  src = src.replace(/<ref(?:\s+name\s*=\s*"?([^">/]+)"?)?\s*(?:\/>|>([\s\S]*?)<\/ref>)/g, (_m, name, body) => {
    let n = name && named.get(name);
    if (!n) { notes.push(body || ''); n = notes.length; if (name) named.set(name, n); } else if (body) notes[n - 1] = body;
    return '<sup id="cite_ref-' + n + '" class="reference"><a href="#cite_note-' + n + '">&#91;' + n + '&#93;</a></sup>';
  });
  const foot = () => '<ol class="references">\n' + notes.map((b, i) => '<li id="cite_note-' + (i + 1) + '"><span class="mw-cite-backlink"><a href="#cite_ref-' + (i + 1) + '">↑</a></span> <span class="reference-text">' + inline(b) + '</span>\n</li>').join('\n') + '\n</ol>';
  let shown = false;
  /** @type {string[]} */ const out = [];
  let list = '', para = false;
  const end = () => { if (list) out.push('</' + list + '>'); if (para) out.push('</p>'); list = ''; para = false; };
  for (const line of src.split('\n')) {
    const h = /^(={1,6})\s*(.+?)\s*\1\s*$/.exec(line), li = /^([*#])+\s*(.*)$/.exec(line);
    if (h) { end(); out.push('<h' + h[1].length + '><span class="mw-headline" id="' + anchor(h[2]) + '">' + inline(h[2]) + '</span></h' + h[1].length + '>'); continue; }
    if (li) { const t = li[1] === '*' ? 'ul' : 'ol'; if (para) end(); if (list !== t) { end(); out.push('<' + t + '>'); list = t; } out.push('<li>' + inline(li[2]) + '</li>'); continue; }
    if (list) end();
    if (/^-{4,}\s*$/.test(line)) { end(); out.push('<hr />'); continue; }
    if (!line.trim()) { if (para) end(); continue; }
    if (!para && !/^\s*<(p|div|center|ul|ol|li|blockquote|table)\b/i.test(line) && !/<p\b/i.test(line) && !inBlock(out)) { out.push('<p>'); para = true; }
    out.push(inline(line).replace(/<references\s*(?:\/>|><\/references>)/g, () => { shown = true; return foot(); }));
  }
  end();
  if (notes.length && !shown) out.push(foot());
  return '<div class="mw-parser-output">' + out.join('\n').replace(/<br\s*>/g, '<br />') + '</div>';
}
/** Is a <p> typed by hand still open? @param {string[]} out */
const inBlock = (out) => { const s = out.join('\n'); return Math.max(s.lastIndexOf('<p '), s.lastIndexOf('<p>')) > s.lastIndexOf('</p>') || s.lastIndexOf('<center') > s.lastIndexOf('</center>'); };

/** @typedef {{ title: string, pageid: number, revid: number, ts: string, text: string, html?: string }} Page */

/** @param {{ pages?: Record<string, any>, redirects?: Record<string, string>, html?: Record<string, string> }} [seed] html: a page as the real site rendered it, while its text is unedited */
export function fakeWiki(seed = {}) {
  /** @type {Map<string, Page>} */ const pages = new Map();
  /** Every revision there has been, by its number. @type {Map<number, Page>} */ const past = new Map();
  const set = (/** @type {string} */ title, /** @type {Omit<Page, 'title'>} */ p) => { const page = { ...p, title }; pages.set(title, page); past.set(page.revid, page); };
  /** @type {Map<string, string>} */ const redirects = new Map(Object.entries(seed.redirects || {}));
  let nextId = 100000, nextRev = 900000, left = Infinity, calls = 0;
  /** @type {string[]} */ const asked = [];
  for (const [t, p] of Object.entries(seed.pages || {})) {
    const o = typeof p === 'string' ? { text: p } : p;
    set(t, { pageid: o.pageid || nextId++, revid: o.revid || nextRev++, ts: o.ts || '2026-01-01T00:00:00Z', text: o.text, html: seed.html && seed.html[t] });
  }
  const final = (/** @type {string} */ t) => { for (let n = 0; redirects.has(t) && n < 5; n++) t = /** @type {string} */ (redirects.get(t)); return t; };
  const row = (/** @type {string} */ t, /** @type {string} */ props) => {
    const p = pages.get(t);
    if (!p) return { title: t, missing: true };
    return { pageid: p.pageid, ns: 0, title: t, revisions: [{ revid: p.revid, timestamp: p.ts, ...(props.includes('content') ? { slots: { main: { contentmodel: 'wikitext', contentformat: 'text/x-wiki', content: p.text } } } : {}) }] };
  };
  /** @param {URLSearchParams} q */
  const answer = (q) => {
    if (q.get('action') === 'parse') {
      const old = q.get('oldid'), t = old ? '' : final(String(q.get('page')).replace(/_/g, ' '));
      const p = old ? past.get(+old) : pages.get(t);
      if (!p) return { error: { code: 'missingtitle', info: "The page you specified doesn't exist." } };
      const sections = [...p.text.matchAll(/^(={1,6})\s*(.+?)\s*\1\s*$/gm)].map((m, i) => ({ toclevel: 1, level: String(m[1].length), line: m[2], number: String(i + 1), index: String(i + 1), anchor: anchor(m[2]) }));
      return { parse: { title: p.title, pageid: p.pageid, revid: p.revid, text: p.html || renderWiki(p.text), wikitext: p.text, sections, displaytitle: p.title } };
    }
    if (q.get('generator') === 'allpages') {
      const all = [...pages.keys()].filter((t) => !t.includes(':') || !/^(MediaWiki|My wiki|File):/.test(t)).sort(), from = +(q.get('gapcontinue') || 0);
      return { ...(from + 50 < all.length ? { continue: { gapcontinue: String(from + 50), continue: 'gapcontinue||' } } : {}), query: { pages: all.slice(from, from + 50).map((t) => row(t, 'ids')) } };
    }
    if (q.get('list') === 'allpages') return { query: { allpages: [...redirects.keys()].map((title) => ({ title })) } };
    const asked = String(q.get('titles')).split('|');
    const to = asked.filter((t) => redirects.has(t)).map((t) => ({ from: t, to: final(t) }));
    return { query: { ...(to.length ? { redirects: to } : {}), pages: [...new Set(asked.map(final))].map((t) => row(t, String(q.get('rvprop')))) } };
  };
  const server = createServer((req, res) => {
    calls++;
    asked.push(decodeURIComponent(req.url || '').replace(/\+/g, ' '));
    if (--left < 0) { res.writeHead(503, { 'Content-Type': 'text/html' }); res.end('<html>Service Unavailable</html>'); return; }
    const u = new URL(req.url || '/', 'http://x');
    if (u.pathname !== '/api.php') { res.writeHead(404); res.end(); return; }
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify(answer(u.searchParams)));
  });
  const site = {
    pages, redirects,
    calls: () => calls,
    /** What was asked for, each request's address. */
    asked: () => asked,
    /** @returns {Promise<string>} */
    listen: (port = 0) => new Promise((r) => server.listen(port, '127.0.0.1', () => r('http://127.0.0.1:' + /** @type {any} */ (server.address()).port + '/'))),
    close: () => new Promise((r) => { server.close(r); server.closeAllConnections(); }),
    /** @param {string} title @param {string | ((was: string) => string)} text @param {{ ts?: string }} [o] */
    edit(title, text, o = {}) {
      const was = pages.get(title), now = typeof text === 'function' ? text(was ? was.text : '') : text;
      if (was && now === was.text) throw new Error('nothing edited on ' + title);
      set(title, { pageid: was ? was.pageid : nextId++, revid: nextRev++, ts: o.ts || '2026-12-01T00:00:00Z', text: now });
    },
    /** @param {string} from @param {string} to @param {{ leave?: boolean }} [o] leave: false for a move that leaves no redirect */
    move(from, to, o = {}) {
      const p = pages.get(from);
      if (!p) throw new Error('no page ' + from);
      pages.delete(from);
      set(to, { ...p, revid: nextRev++, ts: '2026-12-01T00:00:00Z' });
      if (o.leave !== false) redirects.set(from, to);
    },
    /** @param {string} title */
    remove(title) { pages.delete(title); },
    /** Answers `n` more calls, then only errors. @param {number} n */
    failAfter(n) { left = n; },
  };
  return site;
}
