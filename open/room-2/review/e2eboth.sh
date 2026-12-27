#!/bin/bash
# e2eboth.sh <seconds> <name of the record> <tool without e2e-> [arguments]: one of the project's own walks on both copies, everything seen written down and compared
export PATH=/opt/node24/bin:$PATH PUPPETEER_EXECUTABLE_PATH=/usr/bin/google-chrome
S=/tmp/claude-0/s/624242455109/scratchpad; t=$1; rec=$2; tool=$3; shift 3
f=tools/e2e-$tool.mjs; [ -f $S/wt-lane/$f ] || f=tools/$tool.mjs
for c in wt-base wt-lane; do
  a=$(date +%s); (cd $S/$c && REC=$rec timeout $t node --import $S/review/hook.mjs $f "$@" > $S/review/seen/$rec-$c.log 2>&1); rc=$?
  echo "$rec $c rc=$rc $(( $(date +%s) - a ))s $(tail -n 1 $S/review/seen/$rec-$c.log | cut -c1-200)"
done
(cd $S/review && node tools/seendiff.mjs $rec)
