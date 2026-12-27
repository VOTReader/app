/* ═══════════════════════════════════════════════════════════════════════
   AnswersSaved — Cluster D (esbuild bundle-d.js)
   ═══════════════════════════════════════════════════════════════════════
   Saved answers (route answers-saved; AOGCG final design O5): the reader's
   highlights and notes in Answers, one section per topic in the site's
   order, each in reading order: the marked words (three lines at most),
   a note's own words under them, then where the words come from (the
   source line that closes the passage, as a search hit names it). A tap
   opens the topic on that paragraph with the pulse; Back returns here.

   It reads AnnotationStore and NoteStore live (useAnswersSaved), so a mark
   made or removed elsewhere is here at once. Everything stays on the
   device: these are the reader's own marks, listed, never sent.
   ═══════════════════════════════════════════════════════════════════════ */

import { answersSavedSum, answersParaSource, answersIsTopicKey } from '../../utils/answers-extras.js';
import { answersHitSource, answersOpenablePool } from '../../utils/answers-browse.js';
import { answersIndexOf, answersPlainText } from '../../utils/answers-search.js';
import { EmptyState } from '../components/UiParts.jsx';
import { UiIcon } from '../components/UiIcon.jsx';
import { ActionSheet } from '../components/SelectField.jsx';
import { copyNow } from '../../utils/copy-share.js';
import { inQuotes } from '../../utils/share-ending.js';
import { snapshotGroups, offerUndoRemoved } from '../../utils/annotation-undo.js';
import { relativeDate } from '../../utils/dates.js';
import { ANSWERS_MAIN_PAGE_ID } from '../../utils/answers-shelves.js';
import { BarAction } from '../components/RootNav.jsx';
import { AnsRow, LeadTitle, useAnswersMeta, useAnswersSaved, useAnswersBookmarks, answersLayoutClass } from '../components/AnswersParts.jsx';
import { byHand } from '../../utils/device-word.js';
/* Fix list 7: copy inside the tap (copyNow) and say how it went; the words wear one pair of quotes, as the list
   shows them, also where the marked text has its own (utils/share-ending.js). */
function copyWords(/** @type {string} */ text) {
  const say = (/** @type {string} */ m) => {
    const show = /** @type {any} */ (globalThis).showToast;
    if (typeof show === 'function') show({ id: 'vot-toast-copy', className: 'vot-toast', text: m });
  };
  copyNow(inQuotes(text, true)).then((r) => say(r === 'copied' ? 'Copied' : 'Couldn’t copy'));
}

/**
 * @param {{ entries: any[], fontScale?: any, onBack: () => void, onSearch?: any,
 *   onOpenTopic: Function }} props
 */
export function AnswersSaved({ entries, fontScale, onBack, onSearch, onOpenTopic }) {
  const meta = useAnswersMeta();
  const saved = useAnswersSaved(entries);
  const marked = useAnswersBookmarks(entries);   // intuit-fix #27
  const sum = answersSavedSum(saved);
  const index = React.useMemo(() => (sum ? answersIndexOf(entries) : []), [entries, sum]);
  const itemOf = React.useMemo(() => new Map(index.map((t) => [t.entry.id, t])), [index]);
  const [menu, setMenu] = React.useState(/** @type {any} */ (null));
  const closeMenu = React.useCallback(() => setMenu(null), []);
  const [toRemove, setToRemove] = React.useState(/** @type {any} */ (null));
  const closeRemove = React.useCallback(() => setToRemove(null), []);
  // FA (a-saved): Remove, as the Library's lists do it: a confirm, then the mark goes (and its note with it), and an Undo
  const remove = (/** @type {any} */ it) => {
    const snaps = snapshotGroups([it.gid]);
    AnnotationStore.removeGroup(it.gid);
    if (snaps[0].note) NoteStore.remove(it.gid);
    offerUndoRemoved(snaps, it.note ? 'Note and highlight deleted' : undefined);
  };
  // FA (a-saved0): the mock's second door, a random passage (the landing's Surprise me)
  const surprise = () => {
    const all = answersOpenablePool(entries, meta);
    if (!all.length) return;
    const at = all[Math.floor(Math.random() * all.length)];
    const t = entries.find((e) => e.id === at.id);
    if (t) onOpenTopic(at.id, t.paragraphs[at.index].text, 'Saved answers');
  };
  const open = (id, it) => {
    const t = entries.find((e) => e.id === id);
    const p = t && t.paragraphs[it.index];
    // the marked words in it, not the paragraph's: one can be five screens tall, and it opened at its first line
    onOpenTopic(id, p ? it.words || p.text : null, 'Saved answers', null, null, it.index, it.gid);
  };
  // one made on a paragraph, before 12-26, opens there, as it does from Yours: a topic can take an hour, and it opened at its top
  const openMarked = (/** @type {any} */ m) => {
    const at = m.place && answersIsTopicKey(entries, m.place.key.replace(/:\d+-\d+$/, ''));
    if (at) open(at.id, { index: at.index, words: m.place.text });
    else onOpenTopic(m.entry.id, null, 'Saved answers');
  };
  return (
    <ScreenLayout className={answersLayoutClass(fontScale, false)}
      utility={{ title: 'Saved answers', onBack, backLabel: 'Answers',
        actions: [onSearch ? <BarAction key="s" icon="search" label="Search" onClick={onSearch} /> : null] }}>
      <div className="ans-page ans-saved-page">
        {/* WA2 (a-saved, a-saved0): one quiet line, then a card per topic; nothing saved: how, and a door */}
        {/* intuit-fix #27: the topic page's bookmark is the obvious way to keep an answer: those topics head the page */}
        {marked.length ? (
          <section aria-labelledby="ans-saved-bkm">
            <div className="ans-sechead"><h2 className="ans-h2" id="ans-saved-bkm">Bookmarked answers</h2><span className="ans-count">{marked.length}</span></div>
            <div className="ans-box">
              {marked.map((m) => <AnsRow key={m.entry.id} title={<LeadTitle title={m.entry.title} />} sub={m.created ? 'Bookmarked ' + relativeDate(m.created) : null}
                onClick={() => openMarked(m)} />)}
            </div>
          </section>
        ) : null}
        {sum ? <p className="ans-saved-note">{sum + ', in the site’s order'}</p> : marked.length ? null : (
          <EmptyState icon="mark" title="No saved answers yet" text={'Tap the bookmark at the top of an answer, or ' + byHand('press and hold', 'drag across') + ' a line and tap a color.'}
            action={{ label: 'Open the “Start here” page', onClick: () => onOpenTopic(ANSWERS_MAIN_PAGE_ID, null, 'Saved answers') }} />
        )}
        {sum || marked.length ? null : <button type="button" className="ui-link ans-textbtn ans-saved-surprise" onClick={surprise}>Surprise me</button>}
        {saved.topics.map((t) => {
          const id = t.entry.id;
          const sections = (meta && meta[id] && meta[id].sections) || null;
          return (
            <section key={id} aria-labelledby={'ans-saved-' + id}>
              <div className="ans-sechead"><h2 className="ans-h2" id={'ans-saved-' + id}><LeadTitle title={t.entry.title} /></h2><span className="ans-count">{t.items.length}</span></div>
              <div className="ans-box">
                {t.items.map((it) => {
                  const src = answersHitSource(t.entry, answersParaSource(itemOf.get(id), it.index, sections), answersPlainText);
                  return (
                    <div key={it.gid} className="ans-saved-row">
                      <button type="button" className="ans-hit" onClick={() => open(id, it)}>
                        <span className="ans-hit-snip">{inQuotes(it.text, true)}</span>
                        {it.note ? <span className="ans-hit-src ans-hit-note">{it.note}</span> : null}
                        {/* ODDS1 (a-saved): the source, then when it was marked */}
                        {src || it.created ? <span className="ans-hit-src">{[src, relativeDate(it.created)].filter(Boolean).join(' · ')}</span> : null}
                      </button>
                      <button type="button" className="ans-saved-menu" aria-haspopup="dialog" aria-label={'Highlight options: ' + it.text.replace(/^“|”$/g, '').slice(0, 60)}
                        onClick={() => setMenu({ id, it, title: t.entry.title })}><UiIcon name="more" /></button>
                    </div>
                  );
                })}
              </div>
            </section>
          );
        })}
      </div>
      <ActionSheet open={!!menu} onClose={closeMenu} title={menu ? menu.it.text : ''} sub={menu ? menu.title : ''}
        actions={menu ? [
          { id: 'open', icon: 'book', label: 'Open in the answer', onSelect: () => { const m = menu; setMenu(null); open(m.id, m.it); } },
          { id: 'copy', icon: 'copy', label: 'Copy the words', onSelect: () => { const m = menu; setMenu(null); copyWords(m.it.text); } },
          { id: 'remove', icon: 'trash', label: 'Remove', danger: true, onSelect: () => { const m = menu; setMenu(null); setToRemove(m.it); } },
        ] : []} />
      <ActionSheet open={!!toRemove} onClose={closeRemove} title="Remove this highlight?"
        sub={toRemove && toRemove.note ? 'Its note is deleted too. The words stay in the answer.' : 'The words stay in the answer.'}
        confirm={{ label: 'Remove', danger: true, onConfirm: () => remove(toRemove) }} />
    </ScreenLayout>
  );
}
