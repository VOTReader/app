#!/bin/bash
export PATH=/opt/node24/bin:$PATH; SP=/tmp/claude-0/s/119878012434/scratchpad; cd $SP/drive
while pgrep -f "drive/chain.sh" > /dev/null; do sleep 3; done
for r in "1180 1620" "1600 1820"; do set -- $r; nice -n 5 timeout 1500 node chain.mjs --lo $1 --hi $2 > $SP/logs/chain/$1b.log 2>&1; echo "$1-$2 again exit $?" >> $SP/logs/chain/results.txt; done
