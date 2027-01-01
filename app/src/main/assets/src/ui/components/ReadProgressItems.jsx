/* ═══════════════════════════════════════════════════════════════════════
   ReadProgressItems — Settings > Reading progress, one book's items
   ═══════════════════════════════════════════════════════════════════════
   The drill-down under a book row (Corbin 2026-11-29): every chapter or
   letter of the book, each with its status ("Read 13 times", "62% read"),
   and each opening to all this phone keeps about it — times read, the
   unfinished read the tracker is holding, and every day History saw it
   opened — with Open and Mark as read / Mark not read. The counts left the
   index screens' rows for here. Facts come from utils/read-item-facts.js.
   ═══════════════════════════════════════════════════════════════════════ */

import { UiIcon } from './UiIcon.jsx';
import { ConfirmStrip } from './ConfirmStrip.jsx';
import { bookItemsFor } from '../../utils/progress-stats.js';
import { daysAgo } from '../../utils/settings-glance.js';
import {
  readItemKey, timesRead, visitsByItem, itemFacts, itemStatus, timesWord, factDate, factTime,
} from '../../utils/read-item-facts.js';

/** How many History days an item shows before "Show all". */
const DAYS_SHOWN = 10;

/** The name an item goes by in the list. @param {string} bookId @param {{ item: any, key: string | number }} row */
function itemName(bookId, row) {
  const it = row.item || {};
  // Bible chapters are keyed by number and go by it; letters, entries, prefaces and study parts by their titles.
  if (typeof row.key === 'number' && bookId.indexOf('bible-study-') !== 0) return (bookId === 'psalms' ? 'Psalm ' : 'Chapter ') + row.key;
  return it.title || (it.num != null ? 'Part ' + it.num : 'Preface');
}

/**
 * @param {{ label: string, children: any }} props
 */
function Fact({ label, children }) {
  return (
    <div className="ws3-fact">
      <dt className="ws3-fact-k">{label}</dt>
      <dd className="ws3-fact-v">{children}</dd>
    </div>
  );
}

/**
 * One item's facts and its actions.
 * @param {{ name: string, f: ReturnType<typeof itemFacts>, historyOn: boolean, onOpen?: () => void, onMark: () => void, onUnmark: () => void }} props
 */
function ItemFacts({ name, f, historyOn, onOpen, onMark, onUnmark }) {
  const [allDays, setAllDays] = React.useState(false);
  const [asking, setAsking] = React.useState(false);
  const days = allDays ? f.days : f.days.slice(0, DAYS_SHOWN);
  const when = (ts) => factDate(ts) + ' (' + daysAgo(ts) + ')';
  return (
    <div className="ws3-item-facts">
      <dl className="ws3-facts">
        <Fact label="Times read">
          {f.count > 0 ? timesWord(f.count).replace(/^./, (c) => c.toUpperCase()) : 'Not yet'}
        </Fact>
        {f.part ? (
          <Fact label={f.count > 0 ? 'Reading again' : 'Part read'}>
            {f.part.pct}% of it
            {f.part.words != null ? ' (' + f.part.words.toLocaleString('en-US') + ' of ' + f.part.totalWords.toLocaleString('en-US') + ' words)' : ''}
            {f.part.at ? ', last ' + when(f.part.at) : ''}
          </Fact>
        ) : null}
        {!historyOn ? (
          <Fact label="Opened">Not kept while History is off.</Fact>
        ) : f.days.length === 0 ? (
          <Fact label="Opened">Not in your History.</Fact>
        ) : (
          <>
            <Fact label="Opened">
              {timesWord(f.visits).replace(/^./, (c) => c.toUpperCase())}
              {f.days.length > 1 ? ', on ' + f.days.length.toLocaleString('en-US') + ' days' : ''}
            </Fact>
            <Fact label="Last opened">{when(f.lastAt)}, {factTime(f.lastAt)}</Fact>
            {f.days.length > 1 ? <Fact label="First opened">{when(f.firstAt)}</Fact> : null}
            <Fact label="Days opened">
              <ul className="ws3-days">
                {days.map((d) => (
                  <li key={d.ts}>{factDate(d.ts)}{d.visits > 1 ? ' · ' + d.visits + ' visits' : ''}</li>
                ))}
              </ul>
              {f.days.length > DAYS_SHOWN ? (
                <button type="button" className="ui-link ws3-days-more" onClick={() => setAllDays((v) => !v)}>
                  {allDays ? 'Show fewer' : 'Show all ' + f.days.length.toLocaleString('en-US') + ' days'}
                </button>
              ) : null}
            </Fact>
          </>
        )}
      </dl>
      {asking ? (
        <ConfirmStrip question={'Mark “' + name + '” not read?'}
          lines={[f.count > 1 ? 'Its count of ' + f.count.toLocaleString('en-US') + ' reads goes back to none.' : null,
            f.part ? 'Its unfinished read is forgotten too.' : null]}
          yesLabel="Mark not read" onCancel={() => setAsking(false)} onConfirm={() => { setAsking(false); onUnmark(); }} />
      ) : (
        <div className="ws3-item-acts">
          {onOpen ? <button type="button" className="ui-btn is-small is-outline" aria-label={'Open ' + name} onClick={onOpen}>Open</button> : null}
          {f.count === 0 ? <button type="button" className="ui-btn is-small is-primary" onClick={onMark}>Mark as read</button> : null}
          {f.count > 0 || f.part ? (
            <button type="button" className="ui-btn is-small is-outline" onClick={() => setAsking(true)}>
              {f.count > 0 ? 'Mark not read' : 'Forget this read'}
            </button>
          ) : null}
        </div>
      )}
    </div>
  );
}

/**
 * `openAt`: the item whose facts are open as the list comes up (Back from the letter he opened here); `onOpenAt` hears each change.
 * @param {{ bookId: string, readItems: Record<string, any>, progress: Record<string, any> | null,
 *   history: any[] | null, historyOn: boolean, openAt?: string | null, onOpenAt?: (key: string | null) => void,
 *   onOpen?: (bookId: string, key: string | number) => void,
 *   onMark: (bookId: string, key: string | number) => void, onUnmark: (bookId: string, key: string | number) => void }} props
 */
export function ReadProgressItems({ bookId, readItems, progress, history, historyOn, openAt = null, onOpenAt, onOpen, onMark, onUnmark }) {
  const [openKey, setOpenKey] = React.useState(openAt);
  const turn = (/** @type {string | null} */ key) => { setOpenKey(key); if (onOpenAt) onOpenAt(key); };
  const rows = React.useMemo(() => bookItemsFor(bookId), [bookId]);
  const visits = React.useMemo(() => (historyOn ? visitsByItem(history, bookId, rows.map((r) => r.key)) : new Map()),
    [history, historyOn, bookId, rows]);
  const facts = rows.map((row) => {
    const rk = readItemKey(bookId, row.key);
    return { row, name: itemName(bookId, row), f: itemFacts({ count: timesRead(readItems, rk), frontier: progress ? progress[rk] : null, days: visits.get(String(row.key)) || [] }) };
  });
  const readN = facts.filter((x) => x.f.count > 0).length;
  const partN = facts.filter((x) => x.f.part).length;
  const reads = facts.reduce((n, x) => n + x.f.count, 0);
  // The row above says how many of them are read; here only what it can't.
  const more = [reads > readN ? reads.toLocaleString('en-US') + ' reads in all' : '', partN ? partN + ' part read' : ''].filter(Boolean).join(' · ');
  if (!rows.length) return <p className="ws3-items-sum">Loading…</p>;
  return (
    <div className="ws3-items">
      {more ? <p className="ws3-items-sum">{more}</p> : null}
      <ul className="ws3-item-list">
        {facts.map(({ row, name, f }) => {
          const k = String(row.key);
          const open = openKey === k;
          return (
            <li key={k} className={'ws3-item' + (open ? ' is-open' : '')}>
              <button type="button" className="ws3-item-head" aria-expanded={open} onClick={() => turn(open ? null : k)}>
                <span className="ws3-item-text">
                  <span className="ws3-item-name">{name}</span>
                  <span className={'ws3-item-status' + (f.count > 0 ? ' is-read' : '')}>{itemStatus(f)}</span>
                </span>
                {f.count > 0 ? <UiIcon name="check" size="sm" className="ws3-item-tick" /> : null}
                <span className="ws3-prog-chev" aria-hidden="true"><UiIcon name={open ? 'down' : 'chev'} size="sm" /></span>
              </button>
              {open ? (
                <ItemFacts name={name} f={f} historyOn={historyOn} onOpen={onOpen && (() => onOpen(bookId, row.key))}
                  onMark={() => onMark(bookId, row.key)} onUnmark={() => onUnmark(bookId, row.key)} />
              ) : null}
            </li>
          );
        })}
      </ul>
    </div>
  );
}
