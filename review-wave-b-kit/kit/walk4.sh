#!/bin/bash
# the last round, on the finished branch 238cc92 (built in /home/user/app-last); one at a time
export PATH=/opt/node24/bin:$PATH; cd /home/user/app-last; D=/tmp/claude-0/s/011848073382/scratchpad/logs/walk4; mkdir -p $D; rm -f $D/*
run() { local n=$1; shift; local t0=$(date +%s); timeout 1700 nice -n 6 "$@" > $D/$n.log 2>&1; echo "$n rc=$? $(( $(date +%s) - t0 ))s" >> $D/results.txt; }
run smoke-ci npm run -s smoke:ci
run restore-fresh node tools/e2e-restore-fresh.mjs
run undo-deletes node tools/e2e-undo-deletes.mjs
run annotations-persist node tools/e2e-annotations-persist.mjs
run storage-full node tools/e2e-storage-full.mjs
run plans node tools/e2e-plans.mjs
echo finished >> $D/results.txt
