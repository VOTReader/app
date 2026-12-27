/* ═══════════════════════════════════════════════════════════════════════
   VolumeLetterIndex — Cluster D (esbuild bundle-d.js)
   ═══════════════════════════════════════════════════════════════════════
   The contents page of every volume and collection (the seven Volumes,
   Timothy, the Little Flock, The Lord's Rebuke, both parts of Words To Live
   By, The Blessed, The Holy Days): one component, thirteen routes.

   Built from the UI pass's parts as a study's contents page is (vot-ui,
   2026-11-15): the contents hero with Listen in it, the card that says where
   the reader is (once a letter has been read), then one grouped list. A row is the letter's number in gold down the left edge
   (12-22: it was words in the meta line, and a list of 60 could not be scanned for one), its name, and one line of
   facts under it, the date and the reading time. A collection without dates (Words To Live By, 149 and 203 entries) has
   its reading time at the row's end, so a row is one line; where nearly every entry takes the same, the list says it once and a
   row only what differs. Its longer recordings are on Listen's page of it ("In longer sittings"), not here. What has been read is not marked here (Corbin 12-22: no
   "29 of 29 read", no check beside a letter); Settings > Reading progress has it, letter by letter. */

import { readingChipWpm, readingMinChip, usualMinutes } from './ReadingMinChip.jsx';
import { ContentsHero, ListGroup, ListRow, NextCard, UiButton } from './UiParts.jsx';
import { BgDrawContext } from './bg-draw.js';
import { countOf } from '../../utils/download-tree.js';
import { letterDate } from '../../utils/dates.js';
import { useReadersRow } from '../../utils/reader-row.js';
import { studyNextStep } from '../../utils/study-titles.js';

const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);

/**
 * @param {{ volumeTitle: string, eyebrow?: string, sub?: string, noun?: string, letters: any[], preface?: any,
 *   onSelect: (id: any) => void, onSelectPreface?: (id: any) => void, currentLetter?: any, isRead?: (id: any) => boolean,
 *   progressKeyFor?: (id: any) => string, markAsReadEnabled?: boolean,
 *   onPlayAll?: () => void, after?: any }} props
 *   noun: what one item is called ("letter"; "entry" for Words To Live By and The Blessed); after: what stands under the list
 */
export function VolumeLetterIndex({ volumeTitle, eyebrow, sub, noun = 'letter', letters, preface, onSelect, onSelectPreface, currentLetter, isRead, progressKeyFor, markAsReadEnabled, onPlayAll, after = null }) {
  const pageRef = React.useRef(/** @type {HTMLDivElement | null} */ (null));
  // The letter the reader is in is on the screen on the way in.
  useReadersRow(pageRef, volumeTitle, currentLetter, { drawn: !!React.useContext(BgDrawContext) });

  // "N min" in a row's facts, or "N% read · M min left" for one the reader is part way through
  // (the one shared chip, components/ReadingMinChip.jsx, keyed as the tracker records).
  const _wpm = readingChipWpm();
  const dated = letters.some((l) => !!letterDate(l.date));
  const usual = dated ? 0 : usualMinutes(letters, _wpm);
  const minChip = (item, but = 0) => readingMinChip(item, progressKeyFor ? progressKeyFor(item.id) : null, _wpm, but);

  const order = preface ? [preface, ...letters] : letters;
  const read = (item) => !!(markAsReadEnabled && item && isRead && isRead(item.id));
  // Only while there is a way to go: at none read ("Start here") and all read ("Read again") the first row says it.
  const step = studyNextStep(order, currentLetter, read);
  const next = step && (step.k === 'Continue' || step.k === 'Up next') ? step : null;

  /** Where the item sits: "Letter 12", or "Preface" (the first fact on its row and on the next card). */
  const overOf = (item) => (item === preface ? 'Preface' : item.num != null ? cap(noun) + ' ' + item.num : null);
  /** Its facts: the book it is from (a Holy Days letter), the date in words and the reading time. */
  const factsOf = (item) => {
    const facts = [item.sourceLabel, item === preface ? '' : letterDate(item.date), minChip(item)].filter(Boolean);
    return facts.length ? facts.map((f, i) => <React.Fragment key={i}>{i ? '\u00a0· ' : null}{f}</React.Fragment>) : null;
  };
  /** The next card's line: "Letter 12 · April 18, 2005 · 7 min read". */
  const nextFacts = (item) => {
    const o = overOf(item), f = factsOf(item);
    return o || f ? <>{o}{o && f ? '\u00a0· ' : null}{f}</> : null;
  };
  /** A row's line: its number is in the gutter, so the date and the time, and "Preface" for the one without a number. */
  const rowFacts = (item) => (overOf(item) && item.num == null || item === preface ? nextFacts(item) : factsOf(item));
  const open = (item) => (item === preface ? (onSelectPreface && onSelectPreface(item.id)) : onSelect(item.id));

  return (
    <div className="sty" ref={pageRef}>
      <ContentsHero label={eyebrow || 'The Volumes of Truth'} title={volumeTitle} line={sub}>
        {/* Streaming audio (2026-08-05): the whole collection queued as one album. Absent until the lazy corpus with
            AUDIO_MANIFEST lands. */}
        {onPlayAll ? <div className="hero-play-row"><UiButton small icon="play" onClick={onPlayAll}>Listen</UiButton></div> : null}
      </ContentsHero>
      {next ? (
        <NextCard step={next.k} title={next.ch.title}
          meta={nextFacts(next.ch)} onClick={() => open(next.ch)} />
      ) : null}
      <ListGroup label="Contents" aside={<>{countOf(letters.length, noun)}{usual ? <span className="pill-left">{' \u00b7 about ' + usual + ' min read\u00a0each'}</span> : null}</>} numbers={letters.length}>
        {order.map((item) => (
          <ListRow key={item.id} noLead one={!dated} className="sty-row" title={item.title}
            num={item === preface || item.num == null ? '' : item.num} numLabel={cap(noun)}
            meta={dated || item === preface ? rowFacts(item) : null} value={dated || item === preface ? null : minChip(item, usual)}
            current={item.id === currentLetter} onClick={() => open(item)} />
        ))}
      </ListGroup>
      {after}
    </div>
  );
}
