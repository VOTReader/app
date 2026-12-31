// The texts a song's words are held against: every Letter and every Bible chapter the app ships, read from the app's own
// data files on each run, so a Letter the app gains tomorrow is matched tomorrow and nothing is copied. Hidden Manna is
// not read: no list, search or file may name it.
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';

/** data file -> [the app's collection key, the arrays in it] */
const LETTER_FILES = [
  ['volume-one', 'one', ['LETTERS_V1_PREFACE', 'LETTERS_V1']], ['volume-two', 'two', ['LETTERS']],
  ['volume-three', 'three', ['LETTERS_V3_PREFACE', 'LETTERS_V3']], ['volume-four', 'four', ['LETTERS_V4_PREFACE', 'LETTERS_V4']],
  ['volume-five', 'five', ['LETTERS_V5_PREFACE', 'LETTERS_V5']], ['volume-six', 'six', ['LETTERS_V6_PREFACE', 'LETTERS_V6']],
  ['volume-seven', 'seven', ['LETTERS_V7_PREFACE', 'LETTERS_V7']], ['lords-rebuke', 'rebuke', ['LETTERS_REBUKE_PREFACE', 'LETTERS_REBUKE']],
  ['letters-flock', 'flock', ['LETTERS_FLOCK_PREFACE', 'LETTERS_FLOCK']], ['letters-timothy', 'timothy', ['LETTERS_TIMOTHY_PREFACE', 'LETTERS_TIMOTHY']],
  ['wtlb-one', 'wtlb1', ['WTLB_ONE']], ['wtlb-two', 'wtlb2', ['WTLB_TWO']], ['the-blessed', 'blessed', ['THE_BLESSED']],
  ['holy-days', 'holydays', ['HOLY_DAYS']],
];
/** Every translation a song may follow. They are compared one by one, never mixed into one text. */
const BIBLES = [['bible-kjv', 'BIBLE_KJV'], ['bible-web', 'BIBLE_WEB'], ['bible-bsb', 'BIBLE_BSB'], ['bible-asv', 'BIBLE_ASV'],
  ['bible-hnv', 'BIBLE_HNV'], ['bible-rkjv', 'BIBLE_RKJV'], ['bible-rnkjv', 'BIBLE_RNKJV'], ['bible-ylt', 'BIBLE_YLT'],
  ['matthew-plain', null], ['bible-rvr', 'BIBLE_RVR']];

/** The names the flock writes in more ways than one, and what a singer or a listener writes as one word or as two. */
const SAME = new Map(Object.entries({
  yahshua: 'yahushua', yeshua: 'yahushua', yahusha: 'yahushua', yahoshua: 'yahushua', yahushuah: 'yahushua', yahooshua: 'yahushua', yashua: 'yahushua',
  yehushua: 'yahushua', yehoshua: 'yahushua', yahweh: 'yahuwah', yahveh: 'yahuwah', yhwh: 'yahuwah', yahushuas: 'yahushuas', yahshuas: 'yahushuas',
  mashiach: 'hamashiach', hamashiak: 'hamashiach', hamashiac: 'hamashiach', immanuel: 'immanu el', emmanuel: 'immanu el',
  hallelujah: 'halleluyah', alleluia: 'halleluyah', halleluia: 'halleluyah', ok: 'okay', oh: 'o', ohh: 'o', everyone: 'every one', anyone: 'any one',
  forevermore: 'for evermore', cannot: 'can not', cant: 'can not', wont: 'will not', dont: 'do not', doesnt: 'does not', didnt: 'did not', isnt: 'is not',
  arent: 'are not', wasnt: 'was not', werent: 'were not', shant: 'shall not', wouldnt: 'would not', couldnt: 'could not', shouldnt: 'should not',
  havent: 'have not', hasnt: 'has not', hadnt: 'had not', im: 'i am', ive: 'i have', youre: 'you are', youve: 'you have', theyre: 'they are',
  theyve: 'they have', weve: 'we have', youll: 'you will', theyll: 'they will', til: 'until', till: 'until', mt: 'mount', judgement: 'judgment',
  iz: 'is', wuz: 'was', glorey: 'glory', wer: 'were', judgements: 'judgments', 144000: 'one hundred forty four thousand', colour: 'color', saviour: 'savior', honour: 'honor', neighbour: 'neighbor',
}));
const NUMBERS = ['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve'];

/** @param {string} s @returns {string[]} the words of a text, as compared: no case, accents, marks or [stage directions] */
export function words(s) {
  const t = String(s || '').normalize('NFKD').replace(/[\u0300-\u036f\u200b-\u200f\u202a-\u202e\u2060-\u2069\ufeff]/g, '').toLowerCase()
    .replace(/\{\{[^}]*\}\}/g, ' ').replace(/\[[^\]]*\]/g, ' ').replace(/&/g, ' and ').replace(/[\u2018\u2019\u02bc'`]/g, '')
    .replace(/(\d),(\d)/g, '$1$2');
  const out = [];
  for (const w of t.match(/[a-z0-9\u0590-\u05ff\u0400-\u04ff]+/g) || []) {
    const n = /^\d{1,2}$/.test(w) && Number(w) <= 12 ? NUMBERS[Number(w)] : w;
    for (const x of (SAME.get(n) || n).split(' ')) out.push(x);
  }
  return out;
}

/** A line's pieces as one text. The files drop the space where the type changes ("the eyes of" | "this" | "generation"). */
const segText = (segs) => (Array.isArray(segs) ? segs : []).reduce((all, s) => {
  const v = !s || s.t === 'stanza-break' || s.t === 'fn' ? ' ' : String(s.v || s.label || '');
  return all + (/[a-z0-9]$/i.test(all) && /^[a-z0-9]/i.test(v) ? ' ' : '') + v;
}, '');
function blockText(b) {
  if (!b) return '';
  if (Array.isArray(b.segments)) return segText(b.segments);
  if (Array.isArray(b.lines)) return b.lines.map((ln) => (typeof ln === 'string' ? ln : segText(ln))).filter(Boolean).join('\n');
  return typeof b.text === 'string' ? b.text : '';
}
/** Where a question ends and His answer begins. */
const ANSWER = /\[The Lord (?:answered|replied)/i;
/** Lines wholly in bold at the top of an entry: its heading ("**The Blessed**", "**(Excerpts from The Volumes of Truth)**"). */
const HEADING = /^(?:[_\s]*\*\*[^*\n]+\*\*[_\s]*(?:\n|$))+/;
/** How many words stand before what is sung: a heading, or the question The Lord was asked. @param {any} x @param {string} all */
function leadOf(x, all) {
  const answer = all.search(ANSWER);
  if (answer > 0) return words(all.slice(0, answer)).length;
  const first = String((Array.isArray(x.paragraphs) && x.paragraphs[0] && x.paragraphs[0].text) || '');
  const top = HEADING.exec(first);
  return top && top[0].length < first.length ? words(paraText({ text: top[0] })).length : 0;
}
const paraText = (p) => String((p && p.text) || '').replace(/\{\{[^}]*\}\}/g, ' ').replace(/[*_]+/g, '');

function run(dir, file) {
  const ctx = vm.createContext({});
  vm.runInContext(fs.readFileSync(path.join(dir, file + '.js'), 'utf8'), ctx, { filename: file + '.js' });
  return (name) => vm.runInContext('typeof ' + name + ' === "undefined" ? null : ' + name, ctx);
}

/**
 * @typedef {{ key: string, kind: 'letter' | 'bible', title: string, w: string[], head: number, lead?: number }} Text
 *   key 'volKey:letterId' or 'book:chapter'; w its words, the page's own head (title, date, who spoke) first; head = how many;
 *   lead = how many words after it stand before what is sung: an entry's heading, or the question The Lord was asked
 * @param {string} dir the app's src/data @returns {Text[]}
 */
export function loadTexts(dir) {
  /** @type {Text[]} */
  const out = [];
  for (const [file, col, names] of LETTER_FILES) {
    const get = run(dir, file);
    for (const name of names) {
      const val = get(name);
      for (const x of Array.isArray(val) ? val : val ? [val] : []) {
        if (!x || typeof x.id !== 'string' || !x.id) continue;
        const parts = [];
        for (const b of Array.isArray(x.blocks) ? x.blocks : []) parts.push(blockText(b));
        for (const p of Array.isArray(x.paragraphs) ? x.paragraphs : []) parts.push(paraText(p));
        const body = words(parts.join('\n'));
        if (!body.length) continue;
        const head = words([x.title, x.date, x.from, x.spoken, x.forLine].filter(Boolean).join('\n')), lead = leadOf(x, parts.join('\n'));
        out.push({ key: col + ':' + x.id, kind: 'letter', title: String(x.title || x.id), w: head.concat(body), head: head.length, ...(lead ? { lead } : {}) });
      }
    }
  }
  const letters = out.length;
  if (letters < 500) throw new Error('only ' + letters + ' Letters read from ' + dir);
  const chapter = (book, ch, text) => {
    const w = words(text);
    if (w.length) out.push({ key: book + ':' + ch, kind: 'bible', title: book + ' ' + ch, w, head: 0 });
  };
  for (const [file, name] of BIBLES) {
    if (!fs.existsSync(path.join(dir, file + '.js'))) continue;
    const raw = fs.readFileSync(path.join(dir, file + '.js'), 'utf8');
    const get = run(dir, file);
    const obj = get(name || (/^(?:var|const)\s+(\w+)/m.exec(raw) || [])[1] || 'undefined');
    if (!obj || typeof obj !== 'object') continue;
    if (Array.isArray(obj.chapters)) { for (const c of obj.chapters) chapter('matthew', c.num, sectionText(c)); continue; }
    for (const [book, chs] of Object.entries(obj)) {
      if (!chs || typeof chs !== 'object') continue;
      for (const [ch, vs] of Object.entries(chs)) if (Array.isArray(vs)) chapter(book, ch, vs.map((v) => (v && v.text) || '').join(' '));
    }
  }
  const books = run(dir, 'books')('BOOKS');
  for (const [book, b] of Object.entries(books || {})) for (const c of (b && b.chapters) || []) chapter(book, c.num, sectionText(c));
  return out;
}
const sectionText = (c) => (c.sections || []).map((s) => (s.verses || []).map((v) => v.text || '').join(' ')).join(' ')
  || (c.verses || []).map((v) => v.text || '').join(' ');
