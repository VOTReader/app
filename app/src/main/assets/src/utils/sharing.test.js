// @ts-nocheck
/* What leaves the app: the words as they stand, where they are from, and a way back to them. */
import { describe, it, expect, beforeEach, afterEach, vi, beforeAll, afterAll } from 'vitest';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { runInNewContext } from 'node:vm';
import { passageCopy, passageReference, passageSourceFor, translationTag, pageEdition, markedWords, markSource, mendedWords } from './passage-copy.js';
import { readingBlocksIn } from './reading-range.js';
import { copyText, copyNow, COPY_WAIT_MS, shareText, shareCanvasImage } from './copy-share.js';
import { passageLinkFor, wordsPicked } from './passage-link.js';
import { sharedText, quotedPassage } from './share-ending.js';
import * as resolution from '../data/scripture-resolution.js';
import { JournalHelpers } from '../data/journal-helpers.js';
import { NoteStore } from '../stores/note-store.js';
import { AnnotationStore } from '../stores/annotation-store.js';
import { cardText } from './entry-cards.js';
import { noteSourceLabel } from './note-source.js';
import { composeNotesExport, shareNotesExport, notesAsPlainText } from './notes-export.js';

describe('a copied passage', () => {
  const V37 = 'On the last day, that great day of the feast, YahuShua stood and cried out, saying, “If anyone thirsts, let him come to Me and drink.';
  const V38 = 'He who believes in Me, as the Scripture has said, out of his heart will flow rivers of living water.”';
  const V39 = 'But this He spoke concerning the Spirit, whom those believing in Him would receive; for the Holy Spirit was not yet given, because YahuShua was not yet glorified.';

  const g = /** @type {any} */ (globalThis);

  // SHARE1: these pin the naming machinery, so Copy is set to "Reference and translation" (the default names the
  // place alone).
  beforeEach(() => {
    g._bookTitle = (/** @type {string} */ id) => ({ john: 'John', psalms: 'Psalms', 'matthew-plain': 'Matthew' })[id] || id;
    g.StateStore = { get: () => ({ settings: { copyScripture: 'translation', translation: 'rnkjv' } }) };
    g.TRANSLATION_OPTIONS = [{ id: 'nkjv', label: 'NKJV' }, { id: 'rnkjv', label: 'NKJV-R', base: 'nkjv' }, { id: 'kjv', label: 'KJV' }];
    g.findEntryContext = (/** @type {string} */ id) => ({
      'the-wide-path': { title: 'The Wide Path', collection: 'Volume Two', screen: 'vot-letter' },
      'faith': { title: 'Faith', collection: 'Words To Live By: Part One', screen: 'wtlb-one-entry' },
      'chosen-by-god': { kind: 'letter', title: 'Chosen by God', collection: 'Volume One', screen: 'vot-one-letter', entry: { id: 'chosen-by-god', num: 1 } },
      'v1-preface': { kind: 'letter', title: 'Preface', collection: 'Volume One', screen: 'vot-one-letter', entry: { id: 'v1-preface', num: 0 } },
    })[id] || null;
  });

  afterEach(() => {
    document.body.innerHTML = '';
    delete g._bookTitle; delete g.StateStore; delete g.TRANSLATION_OPTIONS; delete g.findEntryContext;
  });

  /** BibleChapterView's verse markup: the number is a gutter <span> beside the
      verse's [data-hl-key] block, then the link/bookmark icons and a space.
      @param {Array<[number, string]>} verses @param {string} [bookCh] */
  function bibleChapter(verses, bookCh = 'john:7') {
    const wrap = document.createElement('div');
    wrap.className = 'verses-block';
    wrap.innerHTML = verses.map(([n, t]) =>
      `<span id="v-${n}" class="verse"><span class="verse-num">${n}</span><span data-hl-key="bible:${bookCh}:${n}">${t}</span><span class="verse-link-icon"><svg></svg></span> </span>`,
    ).join('');
    document.body.appendChild(wrap);
    return wrap;
  }
  /** @param {string} key */
  const block = (key) => /** @type {Element} */ (document.querySelector(`[data-hl-key="${key}"]`));
  /** @param {Element} el */
  const lastText = (el) => { const w = document.createTreeWalker(el, NodeFilter.SHOW_TEXT); let n = null, t; while ((t = w.nextNode())) n = t; return /** @type {Text} */ (n); };
  /** @param {Node} sn @param {number} so @param {Node} en @param {number} eo */
  function range(sn, so, en, eo) { const r = document.createRange(); r.setStart(sn, so); r.setEnd(en, eo); return r; }

  describe('passageCopy — a Bible passage (the reader\'s John 7:37-39)', () => {
    it('selected from the verse number: a verse per line, "37 On", and the reference with the translation', () => {
      bibleChapter([[36, 'What is this thing?'], [37, V37], [38, V38], [39, V39], [40, 'Therefore many...']]);
      const num37 = /** @type {Node} */ (document.querySelector('#v-37 .verse-num')?.firstChild);
      const end = lastText(block('bible:john:7:39'));
      const out = /** @type {any} */ (passageCopy(range(num37, 0, end, end.length)));
      expect(out.text).toBe(`"37 ${V37}\n38 ${V38}\n39 ${V39}"\n\nJohn 7:37-39 (NKJV)`);
      expect(out.keys).toEqual(['bible:john:7:37', 'bible:john:7:38', 'bible:john:7:39']);
      expect(out.isPublic).toBe(true);
    });

    it('started mid-verse: that part-verse has no number, the rest do, and the reference still names it', () => {
      bibleChapter([[37, V37], [38, V38]]);
      const start = /** @type {Node} */ (block('bible:john:7:37').firstChild);
      const end = lastText(block('bible:john:7:38'));
      const out = /** @type {any} */ (passageCopy(range(start, V37.indexOf('YahuShua'), end, end.length)));
      expect(out.text).toBe(`"${V37.slice(V37.indexOf('YahuShua'))}\n38 ${V38}"\n\nJohn 7:37-38 (NKJV)`);
    });

    it('one verse (cp4): the words quoted, a blank line, the reference; no number even when the number was selected', () => {
      bibleChapter([[37, V37], [38, V38]]);
      const t = /** @type {Node} */ (block('bible:john:7:38').firstChild);
      expect(/** @type {any} */ (passageCopy(range(t, 0, t, 15))).text).toBe('"He who believes"\n\nJohn 7:38 (NKJV)');
      const num = /** @type {Node} */ (document.querySelector('#v-38 .verse-num')?.firstChild);
      expect(/** @type {any} */ (passageCopy(range(num, 0, t, 15))).text).toBe('"He who believes"\n\nJohn 7:38 (NKJV)');
    });

    it('an end resting on the NEXT verse\'s number leaves that verse (and its number) out', () => {
      bibleChapter([[37, V37], [38, V38]]);
      const start = /** @type {Node} */ (block('bible:john:7:37').firstChild);
      const num38 = /** @type {Node} */ (document.querySelector('#v-38 .verse-num')?.firstChild);
      expect(/** @type {any} */ (passageCopy(range(start, 0, num38, 2))).text).toBe(`"${V37}"\n\nJohn 7:37 (NKJV)`);
    });

    it('a range across chapters is named as one: "John 7:53-8:1"', () => {
      const a = bibleChapter([[53, 'And everyone went to his own house.']], 'john:7');
      const b = bibleChapter([[1, 'But Jesus went to the Mount of Olives.']], 'john:8');
      const out = /** @type {any} */ (passageCopy(range(a, 0, b, b.childNodes.length)));
      expect(out.text).toBe('"53 And everyone went to his own house.\n1 But Jesus went to the Mount of Olives."\n\nJohn 7:53-8:1 (NKJV)');
    });

    it('footnote digits, note icons and link icons never reach the clipboard', () => {
      bibleChapter([[1, 'In the beginning']]);
      const b1 = block('bible:john:7:1');
      b1.innerHTML = 'In the <mark class="hl-mark">beginning</mark><span class="fn-ref">3</span> was<span class="hl-note-icon" data-hl-key="bible:john:7:1"><svg></svg></span> the Word';
      const out = /** @type {any} */ (passageCopy(range(b1, 0, b1, b1.childNodes.length)));
      expect(out.text).toBe('"In the beginning was the Word"\n\nJohn 7:1 (NKJV)');
      expect(out.keys).toEqual(['bible:john:7:1']);
    });
  });

  describe('passageCopy — letters and poems', () => {
    function letter() {
      const body = document.createElement('div');
      body.className = 'letter-body';
      body.innerHTML =
        '<p class="letter-para" data-hl-key="letter:the-wide-path:0">Hear the Word of The Lord.<span class="fn-ref">1</span></p>' +
        '<h2 class="study-heading">A heading between</h2>' +
        '<div class="letter-poetry" data-hl-key="letter:the-wide-path:1"><div class="poetry-line">Therefore, turn from this</div><div class="poetry-line">Wicked way you have chosen!<span class="fn-ref">2</span></div></div>';
      document.body.appendChild(body);
      return body;
    }

    it('paragraphs a blank line apart, a poem a line per line, the heading left out, the letter named with its volume', () => {
      const body = letter();
      const out = /** @type {any} */ (passageCopy(range(body, 0, body, body.childNodes.length)));
      expect(out.text).toBe('"Hear the Word of The Lord.\n\nTherefore, turn from this\nWicked way you have chosen!"\n\n'
        + 'https://www.thevolumesoftruth.com/The_Wide_Path');
    });

    it('a mark goes out as the same words selected do: a psalm in its lines, a verse to a line', () => {
      const mark = (/** @type {string} */ s, id = 'g1') => '<mark data-group-id="' + id + '">' + s + '</mark>';
      bibleChapter([[1, mark('The LORD is my shepherd;') + '<span class="vl vl-a vl-next"> </span>' + mark('I shall not want.')],
        [2, mark('He makes me to lie down in green pastures;') + '<span class="vl vl-a vl-next"> </span>He leads me beside the still waters.']], 'psalms:23');
      const kept = 'The LORD is my shepherd; I shall not want. … He makes me to lie down in green pastures;';
      expect(markedWords('g1', kept)).toBe('1 The LORD is my shepherd;\nI shall not want.\n2 He makes me to lie down in green pastures;');
      // Other words than it was made with (a newer mark over its end, another Bible), or not on the page: as it was kept.
      expect(markedWords('g1', kept + ' He leads me')).toBe(kept + ' He leads me');
      expect(markedWords('g2', kept)).toBe(kept);
    });

    it('a mark made before its verse’s words were mended goes out with the words that stand there now, and its Bible’s name', () => {
      const g = /** @type {any} */ (globalThis), had = g.AnnotationStore;
      bibleChapter([[2, 'and I will bless thee, and <mark data-group-id="g1">make thy name great</mark>;']], 'genesis:12');
      const key = 'bible:genesis:12:2';
      g.TRANSLATION_OPTIONS = [...g.TRANSLATION_OPTIONS, { id: 'asv', label: 'ASV' }];
      g.StateStore = { get: () => ({ settings: { copyScripture: 'translation', translation: 'asv' } }) };
      g.BIBLE_ASV_WAS = { 'genesis:12:2': [[32, 'they', 'thy']] };
      g.AnnotationStore = { get: () => [{ groupId: 'g1', start: 27, end: 47, text: 'make they name great' }] };
      try {
        const now = mendedWords('g1', 'make they name great');
        expect(now).toBe('make thy name great');
        expect(markedWords('g1', now)).toBe('make thy name great');
        expect(passageSourceFor([key], [now.split(' ')])).toMatchObject({ translation: 'ASV' });
        expect(passageSourceFor([key], [['make', 'they', 'name', 'great']])).toMatchObject({ translation: '' });
        expect(mendedWords('g2', 'make they name great')).toBe('make they name great');
      } finally { g.AnnotationStore = had; delete g.BIBLE_ASV_WAS; }
    });

    it('the reader\'s own journal: the words alone, and not public (the browser keeps its own copy)', () => {
      const p = document.createElement('p');
      p.setAttribute('data-hl-key', 'journal:e1:b1');
      p.textContent = 'What I learned today';
      document.body.appendChild(p);
      const out = /** @type {any} */ (passageCopy(range(p, 0, p, 1)));
      expect(out.text).toBe('What I learned today');
      expect(out.isPublic).toBe(false);
    });
  });

  describe('readingBlocksIn — only the page the reader is on', () => {
    it('a select-all never reaches the swipe previews (inert clones of the neighbouring chapters)', () => {
      const peek = document.createElement('div');
      peek.className = 'pager-peek pager-peek-prev';
      peek.setAttribute('inert', '');
      peek.innerHTML = '<span data-hl-key="bible:john:6:71">He spoke of Judas.</span>';
      document.body.appendChild(peek);
      bibleChapter([[1, 'After these things']]);
      const all = range(document.body, 0, document.body, document.body.childNodes.length);
      expect(readingBlocksIn(all).map((e) => e.getAttribute('data-hl-key'))).toEqual(['bible:john:7:1']);
      expect(/** @type {any} */ (passageCopy(all)).text).toBe('"After these things"\n\nJohn 7:1 (NKJV)');
    });
  });

  describe('labels', () => {
    it('the translation is the reader\'s, read from Settings at the copy; unknown settings claim nothing', () => {
      expect(translationTag('bible:john:3:16')).toBe(' (NKJV)');
      g.StateStore = { get: () => ({ settings: { copyScripture: 'translation', translation: 'kjv' } }) };
      expect(translationTag('bible:john:3:16')).toBe(' (KJV)');
      expect(translationTag('letter:x:1')).toBe('');
      delete g.StateStore;
      expect(translationTag('bible:john:3:16')).toBe('');
    });

    it('a verse the edition does not carry is the NKJV\'s, and is named so; a run names both', () => {
      g.TRANSLATION_OPTIONS = [...g.TRANSLATION_OPTIONS, { id: 'bsb', label: 'BSB' }];
      g.StateStore = { get: () => ({ settings: { copyScripture: 'translation', translation: 'bsb' } }) };
      const tags = () => [['43'], ['44'], ['43', '45'], ['43', '47'], ['44', '45']].map(([a, z]) => translationTag('bible:mark:9:' + a, 'bible:mark:9:' + (z || a)));
      expect(tags()).toEqual(Array(5).fill(' (BSB)'));   // the edition is not in memory: nothing is known of it
      g.BIBLE_BSB = { mark: { 9: [43, 45, 47].map((n) => ({ n, text: 'verse ' + n })) } };
      try {
        expect(tags()).toEqual([' (BSB)', ' (NKJV)', ' (BSB; 44 NKJV)', ' (BSB; 44, 46 NKJV)', ' (BSB; 44 NKJV)']);
        expect(['bible:mark:9:44', 'study:matthew-5:3'].map(pageEdition)).toEqual(['bsb', 'bsb']);   // the Bible he reads there, whoever lends the verse
        expect(passageReference(['bible:mark:9:43', 'bible:mark:9:44'])).toBe('Mark 9:43-44 (BSB; 44 NKJV)');
        expect(passageReference(['bible:mark:9'])).toBe('Mark 9 (BSB)');
        const shared = (/** @type {string} */ v) => sharedText('words', passageSourceFor(['bible:mark:9:' + v]), { action: 'share', settings: {}, choice: 'reference' });
        expect([shared('43'), shared('44')]).toEqual(['"words"\n\nMark 9:43', '"words"\n\nMark 9:44 (NKJV)']);   // said also where the reader's setting names no translation
      } finally { delete g.BIBLE_BSB; }
    });

    it('a mark that kept the Bible it was made in goes out under that name, whatever he reads in now', () => {
      g.TRANSLATION_OPTIONS.push({ id: 'web', label: 'WEB' });
      g.StateStore = { get: () => ({ settings: { translation: 'kjv' } }) };
      const named = (/** @type {any[]} */ ...anns) => /** @type {any} */ (markSource(['bible:john:3:17', 'bible:john:3:18'], 'some words', anns.map((ann) => ({ key: '', ann })))).translation;
      expect(named({ bible: 'web' }, { bible: 'web' })).toBe('WEB');
      expect(named({ bible: 'web' }, { whole: 'web' }), 'a part of one verse, the next one whole').toBe('WEB');
      expect(named({ bible: 'rnkjv' })).toBe('NKJV');
      for (const none of [[], [{ whole: 1 }], [{ bible: 'gone' }], [{ bible: 'web' }, { bible: 'kjv' }]]) expect(named(...none), JSON.stringify(none)).toBe('');
    });

    it('the Matthew Study Bible is named as itself, whatever Settings say (its words do not change with them)', () => {
      expect(passageReference(['study:matthew-5:3', 'study:matthew-5:5'])).toBe('Matthew 5:3-5 (Study Bible)');
      expect(passageReference(['study:matthew-5'])).toBe('Matthew 5 (Study Bible)');
    });
  });

  /* cp2 (Corbin 2026-09-27): a copy from the Volumes of Truth ends with the
     letter's name AND the closest link to it on thevolumesoftruth.com, so a
     reader pasting it never hunts for the link: the letter's page (or its
     section of a compilation page) and the copied words as a text fragment. */
  describe('passageCopy — the link to the passage on thevolumesoftruth.com', () => {
    const SITE = 'https://www.thevolumesoftruth.com/';
    /** The link to the words themselves, as a copy has it with "Open at the words you copied" on. @param {any} out */
    const linkOf = (out) => out.source.siteAt;
    const ABORTION = {
      siteUrl: 'https://answersonlygodcangive.com/Thus_Says_The_Lord_Regarding_Abortion',
      paragraphs: [
        { align: 'justify', text: 'WOE TO THOSE WHO HARM THE LITTLE ONES!' },
        { align: 'justify', text: 'Therefore, thus says The Lord: The murder of the innocent leads to the death of the guilty.' },
        { align: 'right', text: '~ [From “Abortion: Murder of the Innocent” ~ Volume 2]' },
        { align: 'center', text: '✦' },
        { align: 'justify', text: 'Another passage from Pentecost.' },
        { align: 'right', text: '~ [From “Pentecost” ~ Volume 6]' },
      ],
    };
    beforeEach(() => {
      // These pin the quote itself: off by default, see below.
      g.StateStore = { get: () => ({ settings: { copyScripture: 'translation', translation: 'rnkjv', copyHighlight: true } }) };
      const base = g.findEntryContext;
      g.findEntryContext = (/** @type {string} */ id, /** @type {string} */ kind) => ({
        abortion: { kind: 'wtlb', screen: 'answers-entry', collection: 'Answers Only God Can Give', title: 'Thus Says The Lord Regarding Abortion', entry: ABORTION },
        'embracing-the-gift': { kind: 'holy-days', screen: 'holy-days-entry', collection: 'Regarding The Holy Days', title: 'Embracing The Gift', entry: { type: 'wtlb', sourceLabel: 'Words To Live By: Part One' } },
        'purity-ch1': { kind: 'study-letter', screen: 'bible-study-chapter', collection: 'Purity - Bible/Letter Study', title: 'Purity Part One: Purity is Important to God' },
      })[id] || base(id, kind);
    });
    /** @param {string} id @param {string[]} texts */
    function topic(id, texts) {
      const page = document.createElement('div');
      page.innerHTML = texts.map((t, i) => `<p data-hl-key="wtlb:${id}:${i}">${t}</p>`).join('');
      document.body.appendChild(page);
      return page;
    }

    it('a letter: its name, then its page quoting the first and last words; a cut word is whole, a footnote mark is never quoted', () => {
      const p = document.createElement('p');
      p.setAttribute('data-hl-key', 'letter:the-wide-path:4');
      p.innerHTML = 'Beloved, walk the narrow way.<span class="fn-ref">3</span> Few are they who find it.';
      document.body.appendChild(p);
      const out = /** @type {any} */ (passageCopy(range(/** @type {Node} */ (p.firstChild), 1, lastText(p), lastText(p).length)));
      expect(out.body).toBe('Beloved, walk the narrow way. Few are they who find it.');
      expect(out.reference).toBe('The Wide Path (Volume Two)');
      // "eloved," was copied until 12-23; "way. Few" runs across the site's "[3]".
      expect(linkOf(out)).toBe(SITE + 'The_Wide_Path#:~:text=Beloved%2C%20walk%20the%20narrow,they%20who%20find%20it%2E');
      expect(out.text).toBe('"' + out.body + '"\n\n' + linkOf(out));   // the whole address, so Discord links it (Corbin 12-21)
    });

    it('an Answers passage names the letter it is from and links there, never quoting its source line', () => {
      const page = topic('abortion', ABORTION.paragraphs.map((p) => p.text));
      const out = /** @type {any} */ (passageCopy(range(page, 1, page, 3)));
      expect(out.reference).toBe('Abortion: Murder of the Innocent (Volume Two)');
      expect(linkOf(out)).toBe(SITE + 'Abortion:_Murder_of_the_Innocent#:~:text=Therefore%2C%20thus%20says%20The,death%20of%20the%20guilty%2E');
    });

    it('words across Answers passages name the topic and link its own page', () => {
      const page = topic('abortion', ABORTION.paragraphs.map((p) => p.text));
      const out = /** @type {any} */ (passageCopy(range(page, 1, page, 5)));
      expect(out.reference).toBe('Thus Says The Lord Regarding Abortion (Answers Only God Can Give)');
      expect(linkOf(out)).toBe('https://answersonlygodcangive.com/Thus_Says_The_Lord_Regarding_Abortion#:~:text=Therefore%2C%20thus%20says%20The,Another%20passage%20from%20Pentecost%2E');
    });

    it('the reader\'s journal never gets a link', () => {
      const p = document.createElement('p');
      p.setAttribute('data-hl-key', 'journal:e1:b1');
      p.textContent = 'What I learned today';
      document.body.appendChild(p);
      expect(/** @type {any} */ (passageCopy(range(p, 0, p, 1)))).toMatchObject({ source: null, text: 'What I learned today' });
    });
  });
});

describe('Copy and Share', () => {
  /** @type {PropertyDescriptor | undefined} */ let origClipboard;
  /** @type {PropertyDescriptor | undefined} */ let origShare;
  /** @type {any} */ let origExec;

  beforeEach(() => {
    origClipboard = Object.getOwnPropertyDescriptor(navigator, 'clipboard');
    origShare = Object.getOwnPropertyDescriptor(navigator, 'share');
    origExec = /** @type {any} */ (document).execCommand;
  });

  afterEach(() => {
    if (origClipboard) Object.defineProperty(navigator, 'clipboard', origClipboard);
    else delete /** @type {any} */ (navigator).clipboard;
    if (origShare) Object.defineProperty(navigator, 'share', origShare);
    else delete /** @type {any} */ (navigator).share;
    /** @type {any} */ (document).execCommand = origExec;
  });

  /** @param {any} value */
  function setClipboard(value) {
    Object.defineProperty(navigator, 'clipboard', { value, writable: true, configurable: true });
  }
  /** @param {any} value */
  function setShare(value) {
    Object.defineProperty(navigator, 'share', { value, writable: true, configurable: true });
  }
  /** @param {string} name */
  function rejectWith(name) {
    return () => Promise.reject(Object.assign(new Error(name), { name }));
  }

  describe('copyText', () => {
    it("resolves 'copied' when the clipboard accepts the text", async () => {
      const writeText = vi.fn(() => Promise.resolve());
      setClipboard({ writeText });
      await expect(copyText('Grace')).resolves.toBe('copied');
      expect(writeText).toHaveBeenCalledWith('Grace');
    });

    it("a browser that never answers has failed after the wait: \u22ef's Copy, Home's link and an answer's card say so too", async () => {
      vi.useFakeTimers();
      try {
        setClipboard({ writeText: () => new Promise(() => {}) });
        const said = vi.fn();
        copyText('x').then(said);
        await vi.advanceTimersByTimeAsync(COPY_WAIT_MS - 1);
        expect(said).not.toHaveBeenCalled();
        await vi.advanceTimersByTimeAsync(1);
        expect(said).toHaveBeenCalledWith('failed');
      } finally { vi.useRealTimers(); }
    });

    it("resolves 'failed' (never rejects) when the browser refuses", async () => {
      setClipboard({ writeText: rejectWith('NotAllowedError') });
      await expect(copyText('Grace')).resolves.toBe('failed');
    });
  });

  describe('shareText', () => {
    it("resolves 'shared' when the native share sheet completes", async () => {
      const share = vi.fn(() => Promise.resolve());
      setShare(share);
      await expect(shareText('Peace')).resolves.toBe('shared');
      expect(share).toHaveBeenCalledWith({ text: 'Peace' });
    });

    it("resolves 'cancelled' on AbortError and copies nothing", async () => {
      const writeText = vi.fn(() => Promise.resolve());
      setClipboard({ writeText });
      setShare(rejectWith('AbortError'));
      await expect(shareText('Peace')).resolves.toBe('cancelled');
      expect(writeText).not.toHaveBeenCalled();
    });

    it("copies instead when the share fails for another reason: 'copied-instead'", async () => {
      const writeText = vi.fn(() => Promise.resolve());
      setClipboard({ writeText });
      setShare(rejectWith('NotAllowedError'));
      await expect(shareText('Peace')).resolves.toBe('copied-instead');
      expect(writeText).toHaveBeenCalledWith('Peace');
    });
  });

  describe("shareText in the Android app: the phone's own share sheet (sh1)", () => {
    /** @type {any} */ let bridge;
    /** @type {any} */ const G = globalThis;
    /** @type {any} */ let prev;

    beforeEach(() => {
      prev = G.PlatformBridge;
      bridge = { isAndroid: true, shareText: vi.fn(() => true) };
      G.PlatformBridge = bridge;
      setShare(undefined);   // the WebView has no navigator.share
    });
    afterEach(() => {
      if (prev === undefined) delete G.PlatformBridge; else G.PlatformBridge = prev;
    });

    it("hands the text to the share sheet: 'shared', and nothing is copied", async () => {
      const writeText = vi.fn(() => Promise.resolve());
      setClipboard({ writeText });
      await expect(shareText('Peace')).resolves.toBe('shared');
      expect(bridge.shareText).toHaveBeenCalledWith('Peace');
      expect(writeText).not.toHaveBeenCalled();
    });
  });

  /* A reader's report, 2026-11-20: "I hit copy and nothing happens. Then the highlighted area is deselected."
     The Copy button waited on the async Clipboard API alone; a browser that never answers it showed nothing. */
  describe('copyNow (the Copy button, inside the tap)', () => {
    /** execCommand('copy') as a browser runs it: a `copy` event with a clipboardData, true when a listener took it.
        @param {Record<string, string>} data */
    function realExec(data) {
      return vi.fn(() => {
        const ev = new Event('copy', { bubbles: true, cancelable: true });
        Object.defineProperty(ev, 'clipboardData', { value: { setData: (/** @type {string} */ t, /** @type {string} */ v) => { data[t] = v; } } });
        document.body.dispatchEvent(ev);
        return ev.defaultPrevented;
      });
    }

    it("puts the text on the copy event the tap raises: 'copied', and the async API is never asked", async () => {
      /** @type {Record<string, string>} */ const data = {};
      /** @type {any} */ (document).execCommand = realExec(data);
      const writeText = vi.fn(() => new Promise(() => {}));   // would never answer
      setClipboard({ writeText });
      await expect(copyNow('Grace')).resolves.toBe('copied');
      expect(data['text/plain']).toBe('Grace');
      expect(writeText).not.toHaveBeenCalled();
    });
  });

  describe('shareCanvasImage (the Answers share card, AOGCG O6)', () => {
    /** @type {any} */ let origCanShare;
    beforeEach(() => { origCanShare = Object.getOwnPropertyDescriptor(navigator, 'canShare'); });
    afterEach(() => {
      if (origCanShare) Object.defineProperty(navigator, 'canShare', origCanShare);
      else delete /** @type {any} */ (navigator).canShare;
      delete /** @type {any} */ (window).PlatformBridge;
      delete /** @type {any} */ (window).__onExportComplete;
    });
    const blob = new Blob(['png'], { type: 'image/png' });
    const canvas = () => /** @type {any} */ ({
      toDataURL: vi.fn(() => 'data:image/png;base64,QUJD'),
      toBlob: vi.fn((/** @type {any} */ cb) => cb(blob)),
    });
    /** @param {boolean} ok */
    const setCanShare = (ok) => Object.defineProperty(navigator, 'canShare', { value: vi.fn(() => ok), writable: true, configurable: true });

    it('a browser that can share files gets the PNG as a file; closing the sheet is quiet', async () => {
      const share = vi.fn(() => Promise.resolve());
      setShare(share);
      setCanShare(true);
      expect(await shareCanvasImage(canvas(), 'answer-card.png')).toBe('shared');
      const arg = /** @type {any} */ (share.mock.calls[0])[0];
      expect(arg.files[0].name).toBe('answer-card.png');
      expect(arg.files[0].type).toBe('image/png');
      setShare(rejectWith('AbortError'));
      expect(await shareCanvasImage(canvas(), 'answer-card.png')).toBe('cancelled');
    });

    it('with no file share, or a share that fails, the PNG is saved through the app\'s one download path', async () => {
      const saveToFile = vi.fn(() => /** @type {any} */ (window).__onExportComplete('ok'));
      /** @type {any} */ (window).PlatformBridge = { isAndroid: false, saveToFile };
      setCanShare(false);
      expect(await shareCanvasImage(canvas(), 'answer-card.png')).toBe('saved');
      expect(saveToFile).toHaveBeenCalledWith('answer-card.png', blob);
      setCanShare(true);
      setShare(rejectWith('NotAllowedError'));
      expect(await shareCanvasImage(canvas(), 'answer-card.png')).toBe('saved');
      saveToFile.mockImplementation(() => /** @type {any} */ (window).__onExportComplete('error:quota'));
      setCanShare(false);
      expect(await shareCanvasImage(canvas(), 'answer-card.png')).toBe('failed');
    });
  });
});

describe('the link under it', () => {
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

  describe('From the letters, on Copy and on Share, each set on its own', () => {
    const key = ['letter:the-wide-path:1'];
    const APP = app('the-wide-path', 'letter:the-wide-path:1');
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
  });

  describe('the uncovered sides: quoting, fallbacks, no settings, no words', () => {
    it('quotedPassage: one quotation stays one, whatever is quoted in it and with a reference after it', () => {
      for (const b of ['“Thus says The Lord: Say, “I am His.” And I shall answer.”', '“I am The Word.” (John 1:1)', '"I am The Word." (John 1:1)(Revelation 19:13)']) expect(quotedPassage(b)).toBe(b);
      expect(quotedPassage('“One.” He said, “Two.”'), 'two quotations with words between are not one').toBe('"“One.” He said, “Two.”"');
      expect(quotedPassage('“One.” and more')).toBe('"“One.” and more"');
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

    it('no words travel as nothing, with or without a note or a source', () => {
      expect(sharedText('', null, { action: 'share', note: 'Mine' })).toBe('Mine');
      expect(sharedText(null, null, { action: 'share' })).toBe('');
      const src = { kind: /** @type {'scripture'} */ ('scripture'), place: 'John 3:16', translation: 'NKJV', title: '', citation: '', siteLink: '', appLink: '' };
      expect(sharedText('', src, { action: 'share', choice: 'none' })).toBe('');
      expect(sharedText('  ', src, { action: 'share', choice: 'none' })).toBe('');
    });
  });
});

describe('where it is from', () => {
  const DATA = join(dirname(fileURLToPath(import.meta.url)), '..', 'data');
  const FILES = ['volume-one', 'volume-two', 'volume-three', 'volume-four', 'volume-five', 'volume-six', 'volume-seven', 'letters-timothy',
    'letters-flock', 'lords-rebuke', 'wtlb-one', 'wtlb-two', 'the-blessed', 'holy-days', 'answers', 'bible-studies'];
  /** [the id its keys have, its book, its screen, its volKey, its page on the website] */
  const INTROS = [['introduction', 'Words To Live By: Part One', 'wtlb-one-entry', 'wtlb1', 'Words_To_Live_By:_Part_One'],
    ['wtlb2-introduction', 'Words To Live By: Part Two', 'wtlb-two-entry', 'wtlb2', 'Words_To_Live_By:_Part_Two'], ['blessed-introduction', 'The Blessed', 'blessed-entry', 'blessed', 'The_Blessed:_More_Declarations_of_Blessedness_From_The_Lord,_Our_God_and_Savior']];
  const g = globalThis, had = {};
  let settings = {};
  /** @type {any[]} [collection, entry], every one a journal can hold */ const texts = [];

  beforeAll(() => {
    const corpus = {};
    for (const f of FILES) runInNewContext(readFileSync(join(DATA, f + '.js'), 'utf8'), corpus);
    const html = readFileSync(join(DATA, '../../index.html'), 'utf8'), at = html.indexOf('const studyShortTitle = ');
    const all = { ...corpus, ...resolution, JournalHelpers, StateStore: { get: () => ({ settings }) }, NoteStore, AnnotationStore, noteSourceLabel, VOT_LETTER_REGISTRY: new Map(),
      studyShortTitle: runInNewContext('(' + html.slice(at + 24, html.indexOf('\n};', at) + 2) + ')') };
    for (const [k, v] of Object.entries(all)) { had[k] = g[k]; g[k] = v; }
    for (const c of resolution.COLLECTIONS) for (const e of [].concat(corpus[c.prefaceGlobal] || [], corpus[c.globalName] || [])) texts.push([c, e]);
    for (const [c, e] of texts) g.VOT_LETTER_REGISTRY.set(c.registryLabel + '::' + e.title, { id: e.id, volKey: c.volKey });   // as index.html builds it
    for (const s of corpus.BIBLE_STUDIES) for (const e of s.chapters) texts.push([{ volKey: 'study', kind: 'letter', study: s }, e]);
  });
  beforeEach(() => { settings = {}; });
  afterAll(() => { for (const k of Object.keys(had)) if (had[k] === undefined) delete g[k]; else g[k] = had[k]; });

  describe('a card in a journal, copied', () => {
    it('every text goes by its own name, a topic of Answers too, not by the letter it opens with', () => {
      expect(texts.length).toBeGreaterThan(900);
      const wrong = texts.filter(([c, e]) => cardText({ type: 'letter-card', volKey: c.volKey, letterId: e.id }, 'copy').split('\n')[0] !== e.title).map(([c, e]) => c.volKey + ' ' + e.id);
      expect(wrong).toEqual([]);
    });
    it('and its link is the page’s, the app’s at its first words', () => {
      const topic = { type: 'letter-card', volKey: 'answers', letterId: 'god-speaks-about-idolatry' };
      expect(cardText(topic, 'copy')).toBe('God Speaks About Idolatry\nhttps://answersonlygodcangive.com/God_Speaks_About_Idolatry');
      expect(cardText(topic, 'share')).toMatch(/^God Speaks About Idolatry\nhttps:\/\/votreader\.github\.io\/app\/wtlb-god-speaks-about-idolatry\?p=wtlb:god-speaks-about-idolatry:\d+$/);
      expect(cardText({ type: 'chapter-card', bookId: 'john', chapter: 3 }, 'copy')).toMatch(/^John 3(\n|$)/);
    });
  });

  describe('where a copied passage is from', () => {
    it('a letter keeps its volume and number', () => {
      expect(passageReference(['letter:the-wide-path:3'])).toBe('Volume Two, Letter 1: The Wide Path');
      expect(passageReference(['blessed:' + texts.find(([c, e]) => c.volKey === 'blessed' && e.id !== 'introduction')[1].id + ':0'])).toMatch(/ \(The Blessed\)$/);
    });
  });

  describe('three Introductions, one id (words-3)', () => {
    it('a copy names its own book and gives that book’s address, on the website and in the app', () => {
      for (const [id, book, , , site] of INTROS) {
        expect(passageReference(['wtlb:' + id + ':0'])).toBe('Introduction (' + book + ')');
        expect(passageSourceFor(['wtlb:' + id + ':0']).siteLink).toMatch(new RegExp('/' + site + '#Introduction$'));
        expect(passageLinkFor('wtlb:' + id + ':0')).toMatch(new RegExp('/wtlb-' + id + '\\?p=wtlb:' + id + ':0$'));
      }
    });
  });
});

describe('notes sent out', () => {
  // Local-time construction keeps the absolute-date assertions independent
  // of the host timezone (the composer formats in local time).
  const EXPORT_TS = new Date(2026, 6, 3).getTime();   // July 3, 2026
  const NOTE_TS = new Date(2026, 5, 12).getTime();    // June 12, 2026

  const label = (note) => note._label || 'Unknown';

  describe('composeNotesExport', () => {
    it('groups a 3-note notebook by source label with quotes, bodies, and dates', () => {
      const notes = [
        { _label: 'Genesis 1:1-2', fullText: 'In the beginning', body: 'Creation note.', updated: NOTE_TS },
        { _label: 'Genesis 1:1-2', fullText: 'And the earth was without form', body: '', updated: NOTE_TS },
        { _label: 'The Wide Path', fullText: 'Walk the narrow way', body: 'Letter thought.', created: NOTE_TS },
      ];
      const doc = composeNotesExport({ title: 'Devotional', notes, resolveLabel: label, now: EXPORT_TS });
      expect(doc).toBe(
        '# Devotional\n' +
        '\n' +
        '3 notes · Exported July 3, 2026 · VOTReader\n' +
        '\n' +
        '## Genesis 1:1-2\n' +
        '\n' +
        '> “In the beginning”\n' +
        '\n' +
        'Creation note.\n' +
        '\n' +
        '— June 12, 2026\n' +
        '\n' +
        '> “And the earth was without form”\n' +
        '\n' +
        '— June 12, 2026\n' +
        '\n' +
        '## The Wide Path\n' +
        '\n' +
        '> “Walk the narrow way”\n' +
        '\n' +
        'Letter thought.\n' +
        '\n' +
        '— June 12, 2026\n'
      );
    });
  });

  describe('shareNotesExport', () => {
    afterEach(() => {
      vi.unstubAllGlobals();
      window.__onExportComplete = null;
    });

    it('prefers navigator.share when the host provides it', () => {
      const share = vi.fn(() => Promise.resolve());
      vi.stubGlobal('navigator', { share });
      const saveToFile = vi.fn();
      vi.stubGlobal('PlatformBridge', { saveToFile });
      const out = shareNotesExport({ title: 'Devotional', filename: 'f.md', text: 'doc' });
      expect(out).toBe('share');
      expect(share).toHaveBeenCalledWith({ title: 'Devotional', text: 'doc' });
      expect(saveToFile).not.toHaveBeenCalled();
    });

    // sweep v086: navigator.share(...).catch(() => {}) discarded every rejection,
    // so a share the host refused (NotAllowedError: activation lapsed or blocked
    // by policy; DataError/TypeError: text too large for the target) left the
    // reader with no file and no message. Only a user cancel is silent now.
    const settle = () => new Promise((r) => setTimeout(r, 0));

    it('falls back to PlatformBridge.saveToFile when the share is refused (NotAllowedError)', async () => {
      const share = vi.fn(() => Promise.reject(new DOMException('Must be handling a user gesture', 'NotAllowedError')));
      vi.stubGlobal('navigator', { share });
      const saveToFile = vi.fn();
      vi.stubGlobal('PlatformBridge', { saveToFile });
      const toast = vi.fn();
      vi.stubGlobal('showToast', toast);
      shareNotesExport({ title: 'Devotional', filename: 'Devotional notes 2026-07-03.md', text: 'doc' });
      await settle();
      expect(saveToFile).toHaveBeenCalledWith('Devotional notes 2026-07-03.md', 'doc');
      // The fallback save reports through the same one-shot toast contract.
      expect(typeof window.__onExportComplete).toBe('function');
      window.__onExportComplete('ok');
      expect(toast).toHaveBeenCalledWith(expect.objectContaining({ text: 'Saved as a file.' }));
    });

    it('the Android app opens its own share sheet with the plain text, no .md file (n345)', () => {
      vi.stubGlobal('navigator', {});
      const saveToFile = vi.fn();
      const shareText = vi.fn(() => true);
      vi.stubGlobal('PlatformBridge', { isAndroid: true, saveToFile, shareText });
      const md = composeNotesExport({ title: 'Devotional', notes: [{ body: 'Mine', fullText: 'For God so loved' }], now: 0 });
      const out = shareNotesExport({ title: 'Devotional', filename: 'f.md', text: md });
      expect(out).toBe('share');
      expect(shareText).toHaveBeenCalledWith(notesAsPlainText(md));
      expect(saveToFile).not.toHaveBeenCalled();
    });

    it('a text the Android sheet refuses (too long) is saved as a file instead', () => {
      vi.stubGlobal('navigator', {});
      const saveToFile = vi.fn();
      vi.stubGlobal('PlatformBridge', { isAndroid: true, saveToFile, shareText: vi.fn(() => false) });
      expect(shareNotesExport({ title: 'T', filename: 'f.md', text: 'doc' })).toBe('file');
      expect(saveToFile).toHaveBeenCalledWith('f.md', 'doc');
    });
  });
});
