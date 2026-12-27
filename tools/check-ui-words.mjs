#!/usr/bin/env node
/* check-ui-words: the app says little of itself, and a long sentence of ours cannot creep back in.
 * ═══════════════════════════════════════════════════════════════════════
 * Corbin, 12-23: "Make sure you're not adding too much explanatory prose of your own into my app, only tight
 * explanations." And 12-25: "sometimes Claude puts too much of its own words in my app, and I don't like that."
 * docs/WORDS.md says how the app's own words are written; this holds one measurable part of it.
 *
 * It reads every interface source under app/src/main/assets/src (not data/, the published texts; not search/ or
 * styles/, which show no sentences of their own; not tests, fixtures or the *-table.js files a tool writes), takes the words a reader can see (JSX text,
 * the text of an element with its string parts, string literals and template strings outside code-only places such
 * as class names, Settings' find words, SVG paths, CSS selectors and thrown or logged errors) and splits them into
 * sentences. A sentence of more than MAX_WORDS words, or a string or element text of more than MAX_TEXT_WORDS, fails, unless tools/ui-words.allow.json lists it: those are the
 * long sentences there were when this check came, each kept on purpose (a warning before something is lost, a step
 * of the install, a credit, Scripture quoted in a sample). The list only shrinks: an entry whose sentence is gone
 * fails too, so a sentence made shorter is struck from it in the same commit.
 *
 * A new long sentence: say it in fewer words (docs/WORDS.md). If it truly must stand whole, add it to the allow
 * list with `node tools/check-ui-words.mjs --write`, and say why in the commit.
 *
 *   node tools/check-ui-words.mjs           exit 1 and list what is new or gone
 *   node tools/check-ui-words.mjs --list    every long sentence, longest first
 *   node tools/check-ui-words.mjs --write   rewrite the allow list from the tree as it is
 */
import { readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { join, relative, resolve, dirname } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import * as espree from 'espree';

const HERE = dirname(fileURLToPath(import.meta.url));
export const ROOT = resolve(HERE, '..');
export const SRC = 'app/src/main/assets/src';
export const ALLOW_FILE = join(HERE, 'ui-words.allow.json');

/** Words in one sentence before it is too long. The app's errors run 8-14 ("Couldn’t load the Bible. Check your
 *  connection, then try again."); its explanations that said too much ran 16 and more. */
export const MAX_WORDS = 15;
/** Words in one string or one element's text, however many sentences: a paragraph of short sentences is still a
 *  paragraph. The welcome, a setting's line and an error all fit well under it. */
export const MAX_TEXT_WORDS = 35;

const SKIP_DIRS = new Set(['data', 'search', 'styles', 'vendor', 'leak']);
/** Calls whose strings no reader sees as a sentence of ours. */
const SKIP_CALLS = new Set([
  'Error', 'TypeError', 'RangeError', 'SyntaxError', 'warn', 'error', 'info', 'log', 'debug', 'trace', 'fail', 'assert',
  'querySelector', 'querySelectorAll', 'closest', 'matches', 'split', 'startsWith', 'endsWith', 'includes', 'test',
  'match', 'replace', 'indexOf', 'addEventListener', 'removeEventListener', 'postMessage', 'setAttribute', 'getItem',
  'setItem', 'removeItem', 'Set', 'Map',
]);
/** JSX attributes and object keys that hold code, not words. */
const SKIP_KEYS = new Set([
  'className', 'class', 'find', 'd', 'points', 'viewBox', 'id', 'href', 'src', 'style', 'key', 'type', 'role', 'rel',
  'target', 'pattern', 'inputMode', 'autoComplete', 'html', 'innerHTML', 'selector', 'sel',
]);

/** @param {string} dir @param {string[]} out */
function walk(dir, out) {
  for (const e of readdirSync(dir, { withFileTypes: true })) {
    const p = join(dir, e.name);
    if (e.isDirectory()) { if (!SKIP_DIRS.has(e.name)) walk(p, out); }
    else if (/\.(jsx?|mjs)$/.test(e.name) && !/\.(test|fixture)\.|-table\.js$/.test(e.name) && !e.name.startsWith('_entry')) out.push(p);
  }
  return out;
}

/** @param {any} n */
const nameOf = (n) => (!n ? '' : n.type === 'Identifier' || n.type === 'JSXIdentifier' ? n.name
  : n.type === 'Literal' ? String(n.value) : n.type === 'MemberExpression' ? nameOf(n.property)
  : n.type === 'JSXNamespacedName' ? nameOf(n.name) : '');

/** Is a string in a place that holds code? Looks up the nearest few parents. @param {any[]} up */
function codePlace(up) {
  for (const a of up) {
    if (a.type === 'JSXAttribute') return SKIP_KEYS.has(nameOf(a.name)) || nameOf(a.name).startsWith('data-');
    if (a.type === 'Property') return SKIP_KEYS.has(nameOf(a.key));
    if (a.type === 'CallExpression' || a.type === 'NewExpression') return SKIP_CALLS.has(nameOf(a.callee));
    if (a.type === 'TaggedTemplateExpression') return true;
    if (a.type === 'BinaryExpression' && /^[!=]==?$/.test(a.operator)) return true;   // compared, not shown
    if (a.type === 'SwitchCase' || a.type === 'ImportDeclaration' || a.type === 'ExportNamedDeclaration' && a.source) return true;
  }
  return false;
}

/** What an element shows: its text, its string parts, and "…" for any other part. @param {any} el */
function elementText(el) {
  return (el.children || []).map((/** @type {any} */ c) => (c.type === 'JSXText' ? c.value
    : c.type === 'JSXExpressionContainer' ? (c.expression.type === 'Literal' && typeof c.expression.value === 'string' ? c.expression.value
      : c.expression.type === 'JSXEmptyExpression' ? '' : '…')
    : c.type === 'JSXElement' ? elementText(c) : '')).join('');
}

/** A sentence of words a reader reads, not code, a keyword list or a CSS rule. @param {string} s */
export function isProse(s) {
  if (!/\s/.test(s) || /[{}<>=;#$\\|]|=>|\bpx\b|\bvar\(|^\s*[.[:@]/.test(s)) return false;
  if (!/^[\s…(“"‘'«A-Z0-9]/.test(s.trimStart().replace(/^[,.:·)\]–—-]+\s*/, ''))) return false;   // a keyword list is all lower case
  const words = s.split(/\s+/).filter(Boolean);
  return words.filter((w) => /\p{L}/u.test(w)).length >= words.length * 0.6;
}

/** Settings' find words and the like: many words and no stop, comma or quote among them. @param {string} s */
export const isKeywordList = (s) => wordCount(s) >= 8 && !/[.,:;!?’'“”"()…·–—-]/.test(s);

/** A whole string or element text that is code (GLSL, CSS, markup), not words: none of its sentences is read. @param {string} s */
export const isCode = (s) => /[{};<>]|=>|#version|\bvar\(/.test(s);

/** @param {string} text */
export function sentencesOf(text) {
  return text.replace(/\s+/g, ' ').trim().split(/(?<=[.!?…])\s+(?=[“"‘(A-Z0-9])/).map((s) => s.trim()).filter(Boolean);
}

/** @param {string} s */
export const wordCount = (s) => s.split(/\s+/).filter((w) => /[\p{L}\p{N}]/u.test(w)).length;

/**
 * The long sentences of one source text.
 * @param {string} src @param {string} [file] @param {number} [max] @param {number} [maxText]
 * @returns {{ file: string, line: number, words: number, sentence: string }[]}
 */
export function longSentences(src, file = '', max = MAX_WORDS, maxText = MAX_TEXT_WORDS) {
  /** @type {any} */ let ast;
  try { ast = espree.parse(src, { ecmaVersion: 'latest', sourceType: 'module', loc: true, ecmaFeatures: { jsx: true } }); }
  catch (e) { throw new Error(`check-ui-words: ${file} does not parse: ${/** @type {Error} */ (e).message}`); }
  /** @type {Map<string, { file: string, line: number, words: number, sentence: string }>} */
  const found = new Map();
  /** @param {string} text @param {any} node */
  const take = (text, node) => {
    if (isCode(text) || isKeywordList(text)) return;
    const whole = text.replace(/\s+/g, ' ').trim(), all = wordCount(whole);
    if (all > maxText && isProse(whole) && !found.has(whole)) found.set(whole, { file, line: node.loc.start.line, words: all, sentence: whole });
    for (const sentence of sentencesOf(text)) {
      const words = wordCount(sentence);
      if (words > max && isProse(sentence) && !found.has(sentence)) found.set(sentence, { file, line: node.loc.start.line, words, sentence });
    }
  };
  /** Text already read as part of its element's whole text. */
  const inElement = new Set();
  /** @param {any} n @param {any[]} up */
  const visit = (n, up) => {
    if (!n || typeof n.type !== 'string') return;
    if (n.type === 'JSXText') { if (!inElement.has(n)) take(n.value, n); }
    else if (n.type === 'JSXElement' || n.type === 'JSXFragment') {
      const kids = n.children || [];
      if (kids.some((/** @type {any} */ c) => c.type === 'JSXText' && c.value.trim()) && kids.some((/** @type {any} */ c) => c.type !== 'JSXText')) {
        take(elementText(n), n);
        for (const c of kids) if (c.type === 'JSXText') inElement.add(c);
      }
    } else if (n.type === 'Literal' && typeof n.value === 'string' && !codePlace(up)) take(n.value, n);
    else if (n.type === 'TemplateLiteral' && !codePlace(up)) take(n.quasis.map((/** @type {any} */ q) => q.value.cooked).join('…'), n);
    const next = [n, ...up].slice(0, 4);
    for (const k of Object.keys(n)) {
      if (k === 'loc' || k === 'range' || k === 'parent') continue;
      const v = n[k];
      if (Array.isArray(v)) { for (const c of v) visit(c, next); } else if (v && typeof v.type === 'string') visit(v, next);
    }
  };
  visit(ast, []);
  return [...found.values()];
}

/** Every long sentence in the tree under `root`. @param {string} [root] @param {number} [max] */
export function scan(root = ROOT, max = MAX_WORDS) {
  const out = [];
  for (const p of walk(join(root, SRC), []).sort()) {
    const file = relative(join(root, SRC), p).split('\\').join('/');
    out.push(...longSentences(readFileSync(p, 'utf8'), file, max));
  }
  return out;
}

/** @returns {Record<string, string[]>} file → its allowed sentences */
export function readAllow(path = ALLOW_FILE) {
  try { return JSON.parse(readFileSync(path, 'utf8')).allow || {}; } catch (_e) { return {}; }
}

/** What is new (long and not allowed) and what is gone (allowed and no longer there). */
export function compare(found = scan(), allow = readAllow()) {
  const key = (/** @type {string} */ f, /** @type {string} */ s) => f + '\u0000' + s;
  const allowed = new Set(Object.entries(allow).flatMap(([f, list]) => list.map((s) => key(f, s))));
  const here = new Set(found.map((x) => key(x.file, x.sentence)));
  return {
    added: found.filter((x) => !allowed.has(key(x.file, x.sentence))),
    gone: Object.entries(allow).flatMap(([file, list]) => list.filter((s) => !here.has(key(file, s))).map((sentence) => ({ file, sentence }))),
  };
}

/** @param {{ file: string, sentence: string }[]} found */
export function allowDoc(found) {
  /** @type {Record<string, string[]>} */ const allow = {};
  for (const x of found) (allow[x.file] = allow[x.file] || []).push(x.sentence);
  return {
    about: `Interface sentences over ${MAX_WORDS} words, and texts over ${MAX_TEXT_WORDS}, that stand on purpose (tools/check-ui-words.mjs). The list only shrinks.`,
    allow,
  };
}

function main() {
  const arg = process.argv[2] || '';
  const found = scan();
  if (arg === '--write') { writeFileSync(ALLOW_FILE, JSON.stringify(allowDoc(found), null, 2) + '\n'); console.log(`check-ui-words: ${found.length} long sentences written to ${relative(ROOT, ALLOW_FILE)}`); return; }
  if (arg === '--list') { for (const x of [...found].sort((a, b) => b.words - a.words)) console.log(`${x.words}\t${x.file}:${x.line}\t${x.sentence}`); return; }
  const { added, gone } = compare(found);
  for (const x of added) console.error(`NEW  ${x.file}:${x.line} (${x.words} words) ${x.sentence}`);
  for (const x of gone) console.error(`GONE ${x.file}: ${x.sentence}`);
  if (added.length || gone.length) {
    console.error(`check-ui-words: ${added.length} new long sentence(s), ${gone.length} gone from the allow list. Say it in fewer words (docs/WORDS.md), or update the list with --write and say why.`);
    process.exit(1);
  }
  console.log(`check-ui-words: OK (${found.length} long sentences, all allowed; otherwise at most ${MAX_WORDS} words a sentence, ${MAX_TEXT_WORDS} a text)`);
}

if (import.meta.url === pathToFileURL(process.argv[1] || '').href) main();
