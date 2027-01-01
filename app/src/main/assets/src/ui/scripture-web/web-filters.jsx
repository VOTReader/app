/* The Scripture Web's filters: the legend's chips, the Filters sheet and the pill that names what is on. What is
   filtered out stays as a ghost (filters.js). They are the canon's: My Web has none, and the masks are cleared while it
   is up. */

import { filterMasks, filterLabels, filtersOn, setFilterMasks, NO_FILTERS, DISTANCE_LABEL, TESTAMENT_LABEL, STRENGTH_LABEL }
  from '../../utils/scripture-web/filters.js';
import { prophecySet } from '../../utils/scripture-web/frame-set.js';
import { bucketDrawCount } from '../../utils/scripture-web/decode.js';
import { IconFrame, UiIcon } from '../components/UiIcon.jsx';

/** @typedef {import('../../utils/scripture-web/filters.js').WebFilters} WebFilters */

/**
 * A stored set of filters, kept only when every field is one the sheet can set: a saved spot from an older build opens
 * with none rather than a broken filter.
 * @param {any} f @returns {WebFilters | null}
 */
export function validFilters(f) {
  if (!f || typeof f !== 'object') return null;
  const one = (v, list) => list.indexOf(v) >= 0;
  const book = (v) => Number.isInteger(v) && v >= -1 && v < 66;
  if (!one(f.distance, ['all', 'near', 'middle', 'far']) || !one(f.testament, ['all', 'oo', 'on', 'nn'])
    || !one(f.strength, ['all', 'strong', 'strongest']) || typeof f.cited !== 'boolean'
    || typeof f.prophecy !== 'boolean' || !book(f.fromBook) || !book(f.toBook)) return null;
  return { distance: f.distance, cited: f.cited, prophecy: f.prophecy, testament: f.testament,
    fromBook: f.fromBook, toBook: f.toBook, strength: f.strength };
}

/**
 * How many lines the web shows at a density, as the List counts them (pick.js nearbyThreads): threads and prophecies,
 * one that is both once, less what the masks hide.
 * @param {any} g @param {import('../../utils/scripture-web/decode.js').Density} density
 * @param {import('../../utils/scripture-web/filters.js').FilterMasks | null} [masks]
 */
export function linesShown(g, density, masks) {
  const { count, twin, arcOf } = prophecySet(g);
  let n = 0;
  for (const b of g.buckets) {
    const end = b.off + bucketDrawCount(b, density);
    if (masks) for (let i = b.off; i < end; i++) n += masks.threads[i];
    else n += end - b.off;
    for (let k = 0; k < count; k++) {
      const i = arcOf[k];
      if (twin[k] === k && i >= b.off && i < end && (!masks || masks.threads[i])) n--;
    }
  }
  for (let k = 0; k < count; k++) if (twin[k] === k && (!masks || masks.pairs[k])) n++;
  return n;
}

/**
 * The filters' state, their masks in force on the graph and the count they leave.
 * @param {{ graph: any, mode: string, density: import('../../utils/scripture-web/decode.js').Density,
 *   schedule: () => void, setAnnounce: (text: string) => void, initial?: any }} p
 *   initial: the filters to open with (a resume point's or the saved spot's), checked field by field
 */
export function useWebFilters({ graph, mode, density, schedule, setAnnounce, initial }) {
  const [filters, setFilters] = React.useState(() => /** @type {WebFilters} */ (validFilters(initial) || NO_FILTERS));
  const [sheetOpen, setSheetOpen] = React.useState(false);
  const canon = mode !== 'personal';
  const masks = React.useMemo(() => (graph ? filterMasks(graph, filters, prophecySet(graph)) : null), [graph, filters]);
  React.useEffect(() => {
    if (!graph) return undefined;
    setFilterMasks(graph, canon ? masks : null);
    schedule();
    return () => setFilterMasks(graph, null);
  }, [graph, masks, canon, schedule]);
  const shown = React.useMemo(() => (graph ? linesShown(graph, density, masks) : -1), [graph, masks, density]);
  const on = canon && filtersOn(filters);
  const labels = on ? filterLabels(graph, filters) : [];

  // the live region says what the web now shows, once a change has been counted
  const said = React.useRef('');
  const words = on ? labels.map((l) => l.label).join(', ') + ': ' + shown.toLocaleString() + ' shown' : '';
  React.useEffect(() => {
    if (!graph) return;
    const line = words || (said.current ? 'Filters cleared' : '');
    if (line && line !== said.current) setAnnounce(line);
    said.current = words;
  }, [graph, words, setAnnounce]);

  /** @param {Partial<WebFilters>} part */
  const change = React.useCallback((part) => setFilters((f) => ({ ...f, ...part })), []);
  const clear = React.useCallback(() => setFilters(NO_FILTERS), []);
  /** A long press on a book name: the web keeps that book's threads, or lets it go when it is
   * already the one book kept. @param {number} book */
  const holdBook = React.useCallback((book) => setFilters((f) => (
    f.fromBook === book && f.toBook < 0 ? { ...f, fromBook: -1 } : { ...f, fromBook: book, toBook: -1 })), []);
  const toggle = React.useCallback((kind) => setFilters((f) => (
    kind === 'cited' || kind === 'prophecy' ? { ...f, [kind]: !f[kind] }
      : { ...f, distance: f.distance === kind ? 'all' : kind })), []);

  return { filters, on, labels, shown, masks: canon ? masks : null, change, clear, toggle, holdBook, sheetOpen, setSheetOpen, canon };
}

/**
 * The canon's key, made of buttons. Nearby and far keep a third of the threads each, by distance.
 * @param {{ web: ReturnType<typeof useWebFilters> }} p
 */
export function legendChips({ web }) {
  const f = web.filters;
  const chip = (key, pressed, onClick, children, label) => (
    <button type="button" key={key} className={'sw-key sw-chip' + (pressed ? ' is-on' : '')} role="switch" aria-checked={!!pressed}
      aria-label={label} onClick={onClick}>{children}</button>
  );
  return [
    <span className="sw-key sw-key-ramp" key="ramp">
      {chip('near', f.distance === 'near', () => web.toggle('near'), 'nearby', 'Show only nearby connections')}
      <i className="sw-key-gradient" aria-hidden="true" />
      {chip('far', f.distance === 'far', () => web.toggle('far'), [
        <span className="sw-key-long" key="l">across the whole Bible</span>, <span className="sw-key-short" key="s">far</span>,
      ], 'Show only far connections')}
    </span>,
    chip('cited', f.cited, () => web.toggle('cited'),
      [<i className="sw-key-tick" aria-hidden="true" key="i" />, 'cited in the Volumes'], 'Show only verses cited in the Volumes'),
    chip('prophecy', f.prophecy, () => web.toggle('prophecy'),
      [<i className="sw-key-arc" aria-hidden="true" key="i" />, 'prophecy fulfilled'], 'Show only prophecy fulfilled'),
  ];
}

/**
 * The pill at the top that names what is on and the count it leaves, there with the controls hidden too. Its x clears
 * every filter, and with a Strength one the density it stands on (setStrength).
 * @param {{ web: ReturnType<typeof useWebFilters>, chooseDensity: (d: any) => void, onOpen: () => void }} p
 */
export function FilterPill({ web, chooseDensity, onOpen }) {
  if (!web.on) return null;
  const clear = () => { if (web.filters.strength !== 'all') chooseDensity('famous'); web.clear(); };
  const words = web.labels.map((l) => l.label).join(' · ');
  return (
    <div className="sw-filter-pill" role="group" aria-label="Filters on">
      <button type="button" className="sw-filter-pill-body" onClick={onOpen}
        aria-label={'Filters: ' + words + ', ' + web.shown.toLocaleString() + ' shown. Change'}>
        <span className="sw-filter-pill-words">{words}</span>
        <span className="sw-filter-pill-count">{web.shown.toLocaleString()}</span>
      </button>
      <button type="button" className="sw-filter-pill-clear" onClick={clear} aria-label="Clear the filters">
        <IconFrame w="1.8" size="14">
          <path d="M6 6l12 12M18 6L6 18" />
        </IconFrame>
      </button>
    </div>
  );
}

/**
 * One row of the sheet: a name and a segmented choice.
 * @param {{ name: string, value: string, options: Array<[string, string]>, onChange: (v: string) => void,
 *   dots?: Record<string, string> }} p  dots: a coloured dot's class before an option's name (Distance's bands)
 */
function SegRow({ name, value, options, onChange, dots }) {
  return (
    <div className="sw-filter-row">
      <span className="sw-filter-name" id={'sw-filter-' + name}>{name}</span>
      <div className="sw-seg sw-filter-seg" role="radiogroup" aria-labelledby={'sw-filter-' + name}>
        {options.map(([v, label]) => (
          <button type="button" key={v} className={'sw-seg-btn' + (value === v ? ' is-on' : '')} role="radio" aria-checked={value === v}
            onClick={() => onChange(v)}>{dots && dots[v] ? <i className={'sw-filter-dot ' + dots[v]} aria-hidden="true" /> : null}{label}</button>
        ))}
      </div>
    </div>
  );
}

/**
 * The Strength row's value: the votes filter, or the density it stands on. 50+ and 100+ stand on the Essential density,
 * so their ghosts are the Essential web's.
 * @param {WebFilters} f @param {string} density
 */
export function strengthOf(f, density) {
  return f.strength !== 'all' ? f.strength : density === 'essential' ? 'essential' : 'all';
}

/**
 * The Filters sheet: every filter, combined, with the count they leave and Clear all.
 * Escape closes it (use-web-keys.js: it is a layer of the web's).
 * @param {{ web: ReturnType<typeof useWebFilters>, graph: any, density: string,
 *   chooseDensity: (d: any) => void }} p
 *   density, chooseDensity: the web's density, which the Strength row sets
 */
export function FilterSheet({ web, graph, density, chooseDensity }) {
  // The keyboard goes in as the sheet opens and back as it closes, or to the web's own keys, as its pill goes when it
  // opens. Not modal: the web behind it shows what the filters leave.
  const ref = useFocusTrap(true, { modal: false, returnFocus: () => document.querySelector('.sw-root') });
  React.useEffect(() => { if (ref.current) ref.current.focus({ preventScroll: true }); }, [ref]);
  if (!graph) return null;
  const f = web.filters;
  const books = graph.books || [];
  const bookSelect = (label, value, key) => (
    <label className="sw-filter-book">
      <span className="sw-sr-only">{label}</span>
      <select className="sw-select" value={value} aria-label={label}
        onChange={(e) => web.change({ [key]: Number(e.target.value) })}>
        <option value={-1}>Any book</option>
        {books.map((b, k) => <option key={k} value={k}>{b.title}</option>)}
      </select>
    </label>
  );
  const toggle = (label, value, key, mark) => (
    <button type="button" className={'sw-btn sw-toggle' + (value ? ' is-on' : '')} role="switch" aria-checked={!!value}
      onClick={() => web.change({ [key]: !value })}><i className={mark} aria-hidden="true" />{label}</button>
  );
  const strength = strengthOf(f, density);
  /** @param {string} v */
  const setStrength = (v) => {
    chooseDensity(v === 'all' ? 'famous' : 'essential');
    web.change({ strength: /** @type {any} */ (v === 'all' || v === 'essential' ? 'all' : v) });
  };
  const clearAll = () => { web.clear(); if (density !== 'famous') chooseDensity('famous'); };
  return (
    <div className="sw-filter-sheet" ref={ref} tabIndex={-1} role="dialog" aria-modal="false" aria-label="Filters" data-wheel-through="1">
      <div className="sw-filter-head">
        <h2>Filters</h2>
        {/* how many are on, as the bar's badge counts them; with none on, what the web shows */}
        <span className="sw-filter-count">
          {web.on ? web.labels.length + ' on' : web.shown.toLocaleString() + ' shown'}
        </span>
        <button type="button" className="sw-filter-clear" disabled={!web.on && density === 'famous'} onClick={clearAll}>Clear all</button>
        <button type="button" className="sw-btn sw-btn-icon sw-filter-close" aria-label="Close the filters"
          onClick={() => web.setSheetOpen(false)}>
          <UiIcon name="x" />
        </button>
      </div>
      <div className="sw-filter-body">
        <SegRow name="Distance" value={f.distance} onChange={(v) => web.change({ distance: /** @type {any} */ (v) })}
          dots={{ near: 'is-near', middle: 'is-middle', far: 'is-far' }}
          options={['all', 'near', 'middle', 'far'].map((k) => [k, k === 'middle' ? 'Middle' : DISTANCE_LABEL[k]])} />
        <SegRow name="Testament" value={f.testament} onChange={(v) => web.change({ testament: /** @type {any} */ (v) })}
          options={['all', 'oo', 'on', 'nn'].map((k) => [k, TESTAMENT_LABEL[k]])} />
        <SegRow name="Strength" value={strength} onChange={setStrength}
          options={['all', 'essential', 'strong', 'strongest'].map((k) => [k, STRENGTH_LABEL[k]])} />
        <div className="sw-filter-row">
          <span className="sw-filter-name">Show only</span>
          <div className="sw-filter-toggles">
            {toggle('Prophecy fulfilled', f.prophecy, 'prophecy', 'sw-key-arc')}
            {toggle('Cited in the Volumes', f.cited, 'cited', 'sw-key-tick')}
          </div>
        </div>
        <div className="sw-filter-row">
          <span className="sw-filter-name">Between books</span>
          <div className="sw-filter-books">
            {bookSelect('From book', f.fromBook, 'fromBook')}
            <span className="sw-filter-and" aria-hidden="true">and</span>
            {bookSelect('To book', f.toBook, 'toBook')}
          </div>
        </div>
      </div>
    </div>
  );
}
