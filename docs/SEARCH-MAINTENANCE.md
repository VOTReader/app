# Keeping search good

For anyone (a person, or any model) who changes VOTReader's search after December 2026. Everything here runs with
node and python on one machine; no model, key or network is needed to measure a change.

## What search is for

Corbin (2026-12-23): "most people are using search to find actual content they've seen before, not necessarily querying it
as if it were a place to ask open ended questions." So a change is judged first by whether a reader finds again what they
have read (`real.mjs`, the refind rows). Topics, everyday words and questions are served too, and never at its cost.

## What search is

- `src/search/engine.js`: MiniSearch (bundle-d, `window.VotSearchMini`) plus stages in `src/search/stage-*.js`
  (typo, align, titles, units, originals, meaning, rank, finish). The words are ranked on the page; the search worker
  (bundle w) builds and restores the index and runs the meaning model.
- One search fills every tab: `corpus: 'all'`, `allWords: true`. All, Bible and Volumes are its sides
  (`src/search/page-order.js`, which the page and `real.mjs` both read).
- Meaning: `src/search/semantic.js` runs bge-small (int8, on the device) against one vector per passage, in
  `semantic/units-*.bin`. `nearest.wat` beside it is the source of the routine it compares them with (its head says how to
  assemble it); a row is a multiple of eight numbers.
- What a reader has seen stays put (2026-12-22): a page that says "nothing" waits until the typing rests, and a
  meaning model that comes late adds its texts under the list, never swaps it (`ui/screens/search-run.js`, which the link sheet asks through too). The benches score the
  engine only; judge a page change by the drawn page, typed key by key.

What was added on 2026-12-23, each in one file with its numbers in the header:

| what a reader types | what happens | where |
|---|---|---|
| a word or a topic ("anxiety", "money") | the verses that matter most lead the verses | `worth.js`, `search-worth.json` |
| a question about a topic ("what does the bible say about forgiveness", "how do i pray") | the topic is searched, and the page says so | `ask.js` |
| a subject the letters speak to ("lonely", "divorce", "rapture") | the letters that speak to it lead the Volumes, opened on the words that do; one titled with the word, or among the few that say a phrase, stays first | `worth.js` `subjectOf`, `engine.js` `lettersFirst`, `tools/letter-topics` |
| what one says of himself ("im scared", "my wife left me") | the subject's letters and verses, and the page says so | the same, `says`; `engine.js` `ownWords` |
| a letter by its subject ("which letter talks about hell") | the subject, letters first | `ask.js` |
| a date ("8/31/04", "letters from 2010", "march 28") | the letters of it (a day without its year: of that day in any), or the nearest | `letter-dates.js` |
| a round number in digits ("300 men") | the texts that print it in words, after any that print the digits | `numbers.js` |
| a reference with a translation ("rev 22:12 kjv") | quoted and opened in it | `search-model.js` `editionAsked` |
| a Bible story ("prodigal son", "david and goliath") | the whole passage, one card | `passages.js`, `search-words.json` |
| a passage by words in it ("fishers of men", "more than conquerors") | its card, and first under it its own verse that says them | `stage-passage.js` |
| a word and the place it is in ("faith in hebrews", "sabbath volume 3") | every text there that says the words comes first, and its side leads All | `scope-word.js`, `engine.js` `searchNamed` |
| a misspelt word ("doubting thomes", "do not tak revenge") | the word meant: by the slip, and by the words typed beside it | `near-word.js`, `stage-typo.js` |
| a name as it is heard ("sinagog", "zakeus", "filipians 4 13") | the word, or the book, that sounds so | `near-word.js` `sound` |
| a word the letters have another word for ("horoscope", "covid") | the letters' own word, and the page says so | `search-words.json` `everyday` |
| a word one side says only in another form ("protection": the letters say protect) | that form too, for that side | `search-lexicon.json` `words`, `stage-match.js` |
| a few letters ("sab", "volume 3", "bookmarks") | the thing itself, offered under the box | `suggest.js` |
| anything, by a reader who has opened or marked some texts | those texts a little sooner, never past the first | `seen.js` |
| a line as another translation has it ("he will keep thy life") | the verse, shown and opened in that translation | `wordings.js`, `other-bibles.js` |
| a line in Spanish, Greek or Hebrew ("de tal manera amó Dios al mundo", "εν αρχη ην ο λογος") | the verse, shown and opened in that Bible, which is fetched when such a line is typed | `other-tongues.js` |
| a line a verse says whole ("it is finished", "god is love") | that verse, before the letters that quote it; a letter titled so stays first | `said-first.js` |
| a word spelled or printed otherwise ("honor", "elijah", "today" in the King James) | the word, in every text and in its marks | `tokenize.js` |

## The benches

`npm run bench` runs the five that hold a change up (all in the table but the ladder and the Answers screen's), at once and split over
a quarter of the PC's threads: under three minutes, ten one after another. Run it before a change of the engine or its tables ships. It names what fell, and with it the open rows that miss
now and did not when the floor was recorded. `npm run bench -- --record` writes every floor: only on main's engine, right after a landing.

`npm run bench -- --quick` asks a thousand of their rows in half a minute, and a publish does so by itself when a file of the ranking changed
(`tools/check.mjs`): those that fell in any of fifty trials, and one in nine of the others. Each of them finds its text today and has to go on
doing so. Where a change is worth one that falls (no floor falls, more is won), `--record` goes with it and takes that row off the list.

Each also runs alone: it exits 1 below its floor, `--jobs N` splits it, `--json out.json` keeps every row's outcome.

| command | what it holds | floor | in `npm run bench` |
|---|---|---|---|
| `npm run bench:search` | 500 remembered quotes (400 open, 100 held) + 100 fresh, sealed | `tools/search-bench/baseline.json` | yes |
| `npm run bench:tri` | 600 exact, misremembered and title cases + held and fresh | `tools/search-bench/tri/baseline.json` | yes |
| `npm run bench:hunt` | the fault hunt's queries in 11 families, judged by two judges | `tools/search-bench/hunt/baseline.json` | yes |
| `npm run bench:ladder` | 1,000 searches at ten measured levels: train 480, dev 192, sealed 328 | `tools/search-bench/ladder/baseline.json` | no |
| `npm run bench:answers` | the Answers screen's search on the Answers question set | `tools/answers-questions/` | no |
| `npm run bench:wordings` | 400 lines as twenty Bibles have them or people remember them (200 held), asked by a reader of the NKJV and by one of the BSB | `tools/search-bench/wordings-floor.json` | yes |
| `node tools/search-bench/real.mjs` | 657 short searches for a known text (243 held), and 800 topics, stories, slips, questions and everyday words | `tools/search-bench/real/baseline.json` | yes |

Three more print numbers and hold no floor: `node tools/search-bench/real.mjs --seen` (what a reader's own history does
for them), `node tools/search-bench/suggest.mjs` (how many letters until the thing itself is offered) and
`node tools/search-bench/keys.mjs` (what a key costs, and where the time goes). On the S22 on 2026-12-23 a key took a
median of 3 to 24 ms in a word, 73 in "be still and know that i am god" (354 on the live site that day) and 185 in "the lord is my
shepherd" (421): 8,000 texts say Lord.

The pass rule is in the header of `tools/search-bench.mjs`: what the screen shows first is the right text (the
original, not a reprint), and a sentence target lands on its sentence. The ladder's own notes are in
`tools/search-bench/ladder/README.md`.

## How to judge a change

1. Tune only on open rows: ladder train, the 500's and tri's open cases.
2. Decide on ladder dev: `node tools/search-bench/ladder/compare.mjs before.json after.json --split dev` prints
   paired wins and losses and a McNemar p. Go when the net gain is real (p < 0.05), not on a total that moved by two.
3. No floor may fall: `npm run bench` on the change and on main.
4. Sealed rows (the 500's held and fresh, tri's held and fresh, ladder sealed, `real/refind.json`'s `held`) are counted,
   never read, printed or tuned on. Score them once per idea, after dev says go.

## The meaning model

`semantic/meaning-*.onnx` is BAAI/bge-small-en-v1.5 (MIT), taught with these texts (12-25): for each passage five lines a reader might
type for it, written by a language model, 264,000 in all, and a verse's KJV wording beside its NKJV; fifteen minutes on one graphics
card. No search of a bench was among them.
The weights are 0.85 of the way from the model as published to the taught one, which kept more of what it knew than the whole way.

- Through the whole engine, of 879 searches in people's own words: the right text first in 632 (604 before), in the first five in 801 (743),
  outside the first ten in 59 (102). Of 557 more, sealed until the day it shipped: first 370 (352), first five 488 (461), outside the first
  ten 48 (80); a verse in one's own words first in 36 of 77 (23).
- What it costs: a verse alike in meaning now and then leads where the words alone had the text wanted (`errata.md`, 12-25).
- It spreads its scores wider, so what it cannot tell apart (`MEANING_TIE`) is wider too. A new model needs those looked at again.
- **A sure place** (`sureMeaning`): the model's best text of a side stands second there at the latest and its next one fifth, unless the first
  says the typed words in a row. "everyone has sinned" had Romans 3:23 past the 90th, though the model had it first.
- **Passages** (`tools/semantic-units.mjs`): a verse, or three sentences; none runs from one excerpt of an Answers topic into the next or
  holds the date, address or source line between, and a last sentence the passage before holds is none ("Says The Lord.").
- A changed model means every reader fetches it and the pack once more (on Wi-Fi). Let it go out with a corpus change that needs a new pack anyway.

## Rebuilding after the corpus changes

- Every translation's words: `node tools/build-wordings.mjs` after any change of a verse, and after a translation more or less (CI and
  `tools/translation-lines.test.js` say when it is stale).
- Meaning pack: `node tools/semantic-units.mjs units.json && python tools/build-semantic.py units.json`. A passage
  whose text is unchanged keeps its shipped vector, so a small corpus edit moves only the passages it touched
  (header of `tools/build-semantic.py`).
- Real words no text holds (`words` in `search-lexicon.json`): `node tools/build-real-words.mjs <wordnet dict dir>`. A
  typed word on the list is never searched as another ("york" as "work"); the page says no text holds it. A word a new
  letter brings is found before the list is asked, so an old list does no harm. It also holds the common words that only
  start longer ones here ("jim"), since a finished word on neither side is taken for a slip.
  - A slip that lands on a real word is offered, never searched: "No text has the word “dessert”. Search desert
    instead." The words typed beside it decide first (`slipOf`: "pontius pirate" is Pilate, "away in a manager" is
    manger), then the word the list names (`dessert>desert`). `result.instead` holds it.
  - Another form of a held word is not on the list, so it is searched as that word without a question (repentant,
    repentance).
  - After its words the list holds pairs ("protection=protect"): a word the letters or the Bible say only in another
    form, by WordNet's own links. A new letter needs no new list; a rebuild finds the pairs its words make.
  - Read what the tool decided with `SHOW=1`: a line for each form left out, each slip and each pair. There is no list
    of exceptions; a wrong pair is put right in the rules.
- Which verses matter most, and each topic's verses (`search-worth.json`): `node tools/build-search-worth.mjs`
  (`--check` says whether it is current). It reads the letters' cites, the Scripture Web's cross references and
  `tools/vendor/openbible-topic-votes/`. Then `node tools/build-kjv-twin.mjs`, always after it: the twin takes its
  modern verses from this file.
- The letters' subjects and what readers say of themselves: `tools/letter-topics` (README there), into `search-worth.json` by the same tool. It
  stops when a letter no longer holds the words its passage opens on. **A remembered line is never answered with a subject**: search a sentence
  before adding it, and leave it out if a text says it or nearly. A new letter is in no subject until somebody adds it.
- Any corpus edit also needs a `CORPUS_VERSION` bump (CLAUDE.md).

## A line typed out, and a tab's own side (12-24)

- **A text that says the line so far stays before every text that does not** (`src/search/typed-line.js`, engine.js `lineFirst`),
  the last word counted as far as it is typed. A word half typed is not searched: the words before it are, and what goes on
  with those letters leads. A verse's line may go on into the next verse. From five words the rule stands whatever they are;
  a shorter line said whole is ranked as a name ("mark of the beast"), unless small words leave it one that says something
  ("then he sent"). An original that says nearly the same keeps its lead over its reprint while no original says it as typed, and
  a title typed keeps its own, when more than one word of the line is in it ("For you have sure" is no title).
- **A word half typed is what it may become** (typed-line.js `readAs`, 2027-01-01): "tw" is 2, 12 or 20, which every text is read by, and
  "re" is refuse before it is the "are" of "you're". Two words count as a line while the second is typed ("he lead" is Psalm 23), and
  a verse that says it in the King James's words alone stands after his own Bible's.
- `node tools/search-bench/typed.mjs` types real passages letter by letter and counts the letters at which another text is
  first: 296 of 2,372 before, 14 of 2,396 after. Run it after any change to ranking.
- **Bible and Volumes hold their own side alone** (Corbin: "No cross contamination, except for searching in 'all'"):
  suggestions, cards, nearest texts and lists. A verse typed under the Volumes lists the letters that cite it.
- **A word of three or four letters reaches its own words alone** (`src/search/word-forms.js` `isOwn`): "war" finds wars and
  warring, not warn. Words that look like its own and are not ("moth", mother) are in `LOOKALIKE`, true ones the endings
  miss ("burn", burnt) in `ALSO`. Beside other words the rest still count, as a form does, since the last word may be half
  typed; a word at most five texts say is taken for half typed too. Cards and the page's marks follow the same rule.
- **One study has two places in every ten of the Volumes' texts** (stage-finish.js `spreadStudies`), unless half its name is typed: a
  study's name is in the title of each of its chapters, and "a man" listed thirteen of "YAHUSHUA More Than a Man".

## A verse in a modern Bible's words (12-24)

`node tools/build-kjv-twin.mjs` puts the 6,000 most read verses (`search-worth.json`) of the Berean Standard Bible
(`src/data/bible-bsb.js`), which reads much as the NIV and ESV do, in `search-kjv-twin.json` after each one's KJV words. They are read for a line typed and nothing else (header of `src/search/kjv-twin.js`), and never shown: the card
is in the reader's own edition. Of 250 such lines, 98 found their verse first before, 228 after; of 156 of the most quoted lines of the
NIV, ESV and NLT, 136 before, 151 after (nine of them by hand, `search-words.json` `passages`).

## A line in any translation's words (12-31)

`node tools/build-wordings.mjs` writes every verse, as each of the app's English translations prints it, in `semantic/wordings-<sha8>.bin`
(7 MB; the format is in the header of `src/search/wordings.js`). The search worker answers from it beside the search itself, and
`src/search/other-bibles.js` puts what it finds in the finished list. Such a result carries `wording` and `words`: its card shows the verse in
that translation, and the chapter opens in it for the visit.

- **His own Bible first.** When it prints the line as typed, no other is asked. A verse that several print alike is shown in the one that
  has most of it as typed, then in the best known.
- A line word for word, or with its slips, leads when no verse of his own says it. A phrase or a few words come after his own Bible's verses
  that have them. A letter keeps its place.
- A question is said by a verse that asks one: "when is jesus coming back" is no line of a verse that tells.
- An answer that is late goes in its place while he stands at the top of the page, and under the list once he has scrolled.
- Of 380 lines typed as other Bibles have them, a reader of the NKJV had the verse first for 212 before and 329 after, one of the BSB for 248 and
  339. `SEARCH_WORDINGS=off` runs a bench without it. Spanish, Greek and Hebrew are not in it.

## One word, however it is spelled or printed (12-31)

`tokenize.js` reads every text and everything typed, so a word is made one there and nowhere else: British and American (`SPELLINGS`), the King
James's own spellings and names (`OLD_SPELLINGS`: "shew", "Elias"), and a word some texts print in two (`IN_TWO`: "for ever", "to day", "any
one"). The marks go the same way back (`expandArchaicTerms`). A row of `search-words.json` is for words that mean the same, never for two spellings
of one: it would count the word twice. After any change of these tables: `MS_INDEX_VERSION` and its lock, `build-kjv-twin.mjs`,
`build-wordings.mjs`, `build-real-words.mjs`.

- Of 150 lines of the King James that print a word in two, typed as one word, 79 had their verse first before and 149 after; of the American
  Standard's 80 and 149; of 76 of the letters 41 and 70 (the rest are letters that say the same words).
- A word with a hyphen is in the index as its parts and as one word (`search-config.js` `HYPHENED`): "bethlehem" finds "Beth-lehem". Rows of
  words are read by the parts, so a line typed with it as one is searched the way the texts print it (`engine.js` `asPrinted`, `rowOf`). Of 150
  such lines of the King James all 150 have their verse first, of the letters 142 have the letter.
- Find on the page reads by the same tables: "forever" in the King James's Psalm 136 had no place before, 26 after.

## A story by a sentence (12-25)

`search-words.json` `passages` holds what a passage is called, and what a reader says of it: "jesus feeds the four thousand" beside "feeding of
the 4000". A line opens the passage only when the whole of it is a name (in any order and any form, `ref-parser.js` `anyOrder`; "is", "was",
"when" and "story" are passed over; His names count as the Bible prints them), so a name added there touches no other search. An irregular past
("fed", "slew") is its own name. Of 116 stories told so, 4 opened their passage before and 113 do now; before, 36 had their chapter nowhere
among the first three verses.

What stands under the passage's card is the story's (12-27, `stage-passage.js`): where it is told again (the section of another book under the
same heading, so nothing is kept by hand), its most read verses (`search-worth.json`), the verses that say the name. Before, 159 of 428 names
had a verse of another story first ("rich young ruler": Ruth 3:10). A row naming one verse is a line of the text and keeps the words' own list, so
a story's row gives its whole span ("genesis 32:22-32").

## A misspelt word (12-25)

- `near-word.js` `nearestWord` names the word meant by three things: what the slip costs (`slipCost`: a letter left out, one
  doubled, two swapped, a vowel for a vowel or a letter for one that sounds like it is 1, the key beside it 1.25, any other
  1.9), how many texts hold the word, and whether it stands between the words typed around it, two on each side
  (`engine.js` `besideOf`).
- The numbers are fitted on two sets, both put into open searches whose words are known: 3,662 misspellings people have
  made (the lists of Birkbeck, Aspell and Wikipedia) and 5,466 slips of the keys (swapped, beside, left out, doubled). The
  rule before named the word meant in 71 and 88 of 100, this one in 86 and 94. A flat top: no single number moves it by
  more than one in a hundred.
- That a word fits between its neighbours counts, not how often (`FITS`): "the eyes of the" stands sixty times, and "the
  kyes of the kingdom" are the keys.
- A word with another typed after it is finished. When no text holds it and the list of real words does not either, it is a
  slip, though longer words start with it ("wat is truth" had been searched for water).
- A phrase of `search-words.json` counts as a neighbour that fits, whatever the texts say: "holy goast" is the ghost. And a
  whole line one slip from a name there is that name, though every word of it is one ("last super", "loins den":
  `engine.js` `nameSlip`), unless a text says the line. Of 931 such names with one word misspelt 923 are read right, 822
  before; no open search changed. A comma, a colon or a quote in the line is no slip (`asName`), and a line is put right
  once: "Once saved, always saved" was read as a slip of itself and searched for ever (12-25 to 12-26).
- A real word heard for another ("false profits", "alter of incense", "pontius pilot") is no slip by itself, so the pairs are a list,
  `alike` in `search-words.json` (`engine.js` `heardSlip`). One is read for the other only where that makes a line some text says, no
  text has the word as typed beside its neighbour, and no title holds the words typed. Of 2,962 bench searches it touches four, all rightly.
- By ear is for a word nothing is near: "nebakanezzer" is Nebuchadnezzar though a consonant is missing, but "observant" is
  near observing and is no servant.
- In 776 open searches with one word misspelt, 372 were read as meant before and 549 after; the text wanted was among the
  first five in 638 before and 651 after (668 with nothing misspelt). The scripts and lists are in the search lane's folder
  (`out/next-1225/slips`: `slipbench.mjs` measures, `slipfit3.mjs` and `slipkeys.mjs` fit, `ears.mjs` tries names by ear).

## The reader's words (`app/src/main/assets/search-words.json`), kept by hand

- `synonyms`: words searched for one another, both ways.
- `titles`: words a title is remembered by for its own ("The Strength of the Meek" as "the power of the meek"). They
  match titles alone, never the texts.
- `passages`: a passage and every name it goes by. A name typed whole opens the passage.
- `everyday`: a word or title the letters use, then what readers type for it, then (when the typed words are no topic of
  their own) the topic whose verses stand beside it. **Read the letters before adding one**, since the page tells the
  reader that the one stands for the other: "once saved always saved" went to "false doctrines" until the letter that
  answers it was read (Volume Seven, "Salvation Is Given and Must Be Received ... Forever": the doctrine it calls false is that
  salvation can be lost). A letter that says the typed word itself comes first, whatever the list says.

## Tried and failed (2026-12-02): don't repeat without new evidence

- **A page that says how sure the search is (`result.confidence`, 12-03, taken out 12-22).**
  - While typing it flashed "Nothing close to ..." at three letters in 11 of 60 searches, over hundreds of texts.
  - "Closest by meaning" stood over the right text (first) in 188 of 352 bench searches, and in 12 of 187 new ones it
    changed no first answer; it only cut the row from five cards to three.
- **A learned gate deciding how far to trust meaning over words.**
  - On ladder dev it netted +6/-4 (p 0.75), and hunt lost 6.
  - Fixed meaning weights from 0.5 to 12 all lost on train.
  - Only 4 of the 73 dev misses pass at any weight.
  - Fusion is not where the misses are.
- **A much bigger embedding model as a teacher to distil from (Qwen3-Embedding-4B).**
  - It put the right text first for 3 of the 22 meaning misses (the bar was 10).
  - It lost 83 of the 200 cases bge-small already gets first.
- **Embedding the query while the reader types.**
  - At 4x CPU slowdown, the median time from last key to results went from 1094 to 1634 ms.
  - The worker was still embedding a prefix when the real query arrived, and model runs queue.
  - The code is kept on branch `search-w7-speed`.
- **Shipping a prebuilt index** (2.4 MB gzip download).
  - It saves only about 0.6 s on the cold first search at 4x.
  - It is held on branch `search-w7e-index`.
  - The eager warm read (8b42e02bc) and the worker's Answers excerpts (88b36a53d) did land, saving 1-3 s.
- **Mixing pseudo-queries into passage vectors.**
  - Free models wrote short searches for every passage, and their vectors were mixed into the passage's own vector.
  - Hard searches gained: ladder dev net +7 to +9, train +12 to +16, sealed +3 to +5.
  - The mix always cost the 500 bench's floor (exact sentences that barely held first place flip). It also cost tri,
    hunt and answers.
  - No variant passed: mixing only body passages, weights 0.5 to 0.8, or one mix per document. The pseudo-query bank
    and its scripts are kept with the search lane.
  - Next form to try: a separate signal used only to find the document, not mixed into the passage vector.
- **A reader's own words by nearness (12-23).** Each subject had some sixteen sentences, and what was typed went to the nearest by the rarity
  of the words they share. It understood more, and took remembered lines for troubles: "my enemies surround me" was "enemies and conflict", not
  Psalm 17:9. A sentence is now looked up whole. Matching a subject's name with the small words left off did the same: "my hope is you" is not
  the subject hope.
- **What a verse is worth, for the reader's own words (12-25).** The better known of the verses the meaning model names, let
  into the first five: 7 searches of 446 won, 7 lost, at every weight tried.
- **What a verse is worth, for a passage or a quote.** It helps a word or a topic, where the words cannot say which verse
  is meant. On stories it put famous verses over the story's own.

- **Which verse a short known line is meant for (12-31), beyond how well known each is.** Tried on 748 searches of remembered lines in the King James and the
  Berean: "for" before the line counted as no part of it, and in the King James only a whole verse counted as standing alone. They trade one known
  verse for another ("god is love" won, "i am with you" and "the lord your god" lost). A comma that ends a line only from four words on: "son of man"
  won, "here am i", "love your enemies" and "it is written" lost. Reading "unto" as "to" would build every index anew for little.
- **A small word worth less than one that tells something (12-31).** "spare the rod" had Numbers 17:6 before Proverbs 13:24, for its "the rod". A small
  word worth a third of a word, or nothing, and a near run asked for the telling words alone, in four mixtures: the 500 the same, tri's held rows one
  or two lower, hunt one to five lower, and of 478 remembered lines one moved. The saying has its own row instead (`search-words.json` `passages`).
- **A short line searched as the topic in it (12-31):** "bullied at school" as "bullied", where no text has the word. Of 2,906 open searches it took none,
  and one held one lost its place. The likely lines are rows of `everyday` in `search-words.json` instead.
- **For the taught model (12-25), each no better or worse on the open rows:** a heavier vote for questions; an original taking the score of the
  reprint it is printed in; an excerpt's heading left out, or made to stand for the words under it; a credit for a text's second passage;
  titles, headings or short lines weighed 7 % lighter; a wider or narrower margin before the model is sure; an original that
  says the typed words twice as fully lifted before the one a topic's thickest line is from (two rows won, seven lost).

## Making new test queries

The ladder was made by blind writers of five model families, then mechanical form checks and a judge. The pipeline
lives outside this repo (the search lane's `ladder` folder; it is not needed to run any bench). It also runs on free
models:
- Writers: Hy3 and DeepSeek through the CodeBuddy CLI.
- Judge: `judge.py --model hy3`. Against the Opus judge on 230 rows it agreed on fit 230/230, on realism within one
  point 228/230, and difficulty correlated at r 0.67.
