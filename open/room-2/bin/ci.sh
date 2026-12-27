#!/bin/bash
# ci.sh MSGFILE LABEL : commit what is staged on lane/room-2, dist left out; LABEL = the size label the bytes come from
# (the pre-commit hook rebuilds dist/ into every commit, which this lane was told to leave out; its gates are run by hand)
set -e
S=/tmp/claude-0/s/624242455109/scratchpad
cd /home/user/app
[ "$(git branch --show-current)" = lane/room-2 ] || { echo "not on lane/room-2"; exit 1; }
if git diff --cached --name-only | grep -E '^app/src/main/assets/dist/|service-worker.js$|assets/index.html$|^app/src/main/assets/src/data/(volume|vot|wtlb|bible|matthew|books|holy|blessed|letters|answers|stud)'; then echo "REFUSED: the above must not be in a commit here"; [ -z "$ALLOW" ] && exit 1; fi
[ -z "$(git diff --name-only | grep -v '/dist/' || true)" ] || { echo "unstaged edits:"; git diff --name-only | grep -v '/dist/'; exit 1; }
grep -q '\[skip ci\]$' <(head -1 "$1") || { echo "subject must end in [skip ci]"; exit 1; }
grep -q "^What's new: none$" "$1" || { echo "What's new: none missing"; exit 1; }
sed -i -e :a -e '/^\n*$/{$d;N;ba' -e '}' "$1"
printf '\n\nCo-Authored-By: Claude Opus 5.6 <noreply@anthropic.com>\nClaude-Session: https://claude.ai/code/session_01WPbcEBaZzUDAb4jF3nCbAL\n' >> "$1"
git commit --no-verify -q -F "$1"
h=$(git rev-parse --short=9 HEAD)
row=$(grep -P "^$2\t" $S/size/history.tsv | tail -1)
printf '%s\t%s\t%s\t%s\n' "$h" "$(git log -1 --format=%s | sed 's/ \[skip ci\]//')" "b $(echo "$row"|cut -f2)" "d $(echo "$row"|cut -f4)" >> $S/rec/commits.tsv
tail -1 $S/rec/commits.tsv; git status --short | head -5
