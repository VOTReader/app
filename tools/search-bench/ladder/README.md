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
