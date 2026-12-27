#!/bin/sh
# pix.sh pattern engine tail : counts of unlike points, main against d
cd /tmp/claude-0/s/119878012434/scratchpad/shots
for m in $1--main-$2.png; do d=$(echo $m | sed 's/--main-/--d-/'); n=$(compare -metric AE -fuzz 6% $m $d null: 2>&1); echo "$n $m"; done | sort -rn | head -${3:-12}
