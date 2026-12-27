#!/bin/bash
# The notes, the record and the check scripts on a branch of their own (the user's word, 2026-12-27: what is half done goes to lane/<name>-open).
# Built with a scratch index: no checkout and no other branch is touched. A later run lays a new commit on the one before.
# usage: open.sh "what changed"
SP=/tmp/claude-0/s/119878012434/scratchpad; G=/home/user/app/.git; B=refs/heads/lane/review-wave-d-open; O=$SP/open/review-wave-d
rm -rf $SP/open; mkdir -p $O/refute $O/kit
cat $SP/edits/notes_head.md $SP/edits/notes_body.md $SP/edits/notes_tail.md > $O/NOTES.md
cp $SP/record.md $O/record.md; cp $SP/final-message.md $O/draft-last-message.md
cp $SP/refute/*.md $SP/refute/*.mjs $O/refute/ 2>/dev/null
cp $SP/final.sh $SP/gates.sh $SP/ci-walks.sh $SP/push-next.sh $SP/open.sh $O/kit/
(cd $SP/drive && find . -type f \( -name '*.mjs' -o -name '*.sh' -o -name '*.py' -o -name '*.txt' \) -not -path '*/node_modules/*' -not -path '*/shots/*' -size -200k -print0 | xargs -0 cp --parents -t $O/drive/ 2>/dev/null) || { mkdir -p $O/drive; (cd $SP/drive && find . -type f \( -name '*.mjs' -o -name '*.sh' -o -name '*.py' -o -name '*.txt' \) -not -path '*/node_modules/*' -not -path '*/shots/*' -size -200k -print0 | xargs -0 cp --parents -t $O/drive/); }
export GIT_DIR=$G GIT_INDEX_FILE=$SP/open/index
was=$(git ls-remote origin $B | cut -f1); parent=${was:-$(git -C $SP/next rev-parse HEAD)}
[ -n "$was" ] && ! git cat-file -e $was^{commit} 2>/dev/null && git fetch -q origin $B
git read-tree $parent || exit 1
git --work-tree=$SP/open rm -r -q --cached review-wave-d 2>/dev/null
git --work-tree=$SP/open add -f review-wave-d || exit 1
tree=$(git write-tree)
printf '%s\n\n%s\n\n%s\n%s\n' "docs(review): $1 [skip ci]" "Not for main: the record of the review of wave D, its check scripts and its reviewer's report. Missing: the reviewer's points are not worked in yet, and the last whole run on the last five commits has not been made." "Co-Authored-By: Claude Opus 5.6 <noreply@anthropic.com>" "Claude-Session: https://claude.ai/code/session_01WPbcEE7daK2k5viPDkRFCt" > $SP/open/msg
c=$(git commit-tree $tree -p $parent -F $SP/open/msg) || exit 1
for i in 1 2 3 4; do git push --no-verify origin $c:$B > $SP/logs/push-open.log 2>&1 && break; tail -2 $SP/logs/push-open.log; sleep $((i*3)); done
there=$(git ls-remote origin $B | cut -f1)
[ "$there" = "$c" ] && echo "PUSHED ${c:0:9} on ${parent:0:9}: $(git diff-tree -r --name-only $parent $c | wc -l) files" || echo "NOT THERE: github $there, here $c"
