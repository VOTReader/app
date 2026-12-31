/* ═══════════════════════════════════════════════════════════════════════
   EditionCompare: a reference in every other edition (n166)
   ═══════════════════════════════════════════════════════════════════════
   Under a note card's verse, once its "Compare" is pressed, and in the
   sheet of a verse chosen on the page (VerseSheet, `nkjv`: with the NKJV
   among them, since no verse stands above it, or one in the study's words): the same reference in every
   other edition on this device, the reader's own first, each under its short
   name (those with the same words, letter for letter, under one), then every
   edition that is not here yet, by its whole name: a tap brings that one and
   its words stand where its name did (12-23: until then the only way to see
   the King James beside the NKJV was to download all of them, 67 MB). What is
   brought stays on the device, as the worker keeps every edition it fetches.
   The text is never cut, a row never moves while it is open, and nothing is
   fetched unasked.
   ═══════════════════════════════════════════════════════════════════════ */

import { gapSpan, translationLabel, translationName, translationLang } from '../../data/translations.js';
import { OfflineEditions, editionCodes, editionsSize } from '../../utils/offline-editions.js';
import { useStoreVersion, useStoreVersionByName } from '../../hooks/use-store-version.js';
import { focusPlace } from '../../utils/focus-return.js';
import { citedLabel } from '../../utils/passage-copy.js';
import { quotesKept } from './VerseLines.jsx';
import { bibleReady, compareEditions, compareParts, readCompare } from '../../utils/edition-compare.js';

/** @typedef {import('../../utils/edition-compare.js').CompareText} CompareText */

/** Verses one after another, numbered when the passage has more than one; one the edition leaves out, or a run the Septuagint has not, says so in its place, which no copy takes (passage-copy.js).
 *  @param {{ verses: import('../../utils/edition-compare.js').CompareText[0]['verses'], place?: string }} props  place: what their keys begin with (VerseLines.jsx quotesKept) */
export function VerseWords({ verses, place }) {
  return (
    <>
      {verses.map((v, i) => {
        const n = verses.length > 1 ? <sup className="sc-compare-vn">{v.gap ? gapSpan(v.gap) : v.n}</sup> : null;
        return (
          <React.Fragment key={v.n}>
            {i ? ' ' : null}
            {v.text ? <>{n}{quotesKept(v.text, place && place + v.n)}</> : <span className="sc-compare-none">{n}{v.gap ? v.gap.words : 'Not in this translation'}</span>}
          </React.Fragment>
        );
      })}
    </>
  );
}

/** @param {{ code: string, text: CompareText }} props */
function CompareVerses({ code, text }) {
  const many = text.length > 1;
  const placeOf = (/** @type {string} */ label) => { const p = code === 'orig' ? compareParts(label)[0] : null; return p ? 'bible:' + p.bookId + ':' + p.chapter + ':' : ''; };
  return (
    <>
      {text.map((part) => (
        <p key={part.label} className="sc-compare-text" data-copy-ref={part.label + ' (' + citedLabel(translationLabel(code)) + ')'} dir="auto" lang={translationLang(code, part.verses.map((v) => v.text).join())}>
          {many ? <span className="sc-compare-part">{part.label + ' '}</span> : null}
          <VerseWords verses={part.verses} place={placeOf(part.label)} />
        </p>
      ))}
    </>
  );
}

/**
 * order: the rows, those on the device when it opened first; away: how many of them stand first
 * asked: the editions tapped to be brought
 * @typedef {{ cite: string | null, phase: 'loading' | 'ready', order: string[], away: number, missing: string[], asked: string[], rows: Record<string, CompareText | null | undefined>, none: boolean }} Seen
 */
/** @type {Seen} */
const NOTHING = { cite: null, phase: 'loading', order: [], away: 0, missing: [], asked: [], rows: {}, none: false };

/** All of them at once, for reading with no signal: Settings' own "Download all" (OfflineEditions), its progress told here.
 *  Nothing where the browser keeps nothing. @param {{ missing: string[] }} props */
function CompareAll({ missing }) {
  const { phase, done, total } = OfflineEditions.getState();
  if (phase === 'downloading') return <p className="sc-compare-note" role="status">{'Downloading ' + Math.min(done + 1, total) + ' of ' + total + '…'}</p>;
  if (phase === 'unsupported' || missing.length < 2) return null;
  return (
    <p className="sc-compare-note">
      {phase === 'stopped' ? 'The download stopped. Check your connection, then try again. ' : null}
      <button type="button" className="note-card-link" onClick={() => { void OfflineEditions.downloadAll(); }}>
        {(phase === 'stopped' ? 'Try again' : 'Download all') + ' (' + editionsSize(missing) + ')'}
      </button>
    </p>
  );
}

/** The translations are those in the reader's list; one that changed meanwhile is a comparison begun anew.
 *  @param {{ cite: string | null | undefined, nkjv?: boolean }} props */
export function EditionCompare(props) {
  useStoreVersion(OfflineEditions);
  return <Compared key={editionCodes().join()} {...props} />;
}

/** @param {Parameters<typeof EditionCompare>[0]} props */
function Compared({ cite, nkjv = false }) {
  const [seen, setSeen] = React.useState(NOTHING);
  const held = OfflineEditions.getState().have.length;   // one more on the device: read again, keeping what is shown
  useStoreVersionByName('__bibleCorpus');
  const bible = bibleReady();   // its file refused, then here after all: read again too
  const now = React.useRef(cite);
  now.current = cite;
  React.useEffect(() => () => { now.current = null; }, []);
  /** @param {string} code @param {CompareText | null} text */
  const put = (code, text) => setSeen((s) => ({ ...s, rows: { ...s.rows, [code]: text } }));

  React.useEffect(() => {
    if (!cite) return undefined;
    let live = true;
    const isLive = () => live;
    setSeen((s) => (s.cite === cite ? s : { ...NOTHING, cite }));
    (async () => {
      const w = /** @type {any} */ (window);
      if (!bibleReady() && typeof w.__loadBibleCorpus === 'function') {
        try { await w.__loadBibleCorpus(); } catch (_e) { /* the parts below come back empty */ }
      }
      try { await OfflineEditions.check(); } catch (_e) { /* the store says what it can */ }
      if (!live) return;
      const parts = compareParts(cite);
      const { shown, missing } = compareEditions(nkjv, parts);
      if (!parts.length) { setSeen({ ...NOTHING, cite, phase: 'ready', none: true }); return; }
      setSeen((s) => ({ ...s, phase: 'ready', missing, none: false,
        ...(s.order.length ? {} : { order: [...shown, ...missing], away: shown.length }) }));
      await readCompare(cite, parts, shown, put, isLive);
    })();
    return () => { live = false; };
  }, [cite, held, nkjv, bible]);
  const state = seen.cite === cite ? seen : NOTHING;

  // The name he pressed goes as its words come, and a voice and a keyboard were left on nothing: "Reading…", and never the
  // verse (TalkBack on the S22, 12-23). They stand on the row then; on the name again, when it could not be opened.
  const boxRef = React.useRef(/** @type {HTMLDivElement | null} */ (null));
  const pressed = React.useRef('');
  React.useEffect(() => {
    const code = pressed.current, on = document.activeElement;
    if (!code || state.rows[code] === undefined) return;
    pressed.current = '';
    const row = boxRef.current && /** @type {HTMLElement | null} */ (boxRef.current.querySelector('[data-ed="' + code + '"]'));
    if (!row || (on && on !== document.body && on.isConnected)) return;
    if (row.tagName === 'BUTTON') row.focus({ preventScroll: true }); else focusPlace(row);
  }, [state.rows]);

  /** One edition he tapped: its file is fetched, which leaves it on the device, and its words take its row. @param {string} code */
  const bring = async (code) => {
    const at = /** @type {string} */ (cite);
    const isLive = () => now.current === at;
    pressed.current = code;
    setSeen((s) => ({ ...s, asked: [...s.asked, code], rows: { ...s.rows, [code]: undefined } }));
    await readCompare(at, compareParts(at), [code], (c, text) => {
      if (text) put(c, text);
      else setSeen((s) => ({ ...s, asked: s.asked.filter((x) => x !== c), rows: { ...s.rows, [c]: null } }));
    }, isLive);
    if (isLive()) await OfflineEditions.check();
  };

  if (!cite) return null;
  /** Still to be asked for: a row that is its name. @param {string} code */
  const away = (code) => !state.rows[code] && state.missing.includes(code) && !state.asked.includes(code);
  // What a row is by: its words, or its name while it has none. One brought just now keeps the place it was tapped in.
  const by = state.order.map((code, i) => {
    const text = i < state.away && state.rows[code];
    return text && text.some((p) => p.verses.some((v) => v.text)) ? JSON.stringify(text) : code;
  });
  return (
    <div ref={boxRef} className="sc-compare" role="group" aria-label="Other translations" aria-busy={state.phase !== 'ready' || state.order.some((c) => state.rows[c] === undefined && !away(c))}>
      {state.phase === 'loading' ? <p className="sc-compare-note">Loading…</p> : null}
      {state.none ? <p className="sc-compare-note">This verse can’t be compared.</p> : null}
      {state.order.map((code, i) => {
        if (by.indexOf(by[i]) < i) return null;
        const text = state.rows[code], codes = state.order.filter((_, k) => by[k] === by[i]);
        const hint = i === state.away && state.order.some(away) ? <p className="sc-compare-note">Tap a translation to read it here.</p> : null;
        if (away(code)) {
          return (
            <React.Fragment key={code}>
              {hint}
              <button type="button" className="sc-compare-row sc-compare-get" data-ed={code} onClick={() => { void bring(code); }}>
                <span className="sc-compare-ed">{translationLabel(code)}</span>
                <span className="sc-compare-name">{translationName(code)}{text === null ? <span className="sc-compare-none">Couldn’t open it. Check your connection, then tap to try again.</span> : null}</span>
              </button>
            </React.Fragment>
          );
        }
        return (
          <React.Fragment key={code}>
            {hint}
            <div className={'sc-compare-row' + (codes.length > 2 ? ' is-many' : '')} data-ed={code}>
              <span className="sc-compare-ed">{codes.map(translationLabel).join(', ')}<span className="sr-only">{', ' + codes.map(translationName).join(', ')}</span></span>
              {text === undefined ? <p className="sc-compare-text sc-compare-wait" role="status">Reading…</p>
                : text === null ? <p className="sc-compare-text sc-compare-none">Couldn’t open this one</p>
                  : <div className="sc-compare-body"><CompareVerses code={code} text={text} /></div>}
            </div>
          </React.Fragment>
        );
      })}
      {state.phase === 'ready' && !state.none ? <CompareAll missing={state.missing} /> : null}
    </div>
  );
}
