# OpenBible.info Topical Bible votes (vendored)

Generator input for `tools/build-search-worth.mjs` → `app/src/main/assets/search-worth.json`: which verses a search for a
topic shows first. Not shipped as-is.

| Field | Value |
|---|---|
| File | `topic-scores.txt` |
| Source | <https://www.openbible.info/topics/> |
| Download URL | <https://a.openbible.info/data/topic-scores.zip> |
| Retrieved | 2026-12-22 (generated 2026-12-21, its own header line) |
| Rows | 71,427 data rows + 1 header, 6,714 topics |
| Bytes | 2,021,903 |
| sha256 | `39bf75c90946d12df54f8b55c77b89b2f985b85f9405ebe427cb8b36fe473aba` |
| **License** | **CC-BY — attribution REQUIRED** (`src/ui/screens/AboutScreen.jsx` has it) |

Tab-separated: the topic, the verse or passage (OSIS), and its share of that topic's votes. A topic's rows are in order,
the best first; a topic few people voted on has high shares, so the generator goes by the order and the list's length.

## Refresh

```sh
curl -L -o topic-scores.zip https://a.openbible.info/data/topic-scores.zip && unzip -o topic-scores.zip
node tools/build-search-worth.mjs && node tools/search-bench/real.mjs --only asked
```
