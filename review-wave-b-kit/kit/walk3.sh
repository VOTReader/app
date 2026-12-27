#!/bin/bash
# CI's text-size and contrast walks and the rest, on the mended tree 3314d58 (built); two at a time
export PATH=/opt/node24/bin:$PATH; cd /home/user/app-walk; D=/tmp/claude-0/s/011848073382/scratchpad/logs/walk3; rm -f $D/*
run() { local n=$1; shift; local t0=$(date +%s); timeout 1700 nice -n 6 "$@" > $D/$n.log 2>&1; echo "$n rc=$? $(( $(date +%s) - t0 ))s" >> $D/results.txt; }
export -f run; export D
( run textzoom-android npm run -s e2e:textzoom:android; run textzoom-side npm run -s e2e:textzoom:android:side; run restore-fresh node tools/e2e-restore-fresh.mjs; run undo-deletes node tools/e2e-undo-deletes.mjs; run annotations-persist node tools/e2e-annotations-persist.mjs; run restore-top node tools/e2e-restore-top.mjs ) &
( run textzoom-android-more npm run -s e2e:textzoom:android:more; run textzoom-side-more npm run -s e2e:textzoom:android:side:more; run contrast npm run -s e2e:contrast; run update-reload node tools/e2e-update-reload.mjs; run route-focus node tools/e2e-route-focus.mjs; run storage-full node tools/e2e-storage-full.mjs ) &
wait; echo finished >> $D/results.txt
