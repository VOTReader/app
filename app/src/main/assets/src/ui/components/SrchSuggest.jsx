/* ═══════════════════════════════════════════════════════════════════════
   SrchSuggest — the thing itself, offered while its name is typed (2026-12-23)
   ═══════════════════════════════════════════════════════════════════════
   One card under the tabs, in the page's own flow: the thing at the left, where it is at the right. search/suggest.js
   says what it holds; the arrow keys walk it from the box, which keeps the focus (the ARIA combobox pattern), so the
   mousedown only keeps the focus there and a click picks (a screen reader and a keyboard send no mousedown).
   ═══════════════════════════════════════════════════════════════════════ */

/* The "/" shortcuts by their plain names, in the order "/" alone lists them; the last two are found as they are typed.
   Keyed by the engine's own label (search-data.js COMMANDS). */
const COMMANDS = /** @type {Array<[string, string]>} */ ([
  ['Random verse or letter', 'Surprise me'], ['Go home', 'Go to Read'], ['Go to scriptures', 'The Bible'], ['Go to volumes', 'The Volumes of Truth'],
  ['Open settings', 'Settings'], ['Show search help', 'Search help'], ['Clear search history', 'Clear recent searches'],
  ['Clear current search', 'Clear this search'], ['Rebuild search index', 'Repair search'],
]);
const SLASH_ALONE = 7;

/** The shortcuts as they are listed: by their plain names, each with what is typed for it. @param {any[]} list @param {string} q */
export function slashListing(list, q) {
  const at = (/** @type {any} */ x) => COMMANDS.findIndex((c) => c[0] === x.label);
  return list.filter((x) => at(x) < SLASH_ALONE || q !== '/').sort((a, b) => at(a) - at(b))
    .map((x) => ({ ...x, label: (COMMANDS[at(x)] || ['', x.label])[1], hint: x.query }));
}

/** @param {{ rows: any[], active: number, onPick: (row: any) => void }} props */
export function SrchSuggest({ rows, active, onPick }) {
  return (
    <div className="srch-suggest" id="srch-suggest-list" role="listbox" aria-label="Suggestions">
      {rows.map((s, i) => (
        <button key={s.kind + s.label + s.hint} type="button" id={'srch-sug-' + i} role="option" aria-selected={i === active} tabIndex={-1}
          className={'srch-suggest-item' + (i === active ? ' active' : '')} onMouseDown={(e) => e.preventDefault()} onClick={() => onPick(s)}>
          <span className="srch-suggest-label">{s.label}</span>
          <span className="srch-suggest-hint">{s.hint}</span>
        </button>
      ))}
    </div>
  );
}
