/** The Study Bible's name for a visit to it, '' for any other place. @param {any} entry */
export const studyBibleOf = (entry) => (entry.type === 'chapter' && entry.bookId === 'matthew' ? 'Matthew Study Bible' : '');

/* `chip` (ReadingMinChip.jsx) is passed in: the screen resolves a book once per render, not once per row. */
import { calendarDaysAgo, timeAgo } from '../../utils/dates.js';
import { ListRow, whole } from './UiParts.jsx';
import { itemNumber } from '../../utils/item-noun.js';
import { placeName } from '../../utils/reading-order.js';
import { chapterName } from '../../utils/chapter-name.js';
import { studyTitleParts } from '../../utils/study-titles.js';
import { apostrophes, chapterHeading } from '../../utils/chapter-heading.js';

/** A visit's Bible chapter by its heading; the visit keeps the plain one. @param {any} entry */
export const headingOf = (entry) => chapterHeading(entry.bookId, entry.chapterNum) || apostrophes(entry.chapterTitle || '');

/**
 * How a History row, Continue and Recently read name a place. A letter's number takes its collection's noun ("Entry
 * 31"); an Answers topic has none, as its number is only its place in the file. A Bible chapter is "John 3"; the Study
 * Bible's Matthew says so.
 * @param {any} entry
 * @returns {{ title: string | null, label: string, num: string | null, fallback: string }}
 * title: the place's own title (null when it has none); label: its collection, book or study ('' when unknown);
 * num: "Letter 4", "Part 3", "Section Five" or "Chapter 23" (null for an Answers topic); fallback: what stands in for no title.
 */
export function historyEntryWords(entry) {
  const isLetter = entry.type === 'letter';
  const isStudy = entry.type === 'study-chapter';
  const n = isLetter ? entry.letterNum : entry.chapterNum;
  // A Bible chapter is named as readers name it, "John 3", its heading in the line under it.
  if (!isLetter && !isStudy && entry.bookTitle && n) return { title: chapterName(entry.bookTitle, n), label: [studyBibleOf(entry), headingOf(entry)].filter(Boolean).join('\u00a0· '), num: null, fallback: '' };
  const col = isLetter && entry.volumeScreen && typeof COL_BY_INDEX_SC !== 'undefined' ? COL_BY_INDEX_SC.get(entry.volumeScreen) : null;
  // By the name and number it has NOW: a new letter moves the numbers, and the author may rename one. A study's page is
  // what it says of itself
  // ("Section Five", "Chapter 13").
  const now = col ? placeName({ kind: 'letter', col: col.volKey, id: entry.letterId })
    : isStudy && entry.studyId ? placeName({ kind: 'study', studyId: entry.studyId, chapterId: entry.studyChapterId }) : null;
  const title = (now && now.title) || (isLetter ? entry.letterTitle : entry.chapterTitle) || null;
  /* By the registry; an old row has only the numeric `volume`, which was recorded, so 1 and 2 name themselves. Anything
     else shows no collection, never a wrong one. */
  const legacyVol = entry.volume === 1 ? 'Volume One' : entry.volume === 2 ? 'Volume Two' : '';
  const label = (isStudy
    ? (now && now.title && now.collection) || studyTitleParts(entry.studyTitle).head   // as its page says above its title
    : isLetter ? (col ? col.label : legacyVol) : entry.bookTitle) || '';
  const num = now && now.title ? now.sub || null : isLetter ? itemNumber(col, n) : n != null && n !== '' ? (isStudy ? 'Part ' : 'Chapter ') + n : null;
  return { title, label, num, fallback: num || label || (isLetter ? 'Letter' : isStudy ? 'Part' : 'Chapter') };
}

/**
 * Where the read tracker files it: source, item, key ("v1:genesis:17"). null for a study part and an old letter row
 * without its collection.
 * @param {any} entry
 * @returns {{ sourceId: string, itemKey: any, key: string | null } | null}
 */
export function entryReadRef(entry) {
  if (!entry) return null;
  let sourceId = null, itemKey = null;
  if (entry.type === 'chapter') {
    sourceId = entry.bookId; itemKey = entry.chapterNum;
  } else if (entry.type === 'letter') {
    const col = entry.volumeScreen && typeof COL_BY_INDEX_SC !== 'undefined' ? COL_BY_INDEX_SC.get(entry.volumeScreen) : null;
    if (!col || !col.readKey) return null;
    sourceId = col.readKey; itemKey = entry.letterId;
  }
  if (!sourceId || itemKey == null) return null;
  return { sourceId, itemKey, key: typeof READ_VERSION_ID === 'string' ? READ_VERSION_ID + ':' + sourceId + ':' + itemKey : null };
}

export function HistoryEntryCard({ entry, onSelect, chip = null, onRemove = null }) {
  const words = historyEntryWords(entry);
  const title = words.title;
  const fallback = words.fallback;
  // An untitled row whose stand-in holds its collection's name does not print that name twice.
  const cardLabel = title || !fallback.startsWith(words.label) ? words.label : '';
  /* The title, then one line "Volume One · Letter 1 · 40% read · 5 min ago"; the day stands in the heading above. An
     untitled row is named by its number already, and a collection that can't be resolved drops out. */
  const numLabel = title ? words.num : null;
  const parts = [
    cardLabel ? <span key="l" className="history-entry-label">{cardLabel}</span> : null,
    numLabel ? <span key="n" className="history-entry-num">{whole(numLabel)}</span> : null,
    chip ? <React.Fragment key="c">{chip}</React.Fragment> : null,
    calendarDaysAgo(entry.ts, Date.now()) < 1 ? whole(timeAgo(entry.ts)) : null,
  ].filter(Boolean);
  const meta = parts.length ? parts.flatMap((p, i) => (i ? ['\u00a0\xB7 ', p] : [p])) : null;
  return (
    <ListRow noLead className="history-entry-card" place={'visit ' + entry.ts} title={title || fallback} meta={meta}
      onClick={() => onSelect(entry)} chevron={false}
      remove={onRemove ? { label: 'Remove ' + (title || fallback) + ' from history', onClick: () => onRemove(title || fallback) } : null} />
  );
}
