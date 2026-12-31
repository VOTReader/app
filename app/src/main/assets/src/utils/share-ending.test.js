/* share-ending (SHARE1, Corbin 2026-11-12: "For links, make it controllable. For scriptures, default is the verse
   and range and normal info, no version number, for letters there should be like 3 tiers, just the letter's online
   website link as the default minimal. Share should be a different thing though"). Every tier of both kinds on both
   actions, named by the same passageSourceFor every Copy and Share path uses. */
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { passageSourceFor } from './passage-copy.js';
import { passageLinkFor, wordsPicked } from './passage-link.js';
import { sharedText, sharedPage, endingChoice, canSwapLink, quotedPassage, inQuotes, sourceLink, endingFor, SHARE_ENDING_DEFAULTS, SCRIPTURE_CHOICES, LETTER_CHOICES } from './share-ending.js';

const g = /** @type {any} */ (globalThis);
const W = 'For God so loved the world';
/** The app's link to a key, written out: passage-link.js names the page before the "?". */
const app = (name, key) => 'https://votreader.github.io/app/' + name + '?p=' + key;
// Corbin 12-21: a shared link is the whole address, as the flock's own links read; Discord links nothing without https://.
const SITE = 'https://www.thevolumesoftruth.com/The_Wide_Path';
/** @type {Record<string, any>} */
let settings = {};

beforeEach(() => {
  settings = { translation: 'rnkjv' };
  g._bookTitle = (/** @type {string} */ id) => ({ john: 'John', psalms: 'Psalms' })[id] || id;
  g.StateStore = { get: () => ({ settings }) };
  g.TRANSLATION_OPTIONS = [{ id: 'nkjv', label: 'NKJV' }, { id: 'rnkjv', label: 'NKJV-R', base: 'nkjv' }, { id: 'kjv', label: 'KJV' }];
  g.findEntryContext = (/** @type {string} */ id) => ({
    'the-wide-path': { kind: 'letter', title: 'The Wide Path', collection: 'Volume Two', screen: 'vot-letter', entry: { id: 'the-wide-path', num: 1, date: '3/28/05' } },
    'v1-preface': { kind: 'letter', title: 'Preface', collection: 'Volume One', screen: 'vot-one-letter', entry: { id: 'v1-preface', num: 0 } },
    'prayer': { title: 'Prayer', collection: 'Answers Only God Can Give', screen: 'answers-entry', entry: { paragraphs: [] } },
  })[id] || null;
});
afterEach(() => { delete g._bookTitle; delete g.StateStore; delete g.TRANSLATION_OPTIONS; delete g.findEntryContext; });

/** @param {'copy' | 'share'} action @param {string[]} keys @param {Record<string, any>} [set] @param {string} [words] */
function text(action, keys, set = {}, words = W) {
  settings = { translation: 'rnkjv', ...set };
  return sharedText(words, passageSourceFor(keys), { action });
}

describe('A whole page, from the ⋯ menu', () => {
  const page = (/** @type {string} */ key, set = {}) => { settings = { translation: 'rnkjv', ...set }; return sharedPage(/** @type {any} */ (passageSourceFor([key]))); };
  it('a chapter goes with its name and the app\'s link, whatever the setting adds to words', () => {
    const link = app('john-3', 'bible:john:3:1');
    for (const shareScripture of ['reference', 'link', 'none']) expect(page('bible:john:3', { shareScripture })).toBe('John 3\n' + link);
    expect(page('bible:john:3', { shareScripture: 'translation' })).toBe('John 3 (NKJV)\n' + link);
  });
  it('a letter goes as the reader set it, and is never empty', () => {
    const link = app('the-wide-path', 'letter:the-wide-path:0');
    expect(page('letter:the-wide-path:0')).toBe(link);
    expect(page('letter:the-wide-path:0', { shareLetters: 'none' })).toBe(link);
    expect(page('letter:the-wide-path:0', { shareLetters: 'title' })).toBe('The Wide Path\n' + link);
    expect(page('letter:the-wide-path:0', { shareLink: 'site' })).toBe(SITE);
  });
});

describe('From the Scriptures, on Copy and on Share, each set on its own', () => {
  const range = ['bible:john:3:16', 'bible:john:3:18'];
  const link = app('john-3', 'bible:john:3:16');
  for (const action of /** @type {const} */ (['copy', 'share'])) {
    const key = action + 'Scripture';
    it(action + ': Reference (a copy\'s default), Reference and translation, Reference and link (a share\'s), Nothing', () => {
      expect(text(action, range)).toBe('"' + W + '"\n\nJohn 3:16-18' + (action === 'share' ? '\n' + link : ''));
      expect(text(action, range, { [key]: 'reference' })).toBe('"' + W + '"\n\nJohn 3:16-18');
      expect(text(action, range, { [key]: 'translation' })).toBe('"' + W + '"\n\nJohn 3:16-18 (NKJV)');   // cite-r: NKJV-R cited as NKJV
      expect(text(action, range, { [key]: 'link' })).toBe('"' + W + '"\n\nJohn 3:16-18\n' + link);
      expect(text(action, range, { [key]: 'none' })).toBe(W);
    });
  }
  it('Copy and Share keep their own choice', () => {
    expect(text('copy', range, { copyScripture: 'translation', shareScripture: 'none' })).toBe('"' + W + '"\n\nJohn 3:16-18 (NKJV)');
    expect(text('share', range, { copyScripture: 'translation', shareScripture: 'none' })).toBe(W);
  });
  it('a single verse, a whole chapter, a selection across chapters', () => {
    expect(text('copy', ['bible:john:3:16'], { copyScripture: 'translation' })).toBe('"' + W + '"\n\nJohn 3:16 (NKJV)');
    expect(text('share', ['bible:john:3'], { shareScripture: 'link' })).toBe('"' + W + '"\n\nJohn 3\n' + app('john-3', 'bible:john:3:1'));
    expect(text('copy', ['bible:john:7:53', 'bible:john:8:1'])).toBe('"' + W + '"\n\nJohn 7:53-8:1');
    expect(text('share', ['bible:john:7:53', 'bible:john:8:1'], { shareScripture: 'link' }))
      .toBe('"' + W + '"\n\nJohn 7:53-8:1\n' + app('john-7', 'bible:john:7:53'));
  });
  it('the Bible has no page on the website: its link is the app\'s, whatever Links I share point to says', () => {
    expect(text('share', ['bible:john:3:16'], { shareScripture: 'link', shareLink: 'site' })).toBe('"' + W + '"\n\nJohn 3:16\n' + link);
    expect(canSwapLink(passageSourceFor(['bible:john:3:16']), 'share')).toBe(false);
  });
});

describe('From the letters, on Copy and on Share, each set on its own', () => {
  const key = ['letter:the-wide-path:1'];
  const APP = app('the-wide-path', 'letter:the-wide-path:1');
  for (const action of /** @type {const} */ (['copy', 'share'])) {
    const k = action + 'Letters', own = action === 'copy' ? SITE : APP;
    it(action + ': Link (the default), Title and link, Full citation and link, Nothing', () => {
      expect(text(action, key)).toBe('"' + W + '"\n\n' + own);
      expect(text(action, key, { [k]: 'title' })).toBe('"' + W + '"\n\nThe Wide Path\n' + own);
      expect(text(action, key, { [k]: 'citation' })).toBe('"' + W + '"\n\nVolume Two, Letter 1: The Wide Path · 3/28/05\n' + own);
      expect(text(action, key, { [k]: 'none' })).toBe(W);
    });
  }
  it('Share gives the app\'s link and Copy the website\'s, each till its own setting says else (Corbin 2026-12-29)', () => {
    const [share, copy] = /** @type {const} */ (['share', 'copy']).map((action) => (/** @type {any} */ set) => text(action, key, set).split('\n').pop());
    for (const set of [{}, { copyLink: 'site' }, { copyLink: 'app' }]) expect(share(set)).toBe(APP);
    expect(share({ shareLink: 'site' })).toBe(SITE);
    for (const set of [{}, { shareLink: 'site' }, { shareLink: 'app' }]) expect(copy(set)).toBe(SITE);
    expect(copy({ copyLink: 'app' })).toBe(APP);
  });
  it('a share\'s link opens at the words themselves, a copy\'s at their page, each till its own setting says else', () => {
    const src = passageSourceFor(key, [['Beloved', 'walk']], undefined, wordsPicked(10, ['Beloved walk']));
    const link = (/** @type {'copy' | 'share'} */ action, /** @type {any} */ set) => { settings = { translation: 'rnkjv', ...set }; return sharedText(W, src, { action }).split('\n').pop(); };
    const there = { app: passageLinkFor(key[0], wordsPicked(10, ['Beloved walk'])), site: SITE + '#:~:text=Beloved%20walk' };
    expect(link('share', {})).toBe(there.app);
    expect(link('share', { shareLink: 'site' })).toBe(there.site);
    expect(link('share', { linkHighlight: false })).toBe(APP);
    expect(link('share', { linkHighlight: false, shareLink: 'site', copyHighlight: true })).toBe(SITE);
    expect(link('copy', {})).toBe(SITE);
    expect(link('copy', { copyHighlight: true })).toBe(there.site);
    expect(link('copy', { copyHighlight: true, copyLink: 'app' })).toBe(there.app);
    expect(link('copy', { copyLink: 'app' })).toBe(APP);
  });
  it('every link it writes is one Discord links: the last line, whole, starting https:// (Corbin 12-21)', () => {
    for (const action of /** @type {const} */ (['copy', 'share'])) {
      for (const choice of ['link', 'title', 'citation']) {
        for (const to of ['site', 'app']) {
          const last = text(action, key, { [action + 'Letters']: choice, [action + 'Link']: to }).split('\n').pop();
          expect(last, action + ' ' + choice + ' ' + to).toMatch(/^https:\/\/[a-z.]+\/\S*[^\s<.,:;"'\])]$/);
        }
      }
    }
  });
  it('a letter without a number (a preface) is cited by its title and collection', () => {
    expect(text('share', ['letter:v1-preface:0'], { shareLetters: 'citation' })).toMatch(/^"For God so loved the world"\n\nPreface \(Volume One\)\nhttps:\/\/votreader\.github\.io\/app\/v1-preface\?p=/);
  });
  it('a page the website does not have (an Answers topic with no address) gets the app\'s link; the journal travels as the words alone', () => {
    const src = passageSourceFor(['wtlb:prayer:0']);
    expect(src && src.siteLink).toBe('');
    expect(text('share', ['wtlb:prayer:0'])).toBe('"' + W + '"\n\n' + app('wtlb-prayer', 'wtlb:prayer:0'));
    expect(text('share', ['wtlb:prayer:0'], { shareLetters: 'citation' })).toBe('"' + W + '"\n\nPrayer (Answers Only God Can Give)\n' + app('wtlb-prayer', 'wtlb:prayer:0'));
    expect(passageSourceFor(['journal:abc:0'])).toBeNull();
    expect(text('share', ['journal:abc:0'])).toBe(W);
  });
  it('with no link at all the Link tier still names the letter', () => {
    const src = { kind: /** @type {'letter'} */ ('letter'), place: 'X', translation: '', title: 'X', citation: 'X', siteLink: '', appLink: '' };
    expect(sharedText(W, src, { action: 'share', settings: {} })).toBe('"' + W + '"\n\nX');
  });
  it('the other link is offered only when the choice adds one', () => {
    settings = {};
    expect(canSwapLink(passageSourceFor(key), 'share')).toBe(true);
    settings = { shareLetters: 'none' };
    expect(canSwapLink(passageSourceFor(key), 'share')).toBe(false);
  });
});

describe('a note\'s Share and the settings', () => {
  it('a note keeps "My note:" between the quote and what is added', () => {
    settings = {};
    expect(sharedText(W, passageSourceFor(['bible:john:3:16']), { action: 'share', note: 'Mine' })).toBe('"' + W + '"\n\nMy note: Mine\n\nJohn 3:16\n' + app('john-3', 'bible:john:3:16'));
    settings = { shareLetters: 'none' };
    expect(sharedText(W, passageSourceFor(['letter:the-wide-path:1']), { action: 'share', note: 'Mine' })).toBe('"' + W + '"\n\nMy note: Mine');
    expect(sharedText(W, null, { action: 'share', note: 'Mine' })).toBe(W + '\n\nMine');
  });
  it('defaults and unknown stored values', () => {
    expect(SHARE_ENDING_DEFAULTS).toEqual({ copyScripture: 'reference', copyLetters: 'link', shareScripture: 'link', shareLetters: 'link' });
    expect(endingChoice({ copyScripture: 'bogus' }, 'copy', 'scripture')).toBe('reference');
    expect(endingChoice(null, 'share', 'letter')).toBe('link');
    expect(SCRIPTURE_CHOICES.map((o) => o.label)).toEqual(['Reference', 'Reference and translation', 'Reference and link', 'Nothing']);
    expect(LETTER_CHOICES.map((o) => o.label)).toEqual(['Link', 'Title and link', 'Full citation and link', 'Nothing']);
  });
});

describe('the uncovered sides: quoting, fallbacks, no settings, no words', () => {
  it('quotedPassage: empty words stay empty; words already quoted are not quoted twice', () => {
    expect(quotedPassage('')).toBe('');
    expect(quotedPassage(null)).toBe('');
    expect(quotedPassage('"For God so loved the world"')).toBe('"For God so loved the world"');
    expect(quotedPassage('“For God so loved the world”')).toBe('“For God so loved the world”');
    expect(quotedPassage('"yes" today')).toBe('""yes" today"');
    expect(quotedPassage('He said "yes" today')).toBe('"He said "yes" today"');
  });

  it('quotedPassage: a verse whose own quotation goes on past it, or began before it, gets no second mark beside the first (matthew-19)', () => {
    expect(quotedPassage('"Blessed are the poor in spirit.')).toBe('"Blessed are the poor in spirit."');
    expect(quotedPassage('Therefore you shall be perfect."')).toBe('"Therefore you shall be perfect."');
    expect(quotedPassage('“Blessed are the poor in spirit.')).toBe('“Blessed are the poor in spirit.”');
    expect(quotedPassage('you shall be perfect.”')).toBe('“you shall be perfect.”');
  });

  it('quotedPassage: one quotation stays one, whatever is quoted in it and with a reference after it', () => {
    for (const b of ['“Thus says The Lord: Say, “I am His.” And I shall answer.”', '“I am The Word.” (John 1:1)', '"I am The Word." (John 1:1)(Revelation 19:13)']) expect(quotedPassage(b)).toBe(b);
    expect(quotedPassage('“One.” He said, “Two.”'), 'two quotations with words between are not one').toBe('"“One.” He said, “Two.”"');
    expect(quotedPassage('“One.” and more')).toBe('"“One.” and more"');
  });

  /* An Answers page is excerpts with marks of their own, and their dates, questions and source lines stand between them. Chosen
     with such a line an excerpt got a second pair in the first form of this (12-25), a whole topic up to twenty-two. */
  it('quotedPassage: the words of an Answers page keep the marks they have, whatever is chosen with them', () => {
    const E = (/** @type {string} */ b) => quotedPassage(b, true), from = '\n\n~ [From “The Sabbath” ~ Volume 1]';
    for (const b of ['“One.”\n~\n“Two “and” three.”', '“One.”\n\n~\n\n“Two.” (John 3:16)', '“One.”\n~\nTwo.', '"One."' + from, '3/29/06 From The Lord\n\n"One.\n\nTwo."', '3/29/06 From The Lord\n\n"One."' + from + '\n\n✦\n\n"Two."',
      '"One, never closed.' + from]) expect(E(b)).toBe(b);
    expect(E('One.\n~\nTwo.'), 'without a mark in it: quoted as a whole').toBe('"One.\n~\nTwo."');
    expect(E('He said “yes” today'), 'nor is a word quoted inside one').toBe('"He said “yes” today"');
    // chosen in part, an excerpt gets the mark it lost, and only that
    expect([E('One.”\n~\n“Two.”'), E('“One.”\n~\n“Two'), E('One.”\n~\n“Two')]).toEqual(['“One.”\n~\n“Two.”', '“One.”\n~\n“Two”', '"One.”\n~\n“Two"']);
    // and that is what a copy of an Answers page sends
    const src = { kind: /** @type {'letter'} */ ('letter'), place: '', translation: '', title: 'T', citation: '', siteLink: 'https://a.b/T', appLink: '' };
    expect(sharedText('"One."' + from, { ...src, excerpts: true }, { action: 'copy', settings: {} })).toBe('"One."' + from + '\n\nhttps://a.b/T');
  });

  it('inQuotes: the same in curly marks (a journal entry, the notes as text, the saved answers)', () => {
    expect(['Be still', '"For this reason."', '“Be still.”', 'He said “yes”.', '"Blessed are the poor', ''].map((t) => inQuotes(t)))
      .toEqual(['“Be still”', '"For this reason."', '“Be still.”', '“He said “yes”.”', '"Blessed are the poor"', '']);
  });

  it('with no settings store, a throwing store, or a store with no settings, the defaults stand', () => {
    const src = { kind: /** @type {'scripture'} */ ('scripture'), place: 'John 3:16-18', translation: 'NKJV', title: '', citation: '', siteLink: '', appLink: app('john-3', 'bible:john:3:16') };
    delete g.StateStore;
    expect(sharedText(W, src, { action: 'copy' })).toBe('"' + W + '"\n\nJohn 3:16-18');
    g.StateStore = { get: () => { throw new Error('boom'); } };
    expect(sharedText(W, src, { action: 'copy' })).toBe('"' + W + '"\n\nJohn 3:16-18');
    g.StateStore = { get: () => ({}) };
    expect(sharedText(W, src, { action: 'copy' })).toBe('"' + W + '"\n\nJohn 3:16-18');
  });

  it('sourceLink: the chosen link, else the other, else nothing', () => {
    const both = { kind: /** @type {'scripture'} */ ('scripture'), place: 'John 3:16', translation: 'NKJV', title: '', citation: '', siteLink: 'https://www.thevolumesoftruth.com/John_3', appLink: app('john-3', 'bible:john:3:16') };
    expect(sourceLink(both, 'site')).toBe('https://www.thevolumesoftruth.com/John_3');
    expect(sourceLink(both, 'app')).toBe(app('john-3', 'bible:john:3:16'));
    expect(sourceLink({ ...both, appLink: '' }, 'app')).toBe('https://www.thevolumesoftruth.com/John_3');
    expect(sourceLink({ ...both, siteLink: '' }, 'site')).toBe(app('john-3', 'bible:john:3:16'));
    expect(sourceLink({ ...both, siteLink: '', appLink: '' }, 'site')).toBe('');
    expect(sourceLink({ ...both, siteLink: '', appLink: '' }, 'app')).toBe('');
  });

  it('endingFor: a scripture with no translation shows no parens; a letter with no citation falls back to its title', () => {
    const noTr = { kind: /** @type {'scripture'} */ ('scripture'), place: 'John 3:16', translation: '', title: '', citation: '', siteLink: '', appLink: '' };
    expect(endingFor(noTr, 'translation', 'site')).toBe('John 3:16');
    const noCite = { kind: /** @type {'letter'} */ ('letter'), place: '', translation: '', title: 'The Wide Path', citation: '', siteLink: 'https://www.thevolumesoftruth.com/The_Wide_Path', appLink: '' };
    expect(endingFor(noCite, 'citation', 'site')).toBe('The Wide Path\nhttps://www.thevolumesoftruth.com/The_Wide_Path');
  });

  it('no words travel as nothing, with or without a note or a source', () => {
    expect(sharedText('', null, { action: 'share', note: 'Mine' })).toBe('Mine');
    expect(sharedText(null, null, { action: 'share' })).toBe('');
    const src = { kind: /** @type {'scripture'} */ ('scripture'), place: 'John 3:16', translation: 'NKJV', title: '', citation: '', siteLink: '', appLink: '' };
    expect(sharedText('', src, { action: 'share', choice: 'none' })).toBe('');
    expect(sharedText('  ', src, { action: 'share', choice: 'none' })).toBe('');
  });

  it('the other link is offered for a scripture with both links, only when the choice adds one', () => {
    const src = { kind: /** @type {'scripture'} */ ('scripture'), place: 'John 3:16', translation: 'NKJV', title: '', citation: '', siteLink: 'https://www.thevolumesoftruth.com/John_3', appLink: app('john-3', 'bible:john:3:16') };
    settings = { shareScripture: 'link' };
    expect(canSwapLink(src, 'share')).toBe(true);
    settings = { shareScripture: 'reference' };
    expect(canSwapLink(src, 'share')).toBe(false);
    settings = { shareScripture: 'translation' };
    expect(canSwapLink(src, 'share')).toBe(false);
  });
});
