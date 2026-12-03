# The ladder: 1,000 user-like searches at ten measured levels

A bench set for tuning and judging search (search200, 2026-12-02). 1,000 queries real readers might type, 100 at
each of ten difficulty levels (`tier` d01 easiest to d10 hardest), each aimed at one text in the corpus: a verse, a
sentence of a letter or entry, or a whole letter or entry (`level` verse / sentence / unit). The pass rule is the
500 bench's (header of `tools/search-bench.mjs`): what the screen shows first is right, and a sentence target lands
on its sentence.

## How it was built

Blind writers of five model families wrote queries in 48 forms (`style`: exact runs, slips, typos, KJV wording,
references, titles, paraphrase, gists, images, questions, Spanish, near-twin passages, ...) against seeded targets
that no other bench uses. Each query passed mechanical form checks and a judge; the level is measured from the
query itself (engine-independent features plus the judge's rating), never from how today's engine does on it.
`band` is the level the writer aimed for. The generator pipeline, its notes and the full item file
(`ladder-1000.json`) are in the lane folder `D:\Swarm\lanes\search200\out\ladder\` (README there); the skill
`search-eval-query-set` reruns it with a new seed.

## Splits

| split | rows | use |
|---|---|---|
| train | 480 | tune on these: read them, fail them, fix for them |
| dev | 192 | decide on these: does an idea that helped train also help here? |
| sealed | 328 | `held: true`. Score once per idea family after dev says go. Never read, print or tune on a sealed query |

Sealed rows are counted only: the report prints their pass count, `--json` keeps no query for them, and
`compare.mjs` shows them as two counts.

## Commands

```sh
npm run bench:ladder                                   # report; exit 1 below the floor
node tools/search-bench.mjs --set ladder --json a.json # also every row's outcome (sealed rows without a query)
node tools/search-bench.mjs --set ladder --record      # write the floor (baseline.json): only on main's engine
node tools/search-bench/ladder/compare.mjs a.json b.json [--split train|dev]   # paired wins/losses, McNemar p
```

The report: overall, open (train, dev), held, the landed count (open sentence targets whose first hit is the right
text: on the sentence, or opened off it), and open rows by level, by target kind and by form. A pass counts as top 5
and found even when a reference card led (a card has no engine rank). The floor (`baseline.json`) holds open pass,
held pass and each level's open pass; the bench fails when any of them falls.

## What to try next (2026-12-03)

On main at 0fdf4fd20, the ladder put the right text first for 99 97 99 97 88 76 59 36 5 4 % of each level (1 to 10).
The right text was in the top 5 for 99 100 100 100 96 95 86 62 41 20 %. How the page shows results now matters as
much as how they are ranked. Ideas are in rough order; each goes train, then dev, then the floors, then sealed once
(`docs/SEARCH-MAINTENANCE.md`).

1. Done 12-03: a `weak` result shows its top three as equals under "Closest by meaning" (c424d54a3). Next: measure
   how often a weak lead is wrong against how often it is right, and widen or narrow the band to match.
2. Done 12-03: "Showing results for ... / Search instead for ..." (2024fc48e) and "Did you mean ...?" (e29a28e74).
   Next: offer it for a two-word slip too, judged on hunt's typo family.
3. Reprint clusters built offline: rank a cluster once, not each copy (the level 10 near-twins live here).
4. Whole letters are found first only 90 of 164 times: title aliases plus a small title-vector index.
5. Pseudo-queries per passage as a separate signal that only finds the document, never mixed into the passage's
   vector (mixing them in was tried 12-02 and always cost the 500 floor; see the maintenance doc).
6. A small reranker over the top 2-3 only when they are close, if it fits the phone's time budget.
7. An extractive answer card for question-shaped searches (no generation).
8. Speed: the cold first search still takes 6-9 s at 4x CPU; a prebuilt index saves ~0.6 s (branch search-w7e-index).
9. Not the lever: re-weighting words against meaning (tried 2026-12-02, it lost; see the maintenance doc).
10. When the bench and real use disagree, write new cases from real misses with the generator; never tune on sealed.
