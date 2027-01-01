/* The Volumes of Truth: the hero, the letter left open, The Seven Volumes two to a row, the Collections. One with
   nothing in it is dimmed and opens nothing. The
   Garden is only on Home (the owner's choice). */

import { ContentsHero, ListGroup, ListRow } from '../components/UiParts.jsx';
import { PlaceContinue } from '../components/PlaceContinue.jsx';
import { BarAction } from '../components/RootNav.jsx';
import { countOf } from '../../utils/download-tree.js';
import { COL_BY_KEY as COLS, READING_CHAIN } from '../../data/scripture-resolution.js';
import { itemNoun } from '../../utils/item-noun.js';
import { yearsOf } from '../../utils/volume-facts.js';
import { useLazyCorpus } from '../../hooks/use-lazy-corpus.js';

/** What a collection is, beside its count, in the words of the website's Main Page; one it says nothing of has its count alone. */
const WHAT = {
  rebuke: 'A Testament Against The World', wtlb1: 'Words of Wisdom', wtlb2: 'More Words of Wisdom', blessed: 'More Declarations of Blessedness',
  timothy: 'To GOD be all the glory!', flock: 'AND For All Those Who Have Ears to Hear',
};

/**
 * @param {{ onSelect: (id: string) => void, onBack: () => void, onSearch?: () => void, history?: any[] | null, onContinue?: (entry: any) => void,
 *   [k: string]: any }} props
 */
export function VolumesHome({ onSelect, onBack, onSearch, history = null, onContinue }) {
  // The letters are a lazy file: how many each collection holds fills in as it lands. colLetterArr answers [] until then.
  useLazyCorpus('vot');
  const _votReady = (typeof window.__votCorpus !== 'undefined') ? window.__votCorpus.loaded : false;
  const _letters = (k) => colLetterArr(COLS.get(k));
  // While the letters load nothing is locked: a tap shows "Loading…". Then one without letters is.
  const _locked = (k) => _votReady && _letters(k).length === 0;
  /** Its facts: how many it holds, the years they span, and what it is; before the corpus lands, what is known without it. */
  const facts = (c) => {
    const letters = _letters(c.volKey), years = yearsOf(c.volKey, letters), what = WHAT[c.volKey];
    // the years, and what it is, go to the next line whole where they don't fit, the dot staying behind
    return [letters.length ? countOf(letters.length, itemNoun(c, 1)) : '', years ? <span className="ui-nowrap">{years}</span> : '',
      what ? <span className="ui-whole">{what}</span> : ''].filter(Boolean)
      .map((f, i) => <React.Fragment key={i}>{i ? '\u00a0· ' : null}{f}</React.Fragment>);
  };
  // Every collection with a card, as the registry has them: a new one stands here by itself.
  const cards = READING_CHAIN.map((k) => { const c = COLS.get(k); return { id: c.cardId, k, title: c.label, sub: facts(c) }; });
  const isVolume = (v) => v.id.startsWith('volume-');

  /** One row; a locked one is dimmed and opens nothing. */
  const row = (v) => (
    <ListRow key={v.id} noLead className={'sty-row' + (_locked(v.k) ? ' is-locked' : '')} title={v.title} meta={v.sub}
      chevron={isVolume(v) ? false : undefined}
      onClick={_locked(v.k) ? undefined : () => onSelect(v.id)} />
  );

  return (
    <ScreenLayout utility={{
      title: '', heroTitle: 'The Volumes of Truth', onBack, backLabel: 'Back to Read',
      actions: [onSearch ? <BarAction key="s" icon="search" label="Search" onClick={onSearch} /> : null],
    }}>
      <div className="sty">
        <ContentsHero label="Prophetic Letters" title="The Volumes of Truth" line="Letters from The Lord, Our God and Savior" />
        <PlaceContinue place="volumes" history={history} onOpen={onContinue} />
        <ListGroup label="The Seven Volumes" className="vol-grid">{cards.filter(isVolume).map(row)}</ListGroup>
        <ListGroup label="Collections">{cards.filter((v) => !isVolume(v)).map(row)}</ListGroup>
      </div>
    </ScreenLayout>
  );
}
