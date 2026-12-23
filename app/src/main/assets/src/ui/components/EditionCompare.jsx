/* ═══════════════════════════════════════════════════════════════════════
   EditionCompare: a reference in every other edition (n166)
   ═══════════════════════════════════════════════════════════════════════
   Under a note card's verse, once its "Compare" is pressed, and in the
   sheet of a verse chosen on the page (VerseSheet, `nkjv`: with the NKJV as
   the first row, since no verse stands above it): the same reference in
   every other edition on this device, each under its short name, then one dim line naming the editions not downloaded, with the
   download. The text is never cut. Nothing is fetched until it is drawn,
   and nothing is downloaded unasked: utils/edition-compare.js reads only
   what is in memory or already on the device.
   ═══════════════════════════════════════════════════════════════════════ */

import { deviceCopy } from '../../utils/device-word.js';
import { translationLabel, translationName, translationLang } from '../../data/translations.js';
import { OfflineEditions, editionBytes, formatEditionBytes } from '../../utils/offline-editions.js';
import { useStoreVersion } from '../../hooks/use-store-version.js';
import { bibleReady, compareEditions, compareParts, compareText, readCompare } from '../../utils/edition-compare.js';

/** @typedef {import('../../utils/edition-compare.js').CompareText} CompareText */

/** Verses one after another, numbered when the passage has more than one. @param {{ verses: { n: number, text: string | null }[] }} props */
export function VerseWords({ verses }) {
  return (
    <>
      {verses.filter((v) => v.text).map((v, i) => (
        <React.Fragment key={v.n}>
          {i ? ' ' : null}
          {verses.length > 1 ? <sup className="sc-compare-vn">{v.n}</sup> : null}
          {v.text}
        </React.Fragment>
      ))}
    </>
  );
}

/** @param {{ code: string, text: CompareText }} props */
function CompareVerses({ code, text }) {
  const many = text.length > 1;
  return (
    <>
      {text.map((part) => (
        <p key={part.label} className="sc-compare-text" dir="auto" lang={translationLang(code, part.verses.map((v) => v.text).join())}>
          {many ? <span className="sc-compare-part">{part.label + ' '}</span> : null}
          {part.verses.some((v) => v.text) ? <VerseWords verses={part.verses} /> : <span className="sc-compare-none">Not in this translation</span>}
        </p>
      ))}
    </>
  );
}

/** @typedef {{ cite: string | null, phase: 'loading' | 'ready', shown: string[], missing: string[], rows: Record<string, CompareText | null | undefined>, none: boolean }} Seen */
/** @type {Seen} */
const NOTHING = { cite: null, phase: 'loading', shown: [], missing: [], rows: {}, none: false };

/** The editions not on the device, and the way to have them: Settings' own "Download all" (OfflineEditions), its progress
 *  told here. Each shows its words above as it lands. @param {{ missing: string[], alone: boolean }} props */
function CompareMissing({ missing, alone }) {
  const { phase, done, total } = OfflineEditions.getState();
  if (phase === 'downloading') return <p className="sc-compare-note" role="status">{'Downloading ' + Math.min(done + 1, total) + ' of ' + total + '…'}</p>;
  if (!missing.length) return alone ? <p className="sc-compare-note">{deviceCopy('No other translations on this phone yet.')}</p> : null;
  return (
    <p className="sc-compare-note">
      {'Not downloaded: ' + missing.map(translationLabel).join(', ') + (phase === 'stopped' ? '. The download stopped. Check your connection, then try again. ' : '. ')}
      <button type="button" className="note-card-link" onClick={() => { void OfflineEditions.downloadAll(); }}>
        {(phase === 'stopped' ? 'Try again' : missing.length > 1 ? 'Download all' : 'Download') + ' (' + formatEditionBytes(editionBytes(missing)) + ')'}
      </button>
    </p>
  );
}

/** @param {{ cite: string | null | undefined, nkjv?: boolean }} props */
export function EditionCompare({ cite, nkjv = false }) {
  const [seen, setSeen] = React.useState(NOTHING);
  useStoreVersion(OfflineEditions);
  const held = OfflineEditions.getState().have.length;   // one more on the device: read again, keeping what is shown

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
      const { shown, missing } = compareEditions();
      if (!parts.length) { setSeen({ ...NOTHING, cite, phase: 'ready', none: true }); return; }
      setSeen((s) => ({ ...s, phase: 'ready', missing, none: false, ...(nkjv ? { shown: ['nkjv', ...shown], rows: { ...s.rows, nkjv: compareText(parts, 'nkjv') } } : { shown }) }));
      await readCompare(cite, parts, shown, (code, text) => {
        setSeen((s) => ({ ...s, rows: { ...s.rows, [code]: text } }));
      }, isLive);
    })();
    return () => { live = false; };
  }, [cite, held, nkjv]);
  const state = seen.cite === cite ? seen : NOTHING;

  if (!cite) return null;
  return (
    <div className="sc-compare" role="group" aria-label="Other translations" aria-busy={state.phase !== 'ready' || state.shown.some((c) => state.rows[c] === undefined)}>
      {state.phase === 'loading' ? <p className="sc-compare-note">Loading…</p> : null}
      {state.none ? <p className="sc-compare-note">This verse can’t be compared.</p> : null}
      {state.shown.map((code) => {
        const text = state.rows[code];
        return (
          <div key={code} className="sc-compare-row">
            <span className="sc-compare-ed">{translationLabel(code)}<span className="sr-only">{', ' + translationName(code)}</span></span>
            {text === undefined ? <p className="sc-compare-text sc-compare-wait">Reading…</p>
              : text === null ? <p className="sc-compare-text sc-compare-none">Couldn’t open this one</p>
                : <div className="sc-compare-body"><CompareVerses code={code} text={text} /></div>}
          </div>
        );
      })}
      {state.phase === 'ready' && !state.none ? <CompareMissing missing={state.missing} alone={state.shown.length <= (nkjv ? 1 : 0)} /> : null}
    </div>
  );
}
