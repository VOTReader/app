/* ═══════════════════════════════════════════════════════════════════════
   PlayerWords — the words of the reading in the full player: the whole letter
   or chapter in a box of its own, the clause the voice is in bright and the
   rest dim, scrolling with the voice (Corbin 10-27: "leave most of the screen
   for the text"). A tap on a clause plays from it, as on the page; "Open the
   letter ›" ("Open the chapter ›") goes to the page itself.
   Cluster D, beside AudioManagerSheet; a song's words are SongPlayer's.

   The clauses come from the same timing rows the read-along wash paints
   (liveFragments), and the words from the letter's own blocks in the text
   domain those rows are measured in (segment-dom-text, format-b-dom-text), so
   the box and the page can never disagree about what is being read. A letter
   goes by the clause; a Bible chapter by the verse (its timings are verse
   onsets), in the words of the edition the recording reads.
   ═══════════════════════════════════════════════════════════════════════ */

import { AudioPlayer } from '../../utils/audio-player.js';
import { editionChapter, holdTranslation, isTranslationLoaded, loadTranslation } from '../../data/translations.js';
import { STUDY_BIBLE_VOL, resolveBibleAudio } from '../../utils/audio-track.js';
import { editionBookId } from '../../data/scripture-resolution.js';
import { segmentsDomPieces } from '../../utils/segment-dom-text.js';
import { formatBDomPieces, formatBOffsetMap } from '../../utils/format-b-dom-text.js';
import { audioSyncStore, audioSyncSectionsStore, bibleSyncStore, loadAudioSync, loadBibleSync } from '../../utils/sync-loaders.js';
import { fragmentAt, liveBibleFragments, liveFragments } from './ReadAlongHighlight.jsx';
import { useCorporaVersion, useStoreVersion } from '../../hooks/use-store-version.js';
import { useFollowWords, useLiveIndex } from '../../hooks/use-live-words.js';
import { pageWord } from '../../utils/reading-order.js';
import { UiIcon } from './UiIcon.jsx';
import { quotesKept } from './VerseLines.jsx';

/** About how many characters a voice reads a second: where the last row ends when no row follows it. */
const CHARS_PER_SECOND = 14;

/**
 * @typedef {{ t: string, row: number }} Piece a run of words and the timing row that reads it (-1: none does)
 * @typedef {{ kind: '' | 'head' | 'title', n?: number, lead?: boolean, tight?: boolean, pieces: Piece[] }} Para lead: read before the first
 *   timed clause; tight: the next line of the paragraph before it, with no room between them
 */

/**
 * The letter, entry or study chapter a "volKey:id" key names; null until its corpus lands.
 * @param {string | null | undefined} key @returns {any}
 */
export function unitOfKey(key) {
  const at = typeof key === 'string' ? key.indexOf(':') : -1;
  if (at < 1) return null;
  const g = /** @type {any} */ (globalThis);
  const id = key.slice(at + 1);
  if (key.slice(0, at) === 'study') {
    for (const st of Array.isArray(g.BIBLE_STUDIES) ? g.BIBLE_STUDIES : []) {
      const ch = ((st && st.chapters) || []).find((/** @type {any} */ c) => c && c.id === id);
      if (ch) return ch;
    }
    return null;
  }
  const col = g.COL_BY_KEY && typeof g.COL_BY_KEY.get === 'function' ? g.COL_BY_KEY.get(key.slice(0, at)) : null;
  if (!col || typeof g.colLetterArr !== 'function') return null;
  const list = g.colLetterArr(col) || [];
  const pre = typeof g.colPreface === 'function' ? g.colPreface(col) : null;
  return list.find((/** @type {any} */ l) => l && l.id === id) || (pre && pre.id === id ? pre : null);
}

/**
 * A poem's lines as the page draws them (tools/audio-fragments-lib.mjs blockDomainText): one <div> a line, so their
 * text abuts with no separator ("heal;" + "And though"); a poem kept as bare segments draws each one as a line, its
 * leading newline away.
 * @param {any} b @returns {any[][]}
 */
function poemLines(b) {
  if (Array.isArray(b.lines)) return b.lines.map((ln) => (Array.isArray(ln) ? ln : []));
  return (b.segments || []).map((seg) => [{ ...seg, v: String((seg && seg.v) || '').replace(/^\n/, '') }]);
}

/**
 * One block's words as the box draws them, cut where its timing rows begin and end. The rows' offsets are the drawn
 * page's (a Format B paragraph's are its raw text's, projected by formatBOffsetMap); a footnote's number keeps its
 * place in them and is not drawn, and a line's end is a line break.
 * @param {any} unit @param {number} bi the block (or paragraph) @param {Array<[number, any[]]>} rows its rows, each with its index
 * @returns {Piece[]}
 */
function blockPieces(unit, bi, rows) {
  /** @type {Array<{ text: string, fn?: boolean, seam?: boolean, gap?: boolean }>} */
  let drawn = [];
  let toDom = (/** @type {number} */ o, /** @type {boolean} */ _end) => o;
  if (Array.isArray(unit.blocks)) {
    const b = unit.blocks[bi] || {};
    if (b.type === 'poetry' || (!b.segments && Array.isArray(b.lines))) {
      for (const line of poemLines(b)) { if (drawn.length) drawn.push({ text: '', seam: true }); drawn = drawn.concat(segmentsDomPieces(line)); }
    } else drawn = b.segments ? segmentsDomPieces(b.segments) : [{ text: typeof b.text === 'string' ? b.text : '' }];
  } else {
    const raw = String((unit.paragraphs[bi] || {}).text || '');
    drawn = formatBDomPieces(raw);
    toDom = formatBOffsetMap(raw).toDom;
  }
  let text = '';
  /** What each character draws: itself, nothing (a footnote's number), or itself after the line breaks before it. @type {string[]} */
  const cells = [];
  let breaks = 0;
  const seams = new Set();
  for (const p of drawn) {
    if (p.seam) { breaks++; seams.add(text.length); continue; }
    for (const c of p.text) {
      cells.push(p.fn ? '' : (text ? '\n'.repeat(Math.min(2, breaks)) : '') + c);
      if (!p.fn) breaks = 0;
      text += c;
    }
  }
  /** @type {Array<[number, number, number]>} */
  const spans = [];
  for (const [i, r] of rows) {
    if (r[2] < 0) { spans.push([0, text.length, i]); continue; }
    let a = Math.max(0, Math.min(text.length, toDom(r[2], false)));
    let z = Math.max(a, Math.min(text.length, toDom(r[3], true)));
    // A row a character off its word (an older alignment) still lights whole words, and never the next line's.
    while (a > 0 && a < text.length && !seams.has(a) && /\S/.test(text[a]) && /\S/.test(text[a - 1])) a--;
    while (z > a && z < text.length && !seams.has(z) && /\S/.test(text[z - 1]) && /\S/.test(text[z])) z++;
    if (z > a) spans.push([a, z, i]);
  }
  spans.sort((x, y) => x[0] - y[0] || x[2] - y[2]);
  /** @type {Piece[]} */
  const out = [];
  const add = (/** @type {number} */ a, /** @type {number} */ z, /** @type {number} */ row) => {
    const t = cells.slice(a, z).join('');
    if (t) out.push({ t, row });
  };
  let at = 0;
  for (const [a, z, i] of spans) {
    if (a > at) add(at, a, -1);
    if (z > at) add(Math.max(at, a), z, i);
    at = Math.max(at, z);
  }
  add(at, text.length, -1);
  return out;
}

/** The blocks that hold no words to read along (a picture, the prophecies' own list). */
const NO_WORDS = new Set(['prophecy-group', 'cover-image', 'study-image']);
/** A heading's words, or a header line's, to tell whether it only repeats the title. @param {any} t */
const bare = (t) => String(t || '').replace(/\s*\([^)]*\)/g, '').replace(/[’']/g, "'").replace(/\s+/g, ' ').trim().toLowerCase();

/**
 * A letter's words, paragraph by paragraph: what the voice reads before the body, in the page's order (the dream it interprets,
 * who it is from, to whom it was spoken, for whom, its note line, the question it answers), then its blocks. A header line keeps its
 * own line break. A line that only repeats the title is left out: the title stands above.
 * @param {any} unit @param {any[] | null} rows @returns {Para[]}
 */
export function unitParas(unit, rows) {
  const title = bare(unit.title);
  // A header line may be segments, for a note's number or a link in it: its words, without the number.
  const head = [unit.from, unit.spoken, unit.forLine, unit.noteLine, unit.metaAddendum && 'Addendum to ' + unit.metaAddendum, unit.preamble]
    .map((l) => (Array.isArray(l) ? l.map((s) => (s.t === 'fn' ? '' : String(s.v || s.label || ''))).join('') : l))
    .map((s) => (typeof s === 'string' ? s.trim().replace(/[^\S\n]+/g, ' ') : '')).filter((s) => s && bare(s) !== title);
  /** @type {Para[]} */
  const out = [];
  for (const b of Array.isArray(unit.sectionIntro) ? unit.sectionIntro : []) {
    const t = b.segments ? segmentsDomPieces(b.segments).filter((p) => !p.fn).map((p) => p.text).join('') : String(b.text || '');
    if (t) out.push({ kind: b.type === 'heading' ? 'title' : '', lead: true, pieces: [{ t, row: -1 }] });
  }
  if (head.length) out.push({ kind: 'head', lead: true, pieces: [{ t: head.join('\n'), row: -1 }] });
  /** @type {Map<number, Array<[number, any[]]>>} */
  const by = new Map();
  (rows || []).forEach((r, i) => { if (!by.has(r[1])) by.set(r[1], []); by.get(r[1]).push([i, r]); });
  (unit.blocks || unit.paragraphs || []).forEach((/** @type {any} */ b, /** @type {number} */ bi) => {
    if (!b || NO_WORDS.has(b.type)) return;
    const pieces = blockPieces(unit, bi, by.get(bi) || []);
    if (!pieces.length || (b.type === 'heading' && bare(pieces.map((p) => p.t).join('')) === title)) return;
    out.push({ kind: b.type === 'heading' ? 'title' : '', ...(b.tight ? { tight: true } : null), pieces });
  });
  return out;
}

/**
 * The text edition whose words a Bible recording reads ('kjv', 'web'), or '' for the NKJV base and the study
 * Matthew (the Scriptures of Truth reads the study's own text, which the base already is for Matthew).
 * @param {any} track @returns {string}
 */
function bibleTextEdition(track) {
  const ed = resolveBibleAudio({ track }).paint;
  const tr = ed && typeof ed.translation === 'string' ? ed.translation : '';
  return tr && tr !== 'nkjv' && tr.lastIndexOf('vot-', 0) !== 0 ? tr : '';
}

/** His own reading of Matthew: its words are the study's, not the Bible's Matthew. */
const isStudyKey = (/** @type {string} */ key) => key.startsWith(STUDY_BIBLE_VOL + ':');

/**
 * A Bible chapter's words, verse by verse, as the edition its recording reads has them (the NKJV base until that edition
 * loads): the WEB has no Acts 8:37, and the end of Romans at 14:24-26. Empty until the Bible lands.
 * @param {any} track @param {any[] | null} rows @returns {Para[]}
 */
export function chapterParas(track, rows) {
  const g = /** @type {any} */ (globalThis);
  if (typeof g.resolveVerseText !== 'function') return [];
  const type = isStudyKey(track.key) ? 'study' : 'bible', bookId = editionBookId(track.key.slice(track.key.indexOf(':') + 1));
  const chapter = AudioPlayer.bibleChapterOfTrack(track);
  const own = editionChapter(bookId, chapter, bibleTextEdition(track));
  const rowOf = new Map((rows || []).map((r, i) => [r[1], i]));
  const last = Math.max(0, ...(own ? own.map((v) => v.n) : rowOf.keys()));
  /** @type {Para[]} */
  const out = [];
  for (let n = 1; ; n++) {
    let t = '';
    try {
      t = (own ? own.find((v) => v.n === n)?.text : g.resolveVerseText({ type, bookId, chapter, verse: n })) || '';
    } catch (_e) { t = ''; }
    if (!t && n > last) return out;
    if (t) out.push({ kind: '', n, pieces: [{ t: String(t).replace(/\{\{ref:([^}]*)\}\}/g, '$1').replace(/\s+/g, ' ').trim(), row: rowOf.has(n) ? rowOf.get(n) : -1 }] });
  }
}

/** One paragraph; `now` is the lit row when it stands here, so a new clause redraws two paragraphs, not the letter. */
const Paragraph = React.memo(function Paragraph(/** @type {{ para: Para, now: number, lit: boolean }} */ { para, now, lit }) {
  return (
    <p className={'np-words-p' + (para.kind ? ' is-' + para.kind : '') + (para.tight ? ' is-tight' : '') + (lit ? ' is-now' : '')}>
      {para.n ? <><span className="np-words-n">{para.n}</span>{' '}</> : null}
      {para.pieces.map((p, i) => (p.row < 0 ? quotesKept(p.t) : <span key={i} data-row={p.row} className={p.row === now ? 'is-now' : undefined}>{quotesKept(p.t)}</span>))}
    </p>
  );
});

/**
 * @param {{ track: any, time: number, title: string, onOpen: (() => void) | null }} props onOpen null: no page to open
 */
export function PlayerWords({ track, time, title, onOpen }) {
  // The timings and the texts are lazy files: asked for when the box shows, which draws again as they land.
  const timings = useStoreVersion(audioSyncStore) + '.' + useStoreVersion(audioSyncSectionsStore) + '.' + useStoreVersion(bibleSyncStore);
  const corpora = useCorporaVersion();
  const [landed, setLanded] = React.useState(0);
  const at = Number(time) || 0;
  const sectionKey = track && track.key == null ? AudioPlayer.sectionLetterKeyAt(track, at) || AudioPlayer.sectionOpeningKey(track) : null;
  const key = sectionKey || (track && track.key) || '';
  const chapter = track && track.key ? AudioPlayer.bibleChapterOfTrack(track) : 0;
  const bible = chapter > 0;
  const paint = bible ? resolveBibleAudio({ track }).paint : null;
  const bibleVolKey = paint ? paint.volKey : '';
  const edition = bible ? bibleTextEdition(track) : '';
  React.useEffect(() => {
    const g = /** @type {any} */ (globalThis);
    const want = bible ? (isStudyKey(key) ? g.__loadMatthewCorpus : g.__loadBibleCorpus) : key.startsWith('study:') ? g.loadBibleStudies : g.__loadVotCorpus;
    if (key && !bible) void loadAudioSync();
    if (key && typeof want === 'function') Promise.resolve(want()).then(() => setLanded((n) => n + 1), () => {});
  }, [key, bible]);
  React.useEffect(() => { if (bibleVolKey) void loadBibleSync(bibleVolKey); }, [bibleVolKey]);
  // Held while the box shows it, so a translation switch does not free the edition underneath.
  React.useEffect(() => {
    if (!edition) return undefined;
    const letGoOf = holdTranslation(edition);
    if (!isTranslationLoaded(edition)) Promise.resolve(loadTranslation(edition)).then(() => setLanded((n) => n + 1), () => {});
    return letGoOf;
  }, [edition]);
  const { rows, paras, find } = React.useMemo(() => {
    const got = !track ? null : bible ? liveBibleFragments(track) : liveFragments(track, sectionKey);
    const unit = bible ? null : unitOfKey(key);
    return {
      rows: got,
      paras: bible ? chapterParas(track, got) : unit ? unitParas(unit, got) : [],
      find: got ? (/** @type {number} */ t) => fragmentAt(got, t) : null,
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- the stores' versions stand for the files read here
  }, [track && track.url, key, chapter, timings, corpora, landed]);
  const now = useLiveIndex(find, at);
  // How far the voice is through the lit row, 0..1: from its onset to the next row's.
  const through = () => {
    if (now < 0) return Math.max(0, Math.min(1, at / rows[0][0]));   // what is read before the first of them
    const start = rows[now][0];
    const next = rows[now + 1] ? rows[now + 1][0] : 0;
    const chars = paras.reduce((n, p) => n + p.pieces.reduce((m, q) => m + (q.row === now ? q.t.length : 0), 0), 0);
    return Math.max(0, Math.min(1, (at - start) / (next > start ? next - start : Math.max(2, chars / CHARS_PER_SECOND))));
  };
  // Before the first timed clause the voice reads the header lines, and the words that stand before the body.
  const heading = !!rows && !!rows.length && now < 0 && at > 0 && !!paras.length && !!paras[0].lead;
  const box = useFollowWords(key + '|' + chapter, now, { through: heading || (rows && now >= 0) ? through : undefined });
  if (!paras.length && !onOpen) return null;
  const hear = (/** @type {any} */ e) => {
    const el = e.target && e.target.closest ? e.target.closest('[data-row]') : null;
    const sel = typeof window.getSelection === 'function' ? window.getSelection() : null;
    if (!el || !rows || (sel && !sel.isCollapsed)) return;   // words nobody reads, or words being selected
    box.letGo();
    AudioPlayer.seek(rows[Number(el.dataset.row)][0]);
  };
  const cue = 'Open the ' + pageWord(key);
  return (
    <div className="song-lyrics-card np-words">
      <div className="song-lyrics-head">
        <span>{paras.length ? 'Reading now' : ''}</span>
        {onOpen ? (
          <button type="button" className="ui-link audio-manager-jump" onClick={onOpen}
            aria-label={cue + ' — ' + (title || 'this recording') + '; playback continues'}>
            {cue}<UiIcon name="chev" size="sm" className="ui-inline-chev" />
          </button>
        ) : null}
      </div>
      <div className={'song-lyrics-lines np-words-lines' + (now >= 0 || heading ? ' is-live' : '')} ref={box.ref} tabIndex={0} role="region" aria-label="The words being read"
        onTouchStart={box.hand} onTouchMove={box.hand} onWheel={box.hand} onKeyDown={box.hand} onClick={hear}>
        {paras.map((p, i) => <Paragraph key={i} para={p} now={p.pieces.some((q) => q.row === now) ? now : -1} lit={heading && !!p.lead} />)}
      </div>
    </div>
  );
}
