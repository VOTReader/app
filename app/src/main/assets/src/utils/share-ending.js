/* ===================================================================
   share-ending - what Copy and Share add after the words (SHARE1, 2026-11-12)
   ===================================================================
   Corbin 2026-11-11: "For links, make it controllable. For scriptures,
   default is the verse and range and normal info, no version number, for
   letters there should be like 3 tiers, just the letter's online website
   link as the default minimal. Share should be a different thing though."

   One builder for every Copy and Share of a passage: the selection's Copy,
   Share (tap, hold, "Use the other link") and every other way of copying
   (Ctrl+C, the phone's selection menu), a note's Share, a mark's Copy and
   Share. Pure apart from reading the settings (StateStore, at the moment
   of the copy, like the translation and the link target).

   A passage's source says what it can add:
     kind         'scripture' (a Bible or study passage, a verse sheet) or
                  'letter' (the letters and the other writings with a page)
     place        "John 3:16-18" (no translation)
     translation  "NKJV", "Study Bible" ('' when unknown)
     lent         the Bible read lacks a verse of it, and the NKJV's words stand there: then the translation is
                  always said, "Matthew 17:21 (NKJV)"
     title        "The Wide Path"
     citation     "Volume Two, Letter 1: The Wide Path · 3/28/05"
     siteLink     its page on the website ('' where it has none: the Bible)
     appLink      the link that opens it in the app ('' for the journal)
     siteAt, appAt  the same two, opening at the words themselves ('' where nothing says which: a whole page)

   Settings (Settings > Sharing), each its own key for Copy and for Share:
     copyScripture / shareScripture: reference | translation | link | none
     copyLetters / shareLetters:     link | title | citation | none
     copyLink / shareLink:           site | app, the link that is added
     copyHighlight / linkHighlight:  that link opens at the words themselves
   Share opens VOTReader at the words; a copy names the page on the website (Corbin 2026-12-29).

   Where the chosen link does not exist the other one stands in (the Bible
   has no page on the website: its link is the app's); where neither does,
   the name stays (a letter's "Link" gives its title) and nothing is made up.
   =================================================================== */

/** @typedef {{ kind: 'scripture' | 'letter', place: string, translation: string, lent?: boolean, title: string, citation: string,
     siteLink: string, appLink: string, siteAt?: string, appAt?: string, excerpts?: boolean }} PassageSource  excerpts: words of an Answers page (quotedPassage) */
/** @typedef {'copy' | 'share'} ShareAction */

/** Settings > Sharing > From the Scriptures. */
export const SCRIPTURE_CHOICES = Object.freeze([
  { id: 'reference', label: 'Reference', desc: 'John 3:16-18' },
  { id: 'translation', label: 'Reference and translation', desc: 'John 3:16-18 (NKJV)' },
  { id: 'link', label: 'Reference and link' },
  { id: 'none', label: 'Nothing', desc: 'Only the words' },
]);
/** Settings > Sharing > From the letters. */
export const LETTER_CHOICES = Object.freeze([
  { id: 'link', label: 'Link' },
  { id: 'title', label: 'Title and link' },
  { id: 'citation', label: 'Full citation and link', desc: 'Volume, letter number, title and date' },
  { id: 'none', label: 'Nothing', desc: 'Only the words' },
]);
/** The settings keys and their defaults. */
export const SHARE_ENDING_DEFAULTS = Object.freeze({
  copyScripture: 'reference', copyLetters: 'link', shareScripture: 'link', shareLetters: 'link',
});

/** The settings key for an action and a kind.
    @param {ShareAction} action @param {'scripture' | 'letter'} kind */
export function endingKey(action, kind) {
  return action + (kind === 'scripture' ? 'Scripture' : 'Letters');
}

/** A stored choice, or the default when it is missing or unknown.
    @param {Record<string, any> | null | undefined} settings @param {ShareAction} action @param {'scripture' | 'letter'} kind */
export function endingChoice(settings, action, kind) {
  const key = endingKey(action, kind);
  const list = kind === 'scripture' ? SCRIPTURE_CHOICES : LETTER_CHOICES;
  const v = settings ? settings[key] : null;
  return list.some((o) => o.id === v) ? v : /** @type {Record<string, string>} */ (SHARE_ENDING_DEFAULTS)[key];
}

/** The reader's settings, or null (tests, a cold start). */
export function liveSettings() {
  try {
    const s = typeof StateStore !== 'undefined' && StateStore ? StateStore.get() : null;
    return s && s.settings ? s.settings : null;
  } catch (_e) { return null; }
}

/** A quotation that opens a line, and one that closes it (a reference may follow): how an excerpt stands on an Answers page. */
const OPENS = /(^|\n)["“]/, CLOSES = /["”](\s*\([^()]*\))*(\n|$)/;

/** cp4: words as a quotation, in ASCII double quotes; words that are already one quotation are not quoted twice, whatever is
    quoted inside it and with a reference after it or not.
    Nor does a verse get a second mark where its own quotation goes on past it (Matthew 5:3 opens one that 7:27
    closes) or began before it (5:48); the mark across from a curly one is curly.
    On an Answers page most excerpts have marks of their own, and dates, questions, source lines and "~" stand between them:
    there the words keep the marks they have, and only an excerpt chosen in part gets the one it lost.
    @param {string} body @param {boolean} [excerpts] words of an Answers page @param {string} [pair] the marks for words that have none
    @returns {string} */
export function quotedPassage(body, excerpts, pair = '""') {
  const b = String(body || '').trim();
  if (!b) return b;
  /** @type {number[]} where the marks still open stand */
  const open = [];
  let last = -1, loose = -1, own = -2;   // the last mark, the last that closes what was not opened here, the one that closes a mark at the start
  for (const { 0: m, index: at } of b.matchAll(/["“”]/g)) {
    last = at;
    if (m === '“' || (m === '"' && /^$|[\s([–—'‘]/.test(b.charAt(at - 1)) && /\S/.test(b.charAt(at + 1)))) open.push(at);
    else if (!open.length) loose = at;
    else if (!open.pop()) own = at;
  }
  if (own === last && /^\s*(\([^()]*\))*$/.test(b.slice(own + 1))) return b;
  let on = open[0] === 0, off = loose === b.length - 1;
  if (excerpts && (OPENS.test(b) || CLOSES.test(b))) {
    on = loose < 0 || OPENS.test(b.slice(0, loose));
    const rest = b.slice(open[0] + 1);   // what is not closed at its end closes over a line "~", as the page has it
    off = !open.length || CLOSES.test(rest) || /\n~/.test(rest);
  }
  return (on ? '' : !off ? pair[0] : b.endsWith('”') ? '“' : '"') + b + (off ? '' : !on ? pair[1] : b[0] === '“' ? '”' : '"');
}

/** The same in curly marks, as a journal entry, the notes as text and the saved answers have them. @param {string} text @param {boolean} [excerpts] */
export const inQuotes = (text, excerpts) => quotedPassage(text, excerpts, '“”');

/** The link to add: the chosen one, else the other, else ''. The whole address, https:// included: Discord makes a
    link only of text that starts with it, so a bare "thevolumesoftruth.com/..." (11-28 to 12-21) could not be tapped,
    and it is how the flock's own links read (Corbin 12-21: "make sure that our links look like everyone else's").
    @param {PassageSource} src @param {'site' | 'app'} target @param {boolean} [at]  at the words themselves */
export function sourceLink(src, target, at) {
  const site = (at && src.siteAt) || src.siteLink, app = (at && src.appAt) || src.appLink;
  return (target === 'app' ? app || site : site || app) || '';
}

/** The link an action adds (Settings > Sharing > Link opens). @param {Record<string, any> | null | undefined} settings
    @param {ShareAction} action @returns {'site' | 'app'} */
export function linkTarget(settings, action) {
  if (action === 'copy') return settings && settings.copyLink === 'app' ? 'app' : 'site';
  return settings && settings.shareLink === 'site' ? 'site' : 'app';
}
/** The one Share adds: of chosen words it is the first of the two a tap offers. */
export const shareLinkSetting = () => linkTarget(liveSettings(), 'share');
/** Does that link open at the words themselves (Settings > Sharing)? @param {Record<string, any> | null | undefined} settings @param {ShareAction} action */
export function linkAtWords(settings, action) {
  return action === 'copy' ? !!(settings && settings.copyHighlight) : !settings || settings.linkHighlight !== false;
}

/** What goes after the words for this source and choice ('' for nothing).
    @param {PassageSource} src @param {string} choice @param {'site' | 'app'} target @param {boolean} [at] */
export function endingFor(src, choice, target, at) {
  if (choice === 'none') return '';
  const link = sourceLink(src, target, at);
  /** @param {string} a @param {string} b */
  const lines = (a, b) => [a, b].filter(Boolean).join('\n');
  if (src.kind === 'scripture') {
    const place = src.place + (src.translation && (choice === 'translation' || src.lent) ? ' (' + src.translation + ')' : '');
    return choice === 'link' ? lines(place, link) : place;
  }
  if (choice === 'title') return lines(src.title, link);
  if (choice === 'citation') return lines(src.citation || src.title, link);
  return link || src.title;
}

/**
 * The whole text a Copy or Share of these words sends: the words quoted, a blank line, then what the
 * reader's setting adds; with a note, "My note: ..." between them. Words with no source (the reader's
 * own journal), or a setting of Nothing, travel alone (a note's words still quoted, with its note).
 * @param {string} words
 * @param {PassageSource | null | undefined} src
 * @param {{ action: ShareAction, target?: 'site' | 'app', choice?: string, note?: string, settings?: Record<string, any> | null }} opts
 * @returns {string}
 */
export function sharedText(words, src, opts) {
  const note = opts.note ? String(opts.note).trim() : '';
  if (!src) return [String(words || '').trim(), note].filter(Boolean).join('\n\n');
  const settings = opts.settings !== undefined ? opts.settings : liveSettings();
  const choice = opts.choice || endingChoice(settings, opts.action, src.kind);
  const target = opts.target || linkTarget(settings, opts.action);
  const end = endingFor(src, choice, target, linkAtWords(settings, opts.action));
  if (!end && !note) return String(words || '').trim();
  return [quotedPassage(words, src.excerpts), note ? 'My note: ' + note : '', end].filter(Boolean).join('\n\n');
}

/** A whole page shared from the ⋯ menu: no words go with it, so it always carries its link. Of the Bible or a study
    chapter that is the app's, which opens on the chapter itself.
    @param {PassageSource} src */
export function sharedPage(src) {
  const settings = liveSettings();
  const choice = endingChoice(settings, 'share', src.kind);
  if (src.kind === 'scripture') return endingFor(src, choice === 'translation' ? choice : 'reference', 'app') + '\n' + sourceLink(src, 'app');
  return endingFor(src, choice === 'none' ? 'link' : choice, linkTarget(settings, 'share'));
}

/** A passage named inside a longer text (a card in a journal entry): its name, the `words` that go with it, then its
    link, a line each. The reader's setting says how the name reads and whether a link follows; a whole chapter (no
    `words` at all) carries its link as sharedPage does.
    @param {PassageSource} src @param {ShareAction} action @param {string[] | null} words */
export function namedPassage(src, action, words) {
  const settings = liveSettings();
  const choice = endingChoice(settings, action, src.kind);
  const scripture = src.kind === 'scripture';
  const name = scripture ? endingFor(src, choice === 'translation' ? choice : 'reference', 'app') : choice === 'citation' ? src.citation || src.title : src.title;
  const link = choice !== 'none' && (!scripture || choice === 'link' || !words);
  return [name, ...(words || []), link ? sourceLink(src, scripture ? 'app' : linkTarget(settings, action), linkAtWords(settings, action)) : ''].filter(Boolean).join('\n');
}

/** Can this source be shared with its citation as well (the letter's title and date over the link, "With title and
    date" among Share's choices)? A letter or other writing, unless the reader's own setting already adds it.
    @param {PassageSource | null | undefined} src @param {ShareAction} action */
export function canCite(src, action) {
  return !!src && src.kind === 'letter' && !!src.citation && !!(src.siteLink || src.appLink)
    && endingChoice(liveSettings(), action, 'letter') !== 'citation';
}

/** What the reader's own setting sends with a letter's words, in the setting's words: "Only the words", "Link", "Title and link". */
export function ownChoice() {
  const o = /** @type {any} */ (LETTER_CHOICES.find((c) => c.id === endingChoice(liveSettings(), 'share', 'letter')));
  return o.desc || o.label;
}

/** Does this source's added text carry a link that could be swapped for the other one (the choice a tap
    on Share offers for chosen words, and "Use the other link" after a note's share)? Only when it has both links and the choice adds one.
    @param {PassageSource | null | undefined} src @param {ShareAction} action */
export function canSwapLink(src, action) {
  if (!src || !src.siteLink || !src.appLink) return false;
  const choice = endingChoice(liveSettings(), action, src.kind);
  return src.kind === 'scripture' ? choice === 'link' : choice !== 'none';
}
