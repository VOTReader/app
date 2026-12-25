/* ═══════════════════════════════════════════════════════════════════════
   study-titles — how the study pages lay a title out (Cluster D, bundle-d.js)
   ═══════════════════════════════════════════════════════════════════════
   A study's title on the site is one long line ("YAHUSHUA More Than a Man:
   YahuShua Is The Fulfillment of All Messianic Prophecy (Extensive
   Bible/Letter Study)"): at a heading's size it filled a third of the
   screen. The pages set it in three levels instead: the label above says
   what it is, the name is the heading, the rest is the line under it. No
   word of the title is dropped; the data is not touched.
   ═══════════════════════════════════════════════════════════════════════ */

/** Some titles are kept with typewriter quotes; the site sets them as the text's are. @param {string} t */
export const setQuotes = (t) => t.replace(/"([^"]*)"/g, '“$1”').replace(/'/g, '’');

const TAG_RE = /\s*(?:\((Extensive )?Bible\/Letter Study\)|-\s*Bible\/Letter Study)\s*$/i;

/**
 * A study's title in its parts.
 *   head       the name, up to the first ": " or " - "
 *   tail       what follows it; the study's own subtitle when the title has no second half
 *   extensive  the title ended "(Extensive Bible/Letter Study)": the label says so
 * @param {string} title
 * @param {string} [subtitle]
 * @returns {{ head: string, tail: string, extensive: boolean }}
 */
export function studyTitleParts(title, subtitle) {
  let t = setQuotes(String(title || '').trim());
  let extensive = false;
  const tag = TAG_RE.exec(t);
  if (tag) { extensive = !!tag[1]; t = t.slice(0, tag.index).trim(); }
  const colon = t.indexOf(': ');
  const dash = t.indexOf(' - ');
  const cut = colon > 0 && (dash < 1 || colon < dash) ? colon : dash;
  const head = cut > 0 ? t.slice(0, cut).trim() : t;
  const rest = cut > 0 ? t.slice(cut + (cut === colon ? 2 : 3)).trim() : '';
  const sub = setQuotes(String(subtitle || '').trim());
  return { head, tail: rest && sub ? rest + ' · ' + sub : rest || sub, extensive };
}

/**
 * A chapter's title as a short label and a name: "Section One: YahuShua The Messiah, God With Us" is
 * { over: 'Section One', name: 'YahuShua The Messiah, God With Us' }. The study's own name is left out of the
 * label ("Purity Part One" under Purity is "Part One"). A title with no short label before a colon stays whole.
 * @param {string} title
 * @param {string} [studyHead]
 * @returns {{ over: string, name: string }}
 */
export function chapterTitleParts(title, studyHead) {
  const t = setQuotes(String(title || '').trim());
  const i = t.indexOf(': ');
  if (i < 1 || i > 24 || i + 2 >= t.length) return { over: '', name: t };
  let over = t.slice(0, i).trim();
  const head = String(studyHead || '').trim();
  if (head && over.length > head.length && over.toLowerCase().startsWith(head.toLowerCase() + ' ')) over = over.slice(head.length).trim();
  return { over, name: t.slice(i + 2).trim() };
}

/**
 * The word over a study's page that has no number: "Preface", and nothing over one whose own title says what it is
 * (the website's "Introduction" to The State of the Dead).
 * @param {string} title
 * @returns {string}
 */
export const prefaceWord = (title) => (/^(introduction|preface)$/i.test(String(title || '').trim()) ? '' : 'Preface');

/**
 * How many parts a study has: those it is grouped in, else its pages with a number; an introduction or a preface has
 * none ("PART 1" to "PART 4" of The State of the Dead).
 * @param {any} study
 * @returns {number}
 */
export function studyPartCount(study) {
  if (study && study.parts) return study.parts.length;
  return ((study && study.chapters) || []).filter((/** @type {any} */ c) => c && c.num !== 0).length;
}

/**
 * A study's chapters in reading order: the preface, then each part's sections; a study without parts is its list.
 * The study's own page (BibleStudyIndex) and the Studies shelf count progress over this one order (intuit-fix #40).
 * @param {any} study
 * @returns {any[]}
 */
export function studyReadingOrder(study) {
  const chapters = (study && study.chapters) || [];
  if (!study || !study.parts) return chapters;
  const byId = (/** @type {any} */ cid) => chapters.find((/** @type {any} */ c) => c.id === cid);
  return [study.prefaceId ? byId(study.prefaceId) : null, ...study.parts.flatMap((/** @type {any} */ p) => p.chapterIds.map(byId))].filter(Boolean);
}

/**
 * Where the reader goes next in a study, and what to call it.
 * @param {any[]} order            the study's chapters in reading order
 * @param {string | null} currentId  the chapter last open, if any
 * @param {(ch: any) => boolean} read
 * @returns {{ k: string, ch: any } | null}
 */
export function studyNextStep(order, currentId, read) {
  if (!order || !order.length) return null;
  const at = currentId ? order.findIndex((c) => c.id === currentId) : -1;
  if (at >= 0 && !read(order[at])) return { k: 'Continue', ch: order[at] };
  const unread = order.slice(at + 1).find((c) => !read(c)) || order.find((c) => !read(c));
  if (!unread) return { k: 'Read again', ch: order[0] };
  return { k: at >= 0 || order.some(read) ? 'Up next' : 'Start here', ch: unread };
}

/**
 * A study paragraph that is one row of a chart: a few plain words ending in a figure set in bold italic
 * ("10 prophecies = 1 chance in" + "1,024"; the Odds Chart is 46 of them). The page draws a run of these as the rows
 * of a table (.is-figure-row): the words left, the figure right. The data and its words are not touched.
 * @param {any} block
 * @returns {boolean}
 */
export function isFigureRow(block) {
  const s = block && block.segments;
  if (!Array.isArray(s) || s.length !== 2 || !s[0] || !s[1]) return false;
  const words = String(s[0].v || '');
  return s[0].t === 'text' && s[1].t === 'bold-italic' && words.length <= 48 && words.includes(' = ') && /^[\d,. ]+$/.test(String(s[1].v || ''));
}

/**
 * A chapter's first heading that only says the chapter's name again (15 of the 72 study chapters open on one, as
 * the site's pages do under their own page title): the hero has just said it, so the page does not say it twice.
 * Case and punctuation aside ("Tuesday Night Passover" is "Tuesday Night, Passover").
 * @param {string} text  the heading's words
 * @param {string} name  the name the hero shows
 * @returns {boolean}
 */
export function headingRepeatsName(text, name) {
  const norm = (/** @type {string} */ s) => String(s || '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
  const a = norm(text);
  return !!a && a === norm(name);
}
