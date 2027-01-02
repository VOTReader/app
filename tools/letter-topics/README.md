# The letters' subjects

`subjects.json`: what readers look for in the letters. A row is a subject:
- `name`, shown to the reader, and `forms`, the other names it is typed by (one with "my" or "me" in it counts as a sentence of `says`,
  unless a text has the words, whoever they are said of). A word the letters use for their own things ("wrath", "widow",
  "wilderness") is no form: who types it looks for a letter that says it;
- `texts`, up to six of the Volumes that speak to it, best first, each with the words the passage opens on;
- `verses`, best first, for a name no reader voted on (OpenBible.info) and for a sentence; without them a sentence has those voted for the `name`;
- `ours`, verses for a name that lead whatever was voted: whoever types it may be the one who hurts ("rape" opened with the law by which
  he marries her, "dementia" with demons);
- `says`, what one says of himself who looks for it ("my wife left me"), or asks ("is god real"). A sentence on the list, or one of himself with
  up to three words more at an end, or when it was, or who did it, is answered with the subject's letters and verses;
- `names`, where the texts that say the word are not the letters for it ("jesus": a page on the Mormon church came first);
- `topic`, for a subject of teaching or the last days: a letter titled with its word leads there, and its other names give way to letters that
  say them. The rest are of the reader's own life.

`tools/build-search-worth.mjs` puts it in `search-worth.json` (`subjects`), read by `src/search/worth.js` (`subjectOf`) and
`engine.js` (`lettersFirst`).

How it was made (2026-12-23, offline; nothing of it runs in the app):
1. the subjects and their names were written by a model told who reads the letters and nothing of the search;
2. a model read every text of the Volumes (Hidden Manna is not among them), twice, and named the subjects each speaks to, copying the
   words that do. A quote not found letter for letter was thrown away (67 of 5,770);
3. for each subject a second model chose the best of what was found and named its verses. "wanting to die" has only texts of hope; the
   letters on one dead by his own hand are under "suicide", and "losing someone to suicide" opens them for those he left ("Are they lost? No.").

4. the sentences were written by three models from the subjects' names, and filed under a subject again by one that did not see which it was
   written for. A sentence a text says, or nearly, was judged a line or a trouble, and the lines struck out: a remembered line is never to be
   answered with a subject. Of the 1,942 remembered lines of the lists it was tried on two are ("i am afraid", "i am weary"), and
   open with the verse that says them; of 540 more written for the purpose, none.
   Before adding one, search it: if a text says it, leave it out.

No person has read it through yet. One who knows the letters should.

A sentence on no list is answered too where the meaning model is sure of its subject, by weights learned from all these names: after many new ones,
`python tools/build-semantic.py --subjects` (its head says how).

To change one, edit its row and run the build: a text is `<volume>/<letter id>`, its `words` the first words of the passage. The build stops
when a letter no longer holds them or they start inside a word, a verse does not exist, or a subject has no name of its own.
