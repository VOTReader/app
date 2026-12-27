#!/bin/bash
# the red walks again, alone, two at a time: this wave (d) and main side by side
export PATH=/opt/node24/bin:$PATH; SP=/tmp/claude-0/s/119878012434/scratchpad; L=$SP/logs/again; : > $L/results.txt
run() { # name dir limit cmd...
  local n=$1 d=$2 lim=$3; shift 3; local t=$SECONDS; ( cd $d && timeout $lim "$@" > $L/$n.log 2>&1 ); echo "$n exit $? $((SECONDS-t))s" >> $L/results.txt; }
run turn-d /home/user/app 240 node tools/e2e-page-turn.mjs --only take-over & run turn-main $SP/main 240 node tools/e2e-page-turn.mjs --only take-over & wait
run refused-d /home/user/app 420 node tools/e2e-sw-refused.mjs & run plansold-d /home/user/app 420 node tools/e2e-plans.mjs --only old & wait
run colour-main $SP/main 420 node tools/e2e-myweb-colour.mjs & run r2-main $SP/main 900 node tools/e2e-myweb-r2.mjs & wait
echo ready >> $L/results.txt
