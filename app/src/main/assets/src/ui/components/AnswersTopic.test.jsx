// @ts-nocheck
/* AnswersTopic — an Answers topic page (AOGCG final design f07-f11).

   D3 (brief §9): a decorated paragraph's [data-hl-key] textContent equals the undecorated render's,
   and a highlight made on the plain page re-paints on the same words once the decorations are in.
   Five paragraphs from the real corpus, one per decoration: an inline link, an underline, a note
   marker (the fused "Jesus1"), a bare-link glyph and a callout. */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { render, cleanup, fireEvent, act } from '@testing-library/react';
import { useAnswersMetaState } from './AnswersParts.jsx';
import { PageContext } from '../pager/page-context.js';
import { setReadingHost, readingHost, registerReadingList } from '../../utils/reading-list.js';
import * as loaders from '../../utils/sync-loaders.js';
import * as ReactDOM from 'react-dom';
import { createRoot } from 'react-dom/client';
import { readFileSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { runInNewContext } from 'node:vm';
import { AnswersPara, AnswersTopic } from './AnswersTopic.jsx';
import { answersParaPlan, answersPlainOf, answersHeroMeta, answersFoldable, answersTocRows, answersEyebrow, answersRunTitle } from '../../utils/answers-topic.js';
import { applyDOMHighlights } from '../../renderer/annotation-engine.jsx';
import { scrollLandingIntoView, markPlace } from '../../utils/landing-mark.js';
import { answersShelfByKey, answersPlaceOf, answersSizeWords } from '../../utils/answers-browse.js';
import { answersSiteNav } from '../../utils/answers-site.js';

const DATA = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..', 'data');
const ctx = {};
runInNewContext(readFileSync(resolve(DATA, 'answers.js'), 'utf8'), ctx);
runInNewContext(readFileSync(resolve(DATA, 'answers-meta.js'), 'utf8'), ctx);
const A = ctx.ANSWERS, M = ctx.ANSWERS_META;
const byId = new Map(A.map((e) => [e.id, e]));

/** The first plain paragraph (plan 'p') of the corpus the predicate picks. */
function pick(pred) {
  for (const e of A) {
    const m = M[e.id] || {};
    for (let i = 0; i < e.paragraphs.length; i++) if (answersParaPlan(e, m, i).kind === 'p' && pred(m, String(i))) return [e, i];
  }
  throw new Error('no paragraph');
}
const CASES = [
  ['an inline link', pick((m, k) => ((m.links || {})[k] || []).some((l) => l.kind === 'topic')), 'a.letter-link-ref'],
  ['an underline', pick((m, k) => !!((m.marks || {})[k] || {}).u), 'u.ans-u'],
  ['a note marker', [byId.get('regarding-sacred-names'), 23], 'sup.ans-note-ref'],
  ['a bare-link glyph', pick((m, k) => ((m.bareLinks || {})[k] || []).length > 0), 'a.ans-bare'],
  ['a callout', pick((m, k) => !!((m.marks || {})[k] || {}).big), 'span.ans-h2'],
];

let store;
beforeEach(() => {
  globalThis.ReactDOM = ReactDOM;
  globalThis.StaticSubtree = ({ children }) => <>{children}</>;
  store = {};
  window.AnnotationStore = { get: (k) => store[k] || [] };
  window.NoteStore = { get: () => null };
});
afterEach(() => { cleanup(); delete globalThis.StaticSubtree; delete window.AnnotationStore; delete window.NoteStore; });

const para = (e, i, meta) => render(
  <div><AnswersPara entry={e} meta={meta} metaAll={meta ? M : null} byId={byId} i={i} landed={false} first={false} ts2={false} secIdx={null} /></div>,
).container.querySelector('[data-hl-key]');

/** The character offset of `el`'s first text inside `root` (its textContent domain). */
function offsetOf(root, el) {
  const w = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  let off = 0;
  while (w.nextNode()) { if (el.contains(w.currentNode)) return off; off += w.currentNode.nodeValue.length; }
  return off;
}
const painted = (c) => [...c.querySelectorAll('mark.hl-dom')].map((m) => m.textContent).join('');

describe('AnswersTopic — D3: decorations never change a paragraph\'s text', () => {
  for (const [what, [e, i], sel] of CASES) {
    it(what + ' (' + e.id + ':' + i + '): same textContent decorated and plain, and a highlight re-paints on the same words', () => {
      const plain = para(e, i, null);
      const plainText = plain.textContent;
      expect(plainText).toBe(answersPlainOf(e.paragraphs[i].text)); // the old renderer's text
      cleanup();
      const deco = para(e, i, M[e.id]);
      const decoEl = deco.querySelector(sel);
      expect(decoEl).toBeTruthy();
      expect(deco.textContent).toBe(plainText);
      // a highlight over the decorated words (the 12 characters before a glyph, which has none)
      let start = offsetOf(deco, decoEl), end = start + decoEl.textContent.length;
      if (end === start) { end = start; start = Math.max(0, end - 12); }
      const key = deco.getAttribute('data-hl-key');
      const words = plainText.slice(start, end);
      store[key] = [{ id: 'h', groupId: 'h', kind: 'highlight', color: 'yellow', start, end, created: 1, text: words }];
      applyDOMHighlights();
      expect(painted(deco)).toBe(words);
      expect(deco.textContent).toBe(plainText);
      cleanup();
      const plain2 = para(e, i, null);
      applyDOMHighlights();
      expect(painted(plain2)).toBe(words);
    });
  }

  it('the fused "Jesus1" is a superscript note marker, its digit still the text\'s own', () => {
    const el = para(byId.get('regarding-sacred-names'), 23, M['regarding-sacred-names']);
    const sup = el.querySelector('sup.ans-note-ref');
    expect(sup.textContent).toBe('1');
    expect(sup.previousSibling.textContent.endsWith('Jesus')).toBe(true);
  });
});

/* Fold (f10) moves a long topic's paragraphs into and out of their sections' <div class="ans-fold">,
   so React mounts them anew and whatever the annotation engine painted inside them is gone. The page
   says so (window.__hlDomV + 'vot-hl-dom', the signal use-dom-annotation-sync re-runs its pass on), so
   the reader's marks are on the new paragraphs: on the Fold switch, and when find-in-topic lifts it. */
// "... The Holy Days / is found" and the next line looked the same: a line that wraps was not told from its neighbour (1,013 poems).
describe('AnswersTopic — a centred poem is drawn line by line, as in the Letters', () => {
  it('every one of them: a block a line, its break last in it, and the words and breaks as they were', () => {
    let poems = 0;
    for (const e of A) e.paragraphs.forEach((p, i) => {
      if (p.align !== 'center' || !p.text.includes('\n') || answersParaPlan(e, M[e.id], i).kind !== 'p') return;
      poems++;
      const el = para(e, i, M[e.id]);
      const at = e.id + ':' + i;
      expect(el.textContent, at).toBe(answersPlainOf(p.text));
      const lines = [...el.children];
      expect(lines.every((l) => l.className === 'entry-line'), at).toBe(true);
      const brs = [...el.querySelectorAll('br')];
      expect(brs.length, at).toBe(lines.length - 1);
      expect(brs.every((b, k) => b === lines[k].lastChild), at).toBe(true);
      cleanup();
    });
    expect(poems).toBeGreaterThan(1800);
  }, 60000);

  it('a mark over two lines is painted on the same words', () => {
    const [e, i] = pick((m, k) => !!((m.marks || {})[k] || {}).u);
    const at = byId.get(e.id).paragraphs.findIndex((p, k) => k > i && p.align === 'center' && p.text.includes('\n') && answersParaPlan(e, M[e.id], k).kind === 'p');
    const el = para(e, at, M[e.id]);
    const text = el.textContent, cut = el.children[0].textContent.length;
    const key = el.getAttribute('data-hl-key');
    store[key] = [{ start: 2, end: cut + 5, color: 'gold' }];
    applyDOMHighlights(el.parentElement);
    expect(painted(el.parentElement)).toBe(text.slice(2, cut + 5));
  });
});

describe('AnswersTopic — the lines the website sets in', () => {
  it('say how far, for the page to draw it by the size of the text', () => {
    const E = byId.get('the-messiah');
    render(<AnswersTopic entry={E} entries={A} meta={M[E.id]} metaAll={M} site={null} ready={true} ts2={false} landedPara={-1}
      mainRef={{ current: null }} isRead={() => false} pathOn={false} findOn={false} act={{ cite() {}, jump() {}, source() {}, letter() {} }} nav={{}} />);
    const p = document.querySelector('[data-hl-key="wtlb:the-messiah:2"]');
    expect(M[E.id].marks[2].indent).toBe(4);
    expect(p.classList.contains('is-in')).toBe(true);
    expect(p.style.getPropertyValue('--in')).toBe('4');
    expect(p.style.paddingLeft).toBe('');
    expect(document.querySelector('[data-hl-key="wtlb:the-messiah:20"]').classList.contains('is-in')).toBe(false);
  });
});

describe('AnswersTopic — a mark survives Fold', () => {
  const FE = A.find((e) => answersFoldable(M[e.id]) && answersTocRows(e, M[e.id]).length >= 3);
  const rows = answersTocRows(FE, M[FE.id]);
  // a plain paragraph inside the second section (folded away when Fold is on)
  const at = (() => {
    for (let i = rows[1].at + 1; i < rows[2].at; i++) if (answersParaPlan(FE, M[FE.id], i).kind === 'p') return i;
    throw new Error('no paragraph');
  })();
  const key = 'wtlb:' + FE.id + ':' + at;
  let seen, onDom;
  beforeEach(() => {
    seen = 0;
    // the pass as use-dom-annotation-sync runs it on the signal
    onDom = () => { seen++; applyDOMHighlights(); };
    window.addEventListener('vot-hl-dom', onDom);
    try { localStorage.removeItem('vot-answers-fold'); } catch (_e) { /* none */ }
  });
  afterEach(() => { window.removeEventListener('vot-hl-dom', onDom); try { localStorage.removeItem('vot-answers-fold'); } catch (_e) { /* none */ } });

  const page = (landedPara = -1, meta = M[FE.id]) => (
    <AnswersTopic entry={FE} entries={A} meta={meta} metaAll={M} site={null} ready={true} ts2={false} landedPara={landedPara}
      mainRef={{ current: null }} isRead={() => false} pathOn={false} act={{ cite() {}, jump() {}, source() {}, letter() {} }} nav={{}} />
  );
  const el = () => document.querySelector('[data-hl-key="' + key + '"]');

  it('re-paints a highlight after the Fold switch, on and off', () => {
    render(page());
    const words = el().textContent.slice(0, 12);
    store[key] = [{ id: 'h', groupId: 'h', kind: 'highlight', color: 'yellow', start: 0, end: 12, created: 1, text: words }];
    applyDOMHighlights();
    expect(painted(el())).toBe(words);
    const v0 = window.__hlDomV || 0;

    fireEvent.click(document.querySelector('.ans-rail input[role="switch"]'));
    expect(el().closest('.ans-fold')).toBeTruthy();
    expect(seen).toBe(1);
    expect(window.__hlDomV).toBe(v0 + 1);
    expect(painted(el())).toBe(words);

    fireEvent.click(document.querySelector('.ans-rail input[role="switch"]'));
    expect(el().closest('.ans-fold')).toBeNull();
    expect(seen).toBe(2);
    expect(painted(el())).toBe(words);
  });

  // Read six sections down, the switch kept the page's scroll and not its words: off, the line went 10,000 px away; on, another section stood there.
  it('Fold on puts the section he is reading under his eyes, Fold off keeps his line', () => {
    const real = Element.prototype.getBoundingClientRect;
    const sc = () => document.querySelector('.screen-scroll');
    // every block 100 px tall, one under the other; the words of a folded section lie over what follows it, as a browser says
    Element.prototype.getBoundingClientRect = function () {
      if (this === sc()) return { top: 0, bottom: 800, height: 800 };
      if (this.matches('.ans-reading')) return { top: 0, bottom: 1e5, height: 1e5 };
      let y = -sc().scrollTop, inFold = 0;
      for (const x of sc().querySelectorAll('[data-hl-key], h2[data-ans-sec]')) {
        const shut = !!x.closest('.ans-fold[hidden]');
        inFold = shut ? inFold + 100 : 0;
        if (x === this) { const top = shut ? y + inFold - 100 : y; return { top, bottom: top + 100, height: 100 }; }
        if (!shut) y += 100;
      }
      return { top: 0, bottom: 0, height: 0 };
    };
    const into = Element.prototype.scrollIntoView;   // jsdom has none
    Element.prototype.scrollIntoView = function () { sc().scrollTop += this.getBoundingClientRect().top - parseFloat(this.style.scrollMarginTop || '0'); };
    const back = () => { Element.prototype.getBoundingClientRect = real; Element.prototype.scrollIntoView = into; };
    try {
      const mainRef = { current: null }, turn = () => fireEvent.click(document.querySelector('.ans-rail input[role="switch"]'));
      render(<div className="screen-scroll"><AnswersTopic entry={FE} entries={A} meta={M[FE.id]} metaAll={M} site={null} ready={true} ts2={false} landedPara={-1}
        mainRef={mainRef} isRead={() => false} pathOn={false} findOn={false} act={{ cite() {}, jump() {}, source() {}, letter() {} }} nav={{}} /></div>);
      const y = (x) => x.getBoundingClientRect().top, name = () => document.querySelector('.ans-reading [data-ans-sec="1"]');
      act(() => { sc().scrollTop = y(el()) - 30; sc().dispatchEvent(new Event('scroll')); });
      return new Promise((r) => requestAnimationFrame(() => r(null))).then(() => {
        expect(y(el())).toBe(30);
        turn();
        expect(el().closest('.ans-fold').hasAttribute('hidden')).toBe(true);
        expect(y(name())).toBe(8);
        fireEvent.click([...document.querySelectorAll('.ans-reading button[aria-expanded]')][1]);   // opened again, and read
        act(() => { sc().scrollTop += y(el()) - 30; });
        turn();
        expect(y(el())).toBe(30);
      }).finally(back);
    } catch (e) { back(); throw e; }
  });

  /** The column has a screen's height, so that the words are not all of it. */
  const tall = () => Object.defineProperty(document.querySelector('.screen-scroll'), 'clientHeight', { value: 800 });
  const shut = () => { const f = el().closest('.ans-fold'); return !!f && f.hasAttribute('hidden'); };

  it('a landing in a folded section opens it: a saved mark, a shared passage', () => {
    localStorage.setItem('vot-answers-fold', JSON.stringify({ [FE.id]: 1 }));   // as it was kept before the open sections were
    const r = render(page());
    expect(shut()).toBe(true);
    r.rerender(page(at));
    expect(shut()).toBe(false);
    r.rerender(page());                       // the pulse has faded
    expect(shut()).toBe(false);
  });

  it('so does one that knows it only by its key: a mark from Yours, the other end of a link, a journal excerpt, a shared address', () => {
    localStorage.setItem('vot-answers-fold', JSON.stringify({ [FE.id]: [] }));
    render(<div className="screen-scroll">{page()}</div>);
    tall();
    let was;
    el().scrollIntoView = vi.fn(() => { was = shut(); });
    scrollLandingIntoView(el(), null, 'instant');
    expect(was, 'open before the page is moved to it').toBe(false);
    expect(document.querySelectorAll('.ans-fold:not([hidden])').length).toBe(1);
  });

  it('and one that came before the details did: they fold the page round the words he was led to, not over them', () => {
    localStorage.setItem('vot-answers-fold', JSON.stringify({ [FE.id]: [] }));
    const at0 = (meta) => <div className="screen-scroll">{page(-1, meta)}</div>;
    const r = render(at0(null));
    tall();
    expect(document.querySelectorAll('.ans-fold').length).toBe(0);
    el().scrollIntoView = vi.fn();
    scrollLandingIntoView(el(), null, 'instant');
    r.rerender(at0(M[FE.id]));
    expect(shut()).toBe(false);
    expect(document.querySelectorAll('.ans-fold:not([hidden])').length).toBe(1);
    // folded by his own hand, every section is shut, as ever
    const switchOf = () => document.querySelector('.ans-rail input[role="switch"]');
    fireEvent.click(switchOf()); fireEvent.click(switchOf());
    expect(document.querySelectorAll('.ans-fold:not([hidden])').length).toBe(0);
  });

  /* 12-31: the details draw every paragraph anew, and the gold line beside the words somebody sent him went with the old
     ones, a second after he had come, in a page he keeps folded or not. So did it at the Fold switch. */
  it('the line beside the words he was led to stays through the details, and through the Fold switch', () => {
    const led = () => [...document.querySelectorAll('[data-led-to]')].map((x) => [x.getAttribute('data-hl-key'), x.getAttribute('data-led-to')]);
    const at0 = (meta) => <div className="screen-scroll">{page(-1, meta)}</div>;
    const r = render(at0(null));
    el().scrollIntoView = vi.fn();
    scrollLandingIntoView(el(), null, 'instant'); markPlace([el()]);
    expect(led()).toEqual([[key, '']]);
    r.rerender(at0(M[FE.id]));
    expect(led()).toEqual([[key, 'still']]);   // not drawn from the top down a second time
    fireEvent.click(document.querySelector('.ans-rail input[role="switch"]'));
    expect(led()).toEqual([[key, 'still']]);
    el().removeAttribute('data-led-to');       // he has read past it: it is over
    fireEvent.click(document.querySelector('.ans-rail input[role="switch"]'));
    expect(led()).toEqual([]);
  });

  it('details that come while he reads on fold the page round the section he is in by then', async () => {
    localStorage.setItem('vot-answers-fold', JSON.stringify({ [FE.id]: [] }));
    const at0 = (meta) => <div className="screen-scroll">{page(-1, meta)}</div>;
    const r = render(at0(null));
    const col = /** @type {HTMLElement} */ (document.querySelector('.screen-scroll'));
    const all = [...col.querySelectorAll('[data-hl-key]')], at = all.indexOf(el());
    const box = vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function () {
      const i = all.indexOf(this), y = 100 * i - col.scrollTop;
      return i < 0 ? { top: 0, bottom: 0, height: 0 } : { top: y, bottom: y + 100, height: 100 };
    });
    try {
      col.scrollTop = 100 * at + 30;
      fireEvent.scroll(col);
      await new Promise((go) => { requestAnimationFrame(() => setTimeout(go, 0)); });
    } finally { box.mockRestore(); }
    r.rerender(at0(M[FE.id]));
    expect(shut()).toBe(false);
    expect(document.querySelectorAll('.ans-fold:not([hidden])').length).toBe(1);
  });

  it('Fold off leaves him at the paragraph he reads: the sections before it open above it', () => {
    localStorage.setItem('vot-answers-fold', JSON.stringify({ [FE.id]: [1] }));   // his own section is open
    render(<div className="screen-scroll">{page()}</div>);
    const col = /** @type {HTMLElement} */ (document.querySelector('.screen-scroll'));
    // 100 px a paragraph; what is closed takes no room, but its paragraphs have boxes where the next open one stands
    const box = vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function () {
      if (this === col) return { top: 0, bottom: 800, height: 800 };
      if (!this.matches('[data-hl-key]')) return { top: 0, bottom: 0, height: 0 };
      let y = -col.scrollTop;
      for (const p of col.querySelectorAll('[data-hl-key]')) { if (p === this) break; if (!p.closest('[hidden]')) y += 100; }
      return { top: y, bottom: y + 100, height: 100 };
    });
    try {
      const switchOf = () => document.querySelector('.ans-rail input[role="switch"]');
      expect(shut()).toBe(false);
      expect(document.querySelectorAll('.ans-fold[hidden]').length).toBeGreaterThan(1);
      col.scrollTop += el().getBoundingClientRect().top + 30;   // 30 px into it
      fireEvent.click(switchOf());
      expect(document.querySelectorAll('.ans-fold').length).toBe(0);
      expect(el().getBoundingClientRect().top).toBe(-30);
    } finally { box.mockRestore(); }
  });

  it('a section he opened is open when he comes back, one he closed is not; Fold off keeps nothing', () => {
    localStorage.setItem('vot-answers-fold', JSON.stringify({ [FE.id]: 1, other: 1 }));
    const button = (words) => [...document.querySelectorAll('.ans-reading button[aria-expanded]')].filter((x) => x.textContent.startsWith(words));
    render(page());
    fireEvent.click(button('Show')[1]);
    expect(shut()).toBe(false);
    cleanup();                                     // a source tapped, its letter read
    render(page());
    expect(shut()).toBe(false);
    fireEvent.click(button('Show fewer')[0]);
    cleanup();
    render(page());
    expect(shut()).toBe(true);
    fireEvent.click(document.querySelector('.ans-rail input[role="switch"]'));
    expect(JSON.parse(localStorage.getItem('vot-answers-fold'))).toEqual({ other: 1 });
  });
});

describe('AnswersTopic — the hero\'s "Loading the contents…" ends', () => {
  const E = byId.get('regarding-the-holy-days-of-god');
  const hero = (props) => {
    render(<AnswersTopic entry={E} entries={A} site={null} ready={true} ts2={false} landedPara={-1} mainRef={{ current: null }}
      isRead={() => false} pathOn={false} act={{ cite() {}, jump() {}, source() {}, letter() {} }} nav={{}} {...props} />);
    const p = document.querySelector('.ans-hero .ans-meta');
    return p ? p.textContent : null;
  };
  it('while the sidecars load; never once they are in without this topic\'s row, or could not load', () => {
    expect(hero({ meta: null, metaAll: null })).toBe('Loading the contents…');
    cleanup();
    expect(hero({ meta: null, metaAll: { other: {} } })).toBeNull();
    cleanup();
    expect(hero({ meta: null, metaAll: null, metaFailed: true })).toBeNull();
    cleanup();
    expect(hero({ meta: M[E.id], metaAll: M }).split(String.fromCharCode(160)).join(' ')).toBe('31 min · 15 parts · Contents');   // 0125 D: one quiet line; intuit-fix #41: it names its door
  });

  it('the sidecars are tried once more 3 s after a load that left none, then reported failed', async () => {
    vi.useFakeTimers();
    try {
      delete window.ANSWERS_META; // no loader in this host: each load resolves empty
      const seen = [];
      function Probe() { const s = useAnswersMetaState(true); seen.push(s[1]); return null; }
      render(<Probe />);
      await act(async () => { await Promise.resolve(); await Promise.resolve(); });
      expect(seen[seen.length - 1]).toBe(false); // not yet: one more try
      window.ANSWERS_META = M; // it lands on the second try
      await act(async () => { vi.advanceTimersByTime(3000); await Promise.resolve(); await Promise.resolve(); });
      expect(seen[seen.length - 1]).toBe(false);
      cleanup();
      delete window.ANSWERS_META;
      seen.length = 0;
      render(<Probe />);
      await act(async () => { await Promise.resolve(); await Promise.resolve(); });
      await act(async () => { vi.advanceTimersByTime(3000); await Promise.resolve(); await Promise.resolve(); });
      expect(seen[seen.length - 1]).toBe(true);
    } finally { vi.useRealTimers(); delete window.ANSWERS_META; }
  });
});

/* A first visit over a phone's line: the topic's text is in and being read, its sidecar a second later. Every paragraph is
   drawn anew with it and the page above him changes its height, so a shared passage slid away under its reader. */
describe('AnswersTopic — the sidecar comes in while the topic is being read', () => {
  it('the paragraph he is at stays where it is', async () => {
    delete window.ANSWERS_META;
    let landed = () => {};
    const sidecar = new Promise((r) => { landed = r; });
    const load = vi.spyOn(loaders, 'loadAnswersMeta').mockImplementation(() => sidecar);
    function Page() {
      const [meta] = useAnswersMetaState(true);
      return <div className="screen-scroll">{['a', 'b', 'c'].map((k, i) => <p key={k + (meta ? ':m' : ':p')} data-hl-key={k} data-top={i * (meta ? 100 : 400)} />)}</div>;
    }
    const box = vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function rect() {
      if (!this.hasAttribute('data-top')) return { top: 0, bottom: 800, height: 800 };
      const top = Number(this.getAttribute('data-top')) - this.parentElement.scrollTop;
      return { top, bottom: top + 100, height: 100 };
    });
    try {
      render(<Page />);
      const col = document.querySelector('.screen-scroll');
      const at = () => col.querySelector('[data-hl-key="c"]').getBoundingClientRect().top;
      col.scrollTop = 770;
      expect(at()).toBe(30);
      await act(async () => { window.ANSWERS_META = M; landed(); await Promise.resolve(); });
      expect(col.querySelector('[data-hl-key="c"]').getAttribute('data-top')).toBe('200');
      expect(at()).toBe(30);
    } finally { box.mockRestore(); load.mockRestore(); delete window.ANSWERS_META; }
  });
});

/** What the Trinity page is, a page of links: counted from its own links, so the site may add one. */
const TRINITY = (() => {
  const links = Object.values(M['regarding-the-trinity'].links).flat();
  return 'Answered in 1 study and ' + links.filter((l) => l.kind === 'topic').length + ' topics';
})();

describe('AnswersTopic — hero words (f07)', () => {
  it('reads the meta line in words; a page of links says where the answer is, never "0 passages"', () => {
    const NB = (s) => s.split(String.fromCharCode(160)).join(' ');
    expect(NB(answersHeroMeta(byId.get('regarding-the-holy-days-of-god'), M['regarding-the-holy-days-of-god'])))
      .toBe('31 min · 15 parts');   // 0125 D: no media in the line
    expect(NB(answersHeroMeta(byId.get('regarding-the-trinity'), M['regarding-the-trinity']))).toBe(TRINITY);   // 0125 E
    expect(NB(answersHeroMeta(byId.get('answers-main-page'), M['answers-main-page'])))
      .toMatch(/^12 min( · \d+ parts)?$/);
  });
});

/* studies (12-22): a phone's bar gained Home, and between the buttons the running head read "Bap ⌄". */
describe('AnswersTopic — the running head has room for its words', () => {
  const FALSE_DOCTRINES = A.find((e) => e.id === 'false-doctrines-within-the-churches-of-men-regarding');
  const realBox = Element.prototype.getBoundingClientRect;
  let seen;
  beforeEach(() => {
    globalThis.IntersectionObserver = class { constructor(cb) { seen = cb; } observe() {} disconnect() {} };
    vi.spyOn(window, 'requestAnimationFrame').mockImplementation((f) => { f(0); return 0; });
  });
  afterEach(() => { Element.prototype.getBoundingClientRect = realBox; delete globalThis.IntersectionObserver; vi.restoreAllMocks(); });
  const box = (left, right) => ({ left, right, width: right - left, top: 0, bottom: 56, height: 56 });
  function open(width, FD = FALSE_DOCTRINES) {
    const at = { layout: [0, width], back: [0, 48], home: [48, 96], search: [width - 200, width - 152], more: [width - 48, width] };
    Element.prototype.getBoundingClientRect = function () { return box(...(at[this.dataset && this.dataset.at] || [0, 0])); };
    render(
      <div className="screen-layout" data-at="layout">
        <nav className="top-nav">{['back', 'home', 'search', 'more'].map((k) => <button key={k} data-at={k} />)}</nav>
        <div className="screen-scroll">
          <AnswersTopic entry={FD} entries={A} meta={M[FD.id]} metaAll={M} site={null} ready={true} ts2={false} landedPara={-1}
            mainRef={{ current: null }} isRead={() => false} pathOn={false} act={{ cite() {}, jump() {}, source() {}, letter() {} }} nav={{}} />
        </div>
      </div>);
    act(() => seen([{ isIntersecting: false }]));
    return document.querySelector('.ans-runhead');
  }
  const scrollTo = (y) => act(() => { const sc = document.querySelector('.screen-scroll'); sc.scrollTop = y; sc.dispatchEvent(new Event('scroll')); });

  it('is there as soon as the text is: a landing keeps clear of it, and in Safari a link\'s landing came first', async () => {
    // drawn as a browser draws it, without act: what React leaves for a free moment has not been done when the text shows
    globalThis.IS_REACT_ACT_ENVIRONMENT = false;
    const host = document.body.appendChild(document.createElement('div'));
    const root = createRoot(host);
    let head = null;
    const seenText = new MutationObserver(() => { if (head === null && host.querySelector('.screen-scroll [data-hl-key]')) head = !!host.querySelector('.ans-runhead'); });
    seenText.observe(host, { childList: true, subtree: true });
    try {
      root.render(
        <div className="screen-layout"><nav className="top-nav" />
          <div className="screen-scroll">
            <AnswersTopic entry={FALSE_DOCTRINES} entries={A} meta={M[FALSE_DOCTRINES.id]} metaAll={M} site={null} ready={true} ts2={false} landedPara={-1}
              mainRef={{ current: null }} isRead={() => false} pathOn={false} findOn={false} act={{ cite() {}, jump() {}, source() {}, letter() {} }} nav={{}} />
          </div>
        </div>);
      await vi.waitFor(() => expect(head).not.toBeNull());
      expect(head).toBe(true);
    } finally { seenText.disconnect(); root.unmount(); host.remove(); globalThis.IS_REACT_ACT_ENVIRONMENT = true; }
  });
  it('hangs under a phone\'s bar, steps aside while the page is read down, and comes back on a look back', () => {
    const rh = open(360);
    expect(rh.classList.contains('is-under')).toBe(true);
    expect(rh.classList.contains('is-hidden')).toBe(false);
    expect(rh.querySelector('.ans-runhead-t').textContent).toBe('False Doctrines');
    scrollTo(300);
    expect(rh.classList.contains('is-hidden')).toBe(true);
    scrollTo(260);
    expect(rh.classList.contains('is-hidden')).toBe(false);
    expect(rh.classList.contains('is-under')).toBe(true);
  });
  it('keeps the whole of a section\'s name that fits its two lines, where the letters reach 2 px below them (Safari)', () => {
    // (nothing has a place in jsdom: the head names the last section)
    const last = (/** @type {any} */ e) => (((M[e.id] || {}).sections || []).filter((s) => s.level === 1 && !/trumpet/i.test(s.title)).slice(1).pop() || { title: '' }).title;
    const long = A.find((e) => last(e).length > 44 && last(e).length < 72);
    const words = last(long);
    const lines = (/** @type {Element} */ el) => Math.ceil(el.textContent.length / 40);
    const two = (/** @type {Element} */ el) => !!el.closest('.is-two');
    const size = (name, get) => { const was = Object.getOwnPropertyDescriptor(Element.prototype, name); Object.defineProperty(Element.prototype, name, { configurable: true, get }); return () => Object.defineProperty(Element.prototype, name, was); };
    const undo = [
      size('clientHeight', function () { return this.closest('.ans-runhead') ? (two(this) ? Math.min(2, lines(this)) * 17 : 22) : 0; }),
      size('scrollHeight', function () { return this.closest('.ans-runhead') ? (two(this) ? lines(this) * 17 + 2 : lines(this) * 22) : 0; }),
    ];
    try {
      const rh = open(360, long);
      expect(rh.classList.contains('is-two')).toBe(true);
      expect(rh.querySelector('.ans-runhead-sec').textContent).toBe(words);
    } finally { undo.forEach((f) => f()); }
  });
  it('and for a reader who goes back in short drags, whose finger slips the other way as it lifts', () => {
    const rh = open(360);
    Object.defineProperty(document.querySelector('.screen-scroll'), 'clientHeight', { configurable: true, value: 600 });
    const away = () => rh.classList.contains('is-hidden');
    scrollTo(3000);
    for (const y of [2880, 2883]) scrollTo(y);
    expect(away()).toBe(true);
    for (const y of [2760, 2763]) scrollTo(y);
    expect(away()).toBe(false);
  });
  it('names the topic when the app itself brings the page to a search hit, until the reader reads on', () => {
    const rh = open(360);
    const sc = document.querySelector('.screen-scroll');
    act(() => { sc.dispatchEvent(new Event('vot:landing')); });
    scrollTo(300);
    scrollTo(900);
    expect(rh.classList.contains('is-hidden')).toBe(false);
    act(() => { sc.dispatchEvent(new Event('touchstart')); });
    scrollTo(1000);
    expect(rh.classList.contains('is-hidden')).toBe(true);
  });
  it('sits in a wide bar, and stays while the page is read', () => {
    const rh = open(820);
    expect(rh.classList.contains('is-under')).toBe(false);
    scrollTo(300);
    expect(rh.classList.contains('is-hidden')).toBe(false);
  });
});

describe('AnswersTopic — 0125 E: the site’s navigation words, said plainly', () => {
  const NB = (s) => s.split(String.fromCharCode(160)).join(' ');
  it('the Main Page is "Start here" in rows and "Introduction" in its eyebrow, never "Official website" (Corbin 11-18)', () => {
    const mp = byId.get('answers-main-page');
    expect(NB(answersEyebrow(A, mp).text)).toBe('Introduction');
    expect(answersRunTitle(mp)).toBe('Start here');
    expect(answersPlaceOf(A, 'answers-main-page')).toBe('Start here');
  });
  it('"See left column for all topics / Opens Contents" is one row, "Browse all topics", and opens the landing', () => {
    const mp = byId.get('answers-main-page');
    const i = mp.paragraphs.findIndex((p) => /See left column for all topics/.test(p.text));
    expect(i).toBeGreaterThanOrEqual(0);
    const plan = answersParaPlan(mp, M[mp.id], i);
    expect(plan.kind).toBe('linkrow');
    expect(plan.title).toBe('Browse all topics');
    const el = para(mp, i, M[mp.id]);
    expect(el.textContent).not.toMatch(/left column|Opens Contents/);
    expect(el.querySelector('a[data-ans="contents"]').textContent).toBe('Browse all topics');
    expect(el.hasAttribute('data-sub')).toBe(false);
    expect(mp.paragraphs[i].text).toMatch(/See left column for all topics/);   // the stored line is the site's, unchanged
  });
  it('the Trinity page: the heading is the site’s own "See", the study is a card first, then plain rows', () => {
    const e = byId.get('regarding-the-trinity'), m = M[e.id];
    expect(answersParaPlan(e, m, 0).kind).toBe('sh');
    const h = para(e, 0, m);
    expect(h.tagName).toBe('H2');
    expect(h.textContent).toMatch(/^See:?$/);   // with or without its colon, as the page has it
    expect(e.paragraphs[0].text).toBe('**' + h.textContent + '**');
    const card = para(e, 1, m);
    expect(card.classList.contains('is-card')).toBe(true);
    expect(card.getAttribute('data-sub')).toBe('Study');
    for (let i = 2; i < e.paragraphs.length; i++) {
      cleanup();
      if (e.paragraphs[i].text.startsWith('**')) { expect(para(e, i, m).tagName).toBe('H3'); continue; }   // "Also See"
      const r = para(e, i, m);
      expect(r.classList.contains('is-plain')).toBe(true);
      expect(r.classList.contains('is-card')).toBe(false);
    }
    expect(NB(answersSizeWords(e, m))).toBe(TRINITY);
  });
  it('no other page has a card row (the meta is built from link kinds, not this one id)', () => {
    for (const e of A) {
      if (e.id === 'regarding-the-trinity') continue;
      const m = M[e.id] || {};
      for (let i = 0; i < e.paragraphs.length; i++) {
        const plan = answersParaPlan(e, m, i);
        expect(!!plan.card).toBe(false);
      }
    }
  });
});

describe('AnswersTopic — "All answers" opens every topic', () => {
  it('from a commandment and from the other topics alike: the landing, not the topic\'s own group', () => {
    for (const id of ['there-is-no-other', answersShelfByKey(A, 'other').topics[0].id]) {
    cleanup();
    const member = byId.get(id), nav = { openLanding: vi.fn(), openGroup: vi.fn() };
    render(<AnswersTopic entry={member} entries={A} meta={M[member.id]} metaAll={M} site={null} ready={true} ts2={false} landedPara={-1}
      mainRef={{ current: null }} isRead={() => false} pathOn={false} act={{ cite() {}, jump() {}, source() {}, letter() {} }} nav={nav} />);
    const row = [...document.querySelectorAll('.ans-foot .ans-end-step button')].find((r) => r.textContent === 'All answers');
    expect(row.hasAttribute('aria-label')).toBe(false);
    fireEvent.click(row);
    expect(nav.openLanding).toHaveBeenCalledTimes(1);
    expect(nav.openGroup).not.toHaveBeenCalled();
    expect(document.querySelector('.ans-sheet, [role="dialog"]')).toBeNull();
    }
  });
});

describe('AnswersTopic — a paragraph as the website draws it', () => {
  it('a passage in the paragraph of its dated header: the header small, the words at their own size, one text', () => {
    for (const [id, i] of [['regarding-hell-and-eternal-torment', 46], ['regarding-the-holidays-of-men', 159]]) {
      const e = byId.get(id), el = para(e, i, M[id]);
      const head = el.querySelector('span.ans-metarow');
      expect(head.textContent).toMatch(/^\d+\/\d+\/\d+ From The Lord/);
      expect(head.textContent).not.toContain('Thus says The Lord');
      expect(el.classList.contains('ans-metarow')).toBe(false);
      expect(el.textContent).toBe(answersPlainOf(e.paragraphs[i].text));
      cleanup();
    }
  });
  it('a source line with more to say than its letter\'s title shows the site\'s words; its stored text is as it was', () => {
    const e = byId.get('regarding-obedience'), el = para(e, 94, M[e.id]);
    expect(el.querySelector('.ans-src-s').getAttribute('data-w')).toBe('Addendum to “Obey God”');
    expect(el.querySelector('a').getAttribute('aria-label')).toContain('Addendum to “Obey God”, Volume 4');
    expect(el.textContent).toBe(e.paragraphs[94].text);
  });
  it('two link signs side by side: each says where it leads', () => {
    const e = byId.get('regarding-hell-and-eternal-torment'), m = M[e.id];
    const i = e.paragraphs.findIndex((_p, k) => ((m.bareLinks || {})[k] || []).some((B, n, all) => all[n + 1] && all[n + 1].at === B.at));
    const said = [...para(e, i, m).querySelectorAll('a.ans-bare')].map((a) => a.getAttribute('aria-label'));
    expect(said.length).toBeGreaterThan(1);
    expect(new Set(said).size).toBe(said.length);
    expect(said.join()).not.toContain('the linked page');
  });
  it('no link sign is read out as a piece of a web address, the website\'s old address either', () => {
    const said = new Map();
    for (const e of A) for (const i of Object.keys((M[e.id] || {}).bareLinks || {})) {
      for (const a of para(e, Number(i), M[e.id]).querySelectorAll('a.ans-bare')) said.set(e.id + ':' + i + ' ' + a.getAttribute('aria-label'), a);
      cleanup();
    }
    expect(said.size).toBeGreaterThan(200);
    expect([...said.keys()].filter((s) => /\.php|title=|%[0-9A-F]{2}|https?:/.test(s))).toEqual([]);
    expect([...said.keys()].filter((s) => s.startsWith('woe-to-those-who:183 ')).join()).toContain('Open The State of the Dead and The Fate of the Wicked: ');
  });
  it('a word held to its sign is told from a cite held to one: only the word may break at large text', () => {
    const cls = (/** @type {string} */ id, /** @type {number} */ i) => { const c = [...para(byId.get(id), i, M[id]).querySelectorAll('.cite-hold')].map((x) => [x.className, x.textContent]); cleanup(); return c; };
    expect(cls('regarding-the-mark-of-the-beast', 4)).toContainEqual(['cite-hold', '(2 Thessalonians 2:3)']);
    expect(cls('there-is-no-other', 72)).toContainEqual(['cite-hold has-word', 'COME!']);
    expect(cls('regarding-israel', 29)).toContainEqual(['cite-hold has-stop', '(2 Corinthians 3:14-16)...']);
  });
  it('a sign keeps the word before it in italics, bold or underlined too: at 360 px 129 of 223 could open a line alone', () => {
    let signs = 0; const alone = [];
    for (const e of A) for (const i of Object.keys((M[e.id] || {}).bareLinks || {})) {
      const el = para(e, Number(i), M[e.id]);
      for (const a of el.querySelectorAll('a.ans-bare')) {
        signs++;
        const hold = a.closest('.cite-hold'), first = hold && hold.firstChild;
        if (!first || first === a) alone.push(e.id + ':' + i);
        // one word, or the end of one: what is held must not become a line of its own
        else if (hold.classList.contains('has-word')) expect(first.textContent.trim(), e.id + ':' + i).toMatch(/^\S+$/);
      }
      if (answersParaPlan(e, M[e.id], Number(i)).kind === 'p') expect(el.textContent, e.id + ':' + i).toBe(answersPlainOf(e.paragraphs[i].text));
      cleanup();
    }
    expect(signs).toBeGreaterThan(200);
    expect(alone).toEqual([]);
    const held = para(byId.get('regarding-prophets-true'), 1, M['regarding-prophets-true']).querySelector('.cite-hold.has-word');
    expect(held.innerHTML).toMatch(/^<em>LORD\.<\/em><a /);
  });
  it('a long word breaks after its slashes, never inside a word', () => {
    const e = byId.get('regarding-prophets-true');
    const el = para(e, 133, M[e.id]);
    expect([...el.querySelectorAll('wbr')].map((w) => w.previousSibling.textContent.slice(-1))).toEqual(['/', '/']);
    expect(el.textContent).toBe(answersPlainOf(e.paragraphs[133].text));
  });
  it('each picture holds the place of the file the app ships, and the Holy Days chart is the website\'s present one', () => {
    /** Width and height out of a JPEG's frame header. */
    const size = (/** @type {Buffer} */ b) => { let p = 2; while (!(b[p + 1] >= 0xc0 && b[p + 1] <= 0xc2)) p += 2 + b.readUInt16BE(p + 2); return [b.readUInt16BE(p + 7), b.readUInt16BE(p + 5)]; };
    const seen = {};
    for (const e of A) {
      if (!((M[e.id] || {}).media || []).some((x) => x.kind === 'image')) continue;
      render(<AnswersTopic entry={e} entries={A} meta={M[e.id]} metaAll={M} site={null} ready={true} ts2={false} landedPara={-1}
        mainRef={{ current: null }} isRead={() => false} pathOn={false} act={{ cite() {}, jump() {}, source() {}, letter() {} }} nav={{}} />);
      for (const im of document.querySelectorAll('img[src*="answers-"]')) {
        const f = im.getAttribute('src').split('/').pop().split('?')[0];
        seen[f] = [Number(im.getAttribute('width')), Number(im.getAttribute('height'))];
        expect(seen[f], f).toEqual(size(readFileSync(resolve(DATA, '..', '..', f))));
      }
      cleanup();
    }
    expect(seen['answers-holidays-vs-holy-days.jpg']).toEqual([1440, 1376]);
  });
});

/* studies (12-22): the page of a topic found under "The end & the Kingdom" was headed "8. Thus Says The Lord...". */
/* A plan of topics ends each day on one: under it stood "All answers", which leaves the plan (Back from there is Home), and no
   way on to the day's end, where a letter or a chapter has its Next card (2026-12-27). */
describe('AnswersTopic — in a plan, "Keep reading" goes on to what the plan has next', () => {
  const prior = readingHost();
  afterEach(() => setReadingHost(prior));
  const nav = { openTopic: vi.fn(), go: vi.fn(), openLanding: vi.fn() };
  const foot = (id, place, title, planned = true) => {
    const go = vi.fn(), e = byId.get(id);
    registerReadingList('topicfoot', (list) => ({ id: list, next: () => null, prev: () => null, Bar: () => null }));
    setReadingHost({ tab: () => ({ screen: 'answers-entry', letterId: id, ...(planned ? { listId: 'topicfoot:1', listAt: 'answers:' + id } : {}) }) });
    render(<PageContext.Provider value={{ active: true, id, frame() {}, bar: () => null, ends: { unit: 'topic', prev: null, next: place && { label: 'Next', title, place, onClick: go } } }}>
      <AnswersTopic entry={e} entries={A} meta={M[e.id]} metaAll={M} site={null} ready={true} ts2={false} landedPara={-1}
        mainRef={{ current: null }} isRead={() => false} pathOn={false} findOn={false} act={{ cite() {}, jump() {}, source() {}, letter() {} }} nav={nav} />
    </PageContext.Provider>);
    return { go, rows: [...document.querySelectorAll('.ans-foot-nav .ans-row')], said: [...document.querySelectorAll('.ans-foot-nav .ans-row')].map((r) => [...r.querySelectorAll('.ans-row-sub, .ans-row-title')].map((x) => x.textContent).join(' | ')) };
  };
  const topic = (id) => ({ kind: 'letter', col: 'answers', id });

  it('the end of the day, and a letter, under their own names', () => {
    for (const [place, title] of [[{ kind: 'plan-end', runId: 'r1', day: 0 }, 'End of day 1'], [{ kind: 'letter', col: 'two', id: 'the-wide-path' }, 'The Wide Path']]) {
      const { go, rows, said } = foot('regarding-health', place, title);
      expect(said).toEqual(['Next | ' + title]);
      fireEvent.click(rows[0]);
      expect(go).toHaveBeenCalledTimes(1);
      cleanup();
    }
  });
  it('a topic with its group and size as before; nothing where nothing comes next', () => {
    expect(foot('regarding-health', topic('regarding-sex'), 'Regarding Sex').said).toEqual([expect.stringMatching(/^Next.+ \| Regarding Sex \| 1\spassage/)]);
    cleanup();
    expect(foot('regarding-health', null).said).toEqual([]);
  });
  it('no way up out of the plan: "All answers" is not there, and "Return to" keeps the way back', () => {
    foot('regarding-health', { kind: 'plan-end', runId: 'r1', day: 0 }, 'End of day 1');
    expect([...document.querySelectorAll('.ans-foot-nav button, .ans-foot-nav a')].map((b) => b.textContent)).toEqual(['NextEnd of day 1']);
    cleanup();
    const { rows, said } = foot('false-doctrines-within-the-churches-of-men-regarding', { kind: 'plan-end', runId: 'r1', day: 0 }, 'End of the plan');
    fireEvent.click(rows[said.findIndex((s) => /^Return to/.test(s))]);
    expect([nav.openTopic.mock.calls, nav.go.mock.calls.length]).toEqual([[['answers-main-page', null]], 0]);
  });
  it('"Proceed to" keeps the way back in a plan; outside one both turn the page in place', () => {
    const last = A.find((e) => (answersSiteNav(A, e.id) || {}).end).id, index = answersSiteNav(A, last).proceed.id;
    const tap = (/** @type {string} */ id, /** @type {boolean} */ planned, /** @type {RegExp} */ row) => {
      nav.openTopic.mockClear(); nav.go.mockClear();
      const { rows, said } = foot(id, { kind: 'plan-end', runId: 'r1', day: 0 }, 'x', planned);
      fireEvent.click(rows[said.findIndex((s) => row.test(s))]);
      cleanup();
      return [nav.openTopic, nav.go].map((f) => f.mock.calls.map((c) => c[0]));
    };
    expect(tap(last, true, /^Proceed to/)).toEqual([[index], []]);
    expect(tap(last, false, /^Proceed to/)).toEqual([[], [index]]);
    expect(tap('false-doctrines-within-the-churches-of-men-regarding', false, /^Return to/)).toEqual([[], ['answers-main-page']]);
  });
  it('the site\'s last topic: once to the index where that comes next, else the plan\'s own next above it', () => {
    const last = A.find((e) => (answersSiteNav(A, e.id) || {}).end).id, index = answersSiteNav(A, last).proceed;
    expect(foot(last, topic(index.id), 'x').said).toEqual(['Proceed to: | ' + index.title]);
    cleanup();
    expect(foot(last, { kind: 'plan-end', runId: 'r1', day: 0 }, 'End of the plan').said).toEqual(['Next | End of the plan', 'Proceed to: | ' + index.title]);
  });
});

describe('AnswersTopic — where it stands, and its parts', () => {
  const open = (e, extra) => render(<AnswersTopic entry={e} entries={A} meta={M[e.id]} metaAll={M} site={null} ready={true} ts2={false} landedPara={-1}
    mainRef={{ current: null }} isRead={() => false} pathOn={false} act={{ cite() {}, jump() {}, source() {}, letter() {} }} nav={{}} {...extra} />);
  it('the eyebrow is the name the landing files the topic under, for every topic but the Introduction', () => {
    for (const e of A) if (e.id !== 'answers-main-page') expect(answersEyebrow(A, e).text, e.id).toBe(answersPlaceOf(A, e.id));
    expect(answersEyebrow(A, answersShelfByKey(A, '5').topics[0]).text.split(String.fromCharCode(160)).join(' ')).toBe('Scripture & doctrine');
    expect(answersEyebrow(A, answersShelfByKey(A, '5').topics[0]).shelf.kind).toBe('tstl');
  });
  it('a part ends on one quiet line; the 46 short parts of the False Doctrines index have none', () => {
    open(byId.get('god-speaks-about-the-sabbath'));
    const feet = [...document.querySelectorAll('.ans-part-foot')];
    if (feet.length) expect(feet[0].textContent).toMatch(/^Part 1 of \d+/);
    expect(document.querySelector('.ans-part-foot button')).toBeNull();
    cleanup();
    open(byId.get('false-doctrines-within-the-churches-of-men-regarding'));
    expect(document.querySelectorAll('.ans-sh').length).toBeGreaterThan(40);
    expect(document.querySelector('.ans-part-foot')).toBeNull();
  });
  it('a related row that leads to a whole topic says that topic\'s size, never "In" itself (answers-19)', () => {
    let whole = 0, part = 0;
    for (const e of A) {
      const more = ((M[e.id] || {}).relatedMore || []).filter((r) => r.id);
      if (!more.some((r) => !r.anchor)) continue;
      open(e);
      const all = [...document.querySelectorAll('.ans-foot .ans-textbtn[aria-expanded]')].find((b) => /^Show all/.test(b.textContent));
      if (all) fireEvent.click(all);
      const rows = [...document.querySelectorAll('.ans-foot .ans-row')];
      for (const r of more) {
        const row = rows.find((x) => x.querySelector('.ans-row-title').textContent === r.title);
        const sub = row.querySelector('.ans-row-sub').textContent;
        if (r.anchor) { part++; expect(sub, e.id + ': ' + r.title).toMatch(/^In /); } else { whole++; expect(sub, e.id + ': ' + r.title).toMatch(/\d/); expect(sub).not.toMatch(/^In /); }
      }
      cleanup();
    }
    expect([whole >= 5, part > 0]).toEqual([true, true]);
  });
  it('"Show all" never hides a single row', () => {
    let seven = 0;
    for (const e of A) {
      open(e);
      const box = [...document.querySelectorAll('.ans-foot .ans-textbtn[aria-expanded]')].find((b) => /^Show all/.test(b.textContent));
      if (box) { expect(Number(box.textContent.replace(/\D/g, '')), e.id).toBeGreaterThan(7); seven++; }
      cleanup();
    }
    expect(seven).toBeGreaterThan(0);
  }, 60000);   // draws every topic: 9 s alone, past the 20 s of the rest beside a full run
});