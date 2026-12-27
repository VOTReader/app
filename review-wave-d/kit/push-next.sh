#!/bin/bash
# Corbin, typed in this chat 2026-12-27: push after every mend, --no-verify, to lane/review-wave-d and nowhere else. History already pushed is never rewritten.
cd /tmp/claude-0/s/119878012434/scratchpad/next || exit 1
for i in 1 2 3 4; do
  git push --no-verify origin HEAD:refs/heads/lane/review-wave-d > /tmp/claude-0/s/119878012434/scratchpad/logs/push.log 2>&1 && break
  tail -2 /tmp/claude-0/s/119878012434/scratchpad/logs/push.log; sleep $((i*3))
done
there=$(git ls-remote origin refs/heads/lane/review-wave-d | cut -f1); here=$(git rev-parse HEAD)
[ "$there" = "$here" ] && echo "PUSHED $(git rev-parse --short=9 HEAD), $(git rev-list --count 34d9a26..HEAD) commits on GitHub" || echo "NOT THERE: github $there, here $here"
