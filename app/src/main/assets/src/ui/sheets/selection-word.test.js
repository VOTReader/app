/* The words of a selection as a mark keeps them: with a sentence's end comes the close a reader sees there. */
import { describe, it, expect, beforeAll, afterAll, afterEach } from 'vitest';
import { chosenWords } from './selection-word.js';
import { snapSelectionRange } from '../../renderer/annotation-engine.jsx';

const g = /** @type {any} */ (globalThis);
beforeAll(() => { g.snapSelectionRange = snapSelectionRange; });
afterAll(() => { delete g.snapSelectionRange; });
afterEach(() => { document.body.innerHTML = ''; });

/** What a mark holds when the finger went from the start of `from` to the end of `to`.
 *  @param {string} text @param {string} from @param {string} to @param {Element | null} [box] */
function marked(text, from, to, box = null) {
  const s = text.indexOf(from), r = chosenWords(box, text, s, text.indexOf(to, s) + to.length);
  return text.slice(r.start, r.end);
}
/** @param {string} html */
function block(html) {
  document.body.innerHTML = '<div data-hl-key="k">' + html + '</div>';
  const box = /** @type {Element} */ (document.body.firstElementChild);
  return { box, text: box.textContent || '' };
}

describe('chosenWords: a sentence keeps its close', () => {
  const T = 'Restoring you to life.3 Yet My will is made manifest among men. Come! His ways... are not yours, says The Lord: Hear, and live\u2026';

  it('a whole sentence, wherever the finger let go at its end', () => {
    for (const to of ['men', 'men.', 'men. ']) expect(marked(T, 'Yet', to)).toBe('Yet My will is made manifest among men.');
    expect(marked(T, 'Restoring', 'life')).toBe('Restoring you to life.');           // before a footnote's number
    expect(marked(T, 'Restoring', 'Come')).toBe('Restoring you to life.3 Yet My will is made manifest among men. Come!');
    expect(marked(T, 'manifest', 'Come')).toBe('manifest among men. Come!');         // the last sentence is whole
    expect(marked(T, 'Hear', 'live')).toBe('Hear, and live\u2026');
  });

  it('part of a sentence, a comma, and a sentence that goes on: the words only', () => {
    expect(marked(T, 'made', 'men.')).toBe('made manifest among men');
    expect(marked(T, 'His', 'ways...')).toBe('His ways');
    expect(marked(T, 'His', 'yours,')).toBe('His ways... are not yours');
    expect(marked('And he said:', 'And', 'said:')).toBe('And he said');
  });

  it('a choice that goes on in the next verse has whatever sign this one ends with', () => {
    for (const [text, from, is] of /** @type {[string, number, string][]} */ ([['so must the Son of Man be lifted up,', 14, 'Son of Man be lifted up,'], ['and yet do not believe.', 4, 'yet do not believe.'], ['He said, \u201cCome.\u201d ', 9, 'Come.\u201d']])) {
      const r = chosenWords(null, text, from, text.length, true);
      expect(text.slice(r.start, r.end)).toBe(is);
    }
  });

  it('the last word is told apart from the close, for the marks kept without one', () => {
    expect(chosenWords(null, 'Jesus wept.', 0, 11)).toEqual({ start: 0, end: 11, bare: 10 });
    expect(chosenWords(null, 'Jesus wept.', 6, 11)).toEqual({ start: 6, end: 10, bare: 10 });
    expect(chosenWords(null, '... ,', 0, 5).end).toBe(chosenWords(null, '... ,', 0, 5).start);
  });

  it('a closing quotation mark or bracket comes too when the one that opens it is chosen', () => {
    expect(marked('He said, \u201cCome to Me.\u201d And', 'He', 'Me')).toBe('He said, \u201cCome to Me.\u201d');
    expect(marked('He said, "Come to Me." And', 'He', 'Me')).toBe('He said, "Come to Me."');
    expect(marked('He said, \u201cCome to Me.\u201d And', 'Come', 'Me')).toBe('Come to Me.');
    expect(marked('\u201cLet not your heart be troubled.\u201d', 'Let', '\u201d')).toBe('Let not your heart be troubled.');
    expect(marked('He is (as it is written). So', 'He', 'written')).toBe('He is (as it is written).');
    expect(marked('You call Me \u201cMaster\u201d. So', 'You', 'Master')).toBe('You call Me \u201cMaster\u201d.');
    expect(marked('\u201cWhere are you?\u201d he said', 'Where', 'you')).toBe('Where are you?');
    expect(marked('It is \u2018He said, \u201cGo.\u201d\u2019 Then', 'It', 'Go')).toBe('It is \u2018He said, \u201cGo.\u201d\u2019');
  });

  it('a line of a poem, and a Words To Live By line at its <br>, end where they are seen to end', () => {
    const poem = block('<div>Beloved, stand apart from</div><div>this world in word and by deed;</div><div>That you may be set apart...</div><div>and be Mine.</div>');
    expect(marked(poem.text, 'That', 'apart...', poem.box)).toBe('That you may be set apart...');   // the next line's small letter is not its going on
    expect(marked(poem.text, 'and be', 'Mine', poem.box)).toBe('and be Mine.');
    expect(marked(poem.text, 'this', 'deed', poem.box)).toBe('this world in word and by deed');
    expect(marked(poem.text, 'be set', 'apart', poem.box)).toBe('be set apart');
    const words = block('Take your every thought captive.<br><br>That you may be fully set apart!');
    expect(marked(words.text, 'Take', 'captive', words.box)).toBe('Take your every thought captive.');
    expect(marked(words.text, 'thought', 'apart', words.box)).toBe('thought captive.That you may be fully set apart!');
  });

  it('a verse under a title that ends in no stop is a whole sentence (Psalm 119 in the Reina-Valera)', () => {
    const verse = block('<span class="vl vl-t"></span><span class="verse-title">Alef</span><span class="vl vl-p vl-next"> </span>Bienaventurados los perfectos de camino.');
    expect(marked(verse.text, 'Bien', 'camino', verse.box)).toBe('Bienaventurados los perfectos de camino.');
    expect(marked(verse.text, 'Alef', 'camino', verse.box)).toBe('Alef Bienaventurados los perfectos de camino.');
    expect(marked(verse.text, 'los', 'camino', verse.box)).toBe('los perfectos de camino');
  });
});
