// @ts-nocheck — reads the corpus files the way the app's own gates do
/* answers-meta — the Answers sidecars (src/data/answers-meta.js, ANSWERS_META, c72), held to the text.

   tools/fetch-answers.py records what the site shows beyond the words (links, bare links, notes,
   underline / callout ranges, refMeta, attributions, sections, media) BESIDE each paragraph, never
   inside it: the paragraph text gains no markup, so highlights keyed on it stay where they are.
   Every sidecar names a place in a paragraph by a UTF-16 offset (what String.prototype indexes),
   and most also carry the words there, so a stale or misplaced offset is caught here, not on screen. */
import { describe, it, expect } from 'vitest';
import { readFileSync, existsSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { runInNewContext } from 'node:vm';

const DATA = resolve(dirname(fileURLToPath(import.meta.url)), '..', 'data');
const ctx = {};
runInNewContext(readFileSync(resolve(DATA, 'answers.js'), 'utf8'), ctx);
runInNewContext(readFileSync(resolve(DATA, 'answers-meta.js'), 'utf8'), ctx);
const A = ctx.ANSWERS, M = ctx.ANSWERS_META;

const occ = (s, t, at) => { let c = 0, i = s.indexOf(t); while (i >= 0 && i < at) { c++; i = s.indexOf(t, i + 1); } return c; };
const each = (fn) => { for (const e of A) fn(e, M[e.id] || {}, e.paragraphs); };

describe('ANSWERS_META', () => {
  it('has one entry per Answers entry, and no other', () => {
    expect(Object.keys(M).sort()).toEqual(A.map((e) => e.id).sort());
  });

  it('a link names the words it sits on, at its offset, with their occurrence index', () => {
    let n = 0;
    each((e, m, P) => {
      for (const [k, items] of Object.entries(m.links || {})) for (const it of items) {
        n++;
        const t = P[k].text;
        expect(t.substr(it.at, it.text.length), `${e.id}:${k}`).toBe(it.text);
        expect(occ(t, it.text, it.at), `${e.id}:${k} occ`).toBe(it.occ);
        // 'contents' is the Main Page's "See left column for all topics" (the site's sidebar).
        expect(['topic', 'letter', 'study', 'search', 'external', 'scripture', 'contents'], `${e.id}:${k} kind`).toContain(it.kind);
      }
    });
    expect(n).toBeGreaterThan(600);   // c72 had 710; a conversion that loses the links fails here, a new topic does not
  });

  it('every mark range lies inside its paragraph', () => {
    each((e, m, P) => {
      for (const [k, mk] of Object.entries(m.marks || {})) {
        const L = P[k].text.length;
        for (const key of ['u', 'big', 'small']) for (const r of (mk[key] || [])) {
          expect(r[0] >= 0 && r[1] > 0 && r[0] + r[1] <= L, `${e.id}:${k} ${key} ${r}`).toBe(true);
        }
        if (mk.indent != null) expect(mk.indent, `${e.id}:${k} indent`).toBeGreaterThanOrEqual(1);
      }
    });
  });

  /* aogcg 1b: the decorations ride BESIDE the words. Every sidecar keyed by paragraph names one
     the entry has, and the paragraph text carries none of the site's markup, so a highlight keyed
     on wtlb:<id>:<index> and its text offsets stays where the reader put it. */
  it('every paragraph-keyed sidecar names a paragraph the entry has', () => {
    let keys = 0;
    each((e, m, P) => {
      for (const field of ['links', 'bareLinks', 'marks', 'notes', 'refMeta', 'attr']) {
        for (const k of Object.keys(m[field] || {})) {
          keys++;
          const i = Number(k);
          expect(Number.isInteger(i) && String(i) === k && i >= 0 && i < P.length, `${e.id} ${field}[${k}] of ${P.length}`).toBe(true);
        }
      }
    });
    expect(keys).toBeGreaterThan(0);
  });

  it('no paragraph text carries the site\'s markup (it lives in the sidecars)', () => {
    const MARKUP = ['<u>', '<u ', '</u>', '<sup', '<span', '<font', '<big', '<small', '<a ', '<br', '[[', ']]', '&nbsp;', '&amp;'];
    each((e, m, P) => {
      P.forEach((p, i) => {
        const hit = MARKUP.find((t) => String(p.text || '').includes(t));
        expect(hit, `${e.id}:${i}`).toBeUndefined();
      });
    });
  });

  it('every image sidecar names a vendored file the service worker precaches', () => {
    const ASSETS = resolve(DATA, '..', '..');
    const sw = readFileSync(resolve(ASSETS, 'service-worker.js'), 'utf8');
    const imgs = Object.entries(M).flatMap(([id, m]) => (m.media || []).filter((x) => x.kind === 'image').map((x) => [id, x]));
    expect(imgs.map(([id, x]) => `${id}@${x.at}`)).toEqual([
      'regarding-the-holy-days-of-god@198', 'regarding-the-holy-days-of-god@199',
      'regarding-the-holidays-of-men@148', 'answers-main-page@-1',
    ]);
    for (const [id, x] of imgs) {
      expect(existsSync(resolve(ASSETS, x.src)), `${id} ${x.src}`).toBe(true);
      expect(sw.includes(`'./${x.src}'`), `${x.src} in CORE_ASSETS`).toBe(true);
    }
  });
});

/* Related Topics (the shipped `related` field, drawn by WtlbEntryView today). A row opens through
   the letter registry, keyed 'Answers Only God Can Give::<title>' (index.html __finishVotInit), so
   each row's title must be the very title of the entry its id names, and no two entries may share
   one (the registry keeps the last). c72: the Main Page joined the corpus, so the converter no
   longer drops the site's "Answers Only God Can Give" row on The Volumes of Truth; it is the
   site's first row there, and it opens the Main Page. */
describe('ANSWERS related', () => {
  it('every row opens the entry its id names', () => {
    const idByTitle = new Map(A.map((e) => [e.title, e.id]));
    expect(idByTitle.size, 'titles are unique').toBe(A.length);
    let rows = 0;
    for (const e of A) for (const r of (e.related || [])) {
      rows++;
      expect(idByTitle.get(r.title), `${e.id} -> ${r.title}`).toBe(r.id);
    }
    expect(rows).toBeGreaterThan(550);   // 603 at c81
  });
});
