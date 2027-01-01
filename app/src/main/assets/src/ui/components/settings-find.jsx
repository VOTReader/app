/* Finding in Settings: while the field holds words every group draws its body in this context, and each row asks
   whether its own words match; if so it shows its place above its name. */

import { SectionLabel } from './UiParts.jsx';

/** @typedef {{ words: string[], group: string, place: string }} SettingsFind */

/** @type {any} */
let ctx = null;
/** The one context (made on first use: React is a page global, not an import, in this bundle). */
export function settingsFindContext() {
  if (!ctx) ctx = React.createContext(/** @type {SettingsFind | null} */ (null));
  return ctx;
}

/** Lower-case word list of any text: "Wi-Fi" gives wi, fi and wifi; quotes and apostrophes drop. @param {string} text */
export function findWordsOf(text) {
  const out = [];
  for (const chunk of String(text || '').toLowerCase().replace(/[’'“”"]/g, '').split(/\s+/)) {
    const parts = chunk.split(/[^a-z0-9]+/).filter(Boolean);
    out.push(...parts);
    if (parts.length > 1) out.push(parts.join(''));
  }
  return out;
}

/** Words that say nothing about which setting is meant ("how do I turn off the streaks"). */
const SMALL_WORDS = new Set(['a', 'an', 'and', 'are', 'at', 'be', 'by', 'can', 'cant', 'change', 'do', 'does', 'doesnt', 'dont', 'for', 'get', 'have', 'how', 'i', 'im', 'in',
  'is', 'it', 'its', 'make', 'me', 'my', 'no', 'not', 'of', 'off', 'on', 'set', 'setting', 'settings', 'so', 'that', 'the', 'there', 'this', 'to', 'too', 'turn', 'turns', 'use', 'very',
  'want', 'when', 'where', 'why', 'with', 'without', 'you', 'your']);

/** What was typed, as the words the rows are asked for: small words drop unless nothing else was typed.
 * @param {string} query @returns {string[]} */
export function typedWords(query) {
  const all = String(query || '').toLowerCase().replace(/[’'“”"?!.,]/g, '').trim().split(/[\s-]+/).filter(Boolean);
  const telling = all.filter((w) => !SMALL_WORDS.has(w));
  return telling.length ? telling : all;
}

/**
 * True when every typed word begins one of the row's: as a mere piece, "a" would match all. "streaks" finds "streak".
 * @param {string[]} typed @param {string} text
 */
export function findMatches(typed, text) {
  const words = findWordsOf(text);
  return typed.every((q) => words.some((w) => w.startsWith(q) || (q.length > 4 && q.endsWith('s') && w === q.slice(0, -1))));
}

/** A row's verdict: show it, and the place to draw above its name while finding (null outside the find).
 * @param {string} text the row's name, line and synonyms */
export function useSettingsFind(text) {
  const find = React.useContext(settingsFindContext());
  if (!find) return { show: true, place: null };
  return { show: findMatches(find.words, text), place: find.place };
}

/**
 * Its label, then a card of rows. While finding the label goes, and the rows say "Group · Section". @param {{ label:
 * string, children: any }} props
 */
export function SettingsSection({ label, children }) {
  const Ctx = settingsFindContext();
  const find = React.useContext(Ctx);
  const card = <div className="settings-card">{children}</div>;
  if (find) return <Ctx.Provider value={{ ...find, place: find.group + ' · ' + label }}>{card}</Ctx.Provider>;
  return <><SectionLabel>{label}</SectionLabel>{card}</>;
}

/**
 * For what isn't a row (Theme, the text size card). `label`: its name while finding.
 * @param {{ text: string, label?: string, children: any }} props
 */
export function Findable({ text, label = '', children }) {
  const f = useSettingsFind(label + ' ' + text);
  if (!f.show) return null;
  if (!f.place) return children;
  return <div className="ws2-found" data-found=""><span className="ws2-place">{f.place}</span>{label ? <span className="settings-row-label ws2-found-name">{label}</span> : null}{children}</div>;
}
