/* The one picture each place wears in a list (Corbin 12-22, on the lists: "icons where applicable, and space between ...
   understandable at a glance"): a collection, a study, a group of Answers' subjects, a History row. The names are UiIcon's.
   A list whose rows are all of one kind (a volume's letters, a book's chapters) wears its numbers instead. */

/** What a collection's list row wears; every volume is the letters' scroll. @type {Record<string, string>} */
const COLLECTIONS = { bible: 'bible', one: 'letters', two: 'letters', three: 'letters', four: 'letters', five: 'letters', six: 'letters',
  seven: 'letters', rebuke: 'horn', wtlb1: 'lamp', wtlb2: 'lamp', blessed: 'sun', flock: 'crook', timothy: 'quill',
  holydays: 'cal', answers: 'answers', garden: 'flower' };

/** @type {Record<string, string>} */
const STUDIES = { 'more-than-a-man': 'crown', 'matthew-study': 'bible', purity: 'drop', 'state-of-the-dead': 'hourglass',
  'grace-and-the-law': 'scales', 'lamb-of-god': 'sunrise', 'trinity-exposed': 'wind', 'odds-chart': 'progress' };

/** Answers' subjects by their number on the site's page ('other': The Lord and His Word). @type {Record<string, string>} */
const SUBJECTS = { other: 'book', 1: 'eye', 2: 'horn', 3: 'globe', 4: 'church', 5: 'letters', 6: 'cal', 7: 'heart', 8: 'crown',
  9: 'shield', 10: 'lamp', 11: 'home', 12: 'leaf' };

/** @param {string} key a collection's volKey, or a search section's key ("v1" for Volume One) */
export function collectionIcon(key) {
  return COLLECTIONS[key] || (/stud|matthew/.test(key) ? 'studies' : 'letters');
}

/** @param {string | undefined} id the study's id */
export const studyIcon = (id) => STUDIES[id || ''] || 'studies';

/** @param {string} key */
export const subjectIcon = (key) => SUBJECTS[key] || 'answers';

/** What a History row was: a chapter, a letter of some collection, a part of a study. @param {any} entry */
export function entryIcon(entry) {
  if (entry.type === 'study-chapter') return studyIcon(entry.studyId || entry.studySlug);
  if (entry.type !== 'letter') return entry.bookId === 'matthew' ? studyIcon('matthew-study') : 'bible';
  const col = entry.volumeScreen && typeof COL_BY_INDEX_SC !== 'undefined' ? COL_BY_INDEX_SC.get(entry.volumeScreen) : null;
  return collectionIcon(col ? col.volKey : '');
}
