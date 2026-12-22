/* ═══════════════════════════════════════════════════════════════════════
   VolumesHome — Cluster D (esbuild bundle-d.js)
   ═══════════════════════════════════════════════════════════════════════
   The Volumes of Truth in the UI pass's parts (vot-ui, 2026-11-15): the
   centred hero the Studies list has, then three grouped lists, The Seven
   Volumes, the Collections, and A Return to The Garden. A row is the name
   in the serif and its facts in the sans; a collection with nothing in it
   is dimmed and opens nothing (hub 11-15: no new words on it). Before, two columns of bordered
   tiles under an ornament, all one weight. */

import { GARDEN_TOTAL } from '../../utils/garden.js';
import { HeroTitle, ListGroup, ListRow } from '../components/UiParts.jsx';
import { BarAction } from '../components/RootNav.jsx';
import { countOf } from '../../utils/download-tree.js';
import { COL_BY_KEY as COLS, READING_CHAIN } from '../../data/scripture-resolution.js';
import { itemNoun } from '../../utils/item-noun.js';
import { VOLUME_YEARS } from '../../utils/volume-facts.js';
import { useStoreVersionByName } from '../../hooks/use-store-version.js';

/** What a collection is, in the site's words, beside its count. */
const WHAT = {
  rebuke: 'Correction & Warning', wtlb1: 'Words of Wisdom', wtlb2: 'More Words of Wisdom', blessed: 'Blessings & Promises',
  holydays: 'Appointed Times',
};
/** The two whose count says enough, until it is in. */
const UNTIL_COUNTED = { flock: 'Personal Instruction', timothy: "A Servant's Pen" };

export function VolumesHome({ onSelect, onBack, onSearch }) {
  // Q8.3: VOT corpus is lazy. Subscribe + pre-fire on mount so the
  // letter-count details fill in once bundle-a-vot.js loads. Use
  // colLetterArr (lazy-safe) for all collections — returns [] when
  // the corresponding global isn't defined yet.
  React.useEffect(() => {
    if (typeof window.__loadVotCorpus === 'function') {
      window.__loadVotCorpus().catch((e) => console.warn('VOT corpus pre-load failed', e));
    }
  }, []);
  useStoreVersionByName('__votCorpus');
  const _votReady = (typeof window.__votCorpus !== 'undefined') ? window.__votCorpus.loaded : false;
  const _cnt = (k) => colLetterArr(COLS.get(k)).length;
  // Q8.3: while corpus is still loading, NO tile is locked (we know they all
  // exist — clicking lands on a "Loading…" route until data arrives).
  // Once loaded, `locked` reflects actual content state (a collection with 0
  // letters is locked: dimmed, no button).
  const _locked = (k) => _votReady && _cnt(k) === 0;
  /** Its facts: how many it holds, then what it is; before the corpus lands, only what it is. */
  const facts = (c) => {
    const n = _cnt(c.volKey), what = WHAT[c.volKey] || VOLUME_YEARS[c.volKey] || (n ? '' : UNTIL_COUNTED[c.volKey]);
    return [n > 0 ? countOf(n, itemNoun(c, 1)) : '', what].filter(Boolean).join(' · ');
  };
  // Every collection with a card, as the registry has them: a new one stands here by itself.
  const cards = READING_CHAIN.map((k) => { const c = COLS.get(k); return { id: c.cardId, k, title: c.label, sub: facts(c) }; });
  const isVolume = (v) => v.id.startsWith('volume-');

  /** One row; a locked one is dimmed and opens nothing. */
  const row = (v) => (
    <ListRow key={v.id} noLead className={'sty-row' + (_locked(v.k) ? ' is-locked' : '')} title={v.title} meta={v.sub}
      onClick={_locked(v.k) ? undefined : () => onSelect(v.id)} />
  );

  return (
    <ScreenLayout utility={{
      title: '', onBack, backLabel: 'Back to Home',
      actions: [onSearch ? <BarAction key="s" icon="search" label="Search" onClick={onSearch} /> : null],
    }}>
      <div className="sty">
        <header className="sty-hero">
          <div className="root-eyebrow">Prophetic Letters</div>
          <HeroTitle>The Volumes of Truth</HeroTitle>
          <p>Letters from The Lord, Our God and Savior</p>
        </header>
        <ListGroup label="The Seven Volumes">{cards.filter(isVolume).map(row)}</ListGroup>
        <ListGroup label="Collections">{cards.filter((v) => !isVolume(v)).map(row)}</ListGroup>
        <ListGroup label="A Visual Journey">
          <ListRow noLead className="sty-row" title="A Return to The Garden" meta={countOf(GARDEN_TOTAL, 'page')} onClick={() => onSelect('garden')} />
        </ListGroup>
      </div>
    </ScreenLayout>
  );
}
