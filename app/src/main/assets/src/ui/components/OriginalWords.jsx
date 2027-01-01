/* A passage in Hebrew or Greek, word by word (drawn by VerseSheet): each word over its English, Hebrew from right to
   left; the one tapped has its card at the sheet's foot, apart from the words, so choosing another moves none. A word
   Strong names by number opens his entry in the same card. */

import { OriginalText } from '../../utils/original-words.js';
import { EmptyState, whole } from './UiParts.jsx';

/** Inside Strong's English: a number with the word it stands for and the stops round it ("G5368 (φιλέω)).", "(H5689);"), or Hebrew or Greek alone. */
const IN_ENGLISH = /(\(?\b[HG]\d+(?: \([\u0370-\u1fff ]+\))?[),.;:]*|[\u0370-\u1fff]+(?: [\u0370-\u1fff]+)*)/;
const NUMBERED = /^(\(?)([HG]\d+)(?: \((.+?)\))?(.*)/;

/** A word without the hyphen or stop that ends it. @param {any} word */
const bare = (word) => word.text.replace(/[\u05be\u05c3,.;·]+$/, '');

/** @param {{ parts: import('../../utils/verse-about.js').VersePart[], tongue: string, run?: string, offset?: number, chosen?: any, word?: number, onSearch?: ((no: string, at: number) => void) | null }} props
 *   run: the words that were tapped on the page, offset: the place in them; chosen: English words of the verse, and what stands round them. tongue:
 *   the language's name. word: the one it opens on, by its place. onSearch: every verse a word stands in */
export function OriginalWords({ parts, tongue, run, offset = 0, chosen, word: first = -1, onSearch }) {
  const [state, setState] = React.useState('');
  const [picked, pick] = React.useState(-1);
  const [trail, setTrail] = React.useState(/** @type {string[]} */ ([]));   // the numbers gone to from the word's card, one from the other
  const setPicked = (/** @type {number} */ k) => { pick(k); setTrail([]); };
  const load = () => {
    setState('');
    Promise.all(parts.map((p) => OriginalText.load(p.bookId))).then(() => setState('ready'), () => setState('failed'));
  };
  React.useEffect(() => { setPicked(first); load(); }, [parts]);   // eslint-disable-line react-hooks/exhaustive-deps -- a new passage only
  const verses = React.useMemo(() => (state === 'ready' ? parts.flatMap(OriginalText.verses) : []), [state, parts]);
  const words = verses.flatMap((v) => v.words);
  const at = picked < 0 && words.length ? (run ? OriginalText.wordAt(words, offset, run) : chosen ? Math.max(0, OriginalText.wordFor(words, chosen)) : 0) : picked;
  const listRef = React.useRef(/** @type {HTMLDivElement | null} */ (null)), cardRef = React.useRef(/** @type {HTMLDivElement | null} */ (null));
  // The card takes its room from the words: the one it is about stays in sight.
  React.useEffect(() => {
    const on = listRef.current && listRef.current.querySelector('[aria-checked="true"]');
    if (on && on.scrollIntoView) on.scrollIntoView({ block: 'nearest' });
  }, [at, state]);
  // Another entry starts at its top, and the keyboard, whose button went with the last one, goes on from there.
  React.useEffect(() => {
    const card = cardRef.current, first = card && card.querySelector('button');
    if (card) card.scrollTop = 0;
    if (first && document.activeElement === document.body) first.focus();
  }, [at, trail]);

  const gone = trail[trail.length - 1];
  const word = gone ? OriginalText.entry(gone) : words[at];
  const scriptOf = (/** @type {any} */ greek) => (greek ? { lang: 'el' } : { lang: 'he', dir: 'rtl' });
  const script = scriptOf(tongue === 'Greek'), greek = word && word.no ? word.no[0] === 'G' : tongue === 'Greek';
  const drawn = (/** @type {string} */ said) => <span {...scriptOf(/[\u0370-\u03ff\u1f00-\u1fff]/.test(said))}>{said}</span>;
  /** English with those words marked as their own tongue: read so aloud, and drawn to its size (app.css .ow-card). @param {string} text */
  const english = (text) => text.split(IN_ENGLISH).map((t, k) => {
    const [, open, no, said, stop] = (k % 2 && NUMBERED.exec(t)) || [];
    if (!no) return k % 2 ? <React.Fragment key={k}>{drawn(t)}</React.Fragment> : t;
    const name = <>{no}{said && <> ({drawn(said)})</>}</>;
    return (
      <span key={k} className="ui-nowrap">
        {open}{no === word.no || OriginalText.entry(no) === null ? name
          : <button type="button" className="note-card-link" onClick={() => { OriginalText.loadEntry(no).then(() => setTrail([...trail, no]), () => {}); }}>{name}</button>}{stop}
      </span>
    );
  });
  const only = word && word.count === '1' && !gone, said = word && (word.count === '1' ? 'Only ' + (gone ? 'once' : 'here') : word.count + ' times');
  const times = onSearch && !only ? <button type="button" className="note-card-link" onClick={() => onSearch(word.no, at)}>{said}</button> : said;
  let i = 0;
  return (
    <>
      <div className="verse-sheet-list" ref={listRef}>
        {state === 'failed' && <EmptyState title={'Couldn’t load the ' + tongue} text="Check your connection, then try again." action={{ label: 'Try again', onClick: load }} />}
        {!state && <p className="sc-compare-note">Loading…</p>}
        <div role="radiogroup" aria-label={tongue}>
          {verses.map((v, k) => (
            <div key={k} className="ow-words" dir={script.dir}>
              {verses.length > 1 && <sup className="sc-compare-vn">{v.n}</sup>}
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
        {word && <p className="sc-compare-note">{whole('STEPBible.org (CC BY) · Strong’s dictionary, 1890')}</p>}
      </div>
      {word && (
        <div className="ow-card" aria-live="polite" ref={cardRef}>
          {gone && <button type="button" className="note-card-link" onClick={() => setTrail(trail.slice(0, -1))}>{english('Back to ' + (trail[1] ? OriginalText.entry(trail[trail.length - 2]).root : bare(words[at])))}</button>}
          <p><b {...scriptOf(greek)}>{gone ? word.root : bare(word)}</b> <i>{word.sound || word.said}</i></p>
          {word.entry && <p className="ow-entry">{english(word.entry)}</p>}
          {word.kjv && <p>{english('In the King James: ' + word.kjv)}</p>}
          {word.grammar && <p>{word.grammar}</p>}
          {word.no && <p>{english(`Strong’s ${word.no}, ${word.root} (${word.said}).`)}{word.count && <> {times} in the {greek ? 'New' : 'Old'} Testament.</>}</p>}
        </div>
      )}
    </>
  );
}
