/* An Answers topic's "On this page": every section with its number and sub, the current one marked "Reading now" with
   its passages; the same rows make the desktop's rail, without them. The page makes the jump, after the sheet has
   closed and given the focus back (use-focus-trap.js preventScroll), so that it isn't undone. Rows:
   utils/answers-topic.js answersTocRows. */

import { AnsSheet } from '../sheets/AnswersSheets.jsx';
import { Chev } from './AnswersParts.jsx';
import { SEP } from '../../utils/answers-browse.js';
import { Toggle } from './SettingsRow.jsx';

/** f10b: the Fold switch (the kit toggle), off by default, remembered per topic by the page. */
export function FoldRow({ on, onChange }) {
  return (
    <label className="ans-row is-2">
      <span className="ans-row-body" aria-hidden="true"><span className="ans-row-title">Fold sections</span><span className="ans-row-sub" id="ans-fold-sub">Show headings only</span></span>
      <Toggle label="Fold sections" on={on} descId="ans-fold-sub" onChange={(/** @type {any} */ e) => onChange(e.target.checked)} />
    </label>
  );
}

/**
 * The current one has (withEx) its passages, three and "Show N more" past four.
 * @param {{ rows: import('../../utils/answers-topic.js').AnswersTocRow[], cur: number, withEx: boolean,
 * onSection: (k: number) => void, onExcerpt: (at: number) => void }} props
 */
export function TocRows({ rows, cur, withEx, onSection, onExcerpt }) {
  // "Show N more" opens the current row's list only: a new current row starts at three again
  const [moreAt, setMoreAt] = React.useState(-1);
  const more = moreAt === cur;
  return rows.map((r, k) => {
    const current = k === cur;
    const l2 = r.level === 2 ? ' is-l2' : '';
    const ex = current && withEx ? r.ex : [];
    const shown = ex.length > 4 && !more ? ex.slice(0, 3) : ex;
    // WA2 (a-onpage): the current section and its passages share one gold-edged row
    const Wrap = current && withEx ? 'div' : React.Fragment;
    return (
      <Wrap key={r.at + ':' + r.anchor} {...(current && withEx ? { className: 'ans-toc-cur' } : {})}>
        <a className={'ans-row ans-toc-sec' + l2 + (current ? ' is-current' : '')} href={'#' + r.anchor} aria-current={current ? 'location' : undefined}
          onClick={(e) => { e.preventDefault(); onSection(k); }}>
          <span className="ans-num">{r.num}</span>
          <span className="ans-row-body">
            <span className="ans-row-title">{r.title}</span>
            {r.sub || current ? <span className="ans-row-sub">{current ? <><span className="ans-now">You are here</span>{r.sub ? SEP : ''}</> : null}{r.sub}</span> : null}
          </span>
        </a>
        {shown.map((x) => (
          <a key={x.at} className={'ans-row ans-toc-ex' + l2} href="#" aria-label={x.site || '“' + x.title + '”' + (x.collection ? ', ' + x.collection : '')} onClick={(e) => { e.preventDefault(); onExcerpt(x.at); }}>
            <span className="ans-row-body"><span className="ans-row-sub">{x.site || '“' + x.title + '”'}</span></span>
          </a>
        ))}
        {ex.length > 4 && !more ? (
          <button type="button" className={'ui-link ans-textbtn ans-toc-more' + l2} aria-expanded="false" onClick={() => setMoreAt(cur)}>{'Show ' + (ex.length - 3) + ' more'}<Chev dir="down" /></button>
        ) : null}
      </Wrap>
    );
  });
}

/**
 * Opens scrolled to the current row; tall at Text Size 2 and up (ts2).
 * @param {{ title: string, rows: any[], cur: number, meta: string, foldable: boolean, foldOn: boolean, ts2?: boolean,
 * onFold: (on: boolean) => void, onSection: (k: number) => void, onExcerpt: (at: number) => void, onClose: () => void }} props
 */
export function AnswersContentsSheet({ title, rows, cur, meta, foldable, foldOn, ts2, onFold, onSection, onExcerpt, onClose }) {
  const ref = React.useRef(/** @type {HTMLHeadingElement | null} */ (null));
  React.useEffect(() => {
    const sheet = ref.current && ref.current.closest('.ans-sheet');
    const row = sheet && /** @type {HTMLElement | null} */ (sheet.querySelector('.ans-toc-sec.is-current'));
    const head = sheet && /** @type {HTMLElement | null} */ (sheet.querySelector('.ans-sheet-head'));
    // only when the row (and its passages under it) would sit below the sheet's fold
    if (!sheet || !row) return;
    const shown = row.offsetTop + row.offsetHeight * 2 <= sheet.scrollTop + sheet.clientHeight;
    if (!shown) sheet.scrollTop = Math.max(0, row.offsetTop - (head ? head.offsetHeight : 0) - 8);
  }, [cur]);
  return (
    <AnsSheet label={'On this page: ' + title} tall={!!ts2} onClose={onClose}
      head={<><h2 className="ans-sh-t" ref={ref}>On this page</h2><span className="ans-sh-m">{meta}</span></>}>
      {foldable ? <FoldRow on={foldOn} onChange={onFold} /> : null}
      <div className="ans-box is-inset ans-toc">
        <TocRows rows={rows} cur={cur} withEx={true} onSection={onSection} onExcerpt={onExcerpt} />
      </div>
    </AnsSheet>
  );
}
