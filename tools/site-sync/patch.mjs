/**
 * site-sync: a change written into a data file, and nothing else in it touched.
 *
 * The corpus files are literals in four hands (quoted JSON two spaces deep, Volume Two's bare keys, one line per entry,
 * a compact note here and there). So a file is never printed anew: the old value and the new one are walked together
 * down the file's own syntax tree, and only the literal, element or property that differs is written, in the style of
 * the lines around it.
 *
 *   patchValue(src, node, was, now)   the edits that turn the node's value `was` into `now`
 *   applyEdits(src, edits)
 *   valueOf(node), findEntry(ast, varName, id), parse(src)
 */
import * as acorn from 'acorn';

/** @typedef {{ at: number, end: number, text: string }} Edit */

/** @param {string} src */
export const parse = (src) => acorn.parse(src, { ecmaVersion: 'latest', sourceType: src.includes('\nexport ') ? 'module' : 'script' });

/** @param {any} p */
const keyOf = (p) => (p.key.type === 'Identifier' ? p.key.name : String(p.key.value));

/** A literal node's value. @param {any} n @returns {any} */
export function valueOf(n) {
  if (!n) return undefined;
  switch (n.type) {
    case 'Literal': return n.value;
    case 'ArrayExpression': return n.elements.map(valueOf);
    case 'ObjectExpression': return Object.fromEntries(n.properties.map((/** @type {any} */ p) => [keyOf(p), valueOf(p.value)]));
    case 'UnaryExpression': return -valueOf(n.argument);
    case 'TemplateLiteral': return n.quasis.map((/** @type {any} */ q) => q.value.cooked).join('');
    default: throw new Error('not a literal: ' + n.type);
  }
}

/** The value node of a top-level `var NAME = ...`. @param {any} ast @param {string} name */
export function findVar(ast, name) {
  for (const s of ast.body) {
    const d = (s.type === 'ExportNamedDeclaration' ? s.declaration : s);
    if (d && d.type === 'VariableDeclaration') for (const v of d.declarations) if (v.id.name === name) return v.init;
  }
  return null;
}

/** An entry's node: the variable's own object, or the element of its array with this id. @param {any} ast @param {string} name @param {string} id */
export function findEntry(ast, name, id) {
  const v = findVar(ast, name);
  if (!v) return null;
  const has = (/** @type {any} */ n) => n && n.type === 'ObjectExpression' && n.properties.some((/** @type {any} */ p) => keyOf(p) === 'id' && p.value.value === id);
  return v.type === 'ArrayExpression' ? v.elements.find(has) || null : has(v) ? v : null;
}

/** @param {any} a @param {any} b */
export const equal = (a, b) => JSON.stringify(a) === JSON.stringify(b);

/** The column a line starts its first character at. @param {string} src @param {number} at */
function indentAt(src, at) {
  const line = src.lastIndexOf('\n', at - 1) + 1;
  return /^[ \t]*/.exec(src.slice(line, at))?.[0] || '';
}

/** How a file writes its literals: seen in the node's own neighbours. @param {string} src @param {any} node */
function styleOf(src, node) {
  const text = src.slice(node.start, node.end);
  const first = node.type === 'ObjectExpression' && node.properties[0];
  const bare = first ? first.key.type === 'Identifier' : /[{,]\s*[a-z][A-Za-z]*:/.test(text.replace(/"(?:[^"\\]|\\.)*"/g, '""'));
  return { bare, flat: !text.includes('\n'), tight: /[^\\]":[^ ]/.test(text) || /^\[\[?\{"/.test(text) };
}

const str = (/** @type {string} */ s) => JSON.stringify(s);
/**
 * A value as this file would write it. @param {any} v @param {string} pad the column its line starts at
 * @param {{ bare: boolean, flat: boolean, tight: boolean }} st
 */
export function print(v, pad, st) {
  if (v === null || typeof v !== 'object') return typeof v === 'string' ? str(v) : String(v);
  const colon = st.tight ? ':' : ': ', comma = st.tight ? ',' : ', ';
  const key = (/** @type {string} */ k) => (st.bare && /^[A-Za-z_$][\w$]*$/.test(k) ? k : str(k));
  if (st.flat) {
    if (Array.isArray(v)) return '[' + v.map((/** @type {any} */ x) => print(x, pad, st)).join(comma) + ']';
    const body = Object.keys(v).map((k) => key(k) + colon + print(v[k], pad, st)).join(comma);
    return st.tight || !body ? '{' + body + '}' : '{ ' + body + ' }';
  }
  if (st.bare) {                                                // Volume Two: a segment, a note, a link on one line
    const small = (/** @type {any} */ x) => x === null || typeof x !== 'object' || (!Array.isArray(x) && Object.values(x).every((y) => typeof y !== 'object' || (y && !Array.isArray(y) && Object.values(y).every((z) => typeof z !== 'object'))));
    if (small(v)) return print(v, pad, { ...st, flat: true });
  }
  const inner = pad + '  ';
  if (Array.isArray(v)) return v.length ? '[\n' + v.map((x) => inner + print(x, inner, st)).join(',\n') + (st.bare ? ',' : '') + '\n' + pad + ']' : '[]';
  const ks = Object.keys(v);
  return ks.length ? '{\n' + ks.map((k) => inner + key(k) + ': ' + print(v[k], inner, st)).join(',\n') + (st.bare ? ',' : '') + '\n' + pad + '}' : '{}';
}

/** Longest common subsequence of equal elements. @param {any[]} a @param {any[]} b @returns {Array<[number, number]>} */
function common(a, b) {
  const A = a.map((x) => JSON.stringify(x)), B = b.map((x) => JSON.stringify(x));
  const n = A.length, m = B.length, L = Array.from({ length: n + 1 }, () => new Int32Array(m + 1));
  for (let i = n - 1; i >= 0; i--) for (let j = m - 1; j >= 0; j--) L[i][j] = A[i] === B[j] ? L[i + 1][j + 1] + 1 : Math.max(L[i + 1][j], L[i][j + 1]);
  /** @type {Array<[number, number]>} */ const out = [];
  for (let i = 0, j = 0; i < n && j < m;) { if (A[i] === B[j]) { out.push([i, j]); i++; j++; } else if (L[i + 1][j] >= L[i][j + 1]) i++; else j++; }
  return out;
}

/** What stands between two neighbours in a list, comma and all. @param {string} src @param {any[]} els @param {any} node */
function between(src, els, node) {
  if (els.length > 1) return src.slice(els[0].end, els[1].start);
  const open = src.slice(node.start + 1, els[0].start);
  return ',' + (open || (src.includes('": ') ? ' ' : ''));
}

/**
 * @param {string} src @param {any} node @param {any} was @param {any} now @param {string[]} [order] where a new key goes: the keys in the file's usual order
 * @returns {Edit[]}
 */
export function patchValue(src, node, was, now, order = []) {
  if (equal(was, now)) return [];
  const st = styleOf(src, node), pad = indentAt(src, node.start);
  if (node.type === 'ArrayExpression' && Array.isArray(now)) return patchList(src, node, was, now, order, st, pad);
  if (node.type === 'ObjectExpression' && now && typeof now === 'object' && !Array.isArray(now)) return patchObject(src, node, was, now, order, st, pad);
  return [{ at: node.start, end: node.end, text: print(now, pad, st) }];
}

/** @param {string} src @param {any} node @param {any[]} was @param {any[]} now @param {string[]} order @param {any} st @param {string} pad @returns {Edit[]} */
function patchList(src, node, was, now, order, st, pad) {
  const els = node.elements;
  if (!els.length || !now.length) return [{ at: node.start, end: node.end, text: print(now, pad, { ...st, flat: st.flat && !!els.length }) }];
  /** @type {Edit[]} */ const out = [];
  const pairs = [...common(was, now), /** @type {[number, number]} */ ([was.length, now.length])];
  let i = 0, j = 0;
  for (const [x, y] of pairs) {
    const both = Math.min(x - i, y - j);
    for (let k = 0; k < both; k++) out.push(...patchValue(src, els[i + k], was[i + k], now[j + k], order));   // changed in place
    if (x > i + both) out.push(cut(els, i + both, x));          // gone
    if (y - j > both) out.push(insertAfter(src, node, i + both - 1, now.slice(j + both, y)));   // new ones, after the element before them
    i = x + 1; j = y + 1;
  }
  return out;
}
/** New elements for a list that has some, after its element `after` (-1: before the first), written as their neighbours are.
 * @param {string} src @param {any} node the list @param {number} after @param {any[]} add @returns {Edit} */
export function insertAfter(src, node, after, add) {
  const els = node.elements, sep = between(src, els, node), col = sep.includes('\n') ? sep.slice(sep.lastIndexOf('\n') + 1) : indentAt(src, node.start);
  const one = styleOf(src, els[0]);
  const texts = add.map((v) => print(v, col, { ...one, flat: one.flat && !(v && typeof v === 'object' && sep.includes('\n') && !one.bare && hasLines(v)) }));
  return after >= 0 ? { at: els[after].end, end: els[after].end, text: texts.map((t) => sep + t).join('') } : { at: els[0].start, end: els[0].start, text: texts.map((t) => t + sep).join('') };
}
/** Takes neighbours from..to-1 out of a list, with the commas they leave behind. @param {any[]} els @param {number} from @param {number} to @returns {Edit} */
const cut = (els, from, to) => (to < els.length ? { at: els[from].start, end: els[to].start, text: '' } : { at: from ? els[from - 1].end : els[from].start, end: els[to - 1].end, text: '' });
/** A block or an entry (something with lists of its own) is never one line in a file that breaks lines. @param {any} v */
const hasLines = (v) => Object.values(v).some((x) => Array.isArray(x) && x.length > 0);

/** @param {string} src @param {any} node @param {any} was @param {any} now @param {string[]} order @param {any} st @param {string} pad @returns {Edit[]} */
function patchObject(src, node, was, now, order, st, pad) {
  const props = node.properties;
  if (!props.length || !Object.keys(now).length) return [{ at: node.start, end: node.end, text: print(now, pad, { ...st, flat: Object.keys(now).length ? st.tight : true }) }];
  const sep = between(src, props, node), col = sep.includes('\n') ? sep.slice(sep.lastIndexOf('\n') + 1) : pad;
  const names = props.map(keyOf);
  /** @type {Edit[]} */ const out = [];
  for (let k = 0; k < props.length; k++) {
    if (names[k] in now) { out.push(...patchValue(src, props[k].value, was[names[k]], now[names[k]], order)); continue; }
    let to = k + 1;
    while (to < props.length && !(names[to] in now)) to++;
    out.push(cut(props, k, to));
    k = to - 1;
  }
  const one = styleOf(src, node), key = (/** @type {string} */ k) => (one.bare && /^[A-Za-z_$][\w$]*$/.test(k) ? k : str(k));
  const ks = Object.keys(now);
  /** @type {Map<number, string[]>} */ const add = new Map();
  ks.forEach((k, idx) => {
    if (names.includes(k)) return;
    // after the nearest key before it that the file has: in the usual order where one is given, else in the value's own
    const seq = order.includes(k) ? order : ks, from = order.includes(k) ? order.indexOf(k) : idx;
    let at = -1;
    for (let q = from - 1; q >= 0 && at < 0; q--) if (seq[q] in now) at = names.indexOf(seq[q]);
    add.set(at, [...(add.get(at) || []), key(k) + (one.tight ? ':' : ': ') + print(now[k], col, { ...one, flat: one.flat || (typeof now[k] !== 'object') })]);
  });
  for (const [at, texts] of add) {
    if (at >= 0) out.push({ at: props[at].end, end: props[at].end, text: texts.map((t) => sep + t).join('') });
    else out.push({ at: props[0].start, end: props[0].start, text: texts.map((t) => t + sep).join('') });
  }
  return out;
}

/** @param {string} src @param {Edit[]} edits */
export function applyEdits(src, edits) {
  let out = src;
  for (const e of [...edits].sort((x, y) => y.at - x.at || y.end - x.end)) out = out.slice(0, e.at) + e.text + out.slice(e.end);
  return out;
}
