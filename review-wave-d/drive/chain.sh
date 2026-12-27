#!/bin/bash
# the chain in four stretches, two at a time
export PATH=/opt/node24/bin:$PATH; SP=/tmp/claude-0/s/119878012434/scratchpad; mkdir -p $SP/logs/chain; cd $SP/drive
one() { nice -n 5 timeout 1500 node chain.mjs --lo $1 --hi $2 > $SP/logs/chain/$1.log 2>&1; echo "$1-$2 exit $?" >> $SP/logs/chain/results.txt; }
export -f one; export SP; : > $SP/logs/chain/results.txt
printf '%s\n' "one 1180 1640" "one 1640 2147" "one 0 600" "one 600 1181" | xargs -P 2 -I{} bash -c '{}'
