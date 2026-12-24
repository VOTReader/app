# The letters' subjects

`subjects.json`: what readers look for in the letters. A row is a subject: its `name` (shown to the reader), the other names it is typed by
(`forms`), up to six `texts` of the Volumes that speak to it, best first, each with the words the passage opens on, and `verses` for a
name no reader voted on (OpenBible.info). `topic` marks a subject of teaching or the last days: a letter titled with its word leads there, and
its other names give way to letters that say them. The rest are of the reader's own life.
`tools/build-search-worth.mjs` puts it in `search-worth.json` (`subjects`), read by `src/search/worth.js` (`subjectOf`) and
`engine.js` (`lettersFirst`).

How it was made (2026-12-23, offline; nothing of it runs in the app):
1. the subjects and their names were written by a model told who reads the letters and nothing of the search;
2. a model read every text of the Volumes (Hidden Manna is not among them), twice, and named the subjects each speaks to, copying the
   words that do. A quote not found letter for letter was thrown away (67 of 5,770);
3. for each subject a second model chose the best of what was found and named its verses. "wanting to die" has only texts of hope; the
   letters on one dead by his own hand are under "suicide".

No person has read it through yet. One who knows the letters should.

To change one, edit its row and run the build: a text is `<volume>/<letter id>`, its `words` the first words of the passage. The build stops
when a letter no longer holds them, a verse does not exist, or a subject has no name of its own.
