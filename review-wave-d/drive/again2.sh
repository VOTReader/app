#!/bin/bash
export PATH=/opt/node24/bin:$PATH; SP=/tmp/claude-0/s/119878012434/scratchpad; L=$SP/logs/again
export GIT_CONFIG_COUNT=1 GIT_CONFIG_KEY_0=core.excludesFile GIT_CONFIG_VALUE_0=$SP/excl
cd $SP/main; t=$SECONDS; timeout 420 node tools/e2e-myweb-colour.mjs > $L/colour-main.log 2>&1; echo "colour-main again exit $? $((SECONDS-t))s" >> $L/results.txt
t=$SECONDS; timeout 900 node tools/e2e-myweb-r2.mjs > $L/r2-main.log 2>&1; echo "r2-main again exit $? $((SECONDS-t))s" >> $L/results.txt
