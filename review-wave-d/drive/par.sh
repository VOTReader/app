#!/bin/sh
# par.sh script.mjs "args one" "args two" ... : the runs side by side, their output in order
s=$1; shift; i=0; SP=/tmp/claude-0/s/119878012434/scratchpad
for a in "$@"; do i=$((i+1)); node $SP/drive/$s $a > $SP/logs/par-$i.out 2>&1 & done
wait; n=0
for a in "$@"; do n=$((n+1)); echo "######## $s $a"; cat $SP/logs/par-$n.out; done
