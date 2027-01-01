# The ladder: 1,000 searches at ten measured levels

Queries a reader might type, 100 at each of ten levels (`tier` d01 easiest to d10 hardest), in 48 forms (`style`), each aimed at one text: a verse, a
sentence of a letter or entry, or a whole one (`level` verse / sentence / unit). What the screen shows first has to be right, and a sentence
target lands on its sentence (header of `tools/search-bench.mjs`). Blind writers of five model families wrote them, a judge read each; the level
is measured from the query, never from how the engine does on it. The skill `search-eval-query-set` makes more with a new seed.

| split | rows | use |
|---|---|---|
| train | 480 | tune on these |
| dev | 192 | decide on these |
| sealed | 328 | `held: true`: counted once per idea, after dev says go; never read, printed or tuned on |

```sh
npm run bench:ladder                                   # report; exit 1 below the floor
node tools/search-bench.mjs --set ladder --json a.json # also every row's outcome (sealed rows without a query)
node tools/search-bench.mjs --set ladder --record      # write the floor (baseline.json): only on main's engine
node tools/search-bench/ladder/compare.mjs a.json b.json [--split train|dev]   # paired wins/losses, McNemar p
```

On 2026-12-03 the right text was first for 99 97 99 97 88 76 59 36 5 4 in a hundred of each level. Untried: reprints ranked as one cluster; an index of
titles by meaning; made-up queries as a signal of their own that only finds the document.
