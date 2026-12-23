/* ═══════════════════════════════════════════════════════════════════════
   OriginalWords — a passage in Hebrew or Greek, word by word (bundle-b, for its room; VerseSheet draws it)
   ═══════════════════════════════════════════════════════════════════════
   Each word stands over its English, in the order the verse has them, Hebrew
   from right to left. The one tapped has its card at the foot of the sheet:
   how it is said, Strong's entry, how the King James puts it, its grammar.
   The card stands apart from the words, so choosing another moves none.
   ═══════════════════════════════════════════════════════════════════════ */

import { OriginalText } from '../../utils/original-words.js';
import { tongueOf } from '../../utils/book-category.js';

/** @param {{ parts: import('../../utils/verse-about.js').VersePart[], offset?: number, Empty: any }} props  offset: the place in
 *   the first verse's text that was tapped on the page. Empty: UiParts' EmptyState, which is bundle-d's */
export function OriginalWords({ parts, offset = 0, Empty }) {
  const [state, setState] = React.useState('');
  const [picked, setPicked] = React.useState(-1);
  const load = () => {
    setState('');
    Promise.all(parts.map((p) => OriginalText.load(p.bookId))).then(() => setState('ready'), () => setState('failed'));
  };
  React.useEffect(() => { setPicked(-1); load(); }, [parts]);   // eslint-disable-line react-hooks/exhaustive-deps -- a new passage only
  const verses = React.useMemo(() => (state === 'ready' ? parts.flatMap(OriginalText.verses) : []), [state, parts]);
  const words = verses.flatMap((v) => v.words);
  const at = picked < 0 && verses.length ? OriginalText.wordAt(verses[0].words, offset) : picked;
  const listRef = React.useRef(/** @type {HTMLDivElement | null} */ (null));
  // The card takes its room from the words: the one it is about stays in sight.
  React.useEffect(() => {
    const on = listRef.current && listRef.current.querySelector('[aria-checked="true"]');
    if (on && on.scrollIntoView) on.scrollIntoView({ block: 'nearest' });
  }, [at, state]);

  const word = words[at];
  const tongue = tongueOf(parts[0].bookId);
  const script = tongue === 'Hebrew' ? { lang: 'he', dir: 'rtl' } : { lang: 'el' };
  let i = 0;
  return (
    <>
      <div className="verse-sheet-list" ref={listRef}>
        {state === 'failed' ? <Empty title={'Couldn’t load the ' + tongue} text="Check your connection, then try again." action={{ label: 'Try again', onClick: load }} /> : null}
        {!state ? <p className="sc-compare-note">Loading…</p> : null}
        <div role="radiogroup" aria-label={tongue}>
          {verses.map((v, k) => (
            <div key={k} className="ow-words" dir={script.dir}>
              {verses.length > 1 ? <sup className="sc-compare-vn">{v.n}</sup> : null}
              {v.words.map((w) => {
                const me = i++;
                return (
                  <button key={me} type="button" className="ow-word" role="radio" aria-checked={me === at} onClick={() => setPicked(me)}>
                    <span {...script}>{w.text}</span>{' '}
                    <span className="ow-english" dir="ltr">{w.english}</span>
                  </button>
                );
              })}
            </div>
          ))}
        </div>
        {word ? <p className="sc-compare-note">STEPBible.org (CC BY) · Strong’s dictionary, 1890</p> : null}
      </div>
      {word ? (
        <div className="ow-card" aria-live="polite">
          <p><b {...script}>{word.text.replace(/[\u05be\u05c3,.;·]+$/, '')}</b> <i>{word.sound}</i></p>
          {word.entry ? <p>{word.entry}</p> : null}
          {word.kjv ? <p className="ow-more">In the King James: {word.kjv}</p> : null}
          <p className="ow-more">{word.grammar}</p>
          {word.no ? <p className="ow-more">Strong’s {word.no}, <span {...script}>{word.root}</span> ({word.said}). {word.count === '1' ? 'Only here' : word.count + ' times'} in the {tongue === 'Hebrew' ? 'Old' : 'New'} Testament.</p> : null}
        </div>
      ) : null}
    </>
  );
}
