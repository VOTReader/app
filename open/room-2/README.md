# lane/room-2, what is open (for this branch only, never for main)

Missing: the whole test run, smoke:ci and the budget at lane/room-2's last commit (a5dbb78aa) on a quiet machine, and the rest of the reviewer's walks (review/REPORT.md, section 4).

- RECORD.md: every finding and check, numbered. commits.tsv: the 69 commits with the bytes of bundle-b and bundle-d after each.
- review/: the reviewer's report, scripts and queue (it stands before line 59). own/: my own probes. bin/: measuring, building a copy, committing.
- The scripts hold the path of the machine they were written on (/tmp/claude-0/s/624242455109/scratchpad): put it right first. They want built copies beside each other: wt-base (lane/evening
  as it was, 3a6efe942) and wt-lane / wt-try (lane/room-2), each with `npm run -s build` and node_modules linked in.
