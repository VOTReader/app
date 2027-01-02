# Keeping search good

Read this before changing the search. Everything here runs on one machine with node and python, without a key or the network.

## What search is for

Corbin (2026-12-23): "most people are using search to find actual content they've seen before, not necessarily querying it
as if it were a place to ask open ended questions." A change is judged first by whether a reader finds again what they have
read. Topics, everyday words and questions are served too, and never at its cost.

## How it is built

- `src/search/engine.js` (bundle-d, `window.VotSearchMini`): MiniSearch, and the stages in `src/search/stage-*.js`. The page
  ranks; the search worker (bundle-w) builds and restores the index, runs the meaning model and reads the other translations.
- One search fills every tab. All, Bible and Volumes are its sides (`page-order.js`), and **a side holds its own texts alone**
  (Corbin: "No cross contamination, except for searching in 'all'"): lists, cards, suggestions, nearest texts.
- The page: `ui/screens/search-run.js` asks, `search-answer.jsx` shows; the link sheet uses both. What is shown stays put: a
  model that comes late adds its texts under the list, and "nothing" waits until the typing rests.

| what a reader types | what comes first | where |
|---|---|---|
| a line, letter by letter | the text that says it so far, before every text that does not | `typed-line.js`, `engine.js` `lineFirst` |
| a line a verse says whole ("it is finished") | that verse, before the letters that quote it | `said-first.js` |
| a line as another translation has it | the verse, shown and opened in that translation | `wordings.js`, `other-bibles.js` |
| a line in Spanish, Greek or Hebrew | the verse, shown and opened in that Bible | `other-tongues.js` |
| a Hebrew or Greek word by Strong's number ("G25"), its name ("hesed") or its English ("the greek word for love") | every verse it stands in, its English marked | `original-word.js`, `original` in search-words.json |
| a quote with slips in it | the text holding most of it | `align.js`, `stage-align.js` |
| what a passage says, in other words | the passage the model means | `semantic.js`, `stage-meaning.js` |
| a title | the text, the original before its reprint | `titles.js`, `stage-titles.js`, `stage-originals.js` |
| a story, a passage's name, a heading typed whole | the passage, one card | `passages.js`, `stage-passage.js` |
| a person or a place alone ("solomon") | the passage that tells of him, then its verses; a letter on him still leads | `people` in search-words.json |
| a reference, with words or a translation beside it | the place, in that translation | `ref-parser.js`, `ref-edge.js`, `search-model.js` `editionAsked` |
| a word or a topic ("anxiety") | the verses that matter most | `worth.js`, `search-worth.json` |
| two words, one small ("love me") | the known verse that says so | `worth.js` `asTyped` |
| a subject the letters speak to ("divorce"), or what one says of himself ("my wife left me") | the letters that speak to it, opened on the words | `worth.js` `subjectOf`, `engine.js` `lettersFirst`, `ownWords` |
| a question about a topic, a letter by its subject | the topic, and the page says so | `ask.js` |
| a word and where it is ("faith in hebrews") | the texts there that say it | `scope-word.js`, `engine.js` `searchNamed` |
| a word the letters have another word for ("covid") | the letters' word, and the page says so | `search-words.json` `everyday` |
| a date, with or without its year | the letters of it, or the nearest | `letter-dates.js` |
| a number in digits | the texts that print it in words too | `numbers.js` |
| a misspelt word, a name by ear ("zakeus") | the word meant, by the slip and the words beside it | `near-word.js`, `stage-typo.js` |
| a word spelled or printed otherwise ("honor", "for ever") | the word, everywhere | `tokenize.js` |
| a few letters | the thing itself, offered under the box | `suggest.js` |
| anything, by someone who has opened or marked some texts | those a little sooner, never past the first | `seen.js` |

## The benches

`npm run bench` runs the five that hold a change up in under three minutes: before a change of the engine or its tables
ships. It names what fell. A publish runs `-- --quick` by itself when a file of the ranking changed: a thousand rows that find
their text today and have to go on doing so. `-- --record` writes every floor: only on main, right after a landing, and where a
change is worth a row that falls while no floor does.

| command | what it asks |
|---|---|
| `npm run bench:search` | 500 remembered quotes, 100 fresh |
| `npm run bench:tri` | 600 exact, misremembered and title searches |
| `npm run bench:hunt` | searches that once went wrong, in 11 families |
| `npm run bench:wordings` | 400 lines as twenty Bibles have them, by a reader of the NKJV and one of the BSB |
| `node tools/search-bench/real.mjs` | 657 short searches for a known text, 800 topics, stories, slips and questions |

By themselves: `bench:ladder` (1,000 searches at ten measured levels), `bench:answers` (the Answers screen), `typed.mjs` (a passage
typed letter by letter: run it after any change to ranking), `suggest.mjs` (letters until the thing is offered), `keys.mjs` (what a key
costs). They score the engine; look at the drawn page too, typed key by key.

- Tune on open rows only. Held, fresh and sealed rows are counted, never read, printed or tuned on: once per idea, after the
  open ones say go.
- A gain is real when wins and losses say so, not a total that moved by two:
  `node tools/search-bench/ladder/compare.mjs before.json after.json --split dev`.
- No floor may fall.

## The meaning model

`semantic/meaning-*.onnx` is BAAI/bge-small-en-v1.5 (MIT), int8, taught with these texts: five lines a reader might type for each
passage, and a verse's KJV wording beside its NKJV; 0.85 of the way from the published weights to the taught ones. Of 557 searches sealed
until it shipped, the right text was first in 370 (352 before), in the first five in 488 (461).

- Its passages (`tools/semantic-units.mjs`) are a verse, or three sentences; each has a vector in `semantic/units-*.bin`, compared by
  `nearest.wat` (its head says how to assemble it).
- It spreads its scores wider than the published one: a new model needs `MEANING_TIE` and `MEANING_SURE` looked at again.
- A changed model means every reader fetches ~55 MB once more, on Wi-Fi: let it go out with a corpus change that needs a new pack anyway.

## After the corpus changes

- Any edit: `CORPUS_VERSION` (CLAUDE.md).
- A verse, or a translation more or less: `node tools/build-wordings.mjs`.
- Any text: `node tools/semantic-units.mjs units.json && python tools/build-semantic.py units.json`. Unchanged passages keep their vectors.
- The verses that matter most and each topic's (`search-worth.json`): `node tools/build-search-worth.mjs` (`--check`), then always
  `node tools/build-kjv-twin.mjs`, which takes its modern verses from it.
- Real words no text holds (`search-lexicon.json`), so "york" is never searched as "work": `node tools/build-real-words.mjs <wordnet dict dir>`;
  `SHOW=1` prints what it decided. An old list does no harm.
- The letters' subjects: `tools/letter-topics` (README there). A new letter is in no subject until somebody adds it. After many new names or a new
  subject, `python tools/build-semantic.py --subjects units.json`: what hears one in a sentence on no list ("my roommate steals from me").

## Rules that hold

- **His own Bible first.** When it prints the line as typed, no other is asked. A question is said only by a verse that asks one.
- **A remembered line is never answered with a subject.** Search a sentence before adding it, and leave it out if a text says it or nearly.
- A word of three or four letters reaches its own words alone ("war" finds wars, not warn): `word-forms.js` `isOwn`, `LOOKALIKE`, `ALSO`.
- A word is made one in `tokenize.js` and nowhere else: `SPELLINGS`, `OLD_SPELLINGS` ("shew"), `IN_TWO` ("for ever"), and a word with a hyphen
  both ways (`search-config.js` `HYPHENED`). After any change there: `MS_INDEX_VERSION` and its lock, `build-kjv-twin.mjs`, `build-wordings.mjs`,
  `build-real-words.mjs`; every reader builds the index anew.
- A real word is never searched as another: the page offers it ("No text has the word “dessert”. Search desert instead."). A word is a slip when no
  text and no list holds it, or when it stands in `alike` ("pontius pilot") and only the other word makes a line some text says.
- One study has two places in every ten of the Volumes' texts, unless half its name is typed (`stage-finish.js`).

## Words kept by hand (`app/src/main/assets/search-words.json`)

- `synonyms`: words searched for one another, both ways. Never two spellings of one word: it would count twice.
- `titles`: words a title is remembered by for its own. They match titles alone.
- `passages`: a passage and every name it goes by, what a reader says of it too ("jesus feeds the four thousand"). Only the whole name opens it, in
  any order and form, so a name added touches no other search. A heading of the Bible needs no row.
- `original`: a Hebrew or Greek word's names in our letters. Its English is found by itself (the word whose verses say it, in the Bible he reads);
  a third item is for what that misses ("rapture", harpazo).
- `people`: a name typed alone and the passage that tells of him first. Only where the page began with a verse that does not
  ("solomon" gave 1 Kings 11:12); a name in `passages` is left out here.
- `alike`: real words heard for one another.
- `everyday`: the letters' word, what readers type for it, and the topic whose verses stand beside it. **Read the letters before adding one**: the page tells
  the reader that the one stands for the other.

## Tried and failed: not again without new evidence

- A page that says how sure the search is: it flashed "Nothing close to ..." while typing, and doubted right answers.
- A learned gate for how far to trust meaning over words; fixed weights from 0.5 to 12. Fusion is not where the misses are.
- A much bigger embedding model (Qwen3-Embedding-4B) as a teacher: 3 of 22 misses won, 83 of 200 hits lost.
- Embedding the query while it is typed: the real one waits behind its prefixes (branch `search-w7-speed`).
- A prebuilt index to download: 0.6 s on the first search ever, for 2.4 MB (branch `search-w7e-index`).
- Made-up queries mixed into the passages' vectors: hard searches gained, exact sentences fell. A separate signal that only finds the document is untried.
- A reader's own words by nearness instead of looked up whole: "my enemies surround me" became a trouble, not Psalm 17:9.
- The subject of a sentence by the nearest of the names readers type: 4.6 MB for one sentence in six. Trained weights (`--subjects` above) are 115 KB.
- A verse's worth for a passage, a quote or a reader's own words: famous verses stood over the right one.
- For a short line: "for" before it counted as no part, a comma ending it, "unto" read as "to", a small word worth less. Each trades one known verse for another.
- A short line searched as the topic in it ("bullied at school" as "bullied"): rows of `everyday` instead.
- For the taught model: a heavier vote for questions, an original taking its reprint's score, headings left out or weighed lighter, other margins.
