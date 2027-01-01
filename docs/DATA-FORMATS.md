# Data formats — collection-by-collection

> Moved verbatim from CLAUDE.md on 2026-09-22, so the briefing that loads into every agent session stays short.
> The permanent data rules (ASCII hyphen in verse ranges, ASCII delimiters, decimal verse markers, `check_balance.py`
> after every batch edit) stay in CLAUDE.md, "Permanent rules". `npm run check -- data schemas footnotes`
> (`tools/validate-schemas.js --strict`) is the executable form of these shapes.

## Format A: Rich JSON-style (Volumes 1-7, Lord's Rebuke, Letters to Flock, Letters from Timothy)

```js
{
  "id": "the-wide-path",                    // URL slug
  "num": 1,                                 // sequence in volume
  "title": "The Wide Path",
  "date": "3/28/05",
  "from": "From The Lord, Our God and Savior",
  "spoken": "The Word of The Lord Spoken to Timothy",
  "forLine": "For All Those Who Have Ears to Hear",
  "audioUrl": "https://thevolumesoftruth.bandcamp.com/...",
  "soundcloudUrl": "...",                   // V1, V3, Timothy only
  "videoVoiceUrl": "https://www.youtube.com/...",
  "videoMusicUrl": "https://www.youtube.com/...",
  "relatedTopics": [
    { "label": "Regarding X", "url": "https://answersonlygodcangive.com/Regarding_X" }
  ],
  "footnotes": {
    "1": { "type": "scripture", "ref": "Isaiah 13:11" },
    "2": { "type": "scripture", "ref": "Psalm 2:12", "seeAlso": { "collection": "Volume Three", "letterTitle": "Grafted In", "label": "Grafted In", "excerpt": "..." } },
    "3": { "type": "note", "text": "Also read: 'Grafted In'", "link": { "collection": "Volume Three", "letterTitle": "Grafted In" } },
    "4": { "type": "note", "text": "External resource", "url": "https://..." }
  },
  "nkjv": {
    "Isaiah 13:11": "I will punish the world for its evil...",
    "Psalm 2:12": "Kiss the Son, lest He be angry..."
  },
  "metaAddendum": "\"Other Letter Title\"",        // Optional (V2 has 2)
  "metaAddendumUrl": "https://...",                // Optional
  "metaAddendumLink": { "collection": "Volume One", "letterTitle": "Other Letter Title" },
  "metaAddendumInternal": "judgment-of-god",       // Same-volume id
  "blocks": [
    { "type": "para", "segments": [
      { "t": "bold-italic", "v": "Thus says The Lord:" },
      { "t": "text", "v": " Peoples of..." },
      { "t": "italic", "v": "I shall surely..." },
      { "t": "fn", "v": "1" }
    ]},
    { "type": "poetry", "lines": [
      [{ "t": "text", "v": "Therefore, turn from this" }],
      [{ "t": "stanza-break" }],
      [{ "t": "italic", "v": "For I AM HE!..." }, { "t": "fn", "v": "2" }]
    ]},
    { "type": "closing", "text": "Says The Lord." },
    { "type": "closing-fn", "segments": [...] },   // Closing with attached footnote
    { "type": "scripture", ... },                  // Quoted scripture block
    { "type": "note", "text": "..." }              // Editorial note block
  ]
}
```

**A new letter needs its text and nothing else.** Put it in its place in the array and run `npm run build`: Next, Previous,
the lists, the counts, listening and search all read the array (`utils/reading-order.js`). No letter carries its
neighbours; `npm run check -- schemas` refuses one that does.

**A new collection** needs its data file and its row in `COLLECTIONS` (`data/scripture-resolution.js`), standing where it is
read. Then `node tools/collection-lists.js` names, with file and line, every hand-written list that still has to be told
(the loader, the routes, the search groups, the tools); vitest fails until none is left.

**Block types:** `para`, `poetry`, `closing`, `closing-fn`, `note`, `scripture`, `intro` (an opening paragraph
with `segments`, set apart above the letter; 3 in Volume Two), `heading` (a `text` subheading; LetterView renders it)
**`sectionIntro`** (optional, before `blocks`): an array of `heading` and `para` blocks shown as a framed lead-in above
the letter body (`LetterView.jsx`, class `section-intro-quote`). It is read-tracked (`data-read-seg`) and counted by
`countItemWords`, but not annotatable. Only Volume Seven uses it today.
**Inline `t` types:** `text`, `italic`, `bold-italic`, `bold` (upright; "More Than a Man" sets the words that show how a
prophecy is fulfilled in it), `caps`, `fn`, `stanza-break`, `letter-link`

**What the website's page has and the words alone do not say** (corpus 89; `npm run check -- schemas` checks each, `sync.mjs prove` holds each to the page):

| Where | Key | What it is |
|---|---|---|
| letter | `heading` | the heading over the text, where the website's has a mark the page's name cannot hold (`"Who Is First?"`; 12 letters). `title` stays the letter's name everywhere else: contents, links, search |
| letter | `recordings` | `[{ "url", "label" }]`: the website's further recordings, by its own names (the addenda of "Christmas" and "Obey God") |
| letter | `channel` | the author's YouTube channel among the letter's links. The app draws it under a letter that has a film; the field stands only where the page does otherwise: `true` with no film (18 letters), `false` with one (2). A study's chapter never has it (`BibleStudyChapterView.jsx`) |
| letter | `forLine`, `noteLine` | may hold `\n`: a line of its own, as published. `from`, `spoken`, `forLine` and `noteLine` may be segments, for a note's mark or a link in them |
| `para` | `"tight": true` | on the page this is the last paragraph's next line. It stays a paragraph of its own, because joining the two would take readers' marks off its words, and is drawn without the gap (77, most in Volume Two) |
| `poetry` | `"upright": true` | these lines are not italic on the page; an `italic` run inside stays italic |
| `heading` block | `text` | `"Addendum"`, before a dated addendum |
| any segment | `"size": "small"` or `"large"` | set smaller or larger than the words around it (`"A still small voice."`) |
| any segment | `"u": true` | underlined |

A word that takes a `size` or a `u` is a segment of its own. The drawn text must stay the same to the letter when a segment is cut:
`segmentRenderText` (`utils/segment-dom-text.js`) puts a space between two segments that have none.

The numbered Letters from Timothy begin at `bid` 1: until c89 their first paragraph (id 0) said the header once more. A letter with no block of id 0
has its header drawn under that key (`letter:<id>:0`, `LetterView.jsx`), so a mark or a kept place on the old paragraph stands on the same words. Its
ids stay as they are: a new block never takes 0.

**A line break in a paragraph** (the website's `<br />`) is one `\n` in the text, where the space between the two words
would stand: `"I am The I AM.\nI am The Lord Your God."`. Where the style changes at the break it stands in front of the new
line's words: `{ "t": "italic", "v": "\nNext line" }`; before a footnote's mark or a letter's link it ends the words before it.
The page draws it (`.letter-para`, `white-space: pre-line`); search, a one-line preview and anything else that reads the text
in a row takes it for a space (`segmentsReadText`; `segmentsLaidText` keeps the lines). One character for one space: a
reader's marks and the read-along's words count along the text and stay on their words. A `closing` line's `text` breaks the
same way (`"Says The Lord, The One who sees,\nThe One who knows."`). An **empty line** starts a new
`para`. In eleven paragraphs of before December 2026 it stands inside one, as `\n` and then `{ "t": "stanza-break" }`, because
a new paragraph would have taken the marks behind it away from their words; so it does in the studies (Format D). A letter's poem has its lines in `lines`, not `\n`.
`node tools/site-sync/sync.mjs prove` holds every line of every letter against the website's page (Volume Two's own layout
is held to it like the rest).

**The words of a note** (`nkjv`): with no tag they are the app's own NKJV to the letter (`books.js`; Matthew from `matthew-plain.js`), its capitals, its
LORD and its quotation marks too. A compound is `"Isaiah 2:11 — words | 2:17 — words"`. A key with a tag, `"John 14:6 (CJB)"`, holds that edition's words as it
prints them; a part of a compound with no tag of its own is the key's edition. An edition the app carries (KJV, ASV, HNV, ...) is compared with its file; two
HNV verses are the older printing the website links to (`LINKED_TEXTS` in `tools/validate-schemas.js`).

## Format B: Simple paragraph (WTLB One, WTLB Two, The Blessed)

```js
{
  "id": "matters-of-the-heart",
  "num": 11,
  "title": "Matters of the Heart",
  "paragraphs": [
    { "align": "center", "text": "The wailing of the penitent\nBrings forth healing;" },
    { "align": "justify", "text": "Plain prose with _italic_ and **bold** and {{ref:Matthew 4:4}} inline scripture refs and {{nav:esther:7}} bible-chapter nav links." }
  ],
  "scriptures": { "Matthew 4:4": "But He answered..." },   // Optional per-entry NKJV
  "versions": { "Romans 10:4": "CJB" }                     // Optional: the edition the website opens for a cite, where it is not the NKJV
}
```

**Line breaks inside `text`** stand as the website draws them, one `\n` for each `<br>` of the page: `\n` ends a line, `\n\n`
leaves an empty line between two stanzas, `\n\n\n` two (eight places). None at the start or the end of a paragraph; a `<p>` of
the page is a paragraph here. Until c87 every break was in the data twice. site-sync's proof holds them to the page
(`tools/site-sync/proof.mjs`); a place that differs on purpose is named with its reason in `accepted.json`.

**`"small": true`** on a paragraph: the page prints it smaller than the words around it ("The Voice of The Lord" in Part Two), as a letter's `size` does.

**What the page has around the words** stands on the entry in a letter's fields: `audioUrl`, `videoVoiceUrl`, `relatedTopics` and the rest of Format A's.
Two entries have any: "A Psalm of David" (Part One) and "Bound by The Word" (Part Two).

**Three entries have the id `introduction`**, one in each book. In a reader's marks, notes and links Part Two's is `wtlb:wtlb2-introduction:<n>` and The
Blessed's `wtlb:blessed-introduction:<n>` (`keyIdOf`, `utils/hl-keys.js`); Part One's keeps `wtlb:introduction:<n>`. Marks made before December 2026 are given
to the book whose words they hold (`utils/introduction-marks.js`).

**Inline patterns inside `text`:**
- `_italic_` (single underscore)
- `**bold**` (double asterisk)
- `{{ref:Book Chapter:Verse}}` — tappable scripture popup; `{{ref:Esther 7}}` opens the whole chapter from the app's own Bible
- `versions` names another edition for a cite of the entry. The text keeps the plain cite; the card opens `Romans 10:4 (CJB)`, whose words stand in
  `WTLB_SCRIPTURES` (`wtlb-scriptures.js`) under exactly that key, beside the plain one: the Answers read the same dictionary
- `{{nav:bookId:chapter}}` — navigate to Bible chapter (e.g. `{{nav:esther:7}}`)
- `{{nav:note:*}}` — a footnote of the entry's own, drawn as a star; its card is `entry.footnotes["*"]` (`{ type: "note", text, url, link }`, as in Format A). For a letter or an Answers topic the website links to by number
- `†` — section divider character (The Blessed)
- `~ [From "Letter Title" ~ Volume X]` — attribution at end of WTLB entry (tap-through wired)

## What stands under a collection's contents (contents-links.js)

`CONTENTS_LINKS`: `{ volKey: { recordings, videos, channel, relatedTopics, bibleStudies } }`, in the fields a letter keeps the same things in. Made by
`tools/site-sync` from the collection's own page, so a new playlist comes by itself; a row is named by where it leads ("Audio on Bandcamp"), not by the
website's words for it, and a host the tool does not know stops the run. Drawn by `ContentsLinks` (`RelatedGroups.jsx`).

## Format C: Bible book (books.js, books-restored.js, matthew.js, bible-*.js)

```js
{
  "id": "ephesians", "title": "Ephesians",
  "subtitle": "...",
  "chapters": [
    { "num": 1, "title": "...", "sections": [{ "heading": "...", "verses": [{ "n": 1, "text": "..." }] }] }
  ]
}
```

### The Matthew Study Bible (matthew.js, matthew-nkjv.js)

As its PDF prints it: the wording, the order of the notes and their quotation marks are the book's. Beside Format C's fields:

- `preface` `{ title, blocks }`: the book's two opening pages, letter blocks as in Format A, unfolded on the contents page.
- `recordings` `[{ label, url }]`: the recordings outside the app, "On the website" on the contents page.
- A chapter's `votNotes` `[{ ref, vol, letter, excerpt }]`, `scriptures` `[{ ref, cite }]` and `links` `[{ label, url }]`. Where the book
  has them: `word` the word of the verse a note stands on ("wedding garment:"), `remark` Timothy's own words under a quotation,
  `study` the id of the app's study a link opens. A `votNotes` row whose letter is not in the app is text and opens nothing.
- `MATTHEW_NKJV`: the words each `cite` opens, under exactly that key, verse numbers as `"19. text 20. text"`. A passage of Matthew has
  the study's own words and ends in `(The Scriptures of Truth)`, in the key or, in a compound, in its part's label; all others are the NKJV.

### Where a poem's lines and the paragraphs begin (lines-<edition>.json)

A verse is one string, so its printed lines are kept beside it, never in it: `lines-nkjv.json` (with the restored-name
NKJV's own places), `-web`, `-hnv`, `-asv`, `-bsb`, `-net`, `-lsv`. Places come only from the publisher's own page or file (the
LSV's from its "||", which stays in the verse); the KJV, Geneva, Young and Rotherham mark none. `lines-kjv.json` holds `titles`: the titles of 116 Psalms, which our
KJV text lacks, shown above verse 1 and outside it (KJV and KJV-R); `lines-rvr.json` the 124 of the Reina-Valera. What stands on a
row of its own inside a verse of those five is told word for word in `tools/bible-rows.tsv` (a Psalm's title in `-ylt`, `-gnv`, `-ebr`;
a letter of Psalm 119 in these and `-rvr`; the note at the end of a letter in `-kjv`, with the KJV-R's own places, and `-gnv`) and
written by `node tools/gen-verse-lines.mjs --rows`, which needs no sources: "1TP18" is a title and the verse, "27PT65" a verse and its note.
Where a verse of Psalm 119 opens with its letter, the page draws no heading of its own above it. The HNV's
Song of Solomon names who speaks (`<Friends>` in a verse's code): drawn above his line, no letter of the verse. Generated by `tools/gen-verse-lines.mjs` (its header has
the code of a verse, "1TA18A25"); `tools/gen-verse-lines.test.js` fails when a verse's words change under its lines: run
the generator again, or that verse's lines may begin at the wrong word. No CORPUS_VERSION bump: the texts are untouched.

`src/data/heading-passages.js`: the passages the NKJV prints under its headings (Matthew 14, Mark 6 and Luke 9 over John 6:1), by the first
verse of the app's own section. `node tools/gen-heading-passages.mjs DIR` writes it from the pages `gen-verse-lines.mjs --fetch DIR nkjv` brings; after a
heading moved, run it again.

`src/data/print-<edition>.js`: what a printed Bible sets apart inside a verse, for Settings > Reading > Words of YahuShua in red and Added words in
italics: "5:37-83,90-" is verse 5, its characters 37 to 83 and from 90 to its end. Each comes out of its publisher's own pages and files
(`node tools/gen-verse-print.mjs DIR`, the DIR of `gen-verse-lines.mjs --fetch`): the NKJV, KJV, BSB, WEB and HNV mark His words, the NKJV, KJV, BSB and
ASV the added ones; NKJV-R and KJV-R stand in the same files, where a Name moved them. Nothing marks it in the others, so nothing is guessed.
Fetched when a switch wants it, then kept like a translation. **After a changed verse in one of these, run it again:** a run that would begin or
end inside a word leaves its verse plain.

`src/data/notes-<edition>.js`, by the same tool: the translators' own notes, for Settings > Reading > Translators' notes. By book and chapter, each
`[verse, the character its sign stands before, its words]`, `*stars*` around what is printed in italics: `[3,45,"Or *from above*"]`. NKJV 7,929, BSB
4,854, WEB 1,122, HNV 1,185, KJV 6,959 (the margin of 1611, which its file has for the Old Testament only, all at a verse's end). The sign is drawn
by app.css (`.verse-note`) and is no character of the verse.

`paras` in the `lines-` file says which verses begin a paragraph, for Settings > Reading > Verses in paragraphs: "4 7-9v 10:45" is a
paragraph at 4, verses 7 to 9 each on a line of their own (a poem's), and a paragraph inside 10, at its 45th character. The NKJV's, WEB's,
HNV's, ASV's, BSB's and NET's come out of the same pages and files as their lines. The others' stand in `tools/bible-paragraphs.tsv`, whose
head says where each was read; a star marks a borrowed one. In a Bible without `paras` each verse stands by itself.

### One translation more, or one less

The app's translations are one list, `TRANSLATION_OPTIONS` in `index.html`, a line each. The sheet "Bible translation", Compare, the
downloads and their size, the credits on About, the service worker, the tools and the tests all read it.

- **One less:** delete its line, then `npx vitest run tools/translation-lines.test.js`. The test names every file that is left of it, and
  what was made from its words.
- **One more:** put its text in `src/data/bible-<id>.js`, in the shape of the others and with the KJV's verse numbers, and add its line.
  The same test names what is still missing, each with the command that makes it. Its paragraphs come from its publisher's file, or from
  rows of its own in `tools/bible-paragraphs.tsv`; a Bible that marks none can have the LSV's, the starts most Bibles share.
- **Both:** then `npm run build`. Nobody downloads anything again: a text that only came or went leaves CORPUS_VERSION as it is.
- **A line:** `id`; `label`, its short name; `desc`, "Name of the translation — what it is"; `mb`, the size of its files. Where they apply:
  `base`, it holds only the verses that differ from that one; `ot: true`, it is only an Old Testament (a list is never that alone: the
  NKJV stays with it); `lang`, it is in another language; `recommended: true`, a new reader
  begins with it and the sheet's "Recommended" takes it (one with a `lang` only where the phone speaks that language); `credit`, what
  About says of it, where `[words](https://…)` is a link (the NET's is what netbible.com/copyright asks for, word for word).
- The NKJV and the KJV stay: the letters quote the one; the other is read aloud, and the KJV-R and search are built on it.
- Which of them a reader has in his lists is his own choice (`settings.shownTranslations`: a list of ids; `'all'`, or nothing, is all of
  them). A new line comes to everyone who has all of them; who has chosen his own, or began with the recommended ones, finds it under
  "Edit".

### The WEB, the BSB, the NET, the HNV and the LSV, as their publishers have them today

`node tools/regen-publishers-text.mjs` writes the five whole, from bereanbible.com, ebible.org and the NET's own service (its
header has the files, what stays out and how the verses are numbered). When a publisher has a newer text, begin with an empty
source folder (`--from DIR`) and then, in this order:

1. `node tools/gen-verse-lines.mjs --from DIR bsb web net hnv lsv`: the lines of their poetry, counted in the new words.
2. `node tools/bible-mends.mjs --sums`, and `npm run check -- bibles`. A word in a title or an end note: its row in `tools/bible-rows.tsv` as well.
   `node tools/gen-verse-lines.mjs --rows` (the editions with sources: `--from DIR`), for the lines of its verses.
3. `npm run check -- data schemas footnotes`: every footnote that names one of them has its words.
4. The line of each in `index.html` `TRANSLATION_OPTIONS`: `mb`, the size of its files, and the length its `desc` names.
5. `CORPUS_VERSION`, with its line in HISTORY.md.
6. `node tools/build-kjv-twin.mjs`: search reads the BSB's words of the 6,000 most read verses. Then `node tools/build-wordings.mjs`:
   it finds a line in the words of any of them.

The WEB's recording reads the older words. Its timing is by the verse, so it holds as long as the verses keep their numbers.

### The Septuagint (bible-lxx.js): a Bible with gaps

`node tools/regen-lxx.mjs` writes it from `tools/_bibles-cache/LXX.json` (Brenton's English of 1851, public domain: eBible.org's
eng-Brenton of 2026-12-02, compared with a second typed copy and the printed pages, on the KJV's numbers). It has the Old Testament
alone (`ot: true` on its line). Of the KJV's 23,145 verses there 22,938 have a row. The words
of 33 more stand in another verse, which names them: `{"n":17,"text":"…","has":["35:15"]}`. The other 174 are not in the Greek he
translated. `SEPTUAGINT_LACKS` in `tools/validate-schemas.js` lists all 207.

Whose words stand at a verse for its reader is one function, `wordsAt` in `src/data/translations.js`: the Septuagint's; in the New
Testament those of the Bible he read before (`settings.bibleBefore`, else the NKJV); at the 207 nobody's, `{ code: null, text: '' }`,
and the page says `gapWords` there ("Not in the Septuagint", "With verse 17"). A place that shows, names or copies a verse asks it, or
`whoseWords` / `wordsOf` / `translateVerse`, which do. No NKJV words ever stand under the Septuagint's name.

A chapter draws the 207 by `gapsIn`: a run as one line ("14-26 Not in the Septuagint"), outside `HighlightableText`, so it holds nothing
to mark, copy or link, while a link to one of its verses still finds it (`#v-16`). A mark made there in another Bible stays where it is
and shows again in that Bible. A New Testament chapter is wholly the other Bible's page (`bibleFor`), and `elseWhere` is the line over it.
Compare, the related verses, the Scripture Web's panel and a journal entry's page do the same in their places.

### What was wrong in a Bible, and stays mended (tools/bible-mends/)

Every verse of every edition was held against its publisher on 2026-12-24, the Geneva word by word against BibleGateway's
and the print of 1599 a day later. What differed by a slip is in
`tools/bible-mends/<code>.tsv` (verse, the words that stood here, the publisher's; its `#` lines name the source; a row for
the verse `*` is a sign the whole text has wrong, such as Young's two hyphens for a dash), and
`tools/bible-mends.mjs` puts it on a text made anew. `npm run check -- bibles` holds each book against its sum in
`tools/bible-sums.json`: a word that changes unmeant is refused. An edition's file also carries `BIBLE_<CODE>_WAS`, the old
wording of its changed verses, by which `utils/verse-was.js` finds a mark made on it (a verse changed twice has the wording
before the last at its key and a `~`).

The Hebrew and Greek have no list there: `tools/gen-original-words.py` makes them from their sources each time. What STEPBible's
Greek table lacks or spells wrong is in `tools/greek-words.tsv`, and each word gets the accent it has beside its neighbors.

### The restored Name (bible-rnkjv.js, bible-rkjv.js)

`tools/gen-restored-nt.mjs` makes both; its comments hold the rules, their order and the verses set by hand. What they do
not say:

- **Why the printed English decides, not the Greek article.** At a bare "Christ" the Greek has the article about half the
  time (after a preposition it drops by syntax alone), and Delitzsch's Hebrew New Testament writes HaMashiach either way.
  Corbin decided it so all the same (2026-07-20), "in Mashiach" and the address "Prophesy to us, Mashiach!" included.
- **His measure:** "appropriately restore YahuShua HaMashiach", "not just 'The Very HaMashiach', avoid awkward
  translations". What does not read as English is wrong, however well it can be defended.
- **Open, his to decide:** "of Christ" (over 80 verses in each Bible) is "of Mashiach"; the Greek mostly has the article,
  so "of HaMashiach" could be defended: a rule of its own above the one for a bare "Christ". And a brief of 2026-07-21
  asks for every place to be judged singly by its Greek, not by rule; never begun.
- **Left out on purpose, each a task of its own:** the Old Testament, "later; needs real textual analysis of the
  originating language" (YHWH, Adonai, Elohim, GOD in capitals, Daniel 9:25-26); the NKJV under the letters (`nkjv`,
  `wtlb-scriptures.js`). The Matthew Study Bible keeps its own wording (YahuShua, The Messiah).
- **Tone:** a reading aid. Nothing in the app says that other renderings are wrong, or that one spelling is needed to be
  saved ("Regarding Sacred Names", named at the head of the tool).
- Chapter titles and headings are another layer: `books-restored.js`, switched by `settings.restoredNames`.

**After a changed rule, or a mended New Testament verse of the NKJV or KJV** (no check notices that these two are behind):

1. `node tools/gen-restored-nt.mjs`, and read the samples it prints.
2. `node tools/gen-verse-lines.mjs --check`. Where it names `rkjv`: `--rows`. Where it names `rnkjv`: `--fetch DIR` (every
   source, about an hour), then `--from DIR` with no edition's name (with `nkjv` behind it, it writes nothing); of what it
   writes, only `lines-nkjv.json` is meant.
3. `node tools/bible-mends.mjs --sums`, then `npm run check -- bibles`.
4. The two totals and the settled verses in `src/data/texts.test.js`; totals and rules in Settings (`TranslationInfoDesc`).
5. A mark on words of the Name that change keeps its verse but loses its words: these files have no `BIBLE_<CODE>_WAS`,
   and `placeInMended` (`utils/verse-was.js`) asks an overlay's page only for its Bible's. Give them one and have it looked up there
   before the words change.

`CORPUS_VERSION` goes up with it, for a changed comment in the two files as well.

## Format D: Bible Studies (bible-studies.js)

Multi-part studies with chapters. Each study has `parts[].chapterIds[]` referencing chapter entries. Lazy-loaded, so its megabytes cost no cold boot.
A chapter is a Format A letter without the header: `id`, `num`, `title`, `blocks`, `footnotes`, `nkjv`, and `sectionIntro` (the words a section
opens with). Its blocks are Format A's and three more:

| Block | Shape |
|---|---|
| `prophecy-group` | `label` (the book's contents name it so), `intro` and the sides `ot`, `nt`, `vot`, each `{ "label", "blocks" }`: one card a side, `para`, `poetry` and `heading` in it. A side the book does not have is left out. |
| `study-image` | `src`, `alt`: a title plate or a chart (`StudyFigure.jsx`) |
| `cover-image` | `src` |

A line the book ends by hand is `\n` in a card's passage; in a chapter's own text it is a `tight` paragraph where the app has had a paragraph of its own.
A passage's reference is `{{ref:...}}`; its card reads the app's own Bible, which numbers the verses, so `nkjv` holds only
another edition's words, under the reference with its tag (`"Hebrews 10:1-19 (CJB)"`).
A note published in bold or italics has `segments` beside its `text`: the same words, as `text`, `bold`, `italic` or `bold-italic`.
`moved` (on the study) says where the words of a passage of before stand now, for the readers' marks, links and reading places on it
(`utils/study-mark-moves.js`): `"<chapter>:<card>:<side>:<id>"` to the same, for a passage that only has another key, or to a list,
`["<passage>", [from, length, at], ...]`: `length` characters from `from` of the old text stand at `at` of the passage named before them. A
fourth number says they were mended and how many characters they are now, a fifth (1) that they are gone and these are the words beside them.
All are characters of the drawn text (`segmentsDomText`). The table is made by a script from the two texts, once, when a text is set anew;
nobody edits it by hand, and an old key is never given to a new passage (`tools/block-ids.mjs`).

**Four studies are pages of the website** (The State of the Dead, Grace AND The Law, Trinity Exposed, Purity): words, emphasis, underlines, breaks
and notes are the page's, read by `tools/site-sync/studies.mjs` and held to it by `sync.mjs prove` and by every run that brings a changed page.
Bold tells upright (`bold`) from italic (`bold-italic`) there. The page numbers its notes from 1 to its end through all its parts, and so do
the chapters' `footnotes`. Paragraphs the app ran together before December 2026 stay one block with an empty line between, so no mark changes its key.
A chapter's `num` is the website's: an introduction or a preface is 0, is no part in any count, and has no "Part" over it. A segment that
names a topic of the Answers is a `letter-link` with the collection `"Answers Only God Can Give"`; its file is fetched on the tap.
Two studies are books and have no such page: "More Than a Man" and "The Lamb of God".

## Letter counts — downloaded vs. live website

Counted from the data files (the arrays, by evaluation; 2026-09-25, n8-04): an "intro" or "preface" is not in the number beside it.

| Collection | Downloaded | Status |
|---|---|---|
| Volume One | 29 + preface ("A Word of Warning") | ✅ |
| Volume Two | 29 | ✅ |
| Volume Three | 30 | ✅ |
| Volume Four | 29 | ✅ |
| Volume Five | 29 | ✅ |
| Volume Six | 31 | ✅ |
| Volume Seven | 66 + preface ("The Indignation of The Lord") | ✅ |
| The Lord's Rebuke | 30 + preface ("A Warning") | ✅ |
| Letters to the Flock | 67 + preface ("Be My Examples") | ✅ |
| Letters from Timothy | 14 + preface ("Put All Your Trust in The Holy One") | ✅ |
| WTLB Part One | 148 + intro | ✅ |
| WTLB Part Two | 203 (incl. intro) | ✅ |
| The Blessed | 7 sections + intro | ✅ |
| Holy Days | 16 ghost entries (cross-pulled) | ✅ |
| Bible Studies | 7 + Matthew Study Bible (separate file) | partial (see HISTORY §14.5/14.7) |

**Holy Days = ghost album.** Curated cross-references from across other volumes. Each entry has a `sourceLabel` (e.g. "Volume Two"). Audited once for structure/nav; defer content sync until after source sweeps are stable.

**Hidden Manna** (letters Timothy keeps on the website with no page naming them) is not in the app (Corbin, 2026-12-25). `HIDDEN_MANNA_TITLES` in `index.html` lists the titles: the site sync brings none of them in, and `tools/corpus-links.js` refuses one in any collection. The note at Matthew 23:32 names one of them, as the printed book does; it opens nothing.
