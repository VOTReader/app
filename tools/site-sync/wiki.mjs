/**
 * site-sync: a MediaWiki, read politely through its api.php and in no other way.
 *
 *   const wiki = makeWiki('https://www.thevolumesoftruth.com/');
 *   await wiki.revisions(titles)   Map asked title -> { title, pageid, revid, ts } | null (no such page)
 *   await wiki.texts(titles)       the same, with `text` (the wikitext)
 *   await wiki.page(title, revid)  { title, pageid, revid, text, html }: one revision, typed and rendered; the newest, or `revid`
 *   await wiki.all()               every page of a wiki the app takes whole (Answers), its redirects with it
 *
 * One request at a time, `gap` ms between two of them. A request that fails is tried again, more slowly each time; when
 * it keeps failing the run ends with SiteDown, and because everything is read before anything is written, nothing has
 * changed. An answer that is not what was asked for (an error page, half a list) is SiteDown too, never "no such page".
 */
export class SiteDown extends Error { /** @param {string} m */ constructor(m) { super(m); this.name = 'SiteDown'; } }

/** @typedef {{ title: string, pageid: number, revid: number, ts: string, text?: string }} Rev */

const AGENT = 'VOTReader site-sync (+https://votreader.github.io/app/)';
const sleep = (/** @type {number} */ ms) => new Promise((r) => setTimeout(r, ms));

/**
 * @param {string} base the site's address, with the slash
 * @param {{ gap?: number, tries?: number, backoff?: number, fetch?: typeof fetch }} [opt]
 */
export function makeWiki(base, opt = {}) {
  const gap = opt.gap ?? 1000, tries = opt.tries ?? 4, backoff = opt.backoff ?? 5000, get = opt.fetch || fetch;
  let last = 0;
  const wiki = {
    base,
    /** How many requests this run made. */
    count: 0,

    /** @param {Record<string, string>} params @returns {Promise<any>} */
    async call(params) {
      const url = base + 'api.php?' + new URLSearchParams({ ...params, format: 'json', formatversion: '2' });
      let why = '';
      for (let n = 0; n < tries; n++) {
        if (n) await sleep(backoff * 2 ** (n - 1));
        const wait = last + gap - Date.now();
        if (wait > 0) await sleep(wait);
        last = Date.now();
        wiki.count++;
        try {
          const r = await get(url, { headers: { 'User-Agent': AGENT }, signal: AbortSignal.timeout(60000) });
          if (!r.ok) { why = 'HTTP ' + r.status; continue; }
          const d = await r.json();
          if (d && typeof d === 'object') return d;
          why = 'an answer that is no object';
        } catch (e) { why = /** @type {Error} */ (e).message; }
      }
      throw new SiteDown(new URL(base).host + ' did not answer (' + why + ', ' + tries + ' tries)');
    },

    /** @param {string[]} titles @param {string} props @returns {Promise<Map<string, any>>} */
    async query(titles, props) {
      /** @type {Map<string, any>} */ const out = new Map();
      for (const some of batches([...new Set(titles)])) {
        const d = await wiki.call({ action: 'query', titles: some.join('|'), redirects: '1', prop: 'revisions', rvprop: props, rvslots: 'main' });
        const q = d.query;
        if (!q || !Array.isArray(q.pages) || d.continue) throw new SiteDown(new URL(base).host + ' answered something else than the pages asked for: ' + JSON.stringify(d).slice(0, 200));
        /** @type {Map<string, string>} */ const to = new Map([...(q.normalized || []), ...(q.redirects || [])].map((/** @type {any} */ r) => [r.from, r.to]));
        const pages = new Map(q.pages.map((/** @type {any} */ p) => [p.title, p]));
        for (const asked of some) {
          let t = asked;
          for (let n = 0; to.has(t) && n < 5; n++) t = /** @type {string} */ (to.get(t));
          const p = pages.get(t);
          if (!p) throw new SiteDown(new URL(base).host + ' left a page out of its answer: ' + asked);
          const r = p.revisions && p.revisions[0];
          if (!p.missing && !r) throw new SiteDown(new URL(base).host + ' gave no revision of ' + asked);
          out.set(asked, p.missing ? null : { title: p.title, pageid: p.pageid, revid: r.revid, ts: r.timestamp, ...(props.includes('content') ? { text: contentOf(r) } : {}) });
        }
      }
      return out;
    },
    /** @param {string[]} titles @returns {Promise<Map<string, Rev | null>>} */
    revisions: (titles) => wiki.query(titles, 'ids|timestamp'),
    /** @param {string[]} titles @returns {Promise<Map<string, (Rev & { text: string }) | null>>} */
    texts: (titles) => wiki.query(titles, 'ids|timestamp|content'),

    /** @param {string} title @param {number} [revid] an earlier revision of it @returns {Promise<{ title: string, pageid: number, revid: number, text: string, html: string, parse: any }>} */
    async page(title, revid) {
      const d = await wiki.call({ action: 'parse', ...(revid ? { oldid: String(revid) } : { page: title }), prop: 'text|wikitext|sections|displaytitle|revid', disableeditsection: '1', disablelimitreport: '1', disabletoc: '1' });
      const p = d.parse;
      if (!p || typeof p.wikitext !== 'string' || typeof p.text !== 'string' || !p.revid) throw new SiteDown(new URL(base).host + ' gave no page ' + title + ': ' + JSON.stringify(d.error || d).slice(0, 200));
      return { title: p.title, pageid: p.pageid, revid: p.revid, text: p.wikitext, html: p.text, parse: p };
    },

    /** Every article and every redirect. For the wiki whose every page the app carries, never for the other.
     * @returns {Promise<{ pages: Rev[], redirects: Record<string, string> }>} */
    async all() {
      /** @type {Rev[]} */ const pages = [];
      /** @type {Record<string, string>} */ let more = {};
      for (let n = 0; ; n++) {
        const d = await wiki.call({ action: 'query', generator: 'allpages', gapnamespace: '0', gapfilterredir: 'nonredirects', gaplimit: '50', prop: 'revisions', rvprop: 'ids|timestamp', ...more });
        const got = d.query && d.query.pages;
        if (!Array.isArray(got) || n > 100) throw new SiteDown(new URL(base).host + ' did not list its pages');
        for (const p of got) {
          const r = p.revisions && p.revisions[0];
          if (r) pages.push({ title: p.title, pageid: p.pageid, revid: r.revid, ts: r.timestamp });
        }
        if (!d.continue) break;
        more = d.continue;
      }
      const d = await wiki.call({ action: 'query', list: 'allpages', aplimit: '500', apnamespace: '0', apfilterredir: 'redirects' });
      if (!d.query || !Array.isArray(d.query.allpages)) throw new SiteDown(new URL(base).host + ' did not list its redirects');
      const from = d.query.allpages.map((/** @type {any} */ p) => p.title);
      /** @type {Record<string, string>} */ const redirects = {};
      for (const some of batches(from)) {
        const r = await wiki.call({ action: 'query', titles: some.join('|'), redirects: '1' });
        for (const x of (r.query && r.query.redirects) || []) redirects[x.from] = x.to;
      }
      return { pages: pages.sort((a, b) => (a.title < b.title ? -1 : 1)), redirects };
    },
  };
  return wiki;
}

const contentOf = (/** @type {any} */ r) => (r.slots && r.slots.main ? r.slots.main.content : r.content);

/** Titles in groups one address can hold. @param {string[]} titles @returns {string[][]} */
export function batches(titles) {
  /** @type {string[][]} */ const out = [];
  let size = Infinity;
  for (const t of titles) {
    const n = encodeURIComponent(t).length + 3;
    if (size + n > 5500 || out[out.length - 1].length >= 50) { out.push([]); size = 0; }
    out[out.length - 1].push(t);
    size += n;
  }
  return out;
}
