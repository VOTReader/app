# Half-done restore states, as old builds leave them (lw-data-17)

Each JSON is what an old build's OWN restore flow (its backup-flow.js and MergeResultSheet.jsx) left behind at one
point of a Replace: the undo database raw (key, value), the result note `vot-merge-result`, the restore marker
`vot-restore-inflight`, and the fake library. Made by `gen/states.sh <commit>`: a scratch copy of that commit
(git archive, node_modules junctioned) runs `gen/gen-states.jsx.txt` (copied in as a vitest file; its harness is
restore-undo.scenarios.test.js's). Never edit them by hand. Opened by today's build in
`app/src/main/assets/src/utils/restore-undo.scenarios.test.js` (describe 'a phone updated mid-restore'), with the
clock set to just after each dump.

| State | What the old build left |
|---|---|
| refused | copy under 'pre'; no note, no marker; library untouched |
| failed-note | copy; note {failed:true}; marker left set; library half written |
| failed-kept | its 'Keep as it is' dropped the copy; marker left; library half written |
| killed | copy; marker; no note; library half written |
| landed | copy; note (landed); no marker |
| landed-done | its Done dropped the copy; nothing left |

Builds: 97bda7084 (live until 2026-12-03, Replace and Merge Undo, key 'pre'). Builds before 2026-11-28 (071c195aa)
keep no copy at all; 11-28..12-01 builds keep one for Merge only (same key and shape, no `kind`).
